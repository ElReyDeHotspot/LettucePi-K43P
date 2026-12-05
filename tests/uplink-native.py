#!/usr/bin/env python3
"""Print pure discovery/selection fixtures for the target ucode interpreter."""
print(r'''
import {resolve,config,choose} from '/usr/share/ucode/chester/uplink.uc';
let data={failover:{main:{}},network:{lan:{device:'br-lan'},wan:{device:'wan'},pcie0:{device:'rmnet_mhi0.1',metric:'12'}},
 qmodem:{m:{'.type':'modem-device',network:'rmnet_mhi0',state:'enabled',enable_dial:'1'}},
 wireless:{chester_wifiwan:{'.type':'wifi-iface',mode:'sta',network:'wifiwan',disabled:'0',chester_managed:'wifiwan-v1'}},
 firewall:{lan:{'.type':'zone',name:'lan',network:['lan']}}};
let ctx={get:function(p,s,k){return k==null?data[p]?.[s]?.['.type']:data[p]?.[s]?.[k];},
 foreach:function(p,t,cb){for(let n,v in data[p] || {})if(v['.type']==t)cb(v);}};
function check(ok,why){if(!ok)die(why+'\n');}
function link(name,dev,up,ip,gw){return {interface:name,l3_device:dev,device:dev,up:up,'ipv4-address':ip?[{address:ip}]:[],route:[{target:'0.0.0.0',mask:0,nexthop:gw}]};}
let dump=[link('lan','br-lan',true,'192.168.10.1',''),link('wan','wan',true,'192.168.0.2','192.168.0.1'),
 link('pcie0','rmnet_mhi0.1',true,'192.0.0.2','192.0.0.1'),link('wifiwan','phy0-sta0',true,'192.168.224.2','192.168.224.1')];
let cfg=config(ctx);check(cfg.primary=='cellular' && cfg.backup=='wan' && cfg.tertiary=='wifiwan','Incorrect fresh defaults');
check(resolve(ctx,dump,'cellular').resolved=='pcie0','PCI modem was not discovered');
check(resolve(ctx,dump,'wifiwan').kind=='wifi','STA misclassified as cellular');
check(!resolve(ctx,dump,'lan').ready,'LAN must never become an uplink');
data.qmodem.m.network='wwan0';dump[2]=link('usb0','wwan0_1',true,'192.0.0.3','192.0.0.1');
check(resolve(ctx,dump,'cellular').resolved=='usb0','USB modem was not discovered dynamically');
data.wireless.chester_wifiwan.disabled='1';check(!resolve(ctx,dump,'wifiwan').ready,'Disabled STA reported ready');
for(let mask=0;mask<8;mask++) {
 let health=[],roles=['wan','cell','third'],count=0,first='none';
 for(let i=0;i<3;i++){let up=!!(mask&(1<<i));push(health,up?'up':'down');if(up){count++;if(first=='none')first=roles[i];}}
 check(choose(health,'auto')==first,'Priority/failover selection incorrect');
 check(choose(health,'balance')==(count>1?'balanced':first),'Three-link balance selection incorrect');
}
check(cfg.primary_weight=='1' && cfg.backup_weight=='1' && cfg.tertiary_weight=='1','Equal default weights missing');
data.failover.main.primary_weight='7';check(config(ctx).primary_weight=='7','Custom weight lost');
check(choose(['up','up','up'],'auto')=='wan','Default priority not deterministic');
check(choose(['down','down','down'],'third')=='third','Manual tertiary selection failed');
data.failover.main={primary:'wan',backup:'pcie0'};cfg=config(ctx);
check(cfg.primary=='wan' && cfg.backup=='pcie0' && cfg.tertiary=='wifiwan','Existing user order changed');
print('PASS native uplinks: defaults, PCI/USB discovery, STA separation, internal-network rejection, three-way selection and recovery.\n');
''')
