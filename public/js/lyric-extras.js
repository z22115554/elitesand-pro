/**
 * Elitesand Pro 控制面板 — 歌詞選擇器 + 歌詞外觀設定
 *
 * 這個模組是「附加」在 app.js 之上的，不修改既有播放邏輯。
 * 透過全域 SocketClient 與後端溝通，操作以下新功能：
 *  1. 歌詞選擇器：列出各 API 來源的候選歌詞供手動挑選（問題 6）
 *  2. 歌詞外觀/位置設定：字體、顏色、陰影、邊框、位置、保留句數（問題 5）
 *
 * 依賴的全域：SocketClient（socket-client.js）
 */
(function () {
  'use strict';

  if (typeof SocketClient === 'undefined') {
    console.warn('[Extras] SocketClient 未載入，附加功能停用');
    return;
  }

  const { escapeHtml } = SharedUtils;

  const LS_SETTINGS = 'vk-lyric-settings';

  // ═══════════════════════════════════════════
  // 歌詞外觀/位置設定
  // ═══════════════════════════════════════════

  const { DEFAULT_SETTINGS, TEMPLATE_IDS, templateDefaults, normalizeAnchor, MAX_OFFSET, PADDING_LOCKED_TEMPLATES, PADDING_X_LOCKED_TEMPLATES } = LyricTemplateDefaults;

  // 將模板的「設定頁能力」集中在這裡。新增模板時，只需補上預設值、這份描述，
  // 以及一張 data-template 對應的卡片；設定頁不需要再散落模板名稱判斷。
  const TEMPLATE_UI = {
    classic: { label: '經典疊層', description: '完整歌詞畫面，適合需要看見歷史行、拼音或諧音的演出。', scope: '可調：九宮格位置、字型、歷史行、拼音與諧音、描邊與陰影。', positionMode: 'grid', supportsIntensity: false, supportsClassicControls: true },
    pulse: { label: '星砂流光', description: '明亮聚焦的單句演出，適合主唱與節奏感明確的歌曲。', scope: '可調：舞台位置、字型、配色、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
    facet: { label: '折光階梯', description: '段落感清楚、節奏分明的歌詞動畫。', scope: '可調：舞台位置、字型、配色、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
    drift: { label: '斜拍告白', description: '斜向節拍與逐字律動，適合節奏鮮明的歌曲。', scope: '可調：舞台位置、字型、配色、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: false, supportsClassicControls: false },
    aura: { label: '潮汐心景', description: '沉浸式的慢節奏氛圍，適合抒情與敘事歌曲。', scope: '可調：舞台位置、字型、配色、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
    ktv: { label: '霓彩伴唱', description: '固定雙行演唱畫面，適合逐字或跟唱情境。長間奏與全曲結尾會顯示畫面字樣，可自訂；留空時依顯示語言帶預設（繁中維持原本文案）。', scope: '可調：字型、配色、背景、詳細邊距、長間奏／結尾字樣；雙行位置固定。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: false, supportsClassicControls: false },
    columnflow: { label: '直書句流', description: '直行在畫面兩側自然錯落，唱過的句子留下淡淡殘影。外觀：素筆（逐字浮現）或字札（每字一格紙札歪斜掉入）。逐字進場另設一欄：原樣，或四相漂字（每字從四角帶弧度漂入定點、入場後靜止，可調沉穩／標準／狂放強度）。', scope: '可調：外觀（素筆／字札）、逐字進場（原樣／四相漂字）、左右配置、保留句數、中央安全距離、字型、配色與背景；選四相漂字時可調動畫強度。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: true, supportsClassicControls: false },
    paperstrip: { label: '紙帶逐字', description: '紙帶先展開，再依歌詞時間逐字填入；每頁會依句長、總字數與節奏穩定選擇 2～4 句，小／中／大尺寸在進場前一次決定。排向可選橫式（紙帶由左往右展開，預設白條黑字）或直式（紙帶由上往下展開、字沿直欄，預設黑條白字）。', scope: '可調：排向（橫式／直式）、紙條顏色、舞台位置、中央安全距離、字型、文字色。偏左／偏右與左右分散都會限制可用寬度。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: false, supportsClassicControls: false },
    mirror: { label: '虛實鏡書', description: '固定左右雙側構圖：每句左側實心原文逐字落位，右側空心鏡像字輕微跟上，中央完整保留人物空間。', scope: '可調：沉穩／標準／狂放動畫強度。標準保留目前的逐字飛入、旋轉、落位與唱詞彈跳；強度不改變時間軸或中央安全區。日文鏡像只把平假名轉成片假名；中文／韓文／英文原樣保留。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: true, supportsClassicControls: false },
    lightboard: { label: '跑馬燈牌', description: '一塊會發光的 LED 點陣燈牌：唱過的燈亮、沒唱到的是熄滅的暗點，所以整句一直都看得見，不需要另外做進場。機殼（螺絲、指示燈、走時讀數、壓克力反光、下緣銘牌）全是靜態結構，沒有任何一個會動的元素。', scope: '可調：字級（整台機器等比縮放）、燈色、燈牌字型（Cubic 11／精品點陣體 9×9）、三段捲動。不吃一般字體——被圓點網切開後筆畫會糊成一團。此模板不支援拼音／諧音／翻譯；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: false, supportsClassicControls: false },
    typewriter: { label: '對話氣泡', description: '仿 iMessage 聊天室：每句歌詞在對話泡泡裡逐字打出、游標貼著剛打出的字閃爍。已唱不消失、往上疊。合唱歌曲一邊固定代表一個聲部；非合唱時可選全左／全右／左右分散（分散＝1–5 句一段隨機交替）。長間奏會像聊天室冷場一樣跳一張貼圖（可上傳自己的，支援透明 PNG／GIF）。', scope: '可調：字型、文字色、左右對話泡泡底色、左右邊距、靠邊方式（全左／全右／左右分散）、長間奏貼圖（開關／門檻／自訂圖庫）。上下位置與堆疊構圖固定。此模板不支援拼音／諧音／翻譯；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: false, supportsClassicControls: false },
    jizura: { label: '文字PV', description: '日系文字 PV 風格：每句自動挑版面、進場、退場與小裝飾，整首歌預先規劃好。會從重複的歌詞推估段落：主歌安靜、蓄力段加強、副歌最熱鬧（推估不出段落的歌整首用中等強度）。為了不擋到主播，只用不會大面積蓋住畫面的版面，預設偏右（裝飾仍鋪滿全畫面，只把歌詞盡量往右推、不超出畫面）。演出引擎：JIZURA（hakoniwa，MIT 授權）。實驗性。', scope: '可調：歌詞位置（偏左／偏右／兩側／置中）、動作節奏（流暢／作畫感）、文字色、強調色、動畫強度（沉穩＝整首只用安靜的版面與動作；標準＝依段落變化、不用滿版飛字；狂放＝連滿版飛字的版面都用）。字型與字級預設由引擎依版面決定，可開啟自訂字體覆寫。此模板不支援拼音／諧音／翻譯；需要雙語請選「經典疊層」。', positionMode: 'fixed', supportsIntensity: true, supportsClassicControls: false },
    particle: { label: '風息成字', description: '粒子隨風散開，再聚成正在唱的文字。字級走一般字幕尺度、留安全邊距，進出場是粒子聚散。', scope: '可調：動畫強度、字型／字級／字重、陰影、左右位置（左右分散＝整句交替左右）、上下位置、水平／垂直微調、直書、左右／上下邊距、左右分散時的中央安全距離。粒子進場方向固定為自動。不支援拼音／諧音／翻譯。', positionMode: 'fixed', supportsIntensity: true, supportsClassicControls: false },
    dewdrop: { label: '露珠匯流', description: '句子不會先擺出來：每個詞是一顆水珠，在眼前鼓起來，再拉長、掉下去、濺起水花，字沉進水裡再浮上來，排進句子。長音會把水珠一直吹大；換句時一滴從水灘跳出去，變成下一句的第一個字。適合輕快、可愛的歌。', scope: '可調：歌詞位置（左右分散＝逐句換邊）、字型、字級、文字色、水珠顏色（「正在唱那一行」的顏色）、最大寬度、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
    beatblocks: { label: '撞拍積木', description: '句子不會先擺出來：新的詞踩著拍子撞上目前這一整塊，對齊邊長黏住，鏡頭往後退，退到最後才看見整句咬合成一塊。長音時鏡頭慢慢推近；換句時整塊縮成一球滾到另一邊，被下一句的第一個字撞碎。適合搖滾、饒舌、節奏強的歌。', scope: '可調：歌詞位置（左右分散＝逐句換邊）、字型、字級、配色、最大寬度、動畫強度與背景。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
    spellbook: { label: '萬聖咒字', description: '七種萬聖節逐字效果任選：魔法陣、通靈板、蝙蝠聚字、滴落、符札、月影、蛛絲，或每句輪流。每個字都比唱出來早一點開始進場、在唱的那一格到位；裝飾全部綁在字上，字走它就走。', scope: '可調：逐字效果、上下位置、左右位置（置中／偏左／偏右／左右分散）、位置微調、左右邊距、字型／字級／字重／字距、文字色、唱中色、動畫強度。此模板不支援拼音／諧音；需要雙語請選「經典疊層」。', positionMode: 'stage', supportsIntensity: true, supportsClassicControls: false },
  };

  function getTemplateUI(template) {
    // 客製模板（使用者匯入的 x-… 模板）的說明與「可調」範圍由 custom-template-panel.js 依 manifest 產生
    return TEMPLATE_UI[template] || window.CustomTemplatePanel?.templateUI?.(template) || TEMPLATE_UI.classic;
  }
  const SPELLBOOK_EFFECTS = ['rune', 'ouija', 'bats', 'drip', 'talisman', 'moon', 'thread', 'cycle'];
  const SPELLBOOK_HINTS = {
    rune: '每個字唱之前先展開一個小魔法陣，字在唱的那一格從陣中彈出；之後魔法陣縮小、變淡，但一直慢慢轉。',
    ouija: '通靈板的指示器在字之間滑行，滑到哪一格、那個字就在圓窗裡浮現；唱完指示器滑出畫面。',
    bats: '每個字唱之前，幾隻小蝙蝠從四周聚到字的位置變成字；唱完字又炸開成蝙蝠飛走。逐字效果最熱鬧。',
    drip: '每個字加速掉下來、在唱的那一格落地壓扁再彈回，部分字慢慢垂出黏液（顏色＝唱中色）；唱完往下融化。',
    talisman: '每句寫在一張和紙符咒上：符先展開、字一個個蓋上，唱完符撕成兩半掉下去。符上的字固定是墨色，唱中色用在偶爾蓋上的朱印。',
    moon: '一輪小月亮整首歌都在。字先是逆光的黑色剪影，唱到才被月光照亮（亮起後＝文字色、光暈＝唱中色）；唱完幾隻蝙蝠從月亮飛出把句子帶走。',
    thread: '句子掛在從畫面上方垂下的蛛絲上輕輕擺盪；唱完絲斷掉，句子加速掉出畫面，下一條絲已經垂下來。',
    cycle: '上面七種效果每句輪流使用，整首歌都在換花樣。',
  };
  const COLUMNFLOW_VARIANTS = ['sen', 'fuda'];
  const COLUMNFLOW_ENTRANCES = ['native', 'drift'];
  const COLUMNFLOW_PLACEMENTS = ['left', 'right', 'split'];
  const JIZURA_PLACEMENTS = ['sides', 'full', 'bottom']; // 偏左／偏右 2026-12-01 拿掉，舊值退回兩側
  const JIZURA_MOTIONS = ['smooth', 'koma'];
  const JIZURA_PARTS = ['base', 'extended'];
  const JIZURA_HORROR_LEVELS = ['accent', 'dense'];
  const JIZURA_INTERLUDES = ['auto', 'rings', 'off', 'beats'];
  const JIZURA_BG_SWITCHES = ['section', 'line'];
  const JIZURA_BACK_MODES = ['depth', 'center'];
  const JIZURA_BACK_SEEDS = ['same', 'different'];
  const JIZURA_BACK_INTERLUDES = ['follow', 'auto', 'rings', 'off', 'beats'];
  const JIZURA_FLAIRS = ['auto', 'restrained', 'ornate', 'full'];
  const PARTICLE_ENTRANCES = ['auto', 'quaddrift'];
  const PAPERSTRIP_ORIENTS = ['horizontal', 'vertical'];
  // 排向切換時一併帶入的色彩預設：橫式＝白條黑字（原預設）、直式＝黑條白字
  const PAPERSTRIP_ORIENT_PRESET = {
    horizontal: { paperstripColor: '#ffffff', color: '#111111', activeColor: '#111111' },
    vertical: { paperstripColor: '#000000', color: '#ffffff', activeColor: '#ffffff' },
  };
  const COLUMNFLOW_MIN_LINES = 1;
  const COLUMNFLOW_MAX_LINES = 6;
  const COLUMNFLOW_MIN_SAFE_MARGIN = 5;
  const COLUMNFLOW_MAX_SAFE_MARGIN = 25;
  // paperstrip／mirror 跟 Pulse/Facet/Drift/Aura 共用同一組 stageSafeMargin（不是 columnflow 那組獨立值）。
  const STAGE_POSITION_TEMPLATES = ['pulse', 'facet', 'drift', 'aura', 'paperstrip', 'mirror', 'particle'];
  const STAGE_MIN_SAFE_MARGIN = 2;
  const STAGE_MAX_SAFE_MARGIN = 25;
  const TEMPLATE_SETTING_KEY = 'lyricTemplateSettings';
  const PRESET_KEY = 'lyricPresets';
  const MAX_LYRIC_PRESETS = 24; // Same limit as the server's sanitizeLyricPresets.
  let templateSettings = {};
  let lyricPresets = [];
  // 「歌詞顯示模式」的通用設定：簡轉繁／底部進度條。跟 romanizationMode／metronomeEnabled 一樣
  // 是全域偏好，不隨模板切換而變——不可放進 settings（per-template），也不可放進
  // templateSettings[tpl]，否則 selectTemplate() 整包替換 settings 時會連帶跑掉。
  let globalDisplaySettings = { convertTraditional: true, showProgressBar: false };

  function normalizeColumnflowMaxLines(value) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.columnflowMaxLines;
    return Math.max(COLUMNFLOW_MIN_LINES, Math.min(COLUMNFLOW_MAX_LINES, parsed));
  }

  // 文字PV 後景濃淡：20–100 的整數（%），其他一律 100
  function normalizeJizuraBackOpacity(value) {
    const parsed = Math.round(Number(value));
    return Number.isFinite(parsed) ? Math.max(20, Math.min(100, parsed)) : 100;
  }

  // 文字PV 角色區域（千分比）：寬高 50–1000、整個框在畫面內；壞掉的值退回預設（置中、寬 34%、高 80%、貼齊下緣）
  const JIZURA_AVATAR_DEFAULT = Object.freeze({ jizuraAvatarX: 330, jizuraAvatarY: 200, jizuraAvatarW: 340, jizuraAvatarH: 800 });
  function normalizeJizuraAvatar(src) {
    const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, n)) : d; };
    const D = JIZURA_AVATAR_DEFAULT;
    const w = int(src && src.jizuraAvatarW, 50, 1000, D.jizuraAvatarW);
    const h = int(src && src.jizuraAvatarH, 50, 1000, D.jizuraAvatarH);
    return {
      jizuraAvatarX: int(src && src.jizuraAvatarX, 0, 1000 - w, Math.min(D.jizuraAvatarX, 1000 - w)),
      jizuraAvatarY: int(src && src.jizuraAvatarY, 0, 1000 - h, Math.min(D.jizuraAvatarY, 1000 - h)),
      jizuraAvatarW: w,
      jizuraAvatarH: h,
    };
  }

  // 文字PV 頭臉框（千分比）：寬高 30–1000、整個框在畫面內；壞掉的值退回預設（角色框上方中間）
  const JIZURA_HEAD_DEFAULT = Object.freeze({ jizuraHeadX: 400, jizuraHeadY: 200, jizuraHeadW: 200, jizuraHeadH: 260 });
  function normalizeJizuraHead(src) {
    const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v !== null && v !== undefined ? Math.max(lo, Math.min(hi, n)) : d; };
    const D = JIZURA_HEAD_DEFAULT;
    const w = int(src && src.jizuraHeadW, 30, 1000, D.jizuraHeadW);
    const h = int(src && src.jizuraHeadH, 30, 1000, D.jizuraHeadH);
    return {
      jizuraHeadX: int(src && src.jizuraHeadX, 0, 1000 - w, Math.min(D.jizuraHeadX, 1000 - w)),
      jizuraHeadY: int(src && src.jizuraHeadY, 0, 1000 - h, Math.min(D.jizuraHeadY, 1000 - h)),
      jizuraHeadW: w,
      jizuraHeadH: h,
    };
  }
  // 文字PV 前景／後景整層大小（%）：50–150，壞掉退回 100
  function normalizeJizuraScale(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && value !== '' && value !== null && value !== undefined ? Math.max(50, Math.min(150, n)) : 100;
  }

  function normalizeColumnflowSafeMargin(value) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.columnflowSafeMargin;
    return Math.max(COLUMNFLOW_MIN_SAFE_MARGIN, Math.min(COLUMNFLOW_MAX_SAFE_MARGIN, parsed));
  }

  function normalizeStageSafeMargin(value) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.stageSafeMargin;
    return Math.max(STAGE_MIN_SAFE_MARGIN, Math.min(STAGE_MAX_SAFE_MARGIN, parsed));
  }

  function cleanSettingSnapshot(src) {
    const out = {};
    Object.keys(DEFAULT_SETTINGS).forEach((key) => {
      if (src && src[key] !== undefined) out[key] = src[key];
    });
    // 客製模板自己的設定（依 manifest 宣告，伺服器端驗證）只跟著該模板的快照走
    if (src && src.customOptions && typeof src.customOptions === 'object' && LyricTemplateDefaults.isCustomTemplate?.(src.template)) {
      out.customOptions = { ...src.customOptions };
    }
    return out;
  }

  function normalizeTemplateSettings(src, fallback) {
    const out = {};
    if (src && typeof src === 'object') {
      TEMPLATE_IDS.forEach((id) => {
        if (src[id] && typeof src[id] === 'object') {
          out[id] = normalizeAnchor({ ...templateDefaults(id), ...cleanSettingSnapshot(src[id]), template: id }, id);
          if (id === 'columnflow') {
            if (!COLUMNFLOW_VARIANTS.includes(out[id].columnflowVariant)) out[id].columnflowVariant = 'sen';
            if (!COLUMNFLOW_ENTRANCES.includes(out[id].columnflowEntrance)) out[id].columnflowEntrance = 'native';
            if (!COLUMNFLOW_PLACEMENTS.includes(out[id].columnflowPlacement)) out[id].columnflowPlacement = 'split';
            out[id].columnflowMaxLines = normalizeColumnflowMaxLines(out[id].columnflowMaxLines);
            out[id].columnflowSafeMargin = normalizeColumnflowSafeMargin(out[id].columnflowSafeMargin);
            out[id].columnflowShowSafeZoneOnObs = !!out[id].columnflowShowSafeZoneOnObs;
          }
          if (STAGE_POSITION_TEMPLATES.includes(id)) {
            out[id].stageSafeMargin = normalizeStageSafeMargin(out[id].stageSafeMargin);
            out[id].stageShowSafeZoneOnObs = !!out[id].stageShowSafeZoneOnObs;
          }
          if (id === 'mirror') out[id].lyricPosition = 'split';
          // 打字機沒有「置中」選項：舊快照若存了 center，一律當「左右分散」
          if (id === 'typewriter' && out[id].lyricPosition === 'center') out[id].lyricPosition = 'split';
          if (id === 'paperstrip' && !PAPERSTRIP_ORIENTS.includes(out[id].paperstripOrient)) out[id].paperstripOrient = 'horizontal';
          if (id === 'particle' && !PARTICLE_ENTRANCES.includes(out[id].particleEntrance)) out[id].particleEntrance = 'auto';
          if (id === 'jizura' && !JIZURA_PLACEMENTS.includes(out[id].jizuraPlacement)) out[id].jizuraPlacement = 'sides';
          if (id === 'jizura' && !JIZURA_MOTIONS.includes(out[id].jizuraMotion)) out[id].jizuraMotion = 'smooth';
          if (id === 'jizura' && !JIZURA_PARTS.includes(out[id].jizuraParts)) out[id].jizuraParts = 'base';
          if (id === 'jizura') ['jizuraHeavy', 'jizuraLarge', 'jizuraHorror'].forEach((k) => { out[id][k] = out[id][k] === true; });
          if (id === 'jizura' && !JIZURA_HORROR_LEVELS.includes(out[id].jizuraHorrorLevel)) out[id].jizuraHorrorLevel = 'accent';
          if (id === 'jizura') out[id].jizuraHorrorPalette = out[id].jizuraHorrorPalette !== false; // 預設開
          if (id === 'jizura' && !JIZURA_INTERLUDES.includes(out[id].jizuraInterlude)) out[id].jizuraInterlude = 'auto';
          if (id === 'jizura' && !JIZURA_BG_SWITCHES.includes(out[id].jizuraBgSwitch)) out[id].jizuraBgSwitch = 'section'; // 換景，預設跟著段落
          if (id === 'jizura' && !JIZURA_BACK_MODES.includes(out[id].jizuraBackMode)) out[id].jizuraBackMode = 'depth'; // 後景方案，預設原本的做法
          if (id === 'jizura') out[id].jizuraBackLayer = out[id].jizuraBackLayer === true;
          if (id === 'jizura') out[id].jizuraBackOpacity = normalizeJizuraBackOpacity(out[id].jizuraBackOpacity);
          if (id === 'jizura') Object.assign(out[id], normalizeJizuraAvatar(out[id]));
          if (id === 'jizura') Object.assign(out[id], normalizeJizuraHead(out[id]));
          if (id === 'jizura' && !JIZURA_BACK_SEEDS.includes(out[id].jizuraBackSeed)) out[id].jizuraBackSeed = 'same'; // 後景種子，預設跟前景相同
          if (id === 'jizura' && !JIZURA_BACK_INTERLUDES.includes(out[id].jizuraBackInterlude)) out[id].jizuraBackInterlude = 'follow'; // 後景間奏畫面，預設跟前景
          if (id === 'jizura') ['jizuraFrontScale', 'jizuraBackScale'].forEach((k) => { out[id][k] = normalizeJizuraScale(out[id][k]); });
          if (id === 'jizura') out[id].jizuraOriginal = out[id].jizuraOriginal === true; // 聲嶼原創部件，預設關
          if (id === 'jizura' && !JIZURA_FLAIRS.includes(out[id].jizuraFlair)) out[id].jizuraFlair = 'auto'; // 華麗度，沒選過＝依版位
          if (id === 'jizura') out[id].jizuraFlashy = out[id].jizuraFlashy === true; // 閃爍類效果，預設關
        }
      });
    }
    const base = cleanSettingSnapshot(fallback || {});
    const tpl = TEMPLATE_IDS.includes(base.template) ? base.template : 'classic';
    if (!out[tpl]) out[tpl] = normalizeAnchor({ ...templateDefaults(tpl), ...base, template: tpl }, tpl);
    if (out.mirror) out.mirror.lyricPosition = 'split';
    if (out.typewriter && out.typewriter.lyricPosition === 'center') out.typewriter.lyricPosition = 'split';
    return out;
  }

  function normalizePresets(src) {
    if (!Array.isArray(src)) return [];
    return src
      .filter((p) => p && typeof p.name === 'string' && p.settings && typeof p.settings === 'object')
      .slice(0, MAX_LYRIC_PRESETS)
      .map((p, i) => ({ id: String(p.id || Date.now() + '-' + i), name: p.name.slice(0, 40), settings: cleanSettingSnapshot(p.settings) }));
  }

  function saveCurrentTemplateSnapshot() {
    const tpl = TEMPLATE_IDS.includes(settings.template) ? settings.template : 'classic';
    templateSettings[tpl] = { ...templateDefaults(tpl), ...cleanSettingSnapshot(settings), template: tpl };
  }

  function buildSettingsPayload() {
    saveCurrentTemplateSnapshot();
    return { ...cleanSettingSnapshot(settings), ...globalDisplaySettings, [TEMPLATE_SETTING_KEY]: templateSettings, [PRESET_KEY]: lyricPresets };
  }

  let settings = loadSettings();
  // 是否已採用「伺服器端持久化設定」。每次（重）連線後採用一次，避免拖滑桿時被回推迴圈。

  let serverSettingsApplied = false;
  let serverPresetsAtCapacity = false;
  // 排版模式拖動中由 preview-layout-panel.js 設定：回傳 {x, y, template} 時，伺服器回彈的位移讓位給它。
  let offsetHold = null;
  let latestSaveRequest = 0;
  let lyricSaveStatus = {
    state: 'saved',
    key: 'settings.workspace.liveSaved',
    fallback: '已即時儲存',
    vars: null,
    savedAt: null,
  };

  function workspaceText(key, fallback, vars) {
    const translated = window.I18n?.t?.(key, vars);
    return translated && translated !== key ? translated : fallback;
  }

  function renderLyricSaveStatus() {
    let vars = lyricSaveStatus.vars || undefined;
    let fallback = lyricSaveStatus.fallback;
    if (lyricSaveStatus.savedAt) {
      const time = new Date(lyricSaveStatus.savedAt).toLocaleTimeString(window.I18n?.current?.() || 'zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      vars = { time };
      fallback = `已儲存 ${time}`;
    }
    const message = workspaceText(lyricSaveStatus.key, fallback, vars);
    document.querySelectorAll('[data-lyrics-save-status]').forEach((el) => {
      el.classList.remove('saving', 'saved', 'error');
      el.classList.add(lyricSaveStatus.state);
      el.textContent = message;
    });
  }

  function setSaveStatus(state, key, fallback, vars, savedAt) {
    lyricSaveStatus = { state, key, fallback, vars: vars || null, savedAt: savedAt || null };
    renderLyricSaveStatus();
  }

  function confirmSettingsSaved(payload) {
    const requestId = ++latestSaveRequest;
    setSaveStatus('saving', 'settings.workspace.saving', '儲存中…');
    SocketClient.sendWithCallback('lyric-settings:update', payload, (result, transportError) => {
      if (requestId !== latestSaveRequest) return;
      if (result?.ok) {
        setSaveStatus('saved', 'settings.workspace.savedAt', '已儲存', null, result.savedAt || Date.now());
      } else {
        const message = result?.error || transportError?.code || workspaceText('twitch.error.noResponse', '伺服器沒有回應');
        setSaveStatus('error', 'settings.workspace.saveFailed', `儲存失敗：${message}`, { message });
      }
    });
  }

  renderLyricSaveStatus();
  window.addEventListener('i18n:change', renderLyricSaveStatus);

  // 注意：檔案一開始的 `let settings = loadSettings()` 就會用到這個函式，鍵名直接寫在裡面
  // （用後面才宣告的 const 會在那次呼叫時還不能讀）。
  function progressBarDefaultOffSeen() {
    const key = 'elitesand-progress-bar-default-off';
    try {
      if (localStorage.getItem(key) === '1') return true;
      localStorage.setItem(key, '1');
    } catch (e) { /* 存不了就當沒看過：維持預設關 */ }
    return false;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(LS_SETTINGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        templateSettings = normalizeTemplateSettings(parsed[TEMPLATE_SETTING_KEY], parsed);
        lyricPresets = normalizePresets(parsed[PRESET_KEY]);
        if (typeof parsed.convertTraditional === 'boolean') globalDisplaySettings.convertTraditional = parsed.convertTraditional;
        // 2026-12-05 底部進度條改成預設關：這台瀏覽器存的舊值只在「改預設之後存的」才採用，
        // 免得伺服器那邊已經關掉、這裡的舊值又把它送回去打開。
        if (typeof parsed.showProgressBar === 'boolean' && progressBarDefaultOffSeen()) globalDisplaySettings.showProgressBar = parsed.showProgressBar;
        return { ...templateDefaults('classic'), ...cleanSettingSnapshot(parsed) };
      }
    } catch (e) { /* 忽略 */ }
    templateSettings = normalizeTemplateSettings(null, DEFAULT_SETTINGS);
    return templateDefaults('classic');
  }

  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(buildSettingsPayload())); } catch (e) { /* 忽略 */ }
  }

  // 陰影：由「預設樣式 + 顏色」組成 CSS 字串，讓四種效果差異明顯且顏色可調
  function hexToRgba(hex, a) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || '#000000');
    const n = m ? parseInt(m[1], 16) : 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function buildShadow(preset, color) {
    const c = color || '#000000';
    switch (preset) {
      case 'none': return 'none';
      // 加強可見度：每個預設都疊一層「貼近文字的不透明暗影」(0 2px 2px) 當底，
      // 即使風格的彩色 glow 疊在上面也壓不掉，陰影才看得出來（之前 soft 太散＝不明顯）。
      case 'soft': return `0 2px 3px ${hexToRgba(c, 1)}, 0 4px 14px ${hexToRgba(c, 0.85)}`;
      case 'hard': return `3px 3px 0 ${hexToRgba(c, 1)}, 4px 4px 6px ${hexToRgba(c, 0.6)}`;
      case 'glow': return `0 2px 3px ${hexToRgba(c, 0.9)}, 0 0 14px ${hexToRgba(c, 0.95)}, 0 0 30px ${hexToRgba(c, 0.7)}`;
      case 'outline': { const o = hexToRgba(c, 1); return `-2px -2px 0 ${o}, 2px -2px 0 ${o}, -2px 2px 0 ${o}, 2px 2px 0 ${o}, 0 3px 4px ${hexToRgba(c, 0.8)}`; }
      default: return `0 2px 3px ${hexToRgba(c, 1)}, 0 4px 14px ${hexToRgba(c, 0.85)}`;
    }
  }

  // 高亮發光：當前行專屬的雙層 glow（強度 0=關）。獨立於陰影預設，疊加在 active 行 text-shadow。
  function buildGlow(strength, color) {
    const s = Number(strength) || 0;
    if (s <= 0) return 'none';
    const c = color || '#ffd6a5';
    return `0 0 ${s}px ${c}, 0 0 ${s * 2}px ${c}`;
  }
  // 半透明背景框：透明度 0=關（transparent）。開啟時才給內距，避免關閉時推移歌詞位置。
  function buildTextBg(opacity, color) {
    return (Number(opacity) || 0) > 0 ? hexToRgba(color || '#000000', Number(opacity)) : 'transparent';
  }
  function applyGlow() { settings.glow = buildGlow(settings.glowStrength, settings.glowColor); }
  function applyBg() {
    settings.textBg = buildTextBg(settings.bgOpacity, settings.bgColor);
    settings.textBgPad = (Number(settings.bgOpacity) || 0) > 0 ? '0.12em 0.5em' : '0';
  }

  // 所有外觀控制項定義（id ↔ 設定鍵 ↔ 數值顯示），bindControl 與 refreshControls 共用
  const CONTROLS = [
    { id: 'ls-fontsize', key: 'fontSize', valId: 'ls-fontsize-val', fmt: v => v + 'px' },
    { id: 'ls-fontweight', key: 'fontWeight' },
    { id: 'ls-color', key: 'color' },
    { id: 'ls-active-color', key: 'activeColor' },
    { id: 'ls-tw-bubble-right', key: 'twBubbleRight' },
    { id: 'ls-tw-bubble-left', key: 'twBubbleLeft' },
    { id: 'ls-tw-sticker-enabled', key: 'twStickerEnabled' },
    { id: 'ls-tw-sticker-gap', key: 'twStickerGapMs', valId: 'ls-tw-sticker-gap-val', fmt: v => (Number(v) / 1000).toFixed(1) + 's' },
    { id: 'ls-lightboard-idle-gap', key: 'lightboardIdleGapMs', valId: 'ls-lightboard-idle-gap-val', fmt: v => (Number(v) / 1000).toFixed(1) + 's' },
    { id: 'ls-stroke-width', key: 'strokeWidth', valId: 'ls-stroke-width-val', fmt: v => v + 'px' },
    { id: 'ls-stroke-color', key: 'strokeColor' },
    { id: 'ls-history-lines', key: 'historyLines', valId: 'ls-history-lines-val' },
    { id: 'ls-history-fontsize', key: 'historyFontSize', valId: 'ls-history-fontsize-val', fmt: v => (Number(v) > 0 ? v + 'px' : '自動') },
    { id: 'ls-history-opacity', key: 'historyOpacity', valId: 'ls-history-opacity-val', fmt: v => Math.round(v * 100) + '%' },
    { id: 'ls-line-height', key: 'lineHeight', valId: 'ls-line-height-val', fmt: v => Number(v).toFixed(2) },
    { id: 'ls-letter-spacing', key: 'letterSpacing', valId: 'ls-letter-spacing-val', fmt: v => v + 'px' },
    { id: 'ls-active-scale', key: 'activeScale', valId: 'ls-active-scale-val', fmt: v => Number(v).toFixed(2) + '×' },
    { id: 'ls-romaji-color', key: 'romajiColor' },
    { id: 'ls-romaji-size', key: 'romajiSize', valId: 'ls-romaji-size-val', fmt: v => Math.round(v * 100) + '%' },
    { id: 'ls-xieyin-color', key: 'xieyinColor' },
    { id: 'ls-xieyin-size', key: 'xieyinSize', valId: 'ls-xieyin-size-val', fmt: v => Math.round(v * 100) + '%' },
    { id: 'ls-text-align', key: 'textAlign' },
    { id: 'ls-padding-x', key: 'paddingX', valId: 'ls-padding-x-val', fmt: v => v + 'px' },
    { id: 'ls-tw-padding-x', key: 'paddingX', valId: 'ls-tw-padding-x-val', fmt: v => v + 'px' }, // 打字機專用：同一個 paddingX，位置在「歌詞位置」下面
    { id: 'ls-padding-y', key: 'paddingY', valId: 'ls-padding-y-val', fmt: v => v + 'px' },
    { id: 'ls-lightboard-font', key: 'lightboardFont' },
    { id: 'ls-lightboard-pan', key: 'lightboardPan' },
    { id: 'ls-jizura-typography', key: 'jizuraTypography' },
    { id: 'ls-jizura-heavy', key: 'jizuraHeavy' },
    { id: 'ls-jizura-large', key: 'jizuraLarge' },
    { id: 'ls-jizura-horror', key: 'jizuraHorror' },
    { id: 'ls-jizura-horror-palette', key: 'jizuraHorrorPalette' },
    { id: 'ls-jizura-back-layer', key: 'jizuraBackLayer' },
    { id: 'ls-jizura-back-opacity', key: 'jizuraBackOpacity', valId: 'ls-jizura-back-opacity-val', fmt: v => Math.round(Number(v)) + '%' },
    { id: 'ls-jizura-original', key: 'jizuraOriginal' },
    { id: 'ls-jizura-flashy', key: 'jizuraFlashy' },
    { id: 'ls-lightboard-idle', key: 'lightboardIdleMarquee' },
    { id: 'ls-lightboard-slide', key: 'lightboardSlideIn' },
    { id: 'ls-spellbook-position', key: 'spellbookPosition' },
    { id: 'ls-particle-vertical-position', key: 'particleVerticalPosition' },
    { id: 'ls-paperstrip-color', key: 'paperstripColor' },
    { id: 'ls-ktv-interlude', key: 'ktvInterludeText' },
    { id: 'ls-ktv-ending', key: 'ktvEndingText' },
    { id: 'ls-max-width', key: 'maxWidth', valId: 'ls-max-width-val', fmt: v => v + '%' },
    { id: 'ls-offset-x', key: 'offsetX', valId: 'ls-offset-x-val', fmt: v => v + 'px' },
    { id: 'ls-offset-y', key: 'offsetY', valId: 'ls-offset-y-val', fmt: v => v + 'px' },
    // ls-traditional／ls-progress-bar 不在這裡：它們讀寫 globalDisplaySettings，不隨模板切換，
    // 見 bindGlobalToggle() 與 refreshControls() 裡的專屬同步。
  ];

  // 把目前 settings 套回所有 UI 控制項顯示（不觸發 pushSettings，用於採用伺服器設定 / 重置）
  function refreshControls() {
    CONTROLS.forEach((c) => {
      const el = document.getElementById(c.id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!settings[c.key];
      else el.value = settings[c.key];
      const valEl = c.valId ? document.getElementById(c.valId) : null;
      if (valEl) valEl.textContent = c.fmt ? c.fmt(settings[c.key]) : settings[c.key];
    });
    // 通用設定（不隨模板切換）：簡轉繁／底部進度條，讀 globalDisplaySettings 不讀 settings。
    const traditionalEl = document.getElementById('ls-traditional');
    if (traditionalEl) traditionalEl.checked = !!globalDisplaySettings.convertTraditional;
    const progressBarEl = document.getElementById('ls-progress-bar');
    if (progressBarEl) progressBarEl.checked = !!globalDisplaySettings.showProgressBar;
    ['ls-shadow', 'ls-particle-shadow-sel'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = settings.shadowPreset || 'soft';
    });
    ['ls-shadow-color', 'ls-particle-shadow-color'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = settings.shadowColor || '#000000';
    });
    // 高亮發光（色+強度）與背景框（色+透明度）：原子值單獨綁定，這裡同步 UI
    const glowColorEl = document.getElementById('ls-glow-color');
    if (glowColorEl) glowColorEl.value = settings.glowColor || '#ffd6a5';
    const glowStrengthEl = document.getElementById('ls-glow-strength');
    if (glowStrengthEl) {
      glowStrengthEl.value = settings.glowStrength;
      const v = document.getElementById('ls-glow-strength-val');
      if (v) v.textContent = (Number(settings.glowStrength) > 0 ? settings.glowStrength + 'px' : '關');
    }
    const bgColorEl = document.getElementById('ls-bg-color');
    if (bgColorEl) bgColorEl.value = settings.bgColor || '#000000';
    const bgOpacityEl = document.getElementById('ls-bg-opacity');
    if (bgOpacityEl) {
      bgOpacityEl.value = settings.bgOpacity;
      const v = document.getElementById('ls-bg-opacity-val');
      if (v) v.textContent = (Number(settings.bgOpacity) > 0 ? Math.round(settings.bgOpacity * 100) + '%' : '關');
    }
    if (typeof syncCustomFontUI === 'function') syncCustomFontUI();
    if (typeof syncPosGrid === 'function') syncPosGrid();
    if (typeof syncTemplateButtons === 'function') syncTemplateButtons();
    if (typeof syncBackgroundUI === 'function') syncBackgroundUI();
    notifyTemplateChange();
  }

  let lastNotifiedTemplate = null;
  function notifyTemplateChange() {
    if (settings.template === lastNotifiedTemplate) return;
    lastNotifiedTemplate = settings.template;
    window.dispatchEvent(new CustomEvent('lyric-template:change', { detail: { template: settings.template } }));
  }

  function applyServerSettings(srv, fromSync = false) {
    if (!srv || typeof srv !== 'object' || Object.keys(srv).length === 0) return false;
    const clean = cleanSettingSnapshot(srv);
    if (typeof srv.convertTraditional === 'boolean') globalDisplaySettings.convertTraditional = srv.convertTraditional;
    if (typeof srv.showProgressBar === 'boolean') globalDisplaySettings.showProgressBar = srv.showProgressBar;
    templateSettings = normalizeTemplateSettings(srv[TEMPLATE_SETTING_KEY], clean);
    lyricPresets = normalizePresets(srv[PRESET_KEY]);
    serverPresetsAtCapacity = lyricPresets.length >= MAX_LYRIC_PRESETS;
    const tpl = TEMPLATE_IDS.includes(clean.template) ? clean.template : 'classic';
    settings = normalizeAnchor({ ...templateDefaults(tpl), ...(templateSettings[tpl] || {}), ...clean, template: tpl }, tpl);
    // 排版模式拖動中，伺服器回彈的是拖動途中較舊的位移；以拖動中的位置為準，滑桿與預覽才不會來回跳。
    const hold = offsetHold ? offsetHold() : null;
    if (hold && hold.template === settings.template) {
      settings.offsetX = hold.x;
      settings.offsetY = hold.y;
    }
    const zh = zoneHolds.zone ? zoneHolds.zone() : null;
    if (zh && zh.template === settings.template) Object.assign(settings, { jizuraAvatarX: zh.x, jizuraAvatarY: zh.y, jizuraAvatarW: zh.w, jizuraAvatarH: zh.h });
    const hh = zoneHolds.head ? zoneHolds.head() : null;
    if (hh && hh.template === settings.template) Object.assign(settings, { jizuraHeadX: hh.x, jizuraHeadY: hh.y, jizuraHeadW: hh.w, jizuraHeadH: hh.h });
    saveSettings();
    refreshControls();
    renderLyricPresetUI();
    previewToIframe(settings);

    // 逐行對時和直播準備區共用這個開關。待命時沒有播放進度可觸發重畫。
    const shared = window.AppShared;
    if (typeof srv.convertTraditional === 'boolean' && shared?.state && shared.lyricS2T
        && shared.lyricS2T.enabled() !== srv.convertTraditional) {
      shared.state.lyricSettings = { ...shared.state.lyricSettings, convertTraditional: srv.convertTraditional };
      shared.renderHomeLyricNow?.(true);
      // 一般廣播已由對時工具處理；只有重連補來的設定要另外更新。
      if (fromSync === true) shared.refreshTimelineText?.();
    }
    return true;
  }

  // 採用伺服器持久化的歌詞設定（每次連線後一次）。伺服器是設定的唯一真實來源；
  // 只有當伺服器尚無設定時，才用本機 localStorage 種子化，避免重開後被預設值洗掉。
  function adoptServerSettings(state) {
    if (!state || serverSettingsApplied) return;
    serverSettingsApplied = true;
    const srv = state.lyricSettings;
    if (!applyServerSettings(srv, true)) {
      const payload = buildSettingsPayload();
      confirmSettingsSaved(payload);
    } else {
      setSaveStatus('saved', 'settings.workspace.liveSaved', '已即時儲存');
    }
  }

  // 即時預覽：把目前設定直接 postMessage 給面板內嵌的 /display?preview=1 iframe。
  // 走 postMessage 而非 socket → 不必等 debounce + 伺服器廣播往返，拖滑桿時預覽即時跟手（所見即所得）。
  // 真正的 OBS 來源仍透過下方 debounce 的 socket 更新並持久化，兩條路徑套用同一份設定、互不衝突。
  function previewToIframe(s) {
    try {
      // 同時送給所有內嵌預覽（歌詞分頁 + 設定分頁），兩邊都即時跟手。
      // convertTraditional/showProgressBar 是通用設定、不在 s（per-template settings）裡，補上去。
      const merged = { ...s, ...globalDisplaySettings };
      document.querySelectorAll('iframe.obs-preview').forEach((frame) => {
        if (frame.contentWindow) {
          frame.contentWindow.postMessage({ type: 'lyric-settings:preview', settings: merged }, window.location.origin);
        }
      });
    } catch (e) { /* 靜默：預覽失敗不影響正式推送 */ }
  }

  function postSampleToPreviewFrames() {
    let sent = 0;
    try {
      document.querySelectorAll('iframe.obs-preview').forEach((frame) => {
        if (frame.getAttribute('src') && frame.contentWindow) {
          frame.contentWindow.postMessage({ type: 'lyrics-preview:sample' }, window.location.origin);
          sent += 1;
        }
      });
    } catch (e) { /* 靜默：示範預覽失敗不影響正式 OBS */ }
    return sent;
  }

  // 萬聖咒字的效果只有「動起來」才看得出差別：選模板或點效果時，讓畫面頁預覽用示範歌詞從頭播一次。
  // replay:true 讓預覽端在真的有歌在播時忽略這個要求，不會把正在唱的歌詞換掉。
  function requestSpellbookDemo() {
    try {
      document.querySelectorAll('iframe.obs-preview').forEach((frame) => {
        if (frame.getAttribute('src') && frame.contentWindow) {
          frame.contentWindow.postMessage({ type: 'lyrics-preview:sample', replay: true }, window.location.origin);
        }
      });
    } catch (e) { /* 靜默：示範預覽失敗不影響正式 OBS */ }
  }

  // 直播頁準備區的「目前歌詞」兩行直接顯示示範歌詞（2026-10-05 使用者回報：在直播頁按示範歌詞
  // 不該被切到畫面頁）。真的播放有歌詞的歌時，app-playback 的重繪會自然換回真正的歌詞。
  function showSampleInPrep() {
    const now = document.getElementById('lyric-now-line');
    const next = document.getElementById('lyric-next-line');
    if (!now) return false;
    const tt = (key) => (window.I18n ? window.I18n.t(key) : key);
    now.classList.remove('has-word-marks');
    now.textContent = `♪ ${tt('preview.sampleLine1')}`;
    now.dataset.sample = '1';
    if (next) next.textContent = tt('preview.sampleLine2');
    document.dispatchEvent(new CustomEvent('sample-lyrics:shown'));
    return true;
  }

  // 「示範歌詞」：在直播頁就顯示在準備區、不切頁；已載入的畫面頁預覽也一併送（看字體效果用）。
  // 只有在其他頁面、又沒有已載入的預覽時，才切到畫面頁等預覽載好再送。
  function showSampleLyricsInPreview() {
    const onLive = document.querySelector('.view.is-active[data-view]')?.dataset.view === 'karaoke';
    const sent = postSampleToPreviewFrames();
    if (onLive && showSampleInPrep()) return;
    if (sent > 0) return;
    const settingsNav = document.querySelector('.nav-item[data-nav="settings"]');
    if (!settingsNav) return;
    settingsNav.click();
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (postSampleToPreviewFrames() > 0 || tries > 40) clearInterval(timer);
    }, 100);
  }

  // 推送設定到顯示端：預覽（postMessage）與 OBS（socket）都「每次 input 立即送」，與歌單一致＝真正即時跟手。
  // 之前用 debounce 是因為當時 lyric-settings:update 會在伺服器觸發 broadcastState（整包狀態）很重；
  // 現已移除該 broadcastState，伺服器端只做「合併物件 + 小 io.emit + scheduleSave(只重設 3s 計時器)」，
  // 成本極低，故不再 debounce——否則 debounce 會等「停手」才送，OBS 就變成「定位才更新」。
  function pushSettings() {
    const payload = buildSettingsPayload();
    saveSettings();
    previewToIframe(settings);
    confirmSettingsSaved(payload);
  }

  // ─── 排版模式（preview-layout-panel.js）用的窄介面 ───
  // 只讀寫目前模板的 offsetX／offsetY，其他設定一律不碰；存檔仍走同一條 lyric-settings:update。
  function syncOffsetControls() {
    for (const [id, key] of [['ls-offset-x', 'offsetX'], ['ls-offset-y', 'offsetY']]) {
      const input = document.getElementById(id);
      if (input) input.value = String(settings[key] ?? 0);
      const val = document.getElementById(`${id}-val`);
      if (val) val.textContent = `${settings[key] ?? 0}px`;
    }
  }
  window.LyricOffsetBridge = Object.freeze({
    get: () => ({
      x: Number.isFinite(settings.offsetX) ? settings.offsetX : 0,
      y: Number.isFinite(settings.offsetY) ? settings.offsetY : 0,
      template: settings.template,
    }),
    // preview：是否 postMessage 給預覽（拖動中那份預覽自己已經動了，不必再送）；persist：是否送 OBS 並存檔。
    set(x, y, opts = {}) {
      const clampOffset = (v) => Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(Number(v) || 0)));
      settings.offsetX = clampOffset(x);
      settings.offsetY = clampOffset(y);
      syncOffsetControls();
      if (opts.preview !== false) previewToIframe(settings);
      if (opts.persist !== false) {
        saveSettings();
        confirmSettingsSaved(buildSettingsPayload());
      }
    },
    setHold(fn) { offsetHold = typeof fn === 'function' ? fn : null; },
  });

  // 排版模式的「角色區域」與「頭臉框」（文字PV，千分比）：跟位移同一條路——改 settings、預覽、送 OBS、存檔。
  // id：'zone'＝角色區域（預設）｜'head'＝頭臉框（版位「下半」用）
  const zoneHolds = { zone: null, head: null };
  const ZONE_BRIDGE = {
    zone: { norm: normalizeJizuraAvatar, keys: ['jizuraAvatarX', 'jizuraAvatarY', 'jizuraAvatarW', 'jizuraAvatarH'] },
    head: { norm: normalizeJizuraHead, keys: ['jizuraHeadX', 'jizuraHeadY', 'jizuraHeadW', 'jizuraHeadH'] },
  };
  function persistLayoutChange(opts) {
    if (opts.preview !== false) previewToIframe(settings);
    if (opts.persist !== false) {
      saveSettings();
      confirmSettingsSaved(buildSettingsPayload());
    }
  }
  window.LyricZoneBridge = Object.freeze({
    get: (id = 'zone') => {
      const b = ZONE_BRIDGE[id] || ZONE_BRIDGE.zone;
      const z = b.norm(settings);
      return { x: z[b.keys[0]], y: z[b.keys[1]], w: z[b.keys[2]], h: z[b.keys[3]], template: settings.template };
    },
    set(z, opts = {}, id = 'zone') {
      const b = ZONE_BRIDGE[id] || ZONE_BRIDGE.zone;
      Object.assign(settings, b.norm({ [b.keys[0]]: z.x, [b.keys[1]]: z.y, [b.keys[2]]: z.w, [b.keys[3]]: z.h }));
      persistLayoutChange(opts);
    },
    setHold(fn, id = 'zone') { if (id in zoneHolds) zoneHolds[id] = typeof fn === 'function' ? fn : null; },
  });
  // 排版模式的「前景／後景大小」（文字PV，%）：後景大小只對「置中PV」有作用（背後大字模式跟著前景）
  window.LyricLayerSizeBridge = Object.freeze({
    get: () => ({
      template: settings.template,
      front: normalizeJizuraScale(settings.jizuraFrontScale),
      back: normalizeJizuraScale(settings.jizuraBackScale),
      backEditable: settings.jizuraBackLayer === true && settings.jizuraBackMode === 'center',
      backLayer: settings.jizuraBackLayer === true,
    }),
    set(which, value, opts = {}) {
      if (settings.template !== 'jizura') return;
      const key = which === 'back' ? 'jizuraBackScale' : 'jizuraFrontScale';
      settings[key] = normalizeJizuraScale(value);
      persistLayoutChange(opts);
    },
  });

  document.querySelectorAll('.btn-preview-sample-lyrics').forEach((button) => {
    button.addEventListener('click', showSampleLyricsInPreview);
  });

  // 「畫面 → 歌詞畫面」未播歌時預設開啟示範歌詞預覽，讓使用者直接看得到調整效果。
  // 等 iframe 回傳 lyrics-preview:sample-ready 才停重試，避免 iframe 剛設 src 尚未載完 display.js 就吃掉訊息。
  let autoSampleTimer = 0;
  let autoSampleConfirmed = false;
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data && event.data.type === 'lyrics-preview:sample-ready') {
      autoSampleConfirmed = true;
      if (autoSampleTimer) { clearTimeout(autoSampleTimer); autoSampleTimer = 0; }
    }
  });
  document.addEventListener('view:change', (event) => {
    if (autoSampleTimer) { clearTimeout(autoSampleTimer); autoSampleTimer = 0; }
    if (event.detail?.view !== 'settings') return;
    if (window.AppShared?.state?.currentTrack) return;
    autoSampleConfirmed = false;
    const settingsFrames = () => document.querySelectorAll('[data-view="settings"] iframe.obs-preview');
    settingsFrames().forEach((frame) => {
      if (!frame.dataset.autoSampleLoadBound) {
        frame.dataset.autoSampleLoadBound = '1';
        frame.addEventListener('load', () => {
          if (document.querySelector('.view.is-active[data-view]')?.dataset.view !== 'settings') return;
          if (window.AppShared?.state?.currentTrack) return;
          postSampleToPreviewFrames();
        });
      }
    });
    let tries = 0;
    const trySend = () => {
      autoSampleTimer = 0;
      if (autoSampleConfirmed || window.AppShared?.state?.currentTrack) return;
      if (document.querySelector('.view.is-active[data-view]')?.dataset.view !== 'settings') return;
      postSampleToPreviewFrames();
      if (++tries < 25) autoSampleTimer = setTimeout(trySend, 200);
    };
    autoSampleTimer = setTimeout(trySend, 120);
  });

  // 把單一設定值套到對應的 UI 控制項顯示
  function bindControl(id, key, opts = {}) {
    const el = document.getElementById(id);
    if (!el) return;
    const valEl = opts.valId ? document.getElementById(opts.valId) : null;

    // 初始化顯示
    if (el.type === 'checkbox') {
      el.checked = !!settings[key];
    } else {
      el.value = settings[key];
    }
    if (valEl) valEl.textContent = opts.fmt ? opts.fmt(settings[key]) : settings[key];

    const evt = (el.tagName === 'SELECT' || el.type === 'color' || el.type === 'checkbox') ? 'change' : 'input';
    el.addEventListener(evt, () => {
      let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'range' || opts.number) v = parseFloat(el.value);
      else v = el.value;
      settings[key] = v;
      if (valEl) valEl.textContent = opts.fmt ? opts.fmt(v) : v;
      pushSettings();
    });
  }

  // 「歌詞顯示模式」的通用開關（簡轉繁／底部進度條）：讀寫 globalDisplaySettings，不是
  // per-template 的 settings，切換模板不會連動改變。其餘行為（change 事件、pushSettings）跟
  // bindControl 一致。
  function bindGlobalToggle(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    el.checked = !!globalDisplaySettings[key];
    el.addEventListener('change', () => {
      globalDisplaySettings[key] = el.checked;
      pushSettings();
    });
  }

  // ═══════════════════════════════════════════
  // 自訂字體：讓使用者填入本機已安裝的字體名稱
  //  - 完全離線可用（OBS 瀏覽器來源讀的是同一台電腦的系統字體）
  //  - 自動附上回退堆疊（留後路：字體不存在時退回 Noto / 系統字體）
  // ═══════════════════════════════════════════
  const CUSTOM_FONT_VALUE = '__custom__';
  const FONT_FALLBACK = "'Noto Sans TC', 'Noto Sans SC', 'Noto Sans JP', sans-serif";

  // 字型檔的 name 表常有一個以上「家族名稱」（nameID 1 相容家族／16 印刷家族），作業系統
  // 實際拿去比對已安裝字型的是哪一個因字型而異——只套用我們選的那一個名稱，對不上系統
  // 註冊名稱時 CSS 會整組靜默 fallback 回 FONT_FALLBACK（2026-08-24 使用者實測「辰宇落雁體
  // 2.0」踩到這個坑：選了字體卻被退回 Noto）。`fontAliases[家族名稱]` 存這款字所有候選名稱
  // （見 server/services/font-scanner.js），套用時整組放進 font-family 堆疊，任何一個系統
  // 認得就會生效；使用者手動輸入的名稱查不到別名時，維持原本「只有一個名稱」的行為。
  let fontAliases = {};
  let fontAssets = {};
  let fontSelectionVersion = 0;
  let latinEdit = null;
  function syncLatinInput(input) {
    if (!input) return;
    // 字型檔驗證完成前仍是舊設定；驗證後保留同模板正在輸入的原文。
    if (latinEdit && latinEdit.template === settings.template && (latinEdit.pending || document.activeElement === input)) return;
    latinEdit = null;
    input.value = settings.fontFamilyLatin || '';
  }

  function extractPrimaryFont(family) {
    if (!family) return '';
    return String(family).split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  }

  function quotedFontStack(name) {
    const trimmed = (name || '').trim();
    if (!trimmed) return DEFAULT_SETTINGS.fontFamily;
    const candidates = (Array.isArray(fontAliases[trimmed]) && fontAliases[trimmed].length)
      ? fontAliases[trimmed] : [trimmed];
    const quoted = candidates
      .map((n) => (/[,'"]/.test(n) ? n : `'${n}'`))
      .join(', ');
    return `${quoted}, ${FONT_FALLBACK}`;
  }

  async function verifyFontAsset(name) {
    const asset = fontAssets[(name || '').trim()];
    if (!asset || !window.ElitesandFontAssets?.isAssetId?.(asset.id)) return '';
    await window.ElitesandFontAssets.load(asset.id);
    return asset.id;
  }

  async function applyCustomFont(name) {
    const trimmed = (name || '').trim();
    const version = ++fontSelectionVersion;
    let assetId = '';
    try {
      assetId = await verifyFontAsset(trimmed);
    } catch (err) {
      // 字型『資源檔』載不進 FontFace（.ttc collection、CEF 對某些格式的既有毛病，
      // 微軟正黑體 msjh.ttc 就是這樣）不代表這款字不能用——quotedFontStack 已經把英文
      // 別名（Microsoft JhengHei 等，見 font-scanner.js aliasGroup）也放進 font-family
      // 堆疊，CEF 從 CSS 認得就照樣渲染。所以 asset 載不動就當沒 asset，照樣套用設定。
      assetId = '';
    }
    if (version !== fontSelectionVersion) return;
    settings.fontFamily = quotedFontStack(trimmed);
    settings.fontAssetId = assetId;
    fontPickers.get('ls-font-system')?.sync(trimmed);
    pushSettings();
    if (assetId) showToast(`已驗證並套用「${trimmed}」本機字型`);
    // asset 有成功載入代表 FontFace 這條路通了，不用再探；沒 asset（含 .ttc 走系統名稱
    // 解析）才用 heuristic 探針確認名稱有沒有被系統認得，探不到就軟提示。
    if (!assetId) scheduleFontProbe(trimmed);
  }

  // ── 字型解析探針（診斷用；見 public/js/font-probe.js）─────────────────────
  // .ttc 等集合字型改走系統名稱解析後，名稱比不到時是「靜默用備援字」沒有錯誤訊號。
  // 選字後 debounce 300ms 跑一次探針，探不到就跳「無法確認」軟提示。純提示，不影響載入。
  let fontProbeTimer = null;
  function scheduleFontProbe(name) {
    const probe = window.ElitesandFontProbe;
    if (!probe || typeof probe.check !== 'function') return;
    const trimmed = (name || '').trim();
    clearTimeout(fontProbeTimer);
    if (!trimmed) return;
    const version = fontSelectionVersion;
    fontProbeTimer = setTimeout(async () => {
      if (version !== fontSelectionVersion) return; // 又選了別的字，作廢
      const candidates = (Array.isArray(fontAliases[trimmed]) && fontAliases[trimmed].length)
        ? fontAliases[trimmed] : [trimmed];
      let result;
      try { result = await probe.check(candidates); } catch (_) { return; }
      if (version !== fontSelectionVersion) return;
      if (result && result.resolved === false && result.reason !== 'no-candidates') {
        showToast(`無法確認「${trimmed}」是否在這台電腦成功解析，OBS 顯示端可能會使用備援字型`);
      }
    }, 300);
  }

  // 依目前 settings.fontFamily 還原字體下拉與自訂區塊的顯示狀態
  let fontEdit = null;
  function syncCustomFontUI() {
    const sel = document.getElementById('ls-fontfamily');
    const wrap = document.getElementById('ls-font-custom-wrap');
    const customInput = document.getElementById('ls-fontfamily-custom');
    if (!sel) return;
    const presets = Array.from(sel.options).map((o) => o.value).filter((v) => v !== CUSTOM_FONT_VALUE);
    const isPreset = presets.includes(settings.fontFamily);
    // 回播的字型名稱會去除首尾空白，也可能是上一個字。在同一模板的自訂區保留輸入原文。
    if (!fontEdit || fontEdit.template !== settings.template || (!fontEdit.pending && !wrap?.contains(document.activeElement))) {
      fontEdit = null;
      sel.value = isPreset ? settings.fontFamily : CUSTOM_FONT_VALUE;
      if (wrap) wrap.hidden = isPreset;
      if (!isPreset && customInput) customInput.value = extractPrimaryFont(settings.fontFamily);
    }
    fontPickers.get('ls-font-system')?.sync(isPreset ? '' : extractPrimaryFont(settings.fontFamily));
    fontPickers.get('ls-font-latin')?.sync(settings.fontFamilyLatin || '');
    syncLatinInput(document.getElementById('ls-font-latin-custom'));
  }

  // Cache the catalogue (including aliases/asset IDs), never the authoritative lyric settings.
  const fontPickers = new Map();
  function adoptFontCatalog(catalog) {
    fontAliases = catalog.aliases;
    fontAssets = catalog.assets;
    for (const picker of fontPickers.values()) picker.setFonts(catalog.fonts);
  }
  async function loadSystemFonts(event) {
    const id = event?.currentTarget?.id === 'ls-font-latin-load' ? 'ls-font-latin' : 'ls-font-system';
    const picker = fontPickers.get(id);
    if (!picker) return;
    // Show cached choices before awaiting a background scan.
    picker.show();
    try {
      adoptFontCatalog(await window.ElitesandFontPicker.get());
      picker.sync(id === 'ls-font-latin' ? settings.fontFamilyLatin || '' : extractPrimaryFont(settings.fontFamily));
    } catch (_) { showToast(I18n.t('fonts.failed')); }
  }

  function initCustomFont() {
    const sel = document.getElementById('ls-fontfamily');
    const wrap = document.getElementById('ls-font-custom-wrap');
    const customInput = document.getElementById('ls-fontfamily-custom');
    const sysSel = document.getElementById('ls-font-system');
    const loadBtn = document.getElementById('ls-font-load');
    if (!sel) return;

    syncCustomFontUI();
    if (window.ElitesandFontPicker) {
      const refresh = async () => adoptFontCatalog(await window.ElitesandFontPicker.refresh(true));
      for (const [id, placeholder] of [['ls-font-system', 'choose'], ['ls-font-latin', 'follow']]) {
        const input = document.getElementById(id);
        if (input) fontPickers.set(id, window.ElitesandFontPicker.attach(input, placeholder, refresh,
          async () => adoptFontCatalog(await window.ElitesandFontPicker.get())));
      }
      window.ElitesandFontPicker.subscribe(adoptFontCatalog);
    }

    sel.addEventListener('change', () => {
      fontEdit = null;
      if (sel.value === CUSTOM_FONT_VALUE) {
        if (wrap) wrap.hidden = false;
        if (customInput && customInput.value.trim()) applyCustomFont(customInput.value);
      } else {
        if (wrap) wrap.hidden = true;
        ++fontSelectionVersion; // Cancel a previous custom-font load/probe.
        settings.fontFamily = sel.value;
        settings.fontAssetId = '';
        pushSettings();
      }
    });

    if (customInput) {
      customInput.addEventListener('input', async () => {
        // 讀取字型檔期間即使先離開，設定仍是上一個名稱；別拿它蓋掉待驗證的輸入。
        const edit = { template: settings.template, pending: true };
        fontEdit = edit;
        try {
          await applyCustomFont(customInput.value);
        } finally {
          edit.pending = false;
          if (fontEdit === edit && !wrap?.contains(document.activeElement)) syncCustomFontUI();
        }
      });
      // 清空後仍可直接移到同區的系統字型選擇器，離開整區才採用最新設定。
      wrap?.addEventListener('focusout', (event) => {
        if (!fontEdit || fontEdit.pending || wrap.contains(event.relatedTarget)) return;
        fontEdit = null;
        syncCustomFontUI();
      });
    }
    if (sysSel) sysSel.addEventListener('change', () => {
      if (sysSel.value) {
        fontEdit = null;
        if (customInput) customInput.value = sysSel.value;
        applyCustomFont(sysSel.value);
      }
    });
    if (loadBtn) loadBtn.addEventListener('click', loadSystemFonts);

    // ── 英文（拉丁字母）分離字體：下拉 + 手動輸入，兩者擇一，空＝跟主字體 ──
    const latinSel = document.getElementById('ls-font-latin');
    const latinInput = document.getElementById('ls-font-latin-custom');
    const latinLoad = document.getElementById('ls-font-latin-load');
    let latinSelectionVersion = 0;
    const setLatin = async (name) => {
      const trimmed = (name || '').trim();
      const version = ++latinSelectionVersion;
      let assetId = '';
      try {
        assetId = await verifyFontAsset(trimmed);
      } catch (err) {
        if (version === latinSelectionVersion) showToast(`無法載入「${trimmed}」字型檔，未套用設定`);
        return;
      }
      if (version !== latinSelectionVersion) return;
      fontPickers.get('ls-font-latin')?.sync(trimmed);
      settings.fontFamilyLatin = trimmed;
      settings.fontFamilyLatinAssetId = assetId;
      pushSettings();
      if (assetId) showToast(`已驗證並套用「${trimmed}」英文字型`);
    };
    const editLatin = async (name) => {
      const edit = { template: settings.template, pending: true };
      latinEdit = edit;
      try {
        await setLatin(name);
      } finally {
        edit.pending = false;
        if (latinEdit === edit) syncLatinInput(latinInput);
      }
    };
    if (latinInput) {
      latinInput.addEventListener('input', () => editLatin(latinInput.value));
      latinInput.addEventListener('blur', () => syncLatinInput(latinInput));
    }
    if (latinSel) latinSel.addEventListener('change', () => {
      if (latinInput) latinInput.value = latinSel.value;
      editLatin(latinSel.value);
    });
    if (latinLoad) latinLoad.addEventListener('click', loadSystemFonts);
  }

  // ═══════════════════════════════════════════
  // 歌詞位置：3×3 定位格 + X/Y 細調 + 重置
  // ═══════════════════════════════════════════
  function syncPosGrid() {
    const grid = document.getElementById('ls-pos-grid');
    if (!grid) return;
    grid.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active',
        b.dataset.v === settings.verticalPosition && b.dataset.h === settings.horizontalAlign);
    });
  }

  // 九宮格的水平欄位 → 文字對齊：選左欄就順手把文字對齊也設成左，右欄設成右，
  // 中間欄維持置中——避免「區塊放在畫面左邊，但裡面的多行文字還置中」這種視覺不一致。
  const H_TO_TEXT_ALIGN = { 'flex-start': 'left', center: 'center', 'flex-end': 'right' };

  function initPosGrid() {
    const grid = document.getElementById('ls-pos-grid');
    if (grid) {
      grid.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          settings.verticalPosition = btn.dataset.v;
          settings.horizontalAlign = btn.dataset.h;
          const textAlign = H_TO_TEXT_ALIGN[btn.dataset.h];
          if (textAlign) settings.textAlign = textAlign;
          syncPosGrid();
          refreshControls(); // 讓「文字對齊」下拉同步顯示連動後的值
          pushSettings();
        });
      });
    }
    const reset = document.getElementById('ls-pos-reset');
    if (reset) {
      reset.addEventListener('click', () => {
        settings.verticalPosition = DEFAULT_SETTINGS.verticalPosition;
        settings.horizontalAlign = DEFAULT_SETTINGS.horizontalAlign;
        settings.offsetX = 0;
        settings.offsetY = 0;
        refreshControls();
        pushSettings();
      });
    }
    syncPosGrid();
    const offsetReset = document.getElementById('ls-offset-reset');
    if (offsetReset) {
      offsetReset.addEventListener('click', () => {
        settings.offsetX = 0;
        settings.offsetY = 0;
        refreshControls();
        pushSettings();
      });
    }
  }

  // ═══════════════════════════════════════════
  // 排版模板（v4）
  // ═══════════════════════════════════════════

  // 只有「經典疊層」用得到的設定區塊——這些全部是「經典疊層自己的 renderLine 才會讀」的
  // CSS 變數/JS 邏輯（動畫風格 style-buttons、風格微調、九宮格位置定位、行高/字距/文字對齊、
  // 保留行數/歷史字級透明度/描邊陰影發光背景框、羅馬字拼音/諧音顯示、逐字 KTV 模式），
  // 非經典模板都是透過 ctx.getLyrics() 自己組字、
  // 完全不讀這些——顯示出來也是「按了沒反應」，所以切模板時整批隱藏/還原。
  const CLASSIC_ONLY_FIELD_IDS = [
    'style-preset-field', 'style-tune-field',
    'classic-only-typography', 'classic-only-advanced-effects',
    'romaji-xieyin-card', 'classic-only-display-mode',
  ];

  // 文字PV 華麗度：沒選過（auto）時依版位顯示目前生效的那一級；華麗以上把「當下限」的細項開關顯示成已開、不能關
  // （轉接層把它們當下限，見 lyric-template-jizura.js 的華麗度段），回到內斂就照使用者自己的設定。
  function effectiveJizuraFlair() {
    const v = settings.jizuraFlair;
    if (v === 'restrained' || v === 'ornate' || v === 'full') return v;
    return settings.jizuraPlacement === 'full' ? 'ornate' : 'restrained';
  }
  function syncJizuraFlair() {
    const field = document.getElementById('jizura-flair-field');
    if (field) field.hidden = settings.template !== 'jizura';
    const flashyField = document.getElementById('jizura-flashy-field');
    if (flashyField) flashyField.hidden = settings.template !== 'jizura';
    if (settings.template !== 'jizura') return;
    const eff = effectiveJizuraFlair();
    const auto = !['restrained', 'ornate', 'full'].includes(settings.jizuraFlair);
    document.querySelectorAll('#jizura-flair-buttons .style-thumb').forEach((b) => b.classList.toggle('active', b.dataset.jizuraFlair === eff));
    const autoNote = document.getElementById('jizura-flair-auto');
    if (autoNote) autoNote.hidden = !auto;
    const forced = { jizuraLarge: eff !== 'restrained', jizuraOriginal: eff !== 'restrained', jizuraHeavy: eff === 'full' };
    for (const [key, on] of Object.entries(forced)) {
      const input = document.querySelector(`[data-ls-control="${key}"]`);
      if (!input) continue;
      input.checked = on || !!settings[key];
      input.disabled = on;
      const row = input.closest('.switch-row');
      if (row) row.classList.toggle('jizura-flair-forced', on);
    }
    document.querySelectorAll('#jizura-parts-buttons .style-thumb').forEach((b) => {
      b.disabled = eff !== 'restrained';
      if (eff !== 'restrained') b.classList.toggle('active', b.dataset.jizuraParts === 'extended');
    });
    const note = document.getElementById('jizura-flair-forced-note');
    if (note) note.hidden = eff === 'restrained';
  }

  function syncTemplateButtons() {
    const ui = getTemplateUI(settings.template);
    document.querySelectorAll('#template-buttons [data-template]').forEach((b) => {
      const active = b.dataset.template === settings.template;
      b.classList.toggle('active', active);
      b.setAttribute('aria-checked', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    const isClassic = ui.supportsClassicControls;
    const isColumnflow = settings.template === 'columnflow';
    // 打字機是固定構圖模板，但「歌詞位置」仍有意義（全左／全右／左右分散＝靠邊方式），所以特例放行位置選擇列
    const isTypewriter = settings.template === 'typewriter';
    const isLightboard = settings.template === 'lightboard';
    const isParticle = settings.template === 'particle';
    const isJizura = settings.template === 'jizura';
    const automaticTypography = isJizura && !settings.jizuraTypography;
    const jizuraTypographyField = document.getElementById('jizura-typography-field');
    if (jizuraTypographyField) jizuraTypographyField.hidden = !isJizura;
    // 燈牌只吃真點陣字型；文字 PV 可以沿用引擎或開啟覆寫。
    const fontFamilyFields = document.getElementById('font-family-fields');
    if (fontFamilyFields) fontFamilyFields.hidden = isLightboard || automaticTypography;
    // 風息成字：字體家族／字級／字重都開放（字級當「倍率」疊在自動排版上，見 renderer settings()）。
    const particleFontSize = document.getElementById('particle-fontsize-field');
    const particleFontWeight = document.getElementById('particle-fontweight-field');
    if (particleFontSize) particleFontSize.hidden = automaticTypography;
    if (particleFontWeight) particleFontWeight.hidden = automaticTypography;
    // 風息成字已移除 hero 放大變色字效，「正在唱那一行的顏色」對這個模板不再有任何
    // 視覺效果（2026-09-12）；隱藏掉避免使用者調了卻沒反應。
    const activeColorField = document.getElementById('ls-active-color-field');
    if (activeColorField) activeColorField.hidden = isParticle;
    const lbFontField = document.getElementById('lightboard-font-field');
    if (lbFontField) lbFontField.hidden = !isLightboard;
    const lbScrollField = document.getElementById('lightboard-scroll-field');
    if (lbScrollField) lbScrollField.hidden = !isLightboard;
    const sbField = document.getElementById('spellbook-field');
    if (sbField) sbField.hidden = settings.template !== 'spellbook';
    const sbEffect = SPELLBOOK_EFFECTS.includes(settings.spellbookEffect) ? settings.spellbookEffect : 'rune';
    document.querySelectorAll('#spellbook-effect-buttons .sb-effect').forEach((b) => {
      const on = b.dataset.spellbookEffect === sbEffect;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    const sbHint = document.getElementById('spellbook-effect-hint');
    if (sbHint) sbHint.textContent = window.I18n?.t(`spellbook.hint.${sbEffect}`) || SPELLBOOK_HINTS[sbEffect];
    // 紙帶逐字：排向（橫式／直式）＋紙條顏色
    const isPaperstripTpl = settings.template === 'paperstrip';
    const psOrientField = document.getElementById('paperstrip-orient-field');
    if (psOrientField) psOrientField.hidden = !isPaperstripTpl;
    document.querySelectorAll('#paperstrip-orient-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.paperstripOrient === (settings.paperstripOrient || 'horizontal'));
    });
    const psColorField = document.getElementById('paperstrip-color-field');
    if (psColorField) psColorField.hidden = !isPaperstripTpl;
    // KTV：長間奏／結尾字樣（留空＝依語言）
    const ktvTextField = document.getElementById('ktv-text-field');
    if (ktvTextField) ktvTextField.hidden = settings.template !== 'ktv';
    // 安全距離只有「舞台位置」模板（Pulse/Facet/Aura；Drift 共用同一套排版機制，
    // 但這次只開放這三個的設定 UI）在「左右分散」時才有意義——其他位置模式沒有中央保留區可調。
    // 紙帶逐字／鏡像的排版本身就仰賴這條安全距離（鏡像甚至永遠固定 split），必須一起開放。
    const STAGE_SAFE_MARGIN_UI_TEMPLATES = ['pulse', 'facet', 'aura', 'paperstrip', 'mirror', 'particle'];
    const isStageSplit = STAGE_SAFE_MARGIN_UI_TEMPLATES.includes(settings.template) && settings.lyricPosition === 'split';

    const templateLabel = document.getElementById('lyric-template-label');
    const templateStatus = document.getElementById('lyric-template-status');
    const workspaceTemplateStatus = document.getElementById('lyrics-workspace-template-status');
    const templateDesc = document.getElementById('template-desc');
    const templateScope = document.getElementById('lyric-template-scope');
    const localizedTemplateLabel = window.I18n?.t(`template.${settings.template}`) || ui.label;
    if (templateLabel) templateLabel.textContent = localizedTemplateLabel;
    const statusText = workspaceText('settings.workspace.currentTemplate', `目前：${localizedTemplateLabel}`, { template: localizedTemplateLabel });
    if (templateStatus) templateStatus.textContent = statusText;
    if (workspaceTemplateStatus) workspaceTemplateStatus.textContent = statusText;
    if (templateDesc) templateDesc.textContent = window.I18n ? window.I18n.translate(ui.description) : ui.description;
    if (templateScope) templateScope.textContent = window.I18n ? window.I18n.translate(ui.scope) : ui.scope;

    const intensityField = document.getElementById('intensity-field');
    // 直書句流只有「四相漂字」逐字進場才吃動畫強度；原樣進場不吃
    const columnflowHidesIntensity = settings.template === 'columnflow' && settings.columnflowEntrance !== 'drift';
    if (intensityField) intensityField.hidden = !ui.supportsIntensity || columnflowHidesIntensity;
    document.querySelectorAll('#intensity-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.intensity === (settings.animationIntensity || 'normal'));
    });

    // 歌詞位置：經典疊層用九宮格全畫面定位，其他模板用置中/偏左/偏右/左右分散
    const gridWrap = document.getElementById('lyric-pos-grid-wrap');
    const posGrid = document.getElementById('ls-pos-grid');
    const fineWrap = document.getElementById('lyric-pos-fine-wrap');
    const offsetXRow = document.getElementById('ls-offset-x-row');
    const offsetYRow = document.getElementById('ls-offset-y-row');
    const offsetXInput = document.getElementById('ls-offset-x');
    const offsetYInput = document.getElementById('ls-offset-y');
    const quadRow = document.getElementById('lyric-pos-buttons');
    const lyricPosField = document.getElementById('lyric-pos-field');
    const posHint = document.getElementById('lyric-pos-hint');
    const fineHint = document.getElementById('lyric-pos-fine-hint');
    if (gridWrap) gridWrap.hidden = !isClassic;
    if (posGrid) posGrid.hidden = !isClassic;
    if (quadRow) quadRow.hidden = isClassic || (ui.positionMode === 'fixed' && !isTypewriter && !isParticle) || isColumnflow;
    const twColorsField = document.getElementById('typewriter-colors-field');
    if (twColorsField) twColorsField.hidden = !isTypewriter;
    const twStickerField = document.getElementById('tw-sticker-field');
    if (twStickerField) {
      const wasHidden = twStickerField.hidden;
      twStickerField.hidden = !isTypewriter;
      if (wasHidden && isTypewriter && typeof refreshStickerGallery === 'function') refreshStickerGallery();
    }
    document.querySelectorAll('#particle-orient-field, #particle-entrance-field, #particle-effects-field').forEach((el) => { el.hidden = !isParticle; });
    document.querySelectorAll('#particle-orient-buttons [data-particle-orient]').forEach((b) => {
      b.classList.toggle('active', b.dataset.particleOrient === (settings.particleOrient || 'vertical'));
    });
    document.querySelectorAll('#particle-entrance-buttons [data-particle-entrance]').forEach((b) => {
      b.classList.toggle('active', b.dataset.particleEntrance === (settings.particleEntrance || 'auto'));
    });
    // 打字機：沒有「置中」靠邊方式；左右邊距從詳細設定挪到「歌詞位置」正下面
    const posCenterBtn = document.querySelector('#lyric-pos-buttons .style-thumb[data-lyric-pos="center"]');
    if (posCenterBtn) posCenterBtn.hidden = isTypewriter;
    const twPaddingField = document.getElementById('typewriter-padding-field');
    if (twPaddingField) twPaddingField.hidden = !isTypewriter;
    // 置中構圖模板（含紙帶逐字）的位置改用 X/Y 微調，上下左右邊距不給調（顯示端也鎖回預設，見 lockPadding）
    const paddingLocked = PADDING_LOCKED_TEMPLATES.includes(settings.template);
    const modalPaddingXField = document.getElementById('padding-x-field');
    // 風息成字直書（預設）：字排在舞台中線附近的 1～4 欄，欄高被舞台高度限死，左右邊距與最大寬度碰不到欄位；
    // 橫排才有可調的文字框，兩者才有作用。
    const particleVertical = isParticle && (settings.particleOrient || 'vertical') !== 'horizontal';
    if (modalPaddingXField) modalPaddingXField.hidden = isTypewriter || paddingLocked || PADDING_X_LOCKED_TEMPLATES.includes(settings.template) || particleVertical;
    const modalMaxWidthField = document.getElementById('max-width-field');
    // 紙帶逐字直式：各欄的寬度只由字級決定（約 60px 一欄，最多 4 欄），最小的最大寬度也碰不到，所以不給調。
    const paperstripVertical = settings.template === 'paperstrip' && settings.paperstripOrient === 'vertical';
    if (modalMaxWidthField) modalMaxWidthField.hidden = particleVertical || paperstripVertical;
    const modalPaddingYField = document.getElementById('padding-y-field');
    if (modalPaddingYField) modalPaddingYField.hidden = paddingLocked;
    // 三個欄位都收起來時（例如紙帶逐字直式），整個「邊距 · 最大寬度」也收起，不留一個點開是空的標題
    const layoutCollapse = modalMaxWidthField && modalMaxWidthField.closest('details.collapse');
    if (layoutCollapse) {
      layoutCollapse.hidden = [modalPaddingXField, modalPaddingYField, modalMaxWidthField].every((field) => !field || field.hidden);
    }
    if (isTypewriter && settings.lyricPosition === 'center') { settings.lyricPosition = 'split'; }
    const isMirror = settings.template === 'mirror';
    const isKtv = settings.template === 'ktv';
    if (fineWrap) fineWrap.hidden = false;
    if (offsetXRow) offsetXRow.hidden = false;
    if (offsetYRow) offsetYRow.hidden = false;
    for (const [key, input] of [['offsetX', offsetXInput], ['offsetY', offsetYInput]]) {
      if (!input) continue;
      input.min = String(-MAX_OFFSET);
      input.max = String(MAX_OFFSET);
      input.step = '1';
      input.value = String(settings[key] ?? 0);
    }
    // KTV／燈牌 是固定構圖、沒有「歌詞位置」概念——整欄收起，不要留一個只有標題和說明的空欄
    if (lyricPosField) lyricPosField.hidden = isColumnflow || isMirror || isKtv || isLightboard;
    const columnflowVariantField = document.getElementById('columnflow-variant-field');
    const columnflowEntranceField = document.getElementById('columnflow-entrance-field');
    const columnflowPlacementField = document.getElementById('columnflow-placement-field');
    const columnflowMaxLinesField = document.getElementById('columnflow-max-lines-field');
    const columnflowSafeMarginField = document.getElementById('columnflow-safe-margin-field');
    if (columnflowVariantField) columnflowVariantField.hidden = !isColumnflow;
    if (columnflowEntranceField) columnflowEntranceField.hidden = !isColumnflow;
    if (columnflowPlacementField) columnflowPlacementField.hidden = !isColumnflow;
    const jizuraPlacementField = document.getElementById('jizura-placement-field');
    if (jizuraPlacementField) jizuraPlacementField.hidden = settings.template !== 'jizura';
    document.querySelectorAll('#jizura-placement-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraPlacement === (settings.jizuraPlacement || 'sides'));
    });
    const jizuraMotionField = document.getElementById('jizura-motion-field');
    if (jizuraMotionField) jizuraMotionField.hidden = settings.template !== 'jizura';
    document.querySelectorAll('#jizura-motion-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraMotion === (settings.jizuraMotion || 'smooth'));
    });
    const jizuraPartsField = document.getElementById('jizura-parts-field');
    if (jizuraPartsField) jizuraPartsField.hidden = settings.template !== 'jizura';
    const jizuraOptinField = document.getElementById('jizura-optin-field');
    if (jizuraOptinField) jizuraOptinField.hidden = settings.template !== 'jizura';
    document.querySelectorAll('#jizura-parts-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraParts === (settings.jizuraParts || 'base'));
    });
    document.querySelectorAll('#jizura-horror-level-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraHorrorLevel === (settings.jizuraHorrorLevel || 'accent'));
    });
    const jizuraInterludeField = document.getElementById('jizura-interlude-field');
    if (jizuraInterludeField) jizuraInterludeField.hidden = settings.template !== 'jizura';
    const jizuraBackLayerField = document.getElementById('jizura-backlayer-field');
    if (jizuraBackLayerField) jizuraBackLayerField.hidden = settings.template !== 'jizura';
    // 面板預覽：開了後景層就把後景預覽疊在歌詞預覽下面（jizura-back-preview.js 管載入與轉告）
    if (window.JizuraBackPreview) window.JizuraBackPreview.setEnabled(settings.template === 'jizura' && settings.jizuraBackLayer === true);
    const jizuraOriginalField = document.getElementById('jizura-original-field');
    if (jizuraOriginalField) jizuraOriginalField.hidden = settings.template !== 'jizura';
    const jizuraVariationField = document.getElementById('jizura-variation-field');
    if (jizuraVariationField) jizuraVariationField.hidden = settings.template !== 'jizura';
    syncJizuraFlair();
    document.querySelectorAll('#jizura-bgswitch-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraBgSwitch === (settings.jizuraBgSwitch || 'section'));
    });
    document.querySelectorAll('#jizura-backmode-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraBackMode === (settings.jizuraBackMode || 'depth'));
    });
    document.querySelectorAll('#jizura-backseed-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraBackSeed === (settings.jizuraBackSeed || 'same'));
    });
    document.querySelectorAll('#jizura-backinterlude-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraBackInterlude === (settings.jizuraBackInterlude || 'follow'));
    });
    document.querySelectorAll('#jizura-interlude-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.jizuraInterlude === (settings.jizuraInterlude || 'auto'));
    });
    if (columnflowMaxLinesField) columnflowMaxLinesField.hidden = !isColumnflow;
    if (columnflowSafeMarginField) columnflowSafeMarginField.hidden = !isColumnflow;
    document.querySelectorAll('#columnflow-variant-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.columnflowVariant === (settings.columnflowVariant || 'sen'));
    });
    document.querySelectorAll('#columnflow-entrance-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.columnflowEntrance === (settings.columnflowEntrance || 'native'));
    });
    document.querySelectorAll('#columnflow-placement-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.columnflowPlacement === (settings.columnflowPlacement || 'split'));
    });
    const maxLines = normalizeColumnflowMaxLines(settings.columnflowMaxLines);
    const maxLinesInput = document.getElementById('ls-columnflow-max-lines');
    const maxLinesValue = document.getElementById('ls-columnflow-max-lines-val');
    if (maxLinesInput) maxLinesInput.value = String(maxLines);
    if (maxLinesValue) maxLinesValue.textContent = `${maxLines} 句`;
    const safeMargin = normalizeColumnflowSafeMargin(settings.columnflowSafeMargin);
    const safeMarginInput = document.getElementById('ls-columnflow-safe-margin');
    const safeMarginValue = document.getElementById('ls-columnflow-safe-margin-val');
    if (safeMarginInput) safeMarginInput.value = String(safeMargin);
    if (safeMarginValue) safeMarginValue.textContent = `${safeMargin}%`;
    const showSafeZoneInput = document.getElementById('ls-columnflow-show-safe-zone');
    if (showSafeZoneInput) showSafeZoneInput.checked = !!settings.columnflowShowSafeZoneOnObs;

    // 舞台模板（Pulse/Facet/Aura）的中央安全距離：只有選了「左右分散」才顯示，
    // 其他位置模式（置中/偏左/偏右）沒有中央保留區的概念。
    const stageSafeMarginField = document.getElementById('stage-safe-margin-field');
    if (stageSafeMarginField) stageSafeMarginField.hidden = !isStageSplit;
    const stageSafeMargin = normalizeStageSafeMargin(settings.stageSafeMargin);
    const stageSafeMarginInput = document.getElementById('ls-stage-safe-margin');
    const stageSafeMarginValue = document.getElementById('ls-stage-safe-margin-val');
    if (stageSafeMarginInput) stageSafeMarginInput.value = String(stageSafeMargin);
    if (stageSafeMarginValue) stageSafeMarginValue.textContent = `${stageSafeMargin}%`;
    const stageShowSafeZoneInput = document.getElementById('ls-stage-show-safe-zone');
    if (stageShowSafeZoneInput) stageShowSafeZoneInput.checked = !!settings.stageShowSafeZoneOnObs;

    // 這幾句依模板切換的說明文字都是純文案、沒有變數，直接交給 translate() 用長尾表
    // 查對應翻譯（跟 templateDesc／templateScope 同一套做法），不建立個別 curated key。
    // 注意：不可命名為單字母 t，run-tests.js 的靜態掃描會把那個呼叫誤判成 curated key 引用。
    const trAuto = (text) => (window.I18n ? window.I18n.translate(text) : text);
    if (posHint) {
      posHint.textContent = isClassic
        ? trAuto('九宮格是整個歌詞區塊在畫面上的位置；細調 X/Y 可再微調偏移。')
        : (isKtv
          ? trAuto('KTV 伴唱固定雙行構圖，左右不可調；下面可微調整體上下位置。')
          : trAuto('方便 VTuber／實況主把人物放在畫面固定位置；「左右分散」是一句左、一句右交替。'));
    }
    if (fineHint) {
      fineHint.textContent = workspaceText('lyricStyle.fineTuneHint', '位移可超出畫面，可用「重置微調」回到原位。');
    }
    if (posHint && isTypewriter) {
      posHint.textContent = trAuto('打字機的靠邊方式：全左／全右＝所有對話泡泡固定一側；左右分散＝以 1–5 句為一段隨機交替。合唱歌曲一律改成「一邊代表一個聲部」，不受此設定影響。');
    }
    if (posHint && isColumnflow) {
      posHint.textContent = trAuto('直書句流會保留最近幾句，並避開彼此重疊；可用上方直書選項調整構圖。');
    }
    document.querySelectorAll('#lyric-pos-buttons .style-thumb').forEach((b) => {
      b.classList.toggle('active', b.dataset.lyricPos === (settings.lyricPosition || 'center'));
    });
    // 「左右分散」是逐行交替左右——經典疊層（歷史行堆疊）與 KTV（自帶雙行位構圖）不支援
    const splitBtn = document.querySelector('#lyric-pos-buttons .style-thumb[data-lyric-pos="split"]');
    if (splitBtn) splitBtn.disabled = isClassic || (ui.positionMode === 'fixed' && !isTypewriter && !isParticle) || isColumnflow;

    const letterSpacingField = document.getElementById('letter-spacing-field');
    if (letterSpacingField) letterSpacingField.hidden = !['classic', 'mirror', 'paperstrip', 'typewriter', 'particle', 'spellbook'].includes(settings.template);
    const shadowField = document.getElementById('shared-lyric-shadow-field');
    // 風息成字的 Canvas 會讀 --lyric-shadow（見 lyric-template-particle.js settings()）。
    // 星砂流光／折光階梯的字是逐字光帶，每個字素自己的 text-shadow 蓋掉了外層陰影，改這個控制不會有任何變化，所以不列入。
    const supportsShadow = ['classic', 'drift', 'columnflow', 'particle'].includes(settings.template);
    if (shadowField) shadowField.hidden = !supportsShadow;
    // 經典疊層專用設定區塊：整批顯示/隱藏
    CLASSIC_ONLY_FIELD_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = !isClassic;
    });
    const effectsCard = document.getElementById('classic-only-advanced-effect-card');
    if (effectsCard) effectsCard.hidden = !supportsShadow;
    // 客製模板：依 manifest 的「沿用設定」顯示／隱藏欄位，並畫出它自己的設定項
    window.CustomTemplatePanel?.afterSync?.(settings);
    document.getElementById('display-advanced-modal')?._settingsWorkspace?.sync();
  }

  // 切換歌詞模板的唯一入口：模板畫廊、直播頁快捷模板、快捷鍵都走這裡。
  // 先存好離開模板的外觀快照，再還原目標模板的快照，經同一套 refreshControls／pushSettings 送出，
  // OBS 只收到既有的 lyric-settings:update，不重載來源、不碰播放。回傳 'ok'／'same'／'unknown'。
  // options.user=false：程式自動套用（例如切歌時套回這首記住的模板），不算使用者選的，不發 lyric-template:selected。
  function selectTemplate(nextTemplate, options = {}) {
    if (!TEMPLATE_IDS.includes(nextTemplate)) return 'unknown';
    const announce = () => {
      if (options.user === false) return;
      window.dispatchEvent(new CustomEvent('lyric-template:selected', { detail: { template: nextTemplate } }));
    };
    if (nextTemplate === settings.template) { announce(); return 'same'; }
    saveCurrentTemplateSnapshot();
    const nextSettings = templateSettings[nextTemplate] || templateDefaults(nextTemplate);
    settings = normalizeAnchor({ ...templateDefaults(nextTemplate), ...cleanSettingSnapshot(nextSettings), template: nextTemplate }, nextTemplate);
    if ((settings.template === 'classic' || settings.template === 'ktv') && settings.lyricPosition === 'split') settings.lyricPosition = 'center';
    if (settings.template === 'mirror') settings.lyricPosition = 'split';
    if (settings.template === 'typewriter' && settings.lyricPosition === 'center') settings.lyricPosition = 'split';
    if (settings.template === 'paperstrip' && !PAPERSTRIP_ORIENTS.includes(settings.paperstripOrient)) settings.paperstripOrient = 'horizontal';
    if (settings.template === 'particle' && !PARTICLE_ENTRANCES.includes(settings.particleEntrance)) settings.particleEntrance = 'auto';
    if (settings.template === 'columnflow') {
      if (!COLUMNFLOW_VARIANTS.includes(settings.columnflowVariant)) settings.columnflowVariant = 'sen';
      if (!COLUMNFLOW_ENTRANCES.includes(settings.columnflowEntrance)) settings.columnflowEntrance = 'native';
      if (!COLUMNFLOW_PLACEMENTS.includes(settings.columnflowPlacement)) settings.columnflowPlacement = 'split';
      settings.columnflowMaxLines = normalizeColumnflowMaxLines(settings.columnflowMaxLines);
      settings.columnflowSafeMargin = normalizeColumnflowSafeMargin(settings.columnflowSafeMargin);
      settings.columnflowShowSafeZoneOnObs = !!settings.columnflowShowSafeZoneOnObs;
    }
    if (STAGE_POSITION_TEMPLATES.includes(settings.template)) {
      settings.stageSafeMargin = normalizeStageSafeMargin(settings.stageSafeMargin);
      settings.stageShowSafeZoneOnObs = !!settings.stageShowSafeZoneOnObs;
    }
    refreshControls();
    pushSettings();
    if (nextTemplate === 'spellbook') requestSpellbookDemo();
    else if (nextTemplate === 'dewdrop' || nextTemplate === 'beatblocks') requestSpellbookDemo(); // 一樣要動起來才看得出是什麼
    announce();
    return 'ok';
  }

  function visibleTemplateIds() {
    return Array.from(document.querySelectorAll('#template-buttons [data-template]'))
      .filter((button) => !button.hidden)
      .map((button) => button.dataset.template)
      .filter((id) => TEMPLATE_IDS.includes(id));
  }

  function initTemplatePicker() {
    const templateButtons = Array.from(document.querySelectorAll('#template-buttons [data-template]'))
      .filter((button) => !button.hidden);
    templateButtons.forEach((btn, index) => {
      btn.addEventListener('click', () => selectTemplate(btn.dataset.template));
      btn.addEventListener('keydown', (event) => {
        let nextIndex = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % templateButtons.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + templateButtons.length) % templateButtons.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = templateButtons.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        const next = templateButtons[nextIndex];
        selectTemplate(next.dataset.template);
        next.focus();
      });
    });
    document.querySelectorAll('#intensity-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.animationIntensity = btn.dataset.intensity;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#particle-orient-buttons [data-particle-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orient = btn.dataset.particleOrient;
        if (settings.template !== 'particle' || !['horizontal', 'vertical'].includes(orient)) return;
        settings.particleOrient = orient;
        refreshControls();
        pushSettings();
      });
    });
    document.querySelectorAll('#particle-entrance-buttons [data-particle-entrance]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entrance = btn.dataset.particleEntrance;
        if (settings.template !== 'particle' || !PARTICLE_ENTRANCES.includes(entrance)) return;
        settings.particleEntrance = entrance;
        refreshControls();
        pushSettings();
      });
    });
    document.querySelectorAll('#columnflow-variant-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const variant = btn.dataset.columnflowVariant;
        if (settings.template !== 'columnflow' || !COLUMNFLOW_VARIANTS.includes(variant)) return;
        settings.columnflowVariant = variant;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#columnflow-entrance-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entrance = btn.dataset.columnflowEntrance;
        if (settings.template !== 'columnflow' || !COLUMNFLOW_ENTRANCES.includes(entrance)) return;
        settings.columnflowEntrance = entrance;
        syncTemplateButtons();
        refreshControls(); // 切到／離開「四相漂字」時，動畫強度欄要即時顯示／隱藏
        pushSettings();
      });
    });
    document.querySelectorAll('#columnflow-placement-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const placement = btn.dataset.columnflowPlacement;
        if (settings.template !== 'columnflow' || !COLUMNFLOW_PLACEMENTS.includes(placement)) return;
        settings.columnflowPlacement = placement;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-placement-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const placement = btn.dataset.jizuraPlacement;
        if (settings.template !== 'jizura' || !JIZURA_PLACEMENTS.includes(placement)) return;
        settings.jizuraPlacement = placement;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-motion-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const motion = btn.dataset.jizuraMotion;
        if (settings.template !== 'jizura' || !JIZURA_MOTIONS.includes(motion)) return;
        settings.jizuraMotion = motion;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-parts-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parts = btn.dataset.jizuraParts;
        if (settings.template !== 'jizura' || !JIZURA_PARTS.includes(parts)) return;
        settings.jizuraParts = parts;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-horror-level-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.jizuraHorrorLevel;
        if (settings.template !== 'jizura' || !JIZURA_HORROR_LEVELS.includes(level)) return;
        settings.jizuraHorrorLevel = level;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-flair-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const flair = btn.dataset.jizuraFlair;
        if (settings.template !== 'jizura' || !JIZURA_FLAIRS.includes(flair)) return;
        settings.jizuraFlair = flair;
        refreshControls();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-backinterlude-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.jizuraBackInterlude;
        if (settings.template !== 'jizura' || !JIZURA_BACK_INTERLUDES.includes(mode)) return;
        settings.jizuraBackInterlude = mode;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-backseed-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.jizuraBackSeed;
        if (settings.template !== 'jizura' || !JIZURA_BACK_SEEDS.includes(mode)) return;
        settings.jizuraBackSeed = mode;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-backmode-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.jizuraBackMode;
        if (settings.template !== 'jizura' || !JIZURA_BACK_MODES.includes(mode)) return;
        settings.jizuraBackMode = mode;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-bgswitch-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.jizuraBgSwitch;
        if (settings.template !== 'jizura' || !JIZURA_BG_SWITCHES.includes(mode)) return;
        settings.jizuraBgSwitch = mode;
        syncTemplateButtons();
        pushSettings();
      });
    });
    document.querySelectorAll('#jizura-interlude-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.jizuraInterlude;
        if (settings.template !== 'jizura' || !JIZURA_INTERLUDES.includes(mode)) return;
        settings.jizuraInterlude = mode;
        syncTemplateButtons();
        pushSettings();
      });
    });
    const sbButtons = Array.from(document.querySelectorAll('#spellbook-effect-buttons .sb-effect'));
    const selectSpellbookEffect = (effect) => {
      if (settings.template !== 'spellbook' || !SPELLBOOK_EFFECTS.includes(effect)) return;
      if (settings.spellbookEffect !== effect) {
        settings.spellbookEffect = effect;
        refreshControls();
        pushSettings();
      }
      requestSpellbookDemo();
    };
    sbButtons.forEach((btn, index) => {
      btn.addEventListener('click', () => selectSpellbookEffect(btn.dataset.spellbookEffect));
      btn.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = sbButtons[(index + step + sbButtons.length) % sbButtons.length];
        selectSpellbookEffect(next.dataset.spellbookEffect);
        next.focus();
      });
    });
    document.getElementById('spellbook-demo-replay')?.addEventListener('click', requestSpellbookDemo);
    document.querySelectorAll('#paperstrip-orient-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orient = btn.dataset.paperstripOrient;
        if (settings.template !== 'paperstrip' || !PAPERSTRIP_ORIENTS.includes(orient)) return;
        if (settings.paperstripOrient === orient) return;
        settings.paperstripOrient = orient;
        // 切排向一併帶入色彩預設（橫式白條黑字／直式黑條白字）；使用者之後仍可各自微調
        Object.assign(settings, PAPERSTRIP_ORIENT_PRESET[orient] || {});
        syncTemplateButtons();
        refreshControls();
        pushSettings();
      });
    });
    const maxLinesInput = document.getElementById('ls-columnflow-max-lines');
    if (maxLinesInput) {
      maxLinesInput.addEventListener('input', () => {
        if (settings.template !== 'columnflow') return;
        settings.columnflowMaxLines = normalizeColumnflowMaxLines(maxLinesInput.value);
        syncTemplateButtons();
        pushSettings();
      });
    }
    const safeMarginInput = document.getElementById('ls-columnflow-safe-margin');
    if (safeMarginInput) {
      safeMarginInput.addEventListener('input', () => {
        if (settings.template !== 'columnflow') return;
        settings.columnflowSafeMargin = normalizeColumnflowSafeMargin(safeMarginInput.value);
        syncTemplateButtons();
        pushSettings();
      });
    }
    const showSafeZoneInput = document.getElementById('ls-columnflow-show-safe-zone');
    if (showSafeZoneInput) {
      showSafeZoneInput.addEventListener('change', () => {
        if (settings.template !== 'columnflow') return;
        settings.columnflowShowSafeZoneOnObs = !!showSafeZoneInput.checked;
        pushSettings();
      });
    }
    const stageSafeMarginInput = document.getElementById('ls-stage-safe-margin');
    if (stageSafeMarginInput) {
      stageSafeMarginInput.addEventListener('input', () => {
        if (!STAGE_POSITION_TEMPLATES.includes(settings.template)) return;
        settings.stageSafeMargin = normalizeStageSafeMargin(stageSafeMarginInput.value);
        pushSettings();
      });
    }
    const stageShowSafeZoneInput = document.getElementById('ls-stage-show-safe-zone');
    if (stageShowSafeZoneInput) {
      stageShowSafeZoneInput.addEventListener('change', () => {
        if (!STAGE_POSITION_TEMPLATES.includes(settings.template)) return;
        settings.stageShowSafeZoneOnObs = !!stageShowSafeZoneInput.checked;
        pushSettings();
      });
    }
    document.querySelectorAll('#lyric-pos-buttons .style-thumb').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.lyricPosition = btn.dataset.lyricPos;
        syncTemplateButtons();
        pushSettings();
      });
    });
    syncTemplateButtons();
  }

  // ═══════════════════════════════════════════
  // 自訂背景（Phase 4）
  // ═══════════════════════════════════════════

  function syncBackgroundUI() {
    const previewWrap = document.getElementById('display-bg-preview-wrap');
    const previewImg = document.getElementById('display-bg-preview');
    const removeBtn = document.getElementById('display-bg-remove');
    if (previewWrap && previewImg) {
      if (settings.displayBgImage) {
        previewImg.src = `/background/${encodeURIComponent(settings.displayBgImage)}`;
        previewWrap.hidden = false;
      } else {
        previewImg.src = '';
        previewWrap.hidden = true;
      }
    }
    if (removeBtn) removeBtn.disabled = !settings.displayBgImage;
    const opacityEl = document.getElementById('display-bg-opacity');
    const opacityVal = document.getElementById('display-bg-opacity-val');
    if (opacityEl) opacityEl.value = settings.displayBgOpacity;
    if (opacityVal) opacityVal.textContent = Math.round(settings.displayBgOpacity * 100) + '%';
    const fitEl = document.getElementById('display-bg-fit');
    if (fitEl) fitEl.value = settings.displayBgFit || 'cover';
  }

  // ── 對話氣泡：間奏貼圖圖庫（上傳／刪除；內建貼圖可個別隱藏，reset 一次找回）──
  let twStickerListCache = null;
  async function deleteSticker(id) {
    try {
      const res = await PinAuth.fetchWithPin(`/api/typewriter-stickers/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || '刪除未確認');
      renderStickerGallery(d);
      pushSettings(); // 觸發 onSettings → 模板重抓圖庫
    } catch (e) { showToast(`貼圖刪除失敗：${e.message}`); }
  }
  function makeStickerCell(url, id, isBuiltin) {
    const cell = document.createElement('div');
    cell.className = isBuiltin ? 'tw-sticker-cell is-builtin' : 'tw-sticker-cell';
    const img = document.createElement('img');
    img.src = url; img.alt = ''; img.loading = 'lazy';
    cell.appendChild(img);
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'tw-sticker-del'; del.textContent = '✕';
    del.title = isBuiltin ? '拿掉這張內建貼圖（可按「還原內建貼圖」找回）' : '刪除這張貼圖';
    del.addEventListener('click', () => deleteSticker(id));
    cell.appendChild(del);
    return cell;
  }
  function renderStickerGallery(list) {
    const wrap = document.getElementById('tw-sticker-gallery');
    if (!wrap) return;
    if (list) twStickerListCache = list;
    const data = twStickerListCache;
    if (!data) { wrap.textContent = ''; return; }
    wrap.textContent = '';
    (data.builtin || []).forEach((b) => {
      const url = typeof b === 'string' ? b : (b && b.url);
      const id = typeof b === 'string' ? b.split('/').pop() : (b && b.id);
      if (url && id) wrap.appendChild(makeStickerCell(url, id, true));
    });
    (data.custom || []).forEach((s) => {
      if (s && s.url && s.id) wrap.appendChild(makeStickerCell(s.url, s.id, false));
    });
    const resetBtn = document.getElementById('tw-sticker-reset');
    if (resetBtn) resetBtn.hidden = !(data.builtinHiddenCount > 0);
  }
  function refreshStickerGallery() {
    fetch('/api/typewriter-stickers').then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) renderStickerGallery(d);
    }).catch(() => {});
  }
  function initTypewriterStickerControls() {
    const btn = document.getElementById('tw-sticker-upload-btn');
    const input = document.getElementById('tw-sticker-upload');
    if (btn && input) {
      btn.addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const files = Array.from(input.files || []);
        if (!files.length) return;
        try {
          const fd = new FormData();
          files.forEach((f) => fd.append('stickers', f));
          const res = await PinAuth.fetchWithPin('/api/typewriter-stickers', { method: 'POST', body: fd });
          const d = await res.json();
          if (!res.ok || !d.success) { showToast(d.error || '貼圖上傳失敗'); return; }
          renderStickerGallery(d);
          pushSettings();
          showToast('貼圖已加入圖庫');
        } catch (e) {
          showToast('貼圖上傳失敗');
        } finally {
          input.value = '';
        }
      });
    }
    const resetBtn = document.getElementById('tw-sticker-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        try {
          const res = await PinAuth.fetchWithPin('/api/typewriter-stickers/reset-builtin', { method: 'POST' });
          const d = await res.json();
          if (!res.ok || !d.success) { showToast(d.error || '還原失敗'); return; }
          renderStickerGallery(d);
          pushSettings();
          showToast('內建貼圖已還原');
        } catch (e) { showToast('還原失敗'); }
      });
    }
    refreshStickerGallery();
  }

  function initBackgroundControls() {
    const uploadInput = document.getElementById('display-bg-upload');
    if (uploadInput) {
      uploadInput.addEventListener('change', async () => {
        const file = uploadInput.files && uploadInput.files[0];
        if (!file) return;
        try {
          const formData = new FormData();
          formData.append('background', file);
          const res = await PinAuth.fetchWithPin('/api/background', { method: 'POST', body: formData });
          const data = await res.json();
          if (!res.ok || !data.success) {
            showToast(data.error || '背景上傳失敗');
            return;
          }
          settings.displayBgImage = data.filename;
          syncBackgroundUI();
          pushSettings();
          showToast('背景已更新');
        } catch (e) {
          showToast('背景上傳失敗');
        } finally {
          uploadInput.value = '';
        }
      });
    }

    const removeBtn = document.getElementById('display-bg-remove');
    if (removeBtn) {
      removeBtn.addEventListener('click', async () => {
        try {
          const res = await PinAuth.fetchWithPin('/api/background', { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok || !data.success) throw new Error(data.error || '伺服器未確認刪除');
        } catch (e) { showToast(`背景刪除失敗：${e.message}`); return; }
        settings.displayBgImage = '';
        syncBackgroundUI();
        pushSettings();
      });
    }

    const opacityEl = document.getElementById('display-bg-opacity');
    if (opacityEl) {
      opacityEl.addEventListener('input', () => {
        settings.displayBgOpacity = parseFloat(opacityEl.value);
        const v = document.getElementById('display-bg-opacity-val');
        if (v) v.textContent = Math.round(settings.displayBgOpacity * 100) + '%';
        pushSettings();
      });
    }

    const fitEl = document.getElementById('display-bg-fit');
    if (fitEl) {
      fitEl.addEventListener('change', () => {
        settings.displayBgFit = fitEl.value;
        pushSettings();
      });
    }

    syncBackgroundUI();
  }

  function renderLyricPresetUI() {
    const sel = document.getElementById('lyric-preset-select');
    const loadBtn = document.getElementById('lyric-preset-load');
    const delBtn = document.getElementById('lyric-preset-delete');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = lyricPresets.length
      ? lyricPresets.map((p) => '<option data-i18n-skip value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + '</option>').join('')
      : '<option value="">尚未保存預設</option>';
    if (lyricPresets.some((p) => p.id === current)) sel.value = current;
    const disabled = lyricPresets.length === 0;
    if (loadBtn) loadBtn.disabled = disabled;
    if (delBtn) delBtn.disabled = disabled;
  }

  function validateLyricPresetCapacity(name) {
    // Validate the live list at confirmation, not when the naming dialog opened.
    // A local or optimistic list is not proof that the server is full.
    if (!serverPresetsAtCapacity || !SocketClient.connected() || lyricPresets.length < MAX_LYRIC_PRESETS
        || lyricPresets.some((preset) => preset.name === name)) return '';
    return workspaceText('lyricStyle.presetLimit', `最多保存 ${MAX_LYRIC_PRESETS} 組預設。請輸入既有名稱覆寫，或刪除一組再試。`,
      { max: MAX_LYRIC_PRESETS });
  }

  function askLyricPresetName(defaultName, validateName) {
    const modal = document.getElementById('lyric-preset-name-modal');
    const input = document.getElementById('lyric-preset-name-input');
    const confirmBtn = document.getElementById('lyric-preset-name-confirm');
    const cancelBtn = document.getElementById('lyric-preset-name-cancel');
    const error = document.getElementById('lyric-preset-name-error');
    if (!modal || !input || !confirmBtn || !cancelBtn) return Promise.resolve('');

    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        modal.hidden = true;
        confirmBtn.removeEventListener('click', onConfirm);
        cancelBtn.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        input.removeEventListener('keydown', onKeydown);
        resolve(value);
      };
      const showError = (msg) => {
        if (!error) return;
        error.textContent = msg;
        error.classList.toggle('is-visible', !!msg);
      };
      const onConfirm = () => {
        const name = input.value.trim();
        if (!name) {
          showError('請輸入預設名稱');
          input.focus();
          return;
        }
        const message = validateName?.(name);
        if (message) {
          showError(message);
          input.focus();
          return;
        }
        finish(name);
      };
      const onCancel = () => finish('');
      const onBackdrop = (e) => { if (e.target === modal) finish(''); };
      const onKeydown = (e) => {
        // Enter/Escape belong to the input method while choosing characters.
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') onConfirm();
        if (e.key === 'Escape') finish('');
      };

      input.value = defaultName || '';
      showError('');
      modal.hidden = false;
      confirmBtn.addEventListener('click', onConfirm);
      cancelBtn.addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      input.addEventListener('keydown', onKeydown);
      setTimeout(() => { input.focus(); input.select(); }, 0);
    });
  }

  function initLyricPresetControls() {
    const saveBtn = document.getElementById('lyric-preset-save');
    const loadBtn = document.getElementById('lyric-preset-load');
    const delBtn = document.getElementById('lyric-preset-delete');
    const sel = document.getElementById('lyric-preset-select');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const defaultName = (settings.template || 'classic') + ' ' + new Date().toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
        const name = await askLyricPresetName(defaultName, validateLyricPresetCapacity);
        if (!name) return;
        saveCurrentTemplateSnapshot();
        const existing = lyricPresets.find((p) => p.name === name);
        if (existing) {
          const confirmed = await window.PanelConfirm?.request({
            title: '覆蓋同名歌詞預設？',
            summary: `「${name}」已存在。`,
            impact: '原本的這組歌詞外觀設定會被目前設定取代。',
            confirmLabel: '覆蓋預設',
          });
          if (!confirmed) return;
        }
        const item = { id: existing ? existing.id : String(Date.now()), name, settings: cleanSettingSnapshot(settings) };
        if (existing) existing.settings = item.settings;
        else lyricPresets.push(item);
        saveSettings();
        const payload = buildSettingsPayload();
        confirmSettingsSaved(payload);
        renderLyricPresetUI();
        if (sel) sel.value = item.id;
        showToast('已保存歌詞外觀預設');
      });
    }
    if (loadBtn) {
      loadBtn.addEventListener('click', () => {
        const item = lyricPresets.find((p) => p.id === (sel && sel.value));
        if (!item) return;
        const template = item.settings.template;
        // A saved preset can outlive its custom template, or be shown before its
        // catalog is ready. Do not write that template's appearance into Classic.
        if (window.CustomTemplateSchema?.isCustomTemplateId(template) && !TEMPLATE_IDS.includes(template)) {
          showToast(workspaceText('lyricStyle.presetTemplateUnavailable', '這個預設使用的客製模板目前無法使用，現有外觀未變更。'));
          return;
        }
        saveCurrentTemplateSnapshot();
        settings = { ...templateDefaults(template), ...cleanSettingSnapshot(item.settings) };
        if (!TEMPLATE_IDS.includes(settings.template)) settings.template = 'classic';
        if ((settings.template === 'classic' || settings.template === 'ktv') && settings.lyricPosition === 'split') settings.lyricPosition = 'center';
        if (settings.template === 'typewriter' && settings.lyricPosition === 'center') settings.lyricPosition = 'split';
        if (settings.template === 'paperstrip' && !PAPERSTRIP_ORIENTS.includes(settings.paperstripOrient)) settings.paperstripOrient = 'horizontal';
        if (settings.template === 'particle' && !PARTICLE_ENTRANCES.includes(settings.particleEntrance)) settings.particleEntrance = 'auto';
        if (settings.template === 'columnflow') {
          if (!COLUMNFLOW_VARIANTS.includes(settings.columnflowVariant)) settings.columnflowVariant = 'sen';
          if (!COLUMNFLOW_ENTRANCES.includes(settings.columnflowEntrance)) settings.columnflowEntrance = 'native';
          if (!COLUMNFLOW_PLACEMENTS.includes(settings.columnflowPlacement)) settings.columnflowPlacement = 'split';
          settings.columnflowMaxLines = normalizeColumnflowMaxLines(settings.columnflowMaxLines);
        }
        refreshControls();
        pushSettings();
        showToast('已套用歌詞外觀預設');
      });
    }
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        const item = lyricPresets.find((p) => p.id === (sel && sel.value));
        if (!item) return;
        const confirmed = await window.PanelConfirm?.request({
          title: `刪除預設「${item.name}」？`,
          summary: '這組已儲存的歌詞外觀預設會被刪除。',
          impact: '目前套用中的歌詞外觀不會改變，但這組預設無法復原。',
          tone: 'danger',
          confirmLabel: '刪除預設',
        });
        if (!confirmed) return;
        lyricPresets = lyricPresets.filter((p) => p.id !== item.id);
        saveSettings();
        const payload = buildSettingsPayload();
        confirmSettingsSaved(payload);
        renderLyricPresetUI();
        showToast('已刪除歌詞外觀預設');
      });
    }
    renderLyricPresetUI();
  }

  function initSettingsPanel() {
    CONTROLS.forEach((c) => bindControl(c.id, c.key, c));
    bindGlobalToggle('ls-traditional', 'convertTraditional');
    bindGlobalToggle('ls-progress-bar', 'showProgressBar');

    // 陰影：預設樣式 + 顏色 → 組成 CSS 字串。經典疊層與風息成字共用同一組（不同 id、同一份 state）。
    const applyShadow = () => { settings.shadow = buildShadow(settings.shadowPreset, settings.shadowColor); };
    ['ls-shadow', 'ls-particle-shadow-sel'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.value = settings.shadowPreset || 'soft';
      sel.addEventListener('change', () => {
        settings.shadowPreset = sel.value;
        applyShadow();
        refreshControls();
        pushSettings();
      });
    });
    ['ls-shadow-color', 'ls-particle-shadow-color'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = settings.shadowColor || '#000000';
      el.addEventListener('input', () => {
        settings.shadowColor = el.value;
        applyShadow();
        refreshControls();
        pushSettings();
      });
    });

    // 高亮發光：顏色 + 強度（原子值 → 合成 settings.glow）
    const glowColorEl = document.getElementById('ls-glow-color');
    if (glowColorEl) {
      glowColorEl.value = settings.glowColor || '#ffd6a5';
      glowColorEl.addEventListener('input', () => {
        settings.glowColor = glowColorEl.value;
        applyGlow();
        pushSettings();
      });
    }
    const glowStrengthEl = document.getElementById('ls-glow-strength');
    if (glowStrengthEl) {
      glowStrengthEl.value = settings.glowStrength;
      const glowVal = document.getElementById('ls-glow-strength-val');
      if (glowVal) glowVal.textContent = (Number(settings.glowStrength) > 0 ? settings.glowStrength + 'px' : '關');
      glowStrengthEl.addEventListener('input', () => {
        settings.glowStrength = parseFloat(glowStrengthEl.value);
        if (glowVal) glowVal.textContent = (settings.glowStrength > 0 ? settings.glowStrength + 'px' : '關');
        applyGlow();
        pushSettings();
      });
    }

    // 背景框：顏色 + 透明度（原子值 → 合成 settings.textBg / textBgPad）
    const bgColorEl = document.getElementById('ls-bg-color');
    if (bgColorEl) {
      bgColorEl.value = settings.bgColor || '#000000';
      bgColorEl.addEventListener('input', () => {
        settings.bgColor = bgColorEl.value;
        applyBg();
        pushSettings();
      });
    }
    const bgOpacityEl = document.getElementById('ls-bg-opacity');
    if (bgOpacityEl) {
      bgOpacityEl.value = settings.bgOpacity;
      const bgVal = document.getElementById('ls-bg-opacity-val');
      if (bgVal) bgVal.textContent = (Number(settings.bgOpacity) > 0 ? Math.round(settings.bgOpacity * 100) + '%' : '關');
      bgOpacityEl.addEventListener('input', () => {
        settings.bgOpacity = parseFloat(bgOpacityEl.value);
        if (bgVal) bgVal.textContent = (settings.bgOpacity > 0 ? Math.round(settings.bgOpacity * 100) + '%' : '關');
        applyBg();
        pushSettings();
      });
    }

    // 自訂字體（系統字體下拉 / 手動輸入，離線可用）
    initCustomFont();

    // 歌詞位置 3×3 定位格 + 細調
    initPosGrid();

    // 排版模板（v4）與自訂背景（Phase 4）
    initTemplatePicker();
    window.LyricTemplates = Object.freeze({
      select(id, options) {
        if (!visibleTemplateIds().includes(id)) return 'unknown';
        return selectTemplate(id, options || {});
      },
      current: () => settings.template,
      available: visibleTemplateIds,
    });
    // 給 custom-template-panel.js：讀目前設定、改客製模板自己的設定、重畫設定區
    window.LyricSettingsBridge = Object.freeze({
      current: () => settings,
      setCustomOptions(values) {
        if (!LyricTemplateDefaults.isCustomTemplate?.(settings.template)) return false;
        settings.customOptions = { ...(values || {}) };
        pushSettings();
        return true;
      },
      select: (id, options) => selectTemplate(id, options || {}),
      refresh: () => syncTemplateButtons(),
    });
    window.dispatchEvent(new CustomEvent('lyric-templates:ready'));
    initLyricPresetControls();
    initBackgroundControls();
    initTypewriterStickerControls();

    // 重置按鈕：回到預設並推送一次
    const resetBtn = document.getElementById('ls-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const tpl = TEMPLATE_IDS.includes(settings.template) ? settings.template : 'classic';
        settings = templateDefaults(tpl);
        templateSettings[tpl] = { ...settings };
        saveSettings();
        refreshControls();
        previewToIframe(settings);
        const payload = buildSettingsPayload();
        confirmSettingsSaved(payload);
      });
    }

    // 伺服器為設定的真實來源：連線取得 state 後採用其持久化設定；
    // 重連後允許再採用一次（避免換瀏覽器 / 清掉 localStorage 後把設定洗成預設）。
    SocketClient.on('state:sync', adoptServerSettings);
    // 這個檔案排在很後面才載入：面板開得慢時，第一份 state:sync 可能在上面這行註冊之前就到了。
    // app.js 會把那份的歌詞設定留在 AppShared.serverLyricSettings，這裡補採用一次，
    // 免得面板拿著這台瀏覽器存的舊設定、下一次改任何歌詞設定時把伺服器的蓋掉。
    if (!serverSettingsApplied && window.AppShared && AppShared.serverLyricSettings) {
      adoptServerSettings({ lyricSettings: AppShared.serverLyricSettings });
    }
    // 手機遙控器或另一個面板改模板/預設時，現有面板也要立即更新；
    // 這裡只採用並刷新 UI，不回送 socket，避免自己的事件形成迴圈。
    SocketClient.on('lyric-settings:update', applyServerSettings);
    SocketClient.on('connection-change', (connected) => {
      if (!connected) {
        serverSettingsApplied = false;
        serverPresetsAtCapacity = false;
      }
    });
  }

  // ═══════════════════════════════════════════
  // 歌詞選擇器
  // ═══════════════════════════════════════════

  let pickerCurrentTrack = null;
  // 播放模式（player-mode.js）打開選擇器時：選好的歌詞交給它，不走直播的 lyrics:manual
  // （那條會寫直播清單與歌曲庫；播放模式不碰直播資料）。
  let pickerOnApply = null;
  const pickerSearchCache = new Map();
  // 目前畫面上應該顯示哪一次搜尋的結果。各來源查詢可能要好幾秒：這段時間使用者換了一首歌
  // 再打開選擇器（或改了搜尋字），舊的回應晚到時不能蓋掉畫面——否則點下去的候選歌詞
  // 是上一首歌的，卻會被套用到現在這首。
  let pickerActiveSearchKey = null;
  // 正在跑的那一次邊查邊交搜尋（同時只有一個）
  let pickerLive = null;

  function pickerSearchKey(track, artist, title, duration) {
    return `${track?.id || ''}\u0000${artist.trim()}\u0000${title.trim()}\u0000${duration}`;
  }

  // 選擇器平常內嵌在直播頁準備區；從別的頁（例如歌曲庫）打開時，那一頁的 view 是 display:none，
  // 所以暫時把它搬到 body 變成置中浮窗，關閉時再搬回原位。
  let pickerHome = null;
  let pickerBackdrop = null;
  function pickerHostVisible(modal) {
    const host = pickerHome ? pickerHome.parent : modal.parentNode;
    const view = host && host.closest ? host.closest('.view') : null;
    return !view || view.classList.contains('is-active');
  }
  function floatPicker(modal) {
    if (pickerHome) return;
    pickerHome = { parent: modal.parentNode, next: modal.nextSibling };
    pickerBackdrop = document.createElement('div');
    pickerBackdrop.className = 'prep-picker-backdrop';
    pickerBackdrop.addEventListener('click', closePicker);
    document.body.appendChild(pickerBackdrop);
    document.body.appendChild(modal);
    modal.classList.add('is-floating');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'lyrics-picker-title');
  }
  function dockPicker(modal) {
    if (!pickerHome) return;
    pickerHome.parent.insertBefore(modal, pickerHome.next);
    pickerHome = null;
    modal.classList.remove('is-floating');
    modal.removeAttribute('role');
    modal.removeAttribute('aria-modal');
    modal.removeAttribute('aria-labelledby');
    if (pickerBackdrop) { pickerBackdrop.remove(); pickerBackdrop = null; }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pickerHome) closePicker();
  });

  function renderPickerApplyTarget() {
    const modal = document.getElementById('lyrics-picker-modal');
    const label = document.getElementById('lyrics-picker-apply-target');
    if (!label) return;
    const title = pickerCurrentTrack?.title || pickerCurrentTrack?.name;
    const inline = !!(title && modal && !modal.hidden && modal.hasAttribute('data-inline-picker') && !pickerHome && !pickerOnApply);
    // The editable search fields and current live song do not own this picker.
    const song = inline ? [title, pickerCurrentTrack.artist].filter(Boolean).join(' · ') : '';
    label.textContent = inline ? pickerT('livePrep.pickerApplyTarget', { song }, '歌詞會套用到：' + song) : '';
    label.hidden = !inline;
  }

  function openPicker(track, options = {}) {
    if (!track) {
      showToast('請先選擇一首歌曲');
      return;
    }
    pickerCurrentTrack = track;
    pickerOnApply = typeof options.onApply === 'function' ? options.onApply : null;
    const modal = document.getElementById('lyrics-picker-modal');
    if (!modal) return;
    modal.hidden = false;
    // 直播頁改版後選擇器內嵌在「準備區」（data-inline-picker），不是 modal：捲到看得見的位置；
    // 所在的頁沒有顯示時（例如從歌曲庫開）改成浮窗
    if (modal.hasAttribute('data-inline-picker')) {
      if (pickerHome || options.float === true || !pickerHostVisible(modal)) {
        floatPicker(modal);
        requestAnimationFrame(() => document.getElementById('picker-title')?.focus());
      } else {
        requestAnimationFrame(() => modal.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      }
    }

    renderPickerApplyTarget();

    // 預填搜尋欄（使用者可改成正確的歌手/歌名再搜尋）
    const artistEl = document.getElementById('picker-artist');
    const titleEl = document.getElementById('picker-title');
    if (artistEl) artistEl.value = track.artist || '';
    if (titleEl) titleEl.value = track.title || track.name || '';

    runPickerSearch();
  }

  // 依搜尋欄目前的歌手/歌名查詢候選歌詞（自動開啟時與手動「搜尋」共用）
  // 各來源同時問、誰先回來誰先出現（伺服器用 NDJSON 一行一行送，跟 YouTube 搜尋同一套）：
  // - 新到的候選一律接在最後面，已經在畫面上的候選不移動、不重排，也不搶焦點／捲動位置。
  // - 還有來源沒回來時，最下面一行寫「還在問：…」；全部回來前不顯示「沒有找到」。
  // - 全部回來後存進快取；之後從快取打開是一次全部畫出，照原本的排序。
  // - 關掉選擇器時搜尋繼續在背景跑（結果只收進記憶，不畫）；同一首同樣的搜尋字再打開就接回去，不重問一次。
  //   換別首歌或改搜尋字才中斷舊的連線。
  function runPickerSearch({ retryIncomplete = false } = {}) {
    const body = document.getElementById('lyrics-picker-body');
    if (!body) return;
    const artist = (document.getElementById('picker-artist') || {}).value || '';
    const title = (document.getElementById('picker-title') || {}).value || '';
    if (!title.trim()) {
      pickerActiveSearchKey = null;
      stopPickerLiveSearch();
      body.innerHTML = '<div class="picker-empty">請輸入歌名再搜尋</div>';
      return;
    }

    const payload = {
      artist: artist.trim(),
      title: title.trim(),
      duration: Math.round((pickerCurrentTrack && pickerCurrentTrack.duration) || 0),
    };
    const cacheKey = pickerSearchKey(pickerCurrentTrack, payload.artist, payload.title, payload.duration);
    pickerActiveSearchKey = cacheKey;
    const cached = pickerSearchCache.get(cacheKey);
    const searching = pickerLive?.key === cacheKey && !pickerLive.done && !pickerLive.failed && !pickerLive.finished;
    // 某個來源沒查完時保留已到的候選，但手動按搜尋應能再試同樣的歌名。
    // 如果已在重查，收起又開啟也接回同一次搜尋，而不是回到已完成的部分結果。
    if (cached && (!cached.incomplete || (!retryIncomplete && !searching))) {
      stopPickerLiveSearch();
      renderCandidates(body, cached.candidates, cached.providerHealth);
      return;
    }
    if (searching) {
      renderPickerLive(body, pickerLive);
      return;
    }
    stopPickerLiveSearch();

    const live = {
      key: cacheKey,
      controller: new AbortController(),
      candidates: [],
      pending: null,
      done: false,
      finished: false,
      incomplete: false,
      failed: '',
      health: null,
    };
    pickerLive = live;
    renderPickerLive(body, live);

    const isCurrent = () => pickerLive === live;
    const visible = () => isCurrent() && pickerActiveSearchKey === live.key && pickerBodyShowing(body);
    requestPickerCandidates(payload, live.controller, (data) => {
      if (!isCurrent()) return;
      const fresh = Array.isArray(data.candidates) && data.type !== 'done'
        ? data.candidates.filter(c => c && !live.candidates.some(x => x.id === c.id)) : [];
      if (Array.isArray(data.pending)) live.pending = data.pending;
      if (data.type === 'update' && ['failure', 'timeout', 'skipped'].includes(data.status)) live.incomplete = true;
      if (data.type === 'done') {
        live.done = true;
        live.pending = [];
        live.health = data.providerHealth;
        const all = Array.isArray(data.candidates) ? data.candidates : [];
        if (all.length) pickerSearchCache.set(live.key, {
          candidates: all, providerHealth: data.providerHealth, incomplete: live.incomplete,
        });
        // 全部一次交出（伺服器兩分鐘內查過同樣的字、或不支援串流）：沒有先到的候選，就跟以前一樣照原本排序整批畫出
        if (!live.candidates.length) {
          live.candidates = all.slice();
          if (visible()) renderPickerLive(body, live, { allAtOnce: true });
          return;
        }
      }
      live.candidates.push(...fresh);
      if (visible()) updatePickerLive(body, live, fresh);
    }).catch((err) => {
      if (!isCurrent() || live.controller.signal.aborted) return;
      live.failed = (err && err.message) || 'error';
      if (visible()) updatePickerLive(body, live, []);
    }).finally(() => {
      if (isCurrent()) live.finished = true;
    });
  }

  // 目前的選擇器畫面還是這次搜尋的（沒有被關掉）
  function pickerBodyShowing(body) {
    const modal = document.getElementById('lyrics-picker-modal');
    return !!body && !(modal && modal.hidden);
  }

  function stopPickerLiveSearch() {
    const live = pickerLive;
    pickerLive = null;
    if (live && !live.finished) {
      try { live.controller.abort(); } catch (_) { /* ignore */ }
    }
  }

  async function requestPickerCandidates(payload, controller, onUpdate) {
    const signals = [controller.signal];
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') signals.push(AbortSignal.timeout(60000));
    const signal = signals.length > 1 && typeof AbortSignal.any === 'function' ? AbortSignal.any(signals) : controller.signal;
    const response = await PinAuth.fetchWithPin('/api/lyrics/candidates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, stream: true }),
      signal,
    });
    const failure = (data) => new Error((data && data.error) || `HTTP ${response.status}`);
    const isStream = response.headers && typeof response.headers.get === 'function'
      && String(response.headers.get('content-type') || '').includes('application/x-ndjson');
    if (!isStream || !response.body) {
      const data = await response.json();
      if (response.ok === false || !data || !data.success) throw failure(data);
      onUpdate({ ...data, type: 'done', allAtOnce: true });
      return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completed = false;
    const line = (value) => {
      if (!value.trim()) return;
      const data = JSON.parse(value);
      if (!data.success) throw failure(data);
      onUpdate(data);
      if (data.type === 'done') completed = true;
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        if (buffer.length > 8 * 1024 * 1024) throw new Error('response too large');
        let end;
        while ((end = buffer.indexOf('\n')) >= 0) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1); }
        if (done) { if (buffer.trim()) line(buffer); break; }
      }
      if (!completed) throw new Error('connection closed');
    } finally {
      try { reader.releaseLock(); } catch (_) { /* ignore */ }
    }
  }

  function pickerT(key, vars, fallback) {
    const value = window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key, vars) : '';
    return value && value !== key ? value : fallback;
  }

  // 最下面那一行：還在問哪些來源（只有一行、不搶眼）。沒有候選時用原本置中的「搜尋中」樣式。
  function pickerPendingText(live) {
    const names = (live.pending || []).map(p => (p && (p.label || p.name)) || '').filter(Boolean);
    if (!live.pending || !names.length) return '正在從各來源搜尋歌詞';
    const sep = pickerT('lyrics.pickerSourceSep', null, '、');
    return pickerT('lyrics.pickerStillAsking', { sources: names.join(sep) }, `還在問：${names.join(sep)}`);
  }

  function pickerStatusEl(body) {
    return body.querySelector('.picker-pending');
  }

  function renderPickerStatus(body, live) {
    let status = pickerStatusEl(body);
    const busy = !live.done && !live.failed;
    if (!busy) {
      if (status) status.remove();
      return;
    }
    if (!status) {
      status = document.createElement('div');
      status.setAttribute('role', 'status');
      body.appendChild(status);
    }
    status.className = 'picker-loading picker-pending' + (live.candidates.length ? ' is-inline' : '');
    status.innerHTML = `<span class="loading-spinner"></span><span class="picker-pending-text">${escapeHtml(pickerPendingText(live))}</span><span class="busy-dots"></span>`;
    // 狀態列永遠在最下面：候選插在它前面，不會被它推動
    if (status !== body.lastElementChild) body.appendChild(status);
  }

  function renderPickerEnd(body, live, options) {
    if (live.failed) {
      if (live.candidates.length) {
        const note = document.createElement('div');
        note.className = 'picker-health-notice';
        note.textContent = `查詢失敗：${live.failed}`;
        body.appendChild(note);
      } else {
        body.innerHTML = `<div class="picker-empty">查詢失敗：${escapeHtml(live.failed)}</div>`;
      }
      return;
    }
    if (!live.candidates.length) {
      body.innerHTML = '<div class="picker-empty">沒有找到任何來源的歌詞<br>試試只填歌名、或改用「貼上歌詞」手動輸入</div>';
      renderProviderHealth(body, live.health);
      return;
    }
    // 邊查邊交時提示放最下面：放上面會把已經在畫面上的候選往下推。整批畫出時照以前放最上面。
    renderProviderHealth(body, live.health, { append: !(options && options.allAtOnce) });
  }

  // 從頭畫一次（剛開始搜尋、或關掉後再打開接回同一個搜尋）
  function renderPickerLive(body, live, options) {
    if (options && options.allAtOnce && live.candidates.length) {
      renderCandidates(body, live.candidates, live.health);
      return;
    }
    if (!live.candidates.length && !live.pending && !live.done && !live.failed) {
      // 剛開始、還不知道要等哪些來源：跟以前一樣的「正在從各來源搜尋歌詞」
      body.innerHTML = '<div class="picker-loading picker-pending" role="status"><span class="loading-spinner"></span><span class="picker-pending-text">正在從各來源搜尋歌詞</span><span class="busy-dots"></span></div>';
      return;
    }
    body.innerHTML = '';
    live.candidates.forEach(c => body.appendChild(buildCandidateEl(body, c)));
    if (live.done || live.failed) renderPickerEnd(body, live, options);
    else renderPickerStatus(body, live);
  }

  // 收到一筆更新：新候選接在最後（狀態列之前），其他東西不動
  function updatePickerLive(body, live, fresh) {
    const status = pickerStatusEl(body);
    fresh.forEach(c => body.insertBefore(buildCandidateEl(body, c), status));
    if (live.done || live.failed) {
      if (status) status.remove();
      renderPickerEnd(body, live);
    } else {
      renderPickerStatus(body, live);
    }
  }

  function renderProviderHealth(body, health, options) {
    if (!Array.isArray(health)) return;
    const paused = health.filter(item => item.state === 'paused');
    const timeouts = health.reduce((sum, item) => sum + (Number(item.timeouts) || 0), 0);
    if (paused.length === 0 && timeouts === 0) return;
    const notice = document.createElement('div');
    notice.className = 'picker-health-notice';
    const parts = [];
    if (paused.length) parts.push(`${paused.length} 個來源暫時休息，稍後會自動重試`);
    if (timeouts) parts.push(`本次執行已記錄 ${timeouts} 次逾時`);
    notice.textContent = parts.join('；');
    if (options && options.append) body.appendChild(notice);
    else body.prepend(notice);
  }

  function renderCandidates(body, candidates, health) {
    body.innerHTML = '';
    candidates.forEach((c) => body.appendChild(buildCandidateEl(body, c)));
    renderProviderHealth(body, health);
  }

  function buildCandidateEl(body, c) {
    const el = document.createElement('div');
    el.className = 'candidate';

    const tags = [];
    tags.push(`<span class="candidate-tag ${c.isWordByWord ? 'word' : ''}">${c.isWordByWord ? '逐字' : '逐句'}</span>`);
    if (c.durationMatch) tags.push('<span class="candidate-tag match">時長吻合</span>');
    tags.push(`<span class="candidate-tag">${c.lineCount} 行</span>`);

    const preview = (c.preview || []).map(p =>
      `<div class="cp-line"><span class="cp-time">${escapeHtml(p.timeLabel)}</span><span>${escapeHtml(p.text || '（空行）')}</span></div>`
    ).join('');
    // lrc.red 的使用條款要求註明出處並連回：來源名稱本身就是連到這首歌頁面的連結（在系統瀏覽器開）。
    const creditUrl = creditLinkFor(c);
    const sourceName = creditUrl
      ? `<a class="candidate-source candidate-source-link" href="${escapeHtml(creditUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(window.I18n ? window.I18n.t('lyrics.creditOpen') : '在瀏覽器開啟 lrc.red')}">${escapeHtml(c.sourceLabel)}</a>`
      : `<span class="candidate-source">${escapeHtml(c.sourceLabel)}</span>`;

    el.innerHTML = `
      <div class="candidate-head">
        ${sourceName}
        ${tags.join('')}
      </div>
      <div class="candidate-preview">${preview || '<span class="cp-time">無預覽</span>'}</div>
    `;

    el.querySelector('.candidate-source-link')?.addEventListener('click', (event) => event.stopPropagation());
    el.addEventListener('click', () => {
      body.querySelectorAll('.candidate').forEach(x => x.classList.remove('selected'));
      el.classList.add('selected');
      applyCandidate(c);
    });

    return el;
  }

  // 只接受 lrc.red 首頁或歌曲頁（/s/ISRC）；伺服器給的網址不合這個形狀就連首頁。
  function creditLinkFor(candidate) {
    if (!candidate || candidate.source !== 'lrcred') return '';
    const url = String(candidate.sourceUrl || '');
    return /^https:\/\/lrc\.red\/s\/[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(url) ? url : 'https://lrc.red';
  }

  function applyCandidate(candidate) {
    if (!pickerCurrentTrack) return;
    if (pickerOnApply) {
      const onApply = pickerOnApply;
      onApply(candidate);
      setTimeout(closePicker, 600);
      return;
    }
    // 透過 app.js 的 applyManualLyrics 套用（會同步更新本地播放清單顯示——歌詞狀態 dot
    // 立即翻色，不限於當前播放中的那首——並照舊持久化到伺服器/自動羅馬化/記憶）。
    if (window.VKState && window.VKState.applyManualLyrics) {
      window.VKState.applyManualLyrics(pickerCurrentTrack.id, candidate.lyrics, candidate.type, null, undefined, candidate.source);
    } else {
      SocketClient.send('lyrics:manual', {
        trackId: pickerCurrentTrack.id,
        lyrics: candidate.lyrics,
        lyricsType: candidate.type,
        parsedLyrics: null, // 由顯示端解析
        source: candidate.source, // 讓伺服器切換此來源記住的時間偏移
      });
    }
    showToast(`已套用 ${candidate.sourceLabel} 的歌詞`);
    setTimeout(closePicker, 600);
    document.dispatchEvent(new CustomEvent('lyrics-picker:applied', { detail: { trackId: pickerCurrentTrack.id } }));
  }

  function closePicker() {
    pickerOnApply = null;
    const modal = document.getElementById('lyrics-picker-modal');
    if (!modal) return;
    modal.hidden = true;
    dockPicker(modal);
    renderPickerApplyTarget();
  }

  function initPicker() {
    const openBtn = document.getElementById('btn-lyrics-picker');
    const closeBtn = document.getElementById('lyrics-picker-close');
    const modal = document.getElementById('lyrics-picker-modal');

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        // 直播頁「準備區」選中的那首優先（live-prep.js），否則用目前歌曲（app.js 掛在 window.VKState）
        const prepIdx = window.AppShared && typeof AppShared.prepTargetIndex === 'function' ? AppShared.prepTargetIndex() : -1;
        const track = (prepIdx >= 0 && AppShared.state.playlist[prepIdx])
          || ((window.VKState && window.VKState.getCurrentTrack) ? window.VKState.getCurrentTrack() : null);
        openPicker(track);
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closePicker);
    window.addEventListener('i18n:change', renderPickerApplyTarget);
    if (modal && !modal.hasAttribute('data-inline-picker')) {
      modal.addEventListener('click', (e) => { if (e.target === modal) closePicker(); });
    }

    // 自訂搜尋：按鈕 + 兩個輸入框 Enter
    const searchBtn = document.getElementById('picker-search-btn');
    const searchManually = () => runPickerSearch({ retryIncomplete: true });
    if (searchBtn) searchBtn.addEventListener('click', searchManually);
    ['picker-artist', 'picker-title'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('keydown', (e) => {
        // 選字和按住 Enter 不取消仍在查詢的候選；放開後再按才搜尋。
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && !e.repeat) searchManually();
      });
    });
  }

  // ═══════════════════════════════════════════
  // 工具
  // ═══════════════════════════════════════════

  function showToast(msg) {
    const t = document.getElementById('app-toast');
    if (!t) { console.log('[Toast]', msg); return; }
    t.textContent = msg;
    t.classList.add('visible');
    setTimeout(() => t.classList.remove('visible'), 2200);
  }

  // 讓播放清單的「歌詞狀態」按鈕（app.js）可以直接為任一首歌開啟選擇器，
  // 不限於目前播放中的那首。
  window.LyricPicker = { open: openPicker };

  // ─── 啟動 ───
  let lastDisplayFontWarnAt = 0;
  function init() {
    initSettingsPanel();
    initPicker();
    window.addEventListener('i18n:change', syncTemplateButtons);
    // OBS 顯示端回報「字型名稱可能沒解析到」（診斷用，見 socket-handler.js font-probe:report）。
    // 純提示：不改任何 state。面板端再 debounce 一層，避免多個顯示端同時回報洗版。
    SocketClient.on('font-probe:warning', (payload) => {
      const now = Date.now();
      if (now - lastDisplayFontWarnAt < 8000) return;
      lastDisplayFontWarnAt = now;
      const fontName = (payload && typeof payload.name === 'string') ? payload.name.slice(0, 80) : '';
      showToast(fontName
        ? `OBS 顯示端回報：無法確認字型「${fontName}」已解析，畫面可能使用備援字型`
        : 'OBS 顯示端回報：目前字型可能未成功解析，畫面可能使用備援字型');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
