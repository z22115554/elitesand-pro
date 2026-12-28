'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const browserOptions = {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
};

async function openPrompter(t) {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1250, height: 860 }, reducedMotion: 'reduce' });
  const origin = 'http://prompter-note.test';
  const files = new Set(['/prompter.html', '/js/shared-utils.js', '/js/playlist-state.js', '/js/i18n.js',
    '/js/prompter.js', '/css/base.css', '/css/prompter.css']);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!files.has(url.pathname)) return route.fulfill({ status: 204 });
    const contentType = url.pathname.endsWith('.js') ? 'application/javascript' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
    return route.fulfill({ body: fs.readFileSync(path.join(__dirname, '../public', url.pathname)), contentType });
  });
  await page.addInitScript(() => {
    const listeners = new Map();
    window.fire = (name, payload) => listeners.get(name)(payload);
    const byId = {
      A: { songNote: '', lines: [{ time: 1000, text: 'First line', note: 'Initial' }] },
      B: { songNote: 'B: keep this', lines: [{ time: 1000, text: 'First line', note: 'B first' }] },
    };
    window.saves = [];
    window.pendingReads = [];
    window.SocketClient = {
      init() {},
      on(event, handler) { listeners.set(event, handler); },
      send() {},
      sendWithCallback(event, data, callback) {
        if (event === 'song-notes:get') {
          const reply = { ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) };
          if (window.deferReads) window.pendingReads.push((ok = true) => callback(ok ? reply : null));
          else callback(reply);
          return;
        }
        if (event !== 'song-notes:set') return;
        window.saves.push(structuredClone(data));
        if ('lines' in data) byId[data.trackId].lines = structuredClone(data.lines);
        if ('songNote' in data) byId[data.trackId].songNote = data.songNote;
        listeners.get('song-notes:updated')({ trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
        callback({ ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
      },
    };
    window.syncTrack = (id, secondText = 'Second line') => {
      const track = {
        id, entryId: 'entry-' + id, title: id,
        parsedLyrics: [{ time: 1000, text: 'First line' }, { time: 4000, text: secondText }],
      };
      listeners.get('state:sync')({ playlist: [track], currentTrack: track, isPlaying: false, currentTime: 1.2 });
    };
    window.updateNoteFromOtherPanel = () => {
      byId.A.lines = [
        { time: 1000, text: 'First line', note: 'Remote first' },
        { time: 4000, text: 'Second line', note: 'Remote second' },
      ];
      listeners.get('song-notes:updated')({ trackId: 'A', notes: structuredClone(byId.A) });
    };
  });
  await page.goto(origin + '/prompter.html');
  return { page, errors };
}

test('跟唱視圖：暫停點選歌詞後，秒數往返不會讓高亮退回上一句', browserOptions, async (t) => {
  const { page, errors } = await openPrompter(t);
  const results = [];
  for (const [stamp, offset] of [['01:04.02', 0], ['01:04.12', 100], ['01:03.92', -100]]) {
    await page.evaluate(({ stamp, offset }) => {
      const parsedLyrics = window.SharedUtils.parseLrcLyrics('[01:00.00]A\n[' + stamp + ']B\n[01:08.00]C');
      const track = { id: 'A', entryId: 'one', duration: 90, parsedLyrics, offset };
      window.SocketClient.send = (event, data) => { if (event === 'play:seek') window.seek = data; };
      window.seek = null;
      window.fire('state:sync', { playlist: [track], currentTrack: track, isPlaying: false, currentTime: 61 });
    }, { stamp, offset });
    await page.locator('.pt-line-text').nth(1).click();
    results.push(await page.evaluate(() => {
      const active = () => document.querySelector('.pt-line--active .pt-line-text')?.textContent;
      const clicked = active();
      window.fire('play:seek', window.seek.time);
      const echoed = active();
      window.fire('lyrics:sync', { currentTime: window.seek.time - 0.0001 });
      const before = active();
      window.fire('lyrics:sync', { currentTime: window.seek.time });
      return [window.seek, clicked, echoed, before, active()];
    }));
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(results, Array(3).fill([{ trackId: 'A', entryId: 'one', time: 64.02 }, 'B', 'B', 'A', 'B']));
});

test('跟唱視圖：筆記框保持焦點換歌，先讀新歌原文再開放編輯，讀失敗可重試', browserOptions, async (t) => {
  const { page, errors } = await openPrompter(t);
  const note = page.locator('#pt-notes-song');
  const retry = page.locator('#pt-notes-retry');
  await page.evaluate(() => window.syncTrack('A'));
  await note.fill('A draft');
  await page.evaluate(() => { window.deferReads = true; window.syncTrack('B'); });
  assert.equal(await note.isEditable(), false);
  assert.equal(await page.locator('.pt-line-note-add').count(), 0);
  await note.press('x');
  assert.equal(await note.inputValue(), '');
  await page.evaluate(() => window.pendingReads.shift()());
  assert.equal(await note.evaluate(el => el === document.activeElement), true);
  assert.equal(await note.inputValue(), 'B: keep this');
  await note.press('End');
  await page.keyboard.insertText(' + add');
  await note.blur();
  assert.deepEqual(await page.evaluate(() => window.saves), [
    { trackId: 'A', songNote: 'A draft' }, { trackId: 'B', songNote: 'B: keep this + add' },
  ]);

  await page.evaluate(() => {
    window.syncTrack('A');
    window.syncTrack('B');
    window.pendingReads[1](false);
    window.pendingReads[0]();
  });
  assert.equal(await note.isEditable(), false);
  assert.equal(await retry.isVisible(), true);
  assert.equal(await page.locator('.pt-line-note-add').count(), 0);
  await retry.click();
  await page.evaluate(() => window.pendingReads[2]());
  assert.equal(await note.isEditable(), true);
  assert.equal(await note.inputValue(), 'B: keep this + add');
  assert.equal(await page.evaluate(() => window.saves.length), 2);
  assert.deepEqual(await page.locator('.pt-line-note').allTextContents(), ['B first']);
  await page.locator('.pt-line-note-add[data-note-index="1"]').click();
  const added = page.locator('.pt-line-note-input');
  await added.fill('B second');
  await added.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.saves.at(-1)?.lines.map(x => x.note)), ['B first', 'B second']);
  assert.deepEqual(errors, []);
});

test('跟唱視圖：同步同一份歌詞或其他筆記時保留逐句筆記輸入，不覆蓋別句', browserOptions, async (t) => {
  const { page, errors } = await openPrompter(t);
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.syncTrack('A'));

  await page.locator('.pt-line-note[data-note-index="0"]').click();
  const edit = page.locator('.pt-line-note-input');
  await edit.fill('My local draft');
  await edit.evaluate(node => { window.originalEditor = node; node.setSelectionRange(3, 5); });
  await page.evaluate(() => window.updateNoteFromOtherPanel());
  assert.equal(await edit.count(), 1, '同首其他裝置更新時不拆掉正在打字的逐句筆記');
  await page.evaluate(() => window.syncTrack('A'));
  assert.equal(await edit.evaluate(node => node === window.originalEditor && node === document.activeElement), true);
  assert.deepEqual(await edit.evaluate(node => [node.value, node.selectionStart, node.selectionEnd]), ['My local draft', 3, 5]);
  assert.deepEqual(await page.evaluate(() => window.saves), [], '同步不會替使用者提早存檔');
  for (const key of ['Enter', 'Escape']) {
    for (const state of [{ isComposing: true }, { keyCode: 229 }]) {
      assert.equal(await edit.evaluate((node, init) => {
        const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
        return node.dispatchEvent(event) && node === document.activeElement && node.value === 'My local draft';
      }, { key, ...state }), true, '組字選字交給輸入法，不存、不取消、不攔下按鍵');
    }
  }
  assert.deepEqual(await page.evaluate(() => window.saves), []);
  await edit.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.saves), [{
    trackId: 'A', lines: [
      { time: 1000, text: 'First line', note: 'My local draft' },
      { time: 4000, text: 'Second line', note: 'Remote second' },
    ],
  }]);
  assert.deepEqual(await page.locator('.pt-line-note').allTextContents(), ['My local draft', 'Remote second']);

  await page.locator('.pt-line-note[data-note-index="0"]').click();
  await edit.fill('Cancel this draft');
  await edit.press('Escape');
  assert.equal(await page.locator('.pt-line-note[data-note-index="0"]').textContent(), 'My local draft');
  assert.equal(await page.evaluate(() => window.saves.length), 1);

  await page.locator('.pt-line-note[data-note-index="0"]').click();
  await edit.fill('Not for song B');
  await page.evaluate(() => window.syncTrack('B', 'B second line'));
  assert.equal(await edit.count(), 0);
  assert.equal(await page.locator('.pt-line-text').last().innerText(), 'B second line');
  assert.equal(await page.evaluate(() => window.saves.length), 1, '換歌不會把未確認內容送給 B');
  assert.deepEqual(errors, []);
});

