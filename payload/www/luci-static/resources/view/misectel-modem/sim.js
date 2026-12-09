'use strict';
'require view';
'require rpc';
'require dom';
'require ui';

var readStatus = rpc.declare({
	object: 'chester.sim',
	method: 'status',
	params: ['config_section'],
	expect: {}
});

var switchSlot = rpc.declare({
	object: 'chester.sim',
	method: 'switch',
	params: ['config_section', 'slot'],
	expect: {}
});

var setFailover = rpc.declare({
	object: 'chester.sim',
	method: 'set_failover',
	params: ['config_section', 'enabled'],
	expect: {}
});

var linkStatus = rpc.declare({ object: 'failover', method: 'status', expect: {} });
var startLinkTest = rpc.declare({ object: 'failover', method: 'test_start', params: ['role', 'notice'], expect: {} });

var css = `
.cs-page *{box-sizing:border-box}
.cs-head{display:flex;justify-content:space-between;gap:14px}
.cs-head h2{margin:0 0 5px;padding:0;border:0}
.cs-refresh{border:0;background:transparent;cursor:pointer;flex:none}
.cs-status{margin:0 0 18px}
.cs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.cs-card{display:flex;flex-direction:column;min-width:0}
.cs-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.cs-card-top .cs-pill{white-space:nowrap}
.cs-modem{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.cs-modem[hidden],.cs-card[hidden],.cs-status[hidden],.cs-native-failover[hidden],.cs-test-fallback[hidden]{display:none!important}
.cs-modem select{min-width:0;max-width:100%;padding:8px 12px}
.cs-test-fallback{font-size:13px}
.cs-native-failover{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:17px 20px}
.cs-native-failover h3{margin:0 0 4px}
.cs-native-failover p{margin:0}
.cs-sim-toggle{display:inline-flex;position:relative;flex:none;cursor:pointer}
.cs-sim-toggle input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
.cs-sim-toggle span{display:block;width:44px;height:25px;border:1px solid var(--ct-border,var(--ios-line));border-radius:20px;background:var(--ct-inset,#e5e5ea);pointer-events:none}
.cs-sim-toggle span:after{content:'';display:block;width:19px;height:19px;margin:2px;border-radius:50%;background:#fff;box-shadow:0 1px 4px #0004}
.cs-sim-toggle input:checked+span{background:var(--ct-primary,var(--ios-blue));border-color:var(--ct-primary,var(--ios-blue))}
.cs-sim-toggle input:checked+span:after{transform:translateX(19px)}
.cs-sim-toggle input:focus-visible+span{outline:3px solid var(--ct-focus,#78baff);outline-offset:3px}
.cs-sim-toggle input:disabled+span{opacity:.55}
html[data-chester-appearance=night] #maincontent .chester-ios.cs-page .cs-use{background:var(--ct-inset,#263747)!important;border-color:var(--ct-border,#344657)!important;color:var(--ct-text,#f3f6fc)!important}
html[data-chester-appearance=night] #maincontent .chester-ios.cs-page .cs-use:not(:disabled):hover{background:#33495c!important}
html[data-chester-appearance=night] #maincontent .chester-ios.cs-page .fo-test-button{background:var(--ct-primary,#007aff)!important;border-color:var(--ct-primary,#007aff)!important;color:var(--ct-on-primary,#fff)!important}
html[data-chester-appearance=night] #maincontent .chester-ios.cs-page .cs-pill.active{background:var(--ct-soft,#173b60)!important;color:var(--ct-accent,#409cff)!important}
@media(max-width:600px){
 .chester-ios .cs-grid{gap:10px}
 .chester-ios .cs-card{padding:14px}
 .chester-ios .cs-card-top{flex-wrap:wrap;align-items:baseline}
 .chester-ios .cs-card h3{font-size:20px;margin-bottom:8px}
 .chester-ios .cs-card-actions button{padding:8px}
 .cs-modem{align-items:flex-start;flex-direction:column;gap:6px}
}
`;

