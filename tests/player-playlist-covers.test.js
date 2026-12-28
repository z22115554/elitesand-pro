'use strict';

// 播放模式左欄「我的歌單」的封面：帳號歌單的封面下載到本機、面板只用本機網址。
// 不連網：下載用假的 fetch；帳號用假的登入模組。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createPlaylistCovers, imageExtension, allowedUrl } = require('../server/services/player-playlist-covers');
const { createPlayerAccount } = require('../server/services/player-account');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-playlist-covers-'));
test.after(() => { try { fs.rmSync(ROOT, { recursive: true }); } catch (_) { /* 留給系統清 */ } });
let counter = 0;
const freshDir = (name) => path.join(ROOT, `${name}-${++counter}`);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 2)]);
const HTML = Buffer.from('<!doctype html><html><body>not an image</body></html>');

const GOOD = (n) => `https://lh3.googleusercontent.com/cover-${n}=w544-h544`;

function fakeFetch(bodies = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const body = bodies[url];
    if (!body) return { ok: false, status: 404, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, headers: { get: () => String(body.length) }, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.length) };
  };
  return { fetchImpl, calls };
}

test('封面網址：只收登入模組認得的 Google 圖片網域、https、沒有帳密', () => {
  assert.ok(allowedUrl('https://lh3.googleusercontent.com/abc=w120'));
  assert.ok(allowedUrl('https://i.ytimg.com/vi/x/hqdefault.jpg'));
  assert.equal(allowedUrl('http://lh3.googleusercontent.com/abc'), null);
  assert.equal(allowedUrl('https://evil.example.com/a.jpg'), null);
  assert.equal(allowedUrl('https://user:pw@lh3.googleusercontent.com/a'), null);
  assert.equal(allowedUrl('not a url'), null);
  assert.equal(imageExtension(JPEG), 'jpg');
  assert.equal(imageExtension(PNG), 'png');
  assert.equal(imageExtension(HTML), null);
});

test('下載：缺的才抓、不帶 cookie、不跟轉址；不是圖片或太大就不存；不認得的網域連請求都不送', async () => {
  const dir = freshDir('dl');
  const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: PNG, [GOOD(3)]: HTML, [GOOD(4)]: Buffer.concat([JPEG, Buffer.alloc(5000)]) });
  const covers = createPlaylistCovers({ dir, fetchImpl, maxBytes: 2000 });
  const changed = await covers.sync([
    { id: 'PLone', thumbnailUrl: GOOD(1) },
    { id: 'PLtwo', thumbnailUrl: GOOD(2) },
    { id: 'PLhtml', thumbnailUrl: GOOD(3) },
    { id: 'PLbig', thumbnailUrl: GOOD(4) },
    { id: 'PLevil', thumbnailUrl: 'https://evil.example.com/a.jpg' },
    { id: '../escape', thumbnailUrl: GOOD(1) },
  ]);
  assert.equal(changed, true);
  assert.ok(covers.fileFor('PLone').endsWith('PLone.jpg'));
  assert.ok(covers.fileFor('PLtwo').endsWith('PLtwo.png'));
  assert.equal(covers.fileFor('PLhtml'), null);
  assert.equal(covers.fileFor('PLbig'), null);
  assert.equal(covers.fileFor('PLevil'), null);
  assert.equal(covers.fileFor('../escape'), null);
  assert.ok(!calls.some((c) => c.url.includes('evil.example.com')));
  for (const call of calls) {
    assert.equal(call.options.redirect, 'error');
    assert.equal(call.options.credentials, 'omit');
    assert.ok(!('headers' in call.options), '不送任何自訂標頭（沒有 cookie）');
  }
  assert.match(covers.urlFor('PLone'), /^\/api\/player\/playlist-cover\/PLone\?v=[\w.-]+$/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['PLone.jpg', 'PLtwo.png']);

  // 第二次：已經有的不再抓；不在清單裡的刪掉
  const before = calls.length;
  assert.equal(await covers.sync([{ id: 'PLone', thumbnailUrl: GOOD(1) }]), true);
  assert.equal(calls.length, before, '已經有的不重抓');
  assert.deepEqual(fs.readdirSync(dir), ['PLone.jpg']);
  assert.equal(covers.urlFor('PLtwo'), null);

  // 重開程式：讀得回已經存的，不重抓
  const reopened = createPlaylistCovers({ dir, fetchImpl });
  assert.ok(reopened.urlFor('PLone'));
  assert.equal(await reopened.sync([{ id: 'PLone', thumbnailUrl: GOOD(1) }]), false);
  assert.equal(calls.length, before);

  await reopened.clear();
  assert.equal(fs.existsSync(dir), false);
  assert.equal(reopened.urlFor('PLone'), null);
});

