const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
function harness() {
  const job = { status: 'active', requestId: 'yt-request-1' };
  let resolve, reject;
  const response = new Promise((a, b) => { resolve = a; reject = b; });
  const context = {
    activeImportJob: job,
    PinAuth: { fetchWithPin: () => response },
    updateJob: (target, fields) => Object.assign(target, fields),
  };
  const start = source.indexOf('  async function cancelImportJob(job)');
  const end = source.indexOf('\n  workCenterList?.addEventListener', start);
  vm.runInNewContext(source.slice(start, end), context);
  return { job, context, resolve, reject, cancel: () => context.cancelImportJob(job) };
}

test('late server rejection cannot turn a completed import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  assert.equal(h.job.status, 'cancelling');
  h.job.status = 'completed';
  h.context.activeImportJob = null;
  h.resolve({ ok: false, json: async () => ({ message: 'No active request' }) });
  await cancellation;
  assert.equal(h.job.status, 'completed');
});

test('a late network error cannot turn a cancelled import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.job.status = 'cancelled';
  h.reject(new Error('offline'));
  await cancellation;
  assert.equal(h.job.status, 'cancelled');
});

test('a rejection is still shown if the same job is waiting for cancellation', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.resolve({ ok: false, json: async () => ({ message: 'Cannot stop yet' }) });
  await cancellation;
  assert.equal(h.job.status, 'active');
  assert.equal(h.job.message, 'Cannot stop yet');
});

function playlistHarness(outcomes, locale = 'en') {
  const progress = {};
  const toasts = [], queued = [];
  const i18n = require('../public/js/i18n');
  i18n.setLocale(locale, { persist: false, updateQuery: false });
  const cut = (start, end) => {
    const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  const context = {
    dom: { ytUrl: { value: 'fixture', addEventListener() {} }, ytFetchBtn: {}, ytProgress: progress },
    PinAuth: { fetchWithPin: async () => ({
      ok: true, json: async () => ({ success: true, needsConfirm: false, total: outcomes.length, entries: outcomes.map((_, i) => ({ url: 'fixture-' + i })) }),
    }) },
    document: { createElement: () => ({}) },
    window: {}, formatNumber: String, t: (...a) => i18n.t(...a), console: { warn() {} },
    AppShared: { showToast: (...args) => toasts.push(args) },
    queueYouTubeImport(url, options) {
      assert.equal(options.isBatch, true);
      const outcome = outcomes[queued.length];
      queued.push(url);
      return outcome === true ? Promise.resolve({}) : Promise.reject(Object.assign(new Error('internal fixture'), { code: outcome }));
    },
    setTimeout: () => 1, clearTimeout() {},
  };
  progress.appendChild = () => {};
  const f = vm.runInNewContext([
    'let _ytProgressClearTimer = null;',
    cut(source.includes('  let playlistScanPending =') ? '  let playlistScanPending =' : '  function postPlaylist(', '  // ═'),
    cut('  let ytProgressState', '  // 供 window.VKState'),
    '({ fetchYouTubePlaylist, renderYtProgress })',
  ].join('\n'), context);
  return { start: () => f.fetchYouTubePlaylist('fixture'), render: f.renderYtProgress, progress, toasts, queued,
    locale: value => i18n.setLocale(value, { persist: false, updateQuery: false }) };
}

test('playlist import reports imported, skipped, cancelled and failed independently', async () => {
  const h = playlistHarness([true, 'IMPORT_SKIPPED', 'IMPORT_CANCELLED', 'BROKEN', undefined]);
  await h.start();
  assert.equal(h.queued.length, 5);
  assert.equal(h.toasts.length, 1);
  const [message, tone] = h.toasts[0];
  assert.match(message, /1 tracks, 1 skipped, 1 cancelled, 2 failed/);
  assert.doesNotMatch(message, /internal fixture|BROKEN/);
  assert.equal(tone, 'warning');
  assert.match(h.progress.textContent, /1 tracks, 1 skipped, 1 cancelled, 2 failed/);
});

test('all-cancelled playlist is not a successful or failed download', async () => {
  const h = playlistHarness(['IMPORT_CANCELLED', 'IMPORT_CANCELLED']);
  await h.start();
  assert.equal(h.toasts[0][1], 'info');
  assert.match(h.progress.textContent, /0 tracks, 2 cancelled/);
  assert.doesNotMatch(h.progress.textContent, /failed|✓/);
});

test('changing language redraws the separate cancellation count without rerunning imports', async () => {
  const h = playlistHarness([true, 'IMPORT_CANCELLED']);
  await h.start();
  const messages = new Set();
  for (const [locale, suffix] of [['en', '1 cancelled'], ['zh-TW', '取消 1 首'], ['ja', '1 曲をキャンセル'], ['ko', '1곡 취소'], ['zh-CN', '取消 1 首']]) {
    h.locale(locale);
    h.render();
    messages.add(h.progress.textContent);
    assert.ok(h.progress.textContent.includes(suffix), h.progress.textContent);
    assert.doesNotMatch(h.progress.textContent, /\{\w+\}/);
  }
  assert.equal(messages.size, 5);
  assert.equal(h.queued.length, 2);
});
