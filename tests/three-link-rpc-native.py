#!/usr/bin/env python3
"""Emit a target-ucode RPC fixture using memory-only UCI/ubus/service mocks."""
from pathlib import Path
source=(Path(__file__).resolve().parents[1]/'payload/usr/share/rpcd/ucode/failover').read_text()
source='\n'.join(line for line in source.splitlines() if not line.startswith(('#!','import ')))
print(r'''
import {config as uplinkConfig,snapshot,resolve,internal_network} from '/usr/share/ucode/chester/uplink.uc';
let data={failover:{main:{primary:'cellular',backup:'wan',tertiary:'wifiwan',primary_weight:'2',backup_weight:'3',tertiary_weight:'7'}},
 network:{lan:{device:'br-lan'},wan:{device:'wan'},pcie0:{device:'rmnet_mhi0.1'}},
 wireless:{chester_wifiwan:{'.type':'wifi-iface',mode:'sta',network:'wifiwan',disabled:'0',chester_managed:'wifiwan-v1'}},
 qmodem:{m:{'.type':'modem-device',network:'rmnet_mhi0',state:'enabled',enable_dial:'1'}},
 firewall:{lan:{'.type':'zone',name:'lan',network:['lan']}},misectel:{}};
let commits=0,starts=0,pending={},ctx={
 get:function(p,s,k){return k==null?data[p]?.[s]?.['.type']:data[p]?.[s]?.[k];},
 foreach:function(p,t,cb){for(let n,v in data[p] || {})if(v['.type']==t)cb(v);},
 changes:function(p){return pending;},
 set:function(p,s,k,v){data[p][s][k]=v;return true;},
 delete:function(p,s,k){delete data[p][s][k];return true;},
 commit:function(p){commits++;return true;}
};
function cursor(){return ctx;}
function open(path,mode){return null;}
function popen(command,mode){starts++;return {close:function(){}};}
function link(name,dev){return {interface:name,l3_device:dev,device:dev,up:true,'ipv4-address':[{address:'192.0.2.2'}],route:[]};}
let dump=[link('pcie0','rmnet_mhi0.1'),link('wan','wan'),link('wifiwan','phy0-sta0'),link('lan','br-lan')];
function connect(){return {call:function(){return {interface:dump};},disconnect:function(){}};}
function check(ok,why){if(!ok)die(why+'\n');}
let api=(function(){
''')
print(source)
print(r'''
})();
function request(extra){let a={enabled:'1',mode:'balance',primary:'cellular',backup:'wan',tertiary:'wifiwan',targets:'1.1.1.1,8.8.8.8',interval:'2',fail_count:'1',recover_count:'3',timeout:'1'};for(let k,v in extra || {})a[k]=v;return {args:a};}
check(api.failover.set_config.call(request()).success,'Old clients must preserve stored weights');
check(data.failover.main.primary_weight=='2' && data.failover.main.backup_weight=='3' && data.failover.main.tertiary_weight=='7','Saved weights changed');
check(api.failover.set_config.call(request({primary_weight:'1',backup_weight:'2',tertiary_weight:'3'})).success,'Valid weighted settings rejected');
check(data.failover.main.tertiary_weight=='3','Tertiary weight was not persisted');
let saved=commits;
for(let bad in ['0','101','-1','1.5','2;id','nan']) {
 for(let key in ['primary_weight','backup_weight','tertiary_weight']) {
  let extra={};extra[key]=bad;
  check(!api.failover.set_config.call(request(extra)).success,'Invalid weight accepted: '+bad);
 }
}
check(!api.failover.set_config.call(request({tertiary:'wan'})).success,'Duplicate uplink accepted');
check(!api.failover.set_config.call(request({tertiary:'lan'})).success,'LAN uplink accepted');
dump[2].l3_device='wan';check(!api.failover.set_config.call(request()).success,'Same physical device accepted');dump[2].l3_device='phy0-sta0';
pending={main:{mode:'auto'}};check(!api.failover.set_config.call(request()).success,'Pending UCI changes overwritten');pending={};
check(commits==saved && starts==saved,'Rejected settings caused writes/service starts');
for(let bad in ['wan,wan','lan','wifiwan;reboot',sprintf('%101s','x')]) check(!api.failover.set_config.call(request({disabled_links:bad})).success,'Invalid exclusions accepted');
check(api.failover.set_config.call(request({disabled_links:'wan'})).success,'Disabled Ethernet rejected');
check(data.failover.main.disabled_link[0]=='wan','Exclusion not persisted');
check(api.failover.set_config.call(request()).success,'Old client should preserve exclusions');
check(data.failover.main.disabled_link[0]=='wan','Old client erased exclusions');
check(!api.failover.test_start.call({args:{role:'secondary',notice:'1'}}).success,'Disabled link test accepted');
check(!api.failover.set_config.call(request({mode:'cell'})).success,'Forced disabled link accepted');
check(!api.failover.set_config.call(request({disabled_links:'cellular,wan,wifiwan'})).success,'All-off active failover accepted');
data.misectel.network_defaults={optional_wan_mode:'lan'};
check(api.failover.set_config.call(request({mode:'auto'})).success,'Disabled WAN should not require WAN socket mode');
data.misectel.network_defaults.optional_wan_mode='wan';
check(api.failover.set_config.call(request({disabled_links:''})).success,'Re-enable all rejected');
check(!data.failover.main.disabled_link,'Re-enable must remove saved exclusions');
check(api.failover.set_config.call(request({enabled:'0',disabled_links:'cellular,wan,wifiwan'})).success,'All-off should be allowed when global Failover is off');
check(api.failover.set_config.call(request({mode:'auto',disabled_links:''})).success,'Automatic mode rejected');
let cfg=api.failover.status.call().config;
check(cfg.mode=='auto' && cfg.primary=='cellular' && cfg.backup=='wan' && cfg.tertiary=='wifiwan','Default failover order changed');
check(cfg.primary_weight=='1' && cfg.backup_weight=='2' && cfg.tertiary_weight=='3','Status lost stored weights');
print('PASS native RPC: three weights persisted/reported, older clients preserve values, invalid weights and duplicate/internal links rejected, pending changes protected.\n');
''')
