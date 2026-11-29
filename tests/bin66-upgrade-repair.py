"""Exercise the root-only repair with published BIN64/65 ROM files; no router access."""
from pathlib import Path
import hashlib,json,os,re,shutil,subprocess,tempfile
REPO=Path(__file__).resolve().parents[1]
BUNDLE=REPO/'openwrt25/repairs/bin66-upgrade-20261129-1'
SOURCE=(REPO/'openwrt25/repair-updater.sh').read_text()
BASES={64:Path('/var/tmp/k43-upgrade66-review/bin64-root'),65:Path('/var/tmp/k43-bin66-release1/base-root')}
paths=[line.split()[2] for line in (BUNDLE/'files.sha256').read_text().splitlines()]

def setup(root,number,bundle=BUNDLE):
    for directory in ('bin','tmp/sysinfo','rom/etc','etc/init.d','etc/config','usr/share/rpcd/ucode','var/lock','overlay'):
        (root/directory).mkdir(parents=True,exist_ok=True)
    base=BASES[number]
    original=(base/'etc/chester-version').read_bytes()
    (root/'rom/etc/chester-version').write_bytes(original)
    (root/'etc/chester-version').write_text('product=K43P\nbin='+str(number)+'\nbuild=20261201000000\napp_revision=7\nversion=25.12\n')
    (root/'etc/config/chester').write_text('customer APN/Wi-Fi/settings marker; keep_settings=1\n')
    (root/'tmp/sysinfo/board_name').write_text('misectel,m01k43\n')
    for path in paths:
        src=base/path
        if src.is_file():
            dest=root/path;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(src.read_bytes())
    (root/'usr/share/rpcd/ucode/test-object').write_text('unchanged RPC bytes')
    (root/'usr/share/rpcd/ucode/test-object').chmod(0o666)
    (root/'usr/share/rpcd/ucode/chester.update').chmod(0o666)
    (root/'etc/init.d/rpcd').write_text('#!/bin/sh\nprintf x >> "$TEST_ROOT/restarts"\n[ "${TEST_RESTART_FAIL:-0}" != 1 ]\n')
    (root/'etc/init.d/rpcd').chmod(0o755)
    (root/'bin/curl').write_text('''#!/bin/sh
url=;out=
while [ "$#" -gt 0 ]; do case "$1" in -o) shift;out=$1;; https:*) url=$1;; esac;shift;done
case "$url" in
 https://api.github.com/*) printf '{"object":{"sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}}';exit 0;;
 */openwrt25/next.json*) cat "$TEST_MANIFEST";exit 0;;
 */files.sha256) src="$TEST_BUNDLE/files.sha256";;
 */files/*) src="$TEST_BUNDLE/files/${url#*/files/}";;
 *) exit 22;;
esac
cp "$src" "$out"
''')
    (root/'bin/df').write_text('#!/bin/sh\nprintf "Filesystem 1K-blocks Used Available Use%% Mounted on\\nfixture 99999 1 99998 1%% /overlay\\n"\n')
    (root/'bin/sysupgrade').write_text('#!/bin/sh\ntouch "$TEST_ROOT/FLASH_CALLED"\nexit 99\n')
    for p in (root/'bin').iterdir():p.chmod(0o755)
    source=re.sub(r'(?<![A-Za-z0-9])/(?:tmp/|rom/|etc/|var/lock|usr/share/rpcd/|overlay)',lambda m:str(root)+m[0],SOURCE)
    source=source.replace('target=/$path','target="$TEST_ROOT/$path"')
    script=root/'repair';script.write_text(source);script.chmod(0o755)
    env=dict(os.environ,PATH=str(root/'bin')+':'+os.environ['PATH'],TEST_ROOT=str(root),TEST_BUNDLE=str(bundle),TEST_MANIFEST=str(REPO/'openwrt25/next.json'))
    return script,env

def digest_files(root):
    return {p:hashlib.sha256((root/p).read_bytes()).hexdigest() if (root/p).is_file() else None for p in paths}

