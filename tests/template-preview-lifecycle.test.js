'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/template-picker-previews.js'), 'utf8');

class Node {
  constructor(tag = 'div') {
    this.tag = tag;
    this.parent = null;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.handlers = {};
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name),
    };
    this.currentTime = 0;
    this.plays = this.pauses = 0;
    this.paused = true;
  }
  setAttribute(key, value) { this.attrs[key] = value; }
  getAttribute(key) { return this.attrs[key]; }
  addEventListener(key, callback) { (this.handlers[key] ||= []).push(callback); }
  emit(key) { this.handlers[key]?.forEach((callback) => callback()); }
  insert(node, at) { node.parent = this; this.children.splice(at, 0, node); }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  appendChild(node) { this.insert(node, this.children.length); }
  prepend(node) { this.insert(node, 0); }
  insertBefore(node, sibling) {
    this.insert(node, sibling ? this.children.indexOf(sibling) : this.children.length);
  }
  after(node) { this.parent.insert(node, this.parent.children.indexOf(this) + 1); }
  before(node) { this.parent.insert(node, this.parent.children.indexOf(this)); }
  remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get nextSibling() { return this.parent.children[this.parent.children.indexOf(this) + 1] || null; }
  get nextElementSibling() { return this.nextSibling; }
  contains(node) { return node === this || this.children.some((child) => child.contains(node)); }
  get isConnected() { return !!(this.parent ? this.parent.isConnected : this.root); }
  closest() { return null; }
  querySelector() { return null; }
  querySelectorAll() { return this.children.filter((child) => child.dataset.template); }
  play() {
    this.plays++;
    if (!this.mediaTasks) { this.paused = false; this.emit('playing'); return; }
    if (this.denyNext) {
      this.denyNext = false;
      return Promise.reject(new DOMException('Cannot play', 'NotAllowedError'));
    }
    this.paused = false;
    return new Promise((resolve, reject) => this.pendingPlay.push({ resolve, reject }));
  }
  pause() {
    this.pauses++;
    this.paused = true;
    const pending = this.pendingPlay?.splice(0);
    if (pending?.length) this.mediaTasks.push(() => {
      pending.forEach(({ reject }) => reject(new DOMException('Paused', 'AbortError')));
    });
  }
  readyToPlay() {
    const pending = this.pendingPlay.splice(0);
    this.mediaTasks.push(() => {
      this.emit('playing');
      pending.forEach(({ resolve }) => resolve());
    });
  }
}

