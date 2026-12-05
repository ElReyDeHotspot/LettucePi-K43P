#!/usr/bin/env python3
"""Keep deferred K43P management tools and their installer out of firmware."""
from pathlib import Path
import json
import shutil


def excluded_paths(repo):
    paths = json.loads((Path(repo) / 'integrations/management/optional-paths.json').read_text())
    return set(paths) | {
        'usr/libexec/chester-advanced-install',
        'usr/share/rpcd/ucode/chester.advanced.install',
        'usr/share/rpcd/acl.d/luci-app-chester-advanced.json',
        'usr/share/luci/menu.d/zzzzz-chester-advanced.json',
    }


def enforce(root):
    root = Path(root).resolve()
    assert root != Path(root.anchor) and (root / 'etc/openwrt_release').is_file()
    database = root / 'lib/apk/db/installed'
    packages = {line[2:] for line in database.read_text().splitlines() if line.startswith('P:')} if database.exists() else set()
    blocked = packages & {'chester-network-advanced', 'snmpd', 'snmpd-ssl',
                          'netopeer2', 'netopeer2-server', 'iperf3', 'libiperf3'}
    assert not blocked, 'Use a clean base without deferred management packages: ' + ', '.join(sorted(blocked))
    for name in ('usr/bin/iperf3', 'usr/sbin/snmpd', 'usr/bin/netopeer2-server'):
        assert not (root / name).exists(), 'Deferred tool present in base: ' + name
    repo = Path(__file__).resolve().parents[1]
    paths = excluded_paths(repo)
    paths.update(path.relative_to(root).as_posix()
                 for path in (root / 'etc/rc.d').glob('*chester_management'))
    for name in sorted(paths):
        path = root / name
        # Never traverse an offline-root symlink into the host filesystem.
        assert path.parent.resolve().is_relative_to(root), 'Unsafe staging path: ' + name
        if path.is_symlink() or path.is_file():
            path.unlink()
        elif path.is_dir():
            assert path.resolve().is_relative_to(root)
            shutil.rmtree(path)
    print('K43P SNMP, NETCONF and iperf3 deferred; Advanced page/installer excluded.')


if __name__ == '__main__':
    import sys
    enforce(sys.argv[1])
