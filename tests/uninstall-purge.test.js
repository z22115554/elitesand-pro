'use strict';
// The uninstall data removal script, on a real file system (Linux paths), plus
// Windows path rules through path.win32. NSIS only launches it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const purge = require('../electron/uninstall-purge');

test('constants mirror the app', () => {
  const storage = require('../electron/ai-storage');
  const media = require('../electron/packaged-media-storage');
  const maintenance = require('../electron/ai-storage-maintenance');
  assert.deepEqual(purge.COMPONENTS, storage.COMPONENTS);
  assert.deepEqual([...purge.BOOKKEEPING].sort(), Object.values(storage.BOOKKEEPING).sort());
  assert.equal(purge.AI_FOLDER_PREFIX, storage.FOLDER_PREFIX);
  assert.equal(purge.AI_ROOT_MARKER, storage.ROOT_MARKER);
  assert.equal(purge.AI_TOMBSTONE, maintenance.TOMBSTONE);
  assert.equal(purge.MEDIA_FOLDER_NAME, media.MEDIA_FOLDER_NAME);
  assert.equal(purge.MEDIA_MARKER_NAME, media.MEDIA_MARKER_NAME);
  // The app creates "lyrics" inside the media folder for uploaded lyric files.
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'api.js'), 'utf8').includes("path.join(downloadsDir, 'lyrics')"));
});

// fs.rmSync on a non-ASCII Windows path can make Node 24 exit silently (no
// error, no output), so this test deletes one entry at a time and never
// follows a link or junction. Same call shape as fs.rmSync(path, options).
function remove(p) {
  const st = fs.lstatSync(p);
  if (st.isSymbolicLink()) { try { fs.unlinkSync(p); } catch (_) { fs.rmdirSync(p); } return; }
  if (st.isDirectory()) { for (const name of fs.readdirSync(p)) remove(path.join(p, name)); fs.rmdirSync(p); return; }
  fs.unlinkSync(p);
}
function write(file, content = 'x') { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); }
function utf16(lines) { return Buffer.from('\ufeff' + lines.map((l) => l + '\r\n').join(''), 'utf16le'); }

