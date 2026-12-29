'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playlist.js'), 'utf8');
const start = source.indexOf('  function updateMarquee(');
const end = source.indexOf('  let playlistMarqueeFrame', start);
assert.ok(start >= 0 && end > start);

function setup(specs) {
  const calls = [];
  const elements = specs.map(({ width, text, span = true }) => {
    const classes = new Set();
    const props = new Map();
    const row = { width, text, classes, props };
    row.el = {
      querySelector() {
        if (!span) return null;
        return { get scrollWidth() { calls.push('read'); return row.text; } };
      },
      get clientWidth() { calls.push('read'); return row.width; },
      classList: {
        contains: value => classes.has(value),
        add(value) { calls.push('write'); classes.add(value); },
        remove(value) { calls.push('write'); classes.delete(value); },
        toggle(value, enabled) {
          calls.push('write');
          if (enabled) classes.add(value);
          else classes.delete(value);
        },
      },
      style: {
        getPropertyValue: key => props.get(key) || '',
        setProperty(key, value) { calls.push('write'); props.set(key, value); },
        removeProperty(key) { calls.push('write'); props.delete(key); },
      },
    };
    return row;
  });
  const dom = { playlist: { querySelectorAll: () => elements.map(row => row.el) } };
  const update = vm.runInNewContext(source.slice(start, end) + '\nupdateMarquee', { dom });
  return { elements, calls, update };
}

test('marquee measures the whole batch first and does not restart unchanged rows', () => {
  const f = setup([{ width: 100, text: 240 }, { width: 100, text: 104 }]);
  f.update();
  assert.deepEqual(f.calls.slice(0, 4), ['read', 'read', 'read', 'read']);
  assert.equal(f.elements[0].props.get('--marquee-dist'), '-140px');
  assert.equal(f.elements[0].props.get('--marquee-duration'), '5.6s');
  assert.ok(!f.elements[1].classes.has('is-overflowing'));
  f.calls.length = 0;
  f.update();
  assert.deepEqual(f.calls, ['read', 'read', 'read', 'read']);
});

test('Tab moves between playlist checkboxes without exposing row actions in selection mode', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async () => {
  const browser = await require('playwright').chromium.launch({ executablePath: process.env.ELITESAND_TEST_BROWSER || undefined });
  try {
    const page = await browser.newPage();
    const row = '<div class="playlist-item"><input class="pi-select" type="checkbox"><button class="pi-edit">edit</button><button class="pi-remove">remove</button></div>';
    await page.setContent(`<main class="lslim-queue"><button id="batch">batch</button><div class="playlist is-selecting">${row}${row}</div></main>`);
    await page.addStyleTag({ path: path.join(__dirname, '../public/css/panel.css') });
    const first = page.locator('.playlist-item').first();
    await first.hover();
    await page.locator('#batch').focus();
    await page.keyboard.press('Tab');
    assert.equal(await first.locator('.pi-select').evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.pi-select').last().evaluate(el => el === document.activeElement), true);
    await page.locator('.playlist').evaluate(el => el.classList.remove('is-selecting'));
    await first.hover();
    for (const action of ['.pi-edit', '.pi-remove']) assert.equal(await first.locator(action).isVisible(), true);
  } finally {
    await browser.close();
  }
});

test('marquee responds to width and text changes, clears when it fits, ignores absent titles', () => {
  const { elements: [active, lost, empty], update } = setup([
    { width: 100, text: 205 },
    { width: 120, text: 140 },
    { width: 0, text: 0, span: false },
  ]);
  update();
  assert.equal(active.props.get('--marquee-duration'), '4.2s');
  assert.equal(lost.props.get('--marquee-dist'), '-20px');
  active.width = 200;
  lost.text = 124;
  update();
  assert.equal(active.props.get('--marquee-dist'), '-5px');
  assert.equal(active.props.get('--marquee-duration'), '4s');
  assert.ok(!lost.classes.has('is-overflowing'));
  assert.ok(!lost.props.has('--marquee-dist'));
  assert.equal(empty.props.size, 0);
  lost.text = 195;
  update();
  assert.equal(lost.props.get('--marquee-dist'), '-75px');
  assert.equal(lost.classes.has('is-overflowing'), true);
});


test('marquee batches near-threshold and long rows without writing unchanged animation state', () => {
  let seed = 0xe118346e;
  const rand = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % limit;
  };
  for (let trial = 0; trial < 35; trial++) {
    const specs = Array.from({ length: trial % 7 === 0 ? 2000 : rand(40) + 1 }, () => {
      const width = 50 + rand(450);
      const overflow = [-10, 3, 4, 5, 95, 100, 101, 100 + rand(360)][rand(8)];
      return { width, text: width + overflow, span: rand(5) !== 0 };
    });
    const fixture = setup(specs);
    function validate() {
      const reads = specs.filter(({ span }) => span).length * 2;
      assert.ok(fixture.calls.slice(0, reads).every((call) => call === 'read'));
      assert.ok(fixture.calls.slice(reads).every((call) => call === 'write'));
      fixture.elements.forEach((row, index) => {
        const overflow = row.text - row.width;
        const animates = specs[index].span && overflow > 4;
        assert.equal(row.classes.has('is-overflowing'), animates);
        assert.equal(row.props.get('--marquee-dist'), animates ? -overflow + 'px' : undefined);
        if (animates) assert.equal(row.props.get('--marquee-duration'), Math.max(4, overflow / 25) + 's');
      });
    }
    fixture.update();
    validate();
    fixture.calls.length = 0;
    fixture.elements.forEach(row => { if (rand(3) === 0) row.text += rand(240) - 100; });
    fixture.update();
    validate();
    fixture.calls.length = 0;
    fixture.update();
    assert.ok(fixture.calls.every((call) => call === 'read'));
  }
});

