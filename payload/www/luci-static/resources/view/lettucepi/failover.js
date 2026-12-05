'use strict';
'require view';
'require chester-ui.link-result as linkResult';
'require rpc';
'require poll';
'require ui';
'require uci';

var status = rpc.declare({object:'failover', method:'status', expect:{}});
var startLinkTest = rpc.declare({object:'failover',method:'test_start',params:['role','notice'],expect:{}});
var cancelLinkTest = rpc.declare({object:'failover',method:'test_cancel',expect:{}});
var interfaces = rpc.declare({object:'network.interface', method:'dump', expect:{interface:[]}});
var save = rpc.declare({object:'failover', method:'set_config', params:['enabled','mode','primary','backup','targets','interval','fail_count','recover_count','timeout','tertiary','primary_weight','backup_weight','tertiary_weight','disabled_links'], expect:{}});
var builtinPorts = rpc.declare({object:'luci', method:'getBuiltinEthernetPorts', expect:{result:[]}});
var devices = rpc.declare({object:'network.device', method:'status', expect:{'':{}}});
var wanRole = rpc.declare({object:'misectel', method:'wan_to_lan', expect:{}});
var setWanRole = rpc.declare({object:'misectel', method:'set_wan_to_lan', params:['enabled'], expect:{}});

var CSS = `
.fo-page{max-width:1040px;margin:auto;padding:18px 8px 30px;color:#172033;font-size:14px}
.fo-page *{box-sizing:border-box}.fo-heading,.fo-between{display:flex;align-items:center;justify-content:space-between;gap:14px}.fo-heading{margin-bottom:20px}.fo-heading h2{margin:0 0 5px;font-size:27px}.fo-muted{color:#68768a;font-size:13px;line-height:1.5}.fo-card{border:1px solid #dfe6ee;border-radius:20px;padding:22px;margin-bottom:18px;background:#fff;box-shadow:0 5px 20px #20365406}.fo-card h3{font-size:17px;margin:0 0 9px}.fo-page button{font-family:inherit;cursor:pointer;line-height:1.25}.fo-heading h2{border:0;padding:0}.fo-slot{display:flex;flex-direction:column}.fo-uplink{flex:1}.fo-page button:focus-visible,.fo-page summary:focus-visible,.fo-page input:focus-visible,.fo-page select:focus-visible{outline:3px solid #76a6ef;outline-offset:3px}.fo-page button:disabled{opacity:.55;cursor:wait}.fo-pill{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:20px;background:#edf1f6;color:#59677a;font-size:12px;font-weight:700;white-space:nowrap}.fo-pill.online{background:#e4f6ec;color:#137448}.fo-pill.offline{background:#fbebed;color:#b53643}.fo-state{font-size:21px;font-weight:750;margin-bottom:5px}.fo-enable{display:flex;align-items:center;gap:14px;min-height:60px;cursor:pointer}.fo-enable strong{display:block;font-size:18px;margin-bottom:3px}.fo-enable input{appearance:none;flex:none;width:54px;height:32px;margin:0;border:0;border-radius:20px;background:#c1cbd7;position:relative;cursor:pointer;transition:background .18s}.fo-enable input:before{content:'';position:absolute;left:4px;top:4px;width:24px;height:24px;border-radius:50%;background:white;box-shadow:0 1px 5px #17203326;transition:transform .18s}.fo-enable input:checked{background:#d8273e}.fo-enable input:checked:before{transform:translateX(22px)}
.fo-page .fo-ports{grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-flow:row;grid-auto-columns:auto;gap:8px}.fo-ports .misectel-dashboard-port-panel__port{min-width:0;min-height:86px;padding:16px 8px 12px;font-family:inherit;display:flex;flex-direction:column;align-items:stretch}.fo-ports button{appearance:none;width:100%;font-size:inherit}.fo-ports .misectel-dashboard-port-panel__name{font-size:16px}.fo-ports .misectel-dashboard-port-panel__speed{font-size:12px}.fo-help{padding:14px 16px;border-radius:14px;background:#edf5ff;color:#345778;line-height:1.5;margin-bottom:18px}
.fo-order-heading{margin-bottom:20px}.fo-order-heading p{margin:0}.fo-order{display:grid;grid-template-columns:1fr 1fr;gap:18px}.fo-slot{min-width:0;border:2px solid transparent;border-radius:18px;padding:5px;transition:background .15s,border-color .15s}.fo-slot.is-drop{border-color:#d8273e;background:#fff0f2}.fo-role{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:15px;font-weight:750}.fo-role-number{display:grid;place-items:center;width:28px;height:28px;background:#edf1f6;border-radius:50%;font-size:13px}.fo-slot:first-child .fo-role-number{background:#e6efff;color:#255a9c}.fo-uplink{position:relative;display:flex;flex-direction:column;min-height:282px;padding:20px;border:1px solid #d7e0eb;border-radius:16px;background:#f8fafc;will-change:transform;user-select:none;-webkit-user-select:none}.fo-slot:first-child .fo-uplink{background:#f2f6ff;border-color:#bdcfe9}.fo-uplink.is-lifted{z-index:5;box-shadow:0 18px 40px #17203330;opacity:.95}.fo-uplink.is-native-drag{opacity:.45}.fo-uplink-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:18px}.fo-icon{width:52px;height:52px;display:grid;place-items:center;border-radius:14px;background:#e7edf5;color:#325778}.fo-icon svg{width:30px;height:30px}.fo-grip{display:grid;place-items:center;touch-action:none;width:44px;height:44px;min-width:44px;border:1px solid #d7e0eb;border-radius:12px;background:#fff;color:#64788e;cursor:grab!important}.fo-grip:active{cursor:grabbing!important}.fo-grip svg{width:22px;height:22px}.fo-uplink h4{margin:0 0 8px;font-size:23px;font-weight:750;line-height:1.2;overflow-wrap:anywhere}.fo-uplink-status{align-self:flex-start;margin-bottom:9px}.fo-uplink-detail{min-height:40px;font-size:13px;color:#62738a;line-height:1.45;margin-bottom:17px;overflow-wrap:anywhere}.fo-uplink-action{min-height:48px;width:100%;padding:10px 8px;border:1px solid #bfcddd;background:white;border-radius:12px;color:#294c72;font-size:13px;font-weight:700;margin-top:auto}.fo-uplink-action:hover{background:#eaf1fa}.fo-in-use{display:none;color:#225fa5;font-weight:700;font-size:12px;margin-bottom:8px}.fo-in-use.visible{display:block}.fo-order-note{margin-top:16px;min-height:20px;font-size:13px;color:#60748c;line-height:1.5}
.fo-test-button{min-height:46px;width:100%;margin:0 0 10px;padding:10px 5px;border:1px solid #aac3e2;border-radius:12px;background:#eaf3ff;color:#215d98;font-size:13px;font-weight:700}.fo-test-result{font-size:12px;line-height:1.5;margin-bottom:12px;overflow-wrap:anywhere;user-select:text}.fo-test-row{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap}.fo-test-row strong{color:#254c71}.fo-test-result.error{color:#b53643}.fo-test-notice{margin:0 0 16px}.fo-test-notice a{color:#255f9e;text-decoration:underline}
.fo-modes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:16px}.fo-mode{min-height:56px;border:1px solid #d7e0eb;border-radius:13px;padding:10px 7px;background:#f8fafc;color:#52657e;font-size:14px;font-weight:650}.fo-mode[aria-pressed=true]{border-color:#d8273e;background:#fff0f2;color:#b71e34;box-shadow:inset 0 0 0 1px #d8273e}.fo-mode-note{margin-top:12px;min-height:22px}
.fo-page .fo-lan-action{min-height:44px;border:1px solid #b8cbe2;background:#edf4ff;color:#23588b;gap:7px;padding:8px 10px;cursor:pointer}.fo-page .fo-lan-action:hover{background:#deebff;border-color:#7c9fca}
.fo-uplink h4{min-height:56px}.fo-test-row{display:grid;grid-template-columns:1fr;gap:0;margin-bottom:6px}.fo-test-row strong{font-size:15px}
.fo-details{padding:0}.fo-details summary{min-height:60px;padding:19px 22px;font-size:15px;font-weight:700;cursor:pointer}.fo-details-body{padding:0 22px 22px}.fo-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.fo-field{display:flex;flex-direction:column;gap:8px;font-size:13px;margin-bottom:18px}.fo-page input:not([type=checkbox]),.fo-page select{width:100%;min-width:0;min-height:48px;border:1px solid #cad5e2;border-radius:11px;padding:10px 12px;background:#fafcff;font-size:15px}.fo-kv{display:grid;grid-template-columns:90px 1fr;gap:8px;font-size:13px}.fo-kv span:nth-child(odd){color:#69778b}.fo-kv span:nth-child(even){overflow-wrap:anywhere}.fo-link-detail h4{font-size:15px;margin:0 0 14px}.fo-log{max-height:210px;overflow:auto;white-space:pre-wrap;font-size:12px;color:#53647b;margin:0}.fo-actions{position:sticky;bottom:12px;z-index:8;display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:76px;padding:13px 16px;border:1px solid #dfe6ee;border-radius:16px;background:#fffffff5;box-shadow:0 8px 26px #17203312;margin:20px 0}.fo-save{min-height:48px;padding:12px 24px;border:0;border-radius:12px;background:#d8273e;color:white;font-size:15px;font-weight:700;white-space:nowrap}.fo-result{color:#63748b;font-size:13px;line-height:1.4}.fo-result.error{color:#b53643}
@media(max-width:600px){.fo-page{padding:12px 0 24px}.fo-card{padding:16px;border-radius:17px}.fo-heading h2{font-size:25px}.fo-order{gap:8px}.fo-slot{padding:2px}.fo-uplink{padding:12px;min-height:288px;border-radius:13px}.fo-uplink h4{font-size:20px}.fo-icon{width:43px;height:43px;border-radius:11px}.fo-icon svg{width:26px;height:26px}.fo-uplink-top{gap:4px;margin-bottom:15px}.fo-role{font-size:13px;gap:6px}.fo-role-number{width:25px;height:25px}.fo-uplink-detail{font-size:12px;min-height:49px}.fo-pill{padding:6px 9px;font-size:11px}.fo-modes{gap:7px}.fo-mode{font-size:12px;min-height:55px}.fo-grid{grid-template-columns:1fr;gap:0}.fo-details{padding:0}.fo-details summary{padding:18px 16px}.fo-details-body{padding:0 16px 16px}.fo-actions{bottom:8px;padding:11px 12px;gap:10px}.fo-save{padding:12px 17px}.fo-enable strong{font-size:17px}}
@media(prefers-reduced-motion:reduce){.fo-page *{transition:none!important}}
`;