// A machine: install folder, profile with data, default media next to the
// install folder, an external AI folder, and the user's own files around.
function machine(t, { media = 'sibling', marker = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-purge-創作者-'));
  t.after(() => { try { remove(root, { recursive: true }); } catch (_) { /* temp folder: best effort */ } });
  const home = path.join(root, 'home');
  const appData = path.join(home, 'AppData', 'Roaming');
  const profile = path.join(appData, 'Elitesand Pro');
  const data = path.join(profile, 'data');
  const installDir = path.join(root, 'apps', 'Elitesand Pro');
  const sibling = path.join(root, 'apps', 'Elitesand Pro Media');
  const custom = path.join(root, 'songs', 'Elitesand Pro Media');
  const ext = path.join(root, 'ext', 'Elitesand-Pro-AI-0123456789ab');
  write(path.join(installDir, 'Elitesand Pro.exe'));
  write(path.join(home, 'Music', 'precious.flac'), 'irreplaceable');
  write(path.join(home, 'Documents', 'notes.txt'));
  for (const c of ['ai-runtime', 'section-runtime']) write(path.join(data, c, 'f.bin'));
  write(path.join(data, 'state.json'), JSON.stringify({ playlist: [{ id: 'p', filename: 'playlist-only.webm' }] }));
  write(path.join(data, 'twitch-auth.json'));
  // Windows 版的加密登入檔（credential-vault）：跟明文登入檔一樣是使用者資料。
  for (const name of ['twitch-auth.sealed', 'twitch-auth.sealed.last-good', 'nekolive-auth.sealed', 'nekolive-auth.sealed.last-good']) write(path.join(data, name));
  write(path.join(data, 'library-lyrics', 'a.json'));
  for (const name of purge.BOOKKEEPING) if (name !== 'ai-storage-folders.txt') write(path.join(data, name), name === 'ai-storage.json' ? JSON.stringify({ directory: ext, known: [ext] }) : '{}');
  fs.writeFileSync(path.join(data, 'ai-storage-folders.txt'), utf16([ext]));
  write(path.join(ext, purge.AI_ROOT_MARKER), '{}');
  write(path.join(ext, 'ai-models', 'm.ckpt'));
  write(path.join(ext, '.ai-removal-x', 'align-runtime', 'b.bin'));
  write(path.join(profile, 'logs', 'app.log'));
  const mediaDir = media === 'sibling' ? sibling : custom;
  if (marker) write(path.join(mediaDir, purge.MEDIA_MARKER_NAME), 'managed');
  write(path.join(mediaDir, 'song-a.webm'));
  write(path.join(mediaDir, 'song-a.vocals.wav'));
  write(path.join(mediaDir, 'id1-cover.jpg'));
  write(path.join(mediaDir, 'playlist-only.webm'));
  write(path.join(mediaDir, 'lyrics', '1764300000000-up.lrc'));
  write(path.join(data, 'library.json'), JSON.stringify({ schemaVersion: 2, entries: {
    id1: { filename: 'song-a.webm', vocalsFile: 'song-a.vocals.wav', cover: '/api/cover/id1-cover.jpg' },
    bad1: { filename: '../outside.webm' }, bad2: { filename: path.join(home, 'Music', 'precious.flac') }, bad3: { filename: '..' },
  } }));
  write(path.join(data, 'media-storage.json'), JSON.stringify({ version: 1, mediaDir }));
  write(path.join(profile, 'media-storage.ini'), `[media]\npath=${mediaDir}\n`);
  write(path.join(root, 'songs', 'outside.webm'));
  const env = { USERPROFILE: home, HOME: home, LOCALAPPDATA: path.join(home, 'AppData', 'Local') };
  const run = (mode, opts = {}) => purge.createPurge(opts).run({ mode, installDir, appData, env });
  return { root, home, appData, profile, data, installDir, sibling, custom, ext, mediaDir, run, env };
}
// Folder junctions need no privilege on Windows; file symlinks do (Developer
// Mode or administrator). Without it, only the file-link checks are skipped.
const fileSymlinksAllowed = (() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-purge-link-'));
  try { fs.writeFileSync(path.join(dir, 'a'), ''); fs.symlinkSync(path.join(dir, 'a'), path.join(dir, 'b')); return true; }
  catch (_) { return false; }
  finally { try { remove(dir, { recursive: true }); } catch (_) { /* best effort */ } }
})();
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };
function userFilesIntact(m) {
  assert.ok(exists(path.join(m.home, 'Music', 'precious.flac')), 'user music');
  assert.ok(exists(path.join(m.home, 'Documents', 'notes.txt')), 'user documents');
  assert.ok(exists(path.join(m.installDir, 'Elitesand Pro.exe')), 'install folder is the installer\'s job');
  assert.ok(exists(path.join(m.root, 'songs', 'outside.webm')), 'file outside the media folder named by a library entry');
}

test('ai mode: only AI components and AI bookkeeping, everywhere; songs, settings, logs stay', (t) => {
  const m = machine(t);
  const r = m.run('ai');
  assert.equal(r.code, purge.EXIT.OK, JSON.stringify(r));
  for (const gone of [path.join(m.data, 'ai-runtime'), path.join(m.data, 'section-runtime'), m.ext]) assert.ok(!exists(gone), gone);
  for (const name of purge.BOOKKEEPING) assert.ok(!exists(path.join(m.data, name)), name);
  for (const keep of ['state.json', 'twitch-auth.json', 'library.json', 'media-storage.json', path.join('library-lyrics', 'a.json')]) assert.ok(exists(path.join(m.data, keep)), keep);
  // 「只刪 AI 元件」不可以動到登入：加密登入檔與它的備份都要留著。
  for (const keep of ['twitch-auth.sealed', 'twitch-auth.sealed.last-good', 'nekolive-auth.sealed', 'nekolive-auth.sealed.last-good']) assert.ok(exists(path.join(m.data, keep)), keep);
  assert.ok(exists(path.join(m.profile, 'logs', 'app.log')) && exists(path.join(m.mediaDir, 'song-a.webm')));
  userFilesIntact(m);
});

