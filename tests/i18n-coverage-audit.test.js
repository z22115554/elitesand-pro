'use strict';

// 2026-11-13 i18n 稽核的回歸測試：控制面板會直接顯示的訊息（含伺服器回傳的錯誤）
// 要在六種語言都翻得出來；介面文字改字時，對應的長尾翻譯也要跟著改。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const i18n = require('../public/js/i18n');
const LOCALES = ['en', 'ja', 'ko', 'zh-CN', 'es'];

// 獨立小字典常會用 row[index] || row[0]。檢查原始列，避免畫面有字就算通過。
// 只辨認既有語系代碼和字典的語序，略過一般選項陣列與動態展開的資料。
function checkLocaleLiterals(file, source) {
  const locales = i18n.LOCALES;
  const looksLikeLocales = has => has('zh-TW') && locales.filter(has).length >= locales.length - 1;
  const tree = acorn.parse(source, {
    ecmaVersion: 'latest', locations: true, allowReturnOutsideFunction: true, allowImportExportEverywhere: true,
  });
  const fail = node => assert.fail(`${file}:${node.loc.start.line} 缺少六語翻譯，請確認 ${i18n.LOCALES.join(', ')}（含西班牙文 es）`);
  const blank = n => !n || (n.type === 'Literal' && (n.value == null || !String(n.value).trim()));
  const translated = row => /\p{Script=Han}/u.test(row[0]?.value)
    && /\p{Script=Hangul}/u.test(row[3]?.value) && /\p{Script=Han}/u.test(row[4]?.value);
  function visit(node) {
    if (node.type === 'ObjectExpression' && node.properties.every(p => p.type === 'Property' && !p.computed)) {
      const entries = new Map(node.properties.map(p => [p.key.name ?? p.key.value, p.value]));
      if (looksLikeLocales(key => entries.has(key)) && locales.some(key => blank(entries.get(key)))) fail(node);
      // 同一本純陣列字典裡，技術名詞可能六欄都一樣，仍應提供完整欄位。
      const rows = [...entries.values()];
      if (rows.length >= 3 && rows.every(r => r.type === 'ArrayExpression')
          && rows.filter(r => translated(r.elements)).length > rows.length / 2) {
        for (const row of rows) {
          if (!row.elements.some(e => e?.type === 'SpreadElement') &&
              (row.elements.length !== locales.length || row.elements.some(blank))) fail(row);
        }
      }
    }
    if (node.type === 'ArrayExpression' && node.elements.every(e => e?.type !== 'SpreadElement')) {
      const codes = node.elements.map(e => e?.value);
      if (looksLikeLocales(key => codes.includes(key)) && locales.some(key => !codes.includes(key))) fail(node);
      if (translated(node.elements) && (codes.length !== i18n.LOCALES.length || node.elements.some(blank))) fail(node);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) { for (const entry of child) if (entry?.type) visit(entry); }
      else if (child?.type) visit(child);
    }
  }
  visit(tree);
}

test('新增介面字典不能漏掉西班牙文或退回五語陣列', () => {
  assert.deepEqual(i18n.LOCALES, ['zh-TW', ...LOCALES]);
  for (const dir of ['public/js', 'public/alert-show', 'tools/alert-show/src', 'tools/alert-demo', 'cloudflare/cards-worker/viewer', 'electron', 'server']) {
    const root = path.join(__dirname, '..', dir);
    if ((dir.startsWith('cloudflare/') || dir === 'tools/alert-demo') && !fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root, { recursive: true })) {
      if (!name.endsWith('.js') || name.endsWith('.min.js') || name.split(path.sep).some(p => p === 'vendor' || p === 'node_modules')) continue;
      if (dir === 'public/alert-show' && name === 'engine.js') continue; // 檢查 tools/alert-show/src 原始檔
      const source = fs.readFileSync(path.join(root, name), 'utf8');
      if (/zh-TW|\p{Script=Hangul}/u.test(source)) checkLocaleLiterals(dir + '/' + name, source);
    }
  }
});

