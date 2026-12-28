'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
function cut(src, start, end) {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i);
  assert.ok(i >= 0 && j > i);
  return src.slice(i, j);
}
const ingester = cut(read('ai-separation-client.js'), '  function normalizePercent(value, stage)', "  SocketClient.on('separation:progress', ingest)");
const subscriber = cut(read('media-library.js'), '  window.AiSeparation?.subscribe((data)', '  // 媒體庫列採事件代理：');

function preview() {
  const source = cut(read('media-library.js'), "    instEl.addEventListener('timeupdate'", "    seekEl.addEventListener('input'");
  const target = () => ({
    addEventListener(type, fn) { this[type + 'Event'] = fn; },
    setAttribute(name, value) { this[name] = value; },
    paused: true, currentTime: 0,
    pause() { this.paused = true; },
    play() { this.paused = false; return Promise.resolve(); },
  });
  const instEl = target(), vocalsEl = target(), playBtn = target(), panel = { isConnected: true };
  const notices = [];
  vm.runInNewContext(source, {
    instEl, vocalsEl, playBtn, panel, tr: value => value, tx: (key, vars) => [key, vars?.track],
    toast: message => notices.push(message), console: { warn() {} },
  });
  return { instEl, vocalsEl, playBtn, panel, notices };
}

test('試聽前伴奏已讀取失敗不單播人聲；播放途中人聲出錯只提示一次並停兩軌', () => {
  const { instEl, vocalsEl, playBtn, notices } = preview();
  instEl.error = { code: 4 };
  playBtn.clickEvent();
  assert.ok(instEl.paused && vocalsEl.paused);
  assert.deepEqual(notices, [['library.preview.readFailed', '伴奏']]);
  instEl.error = null;
  instEl.currentTime = 4;
  playBtn.clickEvent();
  assert.equal(vocalsEl.currentTime, 4);
  assert.ok(!instEl.paused && !vocalsEl.paused);
  vocalsEl.error = { code: 3 };
  vocalsEl.errorEvent();
  instEl.errorEvent();
  assert.ok(instEl.paused && vocalsEl.paused);
  assert.equal(playBtn.textContent, '▶');
  assert.deepEqual(notices.slice(1), [['library.preview.readFailed', '人聲']]);
});

test('試聽遭拒可重試，舊輪遲回不影響新輪；自然結束與關閉不誤報', async () => {
  const { instEl, vocalsEl, playBtn, panel, notices } = preview();
  const normal = vocalsEl.play;
  vocalsEl.play = () => Promise.reject(new Error('rejected'));
  playBtn.clickEvent();
  await Promise.resolve();
  assert.ok(instEl.paused && vocalsEl.paused);
  assert.deepEqual(notices, [['library.preview.playFailed', '人聲']]);
  let reject;
  vocalsEl.play = () => new Promise((_, fail) => { reject = fail; });
  playBtn.clickEvent();
  playBtn.clickEvent();
  vocalsEl.play = normal;
  playBtn.clickEvent();
  reject(new Error('previous play'));
  await Promise.resolve();
  assert.ok(!instEl.paused && !vocalsEl.paused);
  instEl.endedEvent();
  assert.ok(instEl.paused && vocalsEl.paused);
  vocalsEl.play = () => Promise.reject(new Error('closed'));
  playBtn.clickEvent();
  panel.isConnected = false;
  await Promise.resolve();
  assert.equal(notices.length, 1);
});

