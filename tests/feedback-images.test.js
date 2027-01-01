'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildReport } = require('../server/services/feedback-report');
const { validScreenshots } = require('../server/services/feedback-images');
const { createFeedbackPreviewStore } = require('../server/services/feedback-preview-store');
const client = require('../server/services/feedback-client');
const config = require('../server/utils/load-config');

const webp = 'UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoEAAQAAUAmJaACdLoB+AADsAD+8JCj/4cp8OU+HKf8OU/9QZ8tD5aH63AAAA==';
const form = { schemaVersion: 2, type: 'obs', title: 'Preview screenshots', description: 'Synthetic attachment feedback',
  steps: 'Add a screenshot', actual: 'Synthetic result', includeDiagnostics: false, attachments: [webp] };

test('attachment consent and private retention are disclosed in both languages after the 2.6 agreement', () => {
  const text = fs.readFileSync(path.join(__dirname, '../EULA.txt'), 'utf8').replace(/\s+/g, ' ');
  const [, major, minor] = text.match(/Version: (\d+)\.(\d+)\.\d+/) || [];
  assert.ok(Number(major) > 2 || (Number(major) === 2 && Number(minor) >= 7));
  for (const disclosure of [
    '另行勾選同意', '圖片內容不會自動遮蔽', '30 天後到期', '下載圖片處理問題',
    'separately approve', 'Images are not automatically redacted', '30-day expiration', 'download them by report ID',
  ]) assert.ok(text.includes(disclosure), disclosure);
});

test('image previews validate normalized WebP independent of diagnostics, no original file data or paths', () => {
  const copy = { ...form, filename: 'private-filename.jpg' };
  const built = buildReport(copy);
  assert.equal(built.ok, true);
  assert.equal(built.report.schemaVersion, 2);
  assert.equal(built.report.attachments.length, 1);
  assert.equal(built.plainText.includes(webp), false);
  assert.equal(JSON.stringify(built).includes(copy.filename), false);
  const store = createFeedbackPreviewStore({ newId: () => 'preview' });
  const id = store.save('local', built.report);
  built.report.attachments[0] = 'changed';
  assert.deepEqual(store.get('local', id).attachments, [webp]);
  assert.equal(store.get('different', id), null);
});

test('report schema rejects extra fields in image entries, non-images, invalid sizes and attachments on v1', () => {
  assert.equal(validScreenshots([webp, webp, webp]), true);
  for (const value of [undefined, [], [webp + '\n'], ['invalid'], ['A'.repeat(500000)], [webp, webp, webp, webp],
    [{ data: webp, name: 'photo.webp' }]]) {
    assert.equal(buildReport({ ...form, attachments: value }).ok, false);
  }
  assert.equal(buildReport({ ...form, schemaVersion: 1 }).ok, false);
  assert.equal(buildReport({ ...form, schemaVersion: 1, attachments: undefined }).ok, true);
  for (const [offset, value] of [[8, 0], [16, 0], [20, 1], [23, 0], [26, 0], [28, 4096]]) {
    const bytes = Buffer.from(webp, 'base64');
    bytes.writeUInt16LE(value, offset);
    assert.equal(validScreenshots([bytes.toString('base64')]), false);
  }
});

