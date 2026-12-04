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