function fixture(viewMode, { visible = true, focusCancel = false } = {}) {
  const item = { id: 'test-song', separationStatus: 'processing' };
  const other = { id: 'other-song', separationStatus: 'processing' };
  const events = [];
  const document = { activeElement: {} };
  const classes = new Set(['lib-separate', 'is-making']);
  const btn = {
    disabled: true, textContent: 'processing',
    classList: { remove: (name) => classes.delete(name) },
    focus: () => { document.activeElement = btn; },
  };
  const cover = { remove: () => { elements.delete('.lib-cover-progress'); } };
  const cancel = { remove: () => { elements.delete('.lib-separate-cancel'); } };
  const style = () => ({ setProperty(name, value) { this[name] = value; } });
  const progress = { style: style(), remove: () => { elements.delete('.lib-separate-progress'); } };
  const elements = new Map([
    ['.lib-separate', btn], ['.lib-separate-cancel', cancel],
    viewMode === 'grid' ? ['.lib-cover-progress', cover] : ['.lib-separate-progress', progress],
  ]);
  if (viewMode === 'list') {
    elements.set('.lib-separate-progress > span', { style: { ...style(), '--work-progress': '0%' } });
  }
  const row = { querySelector: (selector) => elements.get(selector) || null };
  if (focusCancel) document.activeElement = cancel;
  const context = vm.createContext({
    cache: [item, other], viewMode, document,
    states: new Map(), subscribers: [],
    CSS: { escape: String }, listEl: {
      querySelector: (selector) => {
        assert.equal(selector, '.lib-row[data-id="test-song"]');
        return visible ? row : null;
      },
    },
    tx: (key) => key, tr: (text) => text,
    toast: (...args) => { events.push(args); },
    applyView: () => { throw new Error('一首失敗不能重畫整個媒體庫'); },
  });
  vm.runInContext(ingester + '\nwindow = { AiSeparation: { label: data => data.labelKey, subscribe: (cb) => subscribers.push(cb) } };\n' + subscriber, context);
  return {
    item, other, document, elements, btn, classes, events,
    update: progress => context.ingest({ trackId: 'test-song', stage: 'separating', progress }),
    fail: () => vm.runInContext("ingest({ trackId: 'test-song', stage: 'error', errorMessage: '工作失敗' })", context),
  };
}

test('歌曲卡：伴奏失敗就收掉封面進度與取消鍵，恢復重試和鍵盤焦點', () => {
  const f = fixture('grid', { focusCancel: true });
  f.fail();
  assert.equal(f.item.separationStatus, 'failed');
  assert.ok(!f.elements.has('.lib-cover-progress'));
  assert.ok(!f.elements.has('.lib-separate-cancel'));
  assert.equal(f.btn.disabled, false);
  assert.equal(f.btn.textContent, 'library.grid.retryBacking');
  assert.ok(!f.classes.has('is-making'));
  assert.equal(f.document.activeElement, f.btn);
  assert.equal(f.other.separationStatus, 'processing');
  assert.equal(f.events.length, 1);
  assert.match(f.events[0][0], /工作失敗/);
});

test('切回直播收起媒體庫所有試聽、暫停兩軌，不改其他頁的行為', () => {
  const src = read('media-library.js');
  const pause = cut(src, '  function pausePreviewPanels(', '  function virtualSpacer(');
  const navigation = cut(src, "  document.addEventListener('view:change'", "  SocketClient.on('library:list'");
  const panels = [0, 1].map(() => ({
    tracks: [0, 1].map(() => ({ pause() { this.paused = true; } })),
    remove() { this.removed = true; },
  }));
  let change;
  vm.runInNewContext(pause + navigation, {
    document: { addEventListener(type, handler) { assert.equal(type, 'view:change'); change = handler; } },
    listEl: { querySelectorAll(selector) {
      if (selector === '.lib-separate-preview-panel audio') return panels.flatMap(p => p.tracks);
      assert.equal(selector, '.lib-separate-preview-panel');
      return panels;
    } },
  });
  change({ detail: { view: 'settings' } });
  assert.ok(panels.every(p => !p.removed && p.tracks.every(a => !a.paused)));
  change({ detail: { view: 'karaoke' } });
  assert.ok(panels.every(p => p.removed && p.tracks.every(a => a.paused)));
});

