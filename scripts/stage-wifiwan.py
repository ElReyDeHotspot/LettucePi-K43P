#!/usr/bin/env python3
"""Stage WiFi WAN manager offline; preserve all installed package versions."""
from pathlib import Path
import hashlib,json,os,shutil,subprocess,tempfile
def installed(root):
 result={}
 for block in (root/'lib/apk/db/installed').read_text().split('\n\n'):
  fields={line[:1]:line[2:] for line in block.splitlines() if line[:2] in ('P:','V:')}
  if 'P' in fields:result[fields['P']]=fields['V']
 return result
def stage(root):
 root=Path(root).resolve();repo=Path(__file__).resolve().parents[1];folder=repo/'integrations/wifiwan/packages'
 records=json.loads((folder/'manifest.json').read_text());before=installed(root);world=root/'etc/apk/world';oldworld=world.read_text();apk=os.environ.get('CHESTER_APK','apk')
 with tempfile.TemporaryDirectory(prefix='chester-wifiwan-stage-') as temp:
  local=Path(temp)
  for feed in ['base','packages']:
   (local/feed).mkdir();shutil.copyfile(repo/'integrations/management/packages'/feed/'packages.adb',local/feed/'packages.adb')
   subprocess.run([apk,'verify','--keys-dir',str(root/'etc/apk/keys'),str(local/feed/'packages.adb')],check=True)
  for item in records:
   file=folder/item['file'];assert hashlib.sha256(file.read_bytes()).hexdigest()==item['sha256']
   shutil.copyfile(file,local/item['feed']/item['file'])
  repos=local/'repositories';repos.write_text(''.join(str(local/feed/'packages.adb')+'\n' for feed in ['base','packages']))
  args=[apk,'--root',str(root),'--arch','aarch64_cortex-a53','--keys-dir',str(root/'etc/apk/keys'),'--repositories-file',str(repos),'--no-network','--no-scripts','--no-commit-hooks','add']
  args += [i['name']+'='+i['version'] for i in records]
  args += [n+'='+v for n,v in before.items() if n not in {i['name'] for i in records}]
  subprocess.run(args,check=True)
 world.write_text('\n'.join(sorted(set(oldworld.splitlines())|{i['name']+'='+i['version'] for i in records}))+'\n')
 after=installed(root);assert all(after.get(n)==v for n,v in before.items()),'Existing package changed'
 for link in (root/'etc/rc.d').glob('*travelmate'):link.unlink()
 # Never start on a fresh image. Explicit page enable sets owned UCI and init.
 config=root/'etc/config/travelmate'
 config.write_text("config travelmate 'global'\n option trm_enabled '0'\n option trm_captive '0'\n")
 link=root/'etc/rc.d/S18chester_wifiwan'
 if not link.exists() and not link.is_symlink():link.symlink_to('../init.d/chester_wifiwan')
 print('WiFi WAN packages authenticated; vendor package versions preserved; manager disabled by default.')
if __name__=='__main__':
 import sys
 stage(sys.argv[1])