function fixture({ deferredPlay = false, denyFirst = false } = {}) {
  const root = new Node();
  root.root = true;
  const picker = new Node();
  root.append(picker);
  const frames = [];
  const targets = new Set();
  const events = new Map();
  let mutation, intersect;
  const document = {
    getElementById: (id) => id === 'template-buttons' ? picker : null,
    createElement(tag) {
      const node = new Node(tag);
      if (deferredPlay && tag === 'video') {
        node.pendingPlay = [];
        node.mediaTasks = [];
        node.denyNext = denyFirst;
      }
      return node;
    },
    addEventListener: (event, fn) => events.set(event, fn),
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(source, {
    document, window, localStorage: { getItem() {} }, performance,
    requestAnimationFrame: (callback) => frames.push(callback),
    IntersectionObserver: class {
      constructor(callback) { intersect = callback; }
      observe(card) { targets.add(card); }
      unobserve(card) { targets.delete(card); }
    },
    MutationObserver: class {
      constructor(callback) { mutation = callback; }
      observe() {}
    },
  });
  const flush = () => { while (frames.length) frames.shift()(); };
  const change = () => { mutation([{ type: 'childList' }]); flush(); };
  const visible = (card) => { intersect([{ target: card, isIntersecting: true }]); flush(); };
  const add = () => {
    const card = new Node('button');
    card.dataset.template = 'classic';
    picker.append(card);
    change();
    return card;
  };
  const video = (card) => card.children[0].children.find((node) => node.tag === 'video');
  const hide = () => {
    document.hidden = true;
    events.get('visibilitychange')(); // No additional animation frame in the background.
  };
  return { add, change, visible, hide, picker, root, targets, video };
}

test('removing or replacing cards stops playback and releases every old observer target', () => {
  const f = fixture();
  for (let i = 0; i < 20; i++) {
    const card = f.add();
    card.emit('pointerenter');
    f.visible(card);
    const video = f.video(card);
    assert.equal(video.plays, 1);
    video.currentTime = 3;
    card.remove();
    f.change();
    assert.equal(video.pauses, 1);
    assert.equal(video.currentTime, 0);
    assert.equal(f.targets.size, 0);
    video.emit('playing'); // delayed native event cannot revive a detached preview
    assert.equal(card.classList.contains('tpl-card--playing'), false);
  }
});

test('moving a card outside the picker then restoring it observes once and reuses its preview', () => {
  const f = fixture();
  const card = f.add();
  card.setAttribute('aria-checked', 'true');
  f.visible(card);
  const video = f.video(card);
  card.remove();
  f.root.append(card);
  f.change();
  assert.equal(card.isConnected, true);
  assert.equal(f.targets.has(card), false);
  assert.equal(video.pauses, 1);
  card.remove();
  f.picker.append(card);
  f.change();
  assert.equal(f.targets.has(card), true);
  assert.equal(video.plays, 1); // must wait for the new intersection
  f.visible(card);
  assert.equal(video.plays, 2);
  assert.equal(f.video(card), video);
  assert.equal(card.children.length, 2);
  assert.equal(card.handlers.pointerenter.length, 1);
});

test('an old pause rejection cannot leave the re-entered preview playing after hide', async () => {
  const f = fixture({ deferredPlay: true });
  const card = f.add();
  card.emit('pointerenter');
  f.visible(card);
  const video = f.video(card);
  assert.equal(video.plays, 1);

  card.emit('pointerleave');
  f.visible(card);
  assert.equal(video.paused, true);
  assert.equal(video.pauses, 1);
  assert.equal(video.mediaTasks.length, 1, 'old pause has queued its play rejection');
  card.emit('pointerenter');
  f.visible(card);
  assert.equal(video.plays, 2);
  assert.equal(video.paused, false);

  // The browser changes paused synchronously, then dispatches the media tasks in order:
  // first the interrupted older request rejects, then the new request starts playing.
  video.readyToPlay();
  video.mediaTasks.shift()();
  await Promise.resolve();
  video.mediaTasks.shift()();
  const visibleBeforeHide = card.classList.contains('tpl-card--playing');
  f.hide();
  assert.equal(video.paused, true, 'the new playback must stop without a background animation frame');
  assert.equal(video.pauses, 2);
  assert.equal(visibleBeforeHide, true);
  assert.equal(card.classList.contains('tpl-card--playing'), false);
});

test('current rejection permits a later preview and hide pauses that playback normally', async () => {
  const f = fixture({ deferredPlay: true, denyFirst: true });
  const card = f.add();
  card.emit('pointerenter');
  f.visible(card);
  const video = f.video(card);
  await Promise.resolve();
  assert.equal(video.paused, true);
  assert.equal(card.classList.contains('tpl-card--playing'), false);

  card.emit('pointerleave');
  f.visible(card);
  card.emit('pointerenter');
  f.visible(card);
  assert.equal(video.plays, 2);
  video.readyToPlay();
  video.mediaTasks.shift()();
  assert.equal(card.classList.contains('tpl-card--playing'), true);
  f.hide();
  assert.equal(video.pauses, 1);
  assert.equal(video.paused, true);
});

test('removing a preview with a pending play only retires that card', async () => {
  const f = fixture({ deferredPlay: true });
  const old = f.add();
  old.emit('pointerenter');
  f.visible(old);
  const oldVideo = f.video(old);
  old.remove();
  f.change();
  assert.equal(oldVideo.pauses, 1);
  assert.equal(f.targets.has(old), false);

  const current = f.add();
  current.emit('pointerenter');
  f.visible(current);
  const currentVideo = f.video(current);
  oldVideo.mediaTasks.shift()();
  await Promise.resolve();
  currentVideo.readyToPlay();
  currentVideo.mediaTasks.shift()();
  assert.equal(old.classList.contains('tpl-card--playing'), false);
  assert.equal(current.classList.contains('tpl-card--playing'), true);
  f.hide();
  assert.equal(oldVideo.pauses, 1);
  assert.equal(currentVideo.paused, true);
});

test('tabbed styles expose both preview switches and give native Space priority over playback', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', (request) => request.abort());
  const ids = ['tpl-preview-toggle', 'sl-tpl-preview-toggle'];
  await page.setContent(`
    <button id="test-play">Play</button><div tabindex="0" id="background"></div>
    <aside class="oslim-panel">
      <div class="oslim-toolbar"></div>
      ${ids.map((id) => `<section class="oslim-section"><div class="oslim-section-head">
        <span class="oslim-section-title">Duplicated heading</span>
        <label class="tpl-preview-toggle">Preview <input id="${id}" type="checkbox" checked></label>
      </div></section>`).join('')}
      <section class="oslim-section"><div class="oslim-section-head" id="plain-heading">Other heading</div></section>
    </aside>
  `);
  const publicFile = (rel) => path.resolve(__dirname, '../public', rel);
  await page.addStyleTag({ path: publicFile('css/panel.css') });
  await page.addScriptTag({ path: publicFile('js/hotkeys.js') });
  await page.evaluate(() => {
    window.hotkeyCalls = 0;
    const btnPlay = document.getElementById('test-play');
    btnPlay.addEventListener('click', () => { window.hotkeyCalls++; });
    window.AppShared = { dom: { btnPlay } };
  });
  await page.addScriptTag({ path: publicFile('js/app-hotkeys.js') });
  for (const id of ids) {
    const input = page.locator('#' + id);
    const head = input.locator('xpath=../..');
    assert(await input.isVisible(), id + ' must be visible on the tab');
    assert(!await head.locator('.oslim-section-title').isVisible(), 'do not repeat tab headings');
    await input.focus();
    await page.keyboard.press('Space');
    assert.equal(await input.isChecked(), false, 'Space uses the native control');
  }
  assert.equal(await page.evaluate(() => window.hotkeyCalls), 0);
  assert(!await page.locator('#plain-heading').isVisible());
  await page.locator('#background').focus();
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => window.hotkeyCalls), 1, 'background playback shortcut is unaffected');
  await page.locator('.oslim-panel').evaluate(el => el.classList.add('is-searching'));
  assert(await page.locator('#plain-heading').isVisible());
  assert(await page.locator('.oslim-section-title').first().isVisible(), 'keep search result headings');
});
