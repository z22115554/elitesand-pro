'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {LOCALES, catalogs} = require('../public/js/i18n.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const page = read('public/index.html');
const compact = read('public/js/live-slim.js');
const uploader = read('public/js/app-youtube-import.js');
const cut = (text, start, end) => {
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a !== -1 && b > a, start);
  return text.slice(a, b);
};
const file = (name, lastModified = 1) => ({ name, size: 32, lastModified });
const first = file('synthetic-first.wav');
const second = file('synthetic-second.wav');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(locale='zh-TW') {
  const nativeAttempts = [], requests = [], acks = [], notices = [], progress = [];
  const nodeById = new Map(), byClass = new Map(), documentListeners = new Map();
  const events = [], scrollWrites = [];
  const explicitT = (key, vars) => key === 'liveSlim.uploading' ? catalogs[locale][key].replace(/\{([^}]+)\}/g, (_, k) => String(vars?.[k])) : key;
  function node(tag, id) {
    const listeners = new Map(), classes = new Set();
    let children = [], value = '', markup = '';
    const item = {
      id, tag, hidden: false, disabled: false, dataset: {}, files: [], parent: null,
      classList: {
        add(n) { classes.add(n); },
        remove(n) { classes.delete(n); },
        contains(n) { return classes.has(n); },
      },
      addEventListener(name, fn) { listeners.set(name, [...listeners.get(name) || [], fn]); },
      fire(name, extra = {}) {
        const event = { target: this, preventDefault() {}, stopPropagation() {}, ...extra };
        for (const fn of listeners.get(name) || []) fn(event);
      },
      click() {
        if (this.tag === 'input' && this.id === 'file-input') {
          assert.ok(this.parent, 'the picker trigger resolves the connected input');
          nativeAttempts.push(this);
        } else this.fire('click');
      },
      detach() {
        if (!this.parent) return;
        this.parent.remove(this);
      },
      remove(child) {
        children = children.filter(node => node !== child);
        child.parent = null;
        if (child.id) nodeById.delete(child.id);
      },
      append(...items) { for (const x of items) this.appendChild(x); },
      appendChild(child) {
        child.detach();
        children.push(child);
        child.parent = this;
        if (child.id) nodeById.set(child.id, child);
        return child;
      },
      prepend(child) { this.appendChild(child); },
      focus() { focused = this; },
      setAttribute(k, v) { this[k] = v; },
      insertBefore(child) { return this.appendChild(child); },
      scrollIntoView(arg) { scrollWrites.push([this.className, arg.block]); },
      get innerHTML() { return markup; },
      set innerHTML(html) {
        markup = html;
        for (const c of [...children]) this.remove(c);
        if (html.includes('id="browse-btn"')) this.appendChild(node('button', 'browse-btn'));
        const input = html.match(/<input [^>]+id="file-input"[^>]*>/)?.[0];
        if (input) this.appendChild(inputFrom(input));
      },
      set value(next) { value = next; if (next === '' && tag === 'input') this.files = []; },
      get value() { return value; },
    };
    if (id) nodeById.set(id, item);
    return item;
  }
  function inputFrom(attrs) {
    const picker = node('input', 'file-input');
    assert.match(attrs, /type="file"/);
    picker.accept = attrs.match(/accept="([^"]+)"/)?.[1] || '';
    picker.multiple = /\bmultiple\b/.test(attrs);
    picker.hidden = /\bhidden\b/.test(attrs);
    return picker;
  }
  const tab = node('div', 'tab-local'), dropZone = node('div', 'drop-zone');
  const markup = cut(page, '<div id="tab-local"', '<section class="card playlist-card">');
  const busyRegion = markup.match(/<div id="drop-zone"[^>]*>[\s\S]*?<\/button>([\s\S]*?)<\/div>/);
  assert.ok(busyRegion, 'locate real drag area and its Browse button');
  const inputMarkup = markup.match(/<input id="file-input"[^>]*>/)?.[0];
  assert.ok(inputMarkup);
  const browseBtn = node('button', 'browse-btn'), fileInput = inputFrom(inputMarkup);
  tab.appendChild(dropZone);
  dropZone.appendChild(browseBtn);
  (busyRegion[1].includes(inputMarkup) ? dropZone : tab).appendChild(fileInput);
  const scroll = node('div'), card = node('section', 'music-source-card');
  const url = node('input', 'yt-url'), fetchButton = node('button', 'yt-fetch-btn');
  let folder, focused;
  card.closest = () => null;
  const f = {
    nativeAttempts, requests, acks, notices, progress, events, scrollWrites,
    row() { return { hidden: byClass.get('lslim-upload-row').hidden, text: byClass.get('lslim-upload-label').textContent }; },
    text(count, name) { return explicitT('liveSlim.uploading', {count, name}); },
    replay(event) { ctx.document.dispatchEvent(event); },
    endWithoutIdentity(detail) { ctx.document.dispatchEvent({ type: 'upload:end', detail }); },
    folderClick() { assert.equal(folder.disabled, false); folder.focus(); folder.click(); },
    folderStillFocused() { return focused === folder; },
    legacyBrowseClick() { nodeById.get('browse-btn').click(); },
    activeInput() { return nodeById.get('file-input'); },
    choose(picker, ...files) { picker.files = files; picker.fire('change'); },
    drop(...files) { dropZone.fire('drop', { dataTransfer: { files } }); },
    async api(i, ok = true) {
      const { resolve, files } = requests[i];
      resolve({ ok, json: async () => ok
        ? { success: true, tracks: files.map((f) => ({ id: f.name })) }
        : { success: false, error: 'fixture rejection' } });
      await settle();
    },
    async ack(i, result, transport) { acks[i].cb(result, transport); await settle(); },
    busy() { return dropZone.innerHTML.includes('import.uploading'); },
  };
  const shared = {
    dom: { dropZone, browseBtn, fileInput },
    state: { playlist: [{ id: 'synthetic-active' }], currentTrackIndex: 0 },
    getAudioUploadFailure: () => '',
    showToast: (...args) => notices.push(args),
    playTrack() { assert.fail('an already-selected live song cannot be changed'); },
  };
  const ctx = vm.createContext({
    AppShared: shared, dom: shared.dom, state: shared.state,
    t: key => key, T: explicitT,
    byId: id => nodeById.get(id) || null,
    $(s) { return s === '.playlist-scroll' ? scroll : null; },
    el(tag, klass) { const out = node(tag); if (klass) { out.className = klass; byClass.set(klass, out); } return out; },
    iconBtn() { folder = node('button'); return folder; },
    svg() {}, i18n() {}, looksLikeUrl() { return false; },
    CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
    MutationObserver: class { observe() {} },
    document: {
      getElementById: id => nodeById.get(id) || null,
      querySelectorAll: () => [],
      addEventListener(name, fn) { documentListeners.set(name, [...documentListeners.get(name)||[], fn]); },
      dispatchEvent(event) { events.push(event); progress.push([event.type, Array.from(event.detail?.names || [])]); for (const listener of documentListeners.get(event.type)||[]) listener(event); },
    },
    window: { addEventListener() {} },
    FormData: class { constructor() { this.files = []; } append(k, v) { assert.equal(k, 'files'); this.files.push(v); } },
    PinAuth: { fetchWithPin(route, args) {
      assert.equal(route, '/api/upload'); assert.equal(args.method, 'POST');
      return new Promise(resolve => requests.push({ resolve, files: args.body.files }));
    } },
    SocketClient: { sendWithCallback(event, tracks, cb) {
      assert.equal(event, 'playlist:add'); acks.push({ tracks: Array.from(tracks), cb });
    } },
  });
  const compactAdd = cut(compact, '  function slimAdd(', '  // ═══ 播放清單');
  vm.runInContext([
    cut(uploader, "  dom.browseBtn.addEventListener('click'", '  // YouTube 處理'),
    compactAdd,
    'slimAdd();',
  ].join('\n'), ctx);
  assert.ok(folder, 'the actual toolbar code must create the folder control');
  assert.equal(fileInput.hidden && fileInput.multiple, true);
  return f;
}

