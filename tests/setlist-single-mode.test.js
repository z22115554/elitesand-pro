'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const schema = require('../public/js/setlist-style-schema');
const { createAppState, SETLIST_IDLE_LAYOUTS } = require('../server/state/app-state');
const registerSetlistHandlers = require('../server/routes/handlers/setlist');

const GENERAL_16 = [
  'classic', 'cards', 'simple', 'round', 'minimal-board',
  'signal', 'flap', 'film', 'billboard',
  'terminal', 'index', 'pager',
  'label', 'note', 'glow', 'haunt',
];

test('schema: displayMode defaults to full, validates full/single, and persists per template', () => {
  const field = schema.FIELD_BY_KEY.displayMode;
  assert.ok(field, 'displayMode field must exist in SetlistStyleSchema');
  assert.equal(field.type, 'enum');
  assert.equal(field.default, 'full');
  assert.deepEqual(field.values, ['full', 'single']);
  assert.equal(field.domId, 'sls-display-mode');
  assert.equal(field.needsRerender, true);

  const defaults = schema.getDefaultStyle();
  assert.equal(defaults.displayMode, 'full');

  const target = { ...defaults };
  schema.validateAndApply({ displayMode: 'single' }, target);
  assert.equal(target.displayMode, 'single');
  schema.validateAndApply({ displayMode: 'invalid-mode' }, target);
  assert.equal(target.displayMode, 'single', 'invalid enum value must be ignored');
  schema.validateAndApply({ displayMode: 'full' }, target);
  assert.equal(target.displayMode, 'full');
});

test('server: setlist:style stores displayMode per template and setlist:idle-layout accepts same', () => {
  assert.ok(SETLIST_IDLE_LAYOUTS.includes('same'), 'SETLIST_IDLE_LAYOUTS must include same');
  for (const layout of GENERAL_16) {
    assert.ok(SETLIST_IDLE_LAYOUTS.includes(layout), `${layout} must be selectable as idle layout`);
  }

  const emitted = [];
  const io = { emit: (...args) => emitted.push(args) };
  const ctx = createAppState(io);
  const events = new Map();
  ctx.persistState = (cb) => { if (typeof cb === 'function') cb({ ok: true }); };
  registerSetlistHandlers(io, { on: (ev, fn) => events.set(ev, fn) }, ctx);

  const setStyle = events.get('setlist:style');
  const setIdle = events.get('setlist:idle-layout');

  // Set glow -> single while classic remains full
  setStyle({ target: 'glow', displayMode: 'single' }, (res) => assert.equal(res.ok, true));
  const payload = ctx.setlistPayload();
  assert.equal(payload.styles.glow.displayMode, 'single');
  assert.equal(payload.styles.classic.displayMode, 'full');

  // Same-template full list return option
  setIdle('same', (res) => assert.equal(res.ok, true));
  assert.equal(ctx.setlistPayload().idleLayout, 'same');

  // Another general template as idle layout
  setIdle('classic', (res) => assert.equal(res.ok, true));
  assert.equal(ctx.setlistPayload().idleLayout, 'classic');

  // Still rejects invalid or paused scene layouts
  for (const bad of ['now-playing', 'timeline', 'diagonal', 'constellation', 'unknown']) {
    setIdle(bad, (res) => assert.equal(res.ok, false));
  }
  assert.equal(ctx.setlistPayload().idleLayout, 'classic');

  // Reset to standby (null)
  setIdle(null, (res) => assert.equal(res.ok, true));
  assert.equal(ctx.setlistPayload().idleLayout, null);
});