test('all mode with the default media folder next to the install folder: removed entirely, profile removed', (t) => {
  const m = machine(t);
  const r = m.run('all');
  assert.equal(r.code, purge.EXIT.OK, JSON.stringify(r));
  assert.ok(!exists(m.sibling) && !exists(m.profile) && !exists(m.ext));
  // 「刪除所有資料」也刪掉加密登入檔（整個設定資料夾都刪了，這裡明確再確認一次）。
  for (const gone of ['twitch-auth.sealed', 'twitch-auth.sealed.last-good', 'nekolive-auth.sealed', 'nekolive-auth.sealed.last-good']) assert.ok(!exists(path.join(m.data, gone)), gone);
  userFilesIntact(m);
});

test('all mode, default-named folder WITHOUT the app marker: treated like a chosen folder', (t) => {
  const m = machine(t, { marker: false });
  write(path.join(m.sibling, 'my-own.mp3'));
  const r = m.run('all');
  assert.ok(exists(path.join(m.sibling, 'my-own.mp3')) && exists(m.sibling));
  assert.ok(!exists(path.join(m.sibling, 'song-a.webm')), 'library files removed');
  assert.deepEqual(r.foreignKept, [m.sibling]);
  assert.ok(r.code & purge.EXIT.FOREIGN_KEPT);
});

test('all mode with a chosen media folder that also holds the user\'s own files: they and the folder survive', (t) => {
  const m = machine(t, { media: 'custom' });
  write(path.join(m.custom, 'my-own.mp3'), 'mine');
  write(path.join(m.custom, 'my-folder', 'x.txt'));
  const r = m.run('all');
  for (const gone of ['song-a.webm', 'song-a.vocals.wav', 'id1-cover.jpg', 'playlist-only.webm', 'lyrics', purge.MEDIA_MARKER_NAME]) assert.ok(!exists(path.join(m.custom, gone)), gone);
  assert.equal(fs.readFileSync(path.join(m.custom, 'my-own.mp3'), 'utf8'), 'mine');
  assert.ok(exists(path.join(m.custom, 'my-folder', 'x.txt')));
  assert.deepEqual(r.foreignKept, [m.custom]);
  assert.ok(!exists(m.profile));
  userFilesIntact(m);
});

test('all mode with a chosen media folder holding only app files: the folder is removed (non-recursively)', (t) => {
  const m = machine(t, { media: 'custom' });
  const r = m.run('all');
  assert.ok(!exists(m.custom));
  assert.equal(r.code, purge.EXIT.OK, JSON.stringify(r));
});

test('links are never followed: profile, component folder, media folder, library entry, external AI folder', (t) => {
  {
    // Component folder is a link to the user's music; a library entry is a link to a file elsewhere.
    const m = machine(t, { media: 'custom' });
    remove(path.join(m.data, 'section-runtime'), { recursive: true });
    fs.symlinkSync(path.join(m.home, 'Music'), path.join(m.data, 'section-runtime'), 'junction');
    if (fileSymlinksAllowed) {
      remove(path.join(m.custom, 'song-a.webm'));
      fs.symlinkSync(path.join(m.home, 'Music', 'precious.flac'), path.join(m.custom, 'song-a.webm'));
    } else t.diagnostic('file symlinks not permitted here: library-entry file link not checked');
    fs.symlinkSync(path.join(m.home, 'Documents'), path.join(m.data, 'ai-runtime', 'docs-link'), 'junction');
    m.run('all');
    userFilesIntact(m);
    assert.ok(!exists(path.join(m.data, 'section-runtime')), 'links themselves removed');
    if (fileSymlinksAllowed) assert.ok(!exists(path.join(m.custom, 'song-a.webm')), 'file link itself removed');
  }
  {
    // The media folder itself is a link.
    const m = machine(t, { media: 'custom' });
    const real = path.join(m.root, 'real-media');
    fs.renameSync(m.custom, real);
    fs.symlinkSync(real, m.custom, 'junction');
    const r = m.run('all');
    assert.ok(exists(path.join(real, 'song-a.webm')), 'target of a linked media folder untouched');
    assert.ok(r.refused.some((x) => x.startsWith(m.custom)));
  }
  {
    // The external AI folder is a link, or sits behind a linked parent.
    const m = machine(t);
    const real = path.join(m.root, 'real-ai');
    fs.renameSync(m.ext, real);
    fs.symlinkSync(real, m.ext, 'junction');
    m.run('ai');
    assert.ok(exists(path.join(real, 'ai-models', 'm.ckpt')));
  }
  {
    // The profile folder is a link: nothing inside is traversed.
    const m = machine(t);
    const real = path.join(m.root, 'real-profile');
    fs.renameSync(m.profile, real);
    fs.symlinkSync(real, m.profile, 'junction');
    const r = m.run('all');
    assert.ok(exists(path.join(real, 'data', 'ai-runtime', 'f.bin')) && exists(path.join(real, 'data', 'state.json')));
    assert.ok(r.code & purge.EXIT.REFUSED);
  }
});