test('Live folder invokes an eligible picker again during HTTP upload and while the queue ACK is pending', async () => {
  const f = fixture();
  f.folderClick();
  const original = f.nativeAttempts[0];
  assert.equal(original.accept, 'audio/*');
  f.choose(original, first);
  assert.equal(f.busy(), true);
  f.folderClick(); // user cancels this picker: no change event
  assert.equal(f.nativeAttempts.length, 2);
  assert.equal(f.requests.length, 1);
  await f.api(0);
  assert.equal(f.acks.length, 1);
  f.folderClick();
  assert.equal(f.nativeAttempts.length, 3);
  assert.equal(f.nativeAttempts[2], original);
  f.choose(f.nativeAttempts[2], second);
  assert.equal(f.requests.length, 2);
  await f.api(1);
  await f.ack(1, { ok: true, added: 1 });
  assert.equal(f.busy(), true, 'first upload is still waiting to enter the queue');
  await f.ack(0, { ok: true, added: 1 });
  assert.equal(f.busy(), false);
  assert.equal(f.folderStillFocused(), true, 'status changes make no new focus call');
  assert.deepEqual(f.progress, [
    ['upload:start', [first.name]], ['upload:start', [second.name]],
    ['upload:end', [second.name]], ['upload:end', [first.name]],
  ]);
  assert.deepEqual(f.acks.map(x => x.tracks[0].id), [first.name, second.name]);
});

