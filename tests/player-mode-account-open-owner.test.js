'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/player-mode.js'), 'utf8');
const start = source.indexOf('  function openQueue()');
const end = source.indexOf('  // ═', start);
assert.ok(start >= 0 && end > start);

function fixture() {
  const requests = [];
  const paints = [];
  const known = new Map();
  const panel = {
    view: { kind: 'queue' },
    setListView(next) { panel.view = next; },
    viewItems: [],
    known,
    t: key => key,
    renderSources() {},
    renderList(message) { paints.push(message); },
    renderAll() { paints.push(panel.view.title || panel.view.kind); },
    PinAuth: {
      fetchWithPin(url, options) {
        assert.equal(options.method, 'POST');
        return new Promise((resolve, reject) => requests.push({
          url,
          reject,
          reply(data) { resolve({ json: async () => data }); },
        }));
      },
    },
  };
  vm.runInNewContext(source.slice(start, end), panel);
  return { panel, requests, paints, known };
}

const ok = title => ({ success: true, playlist: { title, items: [{ key: title }] } });

for (const oldFailure of [false, true]) {
  test(`A → B → A：較舊的 A ${oldFailure ? '失敗' : '成功'}不蓋掉新清單`, async () => {
    const { panel, requests, paints, known } = fixture();
    const oldA = panel.openAccountPlaylist('list-A');
    const b = panel.openAccountPlaylist('list-B');
    const newA = panel.openAccountPlaylist('list-A');
    assert.deepEqual(requests.map(r => r.url), ['list-A', 'list-B', 'list-A'].map(id => `/api/player/account/playlists/${id}/open`));
    requests[2].reply(ok('新 A'));
    await newA;
    const fresh = [...paints];

    requests[1].reply(ok('B'));
    if (oldFailure) requests[0].reject(new Error('晚到的舊請求'));
    else requests[0].reply(ok('舊 A'));
    await Promise.all([oldA, b]);

    assert.equal(panel.view.title, '新 A');
    assert.deepEqual(panel.viewItems, [{ key: '新 A' }]);
    assert.deepEqual(paints, fresh);
    assert.deepEqual([...known.keys()], ['新 A']);
  });
}

test('重開同一清單時，即使舊回覆先到，也繼續等這一次', async () => {
  const { panel, requests, paints, known } = fixture();
  const first = panel.openAccountPlaylist('list-A');
  const fresh = panel.openAccountPlaylist('list-A');
  requests[0].reply(ok('舊 A'));
  await first;

  assert.equal(paints.at(-1), 'playerMode.list.loading');
  assert.equal(panel.viewItems.length, 0);
  assert.equal(known.size, 0);

  requests[1].reply({ success: false, code: 'EMPTY_PLAYLIST' });
  await fresh;
  assert.equal(paints.at(-1), 'playerMode.empty.playlist');
});

test('回到佇列後，晚到的帳號歌單不重畫', async () => {
  const { panel, requests, paints, known } = fixture();
  const pending = panel.openAccountPlaylist('list-A');
  panel.openQueue();
  requests[0].reply(ok('A'));
  await pending;
  assert.equal(panel.view.kind, 'queue');
  assert.equal(paints.at(-1), 'queue');
  assert.equal(known.size, 0);
});