test('unrelated redraws keep translated lyric controls; badge changes still update the row', () => {
  const { loadPlaylist } = require('./helpers/runtime-audit-fixtures');
  const ui = loadPlaylist();
  const row = { id: 'song', entryId: 'a', title: 'Song', hasLyrics: true, lyricsType: 'lrc' };
  ui.state.playlist = [row];
  ui.renderPlaylist();
  const el = ui.dom.playlist.children[0];
  const changes = [];
  const translated = {
    get innerHTML() { return '<button>Line-by-line</button>'; },
    set innerHTML(value) { changes.push(value); },
  };
  el.querySelector = selector => selector === '.pi-extras' ? translated : null;
  ui.state.playlist = [{ ...row, title: 'Renamed' }];
  ui.renderPlaylist();
  assert.equal(changes.length, 0);
  ui.state.playlist[0].offset = 1500;
  ui.renderPlaylist();
  assert.equal(changes.length, 1);
  assert.match(changes[0], /\+1\.5s/);
  ui.renderPlaylist();
  assert.equal(changes.length, 1);
  Object.assign(ui.state.playlist[0], { offset: 0, lyricsType: 'krc', manualLyrics: true });
  ui.renderPlaylist();
  assert.equal(changes.length, 2);
  assert.match(changes[1], /pi-lyrics-status--word/);
  assert.match(changes[1], /已選歌詞/);
  assert.doesNotMatch(changes[1], /\+1\.5s/);
});

test('missing audio progress may update separately, then source recovery removes the warning', () => {
  const { loadPlaylist } = require('./helpers/runtime-audit-fixtures');
  const ui = loadPlaylist();
  ui.state.playlist = [{ id: 'x', title: 'Track', audioMissing: true }];
  ui.renderPlaylist();
  const el = ui.dom.playlist.children[0], changes = [];
  const progress = { get innerHTML() { return '<span>50%</span>'; }, set innerHTML(value) { changes.push(value); } };
  el.querySelector = selector => selector === '.pi-extras' ? progress : null;
  ui.renderPlaylist();
  assert.equal(changes.length, 1);
  assert.match(changes[0], /音檔遺失/);
  ui.state.playlist[0].audioMissing = false;
  ui.renderPlaylist();
  assert.equal(changes.length, 2);
  assert.doesNotMatch(changes[1], /音檔遺失/);
});

function liveSearch(size) {
  const { loadPlaylist } = require('./helpers/runtime-audit-fixtures');
  const field = Object.assign(new EventTarget(), { value: '' });
  const ui = loadPlaylist(undefined, { filterInput: field });
  ui.state.playlist = Array.from({ length: size }, (_, i) => ({
    id: String(i), title: (i % 2 ? '海風' : '風鈴') + i,
  }));
  ui.renderPlaylist();
  let renders = 0;
  Object.defineProperty(ui.dom.playlistFilterResult, 'textContent', {
    set() { renders++; },
  });
  const event = (type, value, composing) => {
    field.value = value;
    field.dispatchEvent(Object.assign(new Event(type), { isComposing: composing }));
  };
  const visible = () => ui.dom.playlist.children.filter(row => !row.hidden).length;
  return { event, visible, renders: () => renders };
}

