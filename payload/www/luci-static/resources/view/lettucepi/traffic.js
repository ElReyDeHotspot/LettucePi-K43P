'use strict';
'require view';
'require rpc';
'require poll';
'require dom';
'require ui';
'require chester-ui.traffic-nav as navigation';
'require chester-ui.settings as kit';
'require chester-ui.devices as icons';
'require chester-ui.traffic-chart as trafficChart';
const protectionStatus=rpc.declare({object:'chester.guard',method:'status'}),protectionSave=rpc.declare({object:'chester.guard',method:'save',params:['settings']});
const featureStatus=rpc.declare({object:'chester.traffic',method:'feature_status'}),featureChange=rpc.declare({object:'chester.traffic',method:'feature_change',params:['action']});
const snapshot=rpc.declare({object:'chester.traffic',method:'snapshot'});
const profiles=rpc.declare({object:'chester.clients',method:'list'});
function amount(n,rate){if(n==null)return '\u2014';const units=rate?['B/s','KB/s','MB/s','GB/s']:['B','KB','MB','GB','TB'];let i=0;while(n>=1000&&i<units.length-1){n/=1000;i++;}return n.toLocaleString(undefined,{maximumFractionDigits:i?1:0})+' '+units[i];}
// Domain hints identify services or shared providers, never packet contents.
// Specific services precede parent providers; match only exact DNS suffixes.
const trafficServices=[
 ['Google Play','play.google.com play.googleapis.com play-fe.googleapis.com play-lh.googleusercontent.com googleplay.com'],
 ['YouTube','youtube.com youtu.be googlevideo.com ytimg.com youtube-nocookie.com'],
 ['Netflix','netflix.com nflxvideo.net nflximg.net nflximg.com nflxso.net nflxext.com'],
 ['Amazon Prime Video','primevideo.com amazonvideo.com aiv-cdn.net'],
 ['Twitch','twitch.tv ttvnw.net jtvnw.net twitchcdn.net'],
 ['Disney+','disneyplus.com disney-plus.net dssott.com bamgrid.com'],
 ['Spotify','spotify.com scdn.co spotifycdn.com'],
 ['TikTok','tiktok.com tiktokv.com tiktokcdn.com musical.ly'],
 ['Instagram','instagram.com cdninstagram.com'],
 ['WhatsApp','whatsapp.com whatsapp.net'],
 ['Facebook','facebook.com facebook.net fbcdn.net fbsbx.com'],
 ['Discord','discord.com discord.gg discordapp.com discordapp.net discord.media'],
 ['Zoom','zoom.us zoom.com'],
 ['Steam','steampowered.com steamcommunity.com steamcontent.com steamstatic.com steamserver.net'],
 ['Xbox','xbox.com xboxlive.com xboxservices.com'],
 ['PlayStation','playstation.com playstation.net sonyentertainmentnetwork.com'],
 ['Nintendo','nintendo.com nintendo.net nintendowifi.net'],
 ['Epic Games / Fortnite','epicgames.com fortnite.com epicgames.dev'],
 ['Riot Games','riotgames.com riotcdn.net leagueoflegends.com playvalorant.com pvp.net'],
 ['Battle.net / Blizzard','battle.net blizzard.com blzstatic.com blz-contentstack.com'],
 ['EA Games','ea.com easports.com origin.com'],
 ['Ubisoft','ubisoft.com ubisoftconnect.com ubi.com'],
 ['Roblox','roblox.com rbxcdn.com'],
 ['Minecraft','minecraft.net minecraftservices.com mojang.com'],
 ['Apple','apple.com icloud.com icloud-content.com mzstatic.com aaplimg.com apple-cloudkit.com apple-dns.net'],
 ['Microsoft','microsoft.com windowsupdate.com office.com office365.com live.com outlook.com sharepoint.com'],
 ['Amazon','amazon.com media-amazon.com amazon-adsystem.com'],
 ['Google','google.com googleapis.com googleusercontent.com gstatic.com gvt1.com gvt2.com ggpht.com doubleclick.net'],
 ['AWS / CloudFront','amazonaws.com cloudfront.net awsglobalaccelerator.com',true],
 ['Cloudflare','cloudflare.com cloudflare.net cloudflare-dns.com cloudflareinsights.com workers.dev pages.dev r2.dev',true],
 ['Microsoft Azure CDN','azureedge.net azurefd.net azurewebsites.net',true],
 ['Akamai CDN','akamai.net akamaihd.net akamaized.net edgesuite.net edgekey.net',true],
 ['Fastly CDN','fastly.net fastlylb.net',true]
].map(([name,domains,shared])=>({name,domains:domains.split(' '),shared:!!shared}));
function identifiedApplication(value){const domain=String(value||'').trim().toLowerCase().replace(/\.$/,'');if(!domain||domain.length>253||!/^[a-z0-9.-]+$/.test(domain))return null;for(const item of trafficServices)if(item.domains.some(suffix=>domain===suffix||domain.endsWith('.'+suffix)))return {name:item.name,hint:item.shared?'Shared Infrastructure':'DNS Matched'};return null;}
function service(f){const p=f.destination_port,proto=f.protocol.toUpperCase();return ({'53':'DNS','80':'HTTP','443':f.protocol==='udp'?'QUIC / HTTPS':'HTTPS','22':'SSH','123':'NTP','853':'Encrypted DNS','5353':'mDNS','1900':'SSDP','67':'DHCP','68':'DHCP','25':'SMTP','587':'Mail Submission','993':'IMAPS','51820':'WireGuard'}[p]||proto)+(p?' \u00b7 '+p:'');}
function application(f){const identified=identifiedApplication(f.domain);if(identified)return [identified.name,identified.hint];if(f.destination_port==='443'||f.destination_port==='853')return ['Unknown','Encrypted Traffic'];if(f.destination_port==='53')return ['DNS','Port Hint'];if(f.destination_port==='123')return ['Time Sync','Port Hint'];if(f.destination_port==='22')return ['SSH','Port Hint'];return ['Unknown','No Application Metadata'];}
function matches(f,q,direction,protocol,meta){return (!direction||f.direction===direction)&&(!protocol||f.protocol===protocol)&&(!q||[f.source,f.destination,f.domain,f.hostname,f.mac,meta?.name,service(f),application(f)[0]].join(' ').toLowerCase().includes(q));}