for (const trigger of ['track','rerender','new-text','remote','escape','blur','stop']) {
test(`跟唱視圖：未送出的諧音草稿 ${trigger}`, {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 60000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1250, height: 860 }, reducedMotion: 'reduce' });
  const origin = 'http://prompter-note.test';
  const files = new Set(['/prompter.html', '/js/shared-utils.js', '/js/playlist-state.js', '/js/i18n.js',
    '/js/prompter.js', '/css/base.css', '/css/prompter.css']);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!files.has(url.pathname)) return route.fulfill({ status: 204 });
    const contentType = url.pathname.endsWith('.js') ? 'application/javascript' :
      url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
    return route.fulfill({ body: fs.readFileSync(path.join(__dirname, '../public', url.pathname)), contentType });
  });
  await page.addInitScript(() => {
    const listeners = new Map();
    const byId = {
      A: { songNote: '', lines: [{ time: 1000, text: 'First line', note: 'Initial' }] },
      B: { songNote: '', lines: [] },
    };
    window.saves = [];
    window.fire = (name,payload) => listeners.get(name)(payload);
    window.SocketClient = {
      init() {},
      on(event, handler) { listeners.set(event, handler); },
      send(event,data) { if (event==='xieyin:override') window.saves.push(structuredClone(data)); },
      sendWithCallback(event, data, callback) {
        if (event === 'song-notes:get') return callback({ ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
        if (event !== 'song-notes:set') return;
        window.saves.push(structuredClone(data));
        byId[data.trackId] = { ...byId[data.trackId], lines: structuredClone(data.lines) };
        listeners.get('song-notes:updated')({ trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
        callback({ ok: true, trackId: data.trackId, notes: structuredClone(byId[data.trackId]) });
      },
    };
    window.syncTrack = (id, secondText = 'Second line') => {
      const track = {
        id, entryId: 'entry-' + id, title: id,
        parsedLyrics: [{ time: 1000, text: 'First line', xieyin:'First reading' }, { time: 4000, text: secondText, xieyin:'Second reading' }],
      };
      listeners.get('state:sync')({ playlist: [track], currentTrack: track, isPlaying: false, currentTime: 1.2 });
    };
    window.updateNoteFromOtherPanel = () => {
      byId.A.lines = [
        { time: 1000, text: 'First line', note: 'Remote first' },
        { time: 4000, text: 'Second line', note: 'Remote second' },
      ];
      listeners.get('song-notes:updated')({ trackId: 'A', notes: structuredClone(byId.A) });
    };
  });
  await page.goto(origin + '/prompter.html');
  assert.deepEqual(errors, []);
  await page.evaluate(() => window.syncTrack('A'));


  await page.locator('#pt-settings-btn').click();
  if (!await page.locator('#pt-set-xieyin').isChecked()) await page.locator('label.switch:has(#pt-set-xieyin)').click();
  await page.locator('#pt-settings-close').click();
  await page.locator('.pt-line-xieyin').nth(1).click();
  const edit=page.locator('.pt-line-xieyin-input');
  await edit.fill('My reading');
  await edit.evaluate(node => { window.editNode=node; node.setSelectionRange(2,5); });
  if (trigger==='track') await page.evaluate(() => window.fire('play:track',{
    id:'B',entryId:'entry-B',title:'B',autoplay:false,
    parsedLyrics:[{ time:4000,text:'Different song',xieyin:'New reading' }]
  }));
  if (trigger==='stop') await page.evaluate(() => window.fire('play:stop'));
  if (trigger==='remote') await page.evaluate(() => window.fire('xieyin:overridden',{trackId:'A',lineTime:4000,xieyin:'New reading'}));
  if (trigger==='new-text') await page.evaluate(() => window.syncTrack('A','New text'));
  if (trigger==='rerender'||trigger==='escape') {
    await page.evaluate(() => {window.updateNoteFromOtherPanel();window.syncTrack('A')});
    assert.deepEqual(await page.evaluate(() => [editNode.isConnected,document.activeElement===editNode,editNode.value,editNode.selectionStart,editNode.selectionEnd]),[true,true,'My reading',2,5]);
    assert.deepEqual(await page.evaluate(() => window.saves),[]);
    await page.keyboard.press(trigger==='rerender'?'Enter':'Escape');
  }
  if (trigger==='blur') await page.locator('#pt-settings-btn').click();
  assert.equal(await edit.count(),0);
  const saved=await page.evaluate(() => window.saves.map(({trackId,lineTime,xieyin})=>({trackId,lineTime,xieyin})));
  assert.deepEqual(saved,['rerender','blur'].includes(trigger)?[{trackId:'A',lineTime:4000,xieyin:'My reading'}]:[]);
  if (trigger==='track'||trigger==='remote') assert.equal(await page.locator('.pt-line-xieyin').last().textContent(),'New reading');
  assert.deepEqual(errors,[]);
});
}

