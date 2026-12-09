#!/usr/bin/env python3
"""Stage next-BIN payload and remove retired VPN clients before squashfs packing."""
from pathlib import Path
import runpy
import shutil
import sys

def normalize_rpc_permissions(root):
    # rpcd deliberately ignores world-writable ucode modules. Windows copytree
    # permissions can otherwise silently remove whole RPC objects after reboot.
    for folder in ['usr/share/rpcd/ucode', 'usr/share/rpcd/acl.d', 'usr/share/ucode/chester']:
        for path in (root / folder).glob('*'):
            if path.is_file() and not path.is_symlink():
                path.chmod(0o644)

def normalize_apk_repositories(root):
    # APK treats a trailing CR as part of the URL and can append the wrong
    # index suffix. Payload files copied from Windows must use LF on-device.
    paths = [root / 'etc/apk/repositories']
    paths.extend((root / 'etc/apk/repositories.d').glob('*.list'))
    for path in paths:
        if path.is_file() and not path.is_symlink():
            raw = path.read_bytes()
            normalized = raw.replace(b'\r\n', b'\n').replace(b'\r', b'\n')
            if normalized != raw:
                path.write_bytes(normalized)

root = Path(sys.argv[1]).resolve()
repo = Path(__file__).resolve().parents[1]
assert root != Path(root.anchor) and (root / 'etc/openwrt_release').is_file()
# Install offline packages before Chester overrides their unsafe upstream defaults.
# K43P management tools and their Advanced installer are deferred for now.
runpy.run_path(str(repo / 'scripts/stage-wifiwan.py'))['stage'](root)
# Replace only our known multicall aliases before overlaying regular payloads.
aliases = ['usr/libexec/chester-traffic','usr/libexec/chester-ndt7','usr/libexec/chester-scan','usr/libexec/chester-app-update']
for name in aliases:
    path=root/name
    if path.is_symlink():
        assert path.resolve()==(root/'usr/libexec/chester-engine').resolve()
        path.unlink()
management=runpy.run_path(str(repo/'scripts/defer-management.py'))
optional=management['excluded_paths'](repo)
def skip_optional(directory,names):
    prefix=Path(directory).relative_to(repo/'payload')
    return [name for name in names if (prefix/name).as_posix() in optional]
shutil.copytree(repo / 'payload', root, dirs_exist_ok=True, ignore=skip_optional)
# The SIM page now calls native QModem on demand. Drop only the old resident
# worker and its configuration even when the extracted base shipped them.
for retired in ('etc/rc.d/S99chester_sim', 'etc/rc.d/K09chester_sim',
                'etc/init.d/chester_sim', 'etc/config/chester_sim', 'usr/sbin/chester-simd',
                'usr/libexec/chester-sim-config', 'usr/libexec/chester-sim-status-at',
                'usr/libexec/chester-sim-hotplug'):
    (root / retired).unlink(missing_ok=True)
(root / 'usr/libexec/chester-qmodem-sim').chmod(0o755)
(root / 'usr/share/qmodem/modem_monitor.sh').chmod(0o755)
management['enforce'](root)
normalize_rpc_permissions(root)
normalize_apk_repositories(root)
runpy.run_path(str(repo / 'scripts/normalize-zapret-permissions.py'))['normalize'](root)
# Offline staging appends host paths to this log; it is not runtime state.
apk_build_log = root / 'tmp/log/apk.log'
if apk_build_log.is_file() and not apk_build_log.is_symlink():
    apk_build_log.unlink()
# Ookla is optional; M-Lab remains in the compact native suite.
for name in ['usr/bin/speedtest', 'usr/sbin/speedtest', 'sbin/speedtest']:
    binary=root/name
    if binary.is_file() or binary.is_symlink():
        binary.unlink()

# Set runtime permissions explicitly, including when staged from a Windows checkout.
for folder in ['usr/libexec', 'usr/sbin', 'usr/bin', 'usr/share/qmodem/led_scripts', 'etc/init.d', 'etc/hotplug.d', 'etc/uci-defaults', 'etc/odhcp6c.user.d', 'lib/netifd', 'www/cgi-bin']:
    for source in (repo / 'payload' / folder).rglob('*'):
        target=root/source.relative_to(repo/'payload')
        if source.is_file() and target.exists():
            target.chmod(0o755)
runpy.run_path(str(repo / 'scripts/prune-legacy-vpn.py'))['prune'](root)
assert (root / 'www/luci-static/resources/view/misectel-vpn/chester-client.js').is_file()

rc=root / "etc/rc.d/S04chester_app_recover"
rc.parent.mkdir(parents=True, exist_ok=True)
if not rc.exists():
    rc.symlink_to("../init.d/chester_app_recover")

led_rc=root / 'etc/rc.d/S99chester_led_steady'
if not led_rc.exists():
    led_rc.symlink_to('../init.d/chester_led_steady')

# Reconcile the owned schedule at boot; the default disabled config adds no job.
reboot_rc=root / 'etc/rc.d/S95chester_reboot'
(root/'etc/config/chester_reboot').chmod(0o600)
if not reboot_rc.exists() and not reboot_rc.is_symlink():
    reboot_rc.symlink_to('../init.d/chester_reboot')

# Both vendor FITs remain reconstructable byte for byte from the kernel volume.
runpy.run_path(str(repo / "scripts/compact-kernel-profiles.py"))["compact"](root)

engine=root/'usr/libexec/chester-engine'
assert engine.is_file(), 'Build the native suite before staging firmware'
engine.chmod(0o755)
for name in aliases:
    path=root/name
    path.unlink(missing_ok=True)
    if name == 'usr/libexec/chester-traffic':
        continue # Optional feature; its installer creates the alias on demand.
    path.symlink_to('../libexec/chester-engine' if name.startswith('usr/sbin/') else 'chester-engine')

# Clean images leave Live Traffic uninstalled and do not start its collector.
for rc in (root / 'etc/rc.d').glob('*chester_traffic'):
    rc.unlink()