for number in (64,65):
    with tempfile.TemporaryDirectory(prefix='chester-repair66-') as tmp:
        root=Path(tmp);script,env=setup(root,number);before=digest_files(root)
        result=subprocess.run([str(script),'--check'],env=env,capture_output=True,text=True)
        assert result.returncode==0,result.stdout+result.stderr
        assert digest_files(root)==before,'Check mode changed installed files'
        assert not (root/'restarts').exists()
        config=(root/'etc/config/chester').read_bytes();rom=(root/'rom/etc/chester-version').read_bytes()
        result=subprocess.run([str(script),'--apply'],env=env,capture_output=True,text=True)
        assert result.returncode==0,result.stdout+result.stderr
        assert (root/'etc/config/chester').read_bytes()==config and (root/'rom/etc/chester-version').read_bytes()==rom
        assert not (root/'FLASH_CALLED').exists()
        assert (root/'usr/share/rpcd/ucode/test-object').stat().st_mode&0o777==0o644
        assert (root/'usr/share/rpcd/ucode/test-object').read_text()=='unchanged RPC bytes'
        # Run the repaired firmware-status with the real public manifest fixture.
        updater=(root/'usr/sbin/chester-update').read_text()
        updater=re.sub(r'/rom/etc/chester-version|/etc/chester-version',lambda m:str(root)+m[0],updater).replace('. /usr/lib/chester/ota-resources.sh',': # isolated status test')
        testup=root/'check-updater';testup.write_text(updater);testup.chmod(0o755)
        status=json.loads(subprocess.check_output([str(testup),'firmware-status'],env=env))
        assert status['installed_bin']==str(number) and status['latest_bin']=='66' and status['update_available'],status
        assert status['installed_build'] in ('20261126152923','20261127003030'),status
        print(f'PASS released BIN{number}: check/apply, BIN66 discovery despite newer app stamp, settings/ROM preserved, RPC permissions, no flash/reboot')
    with tempfile.TemporaryDirectory(prefix='chester-repair66-rollback-') as tmp:
        root=Path(tmp);script,env=setup(root,number);before=digest_files(root)
        result=subprocess.run([str(script),'--apply'],env=dict(env,TEST_RESTART_FAIL='1'),capture_output=True,text=True)
        assert result.returncode!=0 and digest_files(root)==before,result.stdout+result.stderr
        assert (root/'usr/share/rpcd/ucode/test-object').stat().st_mode&0o777==0o666
        assert (root/'usr/share/rpcd/ucode/chester.update').stat().st_mode&0o777==0o666
        print(f'PASS BIN{number}: failed service reload restores original file bytes and RPC modes')
with tempfile.TemporaryDirectory(prefix='chester-repair66-reject-') as tmp:
    root=Path(tmp);script,env=setup(root,64)
    (root/'tmp/sysinfo/board_name').write_text('misectel,m02k45\n')
    assert subprocess.run([str(script),'--apply'],env=env,capture_output=True).returncode!=0
    (root/'tmp/sysinfo/board_name').write_text('misectel,m01k43\n')
    (root/'rom/etc/chester-version').write_text('product=K43P\nbin=66\n')
    assert subprocess.run([str(script),'--apply'],env=env,capture_output=True).returncode!=0
    print('PASS rejects K45P and BIN66 without applying repair')

with tempfile.TemporaryDirectory(prefix='chester-repair66-checksum-') as tmp:
    root=Path(tmp);bad=root/'bad-bundle';shutil.copytree(BUNDLE,bad)
    (bad/'files/usr/sbin/chester-update').write_text('tampered')
    script,env=setup(root,64,bad);before=digest_files(root)
    r=subprocess.run([str(script),'--apply'],env=env,capture_output=True)
    assert r.returncode!=0 and digest_files(root)==before and not (root/'restarts').exists()
    print('PASS corrupt repair payload rejected before changing installed files')
