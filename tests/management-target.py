#!/usr/bin/env python3
"""Exercise signed target SNMP/iperf3 binaries under QEMU in an offline root.

Requires root, binfmt aarch64 and an isolated staging root (never a router).
Run in a private mount namespace: unshare -m python3 ... --root ... --work ...
"""
from pathlib import Path
import argparse,json,os,secrets,subprocess,time
import stat
p=argparse.ArgumentParser();p.add_argument('--root',required=True);p.add_argument('--work',required=True);a=p.parse_args()
repo=Path(__file__).resolve().parents[1];root=Path(a.root).resolve();work=Path(a.work).resolve();work.mkdir()
assert str(root).startswith('/var/tmp/') and (root/'etc/openwrt_release').is_file()
subprocess.run(['mount','--make-rprivate','/'],check=True)
subprocess.run(['mount','--bind','/proc',str(root/'proc')],check=True)
random_device=root/'dev/urandom'
made_random=not random_device.exists()
if made_random:os.mknod(random_device,stat.S_IFCHR|0o666,os.makedev(1,9))
env=os.environ.copy();env['MIBS']=''
def run(args,**kwargs):return subprocess.run(args,env=env,capture_output=True,text=True,**kwargs)
def chroot(*args,**kw):return run(['chroot',str(root),*args],**kw)
log=open(work/'snmp.log','w');agent=None;server=None
directory=root/'etc/chester-management/snmp';directory.mkdir(parents=True,exist_ok=True);directory.chmod(0o700)
auth=secrets.token_hex(12);privacy=secrets.token_hex(12)
(directory/'snmpd.conf').write_text(f'createUser fixture SHA-256 {auth} AES {privacy}\n');(directory/'snmpd.conf').chmod(0o600)
runtime=root/'var/run/chester-management';runtime.mkdir(parents=True,exist_ok=True)
# Use the actual production renderer with fixture-only UCI and LAN query tools.
tools=work/'bin';tools.mkdir()
def script(name,text):path=tools/name;path.write_text(text);path.chmod(0o755)
script('uci','''#!/bin/sh
case "$*" in
*bind_address*) echo 127.0.0.1;;
*snmp_user*) echo fixture;;
*snmp_write*) cat "'''+str(work/'write')+'''";;
*) exit 1;; esac
''')
script('ubus','#!/bin/sh\necho fixture\n')
script('jsonfilter','#!/bin/sh\ncat >/dev/null; echo 127.0.0.1\n')
(work/'write').write_text('1\n')
renderer=work/'renderer'
text=(repo/'payload/usr/sbin/chester-management').read_text().replace('data=/etc/chester-management','data='+str(root/'etc/chester-management')).replace('runtime=/var/run/chester-management','runtime='+str(runtime))
renderer.write_text(text)
render_env=env.copy();render_env['PATH']=str(tools)+':'+env['PATH']
subprocess.run(['sh',str(renderer),'render-snmp'],env=render_env,check=True)
config=runtime/'snmpd.conf';text=config.read_text().replace(str(root),'').replace('udp:127.0.0.1:161','udp:127.0.0.1:1161');config.write_text(text)
base=['-v3','-l','authPriv','-u','fixture','-a','SHA-256','-A',auth,'-x','AES','-X',privacy,'-t','1','-r','1','udp:127.0.0.1:1161']
def start():
    agent_env=env.copy();agent_env['SNMP_PERSISTENT_DIR']='/etc/chester-management/snmp'
    agent=subprocess.Popen(['chroot',str(root),'/usr/sbin/snmpd','-f','-Lo','-C','-c','/var/run/chester-management/snmpd.conf'],env=agent_env,stdout=log,stderr=log)
    for _ in range(30):
        if agent.poll() is not None:raise RuntimeError('Target SNMP agent exited; inspect snmp.log')
        if run(['snmpget',*base,'.1.3.6.1.2.1.1.1.0']).returncode==0:return agent
        time.sleep(.1)
    agent.terminate();agent.wait();raise RuntimeError('SNMP did not become ready')
try:
    agent=start()
    assert run(['snmpget',*base,'.1.3.6.1.2.1.1.3.0']).returncode==0
    interfaces=run(['snmpwalk',*base,'.1.3.6.1.2.1.2.2.1.2'])
    assert interfaces.returncode==0 and 'STRING:' in interfaces.stdout,interfaces.stdout
    memory=run(['snmpget',*base,'.1.3.6.1.4.1.2021.4.6.0'])
    assert memory.returncode==0 and 'INTEGER:' in memory.stdout,memory.stdout
    for oid,value in [('4','Chester test contact'),('5','Chester-SNMP-test'),('6','Test bench')]:
        assert run(['snmpset',*base,'.1.3.6.1.2.1.1.'+oid+'.0','s',value]).returncode==0
    assert run(['snmpset',*base,'.1.3.6.1.2.1.2.2.1.7.1','i','2']).returncode!=0
    assert run(['snmpget','-v2c','-c','public','-t','.2','-r','0','udp:127.0.0.1:1161','.1.3.6.1.2.1.1.1.0']).returncode!=0
    agent.terminate();agent.wait(timeout=5);agent=start()
    assert not any(line.startswith('createUser ') for line in (directory/'snmpd.conf').read_text().splitlines())
    for oid,value in [('4','Chester test contact'),('5','Chester-SNMP-test'),('6','Test bench')]:
        result=run(['snmpget','-Oqv',*base,'.1.3.6.1.2.1.1.'+oid+'.0']);assert value in result.stdout,result.stdout
    agent.terminate();agent.wait(timeout=5)
    # Re-render monitor permissions and verify the same authenticated SET fails.
    config.write_text(config.read_text().replace('exact chesterRead chesterWrite none','exact chesterRead none none'))
    agent=start()
    assert run(['snmpset',*base,'.1.3.6.1.2.1.1.5.0','s','Denied']).returncode!=0
    agent.terminate();agent.wait(timeout=5)
    server=subprocess.Popen(['chroot',str(root),'/usr/bin/iperf3','-s','-1','-B','127.0.0.1','-p','15201'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    time.sleep(.5)
    result=chroot('/usr/bin/iperf3','-c','127.0.0.1','-p','15201','-t','1','-J')
    assert result.returncode==0,result.stderr+result.stdout
    server.wait(timeout=10)
    data=json.loads(result.stdout);assert data['end']['sum_received']['bytes']>0
    result=chroot('/usr/libexec/chester-netconf-server','-h');assert result.returncode==0,result.stderr
    print('PASS: target SNMPv3 monitoring/SET persistence/write restrictions/v2c rejection and iperf3 TCP transfer; target NETCONF server loads.')
finally:
    if agent and agent.poll() is None:agent.terminate();agent.wait(timeout=5)
    if server and server.poll() is None:server.terminate();server.wait(timeout=5)
    log.close();subprocess.run(['umount',str(root/'proc')],check=True)
    if made_random:random_device.unlink()
