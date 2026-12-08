'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const privateText = 'private-profile/app/user@example.com/ffmpeg.exe token=example';

function runRoute(err) {
  const src = read('server/routes/api/system.js');
  const section = src.slice(src.indexOf("router.post('/ffmpeg/download',"), src.indexOf("router.get('/ffmpeg/status',"));
  const start = section.lastIndexOf('  } catch (err) {') + '  } catch (err) {'.length;
  const logs = [], response = {};
  const ctx = { err, log: { error: (...line) => logs.push(line) }, systemCheck: { clearCache() {} },
    macBetaDiagnostics: { component() {}, classifyFfmpegDownloadError: () => 'other' },
    res: { status: status => ({ json: data => Object.assign(response, { status, data }) }) } };
  try { ctx.ffmpegInstallDiagnostic = require('../server/utils/ffmpeg-install-error').ffmpegInstallDiagnostic; }
  catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
  vm.runInNewContext(section.slice(start, section.lastIndexOf('\n  }')), ctx);
  return { logs, response };
}

test('FFmpeg install gives a safe stage, component code and five-language recovery', () => {
  const scenarios = [
    ['download', 'ENOSPC', 'FFMPEG_DISK_FULL', /清理磁碟/],
    ['install', 'EACCES', 'FFMPEG_FILE_ACCESS', /權限/],
    ['download', 'ETIMEDOUT', 'FFMPEG_DOWNLOAD_INCOMPLETE', /網路/],
    ['verify', null, 'FFMPEG_ARCHIVE_INVALID', /驗證/],
    ['extract', null, 'FFMPEG_ARCHIVE_INVALID', /解壓失敗/],
    ['validate-temp', null, 'FFMPEG_RUN_CHECK_FAILED', /執行驗證/],
    ['validate-installed', null, 'FFMPEG_RUN_CHECK_FAILED', /執行驗證/],
    ['system-check', null, 'FFMPEG_RUN_CHECK_FAILED', /執行驗證/],
    [privateText, null, 'FFMPEG_INSTALL_FAILED', /回報/],
  ];
  const translations = require('../public/js/i18n-auto');
  for (const [inputStage, inputCode, code, advice] of scenarios) {
    const er = Object.assign(new Error(privateText), { ffmpegStage: inputStage, code: inputCode });
    const { logs, response } = runRoute(er);
    assert.equal(response.status, 502);
    assert.equal(response.data.ok, false);
    assert.equal(response.data.code, code);
    assert.equal(response.data.stage, inputStage === privateText ? 'unknown' : inputStage);
    assert.match(response.data.reason, advice);
    assert.equal(translations[response.data.reason]?.filter(Boolean).length, 5);
    assert.match(logs[0][0], new RegExp(code));
    // 伺服器日誌保留原始例外（HTTP 狀態、SHA 不符等），由 logger 自行遮蔽本機路徑；畫面回應不可帶出。
    assert.equal(logs[0][1], er);
    assert.doesNotMatch(JSON.stringify(response), /private-profile|token=|user@example/);
  }
});

test('download progress redacts the same failure reason before the POST result is returned', () => {
  const src = read('server/services/ffmpeg-provider.js');
  const key = '      err.ffmpegStage = err.ffmpegStage || stage;';
  const start = src.indexOf(key), end = src.indexOf('      throw err;', start);
  const updates = [];
  const error = Object.assign(new Error(privateText), { code: 'ENOSPC' });
  const ctx = { err: error, stage: 'download', setDownloadStatus: value => updates.push(value), log: { error() {} } };
  try { ctx.ffmpegInstallDiagnostic = require('../server/utils/ffmpeg-install-error').ffmpegInstallDiagnostic; }
  catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
  vm.runInNewContext(src.slice(start, end), ctx);
  assert.equal(updates[0].active, false);
  assert.equal(updates[0].stage, 'error');
  assert.equal(updates[0].error, runRoute(error).response.data.reason);
  assert.doesNotMatch(updates[0].error, /private-profile/);
});

test('Windows FFmpeg discovery matches where.exe for PATH additions, extensions, quoted entries and directories', { skip: process.platform !== 'win32' }, (t) => {
  const { spawnSync } = require('node:child_process');
  const source = read('server/services/ffmpeg-provider.js');
  const start = source.indexOf('function commandExistsOnPath(');
  const end = source.indexOf('function commandRuns(', start);
  const commandExistsOnPath = vm.runInNewContext('(' + source.slice(start, end).trim() + ')', {
    fs, path, process, isWindows: () => true,
  });
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'elitesand-ffmpeg-path-'));
  const originalPath = process.env.PATH;
  const originalPathExt = process.env.PATHEXT;
  t.after(() => {
    if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;
    if (originalPathExt === undefined) delete process.env.PATHEXT; else process.env.PATHEXT = originalPathExt;
  });
  const working = path.join(root, 'ordinary spaces');
  const quoted = path.join(root, 'quoted spaces');
  fs.mkdirSync(working);
  fs.mkdirSync(quoted);
  const prefix = path.basename(root);
  const names = ['mpeg', 'probe', 'quoted', 'directory', 'missing'].map((suffix) => prefix + '-' + suffix);
  const [mpeg, probe, deliberatelyQuoted, directory] = names;
  fs.writeFileSync(path.join(working, mpeg + '.exe'), 'path fixture');
  fs.writeFileSync(path.join(working, probe + '.cmd'), '@exit /b 0');
  fs.writeFileSync(path.join(quoted, deliberatelyQuoted + '.exe'), 'path fixture');
  fs.mkdirSync(path.join(working, directory + '.exe'));
  process.env.PATH = [working, '"' + quoted + '"', originalPath].join(path.delimiter);
  process.env.PATHEXT = '.CMD;.EXE';
  // CI 的 Windows 機器 PATH 很長、磁碟偶爾慢，where.exe 曾超過 5 秒（2026-12-09）；這裡比的是結果，不是速度
  const where = spawnSync('where.exe', names, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.ifError(where.error);
  const nativeMatches = new Set(where.stdout.trim().split(/\r?\n/).map((file) => path.parse(file).name.toLowerCase()));
  const expected = names.map((name) => nativeMatches.has(name.toLowerCase()));
  assert.deepEqual(expected, [true, true, false, false, false]);
  assert.deepEqual(names.map((name) => commandExistsOnPath(name)), expected);
  assert.equal(commandExistsOnPath(mpeg + '.exe'), true);
  fs.writeFileSync(path.join(working, names.at(-1) + '.exe'), 'added after first search');
  assert.equal(commandExistsOnPath(names.at(-1)), true);

  const networkLookup = vm.runInNewContext('(' + source.slice(start, end).trim() + ')', {
    fs: { statSync: () => { assert.fail('network path must keep the bounded lookup'); } },
    path,
    process: { cwd: () => working, env: { PATH: '\\\\offline-share\\bin' } },
    isWindows: () => true,
    spawnSync: (command, args, options) => {
      assert.equal(command, 'where');
      assert.equal(args[0], 'ffmpeg');
      assert.equal(options.timeout, 2000);
      return { status: null };
    },
  });
  assert.equal(networkLookup('ffmpeg'), false);
});
