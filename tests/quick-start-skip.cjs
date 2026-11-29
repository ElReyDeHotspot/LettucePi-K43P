const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../payload/www/luci-static/resources/view/misectel-dashboard/setup-wizard.js'), 'utf8');
const overview = '/admin/dashboard/overview';
function fixture(skipReply, status = {result: true}) {
  const calls = [], redirects = [];
  const api = new Function('view', 'rpc', 'window', 'L', 'E', 'dom', source)(
    {extend: x => x}, {declare: declaration => async (...args) => {
      calls.push([declaration.method, args]);
      const reply = declaration.method === 'skip_setup_wizard' ? await skipReply : status;
      if (reply instanceof Error) throw reply;
      return reply;
    }}, {location: {replace: url => redirects.push(url)}},
    {url: (...parts) => '/' + parts.join('/')},
    (tag, attrs, children) => ({tag, attrs, children}), {content: (node, children) => {node.children = children;}}
  );
  const controls = [{disabled: false}, {disabled: false}];
  const ctx = {state: {password: 'unsaved', confirm: 'unsaved'}, panel: {querySelectorAll: () => controls}, error: {textContent: ''}};
  return {api, ctx, calls, redirects, controls};
}
async function run() {
  // Skip is present on all steps and bypasses draft validation/apply entirely.
  const f = fixture({result: true});
  for (let step = 0; step < 8; step++) {
    let clicked = 0;
    const ctx = {state: {step}, progress: {}, panel: {}, error: {}, body: () => [], skip: () => clicked++};
    f.api.show.call(ctx);
    const buttons = [];
    function visit(node) {if (!node || typeof node !== 'object') return; if (node.tag === 'button') buttons.push(node); for (const child of node.children || []) visit(child);}
    visit(ctx.panel);
    const skip = buttons.find(button => button.children?.[0] === 'Skip Setup');
    assert(skip, 'missing skip on step ' + step); assert.equal(skip.attrs.type, 'button');
    skip.attrs.click(); assert.equal(clicked, 1);
  }
  await f.api.skip.call(f.ctx);
  assert.deepEqual(f.calls, [['skip_setup_wizard', []]]);
  assert.deepEqual(f.redirects, [overview]); assert.equal(f.ctx.state.password, '');
  for (const reply of [{result: false, message: 'write failed'}, new Error('offline')]) {
    const r = fixture(reply); await r.api.skip.call(r.ctx);
    assert.equal(r.redirects.length, 0); assert(r.controls.every(control => !control.disabled)); assert.equal(r.ctx.skipping, false); assert(r.ctx.error.textContent);
  }
  for (const status of [{code: 403}, {completed: true}]) {
    const r = fixture(new Error('reply interrupted'), status); await r.api.skip.call(r.ctx);
    assert.deepEqual(r.redirects, [overview]);
  }
  const r = fixture(new Error('offline'), new Error('offline')); await r.api.skip.call(r.ctx);
  assert.equal(r.redirects.length, 0); assert(r.controls.every(control => !control.disabled));
  let resolve;
  const pending = fixture(new Promise(done => {resolve = done;}));
  const first = pending.api.skip.call(pending.ctx);
  assert(pending.controls.every(control => control.disabled));
  await pending.api.skip.call(pending.ctx); resolve({result: true}); await first;
  assert.equal(pending.calls.length, 1);
  console.log('PASS Skip Setup: all eight steps, no draft/apply, success, errors, interrupted replies, and duplicate-click protection. RPC mocked.');
}
run().catch(error => {console.error(error); process.exitCode = 1;});
