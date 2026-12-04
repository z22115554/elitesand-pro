'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');

test('refresh leaves existing songs intact on timeout but still accepts a real empty list', () => {
  let reply, displayed = ['existing'], calls = 0;
  const context = {
    render: rows => { displayed = rows; calls++; },
    SocketClient: { connected: () => true, sendWithCallback: (name, data, callback) => {
      assert.equal(name, 'library:get'); reply = callback;
    } },
  };
  const start = source.indexOf('  function refresh()');
  vm.runInNewContext(source.slice(start, source.indexOf('  const storageCard', start)), context);
  context.refresh();
  reply(null, { code: 'TIMEOUT' });
  assert.equal(calls, 0);
  assert.deepEqual(displayed, ['existing']);
  context.refresh();
  reply({ ok: false });
  assert.equal(calls, 0);
  context.refresh();
  reply([]);
  assert.equal(calls, 1);
  assert.deepEqual(displayed, []);
  context.refresh();
  reply(['new']);
  assert.deepEqual(displayed, ['new']);
});
