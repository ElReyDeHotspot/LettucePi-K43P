 'use strict';
'require view';
'require rpc';
'require poll';
'require ui';
var get=rpc.declare({object:'chester.wifiwan',method:'status',expect:{}});
var scan=rpc.declare({object:'chester.wifiwan',method:'scan',params:['radio'],expect:{}});
var configure=rpc.declare({object:'chester.wifiwan',method:'configure',params:['enabled','radio','ssid','bssid','security','key','keep_key','hidden'],expect:{}});
var confirm=rpc.declare({object:'chester.wifiwan',method:'confirm',params:['id'],expect:{}});
var CSS=`html[data-chester-appearance=night] .ww-muted{color:#acb9cc}html[data-chester-appearance=night] .ww-pill:not(.online){background:#344157;color:#dbe6f5}html[data-chester-appearance=night] .ww-network.selected{background:#273f60;color:#dce9fb}.ww-page{max-width:1100px;margin:auto;color:var(--text-color,#172033);padding:18px 8px 30px}.ww-page *{box-sizing:border-box}.ww-top,.ww-between{display:flex;justify-content:space-between;align-items:center;gap:12px}.ww-page h2{border:0;font-size:27px;margin:0 0 6px}.ww-page h3{font-size:18px;margin:0 0 16px}.ww-muted{font-size:13px;color:#69798e;line-height:1.5}.ww-card{background:var(--background-color-high,#fff);border:1px solid #dce4ee;border-radius:18px;padding:22px;margin:18px 0}.ww-columns,.ww-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.ww-columns>.ww-card{margin:0;min-width:0}.ww-metrics{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:18px}.ww-metric{padding:14px;border:1px solid #dce4ee;border-radius:12px;background:#f8fafc}.ww-metric strong{display:block;margin-top:5px;overflow-wrap:anywhere;font-size:17px}.ww-pill{padding:7px 12px;border-radius:30px;background:#edf1f6;font-size:12px;white-space:nowrap}.ww-pill.online{background:#e5f7ec;color:#197340}.ww-field{display:flex;flex-direction:column;gap:8px;font-size:13px;margin:15px 0}.ww-page input:not([type=checkbox]),.ww-page select{min-height:46px;width:100%;border:1px solid #cbd6e4;background:var(--background-color-high,#fff);color:inherit;border-radius:10px;padding:9px 12px;font:inherit}.ww-page button{font:inherit;cursor:pointer;min-height:44px;padding:10px 17px;border:1px solid #c6d4e7;border-radius:10px;color:inherit;background:transparent}.ww-page button:disabled{opacity:.5;cursor:wait}.ww-page .ww-primary{background:#2563eb;color:white;border-color:#2563eb}.ww-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.ww-actions button{flex:1}.ww-check{display:flex;align-items:center;gap:10px;margin:16px 0;min-height:30px}.ww-check input{width:20px;height:20px}.ww-list{max-height:380px;overflow:auto;margin-top:16px}.ww-network{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 10px;border-bottom:1px solid #e5eaf2;cursor:pointer}.ww-network strong{display:block;overflow-wrap:anywhere}.ww-network.selected{background:#edf4ff;border-radius:10px;color:#214b7b}.ww-network input{width:20px;height:20px;flex:none}.ww-notice{padding:14px 18px;border-radius:12px;background:#edf4ff;color:#355879;margin-top:18px;font-size:13px;line-height:1.5}.ww-order{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.ww-chip{padding:11px 15px;border:1px solid #d4deeb;border-radius:10px}.ww-page a{color:#2563eb}.ww-error{color:#b53643}.ww-key{display:flex;gap:6px}.ww-key button{padding:8px 12px}.ww-page :focus-visible{outline:3px solid #8ab1f6;outline-offset:2px}
html[data-chester-appearance=night] .ww-card,body.dark .ww-card{background:#1d2738;border-color:#39475d}html[data-chester-appearance=night] .ww-metric,body.dark .ww-metric{background:#243044;border-color:#39475d}html[data-chester-appearance=night] .ww-page,body.dark .ww-page{color:#e4ebf6}html[data-chester-appearance=night] .ww-page input,html[data-chester-appearance=night] .ww-page select,body.dark .ww-page input,body.dark .ww-page select{background:#243044;color:#e4ebf6;border-color:#52617a}
@media(max-width:760px){.ww-columns{grid-template-columns:1fr}.ww-page{padding:12px 0}.ww-card{padding:17px}.ww-metrics{gap:8px}.ww-metric{padding:10px 8px}.ww-metric strong{font-size:14px}.ww-top{align-items:flex-start}.ww-order{gap:8px}.ww-chip{flex:1;text-align:center;padding:10px 8px}.ww-actions button{min-width:110px}}`;
function field(label,input){return E('label',{'class':'ww-field'},[E('span',{},[label]),input]);}
function select(options,value){var e=E('select');options.forEach(function(x){e.appendChild(E('option',{value:x[0]},[x[1]]));});e.value=value;return e;}
return view.extend({
 load:function(){return get();},
 render:function(s){
  var self=this,c=s.config||{};
  this.state=s;this.pending=null;this.busy=false;this.confirming=false;this.scanning=false;
  this.enabled=E('input',{type:'checkbox',role:'switch'});this.enabled.checked=!!c.enabled;
  this.radio=select((s.radios||[]).filter(function(r){return r.enabled && r.station_supported;}).map(function(r){return [r.name,(r.band==='5g'?'5 GHz':r.band==='2g'?'2.4 GHz':r.band)+' radio ('+r.name+')'];}),c.radio||((s.radios||[]).find(function(r){return r.enabled && r.station_supported && r.band==='5g';})||{}).name||'radio0');
  this.ssid=E('input',{type:'text',value:c.ssid||'',maxlength:32,autocomplete:'off'});
  this.security=select([['psk2','WPA2 Personal'],['sae','WPA3 Personal'],['sae-mixed','WPA2/WPA3 Personal'],['none','Open network']],c.security||'psk2');
  this.key=E('input',{type:'password',value:'',autocomplete:'new-password',placeholder:c.has_key?'Saved password (leave blank to keep)':'WiFi password'});
  this.hidden=E('input',{type:'checkbox'});this.hidden.checked=!!c.hidden;
  this.badge=E('span',{'class':'ww-pill'});this.network=E('strong');
  this.signal=E('strong');this.band=E('strong');this.address=E('strong');this.message=E('p',{'class':'ww-muted','aria-live':'polite'});
  this.list=E('div',{'class':'ww-list'},[E('p',{'class':'ww-muted'},['Scan for nearby networks, or enter a hidden network manually.'])]);
  this.scanButton=E('button',{type:'button','class':'ww-primary',click:ui.createHandlerFn(this,this.scanNetworks)},['↻ Scan']);
  this.connectButton=E('button',{type:'button','class':'ww-primary',click:ui.createHandlerFn(this,function(){return this.applySettings(false);})},['Save & Connect']);
  this.disconnectButton=E('button',{type:'button',click:ui.createHandlerFn(this,function(){return this.applySettings(true);})},['Disconnect']);
  this.radio.addEventListener('change',function(){self.list.replaceChildren(E('p',{'class':'ww-muted'},['Scan this radio for available networks.']));});
  var show=E('button',{type:'button','aria-label':'Show or hide password',click:function(){self.key.type=self.key.type==='password'?'text':'password';}},['◉']);
  var root=E('div',{'class':'ww-page'},[
   E('style',{},[CSS]),E('link',{rel:'stylesheet',href:L.resource('chester-ui/network-tools.css')+'?v=network-tools-4'}),
   E('div',{'class':'ww-top'},[E('div',{},[E('h2',{},['WiFi as WAN']),E('div',{'class':'ww-muted'},['Use another WiFi network as an internet connection.'])])]),
   E('section',{'class':'ww-card'},[E('div',{'class':'ww-between'},[E('h3',{},['Upstream connection']),this.badge]),this.network,
    E('div',{'class':'ww-metrics'},[E('div',{'class':'ww-metric'},['Signal',this.signal]),E('div',{'class':'ww-metric'},['Band',this.band]),E('div',{'class':'ww-metric'},['IPv4',this.address])])]),
   E('div',{'class':'ww-columns'},[
    E('section',{'class':'ww-card'},[E('div',{'class':'ww-between'},[E('h3',{},['Available networks']),this.scanButton]),this.list]),
    E('section',{'class':'ww-card'},[E('h3',{},['Connection settings']),E('label',{'class':'ww-check'},[this.enabled,'Enable WiFi as WAN']),field('Radio',this.radio),field('Network name',this.ssid),field('Security',this.security),field('Password',E('div',{'class':'ww-key'},[this.key,show])),E('label',{'class':'ww-check'},[this.hidden,'Hidden network']),E('div',{'class':'ww-actions'},[this.connectButton,this.disconnectButton]),this.message])
   ]),
   E('div',{'class':'ww-notice'},['Sharing a radio may briefly reconnect local WiFi devices. A failed or unconfirmed setup rolls back automatically. Radios used by MLO or another client connection are protected.']),
   E('section',{'class':'ww-card'},[E('h3',{},['WAN priority']),E('div',{'class':'ww-order'},[E('span',{'class':'ww-chip'},['1 Cellular']),'→',E('span',{'class':'ww-chip'},['2 Ethernet']),'→',E('span',{'class':'ww-chip'},['3 WiFi']),E('a',{href:L.url('admin','network','failover')},['Manage Failover →'])]),E('p',{'class':'ww-muted'},['Default order shown. Saved custom priorities are retained. WiFi participates in failover or weighted load balancing when healthy.'])])
  ]);
  this.update(s);poll.add(function(){return self.refresh();},3);return root;
 },
 scanNetworks:async function(){
  if(this.scanning||this.busy)return;this.scanning=true;this.scanButton.disabled=true;
  try{var r=await scan(this.radio.value);if(!r.success)throw new Error(r.error);this.message.textContent='Scanning…';return;
  }catch(e){this.message.textContent=e.message;this.message.className='ww-error';this.scanning=false;}finally{if(!this.scanning)this.scanButton.disabled=false;}
 },
 drawNetworks:function(r){var self=this;
   this.list.replaceChildren.apply(this.list,(r.networks||[]).sort(function(a,b){return b.signal-a.signal;}).map(function(n){
    var pick=E('input',{type:'radio',name:'wifiwan-upstream',disabled:!n.ssid||n.security==='unsupported','aria-label':'Use '+(n.ssid||'hidden network')});
    pick.addEventListener('change',function(){self.ssid.value=n.ssid;self.security.value=n.security;self.hidden.checked=false;self.enabled.checked=true;self.key.value='';Array.from(self.list.children).forEach(function(n){n.classList.remove('selected');});row.classList.add('selected');});
    pick.checked=n.ssid===self.ssid.value && n.security===self.security.value;
    var row=E('label',{'class':'ww-network'+(pick.checked?' selected':'')},[E('div',{},[E('strong',{},[n.ssid||'Hidden network']),E('span',{'class':'ww-muted'},[(n.security==='psk2'?'WPA2':n.security==='sae'?'WPA3':n.security==='none'?'Open':'Unsupported security')+' · '+(n.band===2?'2.4':n.band)+' GHz · '+n.signal+' dBm · Ch '+n.channel])]),pick]);return row;
   }));if(!r.networks?.length)this.list.append(E('p',{'class':'ww-muted'},['No networks found. Try another radio or enter a hidden network.']));
 },
 applySettings:async function(disconnect){
  if(this.busy)return;this.busy=true;this.connectButton.disabled=true;this.disconnectButton.disabled=true;this.message.className='ww-muted';
  try{
   var r=await configure(disconnect?'0':this.enabled.checked?'1':'0',this.radio.value,this.ssid.value,'',this.security.value,this.key.value,'1',this.hidden.checked?'1':'0');
   if(!r.success)throw new Error(r.error||'Could not apply WiFi as WAN.');
   this.pending=r.id;this.key.value='';this.message.textContent='Applying… Keep this page open to confirm the connection. An unconfirmed change rolls back.';
  }catch(e){this.busy=false;this.message.className='ww-error';this.message.textContent=e.message;this.connectButton.disabled=false;this.disconnectButton.disabled=false;}
 },
 refresh:async function(){try{this.update(await get());}catch(e){if(this.pending)this.message.textContent='Waiting for the router. The previous settings will return if this change cannot be confirmed.';}},
 update:function(s){
  this.state=s;if(this.scanning && s.scan_result && s.scan_result.phase!=='running'){this.scanning=false;this.scanButton.disabled=false;if(s.scan_result.phase==='completed'){this.drawNetworks(s.scan_result);this.message.textContent='Scan complete.';}else this.message.textContent=s.scan_result.error||'Scan failed.';}var c=s.config||{},v=s.connection||{},a=s.association||{},j=s.job;
  this.badge.textContent=v.ready?'Connected':c.enabled?'Connecting':'Disconnected';this.badge.className='ww-pill'+(v.ready?' online':'');
  this.network.textContent=c.ssid||'No upstream network configured';this.signal.textContent=a.signal!=null?a.signal+' dBm':'—';this.band.textContent=a.frequency?(a.frequency<3000?'2.4 GHz':a.frequency<5925?'5 GHz':'6 GHz'):'—';this.address.textContent=v.address||'—';
  if(j && ['queued','applying','waiting'].indexOf(j.phase)>=0){
   this.busy=true;this.connectButton.disabled=true;this.disconnectButton.disabled=true;
   if(j.id===this.pending && j.phase==='waiting' && (!c.enabled||v.ready) && !this.confirming){var self=this;this.confirming=true;confirm(j.id).finally(function(){self.confirming=false;});}
   if(!this.pending)this.message.textContent='A WiFi change is pending confirmation from its original page.';
  }else{
   this.busy=false;this.connectButton.disabled=false;this.disconnectButton.disabled=false;
   if(this.pending && j?.id===this.pending){this.message.textContent=j.phase==='completed'?'WiFi as WAN settings saved.':j.error||'Previous settings restored.';this.message.className=j.phase==='completed'?'ww-muted':'ww-error';this.pending=null;this.enabled.checked=!!c.enabled;}
  }
 },
 handleSave:null,handleSaveApply:null,handleReset:null
});
