'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const js = fs.readFileSync(path.join(__dirname, '../public/js/obs-live-backdrop.js'), 'utf8');
const section = (start, end) => js.slice(js.indexOf(start), js.indexOf(end));
const source = section('  const TARGETS', '  let enabled') + section('  function itemRect(', '  async function shoot(');
const lyricsName = 'Elitesand 歌詞';
const setlistName = 'Elitesand 歌單';
const row = (sceneItemId, sourceName, sceneItemEnabled = true) => ({
  sceneItemId, sourceName, sceneItemEnabled, inputKind: 'browser_source',
});
const back = { url: '/display?layer=back' };
const setlist = { url: '/setlist' };

async function find(items, inputSettings) {
  const transforms = [];
  const state = { rects: new Map() };
  const ctx = {
    state, enabled: true, URL, Date, location: { href: 'http://127.0.0.1:3000/panel' }, window: {},
    obs: { DISPLAY_SOURCE: lyricsName, SETLIST_SOURCE: setlistName, async request(name, data) {
      if (name === 'GetCurrentProgramScene') return { currentProgramSceneName: 'Live' };
      if (name === 'GetVideoSettings') return { baseWidth: 1920, baseHeight: 1080 };
      if (name === 'GetSceneItemList') return { sceneItems: items };
      if (name === 'GetInputSettings') {
        const input = inputSettings[data.inputName];
        if (!input) throw new Error('OBS settings unavailable');
        return { inputSettings: input };
      }
      if (name === 'GetSceneItemTransform') {
        transforms.push(data.sceneItemId);
        return { sceneItemTransform: { width: data.sceneItemId * 100, height: 90 } };
      }
      assert.fail(name);
    } },
  };
  vm.runInNewContext(source, ctx);
  await ctx.refreshRects();
  return { transforms, state };
}

test('the official back-layer URL before a renamed foreground does not crop the lyrics preview to the back layer', async () => {
  for (const url of ['/display', '/display?layer=front', 'http://localhost:3000/display?source=test&layer=front']) {
    const { transforms, state } = await find([row(1, 'back'), row(2, 'renamed'), row(3, 'setlist')], {
      back, renamed: { url }, setlist,
    });
    assert.deepEqual(transforms, [2, 3]);
    assert.equal(state.rects.get('/display').w, 200);
  }
});

test('a known back-layer used under the fixed lyrics name cannot out-rank the real front; back-only has no crop', async () => {
  for (const frontAvailable of [true, false]) {
    const { transforms, state } = await find([
      row(1, lyricsName), row(2, 'front', frontAvailable), row(3, 'setlist'),
    ], { [lyricsName]: back, front: { url: '/display' }, setlist });
    assert.deepEqual(transforms, frontAvailable ? [2, 3] : [3]);
    assert.equal(state.rects.get('/display')?.w ?? null, frontAvailable ? 200 : null);
  }
});

test('a missing setting and inactive URL on a local fixed-name file cannot classify it as back; a setlist is unaffected', async () => {
  for (const local of [undefined, { is_local_file: true, local_file: '/known/lyrics.html', url: back.url }]) {
    const { transforms } = await find([row(1, 'back'), row(2, lyricsName), row(3, 'setlist')], {
      back, [lyricsName]: local, setlist: { url: '/setlist?layer=back' },
    });
    assert.deepEqual(transforms, [2, 3]);
  }
});

test('hidden, unrelated and unknown inputs do not become foreground matches', async () => {
  const { transforms, state } = await find([
    row(1, 'back'), row(2, 'hidden', false), row(3, 'setlist'), row(4, 'unknown'), row(5, 'other'), row(6, 'unrelated local file'),
  ], { back, hidden: { url: '/display?layer=front' }, setlist, other: { url: '/display-other?layer=front' },
    'unrelated local file': { is_local_file: true, local_file: '/different/file.html', url: '/display' },
  });
  assert.deepEqual(transforms, [3]);
  assert.equal(state.rects.get('/display'), null);
});
