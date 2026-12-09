'use strict';
'require view';
'require rpc';
'require ui';
'require uci';
'require poll';
var callReboot=rpc.declare({object:'system',method:'reboot',expect:{result:0}});
var status=rpc.declare({object:'chester.reboot',method:'status',expect:{}});
var configure=rpc.declare({object:'chester.reboot',method:'configure',params:['enabled','repeat','time','days'],expect:{}});
function loadStatus(){return status().then(s=>{if(!s.config)throw new Error('Schedule service unavailable.');return s;});}
function button(label,click,secondary){return E('button',{type:'button','class':'cr-button'+(secondary?' cr-secondary':''),click:click},[label]);}
function field(label,input){return E('label',{'class':'cr-field'},[E('span',{},[label]),input]);}
function rebootIcon(){
 const icon=E('span',{'class':'cr-emblem','aria-hidden':'true'});
 icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10a9 9 0 1 1 2.7 8.4M3 3v7h7"/></svg>';
 return icon;
}
return view.extend({
 load:function(){return Promise.all([uci.changes(),loadStatus().catch(()=>({unavailable:true}))]);},
 render:function(data){
  const changes=data[0];
  const pending=Object.values(changes||{}).some(v=>Array.isArray(v)&&v.length);
  this.saved=data[1];this.busy=false;this.dirty=false;
  const confirm=E('div',{'class':'cr-confirm',hidden:true},[
   E('strong',{},['Reboot Now?']),
   E('p',{},['Everyone connected will briefly lose internet access.']),
   E('div',{'class':'cr-actions'},[
    button('Cancel',()=>{confirm.hidden=true;actions.hidden=false;},true),
    button('Reboot Now',ui.createHandlerFn(this,'handleReboot'))
   ])
  ]);
  const rebootButton=button('Reboot',()=>{confirm.hidden=false;actions.hidden=true;});rebootButton.disabled=pending;
  const actions=E('div',{'class':'cr-actions'},[
   E('a',{'class':'cr-button cr-secondary',href:L.url('admin','dashboard','overview')},['Back to Home']),rebootButton
  ]);
  this.enabled=E('input',{type:'checkbox',role:'switch','aria-label':'Enable scheduled reboot','class':'cr-switch'});
  this.repeat=E('select',{},[E('option',{value:'daily'},['Every day']),E('option',{value:'weekly'},['Selected days'])]);
  this.time=E('input',{type:'time',step:60,'aria-label':'Reboot time'});
  this.days={};this.dayRow=E('div',{'class':'cr-days',role:'group','aria-label':'Reboot days'},['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>{
   const day=String((i+1)%7),b=button(label,()=>{b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')==='true'?'false':'true');this.changed();},true);
   b.setAttribute('aria-pressed','false');this.days[day]=b;return b;
  }));
  this.summary=E('div',{'class':'cr-summary','aria-live':'polite'});
  this.message=E('div',{'class':'cr-message',role:'status','aria-live':'polite'});
  this.saveButton=button('Save Schedule',()=>this.saveSchedule());
  this.cancelButton=button('Cancel',()=>{this.restore(this.saved);this.message.textContent='';},true);
  this.enabled.addEventListener('change',()=>this.changed());this.repeat.addEventListener('change',()=>this.changed());this.time.addEventListener('input',()=>this.changed());
  this.restore(this.saved);
  poll.add(()=>loadStatus().then(s=>{if(!this.busy){this.saved=s;if(!this.dirty)this.restore(s);else this.updateSummary(s);}}).catch(()=>{this.message.textContent='Schedule status unavailable. Refresh before saving.';}),30);
  return E('div',{'class':'cr-page'},[
   E('link',{rel:'stylesheet',href:L.resource('chester-ui/reboot.css')+'?v=schedule-2-header-20261208'}),
   E('div',{'class':'cr-heading'},[E('h2',{},['Reboot']),E('p',{},['A fresh connection. Your settings stay with you.'])]),
   E('section',{'class':'cr-card cr-now'},[
    E('div',{'class':'cr-now-heading'},[rebootIcon(),E('div',{},[E('h3',{},['Reboot Now']),E('p',{},['Your router will disconnect briefly and come back online automatically.']),E('p',{'class':'cr-kept'},['✓ Your settings are kept.'])])]),
    pending?E('p',{'class':'cr-notice'},['Save or discard your pending changes before you reboot.']):'',
    actions,confirm
   ]),
   E('section',{'class':'cr-card'},[
    E('h3',{},['Scheduled Reboot']),E('p',{},['Restart automatically at a time that suits you.']),
    E('label',{'class':'cr-enable'},[E('strong',{},['Enable schedule']),this.enabled]),
    E('div',{'class':'cr-fields'},[field('Repeat',this.repeat),field('Reboot time',this.time)]),this.dayRow,this.summary,
    E('p',{'class':'cr-help'},['Connected devices will briefly lose internet access. Times use the router timezone. Missed runs are skipped; schedules wait five minutes after startup.']),
    this.message,E('div',{'class':'cr-actions'},[this.cancelButton,this.saveButton])
   ])
  ]);
 },
 changed:function(){this.dirty=true;this.message.textContent='Unsaved changes.';this.updateControls();this.updateSummary(this.saved);},
 updateControls:function(){
  const unavailable=!!this.saved.unavailable,disabled=this.busy||unavailable||!this.enabled.checked;
  this.enabled.disabled=this.busy||unavailable;this.repeat.disabled=disabled;this.time.disabled=disabled;
  this.dayRow.hidden=this.repeat.value!=='weekly';
  Object.values(this.days).forEach(b=>{b.disabled=disabled;});
  this.saveButton.disabled=this.busy||unavailable;this.cancelButton.disabled=this.busy||unavailable;
 },
 updateSummary:function(s){
  this.summary.replaceChildren(E('strong',{},['Router timezone: '+(s.timezone||'Unavailable')]),E('span',{},[
   s.unavailable?'Schedule service unavailable.':!s.clock_ready?'Waiting for a valid router clock.':s.config?.error?s.config.error:!s.config?.enabled?'Scheduled reboot is off.':
   (this.dirty?'Saved schedule — next reboot: ':'Next reboot: ')+(s.next?.label||'Unavailable')
  ]));
  if(s.last_error && !this.dirty)this.message.textContent=s.last_error;
 },
 restore:function(s){
  const c=s.config||{enabled:false,repeat:'daily',time:'03:00',days:['1','3','5']};
  this.saved=s;this.enabled.checked=!!c.enabled;this.repeat.value=c.repeat;this.time.value=c.time;
  Object.entries(this.days).forEach(([day,b])=>b.setAttribute('aria-pressed',String((c.days||[]).includes(day))));
  this.dirty=false;this.updateControls();this.updateSummary(s);
 },
 saveSchedule:async function(){
  const days=Object.keys(this.days).filter(day=>this.days[day].getAttribute('aria-pressed')==='true').sort();
  if(this.enabled.checked && this.repeat.value==='weekly'&&!days.length){this.message.textContent='Select at least one day.';return;}
  if(!/^(0\d|1\d|2[0-3]):[0-5]\d$/.test(this.time.value)){this.message.textContent='Enter a valid reboot time.';return;}
  this.busy=true;this.updateControls();this.message.textContent='Saving…';
  try{
   const r=await configure(this.enabled.checked?'1':'0',this.repeat.value,this.time.value,(days.length?days:['1','3','5']).join(','));
   if(!r.success)throw new Error(r.error||'Could not save schedule.');
   this.restore(r.status);this.message.textContent='Schedule saved. No reboot was requested.';
  }catch(e){this.message.textContent=e.message||String(e);}
  finally{this.busy=false;this.updateControls();}
 },
 handleReboot:function(){
  return callReboot().then(function(res){
   if(res!==0)throw new Error(_('The router could not reboot. Please try again.'));
   ui.showModal(_('Rebooting…'),[E('p',{'class':'spinning'},_('Waiting for your router to come back online…'))]);
   ui.awaitReconnect();
  }).catch(function(e){ui.addNotification(null,E('p',{},[e.message]),'danger');});
 },
 handleSaveApply:null,handleSave:null,handleReset:null
});