// Only the inert worklet acknowledgement, DOM and host transport are replaced.
// Exercise the real Library preview/navigation, Stage bridge and playback subscription.
function hiddenPreviewFixture() {
  const library = read('media-library.js'), player = read('app-playback.js');
  const panels = [], sent = [], commands = [];
  let view = 'library', onView, onAck, onStage, intent = false;
  const track = { id: 'b', entryId: 'b-1', title: 'Synthetic B', duration: 60,
    parsedLyrics: [{ time: 1000, text: 'Fixture' }] };
  let applied = { valid: true, playing: false, sourceTime: 0, generation: 1 };
  const engine = { getPlaybackSnapshot: () => applied, getDuration: () => 60,
    subscribePlayback(fn) { onAck = fn; return () => { onAck = null; }; } };
  const document = { readyState: 'loading', hidden: false,
    addEventListener(name, fn) { if (name === 'view:change') onView = fn; } };
  const AppShared = { state: { currentOffsetMs: 0 }, isPlaying: () => intent,
    requestPlayback(on, options) { assert.equal(options.localPlay, true); commands.push(on); intent = on; },
    getPlaybackPositionMs: () => 0, getPlaybackRate: () => 1 };
  const window = Object.assign(new EventTarget(), { AppShared,
    VKState: { getCurrentTrack: () => track },
    ElitesandShell: { liveStageSupported: true, liveStage: async () => ({ phase: 'waiting' }),
      onLiveStageStatus(fn) { onStage = fn; return () => {}; }, sendStageClock(packet) { sent.push(packet); } } });
  const listEl = {
    closest: () => ({ classList: { contains: () => view === 'library' } }),
    querySelectorAll(selector) {
      const mounted = panels.filter(p => p.panel.isConnected);
      return selector.endsWith(' audio') ? mounted.flatMap(p => [p.instEl, p.vocalsEl]) : mounted.map(p => p.panel);
    },
  };
  const ctx = vm.createContext({ window, document, AppShared, listEl, SocketClient: { on() {} }, console,
    VKState: window.VKState, AbortController, setInterval() {}, clearInterval() {}, setTimeout() {}, clearTimeout() {},
    PinAuth: { async fetchWithPin(url) {
      assert.equal(url, '/beatmap/b');
      return { ok: true, json: async () => ({ ok: true, bpm: 120, beats: [0, 1], energy: [1, 1], energyRate: 1 }) };
    } },
    SoundTouchEngine: engine, state: { playlist: [track], currentTrackIndex: 0 },
    loadedTrackEntryId: track.entryId, practiceSourceEntryId: track.entryId, stReady: true, stCtx: null,
    dualRoutingWired: false, dualAudioModeEnabled: false, dualHeadphoneDeviceId: '', dualStreamDeviceId: '',
    separationCompLatencySec: 0 });
  vm.runInContext(cut(player, '  const practicePlaybackSubscribers', '  function subscribePracticePlaybackBoundary(')
    + '\nAppShared.subscribePracticePlayback = subscribePracticePlayback;', ctx);
  vm.runInContext(cut(library, '  function pausePreviewPanels(', '  function virtualSpacer(')
    + cut(library, "  document.addEventListener('view:change'", '  // 語系切換時重繪'), ctx);
  // The hosted bridge uses the existing local transport, not a new command path.
  vm.runInContext(read('app-live-stage.js'), ctx);
  function add(active = true) {
    const p = preview();
    p.panel.querySelectorAll = selector => {
      assert.equal(selector, 'audio');
      return [p.instEl, p.vocalsEl];
    };
    p.panel.remove = () => { p.panel.isConnected = false; };
    if (active) p.playBtn.clickEvent();
    panels.push(p);
    return p;
  }
  let request = 0;
  return { add, commands, sent, track, ctx,
    go(next) { view = next; onView({ detail: { view: next } }); },
    async openStage() {
      onStage({ phase: 'waiting' });
      await new Promise(resolve => setImmediate(resolve));
      assert.ok(sent.some(p => p.type === 'track' && p.source.meta.id === track.id));
    },
    stagePlay() { onStage({ type: 'transport', request: ++request, action: 'play' });
      assert.equal(sent.at(-1).ok, true);
    },
    applied(props, ownership = {}) {
      Object.assign(ctx, ownership);
      applied = { ...applied, ...props };
      onAck?.(applied);
    },
  };
}