test('更換同大小的歌單封面也換本機網址；相同圖片仍可沿用快取', async () => {
  const dir = freshDir('same-size');
  const updated = Buffer.from(JPEG);
  updated[10] ^= 1;
  assert.equal(JPEG.length, updated.length);
  const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: updated, [GOOD(3)]: updated });
  const covers = createPlaylistCovers({ dir, fetchImpl });
  const sync = (n) => covers.sync([{ id: 'PLsame', thumbnailUrl: GOOD(n) }]);

  assert.equal(await sync(1), true);
  const before = covers.urlFor('PLsame');
  assert.deepEqual(fs.readFileSync(covers.fileFor('PLsame')), JPEG);
  assert.equal(await sync(2), true);
  const after = covers.urlFor('PLsame');
  assert.notEqual(after, before, '瀏覽器不可沿用仍有效的舊圖快取');
  assert.deepEqual(fs.readFileSync(covers.fileFor('PLsame')), updated);

  assert.equal(await sync(2), false);
  assert.equal(covers.urlFor('PLsame'), after);
  assert.equal(calls.length, 2);
  await sync(3); // 上游網址換了，但下載的圖沒有換。
  assert.equal(covers.urlFor('PLsame'), after);
  assert.equal(calls.length, 3);
});

// Load the real module with a per-test FS adapter. Successful operations below
// still use a real temporary directory; only the selected failure is injected.
function isolatedPlaylistCovers(overrides) {
  const file = require.resolve('../server/services/player-playlist-covers');
  const originalRequire = require('node:module').createRequire(file);
  const mod = { exports: {} };
  const vm = require('node:vm');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module: mod,
    require: (id) => id === 'fs' ? { ...fs, ...overrides } : originalRequire(id),
    URL, AbortController, Buffer, setTimeout, clearTimeout,
  }, { filename: file });
  return mod.exports.createPlaylistCovers;
}