test('library entries pointing outside the media folder are ignored', (t) => {
  const m = machine(t, { media: 'custom' });
  const refs = purge.createPurge().mediaReferences(m.data);
  assert.ok(refs.readable);
  assert.deepEqual(refs.names.sort(), ['id1-cover.jpg', 'playlist-only.webm', 'song-a.vocals.wav', 'song-a.webm']);
  m.run('all');
  userFilesIntact(m);
});

test('a media path that is a drive root, the user profile folder or one of its parents is refused', (t) => {
  for (const target of ['home', 'root', 'Music']) {
    const m = machine(t, { media: 'custom' });
    const dir = target === 'home' ? m.home : target === 'Music' ? path.join(m.home, 'Music') : path.parse(m.root).root;
    fs.writeFileSync(path.join(m.data, 'media-storage.json'), JSON.stringify({ mediaDir: dir }));
    fs.writeFileSync(path.join(m.profile, 'media-storage.ini'), `[media]\npath=${dir}\n`);
    write(path.join(m.data, 'library.json'), JSON.stringify({ entries: { a: { filename: 'precious.flac' } } }));
    const r = m.run('all');
    if (target === 'Music') {
      // Music itself is a protected user folder: refused, nothing inside touched.
      assert.ok(r.refused.some((x) => x.startsWith(dir)), JSON.stringify(r.refused));
    } else assert.ok(r.refused.some((x) => x.startsWith(dir)));
    userFilesIntact(m);
  }
  const win = purge.createPurge({ pathImpl: path.win32, platform: 'win32' });
  const ctx = { installDir: 'D:\\Apps\\Elitesand Pro', appData: 'C:\\Users\\u\\AppData\\Roaming', env: { USERPROFILE: 'C:\\Users\\u' } };
  assert.equal(win.refusal('D:\\', ctx), 'drive root');
  assert.match(win.refusal('C:\\Users', ctx), /contains or is/);
  assert.match(win.refusal('C:\\Users\\u\\Desktop', ctx), /contains or is/);
  assert.match(win.refusal('D:\\Apps', ctx), /contains or is/, 'the install folder\'s parent');
  assert.equal(win.refusal('D:\\Apps\\Elitesand Pro Media', ctx), null);
  for (const bad of ['\\\\server\\share\\x', '\\\\?\\D:\\x', 'D:/x', 'D:\\a\\..\\b', 'D:\\x\\', 'relative']) assert.equal(win.isCanonical(bad), false, bad);
});

test('external AI folder validation (Windows rules)', () => {
  const win = purge.createPurge({ pathImpl: path.win32, platform: 'win32', fsImpl: {
    lstatSync: (p) => ({ isDirectory: () => !p.endsWith('.json'), isFile: () => p.endsWith('.json'), isSymbolicLink: () => false }),
    realpathSync: Object.assign((p) => p, { native: (p) => p }),
  } });
  const ctx = { installDir: 'D:\\Elitesand-Pro-AI-parent\\Elitesand Pro', appData: 'C:\\Users\\u\\AppData\\Roaming', profile: 'C:\\Users\\u\\AppData\\Roaming\\Elitesand Pro', env: { USERPROFILE: 'C:\\Users\\u' } };
  assert.equal(win.acceptedAiFolder('D:\\Elitesand-Pro-AI-abc', ctx), null, 'directly under a drive root');
  assert.equal(win.acceptedAiFolder('D:\\Games\\Elitesand-Pro-AI-abc', ctx), null);
  for (const bad of ['D:\\Games', 'D:\\Elitesand-Pro-AI-parent', '\\\\srv\\s\\Elitesand-Pro-AI-a', 'D:/Elitesand-Pro-AI-a', 'D:\\x\\..\\Elitesand-Pro-AI-a', 'D:\\Elitesand-Pro-AI-a\\']) {
    assert.notEqual(win.acceptedAiFolder(bad, ctx), null, bad);
  }
});