CSS += `.fo-weight-box{margin-top:18px}.fo-weight-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.fo-weight-grid .fo-muted{display:block;margin-top:8px}@media(max-width:760px){.fo-weight-grid{grid-template-columns:1fr}}`;
CSS += `.fo-order{grid-template-columns:repeat(3,minmax(0,1fr))}.fo-modes{grid-template-columns:repeat(5,minmax(0,1fr))}.fo-move-actions{display:flex;gap:8px;margin-top:auto;padding-top:14px}.fo-move-actions button{flex:1;border:1px solid #cbd7e7;border-radius:10px;padding:10px 6px;background:transparent;color:inherit}.fo-wifi-settings{display:block;margin:10px 0;color:#2563eb}.fo-slot.is-drop{border-color:#2563eb;background:#edf4ff}.fo-enable input:checked{background:#2563eb}@media(max-width:760px){.fo-order{grid-template-columns:1fr}.fo-modes{display:flex;flex-wrap:wrap}.fo-mode{flex:1 1 42%}.fo-uplink{min-height:250px}}`;

// Override the legacy four-slot segmented control with five equal slots.
CSS += `.fo-page.chester-ios .fo-modes{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.fo-page.chester-ios .fo-mode{display:flex;align-items:center;justify-content:center;width:100%;min-width:0;min-height:60px;margin:0;white-space:normal;text-align:center}.fo-page.chester-ios .fo-link-enable{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0 0 14px;font-size:13px;font-weight:600;cursor:pointer}.fo-page.chester-ios .fo-link-switch{appearance:none!important;position:relative;flex:none;width:44px!important;height:26px!important;min-height:26px!important;margin:0!important;padding:0!important;border:0!important;border-radius:20px;background:#aebbc9!important;cursor:pointer}.fo-link-switch:before{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0002}.fo-page.chester-ios .fo-link-switch:checked{background:var(--ios-blue,#007aff)!important}.fo-link-switch:checked:before{transform:translateX(18px)}.fo-link-note{margin:0 0 16px}.fo-uplink.is-excluded .fo-icon{opacity:.55}@media(max-width:760px){.fo-page.chester-ios .fo-modes{grid-template-columns:repeat(6,minmax(0,1fr))}.fo-page.chester-ios .fo-mode{grid-column:span 2;min-height:60px}.fo-page.chester-ios .fo-mode:nth-child(-n+2){grid-column:span 3}}`;

