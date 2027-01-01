'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const diagnostics = require('../server/utils/import-error');

const priv = 'C:\\ExampleUser\\profile\\yt-dlp.exe';
const noExe = Object.assign(new Error('spawn ' + priv + ' ENOENT'), { code: 'ENOENT', path: priv });
const broken = Object.assign(new Error('yt-dlp integrity check failed'), { code: 'YTDLP_CORRUPT' });
const missingSeed = Object.assign(new Error('Bundled yt-dlp unavailable; repair installer'), { code: 'ENOENT' });

test('yt-dlp missing, non-executable and unverified states receive distinct safe advice', () => {
  for (const [input, code] of [[noExe, 'YTDLP_MISSING'], [missingSeed, 'YTDLP_MISSING'], [broken, 'YTDLP_UNUSABLE'],
    [Object.assign(new Error('spawn blocked'), { path: priv, code: 'EACCES' }), 'YTDLP_UNUSABLE']]) {
    const r = diagnostics.classifyImportError(input);
    assert.equal(r.code, code);
    assert.equal(r.stage, 'runtime-start');
    assert.equal(r.status, 422);
    assert.equal(r.technical, '');
    assert.match(r.recovery, /元件與更新/);
    assert.doesNotMatch(r.message + r.recovery, /ExampleUser|cookie/i);
    const translations = require('../public/js/i18n-auto');
    for (const string of [r.message, r.recovery]) assert.equal(translations[string]?.filter(Boolean).length, 6);
  }
  assert.equal(diagnostics.classifyImportError(Object.assign(new Error('missing output'), { code: 'ENOENT', path: '/songs/item.mp3' })).code, 'IMPORT_FAILED');
  assert.equal(diagnostics.classifyImportError(Object.assign(new Error('search timed out'), { code: 'ETIMEDOUT' })).code, 'IMPORT_TIMEOUT');
  assert.equal(diagnostics.classifyImportError(new Error('找不到 FFmpeg')).code, 'FFMPEG_MISSING');
});

test('a failed yt-dlp startup reaches the waiting import, rather than hiding behind metadata fallback', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../server/services/audio-processor.js'), 'utf8').replace(/\r\n/g, '\n');
  const section = src.slice(src.indexOf('  static downloadWithMetadata('));
  const meta = section.slice(section.indexOf('    const rejectMetadata ='), section.indexOf('    // 單次 yt-dlp'));
  // 取 tryStrategy 整個函式（到它自己的結尾為止），不依賴後面第一個分支長什麼樣子。
  const strategyStart = section.indexOf('      const tryStrategy =');
  const strategyEnd = section.indexOf('\n      };\n', strategyStart);
  assert.ok(strategyStart >= 0 && strategyEnd > strategyStart);
  const strategy = section.slice(strategyStart, strategyEnd + '\n      };\n'.length);
  let metaFailure;
  const ctx = { Error, metaDone: false, rejectMeta: err => { metaFailure = err; }, signal: null, throwIfCancelled() {},
    runAttempt: async () => { throw noExe; }, require: () => diagnostics, cleanupTempImport() {},
    isYouTubeAuthRequiredError: () => false, isYouTubeMusicPremiumError: () => false,
    log: { warn() {} }, cleanupOwnedTemporaryDownload() {}, tempImport: null, outputDir: '/tmp',
    ImportCancelledError: class extends Error {}, lastError: null, attemptErrors: [] };
  vm.runInNewContext(meta + strategy + '\nglobalThis.run = tryStrategy;', ctx);
  await assert.rejects(ctx.run({ id: 'standard' }, 'failed'), err => err === noExe);
  assert.equal(metaFailure, noExe);
});

test('YouTube import response and reportable log share a code without logging command data', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server/routes/api.js'), 'utf8');
  const section = src.slice(src.indexOf("router.post('/youtube',"), src.indexOf("router.post('/youtube/cancel',"));
  const start = section.lastIndexOf('  } catch (err) {') + '  } catch (err) {'.length;
  const end = section.indexOf('\n  }', start);
  const logs = [], response = {};
  const ctx = { ...diagnostics, req: { body: {} }, start: Date.now(), err: noExe, log: { error: (...data) => logs.push(data) },
    usageTelemetry: { recordOutcome() {} }, res: { status: code => ({ json: payload => Object.assign(response, { code, payload }) }) } };
  vm.runInNewContext(section.slice(start, end), ctx);
  assert.equal(response.code, 422);
  assert.equal(response.payload.code, 'YTDLP_MISSING');
  assert.match(logs[0][0], /yt-dlp\/runtime-start\/YTDLP_MISSING/);
  assert.doesNotMatch(JSON.stringify([logs, response]), /ExampleUser|spawn/i);
});
