'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const source = read('public/js/app-youtube-import.js');

function fixture() {
  const events = new Map();
  const frames = [];
  const requests = [];
  const document = {
    createElement() { throw new Error('Unexpected new element'); },
    getElementById(id) {
      if (!events.has(id)) {
        const classes = new Set();
        const handlers = {};
        events.set(id, {
          value: '', hidden: true, disabled: false,
          classList: { remove: key => classes.delete(key), toggle: (key, on) => on ? classes.add(key) : classes.delete(key) },
          addEventListener: (event, fn) => { handlers[event] = fn; },
          focus() { document.activeElement = this; },
          click() { handlers.click?.({ target: this }); },
        });
      }
      return events.get(id);
    },
    addEventListener() {},
    contains() { return true; },
  };
  const window = {};
  const context = {
    document, window, requestAnimationFrame: fn => frames.push(fn),
    t: key => key, tr: value => value, AbortController, setTimeout,
    PinAuth: { fetchWithPin(route, { body }) {
      const data = JSON.parse(body);
      if (route.endsWith('/cancel')) {
        requests.push({ route, data });
        return Promise.resolve({ ok: false, json: async () => ({ message: 'not found' }) });
      }
      return new Promise((resolve) => { requests.push({
        route, data, reply: (ok, body) => resolve({ ok, json: async () => body }),
      }); });
    } },
    ytImportJobs: [], ytImportQueue: [], ytImportActive: false, ytImportDoneCount: 0,
    activeRequestIds: new Set(), activeImportJob: null,
    updateJob: (job, patch) => Object.assign(job, patch),
    renderWorkCenter() {}, notifyFfmpegInvalidated() {}, riskWarningsDisabled: () => false,
    inspectWithAuthFallback: async () => ({}), confirmRiskAssessment: async () => true,
    setYtProgressQueue() {}, setYtProgressQueueResult() {}, setYtProgress() {},
    AppShared: { showToast() {} },
  };
  vm.createContext(context);
  vm.runInContext(read('public/js/danger-confirm.js'), context);
  const part = (from, to) => {
    const a = source.indexOf(from), b = source.indexOf(to, a);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  vm.runInContext([
    part('  function cancelQueuedJob(', "  workCenterList?.addEventListener('click'"),
    part('  function youtubeRequestBody(', '  async function inspectWithAuthFallback('),
    part('  function queueYouTubeImport(', '  function fetchYouTube('),
  ].join('\n'), context);
  return {
    context, requests, frames,
    node: name => document.getElementById('danger-confirm-' + name),
    queue: (options) => context.queueYouTubeImport('https://www.youtube.com/watch?v=synthetic01', {
      skipPlaylistInsert: true, silentFailure: true, ...options,
    }),
    cancel: () => context.cancelImportJob(context.activeImportJob),
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const duplicate = { code: 'DUPLICATE_SONG', existing: { id: 'other-track', title: '同一首', artist: '歌手' } };
const success = { success: true, track: { id: 'fixture', title: 'song' } };

test('late duplicate response after cancellation never opens the replacement dialog', async () => {
  const f = fixture();
  const result = f.queue().catch(e => e);
  await tick();
  const initial = f.requests[0];
  await f.cancel();
  initial.reply(false, duplicate);
  await tick();
  assert.equal(f.node('modal').hidden, true);
  assert.equal((await result).code, 'IMPORT_CANCELLED');
  assert.deepEqual(f.requests.map(r => r.route), ['/api/youtube', '/api/youtube/cancel']);
});

test('cancelling an open replacement dialog closes only that dialog and no replacement is sent', async () => {
  const f = fixture();
  const result = f.queue().catch(e => e);
  await tick();
  f.requests[0].reply(false, duplicate);
  await tick();
  assert.equal(f.node('modal').hidden, false);
  await f.cancel();
  assert.equal(f.node('modal').hidden, true);
  assert.equal((await result).code, 'IMPORT_CANCELLED');
  f.node('submit').click();
  assert.equal(f.requests.length, 1);
  assert.equal(f.context.ytImportJobs[0].status, 'cancelled');
});

test('an approval settling immediately before cancellation cannot send a replacement', async () => {
  const f = fixture();
  const result = f.queue().catch(e => e);
  await tick();
  f.requests[0].reply(false, duplicate);
  await tick();
  f.node('submit').click();
  await f.cancel();
  await tick();
  assert.equal(f.requests.length, 1);
  assert.equal((await result).code, 'IMPORT_CANCELLED');
});

test('manual replace, manual skip, and batch success retain the existing choices', async () => {
  const confirmed = fixture(), skipped = fixture(), batch = fixture();
  const a = confirmed.queue();
  const b = skipped.queue().catch(e => e);
  const c = batch.queue({ isBatch: true });
  await tick();
  confirmed.requests[0].reply(false, duplicate);
  skipped.requests[0].reply(false, duplicate);
  batch.requests[0].reply(true, success);
  await tick();
  confirmed.node('submit').click();
  skipped.node('cancel').click();
  await tick();
  assert.equal(confirmed.requests.length, 2);
  assert.equal(confirmed.requests[1].data.forceReplace, true);
  confirmed.requests[1].reply(true, success);
  assert.equal((await a).id, 'fixture');
  assert.equal((await b).code, 'IMPORT_SKIPPED');
  assert.equal((await c).id, 'fixture');
  assert.equal(batch.node('modal').hidden, true);
});

test('only the signal for the active confirmation can close it; stale frames do not steal focus', async () => {
  const f = fixture();
  const a = new AbortController();
  const b = new AbortController();
  const modal = f.node('modal');
  const first = f.context.window.PanelConfirm.request({ signal: a.signal });
  const concurrent = f.context.window.PanelConfirm.request({ signal: b.signal });
  assert.equal(await concurrent, false);
  b.abort();
  assert.equal(modal.hidden, false);
  a.abort();
  assert.equal(modal.hidden, true);
  assert.equal(await first, false);
  f.frames.shift()();
  assert.notEqual(f.context.document.activeElement, f.node('submit'));
  assert.equal(await f.context.window.PanelConfirm.request({ signal: a.signal }), false);
  assert.equal(modal.hidden, true);
  const third = f.context.window.DangerConfirm.request({ phrase: '確認' });
  assert.equal(modal.hidden, false);
  f.node('input').value = 'wrong';
  f.node('submit').click();
  assert.equal(modal.hidden, false);
  f.node('input').value = '確認';
  f.node('submit').click();
  assert.equal(await third, true);
});