function icon(kind) {
    var node = E('span', {'class':'fo-icon','aria-hidden':'true'});
    node.innerHTML = kind === 'wifi' ? '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12q13-12 26 0M8 18q8-8 16 0M13 24q3-3 6 0"/><circle cx="16" cy="28" r="1"/></svg>' : kind === 'wan'
        ? '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="7" width="22" height="18" rx="3"/><path d="M10 12v5m4-5v5m4-5v5m4-5v5M11 25v-4h10v4"/></svg>'
        : '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 25v-4m6 4V16m6 9V11m6 14V6"/></svg>';
    return node;
}

return view.extend({
    load: function() { return Promise.all([status(), interfaces(), builtinPorts(), devices(), wanRole(), uci.load('misectel')]); },
    render: function(data) {
        var oldStyle = document.getElementById('k45p-failover-css');
        if (oldStyle) oldStyle.remove();
        document.head.appendChild(E('style', {id:'k45p-failover-css'}, [CSS]));
        if (!document.getElementById('misectel-dashboard-css')) document.head.appendChild(E('link', {id:'misectel-dashboard-css',rel:'stylesheet',href:L.resource('misectel-dashboard/dashboard.css')}));
        var self = this, s = data[0] || {}, c = s.config || {};
        this.interfaceData = data[1] || [];
        var names = ['cellular','wan','wifiwan',c.primary||'cellular',c.backup||'wan',c.tertiary||'wifiwan'];
        this.interfaceData.forEach(function(i) { if (i.interface !== 'lan' && i.interface !== 'loopback' && i.proto !== 'dhcpv6') names.push(i.interface); });
        names = names.filter(function(n,i,a) { return a.indexOf(n) === i; });
        function select(value, options) {
            var e = E('select');
            options.forEach(function(o) { e.appendChild(E('option', {value:o[0]}, [o[1]])); });
            e.value = value; return e;
        }
        function field(label, node) { return E('label', {'class':'fo-field'}, [E('span', {}, [label]), node]); }
        function number(value,min,max) { return E('input', {type:'number',value:String(value),min:min,max:max,inputmode:'numeric'}); }
        this.wanIsLan = !!(data[4] || {}).enabled;
        this.portBusy = false; this.saving = false; this.dirty = false;
        this.portBox = E('div', {'class':'misectel-dashboard-port-panel fo-ports','aria-label':'Ethernet Ports'});
        var labels = {}, rawLabels = uci.get('misectel','clients','port_labels') || '';
        String(Array.isArray(rawLabels) ? rawLabels.join(' ') : rawLabels).split(/[\s,]+/).forEach(function(pair) { var kv=pair.split('='); if(kv.length===2) labels[kv[0].toLowerCase()]=kv[1]; });
        this.portEntries = (data[2] || []).filter(function(p) { return /^lan[123]$|^wan$/.test(p.device); }).sort(function(a,b) { return (a.device==='wan'?99:-Number(a.device.replace('lan','')))-(b.device==='wan'?99:-Number(b.device.replace('lan',''))); }).map(function(p) {
            var isWan = p.device === 'wan', label = E('strong', {'class':'misectel-dashboard-port-panel__name'}), speed = E('div', {'class':'misectel-dashboard-port-panel__speed'});
            var node = E(isWan?'button':'div', isWan?{type:'button',click:ui.createHandlerFn(self,function() { return self.toggleWanPort(); })}:{}, [label,speed]);
            self.portBox.appendChild(node); return {device:p.device,isWan:isWan,label:label,speed:speed,node:node,name:labels[p.device]||p.device.toUpperCase()};
        });
        this.wanNotice = E('div', {'class':'fo-help'}, ['The WAN socket is in LAN mode. Tap its icon above to use it for internet.']);
        this.enable = E('input', {type:'checkbox','class':'st-switch fo-master-switch',role:'switch','aria-label':'Enable Failover'}); this.enable.checked = !!c.enabled;
        this.enableNote = E('small', {'class':'fo-muted'});
        this.mode = select(c.mode || 'auto', [['auto','Automatic'],['balance','Load Balance'],['wan','Primary Only'],['cell','Secondary Only'],['third','Tertiary Only']]);
        this.disabledLinks = (c.disabled_links || []).slice();
        var opts = names.map(function(n) { return [n,self.connectionName(n)+' ('+n+')']; });
        this.primary=select(c.primary||'cellular',opts); this.backup=select(c.backup||'wan',opts); this.tertiary=select(c.tertiary||'wifiwan',opts);
        this.weights=[number(c.primary_weight||1,1,100),number(c.backup_weight||1,1,100),number(c.tertiary_weight||1,1,100)];
        this.weightShares=[];
        this.weightBox=E('div',{'class':'fo-weight-box'},[
            E('div',{'class':'fo-grid fo-weight-grid'},this.weights.map(function(input,i){
                var share=E('span',{'class':'fo-muted','aria-live':'polite'});self.weightShares.push(share);
                return field(['Primary Weight','Secondary Weight','Tertiary Weight'][i],E('div',{},[input,share]));
            })),
            E('p',{'class':'fo-muted'},['Weights 1–100 control the share of new connections, not bandwidth. Equal weights share equally. Failed links are excluded; recovered links rejoin automatically.'])
        ]);
        this.draftOrder = [this.primary.value,this.backup.value,this.tertiary.value];
        this.targets = E('input', {type:'text',value:(c.targets||[]).join(', '),inputmode:'decimal'});
        this.interval = number(c.interval||2,2,300); this.fail = number(c.fail_count||1,1,60); this.recover = number(c.recover_count||3,1,120); this.probeTimeout = number(c.timeout||1,1,5);
        this.headline = E('div', {'class':'fo-state'}); this.description = E('div', {'class':'fo-muted'}); this.badge = E('span', {'class':'fo-pill'});
        this.orderBox = E('div', {'class':'fo-order','aria-label':'Connection Priority'});
        this.orderNote = E('div', {'class':'fo-order-note','aria-live':'polite'});
        this.wanCard = E('div', {'class':'fo-link-detail'}); this.cellCard = E('div', {'class':'fo-link-detail'}); this.thirdCard=E('div',{'class':'fo-link-detail'});
        this.events = E('pre', {'class':'fo-log'}); this.message = E('span', {'class':'fo-result','aria-live':'polite'}, []);
        this.modeButtons = [['auto','Automatic'],['balance','Load Balance'],['wan','Primary Only'],['cell','Secondary Only'],['third','Tertiary Only']].map(function(m) {
            return E('button', {type:'button','class':'fo-mode','aria-pressed':String(self.mode.value===m[0]),click:function() { self.mode.value=m[0]; self.refreshMode(); self.markDirty(); }}, [m[1]]);
        });
        this.modeNote = E('div', {'class':'fo-muted fo-mode-note'});
        this.saveButton = E('button', {'class':'fo-save st-button',type:'button',click:ui.createHandlerFn(this,this.saveSettings)}, ['Save Changes']);
        [this.primary,this.backup,this.tertiary].forEach(function(input,index) {
            input.addEventListener('change',function() {
                var previous=self.draftOrder.slice(), inputs=[self.primary,self.backup,self.tertiary];
                inputs.forEach(function(other,i) {if(i!==index && other.value===input.value)other.value=previous[index];});
                var values=self.weights.map(function(w){return w.value;});
                inputs.forEach(function(other,i){var old=previous.indexOf(other.value);if(old>=0)self.weights[i].value=values[old];});
                self.drawOrder(); self.markDirty();
            });
        });
        var root = E('div', {'class':'fo-page chester-ios chester-settings st-failover'}, [
            E('link',{rel:'stylesheet',href:L.resource('chester-ui/ios.css')+'?v=20261124-4'}),
            E('link',{rel:'stylesheet',href:L.resource('chester-ui/settings.css')+'?v=20261124-9'}),
            E('link',{rel:'stylesheet',href:L.resource('chester-ui/failover.css')+'?v=20261205-symmetry-2'}),
            E('div', {'class':'fo-heading'}, [E('div', {}, [E('div',{'class':'st-title',role:'heading','aria-level':'2'},['Failover']),E('div', {'class':'fo-muted'}, ['Choose your Primary, Secondary and Tertiary internet connections.'])]),this.badge]),
            E('div', {'class':'fo-card'}, [this.portBox,E('div', {'class':'fo-muted',style:'margin-top:14px'}, ['Tap WAN to switch this socket between internet and LAN.'])]),
            this.wanNotice,
            E('section', {'class':'fo-card fo-control-card'}, [
                E('label', {'class':'fo-enable st-toggle'}, [E('span', {}, [E('strong', {}, ['Failover']),this.enableNote]),this.enable]),
                E('div', {'class':'fo-state-panel'}, [this.headline,this.description])
            ]),
            E('section', {'class':'fo-card fo-order-card','aria-label':'Set Connection Priority'}, [
                E('div', {'class':'fo-order-heading'}, [E('h3', {}, ['Your Connection Order']),E('p', {'class':'fo-muted'}, ['Drag a handle to reorder all three WANs, or use the move buttons.'])]),
                E('p',{'class':'fo-muted fo-link-note'},['Disabled links are skipped by failover and load balancing. Their network settings stay configured. Save changes to apply.']),
                E('div',{'class':'fo-muted fo-test-notice'},['Test each link with M-Lab NDT. Tests use data and may slow other traffic. M-Lab publishes results and your public IP address. ',E('a',{href:'https://www.measurementlab.net/privacy/',target:'_blank',rel:'noopener noreferrer'},['Privacy policy'])]),this.orderBox,this.orderNote
            ]),
            E('section', {'class':'fo-card'}, [E('h3', {}, ['How Should It Connect?']),E('div', {'class':'fo-modes','aria-label':'Operating Mode'}, this.modeButtons),this.modeNote,this.weightBox]),
            E('details', {'class':'fo-card fo-details'}, [E('summary', {}, ['Advanced Settings']),E('div', {'class':'fo-details-body'}, [
                E('div', {'class':'fo-grid fo-interface-grid'}, [field('Primary Interface',this.primary),field('Secondary Interface',this.backup),field('Tertiary Interface',this.tertiary)]),
                field('Ping Targets',this.targets),
                E('div', {'class':'fo-grid fo-timing-grid'}, [field('Seconds Between Checks',this.interval),field('Probe Timeout (Seconds)',this.probeTimeout),field('Failed Checks Before Switching',this.fail),field('Healthy Checks Before Returning to Primary',this.recover)]),
                E('div', {'class':'fo-muted'}, ['Use one to six IPv4 addresses, separated by commas. Load Balance applies to devices on this LAN and shares connections, not individual packets or one download. Existing sessions may reconnect if their uplink fails. These modes manage IPv4; IPv6 keeps its existing settings.'])
            ])]),
            E('details', {'class':'fo-card fo-details'}, [E('summary', {}, ['Connection Details']),E('div', {'class':'fo-details-body fo-grid fo-connection-grid'}, [this.wanCard,this.cellCard,this.thirdCard])]),
            E('details', {'class':'fo-card fo-details'}, [E('summary', {}, ['Recent Events']),E('div', {'class':'fo-details-body'}, [this.events])]),
            E('div', {'class':'fo-actions'}, [E('div',{'class':'fo-footer-copy'},[E('span',{'class':'fo-muted'},['Changes apply when you save.']),this.message]),this.saveButton])
        ]);
        root.addEventListener('input',function() { self.refreshMode(); self.markDirty(); });
        root.addEventListener('change',function() { self.refreshMode(); self.markDirty(); });
        this.drawOrder(); this.refreshMode(); this.updatePorts(data[3]||{},data[4]||{}); this.update(s);
        poll.add(async function() { if(self.portBusy)return; try { var d=await Promise.all([devices(),wanRole()]); if(!self.portBusy)self.updatePorts(d[0],d[1]); } catch(e){} },10);
        poll.add(async function() { try { self.update(await status()); } catch(e) { self.badge.textContent='Status unavailable'; } },3);
        return root;
    },
    connectionKind: function(name) {
        var info = (this.interfaceData||[]).find(function(i) { return i.interface===name; }) || {};
        if(name==='wifiwan')return 'wifi';
        if(name==='cellular')return 'cell';
        if(name==='wan' || info.device==='wan' || info.l3_device==='wan') return 'wan';
        if(/pcie|wwan|cell|modem/i.test(name) || /rmnet|wwan/i.test(info.l3_device||'') || info.proto==='qmodem') return 'cell';
        return 'other';
    },
    connectionName: function(name) { var k=this.connectionKind(name); return k==='wan'?'Ethernet WAN':k==='cell'?'Cellular':k==='wifi'?'WiFi as WAN':name||'Connection'; },
    drawOrder: function() {
        var self=this,labels=['Primary','Secondary','Tertiary'];
        this.draftOrder=[this.primary.value,this.backup.value,this.tertiary.value]; this.priorityRefs=[];
        this.orderBox.replaceChildren.apply(this.orderBox,this.draftOrder.map(function(name,index) {
            var slot=E('div',{'class':'fo-slot','data-priority-slot':String(index)}),title=self.connectionName(name);
            var card=E('div',{'class':'fo-uplink','data-interface':name,draggable:'true'});
            var grip=E('button',{type:'button','class':'fo-grip','aria-label':'Drag '+title+' to Change Priority'},['⠿']);
            var health=E('span',{'class':'fo-pill fo-uplink-status'}),detail=E('div',{'class':'fo-uplink-detail'}),active=E('div',{'class':'fo-in-use'},['Currently in use']);
            var testResult=E('div',{'class':'fo-test-result','aria-live':'polite'});
            var switchLabel=E('span'),linkSwitch=E('input',{type:'checkbox',role:'switch','class':'fo-link-switch st-switch','aria-label':'Enable '+title+' for Failover'});
            linkSwitch.checked=self.disabledLinks.indexOf(name)<0;
            linkSwitch.addEventListener('change',function(){
                self.disabledLinks=self.disabledLinks.filter(function(n){return n!==name;});
                if(!linkSwitch.checked)self.disabledLinks.push(name);
                var only={wan:self.primary.value,cell:self.backup.value,third:self.tertiary.value}[self.mode.value];
                if(only && self.disabledLinks.indexOf(only)>=0)self.mode.value='auto';
                self.refreshMode();self.updatePriorityVitals();self.markDirty();
            });
            var testButton=E('button',{type:'button','class':'fo-test-button',click:ui.createHandlerFn(self,function(){return self.runLinkTest(index);})},['Test '+labels[index]]);
            var lanAction=E('button',{type:'button','class':'fo-pill fo-uplink-status fo-lan-action',click:ui.createHandlerFn(self,function(){return self.toggleWanPort();})},['LAN Mode ↗']);
            var moves=E('div',{'class':'fo-move-actions'},[
                E('button',{type:'button',disabled:index===0,click:function(){self.moveOrder(index,index-1);}},['Move Earlier']),
                E('button',{type:'button',disabled:index===2,click:function(){self.moveOrder(index,index+1);}},['Move Later'])
            ]);
            card.append(E('div',{'class':'fo-uplink-top'},[icon(self.connectionKind(name)),grip]),E('h4',{},[title]),E('label',{'class':'fo-link-enable'},[switchLabel,linkSwitch]),E('div',{'class':'fo-link-state'},[health,lanAction,active]),detail,testButton,testResult);
            card.append(E('div',{'class':'fo-settings-slot'},self.connectionKind(name)==='wifi'?[E('a',{'class':'fo-wifi-settings',href:L.url('admin','network','wifiwan')},['WiFi as WAN Settings ↗'])]:[]));
            card.append(moves);
            slot.append(E('div',{'class':'fo-role'},[E('span',{'class':'fo-role-number'},[String(index+1)]),E('span',{},[labels[index]+' · WAN'+(index+1)])]),card);
            self.priorityRefs.push({name:name,card:card,health:health,lanAction:lanAction,detail:detail,active:active,slot:slot,testButton:testButton,testResult:testResult,index:index,linkSwitch:linkSwitch,switchLabel:switchLabel});
            self.bindDrag(card,grip,index);
            slot.addEventListener('dragover',function(e){if(self.nativeDragFrom==null)return;e.preventDefault();e.dataTransfer.dropEffect='move';self.showDrop(index);});
            slot.addEventListener('drop',function(e){if(self.nativeDragFrom==null)return;e.preventDefault();var from=self.nativeDragFrom;self.clearDrag();self.moveOrder(from,index);});
            return slot;
        }));
        this.refreshMode();this.updatePriorityVitals();
    },
    moveOrder: function(from,to) {
        if(from===to || from<0 || to<0 || from>2 || to>2)return;
        var order=[this.primary.value,this.backup.value,this.tertiary.value];
        var weights=this.weights.map(function(w){return w.value;});
        weights.splice(to,0,weights.splice(from,1)[0]);
        this.weights.forEach(function(w,i){w.value=weights[i];});
        order.splice(to,0,order.splice(from,1)[0]);
        [this.primary,this.backup,this.tertiary].forEach(function(input,i){input.value=order[i];});
        this.drawOrder();this.markDirty();
        this.orderNote.textContent=this.connectionName(order[0])+' is Primary. Save changes to apply this order.';
    },
    swapOrder: function(){this.moveOrder(0,1);},
    showDrop: function(index) { (this.priorityRefs||[]).forEach(function(r,i) { r.slot.classList.toggle('is-drop',i===index); }); },
    clearDrag: function() {
        this.nativeDragFrom=null;
        (this.priorityRefs||[]).forEach(function(r) { r.slot.classList.remove('is-drop'); r.card.classList.remove('is-lifted','is-native-drag'); r.card.style.transform=''; });
    },
    bindDrag: function(card,grip,index) {
        var self=this, drag=null;
        card.addEventListener('dragstart',function(e) {
            if(e.target.closest('button,input,label,a')) { e.preventDefault(); return; }
            self.nativeDragFrom=index; e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain',String(index)); card.classList.add('is-native-drag');
        });
        card.addEventListener('dragend',function() { self.clearDrag(); });
        grip.addEventListener('pointerdown',function(e) {
            if(e.button!==0 || self.saving)return;
            e.preventDefault(); e.stopPropagation();
            drag={id:e.pointerId,x:e.clientX,y:e.clientY,target:index,moved:false};
            grip.setPointerCapture(e.pointerId);
        });
        grip.addEventListener('pointermove',function(e) {
            if(!drag || e.pointerId!==drag.id)return;
            var dx=e.clientX-drag.x,dy=e.clientY-drag.y;
            if(!drag.moved && Math.hypot(dx,dy)<8)return;
            drag.moved=true; e.preventDefault(); card.classList.add('is-lifted');
            card.style.transform='translate('+dx+'px,'+dy+'px) scale(1.025)';
            var rect=self.orderBox.getBoundingClientRect();
            drag.target=-1;
            (self.priorityRefs||[]).forEach(function(r,i){var box=r.slot.getBoundingClientRect();if(e.clientX>=box.left && e.clientX<=box.right && e.clientY>=box.top-20 && e.clientY<=box.bottom+20)drag.target=i;});
            self.showDrop(drag.target);
        },{passive:false});
        function finish(e,cancel) {
            if(!drag || e.pointerId!==drag.id)return;
            var target=drag.target,apply=!cancel && drag.moved && target>=0 && target!==index;
            e.preventDefault(); e.stopPropagation();
            if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);
            drag=null; self.clearDrag(); if(apply)self.moveOrder(index,target);
        }
        grip.addEventListener('pointerup',function(e) { finish(e,false); });
        grip.addEventListener('pointercancel',function(e) { finish(e,true); });
        grip.addEventListener('lostpointercapture',function() { if(drag) { drag=null; self.clearDrag(); } });
    },
    markDirty: function() { this.dirty=true; this.message.className='fo-result'; this.message.textContent='Unsaved Changes'; },
    refreshMode: function() {
        if(!this.modeButtons)return;
        var self=this;
        var only={wan:this.primary.value,cell:this.backup.value,third:this.tertiary.value}[this.mode.value];
        if(only && this.disabledLinks.indexOf(only)>=0)this.mode.value='auto';
        ['auto','balance','wan','cell','third'].forEach(function(m,i) { self.modeButtons[i].setAttribute('aria-pressed',String(self.mode.value===m)); });
        [this.primary.value,this.backup.value,this.tertiary.value].forEach(function(name,i){self.modeButtons[i+2].disabled=self.disabledLinks.indexOf(name)>=0;self.weights[i].disabled=self.disabledLinks.indexOf(name)>=0;});
        this.enableNote.textContent=this.enable.checked?'Use the order and mode below.':'Off · your existing routing stays unchanged.';
        this.weightBox.style.display=this.mode.value==='balance'?'':'none';
        var total=this.weights.reduce(function(sum,input){return sum+(input.disabled?0:Number(input.value)||0);},0);
        this.weightShares.forEach(function(node,i){node.textContent=this.weights[i].disabled?'Disabled · excluded':total>0?'All healthy: '+Math.round(100*Number(this.weights[i].value)/total)+'% of new connections':'';},this);
        this.modeNote.textContent=this.mode.value==='balance'?'Balance new connections across all enabled, healthy WANs using your weights.':this.mode.value==='auto'?'Use enabled links in Primary, Secondary, then Tertiary order. Return to the highest healthy, enabled priority.':'Use only the selected priority, with no automatic switching.';
        this.orderNote.textContent='Default: Cellular WAN1 → Ethernet WAN2 → WiFi as WAN3. Saved custom orders are retained.';

    },
    saveSettings: async function() {
        if(this.saving)return;
        this.saving=true; this.saveButton.disabled=true; this.message.textContent='Saving…'; this.message.className='fo-result';
        try {
            var r=await save(this.enable.checked?'1':'0',this.mode.value,this.primary.value,this.backup.value,this.targets.value,this.interval.value,this.fail.value,this.recover.value,this.probeTimeout.value,this.tertiary.value,this.weights[0].value,this.weights[1].value,this.weights[2].value,this.disabledLinks.filter(function(n){return [this.primary.value,this.backup.value,this.tertiary.value].indexOf(n)>=0;},this).join(','));
            if(!r.success)throw new Error(r.error||'Could not save settings.');
            this.dirty=false; this.message.textContent='Saved'; this.refreshMode(); this.update(await status());
        } catch(e) { this.message.className='fo-result error'; this.message.textContent=e.message; }
        finally { this.saving=false; this.saveButton.disabled=false; }
    },
    runLinkTest: async function(index) {
        if(this.testRequest)return;
        var tests=(this.lastStatus||{}).link_tests||{},c=(this.lastStatus||{}).config||{};
        this.testRequest=true;this.updatePriorityVitals();
        try {
            var r;
            if(tests.running)r=await cancelLinkTest();
            else {
                if(this.primary.value!==c.primary || this.backup.value!==c.backup || this.tertiary.value!==c.tertiary)throw new Error('Save your connection order before testing.');
                r=await startLinkTest(['primary','secondary','tertiary'][index],'1');
            }
            if(!r.success)throw new Error(r.error||'Could not start the link test.');
            this.update(await status());
        } catch(e) {ui.addNotification(null,E('p',{},[e.message]));}
        finally {this.testRequest=false;this.updatePriorityVitals();}
    },
    updatePriorityVitals: function() {
        var s=this.lastStatus||{}, c=s.config||{}, self=this;
        var inUse=s.active==='cell'?c.backup:s.active==='third'?c.tertiary:s.active==='none'?null:c.primary;
        (this.priorityRefs||[]).forEach(function(r) {
            var excluded=self.disabledLinks.indexOf(r.name)>=0;
            r.linkSwitch.checked=!excluded;r.switchLabel.textContent=excluded?'Disabled':'Enabled';r.card.classList.toggle('is-excluded',excluded);
            var v=[s.wan,s.cell,s.third].find(function(v) { return v && v.iface===r.name; }) || {};
            var known=!!s.running && typeof v.up==='boolean',healthy=known && v.up && v.health==='up';
            var lanMode=self.connectionKind(r.name)==='wan' && self.wanIsLan;
            var tests=s.link_tests||{},result=(tests.results||[]).filter(function(t){return t.iface===r.name;}).sort(function(a,b){return b.timestamp-a.timestamp;})[0];
            var activeTest=!!tests.running && ((result && result.role===tests.role) || tests.role===(['primary','secondary','tertiary'][r.index]));
            var readiness=s.link_connections?.[r.name],ready=readiness?readiness.ready===true:v.up===true;
            r.testButton.disabled=!!self.testRequest || !!self.portBusy || lanMode || (!!tests.running && !activeTest) || (!activeTest && (excluded || (c.disabled_links||[]).indexOf(r.name)>=0 || self.primary.value!==c.primary || self.backup.value!==c.backup || self.tertiary.value!==c.tertiary || !ready));
            r.testButton.textContent=activeTest?'Cancel Test':'Test '+['Primary','Secondary','Tertiary'][r.index];
            linkResult.render(r.testResult,result?.phase==='completed'?{timestamp:result.timestamp,download:result.download_mbps,upload:result.upload_mbps,latency:result.latency_ms,server:result.server}:null,
                result&&result.phase!=='completed'?{message:result.phase==='failed'?result.error:result.phase==='cancelled'?'Test cancelled':result.phase==='download'?'Testing download…':result.phase==='upload'?'Testing upload…':'Finding an M-Lab server…',error:result.phase==='failed'}:null);
            r.health.style.display=lanMode && !excluded?'none':'';
            r.lanAction.style.display=lanMode && !excluded?'inline-flex':'none';
            r.lanAction.disabled=self.portBusy;
            var recovering=known && v.up && v.health==='down' && v.rtt!=='' && v.rtt!=null;
            r.health.className='fo-pill fo-uplink-status'+(excluded || lanMode?'':healthy?' online':known && (!v.up || v.health==='down') && !recovering?' offline':'');
            r.health.textContent=excluded?'Disabled':lanMode?'LAN mode':!known?'Not checked':!v.up?'Not connected':healthy?'Online':recovering?'Recovering':v.health==='down'?'No internet':'Checking…';
            r.active.classList.toggle('visible',!excluded && !!c.enabled && !s.error && ((c.mode==='balance' && (s.participating||[]).indexOf(r.name)>=0) || (c.mode!=='balance' && inUse===r.name)));
            r.detail.textContent=lanMode?'Tap LAN mode to use this socket for internet.':v.ip && v.ip!=='-' ? v.ip+(v.rtt?' · '+v.rtt+' ms':'') : self.connectionKind(r.name)==='wan'?'Connect your internet cable to WAN.':self.connectionKind(r.name)==='cell'?'Your mobile data connection.':self.connectionKind(r.name)==='wifi'?'Configure an upstream WiFi network on the WiFi as WAN page.':r.name;
        });
    },
    updatePorts: function(map,role) {
        this.wanIsLan=!!role.enabled;
        this.portEntries.forEach(function(p) {
            var info=map[p.device]||{},on=info.carrier===true,rate=parseFloat((String(info.speed||'').match(/[0-9.]+/)||['0'])[0]),tier=!on?'offline':rate>=1000?'gigabit':rate>=100?'fast':'slow';
            p.node.className='misectel-dashboard-port-panel__port is-'+tier+' is-'+(on?'online':info.carrier===false?'offline':'warn')+(p.isWan?' is-switchable':'');
            p.label.textContent=p.isWan?(role.enabled?'LAN':'WAN'):p.name;
            p.speed.textContent=on?(rate>=1000?((rate/1000)%1?(rate/1000).toFixed(1):rate/1000)+'Gbps':rate?rate+'Mbps':'Connected'):'';
            p.node.title=p.isWan?(role.enabled?'This socket is LAN. Tap to make it WAN.':'This socket is WAN. Tap to make it LAN.'):(on?'Connected':'Not connected');
            if(p.isWan) { p.node.disabled=this.portBusy; p.node.setAttribute('aria-label',role.enabled?'Switch LAN Socket to WAN':'Switch WAN Socket to LAN'); }
        },this);
        this.wanNotice.style.display=role.enabled?'':'none';
        this.updatePriorityVitals();
    },
    toggleWanPort: async function() {
        if(this.portBusy)return;
        var c=(this.lastStatus||{}).config||{};
        var selected=c.mode==='wan'?[c.primary]:c.mode==='cell'?[c.backup]:c.mode==='third'?[c.tertiary]:[c.primary,c.backup,c.tertiary];
        var usesWan=selected.some(function(name){return (c.disabled_links||[]).indexOf(name)<0 && this.connectionKind(name)==='wan';},this);
        if(!this.wanIsLan && c.enabled && usesWan) {
            this.message.className='fo-result error'; this.message.textContent='Turn Failover off, or select a mode that does not use Ethernet WAN and save, before making this socket LAN.';
            ui.addNotification(null,E('p',{},[this.message.textContent])); return;
        }
        this.portBusy=true; this.portEntries.forEach(function(p) { if(p.isWan)p.node.disabled=true; }); this.updatePriorityVitals();
        try {
            var r=await setWanRole(this.wanIsLan?'0':'1');
            if(!r.success)throw new Error(r.message||'Could not change the socket role.');
            this.wanIsLan=!!r.enabled;
            if(this.lastStatus)this.lastStatus.wan_is_lan=!!r.enabled;
            this.portEntries.forEach(function(p) { if(p.isWan) { p.label.textContent=r.enabled?'LAN':'WAN'; p.node.setAttribute('aria-label',r.enabled?'Switch LAN Socket to WAN':'Switch WAN Socket to LAN'); } });
            this.wanNotice.style.display=r.enabled?'':'none';
        } catch(e) { ui.addNotification(null,E('p',{},[e.message])); }
        finally { this.portBusy=false; this.portEntries.forEach(function(p) { if(p.isWan)p.node.disabled=false; }); this.updatePriorityVitals(); }
    },
    update: function(s) {
        this.lastStatus=s;
        var c=s.config||{},enabled=!!c.enabled;
        var firstEnabled=[c.primary,c.backup,c.tertiary].find(function(name){return (c.disabled_links||[]).indexOf(name)<0;}) || c.primary;
        this.wanNotice.style.display=s.wan_is_lan?'':'none';
        this.badge.className='fo-pill'+(enabled?' online':''); this.badge.textContent=enabled?'On':'Off';
        var active=s.active==='cell'?c.backup:s.active==='third'?c.tertiary:c.primary;
        this.headline.textContent=!enabled?'Failover is off':!s.running?'Starting connection checks':s.error?'Connection setup needs attention':s.active==='balanced'?'Sharing across '+(s.participating||[]).length+' connections':s.active==='none'?'No internet connection':'Using '+this.connectionName(active);
        this.description.textContent=s.error||(!s.running?'Connection monitoring is stopped.':!enabled?'Arrange your connections below, then turn Failover on and save.':c.mode==='balance'?'Load Balance shares new IPv4 connections across all enabled, healthy uplinks using your weights. Failed links leave the pool and recovered links rejoin automatically.':c.mode==='auto'?'Returns to '+this.connectionName(firstEnabled)+' after '+c.recover_count+' healthy checks.':c.mode==='wan'?'Primary only is selected.':c.mode==='cell'?'Secondary only is selected.':'Tertiary only is selected.');
        function details(card,title,v) {
            v=v||{}; card.replaceChildren(E('h4',{},[title]),E('div',{'class':'fo-kv'},[
                E('span',{},['Interface']),E('span',{},[v.iface||'—']),E('span',{},['Device']),E('span',{},[v.dev==='-'?'—':v.dev||'—']),
                E('span',{},['IPv4']),E('span',{},[v.ip==='-'?'—':v.ip||'—']),E('span',{},['Gateway']),E('span',{},[v.gateway==='-'?'—':v.gateway||'—'])
            ]));
        }
        details(this.wanCard,'Primary · '+this.connectionName(c.primary),s.wan); details(this.cellCard,'Secondary · '+this.connectionName(c.backup),s.cell); details(this.thirdCard,'Tertiary · '+this.connectionName(c.tertiary),s.third);
        this.events.textContent=(s.log||[]).slice().reverse().join('\n').replace(/switch: wan -> cell/g,'switch: Primary → Secondary').replace(/switch: cell -> wan/g,'switch: Secondary → Primary')||'No events yet.';
        this.updatePriorityVitals();
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