for (const [fault, code, ext, bytes] of [
  ['write', 'ENOSPC', 'png', PNG],
  ['rename', 'EIO', 'png', PNG],
  ['rename', 'EPERM', 'jpg', Buffer.concat([JPEG, Buffer.from([2])])],
]) {
  test('封面更換失敗時沿用舊圖，再成功才換：' + fault + '/' + ext, async () => {
    const dir = freshDir('replace-fault');
    const old = path.join(dir, 'PLsame.jpg');
    const replacement = path.join(dir, 'PLsame.' + ext);
    let inject = false;
    let observedFault = 0;
    const failWrite = () => {
      observedFault++;
      throw Object.assign(new Error('injected local FS failure'), { code });
    };
    const create = isolatedPlaylistCovers({
      writeFileSync(file, data) {
        if (inject && fault === 'write' && file === replacement + '.part') {
          fs.writeFileSync(file, data.subarray(0, 2)); // Failed write may leave a partial temp.
          failWrite();
        }
        return fs.writeFileSync(file, data);
      },
      renameSync(from, to) {
        if (inject && fault === 'rename' && from === replacement + '.part' && to === replacement) failWrite();
        return fs.renameSync(from, to);
      },
    });
    const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: bytes });
    const covers = create({ dir, fetchImpl });
    const sync = (n) => covers.sync([{ id: 'PLsame', thumbnailUrl: GOOD(n) }]);

    assert.equal(await sync(1), true);
    const oldUrl = covers.urlFor('PLsame');
    inject = true;
    assert.equal(await sync(2), false);
    assert.equal(observedFault, 1);
    assert.equal(covers.fileFor('PLsame'), old);
    assert.equal(covers.urlFor('PLsame'), oldUrl);
    assert.deepEqual(fs.readFileSync(old), JPEG);
    if (ext !== 'jpg') assert.equal(fs.existsSync(replacement), false);

    inject = false;
    assert.equal(await sync(2), true);
    assert.equal(covers.fileFor('PLsame'), replacement);
    assert.notEqual(covers.urlFor('PLsame'), oldUrl);
    assert.deepEqual(fs.readFileSync(replacement), bytes);
    assert.deepEqual(fs.readdirSync(dir), ['PLsame.' + ext]);
    assert.equal(await sync(2), false);
    assert.equal(calls.length, 3, 'the failed replacement never became the current cached source');
  });
}

test('異副檔名的新封面已提交，不會因舊檔暫時刪不掉而失去索引', async () => {
  const dir = freshDir('replace-unlink');
  const old = path.join(dir, 'PLedit.jpg');
  const replacement = path.join(dir, 'PLedit.png');
  let blockOldRemoval = false;
  const create = isolatedPlaylistCovers({
    unlinkSync(file) {
      if (blockOldRemoval && file === old) throw Object.assign(new Error('injected busy old file'), { code: 'EBUSY' });
      return fs.unlinkSync(file);
    },
  });
  const { fetchImpl } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: PNG });
  const covers = create({ dir, fetchImpl });
  const sync = (n) => covers.sync([{ id: 'PLedit', thumbnailUrl: GOOD(n) }]);
  assert.equal(await sync(1), true);
  blockOldRemoval = true;
  assert.equal(await sync(2), true);
  assert.equal(covers.fileFor('PLedit'), replacement);
  assert.deepEqual(fs.readFileSync(replacement), PNG);
  assert.deepEqual(fs.readFileSync(old), JPEG);
  await covers.clear();
  assert.equal(covers.fileFor('PLedit'), null);
  assert.equal(fs.existsSync(dir), false);
});

test('沒有資料夾（沒給 dataDir）：什麼都不做、不連網', async () => {
  const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG });
  const covers = createPlaylistCovers({ dir: null, fetchImpl });
  assert.equal(await covers.sync([{ id: 'PLone', thumbnailUrl: GOOD(1) }]), false);
  assert.equal(calls.length, 0);
  assert.equal(covers.urlFor('PLone'), null);
});

function fakeAccountModule(playlists) {
  let signedIn = true;
  return {
    status: async () => (signedIn
      ? { signedIn: true, code: null, protection: 'user-only-file', browserAvailable: true }
      : { signedIn: false, code: 'signed-out', protection: null, browserAvailable: true }),
    listMyPlaylists: async () => ({ ok: true, playlists }),
    signOut: async () => { signedIn = false; return { ok: true }; },
    cookieArgsFor: async () => { throw new Error('unused'); },
  };
}

