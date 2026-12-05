const fs=require('node:fs'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/../payload/www/luci-static/resources/view/lettucepi/failover.js','utf8');
// Minimal DOM exercises real render/event handlers without network/settings writes.
function E(tag,attrs={},children=[]) {
  const node={tag,attrs,children:[],style:{},listeners:{},value:attrs.value||'',disabled:!!attrs.disabled,
    classList:{toggle(){},remove(){},add(){}},
    appendChild(child){this.children.push(child);return child;},
    append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;},
    addEventListener(name,cb){this.listeners[name]=cb;},
    setAttribute(key,value){this.attrs[key]=value;},
    getBoundingClientRect(){return {left:0,right:300,top:0,bottom:300};}
  };
  if(!Array.isArray(children))children=[children];node.children.push(...children);
  return node;
}
const calls=[];let current;
const rpc={declare:s=>async(...args)=>{calls.push([s.method,args]);return s.method==='status'?current:{success:true};}};
const ui={createHandlerFn:(ctx,fn)=>fn.bind(ctx),addNotification(){}};
const page=Function('view','rpc','linkResult','ui','poll','uci','E','document','L',source)(
  {extend:o=>o},rpc,{render(){}},ui,{add(){}},{get(){return '';}},E,
  {getElementById(){return null;},head:E('head')},
  {resource:path=>path,url:(...parts)=>'/'+parts.join('/')});
const c={enabled:true,mode:'balance',primary:'cellular',backup:'wan',tertiary:'wifiwan',
  primary_weight:'1',backup_weight:'2',tertiary_weight:'3',targets:['1.1.1.1'],recover_count:'3'};
current={running:true,config:c,active:'balanced',participating:['cellular','wan','wifiwan'],
  wan:{iface:'cellular',up:true,health:'up'},cell:{iface:'wan',up:true,health:'up'},third:{iface:'wifiwan',up:true,health:'up'},
  link_tests:{running:false,results:[]},link_connections:{cellular:{ready:true},wan:{ready:true},wifiwan:{ready:true}}};
const root=page.render([current,[],[],{},{}]);
assert.equal(root.tag,'div');assert.equal(calls.length,0,'Render must not write settings');
assert.equal(page.priorityRefs.length,3);assert.deepEqual(page.weights.map(w=>w.value),['1','2','3']);
assert.deepEqual(page.weightShares.map(n=>n.textContent),['All healthy: 17% of new connections','All healthy: 33% of new connections','All healthy: 50% of new connections']);
assert.equal(page.headline.textContent,'Sharing across 3 connections');
assert.equal(page.priorityRefs[2].testButton.disabled,false);
page.priorityRefs[1].linkSwitch.checked=false;page.priorityRefs[1].linkSwitch.listeners.change();
assert.deepEqual(page.disabledLinks,['wan']);
assert.equal(page.priorityRefs[1].health.textContent,'Disabled');
assert.equal(page.priorityRefs[1].testButton.disabled,true);
assert.equal(page.modeButtons[3].disabled,true,'A disabled link cannot be forced');
assert.deepEqual(page.weightShares.map(n=>n.textContent),['All healthy: 25% of new connections','Disabled · excluded','All healthy: 75% of new connections']);
page.tertiary.value='other';page.updatePriorityVitals();
assert.equal(page.priorityRefs[2].testButton.disabled,true,'Unsaved tertiary must block link tests');page.tertiary.value='wifiwan';
page.moveOrder(2,0);
assert.deepEqual([page.primary.value,page.backup.value,page.tertiary.value],['wifiwan','cellular','wan']);
assert.deepEqual(page.weights.map(w=>w.value),['3','1','2'],'Weights must follow reordered connections');
assert.equal(page.priorityRefs[2].linkSwitch.checked,false,'Disabled state must follow Ethernet when reordered');
page.primary.value='cellular';page.primary.listeners.change();
assert.deepEqual([page.primary.value,page.backup.value,page.tertiary.value],['cellular','wifiwan','wan']);
assert.deepEqual(page.weights.map(w=>w.value),['1','3','2'],'Weights must follow selector swaps');
page.mode.value='auto';page.refreshMode();assert.equal(page.weightBox.style.display,'none');
page.mode.value='balance';page.refreshMode();assert.equal(page.weightBox.style.display,'');
(async()=>{
  page.targets.value='1.1.1.1';await page.saveSettings();
  const saved=calls.find(c=>c[0]==='set_config')[1];
  assert.deepEqual(saved.slice(9,13),['wan','1','3','2'],'Save must include tertiary and all weights');
  assert.equal(saved[13],'wan','Save must send the excluded interface');
  console.log('PASS UI: render without writes, three controls, shares, reorder/selector weight preservation, tertiary test readiness, modes and saved RPC arguments.');
})().catch(e=>{console.error(e);process.exitCode=1;});
