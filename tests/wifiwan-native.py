#!/usr/bin/env python3
"""Print target-ucode fixtures for owned configuration and safe rollback."""
print(r'''
import {settings,validate,backup,apply,restore} from '/usr/share/ucode/chester/wifiwan.uc';
let data={wireless:{radio0:{'.type':'wifi-device',band:'2g'},radio1:{'.type':'wifi-device',band:'5g'},ap:{'.type':'wifi-iface',mode:'ap',device:'radio1',network:'lan',ssid:'Keep AP',key:'keep-secret'}},network:{lan:{'.type':'interface',proto:'static',ipaddr:'192.168.10.1'}},firewall:{wan:{'.type':'zone',name:'wan',network:['wan','pcie0']}},travelmate:{global:{'.type':'travelmate',trm_enabled:'0'}},chester_wifiwan:{main:{'.type':'wifiwan',enabled:'0'}}};
function copy(v){return json(sprintf('%J',v));}
let ctx={get:function(p,s,k){return k==null?data[p]?.[s]?.['.type']:data[p]?.[s]?.[k];},
 get_all:function(p,s){if(!data[p]?.[s])return null;let out=copy(data[p][s]);out['.name']=s;return out;},
 foreach:function(p,t,cb){for(let n,v in data[p] || {})if(v['.type']==t){let x=copy(v);x['.name']=n;cb(x);}},
 changes:function(){return {};},
 section:function(p,t,s,fields){if(!data[p])data[p]={};data[p][s]={'.type':t};for(let k,v in fields || {})data[p][s][k]=v;return s;},
 set:function(p,s,k,v){if(!data[p])data[p]={};if(v==null){data[p][s]={'.type':k};}else data[p][s][k]=copy(v);return true;},
 delete:function(p,s,k){if(k!=null)delete data[p]?.[s]?.[k];else delete data[p]?.[s];return true;},commit:function(){return true;}};
function check(v,why){if(!v)die(why+'\n');}
let radios=[{name:'radio0',phy:'phy0',station_supported:true},{name:'radio1',phy:'phy1',station_supported:true}];
let a={enabled:'1',radio:'radio1',ssid:'Test Network',security:'psk2',key:'test-only-password',keep_key:'0',hidden:'0'};
check(validate(ctx,a,radios)==null,'Valid station rejected');let old=copy(data),records=backup(ctx);apply(ctx,a);
check(data.network.wifiwan.proto=='dhcp' && data.network.wifiwan6.proto=='dhcpv6','DHCP interfaces missing');
check(data.wireless.ap.ssid=='Keep AP' && data.wireless.ap.key=='keep-secret','AP was changed');
check(index(data.firewall.wan.network,'wifiwan')>=0 && index(data.firewall.wan.network,'pcie0')>=0,'WAN members overwritten');
check(data.travelmate.global.trm_captive=='0' && data.travelmate.global.trm_enabled=='1','Travelmate policy incorrect');
check(index(sprintf('%J',settings(ctx)),'test-only-password')<0 && settings(ctx).has_key,'Status exposed/lost credential');
let keep=copy(a);keep.key='';keep.keep_key='1';check(validate(ctx,keep,radios)==null,'Saved key not reusable');keep.ssid='Changed';check(validate(ctx,keep,radios)!=null,'Saved key reused for another network');
apply(ctx,{enabled:'0'});check(settings(ctx).enabled==false && data.wireless.chester_wifiwan.disabled=='1','Disable failed');
restore(ctx,records);check(sprintf('%J',data)==sprintf('%J',old),'Rollback failed to restore exact prior settings');
data.wireless.ap.mlo='1';check(validate(ctx,a,radios)!=null,'Active MLO conflict accepted');delete data.wireless.ap.mlo;
data.wireless.foreign={'.type':'wifi-iface',mode:'sta',device:'radio1'};check(validate(ctx,a,radios)!=null,'Existing STA overwritten');delete data.wireless.foreign;
data.network.wifiwan={'.type':'interface',proto:'static'};check(validate(ctx,a,radios)!=null,'Reserved customer network overwritten');delete data.network.wifiwan;
for(let value in ['','x','bad\nnetwork']){let bad=copy(a);bad.ssid=value;if(value=='x')bad.key='short';check(validate(ctx,bad,radios)!=null,'Bad SSID/password accepted');}
records=backup(ctx);apply(ctx,a);push(data.firewall.wan.network,'customer_new_wan');restore(ctx,records);
check(index(data.firewall.wan.network,'customer_new_wan')>=0 && index(data.firewall.wan.network,'wifiwan')<0,'Rollback lost concurrent unrelated WAN edit');
print('PASS native WiFiWAN: validation, credentials redacted, AP preservation, dual DHCP, firewall membership, enable/disable, exact and concurrent-safe rollback, MLO/STA/customer collisions.\n');
''')