test('live search keeps the painted queue while choosing IME candidates, then filters once', () => {
  const f = liveSearch(2000);
  f.event('compositionstart', '');
  for (const draft of ['ㄏ', 'ㄏㄞ', '海', '海ㄈ', '海ㄈㄥ']) {
    f.event('input', draft, false); // some input methods only send the composition lifecycle
  }
  assert.equal(f.visible(), 2000);
  assert.equal(f.renders(), 0);
  f.event('compositionend', '海風');
  f.event('input', '海風', false); // Chromium may emit a trailing commit input
  assert.equal(f.visible(), 1000);
  assert.equal(f.renders(), 1);
});

test('live search still filters normal input immediately; canceled or unchanged input does not repaint', () => {
  const f = liveSearch(4);
  f.event('input', '風鈴', false);
  assert.equal(f.visible(), 2);
  f.event('input', 'か', true); // isComposing-only input before final input
  assert.equal(f.visible(), 2);
  f.event('input', '海', false);
  assert.equal(f.visible(), 2);
  f.event('compositionstart', '海');
  f.event('input', '海ㄈ', true);
  f.event('compositionend', '海'); // canceled: pre-composition value is restored
  f.event('input', '海', false);
  assert.equal(f.renders(), 2);
  f.event('input', '', false);
  assert.equal(f.visible(), 4);
  assert.equal(f.renders(), 3);
});

test('playlist search reuses only unchanged rows and refreshes them once the dictionary is ready', () => {
  const from = source.indexOf('  function normalizeFilterText(');
  const to = source.indexOf('  function isFilterActive(', from);
  assert.ok(from >= 0 && to > from);
  let ready = false;
  let calls = 0;
  const dictionary = {
    ready: () => ready,
    ensure: async () => null,
    fold(text) { calls++; return text.replaceAll('蓝', '藍'); },
  };
  const matches = vm.runInNewContext(source.slice(from, to) + '\ntrackMatchesFilter', {
    AppShared: { lyricS2T: dictionary }, playlistFilterMode: 'all',
  });
  const song = { id: 'same', title: '蓝色 ＭＩＸ', artist: '歌手', performer: '翻唱', originalArtist: '原唱' };
  assert.equal(matches(song, 0, -1, '藍色'), false);
  ready = true;
  assert.equal(matches(song, 0, -1, '藍色'), true);
  assert.equal(matches(song, 0, -1, 'mix 歌手'), true);
  assert.equal(matches(song, 0, -1, '翻唱 原唱'), true);
  assert.equal(calls, 1);
  for (const key of ['title', 'artist', 'performer', 'originalArtist']) {
    const previous = key === 'title' ? '藍色 mix' : song[key];
    song[key] = key.toLowerCase() + '新';
    assert.equal(matches(song, 0, -1, song[key]), true);
    assert.equal(matches(song, 0, -1, previous), false);
  }
  assert.equal(calls, 5);
  assert.equal(matches({ ...song, title: '另一列' }, 1, -1, '另一列'), true);
  assert.equal(matches(song, 0, -1, '另一列'), false);
  assert.equal(calls, 6);
});

test('filtering keeps unchanged row attributes intact and still updates selection, visibility and active state', () => {
  const { loadPlaylist } = require('./helpers/runtime-audit-fixtures');
  const ui = loadPlaylist();
  const track = { id: '1', title: '海風' };
  ui.state.playlist = [track];
  ui.renderPlaylist();
  const row = ui.dom.playlist.children[0];
  const input = {
    dataset: {}, getAttribute() { return this.label; },
    setAttribute(name, value) { this.label = value; },
  };
  row.querySelector = selector => selector === '.pi-select' ? input : null;
  ui.filter('海');
  const writes = [];
  for (const [target, names] of [[row, ['className', 'hidden', 'draggable']], [row.dataset, ['index', 'selectionKey']],
    [input, ['checked', 'disabled', 'label']], [input.dataset, ['selectionKey']]]) {
    for (const name of names) {
      let value = target[name];
      Object.defineProperty(target, name, { get: () => value, set(next) { writes.push(name); value = next; } });
    }
  }
  ui.filter('海風');
  assert.deepEqual(writes, []);
  ui.filter('山');
  assert.deepEqual(writes, ['hidden']);
  ui.filter('');
  ui.setSelectionMode(true);
  ui.toggleTrackSelection(ui.getSelectionKey(track));
  assert.equal(input.checked, true);
  assert.equal(row.draggable, false);
  ui.syncRows([{ ...track, title: '晨光' }], 0);
  assert.equal(row.hidden, false);
  assert.equal(input.checked, false);
  assert.equal(input.disabled, true);
  assert.match(input.label, /晨光/);
  assert.equal(input.dataset.selectionKey, row.dataset.selectionKey);
});
