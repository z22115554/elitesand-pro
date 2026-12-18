const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');
const start = source.indexOf('  const collectionsCard');
const end = source.indexOf('  if (collectionsEl) {', start);
assert.ok(start >= 0 && end > start);

function load(response) {
  const sent = [], toasts = [];
  const ctx = vm.createContext({
    document: { getElementById: () => null },
    t: (key, vars) => JSON.stringify([key, vars ?? null]),
    showToast: (text, kind) => toasts.push([...JSON.parse(text), kind]),
    SocketClient: {
      sendWithCallback(event, data, cb) {
        sent.push([event, data.id]);
        cb({ ok: true, ...response });
      },
    },
  });
  vm.runInContext(source.slice(start, end) + '\nloadCollection({ id: "test-list" });', ctx);
  assert.deepEqual(sent, [['savedPlaylists:load', 'test-list']]);
  assert.equal(vm.runInContext('collectionLoading', ctx), false);
  assert.deepEqual(toasts.shift(), ['controller.collectionLoading', null, 'info']);
  return toasts;
}

test('all playable songs overflowing shows queue capacity, not an empty collection', () => {
  assert.deepEqual(load({ added: 0, overflow: 8, needsDownload: [] }), [
    ['controller.collectionOverflow', { overflow: 8 }, 'warning'],
  ]);
});

test('a collection without ready, pending, or overflowing tracks still shows the empty result', () => {
  assert.deepEqual(load({ added: 0, overflow: 0, needsDownload: [] }), [
    ['controller.collectionNothing', null, 'info'],
  ]);
});

test('ordinary success and partial results keep track counts and capacity warnings', () => {
  assert.deepEqual(load({ added: 1, overflow: 0, needsDownload: [] }), [
    ['controller.collectionLoaded', { added: 1 }, 'success'],
  ]);
  assert.deepEqual(load({ added: 2, overflow: 1, needsDownload: [{}] }), [
    ['controller.collectionLoadedPartial', { added: 2, pending: 1 }, 'warning'],
    ['controller.collectionOverflow', { overflow: 1 }, 'warning'],
  ]);
});


test('mobile collection summaries independently account for ready, missing, and overflow counts', () => {
  for (const added of [0, 1, 25]) {
    for (const overflow of [0, 1, 27]) {
      for (const pending of [0, 1, 8]) {
        const response = load({ added, overflow, needsDownload: Array.from({ length: pending }, () => ({})) });
        const expected = [];
        if (added || pending) expected.push(pending
          ? ['controller.collectionLoadedPartial', { added, pending }, 'warning']
          : ['controller.collectionLoaded', { added }, 'success']);
        if (overflow) expected.push(['controller.collectionOverflow', { overflow }, 'warning']);
        if (!expected.length) expected.push(['controller.collectionNothing', null, 'info']);
        assert.deepEqual(response, expected);
      }
    }
  }
});

test('unavailable sources remain distinct from downloadable audio, empty collections and queue overflow', () => {
  for (const added of [0, 1, 13]) {
    for (const missing of [1, 17]) {
      for (const pending of [0, 5]) {
        for (const overflow of [0, 19]) {
          const expected = [pending
            ? ['controller.collectionMixedSources', { added, pending, missing }, 'warning']
            : ['controller.collectionMissingSource', { added, missing }, 'warning']];
          if (overflow) expected.push(['controller.collectionOverflow', { overflow }, 'warning']);
          assert.deepEqual(load({ added, missing, overflow, needsDownload: Array(pending).fill({}) }), expected);
        }
      }
    }
  }
});

test('all five locales account for missing sources without telling the user to redownload local-only files', () => {
  const { LOCALES, catalogs } = require('../public/js/i18n.js');
  assert.equal(LOCALES.length, 5);
  for (const locale of LOCALES) {
    const simple = catalogs[locale]['controller.collectionMissingSource'];
    const mixed = catalogs[locale]['controller.collectionMixedSources'];
    assert.deepEqual(simple.match(/\{\w+\}/g).sort(), ['{added}', '{missing}']);
    assert.deepEqual(mixed.match(/\{\w+\}/g).sort(), ['{added}', '{missing}', '{pending}']);
    assert.doesNotMatch(simple, /下載|下载|ダウンロード|다운로드|download/i);
  }
});
