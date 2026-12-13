'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
global.window = global.window || {};
const I18n = require('../public/js/i18n.js');
const { ERRORS } = require('../electron/ai-storage-i18n');

function catalog() {
  const entries = I18n.catalogs || {};
  return entries;
}

test('every aiStorage string exists in all five languages, plain words, no emoji or product names', () => {
  const source = read('public/js/i18n.js');
  const keys = [...source.matchAll(/'(aiStorage\.[A-Za-z0-9_.-]+)':/g)].map((m) => m[1]);
  assert.ok(keys.length > 100, 'strings found');
  assert.equal(new Set(keys).size, keys.length, 'no duplicate keys');
  for (const key of keys) {
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
      I18n.setLocale?.(locale, { persist: false, updateQuery: false });
      const text = I18n.t(key);
      assert.ok(text && text !== key, `${key} ${locale}`);
      assert.ok(!/\p{Extended_Pictographic}/u.test(text), `${key} ${locale}: emoji`);
      assert.ok(!/OBS|Streamlabs|XSplit/.test(text), `${key} ${locale}: product name`);
      // Technical words only in the secondary "technical detail" lines.
      if (!key.startsWith('aiStorage.reason.')) assert.ok(!/ACL|NTFS|junction|SHA-256|AppData/i.test(text), `${key} ${locale}: ${text}`);
    }
  }
  I18n.setLocale?.('zh-TW', { persist: false, updateQuery: false });
  assert.ok(catalog());
});

test('panel error texts are the same as the native dialog texts', () => {
  for (const [code, values] of Object.entries(ERRORS)) {
    ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'].forEach((locale, i) => {
      I18n.setLocale?.(locale, { persist: false, updateQuery: false });
      assert.equal(I18n.t(`aiStorage.error.${code}`), values[i], `${code} ${locale}`);
    });
  }
  I18n.setLocale?.('zh-TW', { persist: false, updateQuery: false });
});

test('approved zh-TW wording for the hint, the in-panel confirm and the queued state', () => {
  I18n.setLocale?.('zh-TW', { persist: false, updateQuery: false });
  assert.equal(I18n.t('aiStorage.hint'), '搬移需要重新啟動聲嶼，過程中會大量讀寫硬碟，請避開直播時段。');
  assert.equal(I18n.t('aiStorage.confirm.body.move'), '搬移 AI 元件需要重新啟動聲嶼，大約需要幾分鐘，這段時間無法播放歌曲。如果正在直播，請等下播後再進行。');
  assert.equal(I18n.t('aiStorage.confirm.live'), '目前正在播放或直播中，重新啟動會中斷伴奏。');
  assert.equal(I18n.t('aiStorage.confirm.now.move'), '立即重新啟動並搬移');
  assert.equal(I18n.t('aiStorage.confirm.later.move'), '下次開啟時再搬');
  assert.equal(I18n.t('aiStorage.pending.move'), '已排定搬移，下次開啟聲嶼時會先問你再開始。');
});