test('hosted Stage play stops only active previews already hidden at the actual SoundTouch start', async () => {
  const f = hiddenPreviewFixture(), a = f.add(), c = f.add(), paused = f.add(false);
  const pending = f.add(false);
  let rejectPlay;
  pending.vocalsEl.play = function () { this.paused = false; return new Promise((_, reject) => { rejectPlay = reject; }); };
  pending.playBtn.clickEvent();
  f.go('live-stage');
  assert.ok([a, c, pending].every(p => p.panel.isConnected && !p.instEl.paused && !p.vocalsEl.paused),
    'leaving the Library for another panel alone retains the existing behavior');
  await f.openStage();
  f.stagePlay();
  assert.deepEqual(f.commands, [true]);
  assert.ok([a, c, pending].every(p => !p.instEl.paused && !p.vocalsEl.paused), 'intent is not an applied start');
  f.applied({ playing: true }, { practiceSourceEntryId: 'obsolete-entry' });
  assert.ok([a, c, pending].every(p => p.panel.isConnected), 'an obsolete worklet acknowledgement is not authoritative');
  f.applied({ valid: false, playing: false }, { practiceSourceEntryId: f.track.entryId, stReady: false });
  assert.ok([a, c, pending].every(p => !p.instEl.paused && !p.vocalsEl.paused), 'waiting or failed decode does not stop an audition');
  f.applied({ valid: true, playing: true, generation: 2 }, { stReady: true });
  assert.ok([a, c, pending].every(p => !p.panel.isConnected && p.instEl.paused && p.vocalsEl.paused), 'both tracks of every hidden active audition stop');
  rejectPlay(Error('late preview rejection'));
  await Promise.resolve();
  assert.deepEqual(pending.notices, [], 'retired preview does not show a spurious playback error');
  assert.equal(paused.panel.isConnected, true, 'already-paused preview does not interfere');
  assert.deepEqual(f.commands, [true], 'no extra transport command or pause of the live song');
});

test('visible auditions and already-playing updates retain their behavior until a fresh hidden start', () => {
  const f = hiddenPreviewFixture(), a = f.add();
  f.applied({ playing: true, generation: 2 });
  assert.ok(a.panel.isConnected && !a.instEl.paused && !a.vocalsEl.paused);
  f.go('general');
  f.applied({ playing: true, sourceTime: 2, generation: 3 });
  assert.ok(a.panel.isConnected && !a.instEl.paused && !a.vocalsEl.paused, 'ordinary continuing playback is not a new start');
  f.applied({ playing: false, generation: 4 });
  assert.ok(a.panel.isConnected && !a.instEl.paused && !a.vocalsEl.paused);
  f.applied({ playing: true, generation: 5 });
  assert.ok(!a.panel.isConnected && a.instEl.paused && a.vocalsEl.paused);
});

test('列表：伴奏失敗就收掉進度與取消鍵，不搶別處焦點', () => {
  const f = fixture('list');
  const previous = f.document.activeElement;
  f.fail();
  assert.ok(!f.elements.has('.lib-separate-progress'));
  assert.ok(!f.elements.has('.lib-separate-cancel'));
  assert.equal(f.btn.textContent, 'aiJob.retryAction');
  assert.equal(f.btn.disabled, false);
  assert.equal(f.document.activeElement, previous);
});

test('列表：伴奏重試的新工作補回取消與進度，不重建其他列', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30_000,
}, async t => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', route => route.abort());
  await page.setContent('<div id="lib-view-toggle"><button data-view-mode="list">List</button></div><div id="library-list"></div>');
  await page.addScriptTag({ content: read('shared-utils.js') });
  await page.evaluate(() => {
    let live, listener;
    window.SocketClient = { on(name, fn) { if (name === 'library:list') window.renderList = fn; } };
    window.AiSeparation = {
      get: id => id === 'song' ? live : null, label: job => job.stage,
      subscribe(fn) { listener = fn; },
      async cancel(id) { window.cancelled.push(id); return true; },
    };
    window.cancelled = [];
    window.progress = (stage, percent) => {
      live = { trackId: 'song', stage, percent };
      listener(live);
    };
  });
  await page.addScriptTag({ content: read('media-library.js') });
  await page.locator('[data-view-mode=list]').click();
  for (const stage of ['queued', 'preparing']) {
    await page.evaluate(stage => {
      window.progress('error', 0);
      // 新的清單先到，進度快取還停在前次失敗。
      window.renderList([{ id: 'song', separationStatus: 'processing' }, { id: 'other' }]);
      window.peer = document.querySelector('[data-id="other"] .lib-select');
      window.peer.focus();
      window.progress(stage, 0);
    }, stage);
    const row = page.locator('[data-id="song"]');
    assert.equal(await row.locator('.lib-separate').isDisabled(), true);
    assert.equal(await row.locator('.lib-separate-progress').count(), 1);
    assert.equal(await row.locator('.lib-separate-cancel').count(), 1);
    assert.ok(await page.evaluate(() => window.peer === document.activeElement));
    await page.evaluate(() => window.progress('separating', 76));
    await row.locator('.lib-separate-cancel').click();
  }
  assert.deepEqual(await page.evaluate(() => window.cancelled), ['song', 'song']);
});


