'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
const listUrl = 'https://example.invalid/playlist';
const songs = length => Array.from({ length }, (_, i) => ({
  url: 'https://example.invalid/watch?v=fixture-' + i, title: 'Fixture ' + i,
}));

function fixture({ source = app, entries, busy = false, confirmed = true, scanError = false }) {
  const paints = [], seen = [], toasts = [], progress = [];
  let allocations = 0, seq = 0;
  const element = tag => ({
    tag, children: [], dataset: {}, style: { setProperty() {} }, isConnected: true,
    set textContent(value) {
      this.text = value;
      this.children.length = 0;
      if (tag === 'work-list') paints.push([ctx.ytImportJobs.length, ctx.activeImportJob?.label || null]);
      if (tag === 'progress') progress.push(value);
    },
    get textContent() { return this.text; },
    appendChild(child) { child.parent = this; this.children.push(child); },
    append(...children) { children.forEach(child => this.appendChild(child)); },
    addEventListener(event, callback) { this[event] = callback; },
    closest(selector) {
      if (selector === '[data-work-action]' && this.dataset.workAction) return this;
      if (selector === '[data-job-id]' && this.dataset.jobId) return this;
      return this.parent?.closest(selector);
    },
  });
  const active = busy ? { id: 'current', label: 'Current import', status: 'active', percent: 27 } : null;
  const workCenter = element('work'), workCenterList = element('work-list');
  const dom = { ytFetchBtn: {}, ytUrl: { value: listUrl }, ytProgress: element('progress') };
  const math = Object.create(Math);
  math.random = () => ++seq / 653;
  const ctx = {
    Math: math, workCenter, workCenterList, dom,
    document: { createElement(tag) { allocations++; return element(tag); } },
    window: { PanelConfirm: { request() { seen.push('confirm'); return Promise.resolve(confirmed); } } },
    AppShared: { showToast: (...args) => toasts.push(args) },
    console: { warn() {} },
    t: (key, vars = {}) => key + JSON.stringify(vars),
    formatNumber: n => n, formatImportVars: v => v, localizedStage: key => key,
    progressText: () => JSON.stringify(ctx.ytProgressState),
    setTimeout: () => 1, clearTimeout() {},
    ytUrlEditRevision: 0, playlistScanPending: false,
    ytImportQueue: [], ytImportJobs: active ? [active] : [], activeImportJob: active,
    ytImportActive: busy, ytImportDoneCount: 0, ytProgressState: {}, _ytProgressClearTimer: null,
    MAX_RETAINED_TERMINAL_IMPORT_JOBS: 120,
    async postPlaylist(url) {
      assert.equal(url, listUrl);
      seen.push('scan');
      if (scanError) throw new Error('inert scan failure');
      return { ok: true, json: async () => ({
        success: true, entries, total: entries.length, needsConfirm: entries.length > 30,
      }) };
    },
    inspectWithAuthFallback(job) {
      seen.push('inspect ' + job.label);
      return new Promise(() => {});
    },
  };
  function cut(start, stop) {
    const first = source.indexOf(start);
    const last = source.indexOf(stop, first + start.length);
    assert.ok(first >= 0 && last > first, start);
    return source.slice(first, last);
  }
  vm.runInNewContext([
    cut('  function reportPlaylistScan(', '  // ═'),
    cut('  function displayJobSource(', '  workCenterClear?.addEventListener'),
    cut('  function queueYouTubeImport(', '  async function runPlayerCacheJob('),
    cut('  function renderYtProgress(', '  // 供 window.VKState.importYouTubeUrl'),
  ].join('\n'), ctx);
  return {
    ctx, paints, seen, toasts, progress, dom, workCenterList,
    nodes: () => allocations,
    start: () => ctx.fetchYouTubePlaylist(listUrl),
    enqueueSingle: () => ctx.queueYouTubeImport('https://example.invalid/manual', { label: 'Manual' }),
    jobs: () => Array.from(ctx.ytImportQueue),
    labels: () => Array.from(ctx.ytImportQueue, job => job.label),
    visible: () => workCenterList.children.map(row => ({
      status: row.dataset.status, title: row.children[0].textContent,
      state: row.children[1].textContent,
      action: row.children[2]?.children[0]?.dataset.workAction,
    })),
    cancelVisible(title) {
      const row = workCenterList.children.find(row => row.children[0].textContent === title);
      assert.ok(row);
      const btn = row.children[2].children[0];
      assert.equal(btn.dataset.workAction, 'cancel');
      workCenterList.click({ target: btn });
    },
  };
}

function flush() {
  // The actual drain waits inside inert inspection; leave that asynchronous boundary pending.
  return new Promise(resolve => setImmediate(resolve));
}