test('a user choice from the second picker is handled even after the first upload finishes', async () => {
  const f = fixture();
  f.folderClick();
  f.choose(f.nativeAttempts.at(-1), first);
  f.folderClick();
  assert.equal(f.nativeAttempts.length, 2);
  const openedDuringUpload = f.nativeAttempts[1];
  await f.api(0);
  await f.ack(0, null, { code: 'TIMEOUT' });
  assert.equal(f.busy(), false);
  assert.equal(f.activeInput(), openedDuringUpload);
  assert.equal(openedDuringUpload.accept, '.mp3,.flac,.wav,.m4a,.ogg,.aac,.wma');
  f.choose(openedDuringUpload, second);
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.notices, [['import.localPlaylistUnconfirmed', 'warning']]);
  await f.api(1, false);
  assert.equal(f.busy(), false);
  assert.equal(f.acks.length, 1);
});

test('same file drag is not resent and a rejected first upload returns the idle folder for retry', async () => {
  const f = fixture();
  f.folderClick();
  f.choose(f.nativeAttempts[0], first);
  f.drop(first);
  assert.equal(f.requests.length, 1);
  assert.deepEqual(f.notices, [['import.alreadyUploading', 'info']]);
  await f.api(0, false);
  assert.equal(f.busy(), false);
  f.folderClick();
  assert.equal(f.nativeAttempts.length, 2);
  f.choose(f.nativeAttempts[1], first);
  assert.equal(f.requests.length, 2);
  await f.api(1);
  assert.equal(f.acks.length, 1);
  await f.ack(0, { ok: true, added: 1 });
  assert.equal(f.busy(), false);
});

test('legacy Browse still invokes the picker before import and after the busy hint clears', async () => {
  const f = fixture();
  f.legacyBrowseClick();
  assert.equal(f.nativeAttempts.length, 1);
  assert.equal(f.nativeAttempts[0].accept, 'audio/*');
  f.choose(f.nativeAttempts[0], first);
  await f.api(0, false);
  assert.equal(f.busy(), false);
  f.legacyBrowseClick();
  assert.equal(f.nativeAttempts.length, 2);
  assert.equal(f.nativeAttempts[1].accept, '.mp3,.flac,.wav,.m4a,.ogg,.aac,.wma');
  f.choose(f.nativeAttempts[1], second);
  assert.equal(f.requests.length, 2);
  await f.api(1, false);
});

