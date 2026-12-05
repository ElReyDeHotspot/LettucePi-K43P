#!/usr/bin/env python3
"""Run the actual system adapter and target UCI under QEMU, using fake proc files."""
from pathlib import Path
import argparse,os,subprocess
p=argparse.ArgumentParser();p.add_argument('--root',required=True);a=p.parse_args()
root=Path(a.root).resolve();repo=Path(__file__).resolve().parents[1]
assert str(root).startswith('/var/tmp/') and (root/'etc/openwrt_release').is_file()
helper=root/'usr/libexec/chester-management-system';helper.write_bytes((repo/'payload/usr/libexec/chester-management-system').read_bytes());helper.chmod(0o755)
system=root/'etc/config/system'
original=b"config system\n\toption hostname 'Chester-old'\n\toption timezone 'UTC0'\n\toption zonename 'UTC'\n\toption unrelated 'preserve-me'\n"
system.write_bytes(original)
hostname=root/'proc/sys/kernel/hostname';hostname.parent.mkdir(parents=True,exist_ok=True);hostname.write_text('Chester-old\n')
(root/'tmp/TZ').write_text('UTC0\n')
def run(*args,success=True,extra=None):
 env=os.environ.copy();env.update(extra or {})
 result=subprocess.run(['chroot',str(root),*args],env=env,capture_output=True,text=True)
 assert (result.returncode==0)==success,result.stderr
 return result.stdout.strip()
def invoke(*args,**kw):return run('/bin/sh','/usr/libexec/chester-management-system',*args,**kw)
try:
    assert invoke('get','hostname')=='Chester-old'
    # Literal shell metacharacters in display labels must stay data.
    contact="Contact 'quoted'; $(no-command)"
    values=['Chester-new','EST5EDT','America/New_York',contact,'Bench']
    invoke('apply',*values)
    assert run('/sbin/uci','get','system.@system[0].hostname')=='Chester-new'
    assert run('/sbin/uci','get','system.@system[0].contact')==contact
    assert run('/sbin/uci','get','system.@system[0].unrelated')=='preserve-me'
    invoke('abort');assert system.read_bytes()==original and hostname.read_text()=='Chester-old\n'
    invoke('apply',*values);invoke('done');assert invoke('get','hostname')=='Chester-new'
    # An interrupted transaction is rolled back during backend recovery.
    committed=system.read_bytes();invoke('apply','Chester-next',*values[1:]);invoke('recover');assert system.read_bytes()==committed
    # Existing LuCI/CLI deltas are refused, not committed or discarded.
    run('/sbin/uci','set','system.@system[0].contact=pending')
    invoke('apply',*values,success=False)
    assert run('/sbin/uci','get','system.@system[0].contact')=='pending'
    run('/sbin/uci','revert','system')
    wrapper=root/'usr/bin/uci'
    assert not wrapper.exists()
    wrapper.write_text('#!/bin/sh\n[ "$1 $2 $3" != "-q commit system" ] || exit 1\nexec /sbin/uci "$@"\n');wrapper.chmod(0o755)
    invoke('apply','Chester-failed',*values[1:],success=False)
    assert system.read_bytes()==committed and invoke('get','hostname')=='Chester-new'
    assert run('/sbin/uci','changes','system')==''
    print('PASS: target UCI writes, unrelated-setting preservation, abort/recovery, failed-commit rollback and literal argument handling.')
finally:
    (root/'usr/bin/uci').unlink(missing_ok=True)
