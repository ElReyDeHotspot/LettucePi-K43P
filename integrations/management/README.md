# K43P management support — deferred, excluded from next BIN

December 2, 2026: SNMP, NETCONF and iperf3 are deferred by user request.
The next K43P firmware excludes their runtime, Network → Advanced page and
installer. The normal Chester feed remains available for other optional apps.
Source and earlier validation records below are retained for future work;
they do not describe features included in the next image. K45P is unchanged.

This is K43P full-firmware staging work. It has not been installed as an
overlay app or tested on a physical router. No BIN67 image has been packed,
signed, flashed or published. K45P is unchanged.

## Supported operations

| Service | Monitoring | Configuration |
| --- | --- | --- |
| SNMPv3 authPriv, UDP 161 | Standard system, interface/ifX, IP, host-resource and UCD information supported by Net-SNMP | Operator role can SET only sysContact.0, sysName.0 and sysLocation.0; persistent across service restart. These are the agent's identity fields, not the Linux hostname. |
| NETCONF over SSH, TCP 830 | Chester model: model, kernel, uptime, available memory, interface state and RX/TX bytes; NETCONF session/schema monitoring | Operator role edits hostname, POSIX timezone, zone name, contact and location in `chester-router`; validated running edits and candidate/commit apply to UCI. Confirmed-commit timeout restores prior values. |
| iperf3 | On-demand TCP/UDP throughput testing | CLI client or explicitly started server; no boot service |

NETCONF uses the namespace `urn:chester:params:xml:ns:yang:chester-router`.
Its contact/location describe UCI system identity; SNMP's identity fields are
separate Net-SNMP state. Neither protocol exposes arbitrary UCI, shell execution,
modem commands, firewall editing or WAN/LAN reconfiguration. NETCONF has no
separately editable startup datastore: successful changes persist in UCI.
URL imports, call-home and TLS listeners are disabled in the Chester server.

Both management services are disabled in a clean image. No listeners, public
communities, controller accounts/keys, host keys or SNMPv3 credentials are baked
in. Provisioning requires explicit local root commands. A monitor role can read;
an operator role adds the writes listed above. The NETCONF username is
`chester-netconf`, authenticated only by the provisioned SSH public key. NACM
denies reads of management secrets and configuration of other modules.

## Provisioning after a future authorized installation

Set the exact current LAN IPv4 address; wildcard and WAN binding are refused.
For example, with a LAN address of `192.168.100.1`:

```sh
uci set chester_management.main.bind_address='192.168.100.1'
uci commit chester_management

# Prompts privately for separate SHA-256 authentication and AES passphrases.
chester-management snmp-user mycontroller operator
chester-management enable snmp

# Copy only your controller's public SSH key to this path first.
chester-management netconf-key /tmp/controller.pub operator
chester-management enable netconf
chester-management status

# Stop either service explicitly.
chester-management disable snmp
chester-management disable netconf
```

Use `monitor` instead of `operator` for read-only access. SNMP accepts 12–64
characters in its prompted passphrases; the prompt rejects characters that
could alter the configuration-file syntax. Rotate an SNMP identity by first
disabling SNMP and explicitly removing its old private state, then provisioning
again. NETCONF key/role changes require NETCONF to be disabled first. Re-run
NETCONF provisioning after a LAN address change. No firewall rules are added.
The normal LAN firewall must already permit input to the router.

iperf3 is a user-space executable, not a kernel module. Examples:

```sh
iperf3 -c <test-server-address> -t 10
# Optional foreground server, bound to LAN; Ctrl-C stops it.
iperf3 -s -B 192.168.100.1
```

Minimal NETCONF running edit after retrieving the initial configuration:

```xml
<rpc xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="1">
  <edit-config>
    <target><running/></target>
    <config>
      <router xmlns="urn:chester:params:xml:ns:yang:chester-router">
        <system><hostname>Chester-site-a</hostname></system>
      </router>
    </config>
  </edit-config>
</rpc>
```

The backend rejects pending, uncommitted changes in the UCI system package
instead of committing another session's edits. Failed writes and aborted
transactions restore the original system configuration, hostname and timezone.
A journal permits recovery if the backend stops mid-transaction. Keep My Settings
preserves private management state via `lib/upgrade/keep.d`; a factory reset or
clean flash removes it. Simultaneous edits from other UCI tools and physical
power-loss recovery still require hardware testing.
LuCI system apply events reload the adapter. After changing system settings
with a separate CLI tool, restart `chester_management` before using NETCONF so
its running datastore reflects those external changes.

