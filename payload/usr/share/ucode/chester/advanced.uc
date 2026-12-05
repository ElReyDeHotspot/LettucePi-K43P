 'use strict';
import {cursor} from 'uci';
import {connect} from 'ubus';
import {readfile,writefile,stat,mkdir,chmod,rmdir,unlink,popen} from 'fs';
const DIR='/tmp/chester-advanced';
function exists(path){return !!stat(path);}
function readjson(path){try{return json(readfile(path) || 'null');}catch(e){return null;}}
function writejson(path,data){writefile(path,sprintf('%J',data));chmod(path,0600);}
function command(cmd){let f=popen(cmd+' 2>&1','r');if(!f)return {rc:1,text:''};let text=f.read('all') || '',rc=f.close();return {rc:rc,text:text};}
function lan(){let b=connect(),s=b?.call('network.interface.lan','status',{});if(b)b.disconnect();return s?.['ipv4-address']?.[0]?.address || '';}
function number(s,lo,hi){return !!match(s || '',/^[0-9]+$/) && +s>=lo && +s<=hi;}
export function validate(a){
 if(index(['snmp','netconf','iperf-client','iperf-server'],a.kind)<0)return 'Choose a supported tool.';
 if(a.kind=='snmp' || a.kind=='netconf'){
  if(a.enabled!='0' && a.enabled!='1')return 'Invalid enabled setting.';
  if(index(['monitor','operator'],a.role)<0)return 'Choose monitoring or monitoring plus configuration.';
  if(length(cursor().changes('chester_management') || {}))return 'Finish pending management changes before saving.';
  if(a.kind=='snmp'){
   if(!match(a.username || '',/^[A-Za-z][A-Za-z0-9_-]{0,31}$/))return 'Enter a username starting with a letter (up to 32 characters).';
   if(a.auth || a.privacy)for(let secret in [a.auth,a.privacy])if(!match(secret || '',/^[a-zA-Z0-9_@%+=:,./!-]{12,64}$/))return 'Use 12–64 password characters: letters, numbers or _ @ % + = : , . / ! -';
   let ctx=cursor();if(a.enabled=='1' && !a.auth && (!exists('/etc/chester-management/snmp/snmpd.conf') || ctx.get('chester_management','main','snmp_user')!=a.username))return 'Provision both SNMP passwords for this username.';
  }else if(a.public_key && (!match(a.public_key,/^(ssh-ed25519|ssh-rsa) [A-Za-z0-9+\/=]+([[:space:]][^\r\n]*)?$/) || length(a.public_key)>4096))return 'Enter one Ed25519 or RSA OpenSSH public key.';
  else if(a.enabled=='1' && !a.public_key && !exists('/etc/chester-management/controller.pub'))return 'Enter the controller public key first.';
 }else{
  if(!number(a.port,1024,65535))return 'Use a port from 1024 to 65535.';
  if(a.kind=='iperf-client'){
   if(!match(a.host || '',/^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/))return 'Enter an IPv4 address or hostname.';
   if(!number(a.duration,2,30))return 'Test duration must be 2–30 seconds.';
   if(index(['upload','reverse','udp'],a.mode)<0)return 'Choose upload, reverse or UDP.';
   if(!number(a.bandwidth,0,10000))return 'Bandwidth must be 0–10000 Mbps (0 means unlimited).';
  }
 }
 return null;
};
export function status(){
 let ctx=cursor(),job=readjson(DIR+'/job.json'),iperf=readjson(DIR+'/iperf.json');
 if(iperf?.phase=='running' && !exists('/proc/'+iperf.pid)){iperf.phase='completed';}
 let result=readjson(DIR+'/iperf-result.json');
 return {address:lan(),snmp:{installed:exists('/usr/sbin/snmpd'),enabled:ctx.get('chester_management','main','snmp_enabled')=='1',username:ctx.get('chester_management','main','snmp_user') || '',role:ctx.get('chester_management','main','snmp_write')=='1'?'operator':'monitor',provisioned:exists('/etc/chester-management/snmp/snmpd.conf')},
 netconf:{installed:exists('/usr/libexec/chester-netconf-server'),enabled:ctx.get('chester_management','main','netconf_enabled')=='1',role:ctx.get('chester_management','main','netconf_role') || 'monitor',provisioned:exists('/etc/chester-management/controller.pub')},
 iperf:{installed:exists('/usr/bin/iperf3'),job:iperf,result:result},job:job};
};
export function start(a){
 let error=validate(a);if(error)return {success:false,error:error};
 let s=status(),tool=a.kind=='snmp'?s.snmp:a.kind=='netconf'?s.netconf:s.iperf;if(!tool.installed)return {success:false,error:'This tool is not installed.'};
 mkdir(DIR,0700);chmod(DIR,0700);
 let iperf=index(['iperf-client','iperf-server'],a.kind)>=0;
 if(!mkdir(DIR+(iperf?'/iperf-lock':'/lock'),0700))return {success:false,error:'Wait for the current operation to finish.'};
 if(iperf)unlink(DIR+'/iperf-result.json');
 writejson(DIR+(iperf?'/iperf-request.json':'/request.json'),a);
 writejson(DIR+(iperf?'/iperf.json':'/job.json'),{phase:'queued',kind:a.kind});
 command((iperf?'/usr/libexec/chester-iperf-job':'/usr/libexec/chester-advanced-worker')+' >/dev/null 2>&1 &');return {success:true};
};
export function stopiperf(){
 let j=readjson(DIR+'/iperf.json');
 if(!j || !match(''+j.pid,/^[0-9]+$/) || !j.start)return {success:false,error:'No owned iperf3 job is running.'};
 let current=split(trim(readfile('/proc/'+j.pid+'/stat') || ''),' ');
 if(current[21]!=j.start)return {success:false,error:'The test process has already exited.'};
 command('kill -TERM '+j.pid);return {success:true};
};
export function worker(){
 let a=readjson(DIR+'/request.json');unlink(DIR+'/request.json');if(!a)return;
 let error=validate(a);if(error){writejson(DIR+'/job.json',{phase:'failed',error:error});rmdir(DIR+'/lock');return;}
 let ctx=cursor(),oldfile=readfile('/etc/config/chester_management'),had=exists('/etc/chester-management'),oldready=exists('/etc/chester-management/netconf-ready');
 writejson(DIR+'/job.json',{phase:'running',kind:a.kind});
 let snapshot=command('tar czf '+DIR+'/backup.tar.gz -C / etc/config/chester_management'+(had?' etc/chester-management':'')+' 2>/dev/null');
 if(snapshot.rc!=0){writejson(DIR+'/job.json',{phase:'failed',error:'Cannot back up management settings.'});rmdir(DIR+'/lock');return;}
 try{
  command('/etc/init.d/chester_management stop');
  let address=lan();if(!match(address,/^[0-9.]+$/) || address=='0.0.0.0')die('LAN address unavailable.');
  ctx.set('chester_management','main','bind_address',address);
  ctx.set('chester_management','main',a.kind+'_enabled','0');ctx.commit('chester_management');
  if(a.kind=='snmp'){
   if(a.auth){
    // Only a validated new credential request rotates existing SNMP state.
    command('mkdir -p /etc/chester-management/snmp; chmod 700 /etc/chester-management/snmp');unlink('/etc/chester-management/snmp/snmpd.conf');
    writefile(DIR+'/secrets',a.auth+'\n'+a.privacy+'\n');chmod(DIR+'/secrets',0600);
    let r=command('/usr/sbin/chester-management snmp-user-stdin '+a.username+' '+a.role+' < '+DIR+'/secrets');unlink(DIR+'/secrets');if(r.rc!=0)die('Could not provision SNMP credentials.');
   }else{
    ctx=cursor();ctx.set('chester_management','main','snmp_user',a.username);ctx.set('chester_management','main','snmp_write',a.role=='operator'?'1':'0');ctx.commit('chester_management');
   }
  }else if(a.public_key || (a.enabled=='1' && (trim(readfile('/etc/chester-management/netconf-ready') || '')!=address+' '+a.role))){
   let key=a.public_key;
   if(!key){let stored=trim(readfile('/etc/chester-management/controller.pub') || '');key='ssh-rsa '+stored;}
   writefile(DIR+'/controller.pub',key+'\n');chmod(DIR+'/controller.pub',0600);
   let r=command('/usr/sbin/chester-management netconf-key '+DIR+'/controller.pub '+a.role);unlink(DIR+'/controller.pub');if(r.rc!=0){writefile(DIR+'/private-error',r.text);chmod(DIR+'/private-error',0600);die('Could not provision NETCONF.');}
  }
  if(a.kind=='netconf'){ctx=cursor();ctx.set('chester_management','main','netconf_role',a.role);ctx.commit('chester_management');}
  let r=command('/usr/sbin/chester-management '+(a.enabled=='1'?'enable':'disable')+' '+a.kind);if(r.rc!=0)die('Could not apply the management service settings.');
  writejson(DIR+'/job.json',{phase:'completed',kind:a.kind});
 }catch(e){
  command('/etc/init.d/chester_management stop');
  // A dedicated directory is replaced from its private pre-change archive.
  command('rm -rf /etc/chester-management; tar xzf '+DIR+'/backup.tar.gz -C /');
  if(oldready)command('/usr/libexec/chester-netconf-setup >/dev/null 2>&1');
  command('/etc/init.d/chester_management restart');
  writejson(DIR+'/job.json',{phase:'failed',kind:a.kind,error:'The operation failed; previous management settings were restored.'});
 }
 unlink(DIR+'/backup.tar.gz');unlink(DIR+'/secrets');rmdir(DIR+'/lock');
};
