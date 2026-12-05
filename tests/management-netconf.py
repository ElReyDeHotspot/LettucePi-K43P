#!/usr/bin/env python3
"""Real NETCONF-over-SSH integration on an isolated host datastore, not a router.

Uses native builds of the same upstream versions as the pinned target APKs.
Run with --prefix <native stack prefix> --server <netopeer2-server> --work <fresh dir>.
"""
from pathlib import Path
import argparse,json,os,selectors,subprocess,time,xml.etree.ElementTree as ET
p=argparse.ArgumentParser();p.add_argument('--prefix',required=True);p.add_argument('--server',required=True);p.add_argument('--work',required=True);a=p.parse_args()
repo=Path(__file__).resolve().parents[1];work=Path(a.work).resolve();work.mkdir()
prefix=Path(a.prefix).resolve();env=os.environ.copy()
for folder in ['data','repository','shm','bin']:(work/folder).mkdir()
env.update(PATH=str(work/'bin')+':'+str(prefix/'bin')+':'+env['PATH'],LD_LIBRARY_PATH=str(prefix/'lib'),
           SYSREPO_REPOSITORY_PATH=str(work/'repository'),SYSREPO_SHM_DIR=str(work/'shm'),SYSREPO_SHM_PREFIX='chester-test',
           CHESTER_MANAGEMENT_DIR=str(work/'data'),CHESTER_MODELS=str(repo/'payload/usr/share/chester-management/modules'),
           CHESTER_ROUTER_MODEL=str(repo/'payload/usr/share/chester-management/chester-router.yang'),
           CHESTER_READY_FILE=str(work/'backend.pid'))
def run(args,**kw):return subprocess.run(args,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kw)
def script(path,text):path.write_text(text);path.chmod(0o755)
script(work/'bin/uci', '#!/bin/sh\ncase "$*" in *bind_address*) echo 127.0.0.1;; *netconf_role*) cat "'+str(work/'role')+'";; *) exit 1;; esac\n')
(work/'role').write_text('operator\n')
run(['ssh-keygen','-q','-t','ed25519','-N','','-f',str(work/'client')])
(work/'data/controller.pub').write_text((work/'client.pub').read_text().split()[1]+'\n')
try:run(['sh',str(repo/'payload/usr/libexec/chester-netconf-setup')])
except subprocess.CalledProcessError as e:
    (work/'setup.log').write_bytes(e.stdout+e.stderr);raise RuntimeError('NETCONF setup failed; see '+str(work/'setup.log')) from None
backend=work/'backend'
run(['gcc','-DCHESTER_TEST','-Wall','-Wextra','-Werror','-I'+str(prefix/'include'),str(repo/'integrations/management/backend.c'),
     '-L'+str(prefix/'lib'),'-lsysrepo','-lyang','-o',str(backend)])
initial=dict(hostname='Chester-fixture',timezone='UTC0',zonename='UTC',contact='',location='')
(work/'config.json').write_text(json.dumps(initial))
helper=work/'helper.py'
script(helper, '''#!/usr/bin/python3
from pathlib import Path
import sys,json
root=Path(__file__).parent
config=root/'config.json';backup=root/'backup.json'
fields=['hostname','timezone','zonename','contact','location']
action=sys.argv[1]
if action=='get':print(json.loads(config.read_text())[sys.argv[2]])
elif action=='apply':
 backup.write_bytes(config.read_bytes())
 if (root/'fail-apply').exists():sys.exit(1)
 config.write_text(json.dumps(dict(zip(fields,sys.argv[2:]))))
elif action in ('recover','abort'):
 if backup.exists():config.write_bytes(backup.read_bytes());backup.unlink()
elif action=='done':backup.unlink(missing_ok=True)
else:sys.exit(2)
''')
env['CHESTER_SYSTEM_HELPER']=str(helper)
log=open(work/'runtime.log','wb')
children=[]
def start_backend():
    child=subprocess.Popen([str(backend)],env=env,stdout=log,stderr=log);children.append(child)
    for _ in range(50):
        if (work/'backend.pid').exists():return child
        if child.poll() is not None:raise RuntimeError('Backend failed; see runtime.log')
        time.sleep(.1)
    raise RuntimeError('Backend readiness timeout')