## Build inputs and staging

Pinned aarch64 APKs and their original signed package indexes are under
`packages/`; `manifest.json` records exact versions and SHA-256 hashes. Offline
staging verifies the indexes with the image's existing ImmortalWrt trusted key
and lets APK verify package content against those indexes. No untrusted-install
flag or replacement trust key is used. Package scripts are never run while
staging. All existing package versions, including vendor libc/kernel/modules,
are preserved. Original Net-SNMP communities and upstream automatic NETCONF
setup are removed, and direct upstream init scripts are disabled.

The upstream Netopeer2 2.4.5 package has obsolete setup scripts and omits the
matching libnetconf2 schemas. `payload/usr/share/chester-management/modules`
supplies schemas from Netopeer2 2.4.5 and libnetconf2 3.7.10. The vendored
Netopeer2 server source retains its upstream BSD license. Chester builds it
with URL support disabled and omits the two upstream checks that otherwise
require startup/call-home features. Musl-compatible upstream clock-lock fallback
functions are selected. No vendor kernel or module is rebuilt.

`scripts/build-management.py` builds only the two user-space NETCONF binaries.
It requires the matching sysrepo 3.7.11, libyang 3.13.6 and libnetconf2 3.7.10
public headers, compatible libssh headers, and pcre2.h. For the present SDK:

```sh
python3 scripts/build-management.py --sdk <sdk> --headers <include-directory> --root <offline-root-with-management-apks>
```

Fully stripped APK libraries have no ELF section table. The build script reads
their exported dynamic functions and creates temporary link-only import
libraries with the original SONAMEs. Those temporary files are never shipped;
runtime always uses the authenticated APK libraries. A hash manifest prevents
staging stale backend/server binaries after source changes.

`scripts/prepare-rootfs.py` calls offline package staging before copying Chester
overrides. Set `CHESTER_APK` to the host SDK's APK executable. Do not bypass this
step by copying `payload/` alone. No management init link is enabled by staging.
This step prepares a directory only; it does not pack firmware.

## Verification and remaining checks

Passed locally on December 1, 2026:

- Offline installation of all 17 pinned packages from signed local indexes,
  without changing any existing BIN66 package version.
- Real SSH NETCONF sessions on native builds of the matching upstream stack:
  operational reads, running/candidate writes, validation, failed-apply rollback,
  confirmed-commit timeout rollback, restart persistence, NACM denial of unrelated
  writes, and monitor-role write rejection.
- Actual ARM SNMP binaries under QEMU: v3 SHA-256/AES reads, identity SETs,
  restart persistence, blocked interface writes, monitor-role SET rejection and
  v2c `public` rejection.
- Actual ARM UCI and shell adapter: persistent writes, unrelated option
  preservation, abort/recovery, failed-commit rollback, refusal of pending UCI
  edits and literal treatment of shell metacharacters.
- Actual ARM iperf3 3.22 client/server TCP transfer under QEMU. The ARM NETCONF
  server loads successfully against the pinned libraries.

Full target NETCONF execution cannot be verified in this QEMU environment:
sysrepo's robust-mutex initialization returns ENOSYS under emulation. Real-router
NETCONF, boot/reboot, physical link behavior, power-loss recovery, interoperability
with customer controllers and final packed-image size remain unverified. The
current full-firmware build limit must be checked when a build is authorized.

## Network → Advanced

The shared Advanced page has SNMP, NETCONF and iperf3 tabs. Root-only jobs
provision write-only SNMP passwords through stdin, preserve saved credentials
when blank, accept raw controller public keys, and support monitor/operator
access. Dedicated ACLs expose only validated actions, not arbitrary shell or
file access. Job failures restore previous management settings. SNMP/NETCONF
remain off until explicitly enabled and bind to the current LAN IPv4 address.
iperf3 clients run 2–30 seconds, with upload/reverse/UDP and optional bandwidth;
the one-test LAN server stops after 120 seconds or explicit cancellation.

New Advanced entry points passed live K45P tests for SNMP SET persistence,
credential-preserving role changes, NETCONF reads/configuration/candidate
validation/discard and iperf upload/reverse/UDP/client results. Test credentials
and settings were removed/restored; installed tools remain as a development
overlay during that earlier test. BIN68 retains this integration source for
future development but defers SNMP, NETCONF, iperf3 and the Advanced installer.
See `../releases/bin68-validation.json` for the current release validation.