test('v2 delivery requires an explicit receipt for every image, never falls back silently to v1', async t => {
  const saved = { feedbackEnabled: config.feedbackEnabled, feedbackEndpoint: config.feedbackEndpoint };
  t.after(() => Object.assign(config, saved));
  Object.assign(config, { feedbackEnabled: true, feedbackEndpoint: 'http://127.0.0.1:8080/api/v1/reports' });
  const report = buildReport(form).report;
  const calls = [];
  function send(item, reply, status = 200) {
    return client.submitReport(item, 'demo-id', {
      fetchImpl: async (url, init) => {
        calls.push({ url, data: JSON.parse(init.body) });
        assert.equal(init.redirect, 'error');
        return { status, ok: status === 200, json: async () => reply };
      },
    });
  }
  const receipt = { success: true, reportId: 'demo' };
  assert.equal((await send(report, null, 404)).code, 'ATTACHMENTS_UNAVAILABLE');
  assert.equal((await send(report, receipt)).code, 'ATTACHMENTS_UNAVAILABLE');
  assert.equal((await send(report, { ...receipt, imageCount: 1 })).ok, true);
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call.url, 'http://127.0.0.1:8080/api/v2/reports');
    assert.deepEqual(call.data.attachments, [webp]);
    assert.equal(call.data.schemaVersion, 2);
  }
  assert.equal((await send(buildReport({ ...form, schemaVersion: 1, attachments: undefined }).report, receipt)).ok, true);
  assert.equal(calls[3].url, config.feedbackEndpoint);
  assert.equal('attachments' in calls[3].data, false);
});

test('panel previews only the encoded image, requires explicit consent and clears it after edits', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1',
}, async t => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ executablePath: process.env.ELITESAND_TEST_BROWSER || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const modal = html.slice(html.indexOf('<div id="feedback-modal"'), html.indexOf('<div id="announcement-critical-modal"'));
  const sends = [], previews = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const request = route.request(), target = new URL(request.url()).pathname;
    if (target === '/') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><div id="feedback-card"></div><div id="help-modal"><button id="feedback-launch-btn">open</button></div>' + modal });
    if (target === '/api/feedback/status') return route.fulfill({ json: { enabled: true } });
    if (target === '/api/feedback/preview') {
      const input = request.postDataJSON();
      previews.push(input);
      return route.fulfill({ json: { ok: true, previewId: 'test-' + previews.length, canSubmit: true, preview: 'Report',
        byteLength: 6, attachments: input.attachments } });
    }
    if (target === '/api/feedback/submit') {
      sends.push(request.postDataJSON());
      return route.fulfill({ json: { ok: true, reportId: 'ok' } });
    }
    return route.abort();
  });
  await page.goto('http://127.0.0.1:31200/');
  for (const name of ['i18n', 'pin-auth', 'feedback-images', 'app-feedback']) {
    await page.addScriptTag({ path: path.join(root, 'js', name + '.js') });
  }
  const ui = key => page.locator('#feedback-' + key);
  await ui('launch-btn').click();
  assert.equal(await page.locator('#help-modal').isVisible(), false);
  await ui('modal-close').click();
  await page.locator('#help-modal').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'feedback-launch-btn');
  await ui('launch-btn').click();
  await ui('title').fill('Synthetic image report');
  await ui('image-files').setInputFiles({ name: 'do-not-send.webp', mimeType: 'image/webp', buffer: Buffer.from(webp, 'base64') });
  await ui('images').locator('img').waitFor();
  await ui('preview-btn').click();
  await ui('image-preview').locator('img').waitFor();
  assert.equal(await ui('submit-btn').isDisabled(), true);
  assert.equal(sends.length, 0);
  assert.ok(validScreenshots(previews[0].attachments));
  assert.ok(!JSON.stringify(previews[0]).includes('do-not-send.webp'));
  assert.equal(await page.evaluate(() => localStorage.getItem('elitesand-feedback-draft-v1').includes('UklGR')), false);
  await ui('image-consent').check();
  await ui('title').fill('Edited description');
  assert.equal(await ui('submit-btn').isVisible(), false);
  await ui('preview-btn').click();
  await ui('image-preview').locator('img').waitFor();
  assert.equal(await ui('image-consent').isChecked(), false);
  await ui('image-consent').check();
  await ui('submit-btn').click();
  await ui('submit-btn').waitFor({ state: 'hidden' });
  assert.deepEqual(sends, [{ previewId: 'test-2', confirmImages: true }]);
  assert.equal(await ui('images').locator('img').count(), 0);
  assert.deepEqual(errors, []);
});
