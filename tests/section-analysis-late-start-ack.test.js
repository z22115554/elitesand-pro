const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'section-analysis-client.js'), 'utf8');
const start = source.indexOf('  let currentJob =');
const end = source.indexOf('  async function cancelAnalysis()', start);
assert.ok(start >= 0 && end > start);

function fixture(locale = null) {
  const calls = [], resolves = [], events = new Map();
  const track = { id: 'song-fixture', title: 'Synthetic title' };
  const dom = { progress: {}, runBtn: {}, cancelBtn: {}, stage: {}, percent: {}, result: {}, trackLabel: {} };
  const win = { VKState: { getCurrentTrack: () => track } };
  const context = {
    dom, window: win, t: (key, vars) => locale ? require('../public/js/i18n').catalogs[locale][key] : key + (vars?.count != null ? ':' + vars.count : ''),
    performance: { now: () => 32 }, setInterval: () => 1, clearInterval() {},
    SocketClient: { on(name, handler) { events.set(name, handler); } },
    PinAuth: { fetchWithPin(url, options) {
      calls.push([url, options.method]);
      return new Promise(resolve => resolves.push(resolve));
    } },
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  return {
    start: context.runAnalysis, dom, calls,
    success(id = 0, queued = false) { resolves[id]({ ok: true, json: async () => ({ ok: true, queued }) }); },
    event(stage, details = {}) { events.get('sections:progress')({ trackId: track.id, stage, ...details }); },
  };
}

test('accepted reply does not rewind a newer progress step received by socket', async () => {
  const f = fixture();
  const pending = f.start();
  f.event('inference');
  assert.equal(f.dom.stage.textContent, 'sections.stage.inference');
  f.success();
  await pending;
  assert.equal(f.dom.stage.textContent, 'sections.stage.inference');
  assert.equal(f.dom.percent.textContent, '50%');
  assert.equal(f.calls.length, 1);
});

test('a late acceptance does not reopen analysis that already completed or was cancelled', async () => {
  const f = fixture();
  const first = f.start();
  f.event('done', { sectionCount: 4 });
  f.success();
  await first;
  assert.equal(f.dom.result.textContent, 'sections.doneCount:4');
  assert.equal(f.dom.progress.hidden, true);
  const second = f.start();
  f.event('cancelled');
  f.success(1);
  await second;
  assert.equal(f.dom.progress.hidden, true);
  assert.equal(f.dom.result.textContent, 'sections.cancelled');
  assert.equal(f.calls.length, 2);
});

test('accepted reply without a progress event starts with a finite value and respects the queued flag', async () => {
  const f = fixture();
  const pending = f.start();
  f.success();
  await pending;
  assert.equal(f.dom.stage.textContent, 'sections.preparing');
  assert.equal(f.dom.percent.textContent, '2%');
  const g = fixture(), waiting = g.start();
  g.success(0, true);
  await waiting;
  assert.equal(g.dom.stage.textContent, 'aiJob.queued');
  assert.equal(g.dom.percent.textContent, '0%');
});


test('未找到可用段落時，五語面板顯示重試提示而非錯誤碼，舊受理回覆不蓋掉提示', async () => {
  const { catalogs } = require('../public/js/i18n');
  const locales = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'];
  const expected = locales.map((locale) => catalogs[locale]['sections.failedNoOutput']);
  assert.ok(expected.every((msg) => typeof msg === 'string' && msg.length > 10));
  assert.equal(new Set(expected).size, locales.length);
  for (const [i, locale] of locales.entries()) {
    const f = fixture(locale);
    const pending = f.start();
    f.event('error', { error: 'NO_OUTPUT', errorMessage: 'NO_OUTPUT: section analysis produced no usable segments' });
    f.success();
    await pending;
    assert.equal(f.dom.result.textContent, expected[i], locale);
    assert.equal(f.dom.progress.hidden, true, locale);
    assert.equal(f.dom.runBtn.disabled, false, locale);
  }
});
