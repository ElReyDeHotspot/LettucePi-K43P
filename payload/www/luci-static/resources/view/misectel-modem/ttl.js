'use strict';
'require view';
'require rpc';
'require poll';
'require chester-ui.settings as settings';

const getStatus=rpc.declare({object:'misectel',method:'ttl_status',expect:{}});
const applyValues=rpc.declare({object:'misectel',method:'set_ttl_values',params:['enabled','ttl','hl'],expect:{}});
return view.extend({
 load(){return getStatus();},
 showStatus(data){
  this.statusData=data;this.enabled.checked=data.enabled===true||data.enabled===1||data.enabled==='1';
  this.ttlValue.textContent=data.ttl||'—';this.hlValue.textContent=data.hl||'—';
  this.appliedValue.textContent=data.applied?(data.enabled?'Verified':'Off'):'Needs attention';
  this.liveNote.textContent=data.applied?(data.enabled?'Both values match the live firewall rules.':'TTL and hop-limit rewriting are disabled.'):'The live rules do not match the saved setting.';
 },
 async apply(useSavedValues){
  if(this.busy)return;
  const enabled=this.enabled.checked,stored=useSavedValues&&!enabled?this.statusData:null;
  const rawTTL=stored?stored.ttl:this.ttlInput.value,rawHL=stored?stored.hl:this.hlInput.value;
  const ttl=String(Number(rawTTL)),hl=String(Number(rawHL));
  if(!rawTTL||!rawHL||![ttl,hl].every(v=>/^[1-9][0-9]{0,2}$/.test(v)&&Number(v)<=255)){this.message.textContent='Enter whole numbers from 1 to 255 for both TTL and HL.';this.message.className='st-message error';this.showStatus(this.statusData);return;}
  this.busy=true;this.applyRevision++;
  this.enabled.disabled=this.sameValue.disabled=this.ttlInput.disabled=this.hlInput.disabled=true;
  this.message.className='st-message';this.message.textContent='Applying and checking live rules…';
  try{
   const result=await applyValues(enabled?'1':'0',ttl,hl);
   if(!result.success)throw new Error(result.message||'TTL/HL could not be applied.');
   this.showStatus(result);this.message.className='st-message success';this.message.textContent=result.enabled?'IPv4 TTL '+result.ttl+' and IPv6 HL '+result.hl+' are applied and verified.':'TTL/HL rewriting is off.';
  }catch(error){try{this.showStatus(await getStatus());}catch(ignored){this.showStatus(this.statusData);}this.message.className='st-message error';this.message.textContent=error.message||String(error);}
  finally{
   this.busy=false;
   this.enabled.disabled=this.sameValue.disabled=this.ttlInput.disabled=false;
   this.hlInput.disabled=this.sameValue.checked;
  }
 },
 render(data){
  this.enabled=E('input',{type:'checkbox',checked:data.enabled?'checked':null,'aria-label':'TTL On or Off',change:(ev)=>this.apply(!ev.currentTarget.checked)});
  this.ttlInput=E('input',{type:'number',min:1,max:255,step:1,value:data.ttl||'64',input:()=>{if(this.sameValue.checked)this.hlInput.value=this.ttlInput.value;},change:()=>this.apply(false)});
  this.hlInput=E('input',{type:'number',min:1,max:255,step:1,value:data.hl||data.ttl||'64',change:()=>this.apply(false)});
  this.sameValue=E('input',{type:'checkbox',checked:String(data.ttl)===String(data.hl)?'checked':null,change:()=>{this.hlInput.disabled=this.sameValue.checked;if(this.sameValue.checked)this.hlInput.value=this.ttlInput.value;return this.apply(false);}});this.hlInput.disabled=this.sameValue.checked;
  const ttlStat=settings.stat('IPv4 TTL','—','network'),hlStat=settings.stat('IPv6 Hop Limit','—','network'),activeStat=settings.stat('Live Rules','—','check');
  this.ttlValue=ttlStat.querySelector('strong');this.hlValue=hlStat.querySelector('strong');this.appliedValue=activeStat.querySelector('strong');this.liveNote=E('p',{'class':'st-muted'});this.message=E('div',{'class':'st-message',role:'status','aria-live':'polite'});
  const card=settings.card('TTL & Hop Limit','Set the value clients use when traffic leaves your LAN.',[
   settings.toggle('TTL On / Off',this.enabled,'Applies immediately. Off removes TTL/HL rewriting from forwarded Main LAN and VLAN traffic.'),
   settings.toggle('Use the Same Value for Both',this.sameValue,'Keep IPv4 TTL and IPv6 HL together, or turn this off to set them separately.'),
   E('div',{'class':'st-fields ttl-values'},[settings.field('IPv4 TTL',this.ttlInput,'Whole number from 1 to 255.'),settings.field('IPv6 Hop Limit (HL)',this.hlInput,'Whole number from 1 to 255.')]),
   this.message,E('p',{'class':'st-muted'},['Switches apply immediately. Values apply when you finish editing. The page verifies the live firewall.'])
  ],'network');
  const root=settings.sheet([settings.head('TTL/HL','One place for IPv4 and IPv6.','network'),E('div',{'class':'st-summary'},[ttlStat,hlStat,activeStat]),this.liveNote,card,E('details',{'class':'st-card st-advanced'},[E('summary',{},['How This Works']),E('p',{'class':'st-muted'},['TTL is the IPv4 time-to-live value. HL is the equivalent hop limit for IPv6. Rewriting applies to traffic forwarded from br-lan and its VLAN interfaces. IPv6 neighbor discovery keeps its required hop limit.']),E('p',{'class':'st-muted'},['Flow offloading is disabled while rewriting is active so forwarded packets pass through these rules. Router-originated traffic is unchanged.'])])],'st-ttl');
  this.applyRevision=0;
  this.showStatus(data);
  poll.add(()=>{
   if(this.busy)return Promise.resolve();
   const revision=this.applyRevision;
   return getStatus().then(next=>{if(!this.busy&&revision===this.applyRevision)this.showStatus(next);});
  },15);
  return root;
 },handleSave:null,handleSaveApply:null,handleReset:null
});