function rateAmount(n,bits){if(!bits)return amount(n,true);if(n==null)return '\u2014';return amount(n*8,true).replace('B/s','bps');}
function trafficGroups(flows,metadata){
 const apps=new Map(),devices=new Map(),clients=new Set();let unknown=0;
 function add(map,key,name,hint,f,meta){let row=map.get(key);if(!row){row={name,hint,bytes:0,count:0,accounted:0,flow:f,meta:meta||{}};map.set(key,row);}row.count++;if(f.accounted&&Number.isFinite(f.bytes)&&f.bytes>=0){row.bytes+=f.bytes;row.accounted++;}}
 for(const f of flows){const meta=metadata(f)||{},domain=String(f.domain||'').trim().slice(0,253),app=application(f),identified=identifiedApplication(domain);if(!domain&&app[0]==='Unknown')unknown++;
  add(apps,identified?'service:'+identified.name:domain?'dns:'+domain.toLowerCase():'app:'+app[0],identified?identified.name:domain||app[0],identified?identified.hint:domain?'DNS Matched':app[0]==='Unknown'?'Unclassified':app[1],f);
  const client=f.mac||(f.direction==='Outbound'?f.source:f.direction==='Inbound'?f.destination:'');
  if(client)clients.add(client.toUpperCase());
  add(devices,client?client.toUpperCase():'router',client?(meta.name||f.hostname||client):'Router / Other',client?(meta.name||f.hostname?client:'Observed Client'):'Not Attributed to a LAN Client',f,meta);
 }
 const sort=map=>Array.from(map.values()).sort((a,b)=>b.bytes-a.bytes||b.count-a.count||a.name.localeCompare(b.name));
 return {apps:sort(apps),devices:sort(devices),clients:clients.size,unknown:flows.length?Math.round(unknown/flows.length*100):null};
}
function metricIcon(tone){const paths={'is-download':'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4','is-upload':'M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4','is-clients':'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0','is-unknown':'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3m.1 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'};const el=E('span',{'class':'st-icon','aria-hidden':'true'});el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[tone]+'"/></svg>';return el;}
function groupAmount(row){return row.accounted?amount(row.bytes)+(row.accounted<row.count?' +':''):'Unavailable';}