test('捲動範圍外的工作失敗只更新歌曲狀態及提示', () => {
  const f = fixture('grid', { visible: false });
  f.fail();
  assert.equal(f.item.separationStatus, 'failed');
  assert.equal(f.other.separationStatus, 'processing');
  assert.equal(f.events.length, 1);
});

test('列表：新進度更新有初值的填色元素，文字同步且不搶取消焦點', () => {
  const f = fixture('list', { focusCancel: true });
  const cancel = f.document.activeElement;
  const fill = f.elements.get('.lib-separate-progress > span');
  for (const percent of [37, 82]) {
    f.update(percent / 100);
    assert.equal(f.btn.textContent, `aiJob.separating ${percent}%`);
    assert.equal(fill.style['--work-progress'], `${percent}%`);
    assert.equal(f.document.activeElement, cancel);
  }
});

function confirmedPlayerModeFixture() {
  const { createModeSwitch, modeEffects } = require('../public/js/player-mode-switch.js');
  const playerSource = read('player-mode.js');
  const librarySource = read('media-library.js');
  const motionSource = read('player-mode-motion.js');
  const document = Object.assign(new EventTarget(), { hidden: false });
  const effects = [], requests = [], panels = [];
  const stub = () => ({
    classList: { add() {}, remove() {}, toggle() {} }, dataset: {}, style: { setProperty() {} },
    addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }),
    contains: () => false, querySelector: () => null, setAttribute() {},
  });
  document.body = stub();
  const main = stub(), screen = stub(), modeSwitch = stub();
  document.querySelector = name => name === '.app > .main' ? main : null;
  const window = {
    PlayerModeSwitch: { createModeSwitch, modeEffects },
    addEventListener() {},
    AppBgm: { syncWithPlayback: (...args) => effects.push(['bgm', ...args]) },
  };
  const listEl = { querySelectorAll(selector) {
    const remaining = panels.filter(panel => !panel.removed);
    if (selector === '.lib-separate-preview-panel audio') return remaining.flatMap(panel => panel.audio);
    assert.equal(selector, '.lib-separate-preview-panel');
    return remaining;
  } };
  const enterPanel = () => {
    const panel = {
      audio: [0, 1].map(() => ({ paused: false, pauses: 0, pause() { this.paused = true; this.pauses++; } })),
      remove() { this.removed = true; },
    };
    panels.push(panel);
    return panel;
  };
  const nextFrame = () => Promise.resolve();
  const f = vm.runInNewContext([
    cut(librarySource, '  function pausePreviewPanels(', '  function virtualSpacer('),
    cut(librarySource, '  // ─── 事件：切到媒體庫視圖時自動刷新；伺服器推播時更新 ───', "  SocketClient.on('library:list'"),
    cut(motionSource, '  function createTransition(', '  /** 背景兩團光'),
    'const transition = createTransition({ screen, switchEl: modeSwitch, live: [main] });',
    "let mode = 'live';",
    cut(playerSource, '  function applyMode(', "  modeSwitch.querySelectorAll('[data-pm-mode]').forEach((button) => {"),
    '({ switcher });',
  ].join('\n'), {
    window, document, Event, screen, modeSwitch, main, listEl, nextFrame, reduced: () => true,
    REDUCED_MS: 0, ENTER_MS: 0, LEAVE_MS: 0,
    setTimeout: () => 1, clearTimeout() {}, getComputedStyle: () => ({}),
    readRememberedMode: () => 'live', MODE_KEY: 'fixture', localStorage: { setItem() {} },
    send: (name, payload) => new Promise(resolve => { requests.push({ name, mode: payload.mode, resolve }); }),
    t: key => key, toast() {}, stopAudio: () => effects.push(['player-stop']), cancelJobs() {},
    renderSwitch() {}, renderAll() {}, reconcile: () => effects.push(['reconcile']), setFull() {},
    scheduleVirtualRender() {}, refresh() {}, refreshStorage() {}, refreshSavedPlaylists() {}, refreshBgmMembership() {},
  });
  const navigate = view => { const event = new Event('view:change'); event.detail = { view }; document.dispatchEvent(event); };
  return { ...f, main, screen, enterPanel, navigate, effects, requests };
}

