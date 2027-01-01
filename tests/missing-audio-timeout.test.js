'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../public/js/missing-audio-core');
const i18n = require('../public/js/i18n');
const panel = fs.readFileSync(path.join(__dirname, '../public/js/missing-audio-recovery.js'), 'utf8');

test('typed import timeout stays a timeout even when the downloader wording mentions a failed request', () => {
  assert.equal(Core.classifyFailure({ code: 'IMPORT_TIMEOUT', details: 'Failed to fetch; unable to download webpage' }), 'timeout');
});

test('older timeout forms are retryable and distinct from positive evidence of being offline', () => {
  assert.equal(Core.classifyFailure({ code: 'ETIMEDOUT' }), 'timeout');
  assert.equal(Core.classifyFailure({ message: 'Unable to download webpage: the operation timed out' }), 'timeout');
  assert.equal(Core.classifyFailure({ code: 'NETWORK_OFFLINE', message: 'Timed out' }), 'offline');
  assert.equal(Core.classifyFailure({ online: false, code: 'IMPORT_TIMEOUT' }), 'offline');
  assert.equal(Core.classifyFailure({ message: 'Timed out after getaddrinfo ENOTFOUND' }), 'offline');
  assert.equal(Core.classifyFailure({ message: 'Failed to fetch' }), 'offline');
  assert.equal(Core.isRetryable('timeout'), true);
});

test('audio restoration queue keeps retry and emits the timeout category without reordering other jobs', async () => {
  const attempted = [];
  const queue = Core.createRecoveryQueue({ runJob: async (item) => {
    attempted.push(item.id);
    if (attempted.length === 1) throw Object.assign(new Error('Timed out'), { code: 'IMPORT_TIMEOUT' });
    return { ok: true };
  } });
  const [first, second] = await Promise.all([queue.enqueue({ id: 'first' }), queue.enqueue({ id: 'second' })]);
  assert.equal(first.status, 'failed');
  assert.equal(first.category, 'timeout');
  assert.equal(first.retryable, true);
  assert.equal(second.status, 'done');
  assert.deepEqual(attempted, ['first', 'second']);
  assert.equal((await queue.enqueue({ id: 'first' })).status, 'done');
});

test('all supported languages show a stable recovery code instead of the offline text', () => {
  const snippet = panel.slice(panel.indexOf('  const FAILURE_KEYS ='), panel.indexOf('  function socketRequest'));
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const diction = i18n.catalogs[locale];
    const ctx = { t: key => diction[key] };
    vm.runInNewContext(snippet, ctx);
    assert.ok(ctx.failureText('timeout')?.includes('AUDIO_RESTORE_TIMEOUT'), locale);
    assert.notEqual(ctx.failureText('timeout'), ctx.failureText('offline'), locale);
  }
});
