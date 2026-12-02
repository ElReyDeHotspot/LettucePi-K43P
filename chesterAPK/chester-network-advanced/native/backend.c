/* Chester NETCONF system adapter; sysrepo 3.7.11 / libyang 3.13.6. */
#define _GNU_SOURCE
#include <sysrepo.h>
#include <libyang/libyang.h>
#include <dirent.h>
#include <errno.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/utsname.h>
#include <sys/file.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;
static const char *fields[] = {"hostname", "timezone", "zonename", "contact", "location"};
static const char *helper = "/usr/libexec/chester-management-system";
static volatile sig_atomic_t stopping;
static const char *ready_file = "/var/run/chester-management/backend.pid";

/* posix_spawn, not fork: sysrepo connections must never be duplicated by fork. */
static int call(char *const args[], char *output, size_t size) {
    pid_t pid;
    int pipefd[2], status, rc;
    posix_spawn_file_actions_t actions;
    if (pipe(pipefd)) return -1;
    posix_spawn_file_actions_init(&actions);
    posix_spawn_file_actions_adddup2(&actions, pipefd[1], STDOUT_FILENO);
    posix_spawn_file_actions_addclose(&actions, pipefd[0]);
    posix_spawn_file_actions_addclose(&actions, pipefd[1]);
    rc = posix_spawn(&pid, helper, &actions, NULL, args, environ);
    posix_spawn_file_actions_destroy(&actions);
    close(pipefd[1]);
    if (rc) { close(pipefd[0]); return -1; }
    size_t used = 0;
    char discard[256];
    ssize_t n;
    while ((n = read(pipefd[0], discard, sizeof discard)) > 0) {
        if (output && used + (size_t)n < size) {
            memcpy(output + used, discard, (size_t)n);
            used += (size_t)n;
        } else if (output) rc = EOVERFLOW;
    }
    close(pipefd[0]);
    while (waitpid(pid, &status, 0) < 0) if (errno != EINTR) return -1;
    if (output) { while (used && output[used-1] == '\n') --used; output[used] = 0; }
    return rc || !WIFEXITED(status) || WEXITSTATUS(status) ? -1 : 0;
}
static int action(const char *name) {
    char *args[] = {(char *)helper, (char *)name, NULL};
    return call(args, NULL, 0);
}
static int load(sr_session_ctx_t *session) {
    char path[128], value[256];
    int rc;
    for (size_t i = 0; i < 5; i++) {
        char *args[] = {(char *)helper, "get", (char *)fields[i], NULL};
        if (call(args, value, sizeof value)) return SR_ERR_OPERATION_FAILED;
        snprintf(path, sizeof path, "/chester-router:router/system/%s", fields[i]);
        if ((rc = sr_set_item_str(session, path, value, NULL, 0))) return rc;
    }
    return sr_apply_changes(session, 0);
}
static int change(sr_session_ctx_t *session, uint32_t id, const char *module,
                  const char *xpath, sr_event_t event, uint32_t request, void *data) {
    (void)id; (void)module; (void)xpath; (void)request; (void)data;
    if (event == SR_EV_ABORT) return action("abort") ? SR_ERR_OPERATION_FAILED : SR_ERR_OK;
    if (event == SR_EV_DONE) return action("done") ? SR_ERR_OPERATION_FAILED : SR_ERR_OK;
    if (event != SR_EV_CHANGE) return SR_ERR_OK;
    sr_val_t *values[5] = {0};
    char path[128];
    char *args[8] = {(char *)helper, "apply", NULL};
    int rc = SR_ERR_OK;
    for (size_t i = 0; i < 5; i++) {
        snprintf(path, sizeof path, "/chester-router:router/system/%s", fields[i]);
        if ((rc = sr_get_item(session, path, 0, &values[i]))) goto out;
        if (values[i]->type != SR_STRING_T) { rc = SR_ERR_VALIDATION_FAILED; goto out; }
        args[i+2] = values[i]->data.string_val;
    }
    if (call(args, NULL, 0)) {
        action("abort");
        sr_session_set_error_message(session, "Could not apply system settings; previous configuration restored.");
        rc = SR_ERR_OPERATION_FAILED;
    }
out:
    for (size_t i = 0; i < 5; i++) sr_free_val(values[i]);
    return rc;
}
static void readfile(const char *path, char *buf, size_t size) {
    FILE *file = fopen(path, "r");
    buf[0] = 0;
    if (!file) return;
    if (fgets(buf, (int)size, file)) buf[strcspn(buf, "\r\n")] = 0;
    fclose(file);
}
static LY_ERR add_node(struct lyd_node **root, const struct ly_ctx *ctx, const char *path, const char *value) {
    struct lyd_node *created = NULL;
    LY_ERR rc = lyd_new_path(*root, ctx, path, value, 0, &created);
    if (!rc && !*root && created) *root = lyd_first_sibling(created);
    return rc;
}
static int state(sr_session_ctx_t *session, uint32_t id, const char *module,
                 const char *path, const char *request_xpath, uint32_t request,
                 struct lyd_node **parent, void *data) {
    (void)id; (void)module; (void)path; (void)request_xpath; (void)request; (void)data;
    const struct ly_ctx *ctx = sr_session_acquire_context(session);
    struct utsname uts;
    char buf[256], nodepath[512];
    int rc = SR_ERR_OK;
#define ADD(p,v) do { if (add_node(parent, ctx, p, v)) { rc = SR_ERR_LY; goto out; } } while (0)
    readfile("/tmp/sysinfo/model", buf, sizeof buf);
    ADD("/chester-router:router/state/model", buf);
    uname(&uts);
    ADD("/chester-router:router/state/kernel", uts.release);
    readfile("/proc/uptime", buf, sizeof buf);
    snprintf(buf, sizeof buf, "%llu", strtoull(buf, NULL, 10));
    ADD("/chester-router:router/state/uptime-seconds", buf);
    FILE *mem = fopen("/proc/meminfo", "r");
    unsigned long long available = 0;
    if (mem) { while (fgets(buf, sizeof buf, mem)) if (sscanf(buf, "MemAvailable: %llu", &available) == 1) break; fclose(mem); }
    snprintf(buf, sizeof buf, "%llu", available);
    ADD("/chester-router:router/state/memory-available-kib", buf);
    DIR *dir = opendir("/sys/class/net");
    if (dir) {
        struct dirent *ent;
        while ((ent = readdir(dir))) {
            const char *name = ent->d_name;
            if (*name == '.' || strspn(name, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:-") != strlen(name)) continue;
            const char *files[] = {"operstate", "statistics/rx_bytes", "statistics/tx_bytes"};
            const char *leaves[] = {"operstate", "rx-bytes", "tx-bytes"};
            for (size_t i = 0; i < 3; i++) {
                snprintf(nodepath, sizeof nodepath, "/sys/class/net/%s/%s", name, files[i]);
                readfile(nodepath, buf, sizeof buf);
                if (!*buf && i) strcpy(buf, "0");
                snprintf(nodepath, sizeof nodepath, "/chester-router:router/state/interface[name='%s']/%s", name, leaves[i]);
                /* Keep the root pointer: lyd_new_path may return a newly created child. */
                if (lyd_new_path(*parent, ctx, nodepath, buf, 0, NULL)) { closedir(dir); rc = SR_ERR_LY; goto out; }
            }
        }
        closedir(dir);
    }
out:
    sr_session_release_context(session);
    return rc;
#undef ADD
}
static void stop(int sig) { (void)sig; stopping = 1; }
int main(int argc, char **argv) {
    sr_conn_ctx_t *conn = NULL;
    sr_session_ctx_t *session = NULL;
    sr_subscription_ctx_t *sub = NULL;
    int rc;
    int ready_fd = -1;
    /* A helper override is available only to the host integration harness. */
#ifdef CHESTER_TEST
    if (getenv("CHESTER_SYSTEM_HELPER")) helper = getenv("CHESTER_SYSTEM_HELPER");
    if (getenv("CHESTER_READY_FILE")) ready_file = getenv("CHESTER_READY_FILE");
#endif
    if (argc == 2 && !strcmp(argv[1], "--ready")) {
        int fd = open(ready_file, O_RDWR);
        if (fd < 0) return 1;
        if (!flock(fd, LOCK_EX | LOCK_NB)) { close(fd); return 1; }
        close(fd);
        FILE *file = fopen(ready_file, "r");
        long pid = 0;
        if (file) { if (fscanf(file, "%ld", &pid) != 1) pid = 0; fclose(file); }
        return pid > 1 && kill((pid_t)pid, 0) == 0 ? 0 : 1;
    }
    sr_log_stderr(SR_LL_WRN);
    ready_fd = open(ready_file, O_RDWR | O_CREAT | O_CLOEXEC, 0600);
    if (ready_fd < 0 || flock(ready_fd, LOCK_EX | LOCK_NB)) return 1;
    if (ftruncate(ready_fd, 0)) { close(ready_fd); return 1; }
    if (action("recover")) return 1;
    if ((rc = sr_connect(0, &conn))) goto out;
    if ((rc = sr_session_start(conn, SR_DS_RUNNING, &session))) goto out;
    if ((rc = load(session))) goto out;
    if (argc == 2 && !strcmp(argv[1], "--seed")) goto out;
    if ((rc = sr_module_change_subscribe(session, "chester-router", "/chester-router:router/system", change, NULL, 0, 0, &sub))) goto out;
    if ((rc = sr_oper_get_subscribe(session, "chester-router", "/chester-router:router/state", state, NULL, 0, &sub))) goto out;
    FILE *ready = fopen(ready_file, "w");
    if (!ready) { rc = SR_ERR_SYS; goto out; }
    fprintf(ready, "%ld\n", (long)getpid()); fclose(ready);
    signal(SIGTERM, stop); signal(SIGINT, stop);
    while (!stopping) sleep(1);
out:
    if (ready_fd >= 0 && ftruncate(ready_fd, 0)) rc = SR_ERR_SYS;
    if (sub) sr_unsubscribe(sub);
    if (session) sr_session_stop(session);
    if (conn) sr_disconnect(conn);
    if (ready_fd >= 0) { unlink(ready_file); close(ready_fd); }
    if (rc) fprintf(stderr, "Chester NETCONF backend: %s\n", sr_strerror(rc));
    return rc ? 1 : 0;
}