test('panel code uses the in-panel confirm, CSS classes and existing components only', () => {
  for (const file of ['public/js/ai-storage-client.js', 'public/js/section-analysis-client.js', 'public/js/ai-separation-client.js', 'public/js/align-model-client.js']) {
    const text = read(file);
    assert.ok(!/window\.confirm|window\.alert|window\.prompt|[^.\w]confirm\(|[^.\w]alert\(/.test(text), `${file}: native dialog`);
    // CSS custom properties for progress bars are the existing pattern; fixed inline styles are not.
    assert.ok(!/\.style\.(?!setProperty\('--)|style=/.test(text), `${file}: inline style`);
  }
  const client = read('public/js/ai-storage-client.js');
  assert.ok(client.includes('PanelConfirm?.choose') && client.includes('PanelConfirm?.request'));
  assert.ok(client.includes("byId('session-status')") && client.includes("byId('audio-player')"), 'reuses existing playing/live state');
  // The pitch-shift chain does not play through <audio>: the panel's own playing flag decides.
  const playing = client.slice(client.indexOf('function playingOrLive()'), client.indexOf('function button('));
  // The confirmation already says the restart interrupts playback: no extra warning line.
  assert.ok(!client.includes("t('aiStorage.confirm.live')"), 'no separate playing warning');
  assert.ok(playing.indexOf('AppShared?.isPlaying') > 0 && playing.indexOf('AppShared?.isPlaying') < playing.indexOf("byId('audio-player')"), 'AppShared.isPlaying() before the <audio> fallback');
  const html = read('public/index.html');
  const card = html.slice(html.indexOf('id="ai-storage-card"'), html.indexOf('id="app-update-card"'));
  assert.ok(!card.includes('style='), 'no inline styles in the card');
  assert.ok(card.includes('class="eyebrow"') && card.includes('<span data-i18n="aiStorage.title">'), 'title in a span so the settings help button survives translation');
  assert.ok(card.includes('details class="collapse"'), 'rare and destructive actions grouped in the shared collapse');
  assert.ok(card.includes('btn btn-sm btn-ghost btn-danger'), 'destructive buttons use the existing danger style');
  assert.ok(card.includes(' hidden>'), 'hidden until the desktop bridge reports it');
  const slim = read('public/js/settings-slim.js');
  assert.ok(/'ytdlp-card', 'ai-storage-card', 'app-update-card'/.test(slim), 'listed next to the download tools card');
  const confirm = read('public/js/danger-confirm.js');
  assert.ok(confirm.includes('window.PanelConfirm = { request: requestSimple, choose }'));
  const css = read('public/css/panel.css');
  assert.ok(css.includes('.ai-storage-path { overflow-wrap: anywhere; }'));
  assert.ok(/\.danger-confirm-warning \{[^}]*var\(--warning\)/.test(css), 'existing colour token');
});

test('three-choice confirm resolves primary, alternate or nothing and shows the warning above the buttons', async () => {
  class El {
    constructor(id) { this.id = id; this.hidden = true; this.textContent = ''; this.value = ''; this.disabled = false; this.listeners = {}; this.classList = { toggle() {}, remove() {} }; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    focus() {}
    click() { this.listeners.click?.({ target: this }); }
  }
  const ids = ['danger-confirm-modal', 'danger-confirm-title', 'danger-confirm-summary', 'danger-confirm-impact', 'danger-confirm-phrase', 'danger-confirm-input', 'danger-confirm-input-field', 'danger-confirm-cancel', 'danger-confirm-submit', 'danger-confirm-alternate', 'danger-confirm-warning'];
  const els = Object.fromEntries(ids.map((id) => [id, new El(id)]));
  const saved = { window: global.window, document: global.document, raf: global.requestAnimationFrame };
  global.window = { I18n: { t: (k) => k, translate: (v) => v } };
  global.document = { getElementById: (id) => els[id], activeElement: null, contains: () => false, addEventListener() {} };
  global.requestAnimationFrame = (fn) => fn();
  try {
    const src = read('public/js/danger-confirm.js');
    new Function('window', 'document', 'requestAnimationFrame', src)(global.window, global.document, global.requestAnimationFrame);
    const { choose } = global.window.PanelConfirm;
    let p = choose({ title: 't', summary: 's', impact: 'i', confirmLabel: 'now', alternateLabel: 'later', warning: 'live!' });
    assert.equal(els['danger-confirm-warning'].hidden, false);
    assert.equal(els['danger-confirm-warning'].textContent, 'live!');
    assert.equal(els['danger-confirm-alternate'].textContent, 'later');
    els['danger-confirm-alternate'].click();
    assert.equal(await p, 'alternate');
    assert.equal(els['danger-confirm-warning'].hidden, true, 'reset after closing');
    p = choose({ confirmLabel: 'now', alternateLabel: 'later' });
    assert.equal(els['danger-confirm-warning'].hidden, true, 'no warning when not playing or live');
    els['danger-confirm-submit'].click();
    assert.equal(await p, 'primary');
    p = choose({ confirmLabel: 'now', alternateLabel: 'later' });
    els['danger-confirm-cancel'].click();
    assert.equal(await p, null);
    p = global.window.PanelConfirm.request({ title: 'x' });
    assert.equal(els['danger-confirm-alternate'].hidden, true, 'ordinary confirms keep two buttons');
    els['danger-confirm-submit'].click();
    assert.equal(await p, true);
  } finally {
    global.window = saved.window; global.document = saved.document; global.requestAnimationFrame = saved.raf;
  }
});

test('whats-new and NEW badge entries exist for the card', () => {
  const data = require('../public/js/whats-new-data.js');
  const item = [...data.UNRELEASED, ...data.RELEASES.flatMap((r) => r.items)].find((entry) => entry.feature === 'ai-storage');
  assert.ok(item && item.title.length === 5 && item.desc.length === 5);
  assert.ok(item.desc.every((text) => !/OBS|Streamlabs|\p{Extended_Pictographic}/u.test(text)));
  assert.ok(/'ai-storage': '\d{4}-\d{2}-\d{2}', \/\/ /.test(read('public/js/new-badges.js')));
  assert.ok(read('public/index.html').includes('data-new-feature="ai-storage"'));
});

test('first download: change the location, then "restart and download" continues by itself after the restart', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const client = read('public/js/ai-storage-client.js');
  const first = client.slice(client.indexOf('function attachFirstLocation('), client.indexOf('window.AiStorageFirstLocation'));
  assert.ok(first.indexOf("localStorage.setItem(DOWNLOAD_AFTER_RESTART") > 0 && first.indexOf("localStorage.setItem(DOWNLOAD_AFTER_RESTART") < first.indexOf("ipc('restart'"), 'note written before the restart');
  assert.ok(first.includes("ipc('choose-first'") && first.includes('onChanged?.({ restartAndDownload, directory: result.chosen || null })'), 'the dialog hears about the change');
  const sep = read('public/js/ai-separation-client.js');
  const resume = sep.slice(sep.indexOf('function resumeDownloadAfterRestart()'), sep.indexOf('window.AiSeparation = Object.freeze'));
  assert.ok(resume.indexOf('localStorage.removeItem(KEY)') > 0 && resume.indexOf('localStorage.removeItem(KEY)') < resume.indexOf('ensureReady()'), 'note removed before anything starts (never downloads twice)');
  assert.ok(resume.includes('10 * 60 * 1000') && resume.includes("window.ElitesandShell?.aiStorage"), 'expires, desktop only');
  // The main button bottom-right becomes the next step; nothing else competes with it.
  const changed = sep.slice(sep.indexOf('onChanged: ({ restartAndDownload, directory }) => {'), sep.indexOf('} });', sep.indexOf('onChanged: ({ restartAndDownload, directory }) => {')));
  assert.ok(changed.includes("confirm.textContent = t('aiStorage.firstLocation.restartAndDownload')") && changed.includes('confirm.onclick = onRestart;') && changed.includes('await restartAndDownload()'), 'main button becomes restart-and-download');
  assert.ok(first.includes("button(t('aiStorage.change')") && !first.includes("t('aiStorage.firstLocation.restartAndDownload')"), 'the small button stays Change location');
  assert.ok(first.includes('if (state.changed) { try { onChanged?.({ restartAndDownload, directory: state.directory }); }'), 'reopened before the restart: still restart-and-download');
  assert.match(sep, /else if \(autoStartNext\) \{\s*autoStartNext = false;\s*start\(\);/, 'starts by itself after the restart');
});

function firstLocationRestartHarness(ipc) {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const client = read('public/js/ai-storage-client.js');
  const flowStart = client.indexOf('    const restartAndDownload = async () => {');
  const flowEnd = client.indexOf('    const state = anchor._aiFirstLocation;', flowStart);
  const sep = read('public/js/ai-separation-client.js');
  const dialogStart = sep.indexOf('onChanged: ({ restartAndDownload, directory }) => {');
  const dialogEnd = sep.indexOf('} });', dialogStart);
  assert.ok(flowStart >= 0 && flowEnd > flowStart && dialogStart >= 0 && dialogEnd > dialogStart);

  const key = 'vk-ai-download-after-restart';
  const values = new Map();
  const localStorage = {
    getItem: (name) => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: (name) => values.delete(name),
  };
  const errors = [];
  const createFlow = new Function('localStorage', 'ipc', 'locale', 'DOWNLOAD_AFTER_RESTART', 'toast', 'errorText',
    client.slice(flowStart, flowEnd) + '\nreturn restartAndDownload;');
  const restartAndDownload = createFlow(localStorage, ipc, () => 'zh-TW', key,
    (message) => errors.push(message), (code) => 'error:' + code);
  const confirm = {};
  const view = {};
  const createDialog = new Function('confirm', 'storage', 't', 'installModal', 'view', 'installRequest', 'installStatus',
    'return ({' + sep.slice(dialogStart, dialogEnd + 1) + '}).onChanged;');
  createDialog(confirm, {}, (value) => value, view, view, null, null)({ restartAndDownload, directory: null });
  return { confirm, key, values, errors };
}

test('first download: a busy restart clears its note, shows the cause and lets the same button retry', async () => {
  const replies = [{ ok: false, error: 'BUSY' }, { ok: true, restarting: true }];
  const h = firstLocationRestartHarness(async (action) => {
    assert.equal(action, 'restart');
    return replies.shift();
  });
  await h.confirm.onclick();
  assert.equal(h.values.has(h.key), false);
  assert.deepEqual(h.errors, ['error:BUSY']);
  assert.equal(h.confirm.disabled, false);
  await h.confirm.onclick();
  assert.equal(JSON.parse(h.values.get(h.key)).component, 'separation');
  assert.equal(h.confirm.disabled, true);
  assert.equal(replies.length, 0);
});

test('first download: an unconfirmed restart must not leave an automatic download scheduled', async () => {
  const h = firstLocationRestartHarness(async () => { throw Error('mock IPC unavailable'); });
  await h.confirm.onclick();
  assert.equal(h.values.has(h.key), false);
  assert.deepEqual(h.errors, ['error:IO']);
  assert.equal(h.confirm.disabled, false);
});

test('first download: an old failed restart does not delete a newer note or unlock a different button action', async () => {
  let settle;
  const h = firstLocationRestartHarness(() => new Promise((resolve) => { settle = resolve; }));
  const old = h.confirm.onclick();
  assert.equal(h.confirm.disabled, true);
  const newNote = JSON.stringify({ component: 'separation', at: Date.now() + 1 });
  h.values.set(h.key, newNote);
  h.confirm.onclick = () => {};
  settle({ ok: false, error: 'BUSY' });
  await old;
  assert.equal(h.values.get(h.key), newNote);
  assert.equal(h.confirm.disabled, true);
});