test('confirmed Playback Mode retires both hidden Library preview tracks, not the optimistic switch', async () => {
  const f = confirmedPlayerModeFixture();
  const a = f.enterPanel(), b = f.enterPanel();
  f.navigate('settings');
  assert.deepEqual(a.audio.map(track => track.pauses), [0, 0]);
  const request = f.switcher.request('player');
  await Promise.resolve();
  assert.equal(f.main.inert, true);
  assert.equal(f.screen.inert, false);
  assert.deepEqual(a.audio.map(track => track.pauses), [0, 0]);
  f.switcher.fromServer('player'); // broadcast can precede the response to our latest click
  assert.deepEqual(a.audio.map(track => track.pauses), [0, 0]);
  assert.equal(f.requests[0].name, 'player:mode:set');
  f.requests[0].resolve({ ok: true, mode: 'player' });
  await request;
  for (const panel of [a, b]) {
    assert.equal(panel.removed, true);
    assert.deepEqual(panel.audio.map(track => track.pauses), [1, 1]);
  }
  f.switcher.fromServer('player');
  f.switcher.fromServer('live');
  assert.equal(f.main.inert, false);
  assert.deepEqual(a.audio.map(track => track.pauses), [1, 1]);
  assert.ok(a.audio.every(track => track.paused), 'returning does not restart preview');
});

test('rejected and superseded switch requests do not stop a foreground Library preview', async () => {
  const f = confirmedPlayerModeFixture();
  const panel = f.enterPanel();
  const rejected = f.switcher.request('player');
  await Promise.resolve();
  f.requests[0].resolve({ ok: false, code: 'DISCONNECTED' });
  await rejected;
  assert.equal(f.main.inert, false);
  assert.deepEqual(panel.audio.map(track => track.pauses), [0, 0]);
  const older = f.switcher.request('player');
  const newer = f.switcher.request('live');
  await Promise.resolve();
  f.requests[2].resolve({ ok: true, mode: 'live' });
  await newer;
  f.requests[1].resolve({ ok: true, mode: 'player' });
  await older;
  assert.equal(f.main.inert, false);
  assert.equal(!!panel.removed, false);
  assert.deepEqual(panel.audio.map(track => track.pauses), [0, 0]);
});

test('authoritative Playback Mode push closes an already open Library preview once', () => {
  const f = confirmedPlayerModeFixture();
  const panel = f.enterPanel();
  f.switcher.fromServer('player');
  f.switcher.fromServer('player');
  assert.equal(f.main.inert, true);
  assert.equal(panel.removed, true);
  assert.deepEqual(panel.audio.map(track => track.pauses), [1, 1]);
});

test('a confirmed Player reversion closes a new preview opened while Live was visible', async () => {
  const f = confirmedPlayerModeFixture();
  f.switcher.fromServer('player');
  const request = f.switcher.request('live');
  await Promise.resolve();
  assert.equal(f.main.inert, false);
  const panel = f.enterPanel();
  f.requests[0].resolve({ ok: false, code: 'REJECTED' });
  await request;
  assert.equal(f.main.inert, true);
  assert.equal(panel.removed, true);
  assert.deepEqual(panel.audio.map(track => track.pauses), [1, 1]);
});
