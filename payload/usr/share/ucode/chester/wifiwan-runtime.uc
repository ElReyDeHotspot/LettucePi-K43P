 'use strict';
import {cursor} from 'uci';
import {connect} from 'ubus';
import {readfile,writefile,mkdir,chmod,rename,unlink,rmdir,popen} from 'fs';
import {settings,validate,backup,apply,restore} from '/usr/share/ucode/chester/wifiwan.uc';
import {resolve} from '/usr/share/ucode/chester/uplink.uc';
const DIR='/etc/chester-wifiwan',JOURNAL=DIR+'/transaction.json',LOCK=DIR+'/lock';
function readjournal(){try{return json(readfile(JOURNAL) || 'null');}catch(e){return null;}}
function save(j){let text=sprintf('%J',j);if(writefile(JOURNAL+'.new',text)!==length(text))die('Cannot write the complete recovery journal.');chmod(JOURNAL+'.new',0600);if(!rename(JOURNAL+'.new',JOURNAL))die('Cannot save uplink transaction.');}
function command(cmd){let f=popen(cmd,'r');if(!f)return '';let out=f.read('all') || '';f.close();return out;}
function bus(){let b=connect();if(!b)die('Router status service is unavailable.');return b;}
function safejob(j){return j?{id:j.id,phase:j.phase,deadline:j.deadline,error:j.error || ''}:null;}
export function radios(){
 let ctx=cursor(),b=bus(),state=b.call('network.wireless','status',{}) || {},out=[];
 ctx.foreach('wireless','wifi-device',function(s){
  let live=state[s['.name']] || {},iface=live.interfaces?.[0]?.ifname || '';
  let phy=match(iface,/^[A-Za-z0-9_.:-]+$/)?trim(readfile('/sys/class/net/'+iface+'/phy80211/name') || ''):'',supported=false;
  if(match(phy,/^phy[0-9]+$/))supported=!!match(command('iw phy '+phy+' info 2>/dev/null'),/\* managed/);
  push(out,{name:s['.name'],band:s.band || live.config?.band || '',phy:phy,ifname:iface,
   enabled:s.disabled!='1' && live.up===true,station_supported:supported});
 });b.disconnect();return out;
};
function scanstatus(){let s=null;try{s=json(readfile(DIR+'/scan.json') || 'null');}catch(e){}if(s?.phase=='running' && time()-s.timestamp>60){s.phase='failed';s.error='Scan timed out. Try again.';}return s;}
export function status(){
 let ctx=cursor(),b=bus(),cfg=settings(ctx),dump=b.call('network.interface','dump',{})?.interface || [];
 let link=resolve(ctx,dump,'wifiwan'),wifi=b.call('network.wireless','status',{}) || {},assoc={};
 for(let name,radio in wifi)for(let iface in radio.interfaces || [])if(iface.section=='chester_wifiwan' && match(iface.ifname,/^[A-Za-z0-9_.:-]+$/)){
  let text=command('iw dev '+iface.ifname+' link 2>/dev/null'),signal=match(text,/signal: ([0-9.-]+)/),freq=match(text,/freq: ([0-9]+)/);
  assoc={signal:signal?+signal[1]:null,frequency:freq?+freq[1]:null};
 }
 b.disconnect();let j=readjournal();
 return {config:cfg,radios:radios(),connection:link,association:{signal:assoc.signal,channel:assoc.channel,frequency:assoc.frequency,ssid:assoc.ssid,mode:assoc.mode},job:safejob(j),
  scan_result:scanstatus(),manager_installed:!!readfile('/usr/bin/travelmate-service.sh')};
};