test('corrupt or missing library: a chosen media folder is not guessed at', (t) => {
  const m = machine(t, { media: 'custom' });
  fs.writeFileSync(path.join(m.data, 'library.json'), '{broken');
  remove(path.join(m.data, 'state.json'));
  const r = m.run('all');
  assert.ok(exists(path.join(m.custom, 'song-a.webm')) && exists(path.join(m.custom, 'lyrics', '1764300000000-up.lrc')), 'nothing guessed');
  assert.deepEqual(r.foreignKept, [m.custom]);
  assert.ok(!exists(m.data), 'the profile (app-owned) is still removed');
  // Missing media config entirely: media untouched, profile removed.
  const n = machine(t, { media: 'custom' });
  remove(path.join(n.data, 'media-storage.json'));
  remove(path.join(n.profile, 'media-storage.ini'));
  n.run('all');
  assert.ok(exists(path.join(n.custom, 'song-a.webm')) && !exists(n.profile));
});

test('a chosen media folder inside the profile folder keeps its foreign files', (t) => {
  const m = machine(t, { media: 'custom' });
  const inside = path.join(m.profile, 'my songs');
  fs.renameSync(m.custom, inside);
  write(path.join(inside, 'my-own.mp3'));
  fs.writeFileSync(path.join(m.data, 'media-storage.json'), JSON.stringify({ mediaDir: inside }));
  fs.writeFileSync(path.join(m.profile, 'media-storage.ini'), `[media]\npath=${inside}\n`);
  m.run('all');
  assert.ok(exists(path.join(inside, 'my-own.mp3')) && !exists(path.join(inside, 'song-a.webm')) && !exists(m.data));
});

test('locked files are skipped and reported; a second run finishes; an interrupted run can be resumed', (t) => {
  const m = machine(t);
  const locked = path.join(m.data, 'ai-runtime', 'f.bin');
  const fsLocked = { ...fs, unlinkSync: (p) => { if (p === locked) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.unlinkSync(p); }, chmodSync: () => {} };
  const r = m.run('all', { fsImpl: fsLocked });
  assert.ok(r.code & purge.EXIT.SKIPPED);
  assert.ok(r.skipped.some((x) => x.startsWith(locked)));
  assert.ok(exists(locked) && !exists(m.sibling) && !exists(m.ext), 'everything else done, no hang');
  const again = m.run('all');
  assert.equal(again.code, purge.EXIT.OK);
  assert.ok(!exists(m.profile));
  assert.equal(m.run('all').code, purge.EXIT.OK, 'third run: nothing left, still fine');
  // Interrupted: deletions stop failing after a few, then a rerun completes.
  const n = machine(t);
  let budget = 3;
  const fsFlaky = { ...fs, unlinkSync: (p) => { if (budget-- <= 0) throw Object.assign(new Error('killed'), { code: 'EIO' }); return fs.unlinkSync(p); }, chmodSync: () => {} };
  n.run('all', { fsImpl: fsFlaky });
  assert.ok(exists(n.profile), 'profile (with the records) still there after an interrupted run');
  assert.equal(n.run('all').code, purge.EXIT.OK);
  assert.ok(!exists(n.profile) && !exists(n.sibling) && !exists(n.ext));
  userFilesIntact(n);
});