return view.extend({
 async load(){this.feature=await featureStatus();if(this.feature.installed)this.profiles=(await profiles()).devices||{};else this.profiles={};},
 async refresh(){
  if(this.busy||this.paused||document.hidden||Date.now()<(this.nextSampleAt||0))return;this.busy=true;
  try{const r=await snapshot();this.nextSampleAt=Date.now()+Math.max(2,Math.min(30,Number(r.refresh_seconds)||2))*1000-150;if(!r.success)throw new Error(r.error||'Traffic counters unavailable.');this.data=r;this.feedback.hidden=true;this.cadence.textContent='Adaptive refresh \u00b7 '+(r.refresh_seconds||2)+' seconds \u00b7 Only while viewed';
   if(r.timestamp!==this.lastTime){if(this.lastTime&&r.timestamp-this.lastTime>Math.max(6,(Number(r.refresh_seconds)||2)*2.5))this.history=[];this.history.push({time:r.timestamp,up:r.upload,down:r.download});this.history=this.history.filter(p=>p.time>=r.timestamp-60).slice(-31);this.lastTime=r.timestamp;}
   this.renderSummary();
   this.updated.textContent='Updated '+new Date(r.timestamp*1000).toLocaleTimeString()+' \u00b7 '+r.duration_ms.toFixed(1)+' ms collector';this.renderRows();this.drawChart();
  }catch(e){this.nextSampleAt=Math.max(this.nextSampleAt||0,Date.now()+5000);this.feedback.hidden=false;this.feedback.textContent=e.message||String(e);this.status.textContent='Unavailable';this.status.classList.add('is-paused');}finally{this.busy=false;}
 },
 openConnection(f){
  const meta=this.metadata(f),scope=E('select',{'aria-label':'Rule Scope'},[E('option',{value:''},['All Devices']),...(f.mac?[E('option',{value:f.mac,selected:'selected'},[meta.name||f.hostname||f.mac])]:[])]),feedback=E('p',{'class':'st-muted',role:'status'}),actions=E('div',{'class':'ct-connection-actions'});
  const run=async(kind,allow,deviceBlock)=>{const buttons=actions.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);try{const state=await protectionStatus();if(!state.success)throw new Error(state.error||'Protection service unavailable.');const c=JSON.parse(JSON.stringify(state.config||{}));c.rules=c.rules||[];c.devices=c.devices||[];const target=scope.value;if(deviceBlock){if(!f.mac)throw new Error('This connection has no known device MAC address.');let d=c.devices.find(d=>d.mac===f.mac);if(!d){d={mac:f.mac,mode:'inherit',categories:[],block_internet:false};c.devices.push(d);}if(d.mode==='off')d.mode='inherit';d.block_internet=true;c.enabled=true;}else{if(!allow&&target&&c.devices.some(d=>d.mac===target&&d.mode==='off'))throw new Error('This device bypasses filtering. Change its policy in Block List first.');const value=kind==='domain'?f.domain:f.direction==='Inbound'?f.source:f.destination;c.rules.push({id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),kind,value,mac:target,allow,expires:0});if(!allow)c.enabled=true;}const result=await protectionSave(JSON.stringify(c));if(!result.success)throw new Error(result.error||'Could not save the rule.');feedback.textContent=deviceBlock?'Device internet access blocked.':allow?'Allowlist exception saved.':'Destination blocked. The rule is available in Block List.';}catch(e){feedback.textContent=e.message||String(e);}finally{buttons.forEach(b=>b.disabled=false);}};
  dom.content(actions,[kit.button('Block Destination IP',()=>run('ip',false,false),{'class':'st-button secondary'}),...(f.domain?[kit.button('Block Observed Domain',()=>run('domain',false,false),{'class':'st-button secondary'})]:[]),kit.button('Allow Destination IP',()=>run('ip',true,false),{'class':'st-button secondary'}),...(f.mac?[kit.button('Block Internet for Device',()=>run('',false,true),{'class':'st-button danger'})]:[])]);
  const field=(name,value)=>E('div',{'class':'ct-connection-field'},[E('small',{},[name]),E('strong',{},[value])]);ui.showModal('Connection Details',[E('div',{'class':'ct-connection-summary'},[icons.icon(meta.icon||'auto'),E('strong',{},[meta.name||f.hostname||f.mac||f.source])]),E('div',{'class':'ct-connection-grid'},[field('Source',f.source+(f.source_port?' : '+f.source_port:'')),field('Destination',f.destination),field('Service',service(f)),field('Application',application(f).join(' · ')),field('Direction',f.direction),field('Bytes / Packets',amount(f.bytes)+' / '+f.packets.toLocaleString()),...(f.domain?[field('Observed DNS Name',f.domain)]:[])]),kit.field('Rule Applies To',scope),E('p',{'class':'st-muted'},['Block actions enable protection. DNS names are observed hints; shared IPs can serve several services.']),actions,feedback,E('div',{'class':'right'},[kit.button('Done',()=>ui.hideModal(),{'class':'st-button secondary'})])]);
 },

 renderSummary(){if(!this.data)return;const r=this.data,g=trafficGroups(r.flows,f=>this.metadata(f));
  const metric=(label,value,copy,icon,tone)=>E('div',{'class':'ct-metric '+tone},[metricIcon(tone),E('div',{},[E('span',{'class':'ct-metric-label'},[label]),E('strong',{},[value]),E('small',{},[copy])])]);
  dom.content(this.metrics,[metric('Download',rateAmount(r.download,this.bits),'Current Rate','network','is-download'),metric('Upload',rateAmount(r.upload,this.bits),'Current Rate','network','is-upload'),metric('Observed Clients',String(g.clients),'In Shown Connections','router','is-clients'),metric('Unclassified',g.unknown==null?'\u2014':g.unknown+'%','Of Shown Connections','lock','is-unknown')]);
 },
 renderBreakdowns(flows){const groups=trafficGroups(flows,f=>this.metadata(f));
  const fill=(body,rows,device)=>dom.content(body,rows.length?rows.slice(0,8).map(row=>E('tr',{},[E('td',{},[E('div',{'class':'ct-group-name'},[device?icons.icon(row.meta.icon||'auto'):kit.icon(row.name==='Unknown'?'lock':'network'),E('span',{title:row.name},[row.name])])]),E('td',{'class':'ct-numeric',title:row.accounted<row.count?'Some connections have no byte counters.':''},[groupAmount(row)]),E('td',{'class':device?'ct-numeric':''},[device?String(row.count):E('span',{'class':'ct-identification '+(row.hint==='DNS Matched'?'is-dns':row.name==='Unknown'?'is-unknown':'')},[row.hint])])])):[E('tr',{},[E('td',{colspan:3,'class':'ct-empty'},['No matching connections.'])])]);
  fill(this.appBody,groups.apps,false);fill(this.deviceBody,groups.devices,true);
 },
 metadata(f){return this.profiles[(f.mac||'').toUpperCase()]||{};},
 renderRows(){if(!this.data)return;const filtered=this.data.flows.filter(f=>matches(f,this.query,this.direction,this.protocol,this.metadata(f))),pages=Math.max(1,Math.ceil(filtered.length/25));this.page=Math.min(this.page,pages-1);const shown=filtered.slice(this.page*25,this.page*25+25);this.renderBreakdowns(filtered);
  dom.content(this.body,shown.length?shown.map(f=>{const meta=this.metadata(f),name=meta.name||f.hostname,app=application(f),inbound=f.direction==='Inbound';const identity=(ip,isClient)=>E('div',{'class':'ct-endpoint'},[isClient?icons.icon(meta.icon||'auto'):kit.icon('network'),E('div',{},[E('strong',{},[isClient&&name?name:!isClient&&f.domain?f.domain:ip]),E('small',{},[isClient&&name||!isClient&&f.domain?ip:(isClient?f.mac||'Client':'Remote Address')])])]);return E('tr',{tabindex:0,'aria-label':'Connection from '+f.source+' to '+f.destination,click:()=>this.openConnection(f),keydown:e=>{if(e.key==='Enter'){e.preventDefault();this.openConnection(f);}}},[
   E('td',{},[identity(f.source,!inbound&&!!f.mac)]),E('td',{},[identity(f.destination,inbound&&!!f.mac)]),E('td',{},[E('strong',{},[service(f)]),E('small',{},[f.protocol.toUpperCase()+(f.state?' \u00b7 '+f.state:'')])]),E('td',{},[E('strong',{},[app[0]]),E('small',{},[app[1]])]),E('td',{},[E('span',{'class':'ct-direction '+f.direction.toLowerCase()},[f.direction])]),E('td',{'class':'ct-numeric'},[f.accounted?amount(f.bytes):'Unavailable']),E('td',{'class':'ct-numeric'},[f.accounted?f.packets.toLocaleString():'\u2014'])]);}):[E('tr',{},[E('td',{colspan:7,'class':'ct-empty'},['No matching connections.'])])]);
  this.count.textContent=filtered.length+' matching \u00b7 '+(this.page+1)+' / '+pages;this.prev.disabled=this.page===0;this.next.disabled=this.page>=pages-1;this.scope.textContent=(this.data.rates_limited?'Rate tracking paused above the 16,384-connection memory limit. ':'')+(this.data.limited?'Showing the 1,000 largest of '+this.data.total+' connections. ':'')+'Routed connections only. App labels are best effort; encrypted apps remain Unknown.';
  this.status.textContent=this.paused?'Paused':'Live';this.status.classList.toggle('is-paused',this.paused);
 },
 drawChart(){const chart=trafficChart.render(this.history,n=>rateAmount(n,this.bits),Math.max(6,(Number(this.data?.refresh_seconds)||2)*2.5),this.chart.clientWidth,this.windowSeconds);this.chart.innerHTML=chart.svg;this.scale.textContent=chart.ready?'Scale '+rateAmount(chart.scale,this.bits):'Waiting for Samples';},
 exportCSV(){if(!this.data)return;const columns=['Source','Destination','Service','Application','Direction','Bytes','Packets','Client Name','MAC','Sample Time'];const safe=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const rows=this.data.flows.filter(f=>matches(f,this.query,this.direction,this.protocol,this.metadata(f))).map(f=>[f.source,f.destination,service(f),application(f)[0],f.direction,f.accounted?f.bytes:'',f.accounted?f.packets:'',this.metadata(f).name||f.hostname||'',f.mac||'',new Date(this.data.timestamp*1000).toISOString()]);const url=URL.createObjectURL(new Blob([[columns,...rows].map(row=>row.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=E('a',{href:url,download:'Chester-Live-Traffic.csv'});a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);},
 render(){
  if(!this.feature?.installed){
   const feedback=E('p',{'class':'st-muted',role:'status'}),install=kit.button('Install Live Traffic',async()=>{
    install.disabled=true;try{const result=await featureChange('install');if(!result.success)throw new Error(result.error||'Installation failed.');window.location.reload();}catch(e){feedback.textContent=e.message;install.disabled=false;}
   });
   return kit.sheet([navigation.render('traffic'),kit.head('Live Traffic','Optional connection monitoring.','network'),kit.card('Not Installed','Live Traffic collection is stopped. Install it when you want live connection monitoring.',[kit.footer(install,feedback)],'network')],'st-traffic');
  }

  this.history=[];this.page=0;this.windowSeconds=60;this.bits=false;this.query='';this.direction='';this.protocol='';this.paused=false;
  this.metrics=E('div',{'class':'ct-metrics'},['Download','Upload','Observed Clients','Unclassified'].map(label=>E('div',{'class':'ct-metric'},[E('div',{},[E('span',{'class':'ct-metric-label'},[label]),E('strong',{},['\u2014']),E('small',{},['Waiting for Samples'])])])));
  this.status=E('span',{'class':'ct-live',role:'status'},['Collecting']);this.feedback=E('div',{'class':'ct-feedback',role:'status',hidden:true});this.chart=E('div',{'class':'ct-chart'});this.scale=E('span',{'class':'ct-scale'},['Waiting for Samples']);this.updated=E('span',{},['Rates appear after two samples.']);this.body=E('tbody');this.appBody=E('tbody');this.deviceBody=E('tbody');this.count=E('span');this.scope=E('p',{'class':'st-muted'});this.cadence=E('span',{'class':'ct-cadence'},['Adaptive Refresh · Only While Viewed']);
  const live=E('input',{type:'checkbox',checked:'checked',change:ev=>{this.paused=!ev.target.checked;this.status.textContent=this.paused?'Paused':'Live';this.status.classList.toggle('is-paused',this.paused);if(!this.paused){this.nextSampleAt=0;this.refresh();}}});
  const windowSelect=E('select',{'aria-label':'Chart Time Range',change:ev=>{this.windowSeconds=Number(ev.target.value);this.since.textContent=this.windowSeconds+' Seconds Ago';this.drawChart();}},[E('option',{value:'60'},['Past 60 Seconds']),E('option',{value:'30'},['Past 30 Seconds'])]);
  const unitSelect=E('select',{'aria-label':'Rate Units',change:ev=>{this.bits=ev.target.value==='bits';this.renderSummary();this.drawChart();}},[E('option',{value:'bytes'},['Bytes / Second']),E('option',{value:'bits'},['Bits / Second'])]);
  const search=E('input',{type:'search',placeholder:'Search devices, domains or services','aria-label':'Search Traffic'});search.addEventListener('input',()=>{this.query=search.value.trim().toLowerCase();this.page=0;this.renderRows();});
  const select=(label,values,key)=>{const el=E('select',{'aria-label':label},values.map(([v,l])=>E('option',{value:v},[l])));el.addEventListener('change',()=>{this[key]=el.value;this.page=0;this.renderRows();});return el;};
  this.prev=kit.button('Previous',()=>{this.page--;this.renderRows();},{'class':'st-button secondary',disabled:true});this.next=kit.button('Next',()=>{this.page++;this.renderRows();},{'class':'st-button secondary',disabled:true});this.since=E('span',{},['60 Seconds Ago']);
  const groupTable=(headers,body)=>E('div',{'class':'ct-group-wrap'},[E('table',{'class':'ct-group-table'},[E('thead',{},[E('tr',{},headers.map(label=>E('th',{scope:'col'},[label])))]),body])]);
  const page=kit.sheet([E('link',{rel:'stylesheet',href:L.resource('chester-ui/traffic.css')+'?v=20261204-dashboard'}),E('link',{rel:'stylesheet',href:L.resource('chester-ui/protection.css')+'?v=1'}),navigation.render('traffic'),E('div',{'class':'ct-top'},[kit.head('Live Traffic','See which devices and destinations use your Internet connection.','network'),E('div',{'class':'ct-actions'},[this.status,kit.button('Export CSV',()=>this.exportCSV(),{'class':'st-button secondary'})])]),
   E('section',{'class':'ct-monitor-bar','aria-label':'Traffic Display Controls'},[kit.toggle('Live Updates',live,'Pause affects this page only.'),kit.field('Chart Time Range',windowSelect),kit.field('Rate Units',unitSelect),this.cadence]),this.metrics,this.feedback,
   kit.card('Live Bandwidth','Measured download and upload rates',[E('div',{'class':'ct-chart-labels'},[this.scale,E('span',{},[E('span',{'class':'ct-legend-down'},['Download']),E('span',{'class':'ct-legend-up'},['Upload'])])]),this.chart,E('div',{'class':'ct-chart-footer'},[this.since,E('span',{},['Now'])])],'network'),
   E('div',{'class':'ct-breakdowns'},[kit.card('Traffic by Application / Website','Top 8 groups · DNS names and port hints',[groupTable(['Application / Website','Traffic','Identification'],this.appBody)],'network'),kit.card('Traffic by Device','Top 8 groups · active connections · largest traffic first',[groupTable(['Device','Traffic','Connections'],this.deviceBody)],'router')]),
   kit.card('Current Connections','Select a connection for details and block actions.',[E('div',{'class':'ct-toolbar'},[search,select('Direction',[['','All Directions'],...['Outbound','Inbound','Router','Local','Other'].map(v=>[v,v])],'direction'),select('Protocol',[['','All Protocols'],['tcp','TCP'],['udp','UDP'],['icmp','ICMP'],['icmpv6','ICMPv6']],'protocol')]),E('div',{'class':'ct-table-wrap'},[E('table',{'class':'ct-table'},[E('thead',{},[E('tr',{},['Source','Destination','Service','Application','Direction','Bytes','Packets'].map(n=>E('th',{scope:'col'},[n])))]),this.body])]),E('div',{'class':'ct-pagination'},[this.count,E('div',{},[this.prev,this.next])]),this.scope,E('details',{'class':'ct-measurements st-muted'},[E('summary',{},['About These Measurements']),E('p',{},['Traffic totals cover currently active connections, not hourly or lifetime usage. Rates sample flows present in consecutive snapshots; brief connections may be missed. Application / website names are observed DNS hints or port hints, not verified app identities. Shared Infrastructure identifies a hosting/CDN provider, not the app using it. Direct-IP gaming and encrypted traffic without an observed name can remain Unknown. Missing counters are unavailable; a + marks incomplete byte totals. Local switched traffic may bypass the router. No packet contents, external lookups or saved traffic history.'])]),this.updated],'network')],'st-traffic');
  this.refresh();poll.add(()=>this.refresh(),2);return page;
 },handleSave:null,handleSaveApply:null,handleReset:null
});