export function scan(name){
 let selected=null;for(let radio in radios())if(radio.name==name)selected=radio;
 if(!selected?.enabled || !selected.ifname)return {success:false,error:'Choose an enabled radio.'};
 let prior=scanstatus();if(prior?.phase=='running')return {success:false,error:'A scan is already running.'};
 mkdir(DIR,0700);chmod(DIR,0700);writefile(DIR+'/scan.json',sprintf('%J',{phase:'running',timestamp:time(),radio:name}));
 command('/usr/libexec/chester-wifiwan-worker scan '+name+' >/dev/null 2>&1 &');return {success:true,queued:true};
};
function scanworker(name){
 let selected=null;for(let radio in radios())if(radio.name==name)selected=radio;
 if(!selected)return;
 let b=bus(),response=b.call('iwinfo','scan',{device:selected.ifname}),networks=[];b.disconnect();
 for(let s in response?.results || []){
  if(selected.band=='2g' && s.band!=2)continue;if(selected.band=='5g' && s.band!=5)continue;
  let auth=s.encryption?.authentication || [],security=!s.encryption?.enabled?'none':index(auth,'sae')>=0?'sae':index(auth,'psk')>=0?'psk2':'unsupported';
  push(networks,{ssid:s.ssid || '',bssid:s.bssid,signal:s.signal,channel:s.channel,band:s.band,security:security});
 }
 writefile(DIR+'/scan.json',sprintf('%J',{phase:response?.results?'completed':'failed',timestamp:time(),radio:name,networks:networks,error:response?.results?'':'The radio could not complete a scan.'}));
}
export function start(a){
 let ctx=cursor(),error=validate(ctx,a,radios());if(error)return {success:false,error:error};
 if(!readfile('/usr/bin/travelmate-service.sh'))return {success:false,error:'The WiFi as WAN manager is not installed.'};
 mkdir(DIR,0700);chmod(DIR,0700);
 if(!mkdir(LOCK,0700))return {success:false,error:'Another WiFi as WAN change is pending. Wait for completion or rollback.'};
 let id=replace(trim(readfile('/proc/sys/kernel/random/uuid') || ''),/-/g,'');
 if(!match(id,/^[a-f0-9]{32}$/)){rmdir(LOCK);return {success:false,error:'Cannot prepare a secure transaction.'};}
 let j={id:id,phase:'queued',deadline:time()+150,request:a,records:backup(ctx)};
 try{save(j);}catch(e){rmdir(LOCK);return {success:false,error:'Cannot save the recovery journal.'};}
 command('/usr/libexec/chester-wifiwan-worker apply '+id+' >/dev/null 2>&1 &');
 return {success:true,id:id,deadline:j.deadline};
};
export function confirm(id){
 let j=readjournal();if(!j || j.id!=id || j.phase!='waiting' || time()>j.deadline)return {success:false,error:'No matching pending connection.'};
 let s=status();if(j.request.enabled=='1' && !s.connection.ready)return {success:false,error:'Waiting for the WiFi address.'};
 // A reachable browser explicitly confirms the completed connection.
 writefile(DIR+'/confirm',id);chmod(DIR+'/confirm',0600);return {success:true};
};
function activate(ctx){
 command('ubus call network reload >/dev/null 2>&1; /etc/init.d/firewall reload >/dev/null 2>&1; wifi reload >/dev/null 2>&1');
 if(ctx.get('chester_wifiwan','main','enabled')=='1')command('/etc/init.d/travelmate enable; /etc/init.d/travelmate restart >/dev/null 2>&1');
 else command('/etc/init.d/travelmate disable');
}
export function worker(mode,id){
 if(mode=='scan'){scanworker(id);return;}
 let j=readjournal();if(!j)return;
 if((mode=='recover' || mode=='boot-recover') && index(['queued','applying','waiting','recovery_failed'],j.phase)<0){rmdir(LOCK);return;}
 if(mode=='apply' && (j.id!=id || j.phase!='queued'))return;
 let ctx=cursor(),done=false;
 try{
  if(mode=='recover' || mode=='boot-recover')die('Interrupted transaction.');
  let error=validate(ctx,j.request,radios());if(error)die(error);
  j.phase='applying';save(j);
  command('/etc/init.d/travelmate stop >/dev/null 2>&1');
  apply(ctx,j.request);activate(ctx);j.phase='waiting';save(j);
  while(time()<j.deadline){
   if(trim(readfile(DIR+'/confirm') || '')==j.id){done=true;break;}
   command('sleep 2');
  }
  if(!done)die('The connection was not confirmed before the deadline.');
  j.phase='completed';
 }catch(e){
  command('/etc/init.d/travelmate stop >/dev/null 2>&1');
  try{restore(cursor(),j.records);if(mode=='boot-recover'){command('/etc/init.d/travelmate '+(cursor().get('chester_wifiwan','main','enabled')=='1'?'enable':'disable'));}else activate(cursor());j.phase='rolled_back';j.error='The change was rolled back because it was not confirmed or could not be applied.';}
  catch(e){j.phase='recovery_failed';j.error='Recovery needs attention. The private recovery journal is retained.';save(j);return;}
 }
 // Neither current nor previous passwords survive in a completed job record.
 delete j.request;delete j.records;save(j);unlink(DIR+'/confirm');rmdir(LOCK);
};