test('CLI: mode argument, paths from environment variables, result file and an exclusive unique log', (t) => {
  const m = machine(t, { media: 'custom' });
  write(path.join(m.custom, 'my-own.mp3'));
  const result = path.join(m.root, 'result.tmp');
  fs.writeFileSync(result, '');
  const env = { ...m.env, ELITESAND_PURGE_INSTALL: m.installDir + path.sep, ELITESAND_PURGE_APPDATA: m.appData, ELITESAND_PURGE_TEMP: m.root, ELITESAND_PURGE_RESULT: result, ELITESAND_PURGE_PROTECT: '' };
  const code = purge.main(['all'], env);
  assert.equal(code, purge.EXIT.FOREIGN_KEPT, 'a trailing separator on the install folder is fine');
  const lines = fs.readFileSync(result).subarray(2).toString('utf16le').split('\r\n');
  assert.ok(lines[0].startsWith(path.join(m.root, 'Elitesand Pro uninstall ')) && exists(lines[0]), 'unique log path reported');
  assert.equal(lines[1], m.custom, 'the folder actually kept');
  assert.match(fs.readFileSync(lines[0], 'utf8'), /kept \(other files inside\): .*Elitesand Pro Media/);
  // A planted link is never followed: the log name is unique and created exclusively.
  const planted = path.join(m.root, 'victim.txt');
  fs.writeFileSync(planted, 'keep me');
  assert.equal(purge.writeLog({ deleted: [], skipped: ['x'], refused: [], foreignKept: [], mediaMissing: [], notes: [] }, 'all', m.root).startsWith(m.root), true);
  assert.equal(fs.readFileSync(planted, 'utf8'), 'keep me');
  // A result path that is a link is not written through.
  if (fileSymlinksAllowed) {
    const link = path.join(m.root, 'result-link');
    fs.symlinkSync(planted, link);
    purge.main(['ai'], { ...env, ELITESAND_PURGE_RESULT: link });
    assert.equal(fs.readFileSync(planted, 'utf8'), 'keep me');
  } else t.diagnostic('file symlinks not permitted here: linked result file not checked');
  assert.equal(purge.main(['bogus'], env), purge.EXIT.FATAL);
  assert.equal(purge.main(['all'], { ...env, ELITESAND_PURGE_APPDATA: 'relative' }), purge.EXIT.FATAL);
});

test('locate mode deletes nothing and reports where the songs are', (t) => {
  const m = machine(t, { media: 'custom' });
  const before = fs.readdirSync(m.custom).sort();
  const r = m.run('locate');
  assert.equal(r.code, purge.EXIT.OK);
  assert.equal(r.mediaLocation, m.custom);
  assert.deepEqual(fs.readdirSync(m.custom).sort(), before);
  assert.ok(exists(path.join(m.data, 'ai-runtime', 'f.bin')) && exists(m.ext));
});

test('round 4: "lyrics" in a folder that is not provably the app\'s own is never touched', (t) => {
  // An old or hand-edited setting pointing at the user's own folder (no app name, maybe no marker).
  for (const marker of [false, true]) {
    const m = machine(t, { media: 'custom' });
    const own = path.join(m.root, 'E', 'Karaoke');
    fs.mkdirSync(path.dirname(own));
    fs.renameSync(m.custom, own);
    if (!marker) remove(path.join(own, purge.MEDIA_MARKER_NAME));
    write(path.join(own, 'lyrics', 'my-own.lrc'), 'mine');
    fs.writeFileSync(path.join(m.data, 'media-storage.json'), JSON.stringify({ mediaDir: own }));
    fs.writeFileSync(path.join(m.profile, 'media-storage.ini'), `[media]\npath=${own}\n`);
    m.run('all');
    assert.equal(fs.readFileSync(path.join(own, 'lyrics', 'my-own.lrc'), 'utf8'), 'mine', `marker=${marker}`);
    assert.ok(exists(path.join(own, 'lyrics', '1764300000000-up.lrc')), 'not even app-looking names outside an app folder');
    assert.ok(!exists(path.join(own, 'song-a.webm')), 'library files are still removed');
    assert.equal(exists(path.join(own, purge.MEDIA_MARKER_NAME)), marker, 'marker left in a folder that is not the app\'s');
  }
});

test('round 4: inside the app\'s own folder, "lyrics" loses only app-named lyric files', (t) => {
  const m = machine(t, { media: 'custom' });
  write(path.join(m.custom, 'lyrics', '1764300000000-歌.lrc'), 'app');
  write(path.join(m.custom, 'lyrics', 'my-notes.txt'), 'mine');
  m.run('all');
  assert.ok(!exists(path.join(m.custom, 'lyrics', '1764300000000-歌.lrc')));
  assert.equal(fs.readFileSync(path.join(m.custom, 'lyrics', 'my-notes.txt'), 'utf8'), 'mine');
  assert.ok(exists(m.custom), 'kept because of the user file');
  const n = machine(t, { media: 'custom' });
  write(path.join(n.custom, 'lyrics', '1764300000000-a.lrc'), 'app');
  remove(path.join(n.custom, 'lyrics', '1764300000000-up.lrc'));
  assert.equal(n.run('all').code, purge.EXIT.OK);
  assert.ok(!exists(n.custom), 'only app files: the folder goes');
});