test('a confirmed playlist paints first and final queue while starting the idle drain immediately', async () => {
  for (const count of [35, 100, 300]) {
    const f = fixture({ entries: songs(count) });
    void f.start();
    await flush();
    assert.deepEqual(f.seen, ['scan', 'confirm', 'inspect Fixture 0']);
    assert.deepEqual(f.paints, [[1, null], [1, 'Fixture 0'], [count, 'Fixture 0']]);
    assert.equal(f.progress.length, 4);
    assert.equal(f.visible().length, 20);
    assert.deepEqual(f.visible()[0], {
      status: 'active', title: 'Fixture 0', state: 'import.stage.preparing{}', action: 'cancel',
    });
    assert.deepEqual(f.labels(), songs(count).slice(1).map(song => song.title));
    assert.deepEqual(Array.from(f.ctx.ytImportJobs, job => job.status).slice(-2), ['queued', 'active']);
    assert.equal(f.ctx.ytProgressState.key, 'import.playlist.queued');
    assert.equal(f.ctx.ytProgressState.vars.count, count);
    assert.equal(f.dom.ytFetchBtn.disabled, false);
    assert.equal(f.dom.ytUrl.value, '');
  }
});

test('an existing active job stays pinned; a duplicate tail still queues and can be cancelled independently', async () => {
  const entries = songs(35);
  entries.push({ ...entries[2], title: 'Repeated at end' });
  const f = fixture({ entries, busy: true });
  void f.start();
  await flush();
  assert.deepEqual(f.seen, ['scan', 'confirm']);
  assert.deepEqual(f.paints, [[2, 'Current import'], [37, 'Current import']]);
  assert.equal(f.progress.length, 4);
  assert.equal(f.visible().length, 20);
  assert.equal(f.visible()[0].title, 'Current import');
  assert.equal(f.visible()[0].action, 'cancel');
  assert.deepEqual(f.jobs().map(job => job.url), entries.map(entry => entry.url));
  assert.notEqual(f.jobs()[2].id, f.jobs().at(-1).id);

  f.cancelVisible('Repeated at end');
  assert.deepEqual(f.jobs().map(job => job.url), entries.slice(0, -1).map(entry => entry.url));
  assert.equal(f.visible().find(row => row.title === 'Repeated at end').status, 'cancelled');

  void f.enqueueSingle();
  assert.equal(f.jobs().at(-1).label, 'Manual');
  assert.equal(f.visible()[1].title, 'Manual');
  assert.deepEqual(f.paints.at(-1), [38, 'Current import']);
});

test('empty, rejected, declined, or invalid final entries do not begin or paint any partial batch', async () => {
  const entries = songs(35);
  for (const config of [
    { entries: [] }, { entries: [...entries, { url: '' }] },
    { entries, confirmed: false }, { entries, scanError: true },
  ]) {
    const f = fixture(config);
    await f.start();
    assert.deepEqual(f.labels(), []);
    assert.deepEqual(f.paints, []);
    assert.ok(f.seen.every(value => value === 'scan' || value === 'confirm'));
    assert.equal(f.dom.ytFetchBtn.disabled, false);
    assert.equal(f.dom.ytUrl.value, listUrl);
  }
});

test('a one-row playlist and ordinary enqueue still paint immediately when another job is running', async () => {
  const f = fixture({ entries: songs(1), busy: true });
  void f.start();
  await flush();
  assert.deepEqual(f.paints, [[2, 'Current import']]);
  assert.equal(f.progress.length, 3);
  assert.deepEqual(f.labels(), ['Fixture 0']);
  assert.equal(f.visible()[0].title, 'Fixture 0');

  void f.enqueueSingle();
  assert.deepEqual(f.paints, [[2, 'Current import'], [3, 'Current import']]);
  assert.deepEqual(f.labels(), ['Fixture 0', 'Manual']);
  assert.equal(f.visible()[0].title, 'Manual');
});

test('terminal playlist summary still counts explicit queued cancellation, failure, and success separately', async () => {
  const f = fixture({ entries: songs(3), busy: true });
  const batch = f.start();
  await flush();
  f.cancelVisible('Fixture 2');
  // Only the renderer consumer is exercised: resolve the two remaining job
  // promises as the download owner would, without running any provider.
  const ok = f.jobs()[0], fail = f.jobs()[1];
  f.ctx.ytImportQueue.length = 0;
  f.ctx.updateJob(ok, { status: 'completed', completedTitle: 'Finished' });
  f.ctx.updateJob(fail, { status: 'failed', errorMessage: 'Fixture failure' });
  ok.resolve({ title: 'Finished' });
  fail.reject(new Error('Fixture failure'));
  await batch;
  const result = f.ctx.ytProgressState;
  assert.equal(result.type, 'playlistResult');
  assert.deepEqual([result.imported, result.skipped, result.failed, result.cancelled], [1, 0, 1, 1]);
  assert.equal(f.toasts.at(-1)[1], 'warning');
  assert.deepEqual(f.seen, ['scan']);
});
