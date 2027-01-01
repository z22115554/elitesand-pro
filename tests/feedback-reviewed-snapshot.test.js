'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const reportFor = issueBody => ({ schemaVersion: 1, type: 'app-error', issueTitle: 'Demo', issueBody, issueLabels: ['demo'] });

function api(reportBuilder = null) {
  const handlers = new Map(), sent = [];
  let clock = 0, generation = 0;
  const requirePin = {};
  const feedbackClient = { isEnabled: () => true, newRequestId: () => 'preview-' + (++generation),
    submitReport: async (report, id) => { sent.push({ report, id }); return { ok: true, reportId: 1 }; } };
  const context = {
    router: { post: (url, guard, handler) => { assert.equal(guard, requirePin); handlers.set(url, handler); } },
    requirePin, feedbackClient, getClientAddress: req => req.address,
    feedbackReport: reportBuilder || { buildReport(input, { systemCheck }) {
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

test('only confirmed images from the reviewed snapshot may be submitted', async () => {
  const a = api(require('../server/services/feedback-report'));
  const image = 'UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoEAAQAAUAmJaACdLoB+AADsAD+8JCj/4cp8OU+HKf8OU/9QZ8tD5aH63AAAA==';
  const form = { schemaVersion: 2, type: 'obs', title: 'Sample image', description: 'Local feedback test',
    actual: 'Sample result', steps: 'Pick a file', includeDiagnostics: false, attachments: [image] };
  const preview = await a.request('preview', form);
  assert.deepEqual(preview.data.attachments, [image]);
  const payload = { previewId: preview.data.previewId, attachments: ['ignored'] };
  assert.equal((await a.request('submit', payload)).code, 400);
  assert.equal(a.sent.length, 0);
  assert.equal((await a.request('submit', { ...payload, confirmImages: true })).code, 200);
  assert.deepEqual(a.sent[0].report.attachments, [image]);
});

test('editing while the preview is in flight does not enable a stale submit', async () => {
  const src = source('public/js/app-feedback.js').replace(/\r/g, '');
  const dom = { previewBtn: {}, submitBtn: {}, previewPanel: { hidden: true } };
  let release, shown = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const ctx = { dom, images: null, refreshButtons() {}, readForm: () => ({}), collecting: false, canSubmit: false, previewSpoutDiagnostics: null,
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

test('preview tells the user the minimum for short title/description, but not for a missing step', async () => {
  const report = require('../server/services/feedback-report');
  const i18n = require('../public/js/i18n');
  const a = api(report);
  const sample = { schemaVersion: 1, type: 'obs', title: ' 短標題 ', description: ' 測試音訊 ', steps: [], actual: '僅供測試', includeDiagnostics: false };
  const response = await a.request('preview', sample);
  assert.equal(response.code, 400);
  assert.deepEqual(JSON.parse(JSON.stringify(response.data.errors)), [
    { field: 'title', code: 'TOO_SHORT', minLength: 5 },
    { field: 'description', code: 'TOO_SHORT', minLength: 10 },
    { field: 'steps', code: 'TOO_SHORT' },
  ]);
  const dom = { formError: {} };
  const {catalogs} = i18n;
  let lang = 'zh-TW';
  const ctx = { dom, t: (key, vars = {}) => (catalogs[lang][key] || key).replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '') };
  const src = source('public/js/app-feedback.js');
  vm.runInNewContext(src.slice(src.indexOf('  const FIELD_LABEL_KEYS ='), src.indexOf('  function setStatus(')), ctx);
  ctx.showFormError(response.data.errors);
  for (lang of i18n.LOCALES) {
    ctx.renderFormError();
    const [title, desc, steps] = dom.formError.textContent.split('\n');
    assert.ok(title.includes('5') && title.includes(catalogs[lang]['feedback.fieldTitle']));
    assert.ok(desc.includes('10') && desc.includes(catalogs[lang]['feedback.fieldDescription']));
    assert.equal(steps, catalogs[lang]['feedback.errorTooShort'].replace('{field}', catalogs[lang]['feedback.fieldSteps']));
  }
  const good = await a.request('preview', { ...sample, title: '12345', description: '1234567890', steps: ['播放測試音訊'] });
  assert.equal(good.code, 200);
  assert.ok(good.data.previewId);
  assert.equal(a.sent.length, 0, 'validation and preview never submit a report');
});

test('opt-in diagnostics report the classic-script socket status without relying on a window property', async () => {
  const src = source('public/js/app-feedback.js').replace(/\r/g, '');
  const start = src.indexOf('  async function collectClientDiagnostics()');
  const end = src.indexOf('  function ', src.indexOf('  async function attachSpoutDiagnostics(', start) + 4);
  assert.ok(start >= 0 && end > start);
  const diagnostics = src.slice(start, end);
  let connected = true;
  const fixture = prefix => {
    const ctx = {
      navigator: {}, document: { querySelector: () => null }, window: { location: { port: '3000', protocol: 'http:' } },
      actualStatus: () => connected,
    };
    vm.runInNewContext(prefix + diagnostics, ctx);
    return ctx;
  };
  const normal = fixture('const SocketClient = { connected: actualStatus };\n');
  assert.equal(Object.hasOwn(normal.window, 'SocketClient'), false);
  assert.equal((await normal.attachSpoutDiagnostics({ type: 'app-error', includeDiagnostics: true })).clientDiagnostics.socketConnected, true);
  connected = false;
  assert.equal((await normal.attachSpoutDiagnostics({ type: 'app-error', includeDiagnostics: true })).clientDiagnostics.socketConnected, false);
  const missing = fixture('');
  assert.equal((await missing.attachSpoutDiagnostics({ type: 'app-error', includeDiagnostics: true })).clientDiagnostics.socketConnected, null);
  assert.equal(Object.hasOwn(await normal.attachSpoutDiagnostics({ type: 'app-error', includeDiagnostics: false }), 'clientDiagnostics'), false);
});

for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
  for (const failure of ['request rejection', 'HTTP failure', 'unreadable JSON']) {
    test('feedback preview shows its retry message in ' + locale + ' after ' + failure, async () => {
      const fields = new Map(), saved = new Map(), requests = [], copies = [];
      const field = name => {
        if (!fields.has(name)) fields.set(name, {
          hidden: ['form-error', 'modal', 'preview-panel', 'submit-btn'].includes(name),
          value: '', textContent: '', checked: false, classList: { remove() {}, toggle() {} },
          focus() {}, addEventListener(event, cb) { this[event] = cb; },
        });
        return fields.get(name);
      };
      const localStorage = {
        getItem: key => saved.get(key) || null,
        setItem: (key, value) => saved.set(key, value),
        removeItem: key => saved.delete(key),
      };
      const listeners = new Map();
      const window = {
        localStorage,
        addEventListener: (event, cb) => listeners.set(event, cb),
        dispatchEvent: event => listeners.get(event.type)?.(event),
      };
      const CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options?.detail; } };
      // Use the actual i18n resolver, not a stub accepting null keys.
      vm.runInNewContext(source('public/js/i18n.js'), { window, CustomEvent });
      const i18n = window.I18n;
      i18n.setLocale(locale, { persist: false });
      assert.equal(i18n.current(), locale);
      field('help-modal').contains = node => node === field('launch-btn');
      let outcome = failure;
      vm.runInNewContext(source('public/js/app-feedback.js'), {
        window, localStorage,
        document: { getElementById: id => field(id.replace(/^feedback-/, '')), querySelectorAll: () => [], addEventListener() {} },
        navigator: { clipboard: { writeText: async text => copies.push(text) } },
        fetch: async url => { assert.equal(url, '/api/feedback/status'); return { ok: true, json: async () => ({ enabled: false }) }; },
        PinAuth: { fetchWithPin: async (url, options) => {
          assert.equal(url, '/api/feedback/preview');
          assert.equal(options.method, 'POST');
          requests.push(JSON.parse(options.body));
          if (outcome === 'request rejection') throw new Error('synthetic private failure detail');
          if (outcome === 'HTTP failure') return { ok: false, status: 503, json: async () => ({ detail: 'synthetic private failure detail' }) };
          if (outcome === 'unreadable JSON') return { ok: true, json: async () => { throw new SyntaxError('synthetic private failure detail'); } };
          if (outcome === 'invalid form') return { ok: false, status: 422, json: async () => ({ ok: false, errors: [
            { field: 'title', code: 'TOO_SHORT', minLength: 5 },
          ] }) };
          assert.equal(outcome, 'preview');
          return { ok: true, json: async () => ({ ok: true, canSubmit: false, preview: 'Synthetic reviewed text', byteLength: 23 }) };
        } },
      });
      field('launch-btn').click();
      assert.equal(field('help-modal').hidden, true);
      assert.equal(field('modal').hidden, false);
      field('title').value = 'Synthetic title';
      field('title').input();
      field('description').value = 'Synthetic report description';
      field('description').input();
      const before = saved.get('elitesand-feedback-draft-v1');
      assert.ok(before);
      await field('preview-btn').click();
      assert.equal(field('form-error').hidden, false);
      assert.equal(field('form-error').textContent, i18n.t('feedback.previewFailed'));
      assert.equal(field('preview-btn').disabled, false);
      assert.equal(field('preview-panel').hidden, true);
      assert.equal(field('submit-btn').hidden, true);
      assert.equal(saved.get('elitesand-feedback-draft-v1'), before);
      assert.equal(requests.length, 1);
      // A genuine locale change repaints the retained error without submitting or retrying.
      const oldText = field('form-error').textContent;
      i18n.setLocale(locale === 'en' ? 'ja' : 'en', { persist: false });
      assert.notEqual(field('form-error').textContent, oldText);
      assert.equal(field('form-error').textContent, i18n.t('feedback.previewFailed'));
      assert.equal(requests.length, 1);
      outcome = 'invalid form';
      await field('preview-btn').click();
      assert.equal(field('form-error').textContent, i18n.t('feedback.errorMinLength', { field: i18n.t('feedback.fieldTitle'), count: 5 }));
      outcome = 'preview';
      await field('preview-btn').click();
      assert.equal(field('form-error').hidden, true);
      assert.equal(field('preview-panel').hidden, false);
      assert.equal(field('submit-btn').hidden, true);
      assert.equal(field('status').textContent, i18n.t('feedback.relayDisabled'));
      assert.equal(saved.get('elitesand-feedback-draft-v1'), before);
      assert.deepEqual(requests.map(r => [r.title, r.description, r.includeDiagnostics, r.clientDiagnostics]), Array.from({ length: 3 }, () => [
        'Synthetic title', 'Synthetic report description', false, undefined,
      ]));
      field('copy-btn').click();
      assert.deepEqual(copies, ['Synthetic reviewed text']);
    });
  }
}