test('即使會退回第一欄也要擋下缺譯，技術名稱與選單不誤判', () => {
  const row = "['儲存','Save','保存','저장','保存']";
  const complete = "['儲存','Save','保存','저장','保存','Guardar']";
  for (const code of [
    `const labels = { save: ${row} }; const text = labels.save[index] || labels.save[0];`,
    `const copy = { save: ${complete}, action: ${complete}, file: ['ZIP','ZIP','ZIP','ZIP','ZIP'] };`,
    "const copy = ['儲存','Save','保存','저장','保存','  '];",
    "const names = { 'zh-TW':'A', en:'A', ja:'A', ko:'A', 'zh-CN':'A' };",
    "const names = { 'zh-TW':'A', en:'A', ja:'A', ko:' ', 'zh-CN':'A', es:'A' };",
    "const locales = ['zh-TW','en','ja','ko','es'];",
    "const locales = ['zh-TW','en','ja','ko','zh-CN'];",
  ]) assert.throws(() => checkLocaleLiterals('test.js', code), /test\.js:1.*西班牙文/);
  checkLocaleLiterals('test.js', `// ${row}
    const settings = { title: ${complete}, sizes: ['XS','S','M','L','XL'] };
    const copy = { save: ${complete}, action: ${complete}, title: ['OBS','OBS','OBS','OBS','OBS','OBS'] };
    const values = [...settings.sizes, 'XXL'];`);
});

test('西文區分背景音樂與候補名單，提示不誤報已刪除獎勵或匯出授權', () => {
  const { es } = i18n.catalogs;
  for (const key of ['backup.bgmSaveFailed', 'backup.playlistReadFailed']) {
    assert.match(es[key], /música de fondo/);
    assert.doesNotMatch(es[key], /lista de espera/);
  }
  for (const key of ['backup.playerModeReadFailed', 'backup.stateReadFailed', 'backup.songNotesReadFailed']) {
    assert.match(es[key], /No se pudieron leer/);
  }
  assert.match(es['diagnostics.exportAccess'], /autorización para exportar/);
  const reward = es['practice.cards.shows.createdUnconfirmed'];
  assert.match(reward, /ya no está en Twitch/);
  assert.match(reward, /\{count\} canjes/);
  assert.doesNotMatch(reward, /eliminó/);
  for (const [key, text] of Object.entries(es)) {
    if (/^(pin\.|diagnostics\.export|system\.obsLauncherCopy|autoSync\.versionMismatch|announcements\.unavailable)/.test(key)) {
      assert.doesNotMatch(text, /\b(Ingrese|Revise|Verifique|Utilice|Pulse|Seleccione|Exporte|Intente|usted)\b/i, key);
    }
  }
});

