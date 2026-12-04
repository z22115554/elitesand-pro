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
