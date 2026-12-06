const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app-youtube-import.js'), 'utf8');
const start = source.indexOf('  const uploadingKeys =');
const end = source.indexOf('  // ═', start);
assert.ok(start >= 0 && end > start);

function fixture() {
  const requests = [], writes = [], events = [];
  const file = { addEventListener() {} };
  const button = { addEventListener() {} };
  const upload = vm.runInNewContext(source.slice(start, end) + '\nuploadFiles', {
    dom: { dropZone: { set innerHTML(value) { writes.push(value.includes('import.uploading') ? 'busy' : 'ready'); } } },
    document: {
      dispatchEvent(event) { events.push(event.type + ':' + event.detail.names.join(',')); },
      getElementById(id) { return id === 'file-input' ? file : button; },
    },
    CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
    FormData: class { append() {} },
    PinAuth: { fetchWithPin() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); } },
    AppShared: { getAudioUploadFailure() { return ''; }, showToast() {} },
    console: { error() {} },
    t: (key) => key,
  });
  return {
    writes, events, requests,
    upload(name) { return upload([{ name, size: 6, lastModified: 0 }]); },
    complete(i) { requests[i].resolve({ ok: false, json: async () => ({ success: false, error: 'fixture' }) }); },
  };
}

test('one of two batches finishing first does not clear the busy indicator', async () => {
  for (const first of [0, 1]) {
    const f = fixture();
    const pending = [f.upload('a.mp3'), f.upload('b.wav')];
    assert.equal(f.requests.length, 2);
    f.complete(first);
    await pending[first];
    assert.equal(f.writes.at(-1), 'busy');
    f.complete(1 - first);
    await pending[1 - first];
    assert.deepEqual(f.writes, ['busy', 'ready']);
    assert.deepEqual(f.events, [
      'upload:start:a.mp3', 'upload:start:b.wav',
      first === 0 ? 'upload:end:a.mp3' : 'upload:end:b.wav',
      first === 0 ? 'upload:end:b.wav' : 'upload:end:a.mp3',
    ]);
  }
});

test('a duplicate drop does not add a request or disturb a single active batch', async () => {
  const f = fixture();
  const a = f.upload('a.mp3');
  await f.upload('a.mp3');
  assert.equal(f.requests.length, 1);
  assert.deepEqual(f.writes, ['busy']);
  f.complete(0);
  await a;
  assert.deepEqual(f.writes, ['busy', 'ready']);
});

test('the final batch rejecting restores the picker for a new upload', async () => {
  const f = fixture();
  const a = f.upload('a.mp3');
  f.requests[0].reject(new Error('fixture'));
  await a;
  assert.deepEqual(f.writes, ['busy', 'ready']);
  const repeat = f.upload('a.mp3');
  f.complete(1);
  await repeat;
  assert.deepEqual(f.writes, ['busy', 'ready', 'busy', 'ready']);
});
