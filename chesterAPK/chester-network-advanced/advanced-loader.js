'use strict';
'require view';
'require rpc';
'require poll';
var status=rpc.declare({object:'chester.advanced.install',method:'status',expect:{}});
var install=rpc.declare({object:'chester.advanced.install',method:'install',expect:{}});
return view.extend({
 load:async function(){var s=await status();if(s.installed){var tools=await L.require('view.lettucepi.advanced-tools');return {tools:tools,data:await tools.load()};}return {state:s};},
 render:function(result){
  if(result.tools)return result.tools.render(result.data);
  var self=this,s=result.state,note=E('p',{},[s.job?.error||'Download SNMPv3, NETCONF and iperf3 when you need them. Services remain disabled until configured.']),button=E('button',{type:'button','class':'ad-install-button',click:async function(){button.disabled=true;try{var r=await install();if(!r.success)throw new Error(r.error);note.textContent='Downloading and installing Advanced…';}catch(e){note.textContent=e.message;button.disabled=false;}}},['Install Advanced']);
  button.disabled=s.job?.phase==='running';
  poll.add(async function(){try{var current=await status();if(current.installed){window.location.reload();return;}if(current.job?.phase==='failed'){note.textContent=current.job.error||'Installation failed. Your network settings were preserved.';button.disabled=false;}}catch(e){}},3);
  return E('div',{'class':'ad-page ad-installer',style:'max-width:1100px;margin:auto;padding:18px 8px'},[E('link',{rel:'stylesheet',href:L.resource('chester-ui/network-tools.css')+'?v=network-tools-4'}),E('h2',{},['Advanced']),E('div',{'class':'ad-install-card',style:'padding:24px;border-radius:18px'},[E('h3',{},['Optional Network Tools']),note,button])]);
 },handleSave:null,handleSaveApply:null,handleReset:null
});
