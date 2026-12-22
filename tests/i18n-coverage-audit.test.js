'use strict';

// 2026-11-13 i18n 稽核的回歸測試：控制面板會直接顯示的訊息（含伺服器回傳的錯誤）
// 要在五種語言都翻得出來；介面文字改字時，對應的長尾翻譯也要跟著改。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const i18n = require('../public/js/i18n');
const LOCALES = ['en', 'ja', 'ko', 'zh-CN'];

test('混音五語涵蓋動態提示與內建音色，保留相同的插值參數', () => {
  const js = path.join(__dirname, '../public/js');
  const base = i18n.catalogs['zh-TW'];
  const fields = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  for (const key of Object.keys(base).filter(k => k.startsWith('vocal.'))) {
    for (const lang of LOCALES) {
      const text = i18n.catalogs[lang][key];
      assert.ok(text?.trim(), lang + ' ' + key);
      assert.deepEqual(fields(text), fields(base[key]), lang + ' ' + key);
      if (lang === 'en' || lang === 'ko') assert.doesNotMatch(text, /\p{Script=Han}/u, key);
    }
  }
  for (const file of fs.readdirSync(js).filter(f => /^vocal-.*\.js$/.test(f) || f === 'app-playback.js')) {
    const source = fs.readFileSync(path.join(js, file), 'utf8');
    for (const [, key, tw] of source.matchAll(/\bvx\('([^']+)',\s*'([^']+)'/g))
      assert.equal(base['vocal.' + key], tw, file + ' ' + key);
  }
  for (const preset of require('../public/js/vocal-presets').list) {
    assert.equal(base['vocal.studio.tone.' + preset.id], preset.name);
    assert.equal(base['vocal.studio.description.' + preset.id], preset.description);
  }
});

function assertTranslates(text) {
  for (const locale of LOCALES) {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    const translated = i18n.translate(text);
    assert.notEqual(translated, text, `${locale} 沒有翻譯：${text}`);
  }
  i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
}

test('遙控器與提詞器只翻譯歌名的空白提示，不覆寫已載入的曲名', () => {
  for (const [file, id] of [['controller.html', 'track-title'], ['prompter.html', 'pt-np-title']]) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
    const title = html.match(new RegExp('<div([^>]* id="' + id + '"[^>]*)>([^]*?)</div>'));
    assert.ok(title, file + ' 找不到曲名');
    // 播放器設 textContent 後子節點會移除；下一次 I18n.apply 不應再翻譯容器本身。
    assert.doesNotMatch(title[1], /\sdata-i18n=/);
    assert.match(title[2], /data-i18n="player\.noTrack"/);
  }
});

test('歌詞拖放提示改字後，翻譯要跟著對得上', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const hint = html.match(/<span data-i18n="livePrep\.lyricUploadHint">([^<]+)<\/span>\s*\(\.lrc \/ \.srt \/ \.vtt \/ \.krc\)/);
  assert.ok(hint, 'index.html 找不到歌詞拖放提示');
  for (const locale of i18n.LOCALES) {
    assert.ok(i18n.catalogs[locale]['livePrep.lyricUploadHint'], `${locale} 缺少 livePrep.lyricUploadHint`);
  }
});

test('伺服器回給面板的常見錯誤訊息五種語言都有翻譯', () => {
  for (const text of [
    '請提供有效的 YouTube 連結',
    '請上傳至少一個音訊檔案',
    '無法解析歌詞內容，請確認格式正確',
    '播放清單已達 2000 首上限',
    '需要正確的 PIN 才能執行此操作',
    '這首歌已不在媒體庫裡，無法加入播放清單',
    '無法取得影片資訊。可能需要 cookies 認證，請參考 yt-dlp 文件設定 cookies。',
    '目前只在直播期間接受點歌',
    '磁碟空間不足：需要約 3GB，目前可用約 512MB。請清出空間後再試一次。',
  ]) assertTranslates(text);
});

test('OBS 背景圖：翻譯上傳文字時，不能用 textContent 取代包含選檔控制項的標籤', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const label = html.match(/<label\b[^>]*>[\s\S]*?<\/label>/g)
    .find(part => part.includes('id="display-bg-upload"'));
  assert.ok(label, '上傳背景圖必須連到選檔控制項');
  assert.doesNotMatch(label, /^<label\b[^>]*\sdata-i18n=/);
  assert.match(label, /<span\b[^>]*\sdata-i18n="display\.uploadBgImage"[^>]*>[^<]+<\/span>/);
  assert.match(label, /<input\b[^>]*id="display-bg-upload"[^>]*type="file"/);
  for (const locale of i18n.LOCALES) {
    assert.ok(i18n.catalogs[locale]['display.uploadBgImage'], locale);
  }
});

test('控制面板動態訊息（含變數）五種語言都有翻譯', () => {
  for (const text of [
    '「Lemon」分離完成，已改用伴奏軌播放',
    '已加入 BGM 清單：Song A',
    '已驗證並套用「Noto Sans TC」本機字型',
    'OBS 正在推流；直播 Session 已自動同步（已開台 01:02:03）。',
    '要設定 PIN 嗎？',
    '已讀',
  ]) assertTranslates(text);
});