test('visible upload row names still-pending A when its two-file batch finishes after B', async () => {
  for (const locale of LOCALES) {
    const f = fixture(locale), tail = file('synthetic-tail.flac');
    f.folderClick();
    f.choose(f.nativeAttempts.at(-1), first, tail);
    await f.api(0);
    f.folderClick();
    f.choose(f.nativeAttempts.at(-1), second);
    assert.deepEqual(f.row(), {hidden:false, text:f.text(3, first.name)});
    await f.api(1);
    await f.ack(1, {ok:true, added:1});
    assert.equal(f.busy(), true);
    assert.deepEqual(f.acks.map(x=>x.tracks.map(y=>y.id)), [[first.name,tail.name],[second.name]]);
    assert.deepEqual(f.progress.slice(-3), [['upload:start',[first.name,tail.name]],['upload:start',[second.name]],['upload:end',[second.name]]]);
    assert.deepEqual(f.row(), {hidden:false, text:f.text(2, first.name)}, locale);
    await f.ack(0, {ok:true, added:1});
    assert.equal(f.row().hidden, true);
    assert.ok(f.notices.some(([key])=>key.includes('localPlaylistPartlyAdded')));
  }
});
test('early failed B retires its own rows, not A, and no failed files attempt queue insertion', async () => {
  const f=fixture(), tail=file('synthetic-failed-tail.ogg');
  f.drop(first);
  f.drop(second, tail);
  await f.api(1,false);
  assert.equal(f.acks.length,0);
  assert.deepEqual(f.row(), {hidden:false, text:f.text(1, first.name)});
  await f.api(0);
  await f.ack(0,{ok:true,added:1});
  assert.equal(f.row().hidden,true);
});
test('duplicate basename in two distinct batches is not a completion identity', async () => {
  const f=fixture(), again=file(first.name, 999), between=file('synthetic-between.wav');
  f.drop(first);
  f.drop(between);
  f.drop(again);
  assert.equal(f.requests.length,3);
  await f.api(2,false);
  assert.deepEqual(f.row(), {hidden:false, text:f.text(2, first.name)});
  await f.api(0,false);
  assert.deepEqual(f.row(), {hidden:false, text:f.text(1, between.name)});
  await f.api(1,false);
  assert.equal(f.row().hidden,true);
});
test('repeating one settled current batch event cannot remove other pending batches', async () => {
  const f=fixture(), tail=file('synthetic-tail.flac');
  f.drop(first,tail);
  f.drop(second);
  await f.api(1,false);
  f.replay(f.events.find(e=>e.type==='upload:end'));
  assert.deepEqual(f.row(), {hidden:false, text:f.text(2, first.name)});
  await f.api(0,false);
  assert.equal(f.row().hidden,true);
});
test('FIFO terminal order remains the positive control for mounted upload row', async () => {
  const f=fixture();
  f.drop(first); f.drop(second);
  await f.api(0,false);
  assert.deepEqual(f.row(), {hidden:false, text:f.text(1, second.name)});
  assert.equal(f.busy(),true);
  await f.api(1,false);
  assert.equal(f.row().hidden,true);
});

test('an early partially accepted B retires its own batch and retains the existing enqueue warning', async () => {
  const f = fixture(), tail = file('synthetic-partial.flac');
  f.drop(first); f.drop(second, tail);
  await f.api(1);
  await f.ack(0, {ok:true, added:1});
  assert.deepEqual(f.row(), {hidden:false, text:f.text(1, first.name)});
  assert.ok(f.notices.some(([key])=>key.includes('localPlaylistPartlyAdded')));
  assert.deepEqual(f.acks[0].tracks.map(row=>row.id), [second.name,tail.name]);
  await f.api(0,false);
  assert.equal(f.row().hidden,true);
});

test('unknown or missing end identity does not dismiss pending uploads or scroll', async () => {
  const f=fixture();
  f.drop(first);
  const view=f.row(), scrolls=f.scrollWrites.length;
  f.endWithoutIdentity(undefined);
  f.endWithoutIdentity({names:[first.name]});
  assert.deepEqual(f.row(),view);
  assert.equal(f.scrollWrites.length,scrolls);
  assert.equal(f.busy(),true);
  await f.api(0,false);
  assert.equal(f.row().hidden,true);
});
