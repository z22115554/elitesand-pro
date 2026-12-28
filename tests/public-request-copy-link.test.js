'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { LOCALES, catalogs } = require('../public/js/i18n');

const read = p => fs.readFileSync(path.join(__dirname, '..', 'public', p), 'utf8');
const source = read('js/app-public-requests.js');
const url = 'https://example.invalid/fixture-link';

function exercise(locale, clipboard, value = url) {
  const notices = [], writes = [];
  let click, selected = 0;
  const share = { value, select() { selected++; } };
  const copy = { addEventListener(type, listener) { assert.equal(type, 'click'); click = listener; } };
  const navigator = clipboard === 'unavailable' ? {} : {
    clipboard: { async writeText(text) {
      writes.push(text);
      if (clipboard === 'reject') throw new Error('synthetic clipboard refusal');
    } },
  };
  const start = source.indexOf("  el('public-request-copy-link')?.addEventListener('click'");
  const end = source.indexOf("  el('public-request-catalog-select')", start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end), {
    navigator, el: id => ({ 'public-request-copy-link': copy, 'public-request-share-url': share })[id],
    AppShared: { showToast: (...args) => notices.push(args) }, t: key => catalogs[locale][key] || key,
  });
  return { writes, notices, copy: async () => {
    await click();
    assert.equal(share.value, value, 'The displayed URL is not modified');
    return selected;
  } };
}

for (const failure of ['unavailable', 'reject']) {
  test(`公開點歌剪貼簿 ${failure}：只選取網址並顯示一次手動複製提示`, async () => {
    for (const locale of LOCALES) {
      const f = exercise(locale, failure);
      assert.equal(await f.copy(), 1);
      assert.deepEqual(f.writes, failure === 'reject' ? [url] : []);
      const text = catalogs[locale]['overlayShow.copyFailed'];
      assert.ok(text && !text.includes(url));
      assert.deepEqual(f.notices, [[text, 'warning']], locale);
    }
  });
}

test('公開點歌複製成功只複製一次，無網址時不送提示', async () => {
  const html = read('index.html');
  assert.match(html, /<input id="public-request-share-url"[^>]*\breadonly>/);
  assert.match(html, /<button id="public-request-copy-link"[^>]*\btype="button"/);
  for (const locale of LOCALES) {
    const ok = exercise(locale, 'success');
    assert.equal(await ok.copy(), 0);
    assert.deepEqual(ok.writes, [url]);
    assert.deepEqual(ok.notices, [[catalogs[locale]['publicRequest.linkCopied'], 'success']]);
  }
  const empty = exercise('zh-TW', 'unavailable', '');
  assert.equal(await empty.copy(), 0);
  assert.deepEqual(empty.writes, []);
  assert.deepEqual(empty.notices, []);
});