test('混音六語涵蓋動態提示與內建音色，保留相同的插值參數', () => {
  const js = path.join(__dirname, '../public/js');
  const base = i18n.catalogs['zh-TW'];
  const fields = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  for (const key of Object.keys(base).filter(k => k.startsWith('vocal.'))) {
    for (const lang of LOCALES) {
      const text = i18n.catalogs[lang][key];
      assert.ok(text?.trim(), lang + ' ' + key);
      assert.deepEqual(fields(text), fields(base[key]), lang + ' ' + key);
      if (lang === 'en' || lang === 'ko' || lang === 'es') assert.doesNotMatch(text, /\p{Script=Han}/u, key);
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

test('媒體庫歌曲列：六語保留原歌手名，未知歌手仍翻譯', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<body\b[^>]*\bdata-i18n-auto/);
  const source = read('media-library.js');
  const slice = (from, to) => {
    const start = source.indexOf('  function ' + from + '('), end = source.indexOf('  function ' + to + '(');
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  const autoModule = { exports: {} };
  new Function('window', 'module', read('i18n-auto.js'))({}, autoModule);
  let elements = [], nodes = [];
  const body = {
    matches: query => query === '[data-i18n-auto]', closest: () => null,
    querySelectorAll: query => query === '*' ? elements : [],
    getAttribute: () => null, hasAttribute: () => false,
  };
  const document = {
    readyState: 'loading', addEventListener() {}, documentElement: {},
    querySelectorAll: query => query === '[data-i18n-auto]' ? [body] : [],
    createTreeWalker(root) {
      assert.equal(root, body);
      let index = 0;
      return { nextNode: () => nodes[index++] || null };
    },
    createElement(tag) { assert.equal(tag, 'div'); return { dataset: {}, classList: { add() {} }, innerHTML: '' }; },
  };
  const events = new Map();
  const window = {
    I18nAutoRows: autoModule.exports,
    addEventListener(type, handler) { events.set(type, handler); },
    dispatchEvent(event) { events.get(event.type)?.(event); },
  };
  const module = { exports: {} };
  function CustomEvent(type, options) { this.type = type; this.detail = options.detail; }
  new Function('window', 'document', 'module', 'require', 'NodeFilter', 'CustomEvent', read('i18n.js'))(
    window, document, module, () => autoModule.exports, { SHOW_TEXT: 4 }, CustomEvent,
  );
  const translate = window.I18n.translate;
  const deps = {
    document, escapeHtml: value => String(value ?? ''), safeHttpUrl: () => '',
    restorePendingIds: new Map(), canReorderCollection: () => false, lyricsLevel: () => 'none',
    viewMode: 'list', selectedIds: new Set(), hasBacking: () => false, coverProgressHtml: () => '',
    missingAudioHtml: () => '', playlistButtonHtml: () => '', editButtonHtml: () => '',
    removeButtonHtml: () => '', separationButtonHtml: () => '', tx: window.I18n.t, tr: translate,
  };
  const renderRow = new Function(...Object.keys(deps), slice('fmtDuration', 'fmtDate') +
    slice('renderLibraryRow', 'renderVirtualWindow') + '\nreturn renderLibraryRow;')(...Object.values(deps));
  const cache = [
    { id: 'a', title: 'Fixture', artist: '首頁', duration: 0 },
    { id: 'b', title: 'Fixture', artist: 'Home', duration: 0 },
    { id: 'c', title: 'Fixture unknown', artist: '', duration: 0 },
    { id: 'd', title: 'Fixture timed', artist: '首頁', duration: 185 },
  ];
  function applyView() {
    elements = []; nodes = [];
    for (const item of cache) {
      const match = renderRow(item).innerHTML.match(/<div class="lib-sub"([^>]*)>([^<]*)<\/div>/);
      assert.ok(match);
      const element = {
        matches: selector => selector === '[data-i18n-skip]' && /\bdata-i18n-skip(?:\s|$|=)/.test(match[1]),
        closest(selector) { return selector.split(',').some(part => this.matches(part)) ? this : null; },
        getAttribute: () => null, hasAttribute: () => false,
      };
      elements.push(element);
      nodes.push({ nodeType: 3, parentElement: element, nodeValue: match[2] });
    }
  }
  const localeHandler = source.match(/window\.addEventListener\('i18n:change', \(\) => \{ renderPlaylistChips\(\); if \(cache\.length\) applyView\(\); \}\);/);
  assert.ok(localeHandler, '語系切換必須重畫未知歌手的明確翻譯');
  new Function('window', 'cache', 'renderPlaylistChips', 'applyView', localeHandler[0])(
    window, cache, () => {}, applyView,
  );
  for (const locale of [...window.I18n.LOCALES, 'en', 'zh-TW']) {
    window.I18n.setLocale(locale, { persist: false, updateQuery: false });
    window.I18n.applyAuto(body);
    assert.deepEqual(nodes.map(node => node.nodeValue), [
      '首頁', 'Home', translate('未知歌手'), '首頁 · 3:05',
    ], locale);
  }
});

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

test('伺服器回給面板的常見錯誤訊息六種語言都有翻譯', () => {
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

test('播放清單：六語翻譯歌手狀態與翻唱標示，不翻譯原始名稱', () => {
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
    es: ['Artista original sin confirmar', 'Artista desconocido', 'Versión de '],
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

test('控制面板動態訊息（含變數）六種語言都有翻譯', () => {
  for (const text of [
    '「Lemon」分離完成，已改用伴奏軌播放',
    '已加入 BGM 清單：Song A',
    '已驗證並套用「Noto Sans TC」本機字型',
    'OBS 正在推流；直播 Session 已自動同步（已開台 01:02:03）。',
    '要設定 PIN 嗎？',
    '已讀',
  ]) assertTranslates(text);
});

test('功能建議：重現步驟與實際結果有六語填寫提示，預設先隱藏', () => {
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
    es: [/sugerencia de función/, /cómo trabajas actualmente/, /limitaciones o dificultades/],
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
    "zh-CN": "公开点歌网址与待确认的观众点歌不包含在备份中。换新电脑后，请在开播前确认分享网址与二维码。",
    es: "La copia de seguridad no incluye la URL de peticiones públicas ni las peticiones del público pendientes de aprobación. Al cambiar de equipo, comprueba el enlace compartido y el código QR antes de iniciar el directo."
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
  for (const locale of ['en', 'ja', 'ko', 'zh-CN', 'es', 'zh-TW']) {
    assert.equal(window.I18n.catalogs[locale]['backup.publicRequestMoveNote'], expected[locale]);
    window.I18n.setLocale(locale, { persist: false, updateQuery: false });
    assert.equal(element.textContent, expected[locale], locale);
  }
});

test('媒體庫加入歌單：六語介面保留自訂歌單原名及對應勾選 ID', () => {
  const vm = require('node:vm');
  const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<body\b[^>]*\bdata-i18n-auto/);
  let observe, pending = [];
  class Element {
    constructor(tag) { this.tagName = tag; this.nodeType = 1; this.attrs = new Map(); this.dataset = {}; this.children = []; this.style = {}; this.handlers = {}; }
    getAttribute(key) { const d = key.startsWith('data-') ? key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()) : null; return d && Object.hasOwn(this.dataset, d) ? this.dataset[d] : this.attrs.get(key) ?? null; }
    hasAttribute(key) { return this.getAttribute(key) !== null; }
    setAttribute(key, value) { this.attrs.set(key, String(value)); }
    get textContent() { return this.children.map(n => n.nodeType === 3 ? n.nodeValue : n.textContent).join(''); }
    set textContent(value) { this.children = []; if (value) this.appendChild({nodeType: 3, nodeValue: String(value)}); }
    appendChild(n) { n.parentElement = this; this.children.push(n); if (this.closest('[data-i18n-auto]')) pending.push({type:'childList', addedNodes:[n]}); return n; }
    remove() { const parent = this.parentElement; if (parent) parent.children = parent.children.filter(n => n !== this); this.parentElement = null; }
    matches(query) { return query.split(',').some(raw => { const s = raw.trim(); if (s === '*') return true; if (s[0] === '#') return this.getAttribute('id') === s.slice(1); if (s[0] === '.') return (this.className || '').split(' ').includes(s.slice(1)); const a = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(s); return a ? this.hasAttribute(a[1]) && (a[2] === undefined || this.getAttribute(a[1]) === a[2]) : s === this.tagName; }); }
    closest(selector) { for (let n = this; n; n = n.parentElement) if (n.matches(selector)) return n; return null; }
    querySelectorAll(selector) { return this.children.flatMap(n => n.nodeType === 1 ? [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)] : []); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(event, fn) { this.handlers[event] = fn; }
    focus() { document.activeElement = this; }
    getBoundingClientRect() { return { top: 0, left: 0, right: 200, bottom: 120, width: 200, height: 120 }; }
  }
  const body = new Element('body'); body.setAttribute('data-i18n-auto', '');
  const document = { body, documentElement: new Element('html'), readyState:'complete', activeElement:null,
    querySelectorAll: selector => [...(body.matches(selector) ? [body] : []), ...body.querySelectorAll(selector)],
    createElement: tag => new Element(tag),
    createTreeWalker(root) { const texts = node => node.children.flatMap(n => n.nodeType === 3 ? [n] : texts(n)); const nodes = texts(root); let at = 0; return {nextNode: () => nodes[at++] || null}; }
  };
  const window = { navigator: {language:'zh-TW'}, dispatchEvent() {} };
  const localeVM = vm.createContext({window, document, NodeFilter:{SHOW_TEXT:4}, MutationObserver: class { constructor(fn) { observe = fn; } observe() {} }, CustomEvent: class {}});
  vm.runInContext(read('i18n-auto.js'), localeVM); vm.runInContext(read('i18n.js'), localeVM);
  const I18n = window.I18n;
  const flush = () => { const records = pending; pending = []; if (records.length) observe(records); };
  const names = ['首頁', 'Home', 'ホーム', '홈', '首页'];
  const playlists = names.map((name, i) => ({id:'collection-'+i, name, trackIds: i%2 ? ['other-song'] : ['song-1']}));
  const calls = [];
  const SocketClient = {sendWithCallback(event, data, cb) { calls.push([event, data.id, Array.from(data.trackIds)]); const p = playlists.find(p => p.id === data.id); assert.ok(p); cb({ok:true, playlist:{...p, trackIds:event.endsWith('addTracks') ? [...p.trackIds, 'song-1'] : p.trackIds.filter(id => id !== 'song-1')}}); }};
  const source = read('media-library.js');
  const start = source.indexOf('  function closePlaylistPopover() {'), end = source.indexOf("  document.addEventListener('pointerdown'", start);
  assert.ok(start >= 0 && end > start);
  const ctx = vm.createContext({document, savedPlaylists: playlists, playlistPopover: null, bgmTrackIds:['song-1'], SocketClient,
    tx:(key, vars) => I18n.t(key, vars), renderPlaylistChips(){}, requestAnimationFrame: fn => fn()});
  vm.runInContext(source.slice(start, end), ctx);
  const anchor = {getBoundingClientRect:()=>({bottom:80,right:230})};
  const open = lang => { I18n.setLocale(lang,{persist:false,updateQuery:false}); ctx.openPlaylistPopover({id:'song-1'},anchor); flush(); return ctx.playlistPopover; };
  const labels = pop => pop.querySelectorAll('label').slice(0,5).map(row => row.querySelector('span').textContent);
  for (const lang of I18n.LOCALES) {
    const pop = open(lang);
    assert.deepEqual(labels(pop),names,lang);
    assert.equal(pop.getAttribute('aria-label'),I18n.t('library.playlists.addTo'));
    assert.equal(pop.querySelectorAll('label')[5].querySelector('span').textContent,I18n.t('bgm.playlistTitle'));
    assert.equal(document.activeElement,pop.querySelector('input'));
  }
  const pop = open('en');
  for (const lang of I18n.LOCALES) { I18n.setLocale(lang,{persist:false,updateQuery:false}); flush(); assert.deepEqual(labels(pop),names,lang); }
  const checks = pop.querySelectorAll('input').slice(0,5);
  checks.forEach((cb,i) => { assert.equal(cb.checked,i%2===0); cb.checked=!cb.checked; cb.handlers.change(); assert.equal(cb.disabled,false); });
  assert.deepEqual(calls,names.map((_,i)=>[i%2?'savedPlaylists:addTracks':'savedPlaylists:removeTracks','collection-'+i,['song-1']]));
  assert.deepEqual(playlists.map(p=>p.name),names);
});

test('介面、長尾提示與版本說明的所有語系均保留相同變數', () => {
  const auto = require('../public/js/i18n-auto');
  const news = require('../public/js/whats-new-data');
  const fields = text => (text.match(/\{\w+\}/g) || []).sort();
  function check(key, row) {
    assert.equal(row.length, i18n.LOCALES.length, key);
    const expected = fields(row[0]);
    i18n.LOCALES.forEach((locale, i) => {
      const value = row[i];
      assert.ok(typeof value === 'string' && value.trim(), key + ' ' + locale);
      assert.deepEqual(fields(value), expected, key + ' ' + locale);
    });
  }
  for (const key of Object.keys(i18n.catalogs['zh-TW'])) {
    check(key, i18n.LOCALES.map(locale => i18n.catalogs[locale][key]));
  }
  for (const [source, row] of Object.entries(auto)) check(source, row);
  for (const item of [...news.UNRELEASED, ...news.RELEASES.flatMap(release => release.items)]) {
    for (const field of [item.title, item.desc]) {
      check(item.title[0], field);
      assert.equal(news.text(field, 'es'), field[i18n.LOCALES.indexOf('es')]);
    }
  }
});

test('西文面板、遙控器、提詞器與 OBS 使用同一語系，保留原始曲名和語系釘選', () => {
  const obs = require('../server/utils/obs-locale');
  const locales = i18n.LOCALES;
  assert.deepEqual(obs.LOCALES, locales);
  for (const [page, count] of [['index', 2], ['controller', 1], ['prompter', 1]]) {
    const html = fs.readFileSync(path.join(__dirname, '../public', page + '.html'), 'utf8');
    const menus = html.match(/<select\b[^>]*(?:data-i18n-locale|id="obs-locale")[^>]*>[\s\S]*?<\/select>/g);
    assert.equal(menus?.length, count, page);
    for (const menu of menus) {
      assert.equal((menu.match(/<option value="es">Español<\/option>/g) || []).length, 1, page);
    }
  }
  const original = i18n.current();
  const opts = { persist: false, updateQuery: false };
  try {
    for (const input of ['es-MX', 'es_ES', 'es-419', 'ES']) {
      assert.equal(i18n.setLocale(input, opts), 'es');
      assert.equal(i18n.t('nav.settingsTop'), 'Ajustes');
      const song = 'Café · 首頁';
      assert.ok(i18n.t('controller.nextUp', { title: song }).includes(song));
      const url = new URL(i18n.localizeUrl('http://localhost:3000/display?layer=back'));
      assert.equal(url.searchParams.get('lang'), 'es');
      assert.equal(url.searchParams.get('layer'), 'back');
    }
    assert.equal(obs.effectiveLocale('follow', 'es'), 'es');
    assert.equal(obs.effectiveLocale('es', 'en'), 'es');
    assert.equal(obs.effectiveLocale('ja', 'es'), 'ja');
  } finally {
    i18n.setLocale(original, opts);
  }
});
