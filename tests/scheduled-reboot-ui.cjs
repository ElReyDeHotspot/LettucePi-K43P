const fs=require('node:fs'),assert=require('node:assert/strict');
function E(tag,attrs={},children=[]){return {tag,attrs,children:Array.isArray(children)?children:[children],value:attrs.value||'',checked:false,disabled:!!attrs.disabled,hidden:!!attrs.hidden,
 listeners:{},setAttribute(n,v){this.attrs[n]=v;},getAttribute(n){return this.attrs[n];},addEventListener(n,cb){this.listeners[n]=cb;},replaceChildren(...v){this.children=v;}};}
const source=fs.readFileSync(__dirname+'/../payload/www/luci-static/resources/view/system/reboot.js','utf8');
const saved={config:{enabled:false,repeat:'daily',time:'03:00',days:['1','3','5']},timezone:'America/New_York',clock_ready:true,next:null};
let calls=[],poller;
const page=Function('view','rpc','ui','uci','poll','E','L',source)({extend:o=>o},{declare:d=>async(...args)=>{
 calls.push({method:d.method,args});if(d.method==='status')return saved;if(d.method==='configure')return {success:true,status:{...saved,config:{enabled:args[0]==='1',repeat:args[1],time:args[2],days:args[3].split(',')}}};return 0;
}},{createHandlerFn:(ctx,fn)=>(typeof fn==='string'?ctx[fn]:fn).bind(ctx),addNotification(){},showModal(){},awaitReconnect(){}},{changes:async()=>({})},{add:cb=>{poller=cb;}},E,{resource:p=>p,url:(...p)=>'/'+p.join('/')});
(async()=>{
 const tree=page.render([{},saved]);assert.equal(calls.length,0,'Render changed settings');assert.equal(page.enabled.checked,false);assert.equal(page.time.disabled,true);assert.equal(page.dayRow.hidden,true);
 page.enabled.checked=true;page.repeat.value='weekly';page.changed();assert.equal(page.time.disabled,false);assert.equal(page.dayRow.hidden,false);
 for(const b of Object.values(page.days))b.setAttribute('aria-pressed','false');await page.saveSchedule();assert.equal(calls.length,0,'Empty weekly schedule sent');
 page.days['0'].setAttribute('aria-pressed','true');page.time.value='25:00';await page.saveSchedule();assert.equal(calls.length,0,'Invalid time sent');
 page.time.value='04:15';await page.saveSchedule();assert.deepEqual(calls[0],{method:'configure',args:['1','weekly','04:15','0']});assert.equal(calls.some(c=>c.method==='reboot'),false,'Saving schedule rebooted');
 page.time.value='05:00';page.changed();page.cancelButton.attrs.click();assert.equal(page.time.value,'04:15');assert.equal(page.dirty,false);
 page.time.value='06:00';page.changed();await poller();assert.equal(page.time.value,'06:00','Polling overwrote unsaved edits');
 page.restore({unavailable:true});assert.equal(page.saveButton.disabled,true,'Backend failure permits saving');
 const pending=page.render([{network:[['set','example']]},saved]);const actions=pending.children[2].children.find(e=>e?.attrs?.class==='cr-actions');assert.equal(actions.children[1].disabled,true,'Pending changes allow immediate reboot');
 console.log('PASS scheduled reboot UI: off default, form enable/day toggles, validation, save without reboot, cancel, polling preservation, backend failure and immediate reboot pending-change guard.');
})().catch(e=>{console.error(e);process.exitCode=1;});
