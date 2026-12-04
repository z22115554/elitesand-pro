'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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
  vm.runInNewContext(read('server/services/system-check.js'), {
    module: mod, process: { env: {} },
    require: id => Object.hasOwn(overrides, id) ? overrides[id] : require(id),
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
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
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
