'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, readFileSync, symlinkSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const { createChristmasCards, backupLine } = require('../server/services/christmas-cards');
const { registerChristmasCards } = require('../server/routes/handlers/christmas-cards');
const { defaultExportDirectory, exportCard } = require('../server/utils/christmas-card-files');
const { createChristmasCardIpc } = require('../electron/christmas-card-ipc');
const { currentLine } = require('../public/js/christmas-card-lyrics');
const { fitText, svg } = require('../public/js/christmas-card-art');

const date = '2026-12-08';
const start = Date.parse(date + 'T12:00:00Z');
const makeTrack = (id, name) => ({
  id, entryId: id, title: `歌 ${id}`, requestedBy: name ? { name } : null, lyricsType: 'lrc',
  parsedLyrics: [{ time: 100, text: '第一句' }, { time: 1400, text: '副歌很長' }, { time: 2300, text: '短句' }, { time: 3000, text: '副歌很長' }, { time: 3300, text: '短句' }],
});
function fixture(t, tracks = [makeTrack('a', '小雪')], endsAt = start + 30000) {
  const directory = mkdtempSync(path.join(tmpdir(), 'xmas-cards-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let clock = start;
  const pending = new Map();
  const events = [];
  let seq = 0;
  const timers = {
    setTimeout(fn, ms) {
      const id = ++seq;
      pending.set(id, { fn, at: clock + ms });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
  };
  function advance(ms) {
    const target = clock + ms;
    for (;;) {
      const next = [...pending].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > target) break;
      pending.delete(next[0]);
      clock = next[1].at;
      next[1].fn();
    }
    clock = target;
  }
  const session = { startedAt: start, songs: tracks.map((track) => ({
    id: track.id, playlistEntryId: track.entryId, title: track.title, requestedBy: track.requestedBy, christmasLine: backupLine(track),
  })) };
  const options = { directory, endsAt, now: () => clock, timers, publish: (event, state) => events.push({ event, state }) };
  const service = createChristmasCards(options);
  const send = (track = tracks.at(-1), name) => service.send(session, track, { trackId: track.id, entryId: track.entryId, adjustedMs: 1750, name });
  return { directory, session, options, service, send, advance, events };
}

function png(width, height) {
  const bytes = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return 'data:image/png;base64,' + bytes.toString('base64');
}

test('同一份時間軸取目前歌詞，沒歌詞時用歌名', () => {
  const track = makeTrack('a');
  assert.equal(currentLine(track, 1490), '副歌很長');
  assert.equal(currentLine(track, 2550), '短句');
  assert.equal(currentLine({ ...track, parsedLyrics: null }, 1490), track.title);
  assert.equal(backupLine(track), '副歌很長');
  assert.equal(backupLine({ ...track, parsedLyrics: track.parsedLyrics.slice(0, 2) }), '第一句');
  assert.equal(backupLine({ title: '歌名' }), '歌名');
});

test('預設收卡人、改送與無名阻擋，以及等待中的卡按順序出現', (t) => {
  const track = makeTrack('a', '小雪');
  const { service, send, session, advance } = fixture(t, [track]);
  assert.equal(send({ ...track, requestedBy: null }).reason, 'recipient');
  assert.equal(send(track, '  ').reason, 'recipient');
  assert.equal(send().ok, true);
  assert.equal(send(track, 'Mina').ok, true);
  assert.equal(service.overlay().card.card.name, '小雪');
  assert.equal(service.overlay().card.card.line, '副歌很長');
  advance(5999);
  assert.equal(service.overlay().card.card.name, '小雪');
  advance(1);
  assert.equal(service.overlay().card.card.name, 'Mina');
  advance(6000);
  assert.equal(service.overlay().card, null);
  assert.equal(service.snapshot(session).cards.length, 2);
});

test('只補沒收過卡的點歌人，每人一張，編輯、刪除與重開後仍保留', (t) => {
  const tracks = [makeTrack('a', 'Mina'), makeTrack('b', 'Mina'), makeTrack('c', '小雪'), makeTrack('d')];
  const { service, send, session, options } = fixture(t, tracks);
  assert.equal(send(tracks[3], 'ｍｉｎａ').ok, true);
  assert.equal(service.generate(session, () => null).count, 1);
  const [manual, automatic] = service.snapshot(session).cards;
  assert.deepEqual([automatic.name, automatic.number, automatic.line], ['小雪', 3, '副歌很長']);
  assert.equal(service.edit(manual.id, '再唱一句').ok, true);
  const restored = createChristmasCards(options);
  assert.equal(restored.snapshot(session).cards[0].line, '再唱一句');
  restored.edit(automatic.id, null);
  restored.edit(manual.id, null);
  assert.equal(restored.generate(session, () => null).count, 0);
});

test('重簽、停用與清除簽名後仍可讀到舊卡原本的透明 PNG', (t) => {
  const { service, session, send, options } = fixture(t);
  const value = png(600, 180);
  service.setSignature(value);
  assert.equal(service.snapshot(session).signature, value);
  send();
  const [card] = service.snapshot(session).cards;
  assert.equal(createChristmasCards(options).signature(card.signatureId), value);
  service.configure({ style: 'snow', seconds: 6, useSignature: false });
  send();
  assert.equal(service.snapshot(session).cards[1].signatureId, null);
  service.setSignature(null);
  assert.equal(createChristmasCards(options).snapshot(session).signature, null);
  assert.equal(service.signature(card.signatureId), value);
});

test('長字換行並縮字，名字和句子都經過 SVG 跳脫', () => {
  const short = fitText('冬夜', { width: 860, maxLines: 2, maxSize: 90, minSize: 32 });
  const long = fitText('ありがとう한글 Christmas '.repeat(20), { width: 860, maxLines: 2, maxSize: 90, minSize: 32 });
  assert.ok(long.size < short.size && long.lines.length <= 2);
  const image = svg({ style: 'snow', name: '<script>&', line: '你好 <a>&', title: '冬夜', date });
  assert.match(image, /&lt;script&gt;&amp;/);
  assert.match(image, /你好 &lt;a&gt;&amp;/);
  assert.doesNotMatch(image, /<script>|<a>/);
});

test('匯出只用安全檔名，拒絕穿越與符號連結，IPC 只信任本機選取的資料夾', async (t) => {
  const { directory } = fixture(t);
  const id = randomUUID();
  const output = defaultExportDirectory(directory, date);
  const input = { id, date, png: png(1200, 1600) };
  const file = exportCard(output, input);
  assert.equal(file, path.join(output, `christmas-card-${date}-${id}.png`));
  assert.deepEqual(readFileSync(file), Buffer.from(input.png.slice(22), 'base64'));
  assert.throws(() => defaultExportDirectory(directory, '../other'));
  assert.throws(() => exportCard(output, { ...input, id: '../leave' }));
  const outside = path.join(directory, 'elsewhere');
  mkdirSync(outside);
  symlinkSync(outside, path.join(directory, 'christmas-cards', '2026-12-09'), 'junction');
  assert.throws(() => defaultExportDirectory(directory, '2026-12-09'));

  const webContents = { mainFrame: {} };
  const sender = { sender: webContents, senderFrame: webContents.mainFrame };
  let opened;
  const ipc = createChristmasCardIpc({
    window: { webContents }, dataDir: directory,
    dialog: { showOpenDialog: async () => ({ filePaths: [outside] }) },
    shell: { openPath: async (target) => { opened = target; return ''; } },
  });
  assert.equal((await ipc({ ...sender, senderFrame: {} }, 'write', input)).ok, false);
  assert.equal((await ipc(sender, 'write', { ...input, custom: true, folder: outside })).ok, false);
  await ipc(sender, 'choose');
  assert.equal((await ipc(sender, 'write', { ...input, custom: true })).ok, true);
  await ipc(sender, 'open');
  assert.equal(opened, outside);
});

test('截止後即時清掉單卡及卡牆，重連也收不到，卡片仍能匯出', (t) => {
  const { service, send, session, advance, events } = fixture(t, undefined, start + 1000);
  send();
  assert.equal(service.setWall(session, '', true).ok, true);
  assert.equal(service.overlay().wall.cards.length, 1);
  advance(1000);
  assert.deepEqual(service.overlay(), { active: false });
  assert.ok(events.some(({ event }) => event === 'christmas:cards:ended'));
  assert.equal(send().reason, 'ended');
  const [card] = service.snapshot(session).cards;
  assert.equal(service.exportDefault({ id: card.id, png: png(1200, 1600) }).ok, true);
});

test('聖誕卡事件只由控制面板寫入，送出綁定當前播放的清單列', (t) => {
  const track = makeTrack('a', '小雪');
  const { service, session } = fixture(t, [track]);
  const handlers = new Map();
  const ctx = { session, playState: { isPlaying: true, currentTrack: track }, getEffectiveLyrics: () => null };
  const socket = { clientType: 'christmas', on: (event, handler) => handlers.set(event, handler) };
  registerChristmasCards(socket, ctx, service);
  assert.equal(handlers.size, 0);
  socket.clientType = 'controller';
  registerChristmasCards(socket, ctx, service);
  const send = handlers.get('christmas:cards:send');
  send({ trackId: 'a', entryId: 'previous', adjustedMs: 1500 }, (result) => assert.equal(result.ok, false));
  send({ trackId: 'a', entryId: 'a', adjustedMs: 1500 }, (result) => assert.equal(result.state.cards[0].line, '副歌很長'));
  send({ trackId: 'a', entryId: 'a', adjustedMs: 1500, name: '小雪', line: '聖誕快樂！' }, (result) => {
    assert.equal(result.ok, true);
    assert.equal(result.state.cards[1].line, '聖誕快樂！');
    assert.equal(result.state.cards[1].title, '歌 a');
    assert.equal(result.state.cards[1].number, 1);
  });
  ctx.playState.isPlaying = false;
  ctx.playState.currentTrack = null;
  send({ name: 'Mina', line: '不播歌也能送祝福' }, (result) => {
    assert.equal(result.ok, true);
    const card = result.state.cards[2];
    assert.equal(card.name, 'Mina');
    assert.equal(card.line, '不播歌也能送祝福');
    assert.equal(card.title, '');
    assert.equal(card.number, null);
    const rendered = svg(card, { heading: '這句送給', number: '' });
    assert.match(rendered, /不播歌也能送祝福/);
    assert.doesNotMatch(rendered, /2026-12-08\s*·/);
  });
});


test('卡牆頁收到截止訊號立即隱藏，未完成繪製也不會把卡片帶回來', async () => {
  const events = new Map();
  let finishPicture;
  const stage = {
    hidden: true, children: [], classList: { remove() {} },
    replaceChildren(...nodes) { this.children = nodes; },
  };
  const window = { addEventListener() {} };
  const body = { dataset: {} };
  const fakeWindow = {
    window, clearTimeout, cancelAnimationFrame() {},
    // 整個測試只透過截止事件推進，避免建立等候中的真實 timer。
    setTimeout() {},
    document: {
      body, getElementById: () => stage,
      createElement: () => ({ append() {} }),
    },
    I18n: { t: (key) => key },
    SocketClient: { on: (name, handler) => events.set(name, handler), init() {} },
    ChristmasCardArt: { picture: () => new Promise((resolve) => { finishPicture = resolve; }) },
  };
  const source = path.join(__dirname, '../public/js/christmas-card-overlay.js');
  vm.runInNewContext(readFileSync(source, 'utf8'), fakeWindow);
  window.ChristmasCardOverlay.start('cardwall');
  const serverTime = Date.now();
  events.get('christmas:cards:overlay')({
    active: true, serverTime, endsAt: serverTime + 1000,
    wall: { cards: [{ signatureId: null }], signatures: {} },
  });
  assert.equal(body.dataset.activity, 'open');
  events.get('christmas:cards:ended')();
  finishPicture({});
  await Promise.resolve();
  assert.equal(body.dataset.activity, 'hidden');
  assert.equal(stage.hidden, true);
  assert.equal(stage.children.length, 0);
});

test('待簽名儲存或清除確認時，新筆跡不被回覆抹掉', {
  skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000,
}, async (t) => {
  const { chromium } = require('playwright');
  const executablePath = process.env.ELITESAND_TEST_BROWSER;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const origin = 'http://elitesand-signature.test';
  const html = readFileSync(path.join(__dirname, '../public/index.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
  const source = readFileSync(path.join(__dirname, '../public/js/app-christmas-cards.js'), 'utf8');
  async function panel(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    await page.route('**/*', route => route.request().url() === origin + '/'
      ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
    await page.goto(origin);
    await page.evaluate(() => {
      window.fixtureHandlers = {};
      window.fixtureRequests = [];
      window.I18n = { t: key => key, current: () => 'zh-TW' };
      window.AppShared = { state: { playlist: [] }, christmasCardPlayback: () => ({}) };
      window.ChristmasCardArt = null;
      window.SocketClient = {
        on(name, callback) { fixtureHandlers[name] = callback; },
        sendWithCallback(event, data, answer) { fixtureRequests.push({ event, data, answer }); },
      };
      const canvas = document.getElementById('christmas-card-signature');
      for (let node = canvas; node; node = node.parentElement) node.hidden = false;
      Object.assign(canvas.style, { position: 'fixed', top: '4px', left: '4px', width: '600px', height: '180px', zIndex: '999999' });
      window.fixtureState = signature => ({
        active: true, remainingMs: 60000, sessions: [{ id: 'current', date: '2026-12-14' }],
        current: 'current', cards: [], signature, useSignature: true, wall: false, style: 'classic', seconds: 5,
      });
    });
    await page.addScriptTag({ content: source });
    await page.evaluate(async () => {
      fixtureHandlers['connection-change'](true);
      fixtureRequests.at(-1).answer({ ok: true, state: fixtureState(null) });
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    return {
      draw: async x => {
        await page.mouse.move(x + 4, 30);
        await page.mouse.down();
        await page.mouse.move(x + 4, 45);
        await page.mouse.up();
      },
      ink: x => page.evaluate(x => document.getElementById('christmas-card-signature').getContext('2d').getImageData(x, 34, 1, 1).data[3] > 0, x),
      click: id => page.locator('#christmas-card-' + id).evaluate(button => button.click()),
      disabled: id => page.locator('#christmas-card-' + id).isDisabled(),
      count: () => page.evaluate(() => fixtureRequests.filter(r => r.event.endsWith(':signature')).length),
      refreshWithSavedInk: () => page.evaluate(async () => {
        const png = document.createElement('canvas');
        png.width = 600;
        png.height = 180;
        png.getContext('2d').fillRect(10, 10, 20, 20);
        fixtureHandlers['connection-change'](true);
        fixtureRequests.at(-1).answer({ ok: true, state: fixtureState(png.toDataURL('image/png')) });
        await new Promise(resolve => setTimeout(resolve, 0));
      }),
      answer: (mode, index = -1) => page.evaluate(async ({ mode, index }) => {
        const req = fixtureRequests.at(index);
        req.answer(mode === 'failure' ? { ok: false }
          : { ok: true, state: fixtureState(mode === 'useRequest' ? req.data.png : null) });
        await new Promise(resolve => setTimeout(resolve, 0));
      }, { mode, index }),
    };
  }

  await t.test('舊儲存回覆不刪後續新增的簽名，並阻止重複送出', async t => {
    const f = await panel(t);
    await f.draw(30);
    await f.click('sign');
    await f.draw(120);
    assert.equal(await f.ink(120), true);
    const pendingButtons = [await f.disabled('sign'), await f.disabled('clear')];
    await f.click('sign');
    await f.answer('useRequest', 1);
    assert.equal(await f.ink(120), true);
    assert.deepEqual(pendingButtons, [true, true]);
    assert.equal(await f.count(), 1);
    assert.equal(await f.disabled('sign'), false);
    await f.click('sign');
    await f.answer('useRequest');
    assert.equal(await f.count(), 2);
    assert.equal(await f.disabled('sign'), true);
  });

  await t.test('清除確認晚到時仍留新筆跡；手動再次清除可以照常完成', async t => {
    const f = await panel(t);
    await f.draw(30);
    await f.click('sign');
    await f.answer('useRequest');
    await f.click('clear');
    await f.click('redraw');
    await f.draw(140);
    assert.equal(await f.ink(140), true);
    await f.answer('empty');
    assert.equal(await f.ink(140), true);
    assert.equal(await f.disabled('sign'), false);
    await f.click('clear');
    await f.answer('empty');
    assert.equal(await f.ink(140), false);
    assert.equal(await f.disabled('sign'), true);
  });

  await t.test('重連補讀舊簽名不覆蓋仍在編輯的畫布', async t => {
    const f = await panel(t);
    await f.draw(150);
    await f.refreshWithSavedInk();
    assert.equal(await f.ink(150), true);
    assert.equal(await f.disabled('sign'), false);
  });

  await t.test('儲存失敗不清掉畫布，使用者可重試', async t => {
    const f = await panel(t);
    await f.draw(100);
    await f.click('sign');
    await f.answer('failure');
    assert.equal(await f.ink(100), true);
    assert.equal(await f.disabled('sign'), false);
    assert.equal(await f.disabled('clear'), false);
  });
});

function greetingPanel() {
  const source = readFileSync(path.join(__dirname, '../public/js/app-christmas-cards.js'), 'utf8');
  const browserEvents = () => ({
    value: '', listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
  });
  const send = browserEvents(), lineInput = browserEvents(), recipient = browserEvents();
  recipient.value = 'Fixture recipient';
  const calls = [];
  const start = source.indexOf("  el('send').addEventListener(");
  const end = source.indexOf("  for (const id of ['style', 'seconds', 'use-signature'])", start);
  const state = source.match(/^  let (sending|greetingRevision) = .*;$/gm).join('\n');
  vm.runInNewContext(state + '\n' + source.slice(start, end), {
    el: () => send, lineInput, recipient,
    AppShared: { christmasCardPlayback: () => ({ playing: false }) },
    updateSend() {}, updateActions() {},
    change(action, data, message) { return new Promise(resolve => calls.push({ action, data, message, resolve })); },
  });
  return { calls, lineInput,
    type(value) { lineInput.value = value; lineInput.listeners.input(); },
    submit() { return send.listeners.click(); },
  };
}

test('發卡成功只清除該次送出的祝福，不清除等待期間開始寫的下一張', async () => {
  const f = greetingPanel();
  f.type('第一張測試卡');
  const pending = f.submit();
  f.type('第二張還未送出');
  await f.submit();
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].action, 'send');
  assert.equal(f.calls[0].data.line, '第一張測試卡');
  f.calls[0].resolve(true);
  await pending;
  assert.equal(f.lineInput.value, '第二張還未送出');
  const next = f.submit();
  assert.equal(f.calls[1].data.line, '第二張還未送出');
  f.calls[1].resolve(true);
  await next;
  assert.equal(f.lineInput.value, '');
});

test('發卡等待期間重新輸入同一句或開始組字時，舊回覆不清欄位', async () => {
  for (const edit of [
    f => f.type('同一句測試'),
    f => f.lineInput.listeners.compositionstart?.(),
  ]) {
    const f = greetingPanel();
    f.type('同一句測試');
    const pending = f.submit();
    edit(f);
    f.calls[0].resolve(true);
    await pending;
    assert.equal(f.lineInput.value, '同一句測試');
  }
});

test('發卡失敗保留這張祝福，使用者可再送', async () => {
  const f = greetingPanel();
  f.type('仍然可重試');
  const pending = f.submit();
  f.calls[0].resolve(false);
  await pending;
  assert.equal(f.lineInput.value, '仍然可重試');
  const retry = f.submit();
  assert.equal(f.calls[1].data.line, '仍然可重試');
  f.calls[1].resolve(true);
  await retry;
  assert.equal(f.lineInput.value, '');
});