test('round 4: library.json lost but state.json present -> the chosen folder is not touched', (t) => {
  const m = machine(t, { media: 'custom' });
  remove(path.join(m.data, 'library.json'));
  const r = m.run('all');
  assert.ok(exists(path.join(m.custom, 'playlist-only.webm')) && exists(path.join(m.custom, 'lyrics', '1764300000000-up.lrc')));
  assert.deepEqual(r.foreignKept, [m.custom]);
});

test('round 4: songs on a disconnected drive are reported with their own exit bit', (t) => {
  const m = machine(t, { media: 'custom' });
  remove(path.join(m.root, 'songs'), { recursive: true });
  const r = m.run('all');
  assert.deepEqual(r.mediaMissing, [m.custom]);
  assert.ok(r.code & purge.EXIT.MEDIA_MISSING);
  assert.ok(!exists(m.profile));
});

test('round 4: folders passed by the uninstaller (relocated Documents, OneDrive...) are never touched or contained', (t) => {
  const m = machine(t, { media: 'custom' });
  const relocated = path.join(m.root, 'songs');           // e.g. D:\Users\me\Documents
  write(path.join(relocated, 'thesis.docx'), 'mine');
  const r = purge.createPurge().run({ mode: 'all', installDir: m.installDir, appData: m.appData, env: m.env, protect: [relocated, path.join(m.custom)] });
  assert.ok(r.refused.some((x) => x.startsWith(m.custom)), JSON.stringify(r.refused));
  assert.ok(exists(path.join(m.custom, 'song-a.webm')) && exists(path.join(relocated, 'thesis.docx')));
  const win = purge.createPurge({ pathImpl: path.win32, platform: 'win32' });
  const ctx = { installDir: 'D:\\', appData: 'C:\\Users\\u\\AppData\\Roaming', env: {}, protect: ['D:\\Users\\me\\Documents', 'C:\\Users\\u\\OneDrive\\Music'] };
  assert.match(win.refusal('D:\\Users\\me\\Documents', ctx), /contains or is/);
  assert.match(win.refusal('D:\\Users', ctx), /contains or is/);
  assert.match(win.refusal('C:\\Users\\u\\OneDrive', ctx), /contains or is/);
  assert.equal(win.refusal('C:\\Users\\u\\OneDrive\\Music\\Elitesand Pro Media', ctx), null);
  assert.equal(win.isCanonical('D:\\'), true, 'an install folder at a drive root is a valid path');
});

test('round 4: media-preserve.ini in the system code page is ignored, not misread', (t) => {
  const m = machine(t, { media: 'custom' });
  fs.writeFileSync(path.join(m.profile, 'media-preserve.ini'), Buffer.from([0x5b, 0x6d, 0x5d, 0x0a, 0x70, 0x61, 0x74, 0x68, 0x3d, 0x2f, 0xba, 0x71, 0x0a])); // "path=/" + Big5 bytes
  const r = m.run('all');
  assert.deepEqual(r.mediaMissing, [], 'not reported as a missing drive either');
});

test('as a separate process: the exact contract the uninstaller uses (mode argument, env paths, exit code, result file)', (t) => {
  const { spawnSync } = require('node:child_process');
  const m = machine(t, { media: 'custom' });
  remove(path.join(m.root, 'songs'), { recursive: true });
  const result = path.join(m.root, 'result.tmp');
  fs.writeFileSync(result, '');
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'electron', 'uninstall-purge.js'), 'all'], {
    env: { PATH: process.env.PATH, ...m.env, ELITESAND_PURGE_INSTALL: m.installDir, ELITESAND_PURGE_APPDATA: m.appData, ELITESAND_PURGE_TEMP: m.root, ELITESAND_PURGE_RESULT: result, ELITESAND_PURGE_PROTECT: `${m.home}|${path.join(m.home, 'Music')}` },
  });
  assert.equal(r.status, purge.EXIT.MEDIA_MISSING);
  const lines = fs.readFileSync(result).subarray(2).toString('utf16le').split('\r\n');
  assert.equal(lines[2], m.custom, 'the disconnected song folder is reported');
  assert.ok(!exists(m.profile));
  assert.ok(exists(path.join(m.home, 'Music', 'precious.flac')) && exists(path.join(m.home, 'Documents', 'notes.txt')));
});