NS='urn:ietf:params:xml:ns:netconf:base:1.0';CHESTER='urn:chester:params:xml:ns:yang:chester-router'
class Client:
    def __init__(self):
        self.proc=subprocess.Popen(['ssh','-T','-s','-p','830','-i',str(work/'client'),'-oBatchMode=yes',
              '-oStrictHostKeyChecking=no','-oUserKnownHostsFile='+str(work/'known_hosts'),
              'chester-netconf@127.0.0.1','netconf'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=log,env=env)
        children.append(self.proc);self.buffer=b'';self.counter=0
        hello=self.frame();assert b'<hello' in hello
        assert b':url:' not in hello and b':startup:' not in hello
        self.send(f'<hello xmlns="{NS}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability></capabilities></hello>')
    def send(self,text):self.proc.stdin.write(text.encode()+b']]>]]>');self.proc.stdin.flush()
    def frame(self):
        deadline=time.monotonic()+10
        while b']]>]]>' not in self.buffer:
            if time.monotonic()>deadline:raise RuntimeError('NETCONF response timeout')
            with selectors.DefaultSelector() as selector:
                selector.register(self.proc.stdout,selectors.EVENT_READ)
                if not selector.select(.2):continue
                chunk=os.read(self.proc.stdout.fileno(),65536)
                if not chunk:raise RuntimeError('SSH closed; see runtime.log')
                self.buffer+=chunk
        result,self.buffer=self.buffer.split(b']]>]]>',1);return result
    def rpc(self,body,error=False):
        self.counter+=1;self.send(f'<rpc xmlns="{NS}" message-id="{self.counter}">{body}</rpc>')
        result=ET.fromstring(self.frame());failed=result.find('{'+NS+'}rpc-error') is not None
        assert failed==error,ET.tostring(result).decode()
        return result
    def close(self):self.rpc('<close-session/>');self.proc.wait(timeout=5)
def edit(hostname,target='running'):
    return f'<edit-config><target><{target}/></target><config><router xmlns="{CHESTER}"><system><hostname>{hostname}</hostname></system></router></config></edit-config>'
try:
    daemon=start_backend()
    server=subprocess.Popen([a.server,'-d','-v','1','-p',str(work/'server.pid')],env=env,stdout=log,stderr=log);children.append(server)
    time.sleep(1)
    client=Client()
    state=client.rpc(f'<get><filter type="subtree"><router xmlns="{CHESTER}"/></filter></get>')
    assert state.find('.//{'+CHESTER+'}uptime-seconds') is not None
    assert state.find('.//{'+CHESTER+'}interface') is not None
    client.rpc(edit('Chester-netconf-test'))
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-netconf-test'
    client.rpc(edit('bad hostname'),error=True)
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-netconf-test'
    (work/'fail-apply').touch();client.rpc(edit('Chester-failed'),error=True);(work/'fail-apply').unlink()
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-netconf-test'
    client.rpc('<lock><target><candidate/></target></lock>')
    client.rpc(edit('Chester-candidate','candidate'))
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-netconf-test'
    client.rpc('<validate><source><candidate/></source></validate>')
    client.rpc('<commit/>')
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-candidate'
    client.rpc('<unlock><target><candidate/></target></unlock>')
    client.rpc(edit('Chester-confirmed','candidate'))
    client.rpc('<commit><confirmed/><confirm-timeout>1</confirm-timeout></commit>')
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-confirmed'
    time.sleep(2)
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-candidate'
    # Authorization blocks changes to management authentication and other modules.
    client.rpc('<edit-config><target><running/></target><config><nacm xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-acm"><enable-nacm>false</enable-nacm></nacm></config></edit-config>',error=True)
    client.close()
    server.terminate();server.wait(timeout=5);daemon.terminate();daemon.wait(timeout=5)
    assert not (work/'backend.pid').exists()
    daemon=start_backend()
    assert json.loads((work/'config.json').read_text())['hostname']=='Chester-candidate'
    daemon.terminate();daemon.wait(timeout=5)
    # Re-provision a monitor role, then verify it can read but cannot write.
    (work/'role').write_text('monitor\n')
    run(['sh',str(repo/'payload/usr/libexec/chester-netconf-setup')])
    daemon=start_backend()
    server=subprocess.Popen([a.server,'-d','-v','1','-p',str(work/'server.pid')],env=env,stdout=log,stderr=log);children.append(server);time.sleep(1)
    client=Client();client.rpc('<get/>');client.rpc(edit('Denied'),error=True);client.close()
    print('PASS: real SSH NETCONF monitoring, running/candidate writes, validation, failed-write/confirmed-commit rollback, restart persistence, NACM and monitor role.')
finally:
    for child in reversed(children):
        if child.poll() is None:
            child.terminate()
            try:child.wait(timeout=5)
            except subprocess.TimeoutExpired:child.kill();child.wait()
    log.close()
