'use strict';
const OWNER='wifiwan-v1';
function values(v) {return type(v)=='array'?v:split(v || '',/[[:space:]]+/);}
function bytes(s) {return length(s || '');}
export function settings(ctx) {
 let s=ctx.get_all('wireless','chester_wifiwan') || {};
 return {enabled:ctx.get('chester_wifiwan','main','enabled')=='1',configured:s.chester_managed==OWNER,
  radio:s.device || '',ssid:s.ssid || '',bssid:s.bssid || '',security:s.encryption || 'psk2',hidden:s.hidden=='1',has_key:!!bytes(s.key)};
};
export function validate(ctx,a,radios) {
 if(a.enabled!='0' && a.enabled!='1') return 'Invalid WiFi as WAN state.';
 for(let p in ['wireless','network','firewall','travelmate','chester_wifiwan']) if(length(ctx.changes(p) || {})) return 'Finish pending network/WiFi changes before applying.';
 for(let pair in [['wireless','chester_wifiwan'],['network','wifiwan'],['network','wifiwan6'],['travelmate','chester_wifiwan']]) {
  if(ctx.get(pair[0],pair[1]) && ctx.get(pair[0],pair[1],'chester_managed')!=OWNER) return 'A customer configuration already uses '+pair[1]+'.';
 }
 if(a.enabled=='0') return null;
 if(!match(a.radio || '',/^[A-Za-z0-9_]{1,32}$/) || ctx.get('wireless',a.radio)!='wifi-device') return 'Choose an existing radio.';
 let selected=null;
 for(let radio in radios) if(radio.name==a.radio) selected=radio;
 if(!selected?.station_supported) return 'This radio has not reported client-mode support.';
 if(ctx.get('wireless',a.radio,'disabled')=='1') return 'Enable the chosen radio on the WiFi page first.';
 if(bytes(a.ssid)<1 || bytes(a.ssid)>32 || match(a.ssid,/[[:cntrl:]]/)) return 'Network name must be 1–32 bytes without control characters.';
 if(a.bssid && !match(a.bssid,/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/)) return 'Invalid upstream access-point address.';
 if(index(['none','psk2','sae','sae-mixed'],a.security)<0) return 'Choose Open, WPA2, WPA3 or WPA2/WPA3 Personal.';
 let old=settings(ctx),key=a.key || '';
 if(!bytes(key) && a.keep_key=='1' && old.ssid==a.ssid && old.security==a.security) key=ctx.get('wireless','chester_wifiwan','key') || '';
 if(a.security!='none' && (!((bytes(key)>=8 && bytes(key)<=63) || (a.security=='psk2' && match(key,/^[0-9A-Fa-f]{64}$/))) || match(key,/[[:cntrl:]]/))) return 'Enter a valid password (8–63 bytes, or a WPA2 hexadecimal key).';
 let conflict=null;
 ctx.foreach('wireless','wifi-iface',function(s) {
  if(s['.name']=='chester_wifiwan' || s.disabled=='1') return;
  let shares=index(values(s.device),a.radio)>=0;
  for(let other in radios) if(other.phy && other.phy==selected.phy && index(values(s.device),other.name)>=0) shares=true;
  if(shares && s.mlo=='1') conflict='This radio is in the MLO network. Choose a free radio or disable MLO on the WiFi page first.';
  if(shares && s.mode=='sta') conflict='Another client connection already uses this radio. Keep it or remove it before creating WiFi as WAN.';
 });
 if(conflict) return conflict;
 let travelmateBusy=ctx.get('travelmate','global','trm_enabled')=='1' && ctx.get('travelmate','global','chester_managed')!=OWNER;
 ctx.foreach('travelmate','uplink',function(s){if(s['.name']!='chester_wifiwan')travelmateBusy=true;});
 if(travelmateBusy) return 'An existing Travelmate configuration is in use; it will not be overwritten.';
 let zone=false;
 ctx.foreach('firewall','zone',function(s){if(s.name=='wan')zone=true;});
 if(!zone) return 'Configure a WAN firewall zone before adding this uplink.';
 return null;
};
function capture(ctx,p,s,keys) {
 let old=ctx.get_all(p,s),copy={};
 if(old) for(let key,value in old) if(substr(key,0,1)!='.') copy[key]=value;
 return {package:p,section:s,type:old?.['.type'],old:copy,keys:keys || null};
}
export function backup(ctx) {
 let result=[];
 for(let pair in [['wireless','chester_wifiwan'],['network','wifiwan'],['network','wifiwan6'],['travelmate','chester_wifiwan'],['chester_wifiwan','main']]) push(result,capture(ctx,pair[0],pair[1]));
 push(result,capture(ctx,'travelmate','global',['trm_enabled','trm_iface','trm_laniface','trm_radio','trm_captive','trm_randomize','trm_autoadd','trm_netcheck','trm_proactive','trm_vpn','trm_mail','trm_debug','trm_maxretry','trm_maxwait','trm_timeout','chester_managed']));
 ctx.foreach('firewall','zone',function(z){if(z.name=='wan')push(result,capture(ctx,'firewall',z['.name'],['network']));});
 return result;
};
function section(ctx,p,s,type,fields) {
 if(!ctx.get(p,s)) ctx.set(p,s,type);
 for(let key,value in fields) ctx.set(p,s,key,value);
}
export function apply(ctx,a) {
 if(a.enabled=='0') {
  if(ctx.get('wireless','chester_wifiwan'))ctx.set('wireless','chester_wifiwan','disabled','1');
  section(ctx,'chester_wifiwan','main','wifiwan',{enabled:'0',chester_managed:OWNER});
  if(ctx.get('travelmate','global','chester_managed')==OWNER)ctx.set('travelmate','global','trm_enabled','0');
  if(ctx.get('travelmate','chester_wifiwan'))ctx.set('travelmate','chester_wifiwan','enabled','0');
 } else {
  let key=a.key || '';
  if(!bytes(key) && a.keep_key=='1') key=ctx.get('wireless','chester_wifiwan','key') || '';
  section(ctx,'wireless','chester_wifiwan','wifi-iface',{device:a.radio,mode:'sta',network:'wifiwan',ssid:a.ssid,encryption:a.security,
   disabled:'1',hidden:a.hidden=='1'?'1':'0',chester_managed:OWNER});
  if(a.bssid)ctx.set('wireless','chester_wifiwan','bssid',uc(a.bssid));else ctx.delete('wireless','chester_wifiwan','bssid');
  if(a.security!='none')ctx.set('wireless','chester_wifiwan','key',key);else ctx.delete('wireless','chester_wifiwan','key');
  if(a.security=='sae' || a.security=='sae-mixed'){
   ctx.set('wireless','chester_wifiwan','ieee80211w',a.security=='sae'?'2':'1');ctx.set('wireless','chester_wifiwan','sae_pwe','1');
  }else{ctx.delete('wireless','chester_wifiwan','ieee80211w');ctx.delete('wireless','chester_wifiwan','sae_pwe');}
  section(ctx,'network','wifiwan','interface',{proto:'dhcp',metric:'30',ipv6:'0',chester_managed:OWNER});
  section(ctx,'network','wifiwan6','interface',{proto:'dhcpv6',device:'@wifiwan',metric:'30',reqaddress:'try',reqprefix:'auto',chester_managed:OWNER});
  section(ctx,'chester_wifiwan','main','wifiwan',{enabled:'1',radio:a.radio,chester_managed:OWNER});
  section(ctx,'travelmate','global','travelmate',{trm_enabled:'1',trm_iface:'wifiwan',trm_laniface:'lan',trm_radio:a.radio,
   trm_captive:'0',trm_randomize:'0',trm_autoadd:'0',trm_netcheck:'0',trm_proactive:'0',trm_vpn:'0',trm_mail:'0',trm_debug:'0',
   trm_maxretry:'3',trm_maxwait:'30',trm_timeout:'60',chester_managed:OWNER});
  section(ctx,'travelmate','chester_wifiwan','uplink',{enabled:'1',device:a.radio,ssid:a.ssid,bssid:a.bssid || '',chester_managed:OWNER});
  ctx.foreach('firewall','zone',function(z){
   if(z.name!='wan')return;
   let networks=[];
   for(let value in values(z.network))for(let name in split(replace(value,/['\"]/g,''),/[[:space:]]+/))if(length(name) && index(networks,name)<0)push(networks,name);
   for(let name in ['wifiwan','wifiwan6'])if(index(networks,name)<0)push(networks,name);
   ctx.set('firewall',z['.name'],'network',networks);
  });
 }
 for(let p in ['wireless','network','firewall','travelmate','chester_wifiwan'])if(ctx.commit(p)!==true)die('Could not commit WiFi uplink configuration.\n');
};
export function restore(ctx,records) {
 for(let record in records) {
  if(record.package=='firewall' && record.keys) {
   let current=[];for(let v in values(ctx.get('firewall',record.section,'network')))for(let n in split(v,/[[:space:]]+/))if(length(n))push(current,n);
   let old=[];for(let v in values(record.old.network))for(let n in split(v,/[[:space:]]+/))if(length(n))push(old,n);
   let merged=filter(current,n=>index(['wifiwan','wifiwan6'],n)<0 || index(old,n)>=0);
   for(let n in old)if(index(merged,n)<0)push(merged,n);
   if(join(' ',merged)==join(' ',old)) {
    if(record.old.network!=null)ctx.set('firewall',record.section,'network',record.old.network);else ctx.delete('firewall',record.section,'network');
   }else ctx.set('firewall',record.section,'network',merged);
  } else if(record.keys) {
   for(let key in record.keys) {
    if(record.old[key]!=null)ctx.set(record.package,record.section,key,record.old[key]);
    else ctx.delete(record.package,record.section,key);
   }
  } else {
   ctx.delete(record.package,record.section);
   if(record.type){ctx.set(record.package,record.section,record.type);for(let key,value in record.old)ctx.set(record.package,record.section,key,value);}
  }
 }
 for(let p in ['wireless','network','firewall','travelmate','chester_wifiwan'])ctx.commit(p);
};
