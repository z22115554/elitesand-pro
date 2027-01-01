'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const i18n = require('../public/js/i18n');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

async function fakeSystem(errors, force = true) {
  const reports = [], telemetry = [];
  const overrides = {
    '../utils/app-version': { APP_VERSION: '1' },
    '../utils/ytdlp-command': { getYtdlpCommand: () => 'yt-dlp' },
    '../utils/logger': { createLogger: () => ({ warn: s => reports.push(s) }) },
    './ytdlp-compatibility': { getStatus: () => ({}) },
    './ffmpeg-provider': { resolveFfmpegPaths: () => null, getDownloadInfo: () => ({}) },
    './usage-telemetry': { recordDependency: (...args) => telemetry.push(args) },
  };
  const mod = { exports: {} };
  const serviceRequire = createRequire(path.join(__dirname, '../server/services/system-check.js'));
  vm.runInNewContext(read('server/services/system-check.js'), {
    module: mod, process: { env: {} },
    require: id => Object.hasOwn(overrides, id) ? overrides[id] : serviceRequire(id),
  });
  const result = await mod.exports.getSystemCheck({ force, execFileImpl: async (cmd) => {
    if (errors[cmd]) throw Object.assign(new Error('raw executable error: /private/location'), errors[cmd]);
    return { stdout: 'version 1' };
  } });
  return { result: JSON.parse(JSON.stringify(result)), reports, telemetry };
}

function getLabel(info, language) {
  const source = read('public/js/nav.js');
  const start = source.indexOf('    function ffmpegReadinessText(');
  assert.ok(start >= 0);
  const end = source.indexOf('    function forceRefreshFfmpegReadiness(', start);
  const ctx = {
    window: { I18n: { t: (key, vars) => i18n.catalogs[language][key]?.replace('{tool}', vars.tool) || key } },
  };
  vm.runInNewContext(source.slice(start, end), ctx);
  return ctx.ffmpegReadinessText(info);
}

test('FFmpeg and FFprobe return independent sanitized reasons without changing availability or telemetry', async () => {
  const f = await fakeSystem({ ffprobe: { code: 'ETIMEDOUT' } });
  assert.deepEqual(f.result.ffmpeg, { available: false, version: 'version 1', ffprobeAvailable: false,
    downloadable: true, download: {}, failureReason: null, ffprobeFailureReason: 'timeout' });
  assert.deepEqual(f.telemetry.at(-1), ['ffmpeg', 'timeout']);
  assert.match(f.reports.join(' '), /FFPROBE_CHECK_TIMEOUT/);
  assert.doesNotMatch(JSON.stringify(f), /private\/location|raw executable error/);
  const mixed = await fakeSystem({ ffmpeg: { code: 'ENOENT' }, ffprobe: { code: 'EACCES' } });
  assert.equal(mixed.result.ffmpeg.failureReason, 'missing');
  assert.equal(mixed.result.ffmpeg.ffprobeFailureReason, 'error');
  assert.match(mixed.reports[0], /FFMPEG_CHECK_MISSING, FFPROBE_CHECK_ERROR/);
  assert.deepEqual((await fakeSystem({ ffmpeg: { code: 'EACCES' } }, false)).reports, []);
});

test('every locale names the failing executable and does not call a timeout missing', () => {
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const timeout = getLabel({ ffprobeFailureReason: 'timeout' }, locale);
    const missing = getLabel({ failureReason: 'missing' }, locale);
    const cannotRun = getLabel({ ffprobeFailureReason: 'error' }, locale);
    assert.match(timeout, /FFprobe.*FFPROBE_CHECK_TIMEOUT/, locale);
    assert.match(missing, /FFmpeg.*FFMPEG_CHECK_MISSING/, locale);
    assert.match(cannotRun, /FFprobe.*FFPROBE_CHECK_ERROR/, locale);
    assert.doesNotMatch(timeout, /MISSING/, locale);
  }
  assert.equal(getLabel({ available: false }, 'zh-TW'), 'FFmpeg 檢查失敗');
  assert.equal(getLabel({ available: false, failureReason: ['timeout'] }, 'zh-TW'), 'FFmpeg 檢查失敗');
  assert.equal(getLabel({ available: true }, 'zh-TW'), 'FFmpeg 已就緒');
});

test('yt-dlp 沒通過檢查時，逾時與無法執行不會被說成找不到', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/nav.js'), 'utf8');
  const start = source.indexOf('    function ytdlpReadinessText(');
  const end = source.indexOf('    function ffmpegReadinessText(', start);
  assert.ok(start >= 0 && end > start);
  const i18n = require('../public/js/i18n.js');
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const ctx = { window: { I18n: { t: (key, vars) => i18n.catalogs[locale][key]?.replace('{tool}', vars.tool) || key } } };
    vm.runInNewContext(source.slice(start, end), ctx);
    const label = (info) => ctx.ytdlpReadinessText(info);
    assert.match(label({ available: false, failureReason: 'timeout' }), /yt-dlp/, locale);
    assert.notEqual(label({ available: false, failureReason: 'timeout' }), '找不到 yt-dlp', locale);
    assert.notEqual(label({ available: false, failureReason: 'error' }), '找不到 yt-dlp', locale);
    assert.notEqual(label({ available: false, failureReason: 'timeout' }), label({ available: false, failureReason: 'error' }), locale);
    assert.equal(label({ available: false, failureReason: 'missing' }), '找不到 yt-dlp');
    assert.equal(label({ available: false }), '找不到 yt-dlp');
    assert.equal(label({ available: true, version: '2026.11.01' }), 'yt-dlp 2026.11.01');
  }
});
