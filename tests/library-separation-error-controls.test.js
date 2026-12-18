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
