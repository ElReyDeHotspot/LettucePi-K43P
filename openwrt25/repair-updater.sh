#!/bin/sh
# Repair BIN64/65 update discovery. Never downloads or installs firmware.
set -eu
action=${1:---check}
case "$action" in --check|--apply) ;; *) echo 'Usage: sh repair-updater.sh --check|--apply' >&2; exit 2;; esac
RAW=https://raw.githubusercontent.com/ElReyDeHotspot/LettucePi-K43P
RELEASE=openwrt25/repairs/bin66-upgrade-20261129-1
die() { echo "FAIL: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die 'Run on the router as root.'
board=$(cat /tmp/sysinfo/board_name)
case "$board" in misectel,m01k43|misectel,m01k43-p|misectel,m01k43-usb|misectel,m01k43-usb-p|alwaylink,m01k43) ;; *) die 'Unsupported board.';; esac
version=/rom/etc/chester-version
[ -r "$version" ] || die 'The Chester ROM identity is missing.'
bin=$(sed -n 's/^bin=//p' "$version")
product=$(sed -n 's/^product=//p' "$version")
[ "$product" = K43P ] || die 'This repair is only for K43P.'
case "$bin" in 64|65) ;; *) die 'This repair is only needed on BIN64 or BIN65.';; esac
for tool in curl jq sha256sum stat flock; do command -v "$tool" >/dev/null || die "Missing $tool."; done
mkdir -p /var/lock
exec 9>/var/lock/chester-update.lock
flock -xn 9 || die 'An update is running; wait for it to finish.'
[ ! -e /etc/chester-app-update/transaction/journal.json ] || die 'An app transaction is pending.'
stage=$(mktemp -d /tmp/chester-updater-repair.XXXXXX)
backup=
committed=0
restore() {
    [ -n "$backup" ] && [ -f "$backup/installed" ] || return 0
    while read -r mode path; do
        target=/$path
        if [ -f "$backup/files/$path" ]; then cp -p "$backup/files/$path" "$target"; else rm -f "$target"; fi
    done < "$backup/installed"
    if [ -f "$backup/rpc-modes" ]; then
        while read -r mode path; do chmod "$mode" "$path"; done < "$backup/rpc-modes"
    fi
    /etc/init.d/rpcd restart >/dev/null 2>&1 || true
}
cleanup() {
    code=$?
    if [ "$committed" = 0 ]; then restore; fi
    rm -rf "$stage"
    exit "$code"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
commit=$(curl -fsSL --max-time 30 'https://api.github.com/repos/ElReyDeHotspot/LettucePi-K43P/git/ref/heads/main' | jq -er '.object.sha')
case "$commit" in *[!0-9a-f]*|'') die 'Invalid repository revision.';; esac
[ "${#commit}" = 40 ] || die 'Invalid repository revision length.'
curl -fsSL --max-time 30 "$RAW/$commit/$RELEASE/files.sha256" -o "$stage/index"
count=0
while read -r hash mode path extra; do
    [ -z "${extra:-}" ] || die 'Invalid repair index.'
    case "$hash" in *[!0-9a-f]*|'') die 'Invalid file checksum.';; esac
    [ "${#hash}" = 64 ] || die 'Invalid checksum length.'
    case "$mode:$path" in
        755:usr/sbin/chester-update|755:usr/lib/chester/ota-resources.sh|755:usr/libexec/chester-home-update|755:usr/libexec/chester-update-refresh|755:www/cgi-bin/chester-update-status|644:usr/share/rpcd/acl.d/luci-app-chester-update.json|644:www/luci-static/resources/view/chester-update/index.js|644:www/luci-static/resources/chester-ui/update-progress.js|644:www/luci-static/resources/chester-ui/update-progress.css|644:www/luci-static/resources/chester-ui/update-status.js|644:usr/share/ucode/luci/template/header.ut|644:usr/share/rpcd/ucode/chester.update) ;;
        *) die 'Unexpected file in repair index.';;
    esac
    [ ! -e "$stage/files/$path" ] || die 'Duplicate repair path.'
    mkdir -p "$stage/files/$(dirname "$path")"
    curl -fsSL --max-time 30 "$RAW/$commit/$RELEASE/files/$path" -o "$stage/files/$path"
    [ "$(stat -c %s "$stage/files/$path")" -le 262144 ] || die 'Repair file is too large.'
    [ "$(sha256sum "$stage/files/$path" | cut -d ' ' -f1)" = "$hash" ] || die 'Repair checksum failed.'
    case "$path" in usr/sbin/chester-update|usr/lib/chester/ota-resources.sh|usr/libexec/chester-update-refresh|www/cgi-bin/chester-update-status) sh -n "$stage/files/$path";; esac
    count=$((count+1))
done < "$stage/index"
[ "$count" = 12 ] || die 'Incomplete repair bundle.'
jq -e 'type == "object"' "$stage/files/usr/share/rpcd/acl.d/luci-app-chester-update.json" >/dev/null
echo "Verified update-tools repair for BIN$bin at $commit."
if [ "$action" = --check ]; then
    echo 'Check complete. No installed files, settings or firmware changed.'
    exit 0
fi
free=$(df -k /overlay | awk 'NR==2 {print $4}')
[ "$free" -ge 1024 ] || die 'At least 1 MiB of overlay space is required.'
backup=/etc/chester-updater-repairs/bin66-$(date +%s)-$$
mkdir -p "$backup/files"
chmod 700 /etc/chester-updater-repairs "$backup"
# Capture original RPC modes before replacing any ACL or module.
for path in /usr/share/rpcd/ucode/* /usr/share/rpcd/acl.d/*; do
    [ -f "$path" ] && [ ! -L "$path" ] || continue
    printf '%s %s\n' "$(stat -c %a "$path")" "$path" >> "$backup/rpc-modes"
done
while read -r hash mode path; do
    target=/$path
    [ ! -L "$target" ] || die 'Refusing to replace a custom symlink.'
    mkdir -p "$backup/files/$(dirname "$path")"
    [ ! -f "$target" ] || cp -p "$target" "$backup/files/$path"
    printf '%s %s\n' "$mode" "$path" >> "$backup/installed"
    mkdir -p "$(dirname "$target")"
    cp "$stage/files/$path" "$target.repair-new"
    chmod "$mode" "$target.repair-new"
    mv -f "$target.repair-new" "$target"
done < "$stage/index"
# BIN65 RPC objects were skipped when files inherited world-writable modes.
for path in /usr/share/rpcd/ucode/* /usr/share/rpcd/acl.d/*; do
    [ -f "$path" ] && [ ! -L "$path" ] || continue
    chmod 644 "$path"
done
rm -f /tmp/chester-update-summary.json
/etc/init.d/rpcd restart >/dev/null 2>&1 || die 'RPC could not restart; restoring previous tools.'
committed=1
printf '%s\n' "$commit" > "$backup/committed"
echo "Repair installed. Previous tools are backed up at $backup."
echo 'Reload the browser and sign in again if asked. Open System Update, check for updates, and select BIN66.'
echo 'Keep My Settings remains your choice. No firmware was flashed and the router was not rebooted.'
