'use strict';

// Transport-independent discovery shared by failover, its UI and link tests.
export function valid_name(name) {
 return !!match(name || '', /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/);
};
function list(value) { return type(value)=='array' ? value : value ? split(value, /[[:space:]]+/) : []; }
export function config(ctx) {
 return {
  enabled:ctx.get('failover','main','enabled')=='1',
  mode:ctx.get('failover','main','mode') || 'auto',
  primary:ctx.get('failover','main','primary') || 'cellular',
  backup:ctx.get('failover','main','backup') || 'wan',
  tertiary:ctx.get('failover','main','tertiary') || 'wifiwan',
  disabled_links:list(ctx.get('failover','main','disabled_link')),
  primary_weight:ctx.get('failover','main','primary_weight') || '1',
  backup_weight:ctx.get('failover','main','backup_weight') || '1',
  tertiary_weight:ctx.get('failover','main','tertiary_weight') || '1',
  targets:ctx.get('failover','main','target') || ['1.1.1.1','8.8.8.8','9.9.9.9'],
  interval:ctx.get('failover','main','interval') || '2',
  fail_count:ctx.get('failover','main','fail_count') || '1',
  recover_count:ctx.get('failover','main','recover_count') || '3',
  timeout:ctx.get('failover','main','timeout') || '1'
 };
};
function station_network(ctx,name) {
 let found=false;
 ctx.foreach('wireless','wifi-iface',function(s) {
  if(s.mode=='sta' && index(list(s.network),name)>=0) found=true;
 });
 return found;
}
export function internal_network(ctx,name,dev) {
 if(name=='lan' || name=='loopback' || dev=='br-lan' || dev=='lo') return true;
 let internal=false;
 ctx.foreach('firewall','zone',function(z) {
  if(z.name=='lan' && index(list(z.network),name)>=0) internal=true;
 });
 ctx.foreach('wireless','wifi-iface',function(s) {
  if((s.mode || 'ap')=='ap' && index(list(s.network),name)>=0) internal=true;
 });
 return internal;
};
function modem_networks(ctx) {
 let out=[];
 ctx.foreach('qmodem','modem-device',function(s) {
  if(s.state=='disabled' || s.enable_dial=='0' || !valid_name(s.network)) return;
  push(out,{dev:s.network,alias:s.alias || '',path:s.path || ''});
 });
 return out;
}
export function kind(ctx,name,status) {
 if(name=='wifiwan' || station_network(ctx,name)) return 'wifi';
 if(name=='cellular') return 'cell';
 for(let m in modem_networks(ctx)) {
  for(let dev in [status?.l3_device,status?.device,ctx.get('network',name,'device')]) {
   if(dev==m.dev || (type(dev)=='string' && (index(dev,m.dev+'.')==0 || index(dev,m.dev+'_')==0))) return 'cell';
  }
  if(m.alias && name==m.alias) return 'cell';
 }
 if(status?.proto=='qmodem' || ctx.get('network',name,'proto')=='qmodem') return 'cell';
 if(name=='wan' || status?.device=='wan' || status?.l3_device=='wan') return 'wan';
 return 'other';
};
function describe(ctx,name,status,logical) {
 let dev=status?.l3_device || status?.device || '',address=status?.['ipv4-address']?.[0]?.address || '',gateway='';
 for(let route in status?.route || []) if(route.target=='0.0.0.0' && +route.mask==0) {gateway=route.nexthop || '';break;}
 let type=kind(ctx,name,status);
 let internal=internal_network(ctx,name,dev);
 let usable=status?.up===true && !!length(address) && !!match(dev,/^[A-Za-z0-9_.:-]{1,63}$/) && !internal;
 if(type=='wan' && ctx.get('misectel','network_defaults','optional_wan_mode')=='lan') usable=false;
 if(logical=='wifiwan' && (ctx.get('wireless','chester_wifiwan','chester_managed')!='wifiwan-v1' || ctx.get('wireless','chester_wifiwan','disabled')=='1')) usable=false;
 return {iface:logical || name,resolved:name,device:dev,dev:dev,address:address,ip:address,gateway:gateway,
  up:status?.up===true,ready:!!usable,kind:type,internal:!!internal};
}
export function resolve(ctx,interfaces,logical) {
 if(logical!='cellular') {
  for(let status in interfaces) if(status.interface==logical) return describe(ctx,logical,status,logical);
  return describe(ctx,logical,null,logical);
 }
 let selected=null,best=-10000;
 for(let status in interfaces) {
  if(kind(ctx,status.interface,status)!='cell') continue;
  let item=describe(ctx,status.interface,status,'cellular');
  if(item.internal) continue;
  let metric=+(ctx.get('network',status.interface,'metric') || '100');
  let score=(item.ready ? 100000 : item.up ? 10000 : 0)-metric;
  if(score>best) {best=score;selected=item;}
 }
 return selected || {iface:'cellular',resolved:'',device:'',dev:'',address:'',ip:'',gateway:'',up:false,ready:false,kind:'cell',internal:false};
};
export function snapshot(ctx,interfaces) {
 let cfg=config(ctx),out={};
 for(let name in [cfg.primary,cfg.backup,cfg.tertiary]) out[name]=resolve(ctx,interfaces,name);
 return out;
};
// Pure selection policy; health hysteresis belongs to the monitor.
export function choose(health,mode) {
 if(mode=='wan') return 'wan';
 if(mode=='cell') return 'cell';
 if(mode=='third') return 'third';
 if(mode=='balance' && length(filter(health,h=>h=='up'))>1) return 'balanced';
 for(let i=0;i<3;i++) if(health[i]=='up') return ['wan','cell','third'][i];
 return 'none';
};