test('setlist.js & setlist.css: all 16 general templates support single mode, 5 animation groups, entryId identity, and reduced motion', () => {
  const js = read('public/js/setlist.js');
  const css = read('public/css/setlist.css');

  for (const layout of GENERAL_16) {
    assert.ok(js.includes(`'${layout}'`) || js.includes(`${layout}:`), `${layout} must be registered in setlist.js`);
  }
  assert.ok(js.includes('const SINGLE_MODE_CAPABLE = new Set(['), 'SINGLE_MODE_CAPABLE set must exist');
  assert.ok(js.includes('const SINGLE_ANIM_GROUP = Object.freeze({'), 'SINGLE_ANIM_GROUP map must exist');
  assert.ok(js.includes('currentTrackEntryId') && js.includes('trackKey: currentTrackKey'), 'normalize must track entryId/playlistEntryId for duplicate song transitions');
  assert.ok(js.includes('const SINGLE_LEAVE_MS =') && js.includes('rootEl.querySelectorAll(\':scope > .sl-single-ghost\').forEach((g) => g.remove())'), 'rapid skip must cap leaving ghost to at most one');
  assert.ok(js.includes('stripCloneIds(ghost)'), 'leaving ghost clone must strip duplicate DOM ids');
  assert.ok(js.includes('nextSingle = false;'), 'idle branch must force full list mode even if idle template prefers single');

  for (const group of ['fade-up', 'slide-h', 'slide-v', 'step', 'card-glow']) {
    assert.ok(css.includes(`html[data-sl-single-anim="${group}"] #setlist-root > .sl-single-enter`), `CSS enter rule for ${group}`);
    assert.ok(css.includes(`html[data-sl-single-anim="${group}"] #setlist-root > .sl-single-ghost.is-leaving`), `CSS leave rule for ${group}`);
  }
  assert.ok(css.includes('html[data-sl-single-anim] #setlist-root > .sl-single-enter { animation: none !important; }'), 'prefers-reduced-motion must disable single mode transition');
});

test('panel UI, NEW badge, and 5-locale i18n contracts are complete with zero emoji', () => {
  const html = read('public/index.html');
  const badges = read('public/js/new-badges.js');
  const i18n = read('public/js/i18n.js');

  assert.ok(html.includes('id="sls-display-mode"'), 'display mode select in index.html');
  assert.ok(html.includes('data-new-feature="setlist-single-mode"'), 'NEW badge attribute in index.html');
  assert.ok(html.includes('value="same" data-i18n="settings.setlist.idleLayoutSameFull"'), 'same-template full list option in idle layout select');
  assert.ok(read('public/js/output-slim.js').includes("fieldOf('sls-display-mode')"), 'output-slim.js must surface sls-display-mode in quick settings');
  assert.ok(badges.includes("'setlist-single-mode':"), 'setlist-single-mode registered in new-badges.js');

  const keys = [
    'settings.setlist.displayMode',
    'settings.setlist.displayModeFull',
    'settings.setlist.displayModeSingle',
    'settings.setlist.idleLayoutTemplateStandby',
    'settings.setlist.idleLayoutSameFull',
    'templatePreview.setlistToggle',
  ];
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const key of keys) {
    const lineMatch = i18n.match(new RegExp(`'${key.replace(/\./g, '\\.')}':\\s*\\[([^\\]]+)\\]`));
    assert.ok(lineMatch, `i18n key ${key} must exist`);
    assert.equal(emoji.test(lineMatch[1]), false, `i18n key ${key} must not contain emoji`);
  }
});

test('setlist & lyrics pickers: always expanded, persisted collapse state, and 17 static WebP setlist previews', () => {
  const slim = read('public/js/output-slim.js');
  const previewsJs = read('public/js/template-picker-previews.js');
  const badges = read('public/js/new-badges.js');

  assert.equal(slim.includes('collapsibleGallery'), false, 'output-slim.js must keep both galleries always expanded');
  assert.ok(slim.includes('elitesand:oslim-open:') && slim.includes('persistDetails') && slim.includes('persistIntentAccordion'),
    'output-slim.js must persist collapse/expand state for both lyrics and setlist settings');
  assert.ok(previewsJs.includes('initSetlistPreviews') && previewsJs.includes('elitesand.setlistPreviews') && previewsJs.includes('elitesand:oslim-open:lyrics:about'),
    'template-picker-previews.js must enhance setlist previews and persist toggle/about state');
  assert.ok(badges.includes("'setlist-previews':"), 'setlist-previews NEW badge must be registered');

  const dir = path.join(ROOT, 'public', 'assets', 'setlist-previews');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const all17 = [...GENERAL_16, 'now-playing'];
  let totalBytes = 0;
  for (const id of all17) {
    assert.ok(manifest.items[id], `setlist preview missing from manifest: ${id}`);
    const buf = fs.readFileSync(path.join(dir, `${id}.webp`));
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${id}.webp must be RIFF`);
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP', `${id}.webp must be WEBP`);
    totalBytes += buf.length;
  }
  assert.ok(totalBytes < 512 * 1024, `17 setlist previews should stay compact (<512KB), got ${totalBytes}`);
});