async function waitFor(check, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

test('帳號歌單：讀完清單後背後抓封面、抓好再通知面板；喜歡的音樂不抓；登出整個清掉', async () => {
  const dataDir = freshDir('acct');
  fs.mkdirSync(dataDir, { recursive: true });
  const updated = Buffer.from(JPEG);
  updated[10] ^= 1;
  const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: updated });
  const emitted = [];
  const playlists = [
    { id: 'LM', title: null, kind: 'liked', trackCount: null, thumbnailUrl: null },
    { id: 'PLmine0001', title: '我的清單', kind: 'playlist', trackCount: 3, thumbnailUrl: GOOD(1) },
    { id: 'PLnocover', title: '沒有封面', kind: 'playlist', trackCount: 1, thumbnailUrl: null },
  ];
  const service = createPlayerAccount({
    dataDir,
    secureStorage: { probe: async () => false },
    createAccount: () => fakeAccountModule(playlists),
    emit: (status) => emitted.push(structuredClone(status)),
    coverFetch: fetchImpl,
  });
  await service.refreshStatus();
  await service.loadPlaylists();
  assert.ok(await waitFor(() => service.publicStatus().playlists.some((pl) => pl.cover)), '封面抓好後狀態裡有本機網址');
  assert.ok(emitted.at(-1).playlists.find((pl) => pl.id === 'PLmine0001').cover, '抓好封面後有再通知面板');
  const status = service.publicStatus();
  const mine = status.playlists.find((pl) => pl.id === 'PLmine0001');
  assert.match(mine.cover, /^\/api\/player\/playlist-cover\/PLmine0001\?v=[\w.-]+$/);
  assert.equal(status.playlists.find((pl) => pl.id === 'LM').cover, undefined);
  assert.equal(status.playlists.find((pl) => pl.id === 'PLnocover').cover, undefined);
  assert.ok(!JSON.stringify(status).includes('googleusercontent'), '面板拿不到 Google 的網址');
  assert.equal(calls.length, 1);
  assert.ok(service.coverFileFor('PLmine0001'));
  assert.equal(service.coverFileFor('PLsomeoneelse'), null, '不在帳號歌單裡的 id 不給');

  playlists[1].thumbnailUrl = GOOD(2);
  await service.loadPlaylists();
  const latestCover = () => emitted.at(-1).playlists.find((pl) => pl.id === 'PLmine0001')?.cover;
  assert.ok(await waitFor(() => latestCover() && latestCover() !== mine.cover), '新圖下載後要通知面板換網址');
  assert.deepEqual(fs.readFileSync(service.coverFileFor('PLmine0001')), updated);
  assert.equal(calls.length, 2);

  await service.signOut();
  assert.equal(service.coverFileFor('PLmine0001'), null);
  assert.ok(await waitFor(() => !fs.existsSync(path.join(dataDir, 'player-playlist-covers'))), '登出後封面資料夾清掉');
});

test('路由與面板：封面走跟其他封面同一套媒體存取規則；左欄帳號歌單也畫封面，只接受同源網址', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const index = read('server/index.js');
  assert.match(index, /'\/api\/player\/playlist-cover'/);
  const routes = read('server/routes/api/player-mode.js');
  assert.match(routes, /router\.get\('\/player\/playlist-cover\/:id'/);
  const panel = read('public/js/player-mode.js');
  const helper = panel.match(/function addSourceCover\(art, url\) \{([\s\S]*?)\n  \}/);
  assert.ok(helper, '少了 addSourceCover');
  assert.match(helper[1], /Motion\.sameOrigin\(url\)/);
  const accountBlock = panel.slice(panel.indexOf('accountLists.forEach'), panel.indexOf('state.playlists.forEach'));
  assert.match(accountBlock, /addSourceCover\(art, playlist\.cover\)/);
  const coverModule = read('server/services/player-playlist-covers.js').replace(/\/\/.*$/gm, '');
  assert.match(coverModule, /safeRemove\(dir\)/, '清封面資料夾要用中文路徑安全的 safeRemove');
});


