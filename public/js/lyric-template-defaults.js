(function (root) {
  'use strict';

  // 預設值（與 display.css 的 :root 對齊）
  const DEFAULT_SETTINGS = {
    fontSize: 56,
    fontFamily: "'Noto Sans SC', 'Noto Sans JP', 'Noto Sans KR', sans-serif",
    fontFamilyLatin: '', // 英文（拉丁字母/數字）專用字體；空＝跟主字體。display 端會組成「英文字體, 主字體」
    // 由 /api/fonts 回傳的 opaque ID；只有輸出端成功以 FontFace 載入字型檔才會使用。
    fontAssetId: '',
    fontFamilyLatinAssetId: '',
    fontWeight: 900,
    color: '#8f8f8f',
    activeColor: '#febc6c',
    // 打字機模板：左右對話泡泡底色（其他模板忽略）
    twBubbleRight: '#0b93f6',
    twBubbleLeft: '#3b3b3d',
    twStickerEnabled: true,   // 對話氣泡：長間奏跳貼圖（清單管理在面板，不進 state）
    twStickerGapMs: 6000,     // 多長的空檔算「長間奏」
    strokeWidth: 0,
    strokeColor: '#000000',
    shadow: '0 2px 3px rgba(0,0,0,1), 0 4px 14px rgba(0,0,0,0.85)',
    shadowPreset: 'soft',
    shadowColor: '#000000',
    historyOpacity: 0.3,
    historyLines: 2,
    historyFontSize: 0, // 0 = 自動（主字級的 58%）；>0 = 固定像素，獨立於主字級

    verticalPosition: 'flex-end',
    horizontalAlign: 'center',
    textAlign: 'center',
    paddingX: 60,
    paddingY: 48,
    maxWidth: 90,
    offsetX: 0,
    offsetY: 0,
    // 逐字 KTV 模式已移除（經典疊層一律逐句；逐字改用獨立的 KTV 伴唱模板）
    // 注意：convertTraditional／showProgressBar 不放在這裡——它們是「歌詞顯示模式」的通用設定，
    // 不屬於任何一個模板的外觀，見下方 globalDisplaySettings（切模板不可連動跑掉，2026-09-18 回報）。
    // ── 燈牌：只吃兩款真點陣字型；三段捲動各自獨立 ──
    lightboardFont: 'cubic11',       // 'cubic11'（11×11）｜'boutique9x9'（9×9）；兩款都隨程式打包（SIL OFL）
    lightboardPan: true,             // 長句平移：功能不是裝飾，關掉會讓整首歌遷就最長句而縮小字級
    lightboardIdleMarquee: true,     // 間奏跑馬：只在沒人唱時跑，零成本
    lightboardIdleGapMs: 2500,       // 間奏跑馬門檻：間奏要長過這個秒數才開始跑（1.5–20s）
    lightboardSlideIn: false,        // 進場滑入：每句都動會累積成吵，預設關
    spellbookEffect: 'rune',         // 萬聖咒字逐字效果：rune｜ouija｜bats｜drip｜talisman｜moon｜thread｜cycle
    spellbookPosition: 'bottom',     // 萬聖咒字上下位置：'bottom'｜'middle'｜'top'
    // ── 紙帶逐字：排向（橫式白條／直式黑條）＋紙條顏色 ──
    paperstripOrient: 'horizontal',
    paperstripColor: '#ffffff',
    // ── KTV：長間奏／全曲結尾的畫面字樣；留空＝依顯示語言帶預設（繁中維持模板內三則輪播）──
    ktvInterludeText: '',
    ktvEndingText: '',
    // ── 文字排版細項 ──
    lineHeight: 1.3,      // 行高（active 與 history 共用）
    letterSpacing: 0,     // 字距 px
    activeScale: 1.0,     // 當前行相對基準字級的放大倍率（1.0=不放大）
    // ── 高亮發光（獨立於陰影預設）──
    glowColor: '#ffd6a5',
    glowStrength: 0,      // 0 = 關閉；>0 = 發光半徑 px
    glow: 'none',         // 合成字串（buildGlow 產生，推送給顯示端，不直接 UI 綁）
    // ── 歌詞半透明背景框 ──
    bgColor: '#000000',
    bgOpacity: 0,         // 0 = 關閉（透明）
    textBg: 'transparent', // 合成（buildTextBg 產生）
    textBgPad: '0',        // 合成：背景開啟時才有內距，避免關閉時推移位置
    // ── 羅馬字（拼音）與諧音的獨立外觀 ──
    romajiColor: '#ffffff',
    romajiSize: 0.5,      // 相對主字級的倍率（em）
    xieyinColor: '#ffd6a5',
    xieyinSize: 0.92,     // 相對主字級的倍率（em）
    // ── 排版模板（v4/v5）──
    template: 'classic',  // 'classic' | 'pulse' | 'facet' | 'drift' | 'aura' | 'ktv' | 'columnflow' | 'paperstrip' | 'mirror' | 'particle' | 'dewdrop' | 'beatblocks'
    animationIntensity: 'normal', // folia 系模板的散射強度：'calm' | 'normal' | 'chaotic'
    lyricPosition: 'center', // 歌詞水平位置：'center' | 'left' | 'right' | 'split'（左右分散＝逐行交替）
    columnflowVariant: 'sen', // 直書句流外觀：'sen' 素筆 | 'fuda' 字札
    columnflowEntrance: 'native', // 直書句流逐字進場：'native' 原樣 | 'drift' 四相漂字（吃動畫強度）；可疊在任一外觀上
    columnflowPlacement: 'split', // 直書句流：'left' | 'right' | 'split'
    jizuraTypography: false,
    jizuraPlacement: 'sides',     // 文字PV 歌詞位置：'sides' 兩側（保留中央）| 'full' 原構圖置中 | 'bottom' 下半（頭臉框以下）；偏左／偏右 2026-12-01 拿掉，舊值當兩側
    jizuraMotion: 'smooth',       // 文字PV：'smooth' 每幀更新 | 'koma' 2 コマ打ち（每秒 12 張的作畫感）
    jizuraParts: 'base',          // 文字PV：'base' 標準部件 | 'extended' 擴充部件（JIZURA 追加分2 等新部件，稽核過的才會用）
    jizuraHeavy: false,           // 文字PV 自選：加入高耗能部件（稽核耗時超標，可能掉幀）
    jizuraLarge: false,           // 文字PV 自選：加入大面積部件（稽核覆蓋率超標，可能遮到角色）
    jizuraHorror: false,          // 文字PV 自選：加入恐怖風部件（不含全畫面特效、背景、轉場、恐怖配色）
    jizuraHorrorLevel: 'accent',  // 文字PV 恐怖濃度（恐怖風開著才有作用）：'accent' 點綴（恐怖部件摻在一般部件裡）| 'dense' 濃厚（恐怖部件為主、恐怖 style、自動納入大面積恐怖部件）
    jizuraHorrorPalette: true,    // 文字PV 濃厚模式：用恐怖 style 的字色與強調色（關掉＝照面板的文字色／強調色）
    jizuraInterlude: 'auto',      // 文字PV 間奏畫面：'auto' 倒數與圓環（引擎隨機）| 'rings' 只有圓環 | 'off' 不顯示 | 'beats' 數拍格（下緣／兩側帶，不在中央）
    jizuraBackLayer: false,       // 文字PV 後景層：另一個 OBS 來源（/display?layer=back）放在角色下面，畫背景圖形與後景裝飾；關＝單層，跟以前一樣
    jizuraBgSwitch: 'section',    // 文字PV 後景換景：'section' 跟著段落（段落交界或每 6 句）| 'line' 每一句
    jizuraBackMode: 'depth',      // 文字PV 後景方案：'depth' 背景＋裝飾＋背後大字（歌詞在前景）| 'center' 背景＋裝飾＋文字PV 置中（後景自己畫一份置中的文字PV）
    jizuraBackSeed: 'same',       // 文字PV 後景「置中PV」的種子：'same' 跟前景同一個（兩層長得相近）| 'different' 另抽一組
    jizuraBackInterlude: 'follow', // 文字PV 後景「置中PV」的間奏畫面：'follow' 跟前景 | 'auto' | 'rings' | 'off' | 'beats'（同 jizuraInterlude）
    jizuraFrontScale: 100,        // 文字PV 前景整層大小（%，50–150；排版模式調）
    jizuraBackScale: 100,         // 文字PV 後景「置中PV」整層大小（%，50–150；背後大字模式跟著前景）
    jizuraHeadX: 400,             // 文字PV 頭臉框（千分比；版位「下半」時歌詞排在它下面；排版模式拖）
    jizuraHeadY: 200,
    jizuraHeadW: 200,
    jizuraHeadH: 260,
    jizuraBackOpacity: 100,       // 文字PV 後景濃淡：後景背景圖形與後景裝飾的不透明度（%，20–100；後景字由部件自己決定）
    jizuraAvatarX: 330,           // 文字PV 角色區域（主播角色站的位置，千分比 0–1000；預設置中、寬 34%、高 80%、貼齊下緣）
    jizuraAvatarY: 200,
    jizuraAvatarW: 340,
    jizuraAvatarH: 800,
    jizuraOriginal: false,        // 文字PV 聲嶼原創部件（逐字時間、直播側欄構圖、華語母題等；預設關，關著時輸出跟以前相同）
    jizuraFlashy: false,          // 文字PV 閃爍類效果：只因閃爍量測超標被排除的部件（lyric-template-jizura.js 的 FLASH_TABLE）；關＝一律不出現
    jizuraFlair: 'auto',          // 文字PV 華麗度：'auto' 依版位（置中＝華麗；兩側／下半＝內斂）| 'restrained' 內斂 | 'ornate' 華麗 | 'full' 全開
    columnflowMaxLines: 4, // 直書句流：同時保留 1–6 句
    columnflowSafeMargin: 11, // 直書句流：中央安全距離（%，5–25），兩側直行不會跨入
    columnflowShowSafeZoneOnObs: false, // 直書句流：安全距離引導線是否也疊在真正的 OBS 來源上（預設只有面板預覽看得到）
    stageSafeMargin: 2, // Pulse/Facet/Drift/Aura/紙帶逐字/鏡像：左右分散時的中央安全距離（%，2–25），預設對應原本寫死的 48/52%
    stageShowSafeZoneOnObs: false, // 同上：安全距離引導線是否也疊在真正的 OBS 來源上
    particleVerticalPosition: 'middle',
    lightboardOffsetVersion: 1,
    appearanceVersion: 1, // 見 migrateLegacyAppearance：沒有這個標記的快照是改版前存的
    particleOrient: 'vertical', // 風息成字：'vertical' 直書（1–2 直欄，預設）| 'horizontal' 橫排
    particleEntrance: 'auto', // 風息成字：'auto' 風/雨/渦流/雙束四種逐句輪替（預設）| 'quaddrift' 全部改用四相漂字進場（退場仍是粒子散開）
    // ── 自訂背景（Phase 4）：鍵名加 display 前綴避免與上面歌詞文字背景框(bgColor/bgOpacity)撞名 ──
    displayBgImage: '',   // 檔名（'' = 無背景，維持透明）
    displayBgOpacity: 1,
    displayBgFit: 'cover', // 'cover' | 'contain' | 'fill'
  };

  // 每個模板都有自己的預設外觀與獨立的設定快照。
  const TEMPLATE_DEFAULTS = {
    classic: { template: 'classic', fontSize: DEFAULT_SETTINGS.fontSize, color: DEFAULT_SETTINGS.color, activeColor: DEFAULT_SETTINGS.activeColor, verticalPosition: DEFAULT_SETTINGS.verticalPosition },
    pulse: { template: 'pulse', fontWeight: 700, fontSize: 50, color: '#ddfe9f', activeColor: '#38ff45', verticalPosition: 'center' },
    facet: { template: 'facet', fontWeight: 700, fontSize: 45, color: '#9181bb', activeColor: '#5d0a94', verticalPosition: 'center' },
    drift: { template: 'drift', fontWeight: 400, fontSize: 45, color: '#c0ff38', activeColor: '#ffc800', verticalPosition: 'center', animationIntensity: 'calm' },
    aura: { template: 'aura', fontWeight: 700, fontSize: 72, color: '#ffffff', activeColor: '#14a5ff', verticalPosition: 'center' },
    ktv: { template: 'ktv', fontSize: 40, color: '#ffffff', activeColor: '#0400ff', verticalPosition: 'center', ktvInterludeText: '', ktvEndingText: '' },
    columnflow: { template: 'columnflow', maxWidth: 100, fontFamily: "'Noto Serif TC', 'PMingLiU', serif", fontWeight: 600, fontSize: 48, color: '#f4efe5', activeColor: '#f0c978', shadow: '0 1px 7px rgba(0,0,0,.72)', verticalPosition: 'center', columnflowVariant: 'sen', columnflowEntrance: 'native', columnflowPlacement: 'split', columnflowMaxLines: 4, columnflowSafeMargin: 11, columnflowShowSafeZoneOnObs: false, animationIntensity: 'normal' },
    paperstrip: { template: 'paperstrip', fontWeight: 600, fontSize: 56, color: '#111111', activeColor: '#111111', shadow: 'none', verticalPosition: 'center', lyricPosition: 'center', letterSpacing: 1, paperstripOrient: 'horizontal', paperstripColor: '#ffffff' },
    mirror: { template: 'mirror', paddingX: 0, paddingY: 0, maxWidth: 100, fontWeight: 900, fontSize: 60, color: '#ffffff', activeColor: '#ffffff', shadow: 'none', verticalPosition: 'center', lyricPosition: 'split', stageSafeMargin: 13, letterSpacing: 1, animationIntensity: 'normal' },
    lightboard: { template: 'lightboard', paddingX: 0, maxWidth: 94, fontSize: 44, fontWeight: 400, color: 'rgba(255,176,60,0.5)', activeColor: '#ffce8a', shadow: 'none', verticalPosition: 'center', lyricPosition: 'center', lightboardFont: 'cubic11', lightboardPan: true, lightboardIdleMarquee: true, lightboardIdleGapMs: 2500, lightboardSlideIn: false },
    typewriter: { template: 'typewriter', fontWeight: 700, fontSize: 36, color: '#f4f7fa', activeColor: '#a9cfe5', shadow: 'none', verticalPosition: 'center', lyricPosition: 'split', paddingX: 96, twBubbleRight: '#0b93f6', twBubbleLeft: '#3b3b3d', twStickerEnabled: true, twStickerGapMs: 6000 },
    // 文字 PV 目前由引擎選字體與字級。
    jizura: { template: 'jizura', verticalPosition: 'center', paddingX: 0, paddingY: 0, maxWidth: 100, color: '#ffffff', activeColor: '#ffd166', animationIntensity: 'normal', jizuraPlacement: 'sides', jizuraMotion: 'smooth', jizuraParts: 'base', jizuraHeavy: false, jizuraLarge: false, jizuraHorror: false, jizuraHorrorLevel: 'accent', jizuraHorrorPalette: true, jizuraInterlude: 'auto', jizuraBackLayer: false, jizuraBackOpacity: 100, jizuraBgSwitch: 'section', jizuraBackMode: 'depth', jizuraBackSeed: 'same', jizuraBackInterlude: 'follow', jizuraFrontScale: 100, jizuraBackScale: 100, jizuraHeadX: 400, jizuraHeadY: 200, jizuraHeadW: 200, jizuraHeadH: 260, jizuraAvatarX: 330, jizuraAvatarY: 200, jizuraAvatarW: 340, jizuraAvatarH: 800, jizuraOriginal: false, jizuraFlair: 'auto', jizuraFlashy: false },
    particle: { template: 'particle', fontFamily: '', fontWeight: 400, fontSize: 64, color: '#f6f0e5', activeColor: '#e97855', verticalPosition: 'center', lyricPosition: 'center', paddingX: 96, paddingY: 90, stageSafeMargin: 13, particleOrient: 'vertical', particleEntrance: 'auto', animationIntensity: 'normal' },
    // 詞先登場、句子後來才排成：預設左右分散（逐句換邊）、讓開中間的主播；字級 56＝設計尺寸的 1 倍
    dewdrop: { template: 'dewdrop', fontFamily: "'Huninn', 'Noto Sans SC', 'Noto Sans JP', 'Noto Sans KR', sans-serif", fontWeight: 400, fontSize: 56, color: '#ffffff', activeColor: '#f0386b', shadow: 'none', verticalPosition: 'center', lyricPosition: 'split', maxWidth: 100, animationIntensity: 'normal' },
    beatblocks: { template: 'beatblocks', fontFamily: "'Noto Serif TC', 'Noto Serif JP', 'Noto Serif KR', 'Noto Sans SC', serif", fontWeight: 900, fontSize: 56, color: '#ffffff', activeColor: '#ff5a3c', shadow: 'none', verticalPosition: 'center', lyricPosition: 'split', maxWidth: 100, animationIntensity: 'normal' },
    spellbook: { template: 'spellbook', fontSize: 60, fontWeight: 900, color: '#f4ead6', activeColor: '#ff9a3c', shadow: 'none', verticalPosition: 'center', lyricPosition: 'center', letterSpacing: 2, animationIntensity: 'normal', spellbookEffect: 'rune', spellbookPosition: 'bottom' },
  };
  // 內建模板 id 固定不變；TEMPLATE_IDS 另外會在執行期加上「已安裝的客製模板」
  // （registerCustomTemplate，id 一律 x- 開頭），所以不再 freeze——其他模組都是拿同一個陣列參照
  // 做 includes()，客製模板因此自動走跟內建模板一樣的白名單、快照與切換流程。
  const BUILTIN_TEMPLATE_IDS = Object.freeze(Object.keys(TEMPLATE_DEFAULTS));
  const TEMPLATE_IDS = BUILTIN_TEMPLATE_IDS.slice();
  // 客製模板：id → 是否吃九宮格位置（不吃的模板跟其他動畫模板一樣鎖定上下位置）
  const CUSTOM_POSITIONABLE = new Map();
  function registerCustomTemplate(id, overrides, { positionable = false } = {}) {
    if (typeof id !== 'string' || !/^x-[a-z0-9-]+$/.test(id)) return false;
    TEMPLATE_DEFAULTS[id] = { ...(overrides || {}), template: id };
    if (!TEMPLATE_DEFAULTS[id].verticalPosition) TEMPLATE_DEFAULTS[id].verticalPosition = positionable ? 'flex-end' : 'center';
    CUSTOM_POSITIONABLE.set(id, !!positionable);
    if (!TEMPLATE_IDS.includes(id)) TEMPLATE_IDS.push(id);
    return true;
  }
  function unregisterCustomTemplate(id) {
    if (!CUSTOM_POSITIONABLE.has(id)) return false;
    CUSTOM_POSITIONABLE.delete(id);
    delete TEMPLATE_DEFAULTS[id];
    const index = TEMPLATE_IDS.indexOf(id);
    if (index >= 0) TEMPLATE_IDS.splice(index, 1);
    return true;
  }
  function isCustomTemplate(id) { return CUSTOM_POSITIONABLE.has(id); }
  // 固定輸入上限，與畫面尺寸無關。±1080 足以從任一錨點移到 1080p 畫面另一側，
  // 又不會讓滑桿每拖 1px 就跳幾十 px（±4096 時微調幾乎不可能，也容易把歌詞推出畫面）。
  const MAX_OFFSET = 1080;
  function templateOverrides(id) {
    return { ...TEMPLATE_DEFAULTS[TEMPLATE_IDS.includes(id) ? id : 'classic'] };
  }
  function templateDefaults(id) {
    return { ...DEFAULT_SETTINGS, ...templateOverrides(id) };
  }
  function normalizeOffset(value) {
    return Number.isFinite(value) ? Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, value)) : undefined;
  }
  // 置中構圖的模板（含紙帶逐字）位置一律用 X/Y 微調：上下左右邊距在這些模板只會對稱內縮
  // 或完全不讀，面板也不給調。因此鎖回模板預設值，避免舊快照裡看不到、也改不掉的邊距繼續作用。
  const PADDING_LOCKED_TEMPLATES = Object.freeze(['pulse', 'facet', 'drift', 'aura', 'paperstrip', 'mirror', 'dewdrop', 'beatblocks']);
  // 只鎖左右邊距的模板：燈牌是固定寬度、置中的一台機器，寬度由字級與最大寬度決定，
  // 左右邊距的調整範圍（0～300px）在一般畫面寬度下碰不到機身，滑桿完全不會動畫面。上下邊距仍然有用。
  const PADDING_X_LOCKED_TEMPLATES = Object.freeze(['lightboard']);
  function lockPadding(settings, template) {
    if (PADDING_X_LOCKED_TEMPLATES.includes(template) && settings.paddingX !== undefined) {
      settings.paddingX = templateDefaults(template).paddingX;
    }
    if (!PADDING_LOCKED_TEMPLATES.includes(template)) return settings;
    const defaults = templateDefaults(template);
    if (settings.paddingX !== undefined) settings.paddingX = defaults.paddingX;
    if (settings.paddingY !== undefined) settings.paddingY = defaults.paddingY;
    return settings;
  }
  function normalizeAnchor(settings, template) {
    if (TEMPLATE_IDS.includes(template) && template !== 'classic' && CUSTOM_POSITIONABLE.get(template) !== true) {
      settings.verticalPosition = TEMPLATE_DEFAULTS[template].verticalPosition;
    }
    return lockPadding(settings, template);
  }

  // 改版前這些模板不讀下列欄位（寫死字重、固定滿版或固定位置），但面板仍把共用預設
  // （字重 900、邊距 60／48、最大寬度 90%）整包存進快照。開始讀取後，舊快照會突然變粗或縮小。
  // 首次載入沒有 appearanceVersion 的舊快照時，改回當時畫面實際呈現的值，外觀維持不變；
  // 之後使用者在面板調整才會生效。
  const APPEARANCE_VERSION = 1;
  const LEGACY_RENDERED_APPEARANCE = Object.freeze({
    pulse: { fontWeight: 700 },
    facet: { fontWeight: 700 },
    aura: { fontWeight: 700 },
    drift: { fontWeight: 400 },
    ktv: { fontWeight: 900 },
    lightboard: { fontWeight: 400, paddingX: 0, paddingY: 48, maxWidth: 94 },
    typewriter: { fontWeight: 600, paddingY: 48, maxWidth: 100 },
    mirror: { paddingX: 0, paddingY: 0, maxWidth: 100 },
    jizura: { paddingX: 0, paddingY: 0, maxWidth: 100 },
    columnflow: { maxWidth: 100 },
    particle: { maxWidth: 100 },
  });

  function migrateLegacyAppearance(settings, template) {
    if (!settings || typeof settings !== 'object' || settings.appearanceVersion === APPEARANCE_VERSION) return settings;
    const legacy = LEGACY_RENDERED_APPEARANCE[template];
    if (legacy) {
      for (const [key, value] of Object.entries(legacy)) {
        if (settings[key] !== undefined) settings[key] = value;
      }
    }
    settings.appearanceVersion = APPEARANCE_VERSION;
    return settings;
  }

  function sanitizeLyricPosition(settings, template, migrateLegacy = false) {
    for (const key of ['offsetX', 'offsetY']) {
      if (settings[key] === undefined) continue;
      const value = normalizeOffset(settings[key]);
      if (value === undefined) delete settings[key];
      else settings[key] = value;
    }
    if (settings.verticalPosition !== undefined) normalizeAnchor(settings, template);
    else lockPadding(settings, template);
    // 舊燈牌的正 Y 方向與新滑桿相反，首次載入舊快照時清除這個隱藏位移。
    if (template === 'lightboard' && settings.offsetY !== undefined) {
      if (migrateLegacy && settings.lightboardOffsetVersion !== 1) settings.offsetY = 0;
      settings.lightboardOffsetVersion = 1;
    }
    // 即時更新來自新版面板／遙控器，直接標記為新版；只有讀取舊存檔時才遷移外觀。
    if (migrateLegacy) migrateLegacyAppearance(settings, template);
    else settings.appearanceVersion = APPEARANCE_VERSION;
    return settings;
  }

  const api = { DEFAULT_SETTINGS: Object.freeze(DEFAULT_SETTINGS), TEMPLATE_IDS, BUILTIN_TEMPLATE_IDS, registerCustomTemplate, unregisterCustomTemplate, isCustomTemplate, MAX_OFFSET, PADDING_LOCKED_TEMPLATES, PADDING_X_LOCKED_TEMPLATES, templateDefaults, templateOverrides, normalizeOffset, normalizeAnchor, lockPadding, sanitizeLyricPosition, migrateLegacyAppearance, APPEARANCE_VERSION };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricTemplateDefaults = api;
})(typeof window === 'undefined' ? globalThis : window);
