const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
function harness() {
  const job = { status: 'active', requestId: 'yt-request-1' };
  let resolve, reject;
  const response = new Promise((a, b) => { resolve = a; reject = b; });
  const context = {
    activeImportJob: job,
    PinAuth: { fetchWithPin: () => response },
    updateJob: (target, fields) => Object.assign(target, fields),
  };
  const start = source.indexOf('  async function cancelImportJob(job)');
  const end = source.indexOf('\n  workCenterList?.addEventListener', start);
  vm.runInNewContext(source.slice(start, end), context);
  return { job, context, resolve, reject, cancel: () => context.cancelImportJob(job) };
}

test('late server rejection cannot turn a completed import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  assert.equal(h.job.status, 'cancelling');
  h.job.status = 'completed';
  h.context.activeImportJob = null;
  h.resolve({ ok: false, json: async () => ({ message: 'No active request' }) });
  await cancellation;
  assert.equal(h.job.status, 'completed');
});

test('a late network error cannot turn a cancelled import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.job.status = 'cancelled';
  h.reject(new Error('offline'));
  await cancellation;
  assert.equal(h.job.status, 'cancelled');
});

test('a rejection is still shown if the same job is waiting for cancellation', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.resolve({ ok: false, json: async () => ({ message: 'Cannot stop yet' }) });
  await cancellation;
  assert.equal(h.job.status, 'active');
  assert.equal(h.job.message, 'Cannot stop yet');
});