return view.extend({
	load: async function() {
		try {
			return await readStatus('');
		} catch (error) {
			return { error: _('SIM status is temporarily unavailable.') };
		}
	},

	render: function(initial) {
		var state = {}, pending = false;
		var notice = E('p', { 'class': 'cs-status', 'role': 'status', 'aria-live': 'polite', 'hidden': '' });
		var refresh = E('button', { 'type': 'button', 'class': 'cs-refresh' }, [_('Refresh')]);
		var modem = E('select', { 'id': 'chester-sim-modem' });
		var chooser = E('div', { 'class': 'cs-modem cs-field' }, [
			E('label', { 'for': 'chester-sim-modem' }, [_('Modem')]), modem
		]);
		var failoverToggle = E('input', { 'type': 'checkbox', 'aria-label': _('Automatic SIM Failover') });
		var failoverPanel = E('section', { 'class': 'cs-panel cs-native-failover' }, [
			E('div', {}, [
				E('h3', {}, [_('Automatic SIM Failover')]),
				E('p', { 'class': 'cs-muted' }, [_('Switches SIMs after consecutive connectivity failures.'), ' ',
					E('a', { 'href': L.url('admin/developer/qmodem/monitor') }, [_('QModem Monitor')])])
			]),
			E('label', { 'class': 'cs-sim-toggle' }, [failoverToggle, E('span', { 'aria-hidden': 'true' })])
		]);
		var testFallback = E('p', { 'class': 'cs-muted cs-test-fallback' }, [
			E('a', { 'href': L.url('admin/chester/speeds') }, [_('Open M-Lab in Speeds')])
		]);
		var cards = ['1', '2'].map(function(slot) {
			var badge = E('span', { 'class': 'cs-pill' });
			var button = E('button', { 'type': 'button', 'class': 'cs-use' });
			var card = E('section', { 'class': 'cs-card' }, [
				E('div', { 'class': 'cs-card-top' }, [E('h3', {}, [_('SIM %s').format(slot)]), badge]),
				E('div', { 'class': 'cs-card-actions' }, [button])
			]);
			button.addEventListener('click', function() {
				if (state.active === slot)
					confirmTest(slot);
				else
					select(slot);
			});
			return { slot: slot, card: card, badge: badge, button: button };
		});

		function show(message, error) {
			notice.hidden = !message;
			notice.className = 'cs-status' + (error ? ' error' : '');
			notice.textContent = message || '';
		}

		function repaint() {
			var allowed = state.supported ? state.slots : [];
			refresh.disabled = pending;
			modem.disabled = pending || !!state.busy;
			failoverPanel.hidden = !state.modem || !state.supported;
			failoverToggle.checked = state.failover_enabled === true;
			failoverToggle.disabled = pending || !!state.busy || !!state.error || typeof state.failover_enabled !== 'boolean';
			testFallback.hidden = !state.active || !!state.test_link;
			cards.forEach(function(item) {
				var available = allowed.indexOf(item.slot) >= 0;
				var active = available && state.active === item.slot;
				item.card.hidden = !available;
				item.card.className = 'cs-card' + (active ? ' current' : '');
				item.badge.className = 'cs-pill' + (active ? ' active' : '');
				item.badge.textContent = active ? _('Active') : state.active ? _('Standby') : _('Unknown');
				item.button.className = active ? 'fo-test-button' : 'cs-use';
				item.button.disabled = pending || !!state.busy || !!state.error || !state.modem || !available || (active && !state.test_link);
				item.button.textContent = active ? _('Test SIM %s').format(item.slot) : _('Use SIM %s').format(item.slot);
			});
		}

		function applyStatus(result, requested) {
			state = Object.assign({ supported: false, active: '', slots: [], modem: requested || '', modems: state.modems || [] }, result);
			state.slots = Array.isArray(state.slots) ? state.slots.map(String) : [];
			state.modems = Array.isArray(state.modems) ? state.modems : [];
			dom.content(modem, state.modems.map(function(item) {
				return E('option', { 'value': item.id }, [item.label || item.id]);
			}));
			chooser.hidden = state.modems.length < 2;
			modem.value = state.modem;
			repaint();
		}

		function showStatus() {
			if (state.error)
				show(state.error, true);
			else if (state.busy)
				show(_('Another SIM operation is in progress. Refresh when it finishes.'));
			else if (!state.modem)
				show(_('No cellular modem is available.'));
			else if (!state.supported || !state.slots.length)
				show(_('This modem does not report switchable SIM slots.'));
			else
				show('');
		}

		async function refreshStatus(requested) {
			if (pending)
				return;
			pending = true;
			repaint();
			show(_('Checking SIM status…'));
			try {
				applyStatus(await readStatus(requested), requested);
			} catch (error) {
				applyStatus({ error: _('SIM status is temporarily unavailable.') }, requested);
			} finally {
				pending = false;
				repaint();
				showStatus();
			}
		}

		async function select(slot) {
			if (pending || state.busy || state.error || !state.supported || !state.modem || state.active === slot || state.slots.indexOf(slot) === -1)
				return;
			var selectedModem = state.modem;
			var outcome;
			pending = true;
			repaint();
			show(_('Switching to SIM %s…').format(slot));
			try {
				outcome = await switchSlot(selectedModem, slot);
			} catch (error) {
				outcome = { success: false, error: _('Could not switch SIM slots.') };
			}

			try {
				var status = await readStatus(selectedModem);
				if (status.error && outcome.active && !status.active)
					status.active = outcome.active;
				applyStatus(status, selectedModem);
			} catch (error) {
				applyStatus(Object.assign({}, state, { active: outcome.active || '', supported: false,
					error: _('SIM status is temporarily unavailable.') }), selectedModem);
			} finally {
				pending = false;
				repaint();
			}

			if (!outcome.success)
				show(outcome.error || _('Could not switch SIM slots.'), true);
			else if (!state.error && state.active === slot)
				show(_('SIM %s is active.').format(slot));
			else
				show(_('The switch completed, but SIM status could not be confirmed. Refresh to check.'), true);
		}

		async function changeFailover(enabled) {
			if (pending || state.busy || state.error || !state.modem || typeof state.failover_enabled !== 'boolean')
				return;
			var selectedModem = state.modem;
			var error;
			pending = true;
			repaint();
			show(_('Saving Automatic SIM Failover…'));
			try {
				var outcome = await setFailover(selectedModem, enabled ? '1' : '0');
				if (!outcome.success)
					error = outcome.error || _('Could not save Automatic SIM Failover.');
			} catch (failure) {
				error = _('Could not save Automatic SIM Failover.');
			}
			try {
				applyStatus(await readStatus(selectedModem), selectedModem);
			} catch (failure) {
				error = error || _('The setting could not be confirmed. Refresh to check.');
			} finally {
				pending = false;
				repaint();
			}
			if (error || state.error)
				show(error || state.error, true);
			else if (state.failover_enabled !== enabled)
				show(_('The setting could not be confirmed. Refresh to check.'), true);
			else
				show(state.failover_enabled ? _('Automatic SIM Failover is on.') : _('Automatic SIM Failover is off.'));
		}

		function resultFor(results, role) {
			return (results || []).filter(function(result) { return result.role === role; })
				.sort(function(a, b) { return b.timestamp - a.timestamp; })[0];
		}

		function speed(value) {
			return Number.isFinite(value) ? _('%s Mbps').format(value.toFixed(1)) : '—';
		}

		async function test(slot) {
			if (pending || state.busy || state.error || state.active !== slot || !state.test_link)
				return;
			var selectedModem = state.modem;
			var role = state.test_link;
			pending = true;
			repaint();
			show(_('Starting M-Lab test for SIM %s…').format(slot));
			try {
				var current = await readStatus(selectedModem);
				applyStatus(current, selectedModem);
				if (current.error || current.busy || current.active !== slot || current.test_link !== role)
					throw new Error(_('The active cellular connection changed. Check SIM status and try again.'));
				var before = (await linkStatus()).link_tests || {};
				if (before.running)
					throw new Error(_('A speed test is already running.'));
				var previous = resultFor(before.results, role);
				var outcome = await startLinkTest(role, '1');
				if (!outcome.success)
					throw new Error(outcome.error || _('Could not start the M-Lab test.'));

				var observed = false;
				for (var attempt = 0; attempt < 55; attempt++) {
					await new Promise(function(resolve) { setTimeout(resolve, 2000); });
					if (!root.isConnected)
						return;
					var report = (await linkStatus()).link_tests || {};
					var progress = resultFor(report.results, role);
					var running = report.running && report.role === role;
					if (running)
						observed = true;
					if (!progress || (!observed && previous && progress.timestamp === previous.timestamp))
						continue;
					if (!running && progress.phase === 'completed') {
						var after = await readStatus(selectedModem);
						applyStatus(after, selectedModem);
						if (after.error || after.active !== slot || after.test_link !== role)
							throw new Error(_('The active SIM could not be confirmed after the test. See the link result in Speeds.'));
						show(_('SIM %s measured %s down and %s up on M-Lab.').format(slot,
							speed(progress.download_mbps), speed(progress.upload_mbps)));
						return;
					}
					if (!running && progress.phase === 'failed')
						throw new Error(progress.error || _('The M-Lab test failed.'));
					if (!running && progress.phase === 'cancelled') {
						show(_('M-Lab test cancelled.'));
						return;
					}
					show(progress.phase === 'download' ? _('Measuring download…') :
						progress.phase === 'upload' ? _('Measuring upload…') : _('Finding an M-Lab server…'));
				}
				show(_('The test is taking longer than expected. Open M-Lab in Speeds to check its result.'));
			} catch (error) {
				show(error.message || _('Could not check the M-Lab test.'), true);
			} finally {
				pending = false;
				repaint();
			}
		}

		function confirmTest(slot) {
			ui.showModal(_('Run M-Lab speed test?'), [
				E('p', {}, [_('This test uses cellular data. M-Lab publishes the results and your public IP address.')]),
				E('p', {}, [E('a', { 'href': 'https://www.measurementlab.net/privacy/', 'target': '_blank',
					'rel': 'noopener noreferrer' }, [_('M-Lab privacy policy')])]),
				E('div', { 'class': 'right' }, [
					E('button', { 'type': 'button', 'class': 'btn', 'click': function() { ui.hideModal(); } }, [_('Cancel')]),
					' ',
					E('button', { 'type': 'button', 'class': 'btn cbi-button-apply', 'click': function() {
						ui.hideModal();
						test(slot);
					} }, [_('Run M-Lab Test')])
				])
			]);
		}

		refresh.addEventListener('click', function() { refreshStatus(state.modem || ''); });
		modem.addEventListener('change', function() { refreshStatus(modem.value); });
		failoverToggle.addEventListener('change', function() { changeFailover(failoverToggle.checked); });
		applyStatus(initial, '');
		showStatus();

		var root = E('div', { 'class': 'cs-page chester-ios' }, [
			E('style', {}, [css]),
			E('link', { 'rel': 'stylesheet', 'href': L.resource('chester-ui/ios.css') + '?v=20261124-3' }),
			E('div', { 'class': 'cs-head' }, [
				E('div', {}, [E('h2', { 'class': 'ios-title' }, [_('SIM Selection')]),
					E('p', { 'class': 'cs-muted' }, [_('Switching SIMs temporarily interrupts cellular service.')])]),
				refresh
			]),
			chooser, notice, E('div', { 'class': 'cs-grid' }, cards.map(function(item) { return item.card; })),
			failoverPanel, testFallback
		]);
		return root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
