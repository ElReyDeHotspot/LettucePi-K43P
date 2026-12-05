#!/usr/bin/env python3
"""Install pinned, signed-index management APKs into an offline root. Never pack firmware."""
from pathlib import Path
import hashlib,json,os,subprocess,tempfile

def installed(root):
    result={}
    for block in (root/'lib/apk/db/installed').read_text().split('\n\n'):
        fields={line[:1]:line[2:] for line in block.splitlines() if line[:2] in ('P:','V:')}
        if 'P' in fields:result[fields['P']]=fields['V']
    return result

def stage(root):
    raise RuntimeError('K43P SNMP, NETCONF and iperf3 are deferred by user request; do not stage management packages.')

def stage_deferred_reference(root):
    # Retain the implementation for future development; firmware staging is blocked above.
    root=Path(root).resolve()
    repo=Path(__file__).resolve().parents[1]
    packages=repo/'integrations/management/packages'
    manifest=json.loads((packages/'manifest.json').read_text())
    build=json.loads((repo/'integrations/management/backend-build.json').read_text())
    assert hashlib.sha256((repo/'scripts/build-management.py').read_bytes()).hexdigest()==build['build_script_sha256'],'Rebuild after changing the management build script'
    for path,key in [('integrations/management/backend.c','source_sha256'),('payload/usr/libexec/chester-netconf-backend','binary_sha256')]:
        assert hashlib.sha256((repo/path).read_bytes()).hexdigest()==build[key],f'Rebuild the NETCONF backend: {path}'
    assert hashlib.sha256((repo/'payload/usr/libexec/chester-netconf-server').read_bytes()).hexdigest()==build['server_sha256']
    for path,digest in build['server_sources'].items():
        assert hashlib.sha256((repo/'integrations/management/netopeer2'/path).read_bytes()).hexdigest()==digest,f'Rebuild the NETCONF server: {path}'
    apk=os.environ.get('CHESTER_APK','apk')
    before=installed(root)
    world=root/'etc/apk/world'
    original_world=world.read_text()
    for item in manifest:
        path=packages/item['feed']/item['file']
        assert hashlib.sha256(path.read_bytes()).hexdigest()==item['sha256'],f'Corrupt package: {path.name}'
    # The signed indexes authenticate each package. Do not use --allow-untrusted.
    for feed in ('base','packages'):
        subprocess.run([apk,'verify','--keys-dir',str(root/'etc/apk/keys'),str(packages/feed/'packages.adb')],check=True)
    with tempfile.TemporaryDirectory(prefix='chester-management-') as temporary:
        repositories=Path(temporary)/'repositories'
        repositories.write_text(''.join(str(packages/feed/'packages.adb')+'\n' for feed in ('base','packages')))
        command=[apk,'--root',str(root),'--arch','aarch64_cortex-a53','--keys-dir',str(root/'etc/apk/keys'),
                 '--repositories-file',str(repositories),'--no-network','--no-scripts','--no-commit-hooks','add']
        command += [item['name']+'='+item['version'] for item in manifest]
        # Freeze all existing packages: no libc, vendor modules or kernel upgrades.
        command += [name+'='+version for name,version in before.items() if name not in {i['name'] for i in manifest}]
        subprocess.run(command,check=True)
    # The vendor pins above constrain this staging transaction, not future
    # package management. Retain the image's original world and our additions.
    constraints={line for line in original_world.splitlines() if line}
    constraints.update(item['name']+'='+item['version'] for item in manifest)
    world.write_text('\n'.join(sorted(constraints))+'\n')
    after=installed(root)
    assert all(after.get(name)==version for name,version in before.items()),'Existing package version changed'
    for name in ('97_netopeer2-server','98_netopeer2-server','99_netopeer2-server'):
        (root/'etc/uci-defaults'/name).unlink(missing_ok=True)
    # Keep only our server, built without URL imports, startup and call-home.
    (root/'usr/bin/netopeer2-server').unlink(missing_ok=True)
    # These upstream init scripts bypass our provisioning, binding and NACM.
    for name in ('snmpd','netopeer2-server','sysrepo-plugind'):
        init=root/'etc/init.d'/name
        if init.exists():
            init.write_text('#!/bin/sh /etc/rc.common\nstart() { echo "Use /etc/init.d/chester_management after provisioning" >&2; return 1; }\n')
            init.chmod(0o755)
        for link in (root/'etc/rc.d').glob('*'+name):link.unlink()
    # Upstream defaults contain public/private SNMP communities. Chester uses v3 only.
    (root/'etc/config/snmpd').write_text("# Managed by chester_management; no community access.\n")
    for link in (root/'etc/rc.d').glob('*chester_management'):link.unlink()
    # iperf3 is a CLI, never an automatically enabled server.
    assert not list((root/'etc/rc.d').glob('*iperf*'))
    print('Management packages staged; original package versions preserved; services disabled.')

if __name__=='__main__':
    import sys
    stage(sys.argv[1])
