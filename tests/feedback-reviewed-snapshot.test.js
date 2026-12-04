'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const reportFor = issueBody => ({ schemaVersion: 1, type: 'app-error', issueTitle: 'Demo', issueBody, issueLabels: ['demo'] });

function api() {
  const handlers = new Map(), sent = [];
  let clock = 0, generation = 0;
  const requirePin = {};
  const feedbackClient = { isEnabled: () => true, newRequestId: () => 'preview-' + (++generation),
    submitReport: async (report, id) => { sent.push({ report, id }); return { ok: true, reportId: 1 }; } };
  const context = {
    router: { post: (url, guard, handler) => { assert.equal(guard, requirePin); handlers.set(url, handler); } },
    requirePin, feedbackClient, getClientAddress: req => req.address,
    feedbackReport: { buildReport(input, { systemCheck }) {
      const report = reportFor(input.description + ':' + systemCheck.note);
      return { ok: true, report, plainText: report.issueTitle + '\n\n' + report.issueBody, byteLength: 12 };
    } },
    systemCheck: { getSystemCheck: async () => ({ note: clock }) },
    runtimeEvidence: { getSnapshot: () => ({}) }, log: { error() {} },
  };
  try { context.feedbackPreviews = require('../server/services/feedback-preview-store').createFeedbackPreviewStore({ newId: feedbackClient.newRequestId, now: () => clock }); }
  catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  const src = source('server/routes/api/system.js');
  vm.runInNewContext(src.slice(src.indexOf("router.post('/feedback/preview',"), src.indexOf('// 面板載入時用來決定')), context);
  return { sent, advance: ms => { clock += ms; }, request: async (kind, body, address = 'local-test') => {
    const response = { code: 200, headers: {} };
    const res = { set: (k, v) => { response.headers[k] = v; }, json: data => { response.data = data; },
      status: code => { response.code = code; return res; } };
    await handlers.get('/feedback/' + kind)({ body, address }, res);
    return response;
  } };
}

test('previewed title/body are used even when system and form state change and retry uses the same key', async () => {
  const a = api();
  const preview = await a.request('preview', { description: 'shown' });
  a.advance(5000);
  const payload = { previewId: preview.data.previewId, description: 'not in preview' };
  assert.equal((await a.request('submit', payload)).code, 200);
  assert.equal((await a.request('submit', payload)).code, 200);
  assert.equal(a.sent[0].report.issueTitle + '\n\n' + a.sent[0].report.issueBody, preview.data.preview);
  assert.equal(a.sent[0].id, a.sent[1].id);
  assert.equal(preview.headers['Cache-Control'], 'no-store');
});

test('submitting without an active preview asks to generate a new one, not to send different content', async () => {
  const a = api();
  const prev = await a.request('preview', { description: 'first' });
  for (const [id, address] of [[undefined, 'local-test'], [prev.data.previewId, 'other-device']]) {
    const r = await a.request('submit', { previewId: id }, address);
    assert.equal(r.code, 409);
    assert.equal(r.data.code, 'PREVIEW_REQUIRED');
  }
  a.advance(16 * 60 * 1000);
  const expired = await a.request('submit', { previewId: prev.data.previewId });
  assert.equal(expired.data.code, 'PREVIEW_REQUIRED');
  assert.equal(a.sent.length, 0);
});

test('editing while the preview is in flight does not enable a stale submit', async () => {
  const src = source('public/js/app-feedback.js').replace(/\r/g, '');
  const dom = { previewBtn: {}, submitBtn: {}, previewPanel: { hidden: true } };
  let release, shown = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const ctx = { dom, readForm: () => ({}), collecting: false, canSubmit: false, previewSpoutDiagnostics: null,
    previewPracticeDiagnostics: null, renderCollectingLabel() {}, showFormError() {},
    showPreview() { shown++; dom.previewPanel.hidden = false; },
    attachSpoutDiagnostics: async x => x,
    PinAuth: { fetchWithPin: async () => gate },
  };
  const start = src.includes('  function discardPreview()') ? src.indexOf('  function discardPreview()') : src.indexOf('  async function requestPreview()');
  vm.runInNewContext('let previewId = null, formRevision = 0;\n' + src.slice(start, src.indexOf('  const SUBMIT_ERROR_KEYS =', start)), ctx);
  const pending = ctx.requestPreview();
  ctx.discardPreview?.();
  release({ ok: true, json: async () => ({ ok: true, canSubmit: true, previewId: 'old' }) });
  await pending;
  assert.equal(shown, 0);
  assert.equal(dom.previewPanel.hidden, true);
});
