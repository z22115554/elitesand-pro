const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const s = readFileSync(join(__dirname, '../public/js/media-library.js'), 'utf8');
const a = s.indexOf('  async function startSeparation(');
const b = s.indexOf('  async function cancelSeparation(', a);
const start = s.indexOf('  const pendingSeparationStarts = ');
assert.ok(a >= 0 && b > a);

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture() {
  const ready = deferred(), request = deferred(), paths = [], messages = [];
  const row = () => {
    const btn = { disabled: false, textContent: 'start' };
    return { btn, querySelector: () => btn };
  };
  const ctx = createContext({
    window: { AiSeparation: { ensureReady: () => ready.promise } },
    PinAuth: { fetchWithPin(url) { paths.push(url); return request.promise; } },
    cache: [], viewMode: 'list',
    toast: (...args) => messages.push(args), tr: x => x, tx: x => x,
  });
  runInContext(s.slice(start >= 0 ? start : a, b), ctx);
  return { ready, request, paths, row, messages, click: (id, target) => ctx.startSeparation({ id }, target) };
}
const accepted = { ok: true, json: async () => ({ ok: true }) };

test('one song is submitted only once across rapid clicks and replacement rows', async () => {
  const f = fixture(), original = f.row();
  const a = f.click(1, original), b = f.click('1', f.row());
  const busy = original.btn.disabled;
  f.ready.resolve(true);
  await new Promise(setImmediate);
  const c = f.click('1', f.row());
  f.request.resolve(accepted);
  await Promise.all([a,b,c]);
  assert.deepEqual(f.paths, ['/api/library/1/separate']);
  assert.equal(busy,true);
});

test('declined or rejected readiness releases the button and never submits', async () => {
  for (const reject of [false,true]) {
    const f = fixture(), row = f.row(), run = f.click(1,row);
    const busy = row.btn.disabled;
    if (reject) f.ready.reject(new Error('unavailable')); else f.ready.resolve(false);
    await run;
    assert.equal(busy,true);
    assert.equal(row.btn.disabled,false);
    assert.deepEqual(f.paths,[]);
  }
});

test('different songs still submit independently, and manual retry after a failed start remains available', async () => {
  const f = fixture(), a = f.row(), b = f.row();
  const first = f.click(1,a), second = f.click(2,b);
  f.ready.resolve(true);
  f.request.resolve({ ok:false, json:async () => ({ ok:false, error:'WEBGPU_ENGINE_BUSY' }) });
  await Promise.all([first,second]);
  assert.deepEqual(f.paths, ['/api/library/1/separate','/api/library/2/separate']);
  assert.equal(a.btn.disabled,false);
  assert.equal(b.btn.disabled,false);
  await f.click(1,a);
  assert.equal(f.paths.length,3);
});
