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

test('播放清單：五語翻譯歌手狀態與翻唱標示，不翻譯原始名稱', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
  const source = read('app-playlist.js'), dict = read('i18n.js');
  const exclude = dict.match(/const AUTO_EXCLUDE = \[([\s\S]*?)\]\.join/);
  assert.ok(exclude && exclude[1].includes("'.pi-artist'"), '歌手欄原文仍須排除自動翻譯');
  const autoModule = { exports: {} };
  new Function('window', 'module', read('i18n-auto.js'))({}, autoModule);
  const events = new Map();
  const window = {
    I18nAutoRows: autoModule.exports,
    addEventListener(type, handler) { events.set(type, handler); },
    dispatchEvent(event) { events.get(event.type)?.(event); },
  };
  function CustomEvent(type, options) { this.type = type; this.detail = options.detail; }
  new Function('window', 'document', 'module', 'require', 'CustomEvent', dict)(
    window, undefined, { exports: {} }, () => autoModule.exports, CustomEvent,
  );
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;
  const esc = read('shared-utils.js').match(/  function escapeHtml\(str\) \{[\s\S]*?\n  \}/);
  assert.ok(esc);
  const escapeHtml = new Function(esc[0] + '\nreturn escapeHtml;')();
  const freshStart = source.indexOf('  function playlistItemMarkup(');
  const helperStart = source.indexOf('  function playlistArtistText(');
  const freshEnd = source.indexOf('  // 量測單一', freshStart);
  const reuseStart = source.indexOf("        const artistSpan = node.querySelector('.pi-artist span');");
  const reuseEnd = source.indexOf('        // 補檔進度', reuseStart);
  assert.ok(freshStart >= 0 && freshEnd > freshStart && reuseStart >= 0 && reuseEnd > reuseStart);
  const hooks = new Function('window', 't', 'escapeHtml', 'safeHttpUrl',
    source.slice(helperStart < 0 ? freshStart : helperStart, freshEnd) +
    '\nreturn { fresh: playlistItemMarkup, reuse(track, node) {' + source.slice(reuseStart, reuseEnd) + '} };'
  )(window, t, escapeHtml, () => '');
  const performer = String.fromCharCode(36) + '& {name} "B"';
  const tracks = [
    { title: 'Fixture', artist: '', needsArtistConfirmation: true, performer: '首頁' },
    { title: 'Fixture', artist: '' },
    { title: 'Fixture', artist: '首頁 & <sample>', performer },
    { title: 'Fixture', artist: '原唱待確認', performer: 'Home' },
  ];
  const spans = tracks.map(() => ({ textContent: '' }));
  const reuse = () => tracks.forEach((track, index) => hooks.reuse(track, { querySelector: () => spans[index] }));
  const localeHandler = source.match(/window\.addEventListener\('i18n:change', renderPlaylist\);/);
  assert.ok(localeHandler);
  new Function('window', 'renderPlaylist', localeHandler[0])(window, reuse);
  const labels = {
    'zh-TW': ['原唱待確認', '未知歌手', '翻唱：'],
    en: ['Original artist unconfirmed', 'Unknown artist', 'Cover: '],
    ja: ['原唱歌手を確認中', '不明なアーティスト', 'カバー: '],
    ko: ['원곡 가수 확인 대기', '알 수 없는 아티스트', '커버: '],
    'zh-CN': ['原唱待确认', '未知歌手', '翻唱：'],
  };
  function verify(locale) {
    const [unconfirmed, unknown, cover] = labels[locale];
    const expected = [
      unconfirmed + ' · ' + cover + '首頁', unknown,
      '首頁 & <sample> · ' + cover + performer,
      '原唱待確認 · ' + cover + 'Home',
    ];
    const fresh = tracks.map(track => {
      const html = hooks.fresh(track, 0, 'fixture', false, false, '');
      const artist = html.match(/<div class="pi-artist marquee-text"><span>(.*?)<\/span><\/div>/);
      assert.ok(artist);
      return artist[1];
    });
    assert.deepEqual({ reused: spans.map(span => span.textContent), fresh }, {
      reused: expected, fresh: expected.map(escapeHtml),
    }, locale);
  }
  for (const locale of [...window.I18n.LOCALES, 'en', 'zh-TW']) {
    window.I18n.setLocale(locale, { persist: false, updateQuery: false });
    verify(locale);
  }
  // The pre-i18n fallback keeps the original Traditional Chinese wording.
  window.I18n = undefined;
  reuse();
  verify('zh-TW');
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

test('功能建議：重現步驟與實際結果有五語填寫提示，預設先隱藏', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const hint = html.match(/<div id="feedback-suggestion-hint"><p id="feedback-suggestion-text" class="field-hint" data-i18n="feedback\.suggestionHint" hidden>([^<]+)<\/p><\/div>/);
  assert.ok(hint, '功能建議需要在原有回報欄位旁顯示填寫提示');
  assert.equal((html.match(/id="feedback-suggestion-hint"/g) || []).length, 1);
  const suggestion = html.match(/<option\b[^>]*value="feature-request"[^>]*data-i18n="feedback\.typeFeature"/);
  const steps = html.match(/<textarea\b[^>]*id="feedback-steps"[^>]*><\/textarea>/);
  const actual = html.match(/<textarea\b[^>]*id="feedback-actual"[^>]*><\/textarea>/);
  assert.ok(suggestion && steps && actual);
  assert.ok(suggestion.index < hint.index && hint.index < steps.index && steps.index < actual.index);
  for (const field of [steps, actual]) {
    assert.match(field[0], /\baria-describedby="feedback-suggestion-hint"/);
  }

  const key = 'feedback.suggestionHint';
  const expected = {
    'zh-TW': [/功能建議/, /目前的操作方式/, /現有的限制或不便/],
    en: [/feature request/, /current workflow/, /limitations or difficulties/],
    ja: [/機能の提案/, /現在の操作の流れ/, /現状の制約や不便な点/],
    ko: [/기능 제안/, /현재 작업 방식/, /제약이나 불편한 점/],
    'zh-CN': [/功能建议/, /目前的操作方式/, /现有的限制或不便/],
  };
  assert.equal(i18n.catalogs['zh-TW'][key], hint[1]);
  try {
    for (const locale of i18n.LOCALES) {
      i18n.setLocale(locale, { persist: false, updateQuery: false });
      const text = i18n.t(key);
      assert.equal(text, i18n.catalogs[locale][key], locale);
      for (const pattern of expected[locale]) assert.match(text, pattern, locale);
    }
  } finally {
    i18n.setLocale('zh-TW', { persist: false, updateQuery: false });
  }
});