function delayedAccountFixture() {
  const dataDir = freshDir('switch-acct');
  const { fetchImpl, calls } = fakeFetch({ [GOOD(1)]: JPEG, [GOOD(2)]: JPEG });
  const reads = [];
  const emitted = [];
  let signedIn = true;
  const account = {
    status: async () => ({ signedIn, code: signedIn ? null : 'signed-out' }),
    listMyPlaylists: () => new Promise((resolve) => reads.push(resolve)),
    signOut: async () => { signedIn = false; return { ok: true }; },
    signIn: async () => { signedIn = true; return { ok: true }; },
  };
  const service = createPlayerAccount({
    dataDir,
    secureStorage: { probe: async () => false },
    createAccount: () => account,
    emit: (status) => emitted.push(structuredClone(status)),
    coverFetch: fetchImpl,
  });
  return { service, reads, calls, emitted, next: () => { signedIn = true; }, expire: () => { signedIn = false; } };
}

function accountList(id, cover) {
  return { ok: true, playlists: [{ id, title: id, kind: 'playlist', thumbnailUrl: GOOD(cover) }] };
}

test('a late account playlist response after sign out does not restore the list or fetch its cover', async () => {
  const f = delayedAccountFixture();
  await f.service.refreshStatus();
  const older = f.service.loadPlaylists();
  assert.ok(await waitFor(() => f.reads.length === 1));
  await f.service.signOut();
  f.reads[0](accountList('PLformer', 1));
  await older;
  await new Promise(setImmediate);
  assert.equal(f.service.publicStatus().signedIn, false);
  assert.deepEqual(f.service.publicStatus().playlists, []);
  assert.equal(f.service.publicStatus().playlistsLoading, false);
  assert.equal(f.calls.length, 0);
  assert.ok(!f.emitted.some((e) => !e.signedIn && e.playlists.some((p) => p.id === 'PLformer')));
});

test('switching accounts can load the new list while the previous account read is pending', async () => {
  const f = delayedAccountFixture();
  await f.service.refreshStatus();
  const older = f.service.loadPlaylists();
  assert.ok(await waitFor(() => f.reads.length === 1));
  await f.service.signOut();
  const go = await f.service.signIn();
  assert.equal(go.started, true);
  // The real sign-in coordinator issues the replacement playlist read.
  try {
    assert.ok(await waitFor(() => f.reads.length === 2, 220));
    assert.equal(f.service.publicStatus().playlistsLoading, true);
    f.reads[0](accountList('PLformer', 1));
    await older;
    assert.equal(f.service.publicStatus().playlistsLoading, true, 'old completion cannot clear the indicator for the next read');
    f.reads[1](accountList('PLactive', 2));
    assert.ok(await waitFor(() => f.service.publicStatus().playlists[0]?.cover));
    assert.deepEqual(f.service.publicStatus().playlists.map((p) => p.id), ['PLactive']);
    assert.deepEqual(f.calls.map((entry) => entry.url), [GOOD(2)]);
    assert.ok(!f.emitted.some((e) => e.playlists.some((p) => p.id === 'PLformer')));
  } finally {
    // Complete controlled requests even if the baseline fails early.
    f.reads[0]?.(accountList('PLformer', 1));
    f.reads[1]?.(accountList('PLactive', 2));
    await older;
  }
});

test('a stale failure does not change the new account playlist result', async () => {
  const f = delayedAccountFixture();
  await f.service.refreshStatus();
  const older = f.service.loadPlaylists();
  assert.ok(await waitFor(() => f.reads.length === 1));
  f.expire();
  await f.service.refreshStatus();
  f.next();
  await f.service.refreshStatus();
  const newer = f.service.loadPlaylists();
  try {
    assert.ok(await waitFor(() => f.reads.length === 2, 220));
    f.reads[1](accountList('PLactive', 2));
    await newer;
    f.reads[0]({ ok: false, code: 'session-expired' });
    await older;
    assert.equal(f.service.publicStatus().playlistsCode, null);
    assert.deepEqual(f.service.publicStatus().playlists.map((p) => p.id), ['PLactive']);
  } finally {
    f.reads[0]?.({ ok: false, code: 'session-expired' });
    f.reads[1]?.(accountList('PLactive', 2));
    await Promise.all([older, newer]);
  }
});
