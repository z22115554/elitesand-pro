'use strict';
// 導播台畫面上真的會出現的完整句子，切到其他語言時不可以留下沒翻的繁中。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '../live-stage');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function localeFor(lang) {
  const box = {
    location: { search: `?lang=${lang}` }, URLSearchParams,
    MutationObserver: class { observe() {} disconnect() {} },
    document: { documentElement: {}, addEventListener() {} },
  };
  box.window = box;
  vm.createContext(box);
  vm.runInContext(read('live-stage/stage-locale.js'), box);
  for (const file of fs.readdirSync(dir)) if (/^lang-.*\.js$/.test(file)) vm.runInContext(read(`live-stage/${file}`), box);
  return box.StageLocale;
}

const affects = '正在使用同一個 VTS 畫面的直播或錄影也會受到影響。';
const consent = `導播台可調整視窗大小、移動或縮放角色。${affects}\n\n首次使用可能需要在 VTS 授權。換歌沿用本次選擇，重開導播台會再詢問。`;
const SHOWN = [
  '無法儲存角色畫質偏好。', 'OBS 的播出場景已改變，未執行操作。', '請直接點選操作按鈕。',
  `會套用「畫質 2160 px」。${consent}`, `會套用「畫質 2160 px」和「穩定角色」。${consent}`, `會套用「自動調整視窗」和「穩定角色」。${consent}`,
  '將切換 OBS 目前的「未知場景」。角色會先淡出，等 VTS 就緒再出現。若正在直播或錄影，播出畫面會立即改變。',
  '已匯入並更新 4 項快捷鍵。略過 3 個未收錄的操作。', '將變更 4 項快捷鍵。略過 3 個未收錄的操作。檔案未列出的操作會保留。',
  'Space 已用於「播放／暫停（專業）」。改綁到「直接切換」將解除原設定。',
  '播放／暫停（Space）', '自動轉場（Space 或 Enter）', '直接切換（Enter）',
  '此舞台沒有獨立燈區', ' · 目前設定或舞台不支援', '燈控與演出 · 接管', '白棚保留棚燈與專屬運鏡',
  '3 曲 · 40 鏡 · 平均 4.2 秒 · CUT 33%', 'LINE　·　雙擊編輯這句歌詞', '0:12  CAM 1 · 緩推 · 已鎖定', '全身 ＋ CAM 2 半身',
  '第 3 版，保留已鎖定鏡頭與手動設定', '目前手動控制，定位或編輯將恢復自動導播',
  '輕柔', '收束', '重拍', '漸強', '強拍密集', '平穩',
  '副歌前仰升蓄力', '副歌前斜切收臉', '副歌前壓縮蓄力', '高角廣角釋放', '低角大弧展開', '高空俯衝展開', '固定半身救場',
  '載入 PNG、JPEG、WebP、MP4 或 WebM', '點拍 120 BPM', '播放目前歌曲', '暫停目前歌曲', ...['強調色', '正文字色', '進度色', '字幕描邊'].flatMap((name) => [`${name}色碼`, `${name}恢復自動`]),
  '散景強度 · 恢復自動',
];
// 主控台與桌面程式回給導播台的錯誤：直接從原始碼取，新增一句就會被檢查。
for (const [file, pattern] of [
  ['public/js/app-live-stage.js', /reply\(false, '([^']+)'\)/g],
  ['live-stage/integrations/host/gpu-preload.cjs', /error:'([^']+)'/g],
  ['live-stage/integrations/host/stage-gpu.cjs', /fail\('([^']+)'\)/g],
]) {
  const found = [...read(file).matchAll(pattern)].map((match) => match[1]);
  assert.ok(found.length, file);
  SHOWN.push(...found);
}

for (const [lang, left] of [['en', /[\u3040-\u30ff\u3400-\u9fff]/], ['ko', /[\u3040-\u30ff\u3400-\u9fff]/]]) {
  test(`導播台訊息在 ${lang} 不留中文`, () => {
    const locale = localeFor(lang);
    for (const text of new Set(SHOWN)) assert.doesNotMatch(locale.t(text), left, text);
  });
}

test('日文與簡中每一句都換過字，連續句子在英文有空格', () => {
  const ja = localeFor('ja'), cn = localeFor('zh-CN'), en = localeFor('en');
  for (const text of new Set(SHOWN)) {
    // 只有漢字且兩地寫法相同的短詞（重拍）簡中會跟原文一樣，日文不會。
    assert.notEqual(ja.t(text), text, text);
    assert.doesNotMatch(cn.t(text), /[請開關選畫換將檔導無輸鏡題場燈]/, text);
  }
  assert.equal(en.t('沒有需要變更的按鍵。略過 3 個未收錄的操作。'), 'No changes needed. Skipped 3 unknown actions.');
});

test('Live Stage 新手教學引用的 VTS、追蹤與 OBS 按鈕符合導播台五語文字', () => {
  const { catalogs, LOCALES } = require('../public/js/i18n');
  const labels = {
    'stage.input.2': ['連接 VTS'],
    'stage.position.tip': ['啟用追蹤'],
    'stage.obs.3': ['直播設定', '直播連線', '開始輸出舞台', '連接 OBS'],
  };
  for (const lang of LOCALES) {
    const stage = localeFor(lang);
    for (const [key, actions] of Object.entries(labels)) {
      for (const action of actions) {
        const label = stage.t(action);
        assert.ok(catalogs[lang][key].includes(label), `${lang} ${key} 應顯示「${label}」`);
      }
    }
  }
});