test('換機備份頁在匯出與還原前以目前語言提示公開點歌網址和待確認清單不隨備份', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const card = html.match(/<section\b[^>]*id="machine-backup-card"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(card, '找不到換機備份區');
  const hint = card[0].match(/<p\b([^>]*\sdata-i18n="backup\.publicRequestMoveNote"[^>]*)>([^<]+)<\/p>/);
  assert.ok(hint, '找不到換機點歌提示');
  assert.doesNotMatch(hint[1], /\shidden(?:\s|=|$)/);
  for (const id of ['backup-export-btn', 'backup-restore-pick-btn']) {
    const button = card[0].indexOf('id="' + id + '"');
    assert.ok(button >= 0 && hint.index < button, id);
  }
  const expected = {
    "zh-TW": "公開點歌網址與待確認的觀眾點歌不包含在備份中。換新電腦後，請在開台前確認分享網址與 QR Code。",
    "en": "The public song request URL and pending viewer song requests are not included in the backup. After moving to a new computer, check the share link and QR code before going live.",
    "ja": "公開リクエストページの URL と承認待ちの視聴者リクエストはバックアップに含まれません。新しいパソコンに移行したら、配信前に共有リンクと QR コードを確認してください。",
    "ko": "공개 신청곡 페이지의 URL과 승인 대기 중인 시청자 신청곡은 백업에 포함되지 않습니다. 새 컴퓨터로 옮긴 후 방송을 시작하기 전에 공유 링크와 QR 코드를 확인하세요.",
    "zh-CN": "公开点歌网址与待确认的观众点歌不包含在备份中。换新电脑后，请在开播前确认分享网址与二维码。"
  };
  assert.equal(hint[2], expected['zh-TW']);
  const element = {
    textContent: hint[2],
    getAttribute(name) { return name === 'data-i18n' ? 'backup.publicRequestMoveNote' : null; },
  };
  const document = {
    readyState: 'loading', documentElement: {}, addEventListener() {},
    querySelectorAll(selector) { return selector.includes('[data-i18n]') ? [element] : []; },
  };
  const window = {};
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
  require('node:vm').runInNewContext(source, { document, window });
  for (const locale of ['en', 'ja', 'ko', 'zh-CN', 'zh-TW']) {
    assert.equal(window.I18n.catalogs[locale]['backup.publicRequestMoveNote'], expected[locale]);
    window.I18n.setLocale(locale, { persist: false, updateQuery: false });
    assert.equal(element.textContent, expected[locale], locale);
  }
});
