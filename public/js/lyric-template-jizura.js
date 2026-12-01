/**
 * Elitesand Pro 排版模板：文字PV（引擎：JIZURA 字面，MIT，Copyright (c) 2026 hakoniwa）
 *
 * JIZURA 是整首歌「先規劃、再逐幀繪製」的文字 PV 引擎（public/vendor/jizura/）。這支檔案
 * 處理 Elitesand 這邊的轉接與搭配政策；可選的引擎規劃擴充由 tools/vendor-jizura.js 維護：
 *
 *   1. 歌詞 → LRC 文字 → J.plan()：整首歌一次規劃成一串 cut（版面／進場／退場／裝飾）。
 *   2. 段落分析（track.sections）→ 三種強度 profile（安靜／蓄力／高潮）。引擎的強度與
 *      可用部品是整首共用的，所以每種 profile 各規劃一次，再依「這句落在哪個段落」挑 cut
 *      合併成一份 plan；每個 cut 記著自己 profile 的 fx，繪製前換上。
 *   3. 每幀 J.Renderer#frame(ctx, plan, t, {transparent:true}) 畫進自己的 canvas。
 *   4. 「統一感」（unify）與「文字整列」（typeset）一律開啟：以 4～8 句為一組輪替版面與動作；
 *      重複歌詞保留構圖、更新動作，真實段落首句仍有キメ；假名字距、助詞縮小、
 *      歌詞提早 0.2 秒出現、每個 cut 最多一個畫面特效。unify 的「段落」是看歌詞裡的空行，
 *      所以把 SongFormer 的段落交界翻成 LRC 空行餵進去（見 buildPlan）。
 *
 * 直播疊加的限制（鐵則 #11、不可搶主播的戲）：
 *   - transparent 模式本來就不畫背景圖形（61 個 bg 自動排除）；HUD、轉場也關掉。
 *   - 只用白名單內的 layout：初始清單採覆蓋率 ≤25%。2026-10-31 用中日英韓、中文短句／
 *     長句及兩個 seed 複測，新增候選適度放寬至 ≤35%，受控繪製（含一般鏡頭）p95 ≤25ms，並目視確認。
 *     全畫面與兩側分開核准；新增引擎版本時要重跑稽核再更新清單。
 *   - 偏右／偏左：畫布仍是全畫面（裝飾照常鋪滿），只把每個 cut 的內容往右推到不超出畫面為止，
 *     避開站在畫面中間的 VTuber；也可選置中（全畫面）。
 *   - 預設兩側（2026-09-26 起）：引擎的「中央を空ける」（centerFree）——每句拆成兩半放在左右兩側帶狀區，中間整片留給
 *     主播。每個 cut 會多一個「另一半」的附屬 cut，繪製成本約翻倍，所以只用稽核過的輕量版面
 *     （CENTER_FREE_LAYOUTS）；另一半在唱到它第一個字時才出現（見 syncCompanion）。
 *   - 動作預設每幀更新（流暢）；可改回引擎原本的 2 コマ打ち（每秒 12 張的作畫感）。
 *   - 文字色／強調色吃面板設定（--lyric-color／--lyric-color-active），並關掉引擎的
 *     scheme 切換——引擎的配色是「底色＋字色」一組，透明疊加時底色不存在，淺底 scheme
 *     會變成深色字壓在直播畫面上。
 */
(function () {
  if (typeof LyricTemplates === 'undefined' || typeof J === 'undefined' || typeof J.plan !== 'function' || typeof J.Renderer !== 'function') {
    console.warn('[文字PV] JIZURA 引擎未載入，模板停用');
    return;
  }
  // 部件表（自選部件與 2026-11-28 放出的上游部件；jizura-part-tables.js，display.html 在這支之前載入）
  const PT = (typeof window !== 'undefined' && window.JizuraPartTables) || (typeof JizuraPartTables !== 'undefined' ? JizuraPartTables : null);
  if (!PT) { console.warn('[文字PV] 部件表（jizura-part-tables.js）未載入，模板停用'); return; }

  // 全畫面／偏左／偏右的白名單（新增候選覆蓋率 ≤35%，見檔頭）。偏左／偏右只移動歌詞本身。
  // 影絵（shadowPlay）雖然過了覆蓋率門檻，本質是一塊不透明的深色幕布，非常突兀，手動排除。
  const SAFE_LAYOUTS_LANDSCAPE = [
    'center', 'mixed', 'vcols', 'marquee', 'scatter', 'ring', 'wave', 'labels', 'condensed', 'type', 'diag',
    'circle', 'pill', 'lowerThird', 'corners', 'staircase', 'zigzag', 'arcTop', 'spiral', 'gridCells', 'dropCap',
    'justified', 'frameBox', 'bubble', 'ticker', 'mirror', 'sideways', 'edgeFrame', 'perspective', 'hanko',
    'genkou', 'quote', 'ruler', 'searchBar', 'chat', 'notification', 'ticket', 'rain', 'hanging', 'orbit',
    'tunnel', 'wordCloud', 'bounceLine', 'elastic', 'stickerBomb', 'neon', 'bubbles', 'slotMachine', 'flipBoard',
    'credits', 'splitHalves', 'columnsBig', 'circleWords', 'depthStack', 'typeSpecimen', 'kanjiFocus',
    'halfVertical', 'curtain', 'equalizer', 'tape', 'headlineDeck', 'contents', 'footnote', 'proofread',
    'numbered', 'poster', 'swissGrid', 'dictionary', 'routeMap', 'tanzaku', 'kakejiku', 'priceTag', 'cylinder',
    'ribbon', 'pendulum', 'balloons', 'fisheye', 'origami', 'sliceStack', 'maskReveal', 'stencil',
    // 2026-10-31：六組歌詞 × 兩個 seed、每組 90 幀：最大覆蓋率 32.4／24.5%，p95 15／23.8ms。
    'accordion', 'blocks',
  ];
  // 太重的版面，任何強度都不用。2026-09-24 用實機回報的那句（12 個中文字）在 1080p、開殘影、
  // 每幀重畫的條件下實測：波の軌跡／トンネル／同心円／円筒／ネオン 60 幀掉 50 幀以上（撐不住
  // 30fps）；虹の弧／奥行き重ね／ワードクラウド／奥行き／魚眼／文字風船 掉 16–25 幀。實機回報
  // 「字很多的那種會嚴重掉幀、肉眼看得出來」就是文字雲。瓶頸多在 GPU（一幀上百次文字繪製、
  // 發光陰影），不是 JS——所以只看 JS 耗時會漏掉文字雲這種。
  // 2026-09-25 引擎升級（8bd7abc）重跑 tools/audit-jizura-layouts.js：新舊版同一個版面的成本與覆蓋率
  // 幾乎沒變；但 ring（円環）新舊版 p95 都約 28ms，上次實機稽核漏掉，補進來。
  const HEAVY_LAYOUTS = ['wave', 'tunnel', 'circleWords', 'cylinder', 'neon',
    'arcTop', 'depthStack', 'wordCloud', 'perspective', 'fisheye', 'balloons', 'ring'];
  // 「兩側」模式的獨立白名單：每句拆成兩個 cut 同時畫，成本約翻倍。
  // 2026-10-31 在離線 Chromium、1080p、Noto 字型下複測；新增版面最大覆蓋率 ≤35%、
  // 中央保留區不透明比例 ≤2%、受控繪製 p95 ≤25ms。這不是 Windows／OBS 端到端 FPS 保證。
  // 與全畫面清單分開，允許卡片／立方體在窄側欄使用，不會連帶在全畫面解禁。引擎升級後須重測。
  const CENTER_FREE_LAYOUTS = ['mixed', 'marquee', 'labels', 'type', 'diag', 'pill', 'lowerThird', 'staircase',
    'gridCells', 'dropCap', 'justified', 'frameBox', 'bubble', 'ticker', 'genkou', 'quote', 'ruler', 'searchBar',
    'chat', 'notification', 'ticket', 'hanging', 'elastic', 'stickerBomb', 'bubbles', 'slotMachine', 'flipBoard',
    'credits', 'equalizer', 'tape', 'headlineDeck', 'contents', 'footnote', 'proofread', 'numbered', 'swissGrid',
    'routeMap', 'tanzaku', 'pendulum', 'origami', 'stencil',
    // 2026-10-31 新增；每組六種歌詞、兩個 seed、90 幀複核通過。
    'center', 'condensed', 'stack', 'corners', 'spiral', 'sideways', 'hanko', 'orbit',
    'columnsBig', 'ema', 'ransom', 'clapper', 'warningLabel', 'cube', 'blocks', 'tiles',
    'ledScroll', 'sliceStack',
  ];
  // 很吵的版面：同一句重複畫滿半個畫面、字到處飛。覆蓋率不高（字與字之間是空的）所以過了白名單，
  // 但觀感上幾乎佔滿畫面。只在「狂放」強度使用。
  const BUSY_LAYOUTS = ['rain', 'stickerBomb', 'scatter', 'bubbles', 'marquee', 'sliceStack', 'mirror',
    'typeSpecimen', 'credits', 'stack'];
  // 安靜段落（主歌／前奏／尾奏、以及「沉穩」強度的整首）只用這幾個：字小、動作少、沒有貼紙或圖形板。
  // 縦倒し／大小縦組／大きな頭文字 字太大；書体見本／エンドロール 會把同一句重複好幾份，都不收。
  const QUIET_LAYOUTS = ['center', 'vcols', 'type', 'lowerThird', 'quote', 'footnote', 'headlineDeck',
    'halfVertical', 'genkou'];

  // 段落標籤（track-schema 的 sanitizeSections 已轉小寫＋底線）→ profile
  const PROFILE_OF_SECTION = {
    intro: 'quiet', verse: 'quiet', outro: 'quiet', inst: 'quiet', silence: 'quiet', start: 'quiet', end: 'quiet',
    pre_chorus: 'build', bridge: 'build',
    chorus: 'loud', post_chorus: 'loud',
  };
  const PROFILES = {
    quiet: { fx: { motion: 0.35, glitch: 0.05, chroma: 0.25, decor: 0.2, density: 0.3, koma: 0 }, quietOnly: true },
    build: { fx: { motion: 0.6, glitch: 0.2, chroma: 0.5, decor: 0.45, density: 0.5, koma: 12 } },
    loud: { fx: { motion: 0.95, glitch: 0.35, chroma: 0.7, decor: 0.75, density: 0.75, koma: 12 }, impactFirst: true },
  };
  // 「沉穩」強度：整首只用安靜版面與溫和動作，段落差異只剩副歌放大、動作略強
  const PROFILES_CALM = {
    quiet: PROFILES.quiet,
    build: { fx: { motion: 0.42, glitch: 0.06, chroma: 0.3, decor: 0.22, density: 0.35, koma: 12 }, quietOnly: true },
    loud: { fx: { motion: 0.5, glitch: 0.08, chroma: 0.4, decor: 0.28, density: 0.4, koma: 12 }, quietOnly: true, impactFirst: true },
  };
  // 沒有段落分析的歌：整首用中間強度
  const DEFAULT_PROFILE = 'build';
  // 動畫強度（面板的沉穩／標準／狂放）：不只調速度，也決定能用哪些版面（見 buildPlan）
  const INTENSITY_SCALE = { calm: 1, normal: 1, chaotic: 1.25 };
  const SMOOTH_KOMA = 30;

  // 段落用相同配色／書體／強度維持風格；調色盤定期更新，沒有段落分析也不會鎖住整首。
  const COMPOSITION_OPTIONS = {
    quiet: { paletteSpan: 8, avoidAdjacent: true, repeatMotion: false,
      layout: { size: 4, reuse: 0.45 }, enter: { size: 3, reuse: 0.45 }, exit: { size: 3, reuse: 0.45 },
      hold: { size: 2, reuse: 0.6 }, cam: { size: 2, reuse: 0.6 }, decor: { size: 2, reuse: 0.6 } },
    normal: { paletteSpan: 6, avoidAdjacent: true, repeatMotion: false,
      layout: { size: 6, reuse: 0.25 }, enter: { size: 4, reuse: 0.35 }, exit: { size: 4, reuse: 0.35 },
      hold: { size: 3, reuse: 0.4 }, cam: { size: 3, reuse: 0.4 }, treat: { size: 2, reuse: 0.5 }, decor: { size: 3, reuse: 0.45 } },
    chaotic: { paletteSpan: 4, avoidAdjacent: true, repeatMotion: false,
      layout: { size: 8, reuse: 0.1 }, enter: { size: 6, reuse: 0.2 }, exit: { size: 6, reuse: 0.25 },
      hold: { size: 4, reuse: 0.25 }, cam: { size: 4, reuse: 0.2 }, treat: { size: 3, reuse: 0.3 }, decor: { size: 3, reuse: 0.3 } },
  };
  // 用輕量動作交叉搭配；碎裂、逐筆拆字、鏡頭失焦、大量陰影與全畫面後製不進入新搭配池。
  const COMPONENT_POOLS = {
    quiet: {
      enter: ['cut', 'type', 'wipe', 'riseMask', 'slideL', 'slideR', 'trackIn', 'fadeStagger'],
      exit: ['cut', 'wipe', 'shrink', 'sinkMask', 'riseOut', 'trackOutWide'],
      hold: ['still', 'breathe', 'float', 'sway', 'drift', 'trackBreathe'],
      cam: ['push', 'panL', 'panR', 'tiltUp', 'tiltDown', 'pullOut'], treat: ['none'], fx: ['chroma'],
      decor: ['brackets', 'leaders', 'cropMarks', 'rulerEdge', 'dimension', 'indexNum', 'progressRing', 'waveLine', 'orbitDots', 'constellation'],
    },
    normal: {
      enter: ['cut', 'type', 'wipe', 'riseMask', 'dropMask', 'slideL', 'slideR', 'trackIn', 'trackOut',
        'fadeStagger', 'pop', 'drop', 'zoom', 'stamp', 'skewIn', 'diagWipe', 'flipX'],
      exit: ['cut', 'wipe', 'shrink', 'sinkMask', 'riseOut', 'trackOutWide', 'slideOutL', 'slideOutR',
        'flipOutX', 'flipOutY', 'diagWipeOut', 'zoomFar'],
      hold: ['still', 'breathe', 'float', 'sway', 'drift', 'trackBreathe', 'pulse', 'rotateSlow', 'tilt'],
      cam: ['push', 'panL', 'panR', 'tiltUp', 'tiltDown', 'pullOut', 'dollyIn', 'driftDiag'],
      treat: ['none', 'underline', 'marker', 'splitColor', 'italic', 'bracketsQuote'], fx: ['chroma', 'shake'],
      decor: ['brackets', 'leaders', 'cropMarks', 'rulerEdge', 'dimension', 'indexNum', 'progressRing', 'waveLine', 'orbitDots',
        'constellation', 'dots', 'arrows', 'sparks', 'waveform', 'crosshair', 'beatRing', 'scribbleUnder', 'bracketsJP', 'twinkle', 'seal', 'musicNotes'],
    },
    chaotic: {
      enter: ['cut', 'type', 'wipe', 'riseMask', 'dropMask', 'slideL', 'slideR', 'trackIn', 'trackOut',
        'fadeStagger', 'pop', 'drop', 'zoom', 'stamp', 'skewIn', 'diagWipe', 'flipX', 'flipY', 'stretch', 'spin', 'rubber'],
      exit: ['cut', 'wipe', 'shrink', 'sinkMask', 'riseOut', 'trackOutWide', 'slideOutL', 'slideOutR',
        'flipOutX', 'flipOutY', 'diagWipeOut', 'zoomFar', 'stretch', 'spinOut', 'popOut'],
      hold: ['still', 'breathe', 'float', 'sway', 'drift', 'trackBreathe', 'pulse', 'rotateSlow', 'tilt', 'jitter', 'wave', 'heartbeat'],
      cam: ['push', 'panL', 'panR', 'tiltUp', 'tiltDown', 'pullOut', 'dollyIn', 'driftDiag', 'orbitDrift', 'pendulumSway', 'handheld', 'beatPunch'],
      treat: ['none', 'underline', 'marker', 'splitColor', 'italic', 'bracketsQuote', 'outline', 'hardShadow', 'gradientV'],
      fx: ['chroma', 'shake', 'slice', 'block', 'scanBar', 'bandInvert'],
      decor: ['brackets', 'leaders', 'cropMarks', 'rulerEdge', 'dimension', 'indexNum', 'progressRing', 'waveLine', 'orbitDots',
        'constellation', 'dots', 'arrows', 'sparks', 'waveform', 'crosshair', 'beatRing', 'scribbleUnder', 'bracketsJP', 'twinkle', 'seal', 'musicNotes',
        'confetti', 'petals', 'snow', 'fireflies', 'sonarArcs', 'heartsStars'],
    },
  };

  // ─── 擴充部件（jizuraParts: 'extended'，預設關）───
  // 來源：JIZURA v0.13.0（4c8278c）比 8bd7abc 多出的部件（v0.8 文字PV系／キネティック、v0.12 追加分2、和風追加）。
  // 2026-11-10 在離線 Electron（Chromium 軟體繪製、1920×1080、透明）用 tools/audit-jizura-parts.js 與
  // tools/audit-jizura-layouts.js 稽核全畫面＋兩側兩種版位，結果存在 tests/fixtures/jizura-v0.13.0-audit.json（含每個落選原因）。
  // 收錄條件（兩種版位都要過）：
  //   - 不是ホラー、不是碎裂（pieces）、不是強烈鏡頭（strong）、名稱不是失焦／碎裂類；不收新的全畫面特效（fx）
  //   - 有實際排進 cut、沒有繪製例外、停留中段有畫出東西
  //   - 動作／文字處理覆蓋率 ≤20%、裝飾覆蓋率 ≤ 目前正式池裡最大的裝飾；兩側中央保留區 ≤2%
  //   - 每幀 p95 ≤ 目前正式池同組「第二重」的部件（同一次量測，排除單一極端值）
  //   - 版面：覆蓋率 ≤25%、12 組歌詞至少 8 組排得進去、p95 ≤ 現有白名單的中位數；吵的（busy）不收
  // 分級：tag 有 calm 且沒有 glitch → 安靜段可用；有 glitch → 只給狂放；其他 → 標準＋狂放。
  // 這是同機相對比較（沙盒無 GPU），不是 Windows／OBS 實機 FPS 保證；上實機前請照 PR 的驗證步驟複測。
  const EXT_SAFE_LAYOUTS = [
    'knSeesaw', 'knPathRide', 'knCollide', 'tyBaseline', 'tyScaleSteps', 'kzShove', 'kzHopSteps', 'kzFoldOut',
    'kzSagLine', 'kzWedge', 'kzLineFeed', 'kzLob', 'xaSplitBaseline', 'xaFormCombs', 'xaErrata', 'xaTabStops',
    'xaSpacers', 'xaCutLine', 'xaChecklist', 'xaLetterhead', 'xbDonut', 'xbShapeRow', 'xbCrosshair', 'xbPie',
    'xcSignpost', 'xcIncoming', 'xcBunting', 'xdBrick', 'xdMirrorAxis', 'xdDrum', 'xdPointSym', 'xdWindSway',
    'xdSunShadow', 'xdColumnEcho', 'xdSkyline', 'xdSpiralEcho', 'xdStitch', 'tzHook', 'tzAlignSpec',
    'tzTrackClose', 'tzWideOne', 'tzMetric', 'tzPath', 'wzFurin',
  ];
  const EXT_CENTER_FREE_LAYOUTS = [
    'knSeesaw', 'knPathRide', 'knCollide', 'tyBaseline', 'tyScaleSteps', 'kzShove', 'kzHopSteps', 'kzFoldOut',
    'kzSagLine', 'kzWedge', 'xaSplitBaseline', 'xaFormCombs', 'xaErrata', 'xaTabStops', 'xaSpacers',
    'xaCutLine', 'xaChecklist', 'xaLetterhead', 'xbDonut', 'xbShapeRow', 'xbCrosshair', 'xbPie', 'xcSignpost',
    'xcIncoming', 'xcBunting', 'xdMirrorAxis', 'xdPointSym', 'xdWindSway', 'xdSunShadow', 'xdSkyline',
    'xdStitch', 'tzHook', 'tzAlignSpec', 'tzTrackClose', 'tzWideOne', 'tzMetric', 'wzFurin',
  ];
  const EXT_QUIET_LAYOUTS = [
    'tyBaseline', 'kzFoldOut', 'kzSagLine', 'xaFormCombs', 'xaChecklist', 'xaLetterhead', 'xdWindSway',
    'xdStitch', 'tzHook', 'tzTrackClose', 'tzMetric',
  ];
  // 目視複核（2026-11-10 縮圖）：動態途中把字推出畫面邊緣，直播上看得到被切掉，手動排除：knQuarterTurn、knTumble。
  // 同一句重複畫好幾份（跟 BUSY_LAYOUTS 同性質）：只在狂放使用。
  const EXT_BUSY_LAYOUTS = ['xdDrum', 'xdMirrorAxis', 'xdPointSym', 'xdColumnEcho', 'xdSpiralEcho', 'tzAlignSpec'];
  const EXTENDED_ADDITIONS = {
    quiet: {
      enter: [
        'tyDotGrow', 'tyRubyDrop', 'xeKanjiFirst', 'xeOrbitIn', 'xeGlyphCurtain', 'xeCellSlide', 'xfSlantLouver',
        'xfTriptych', 'xfClosingHole', 'xfUnderSweep', 'xfOutlineLead', 'xfTraceFlood', 'xgHangSign', 'tzCaretSet',
        'tzCloseUp', 'tzWeightUp', 'tzIndexLead', 'wzKakejiku', 'wzChochin',
      ],
      exit: [
        'tyToDot', 'tyLineFeed', 'tyUnderSink', 'xhCentreThin', 'xhKanaFirst', 'xhPageTurn', 'xhFullStop',
        'xiFinder', 'xiCentreOut', 'xiPortholes', 'xiLattice', 'xiRings', 'xiEyelid', 'xiDotted', 'xjSlump',
        'xjColourDrain', 'xjShadowStay', 'xjStepFade', 'tzCondense', 'tzRulesClose', 'tzToFootnote', 'wzHanaChiru',
        'wzKasumi', 'wzOrizuru', 'wzToro',
      ],
      hold: [
        'knCounterRock', 'knWordRide', 'knGapBreath', 'tyKeyPulse', 'tyReadCursor', 'xkDepthRock', 'xkParallax',
        'xkTallBreath', 'xkBuoy', 'xkReflection', 'xkNod', 'xkPairUp', 'xkRippleOut', 'kzSquashWave',
        'kzInertiaSway', 'kzSlinky', 'tzUnderGrow', 'tzIndexCount', 'tzCounterRules', 'wzShishiodoshi',
        'wzTanzaku', 'wzNotan',
      ],
      cam: [
        'xqArcSweep', 'xqBeatBreath', 'xqTripodNudge', 'xqDriftTurn', 'xqCraneUp', 'xqLeafFall', 'xqPushPull',
        'kzWordNod', 'tzMeasureZoom', 'wzKakejikuView', 'wzByobuPan', 'wzOjigi',
      ],
      decor: [
        'tyColophon', 'tyRunningHead', 'tyGlyphBody', 'xlHairpin', 'xlProtractor', 'xlLevel', 'xlPlumb',
        'xlCompass', 'xlBezier', 'xmSettle', 'xmScatter', 'xnFootnote', 'xnSyllables', 'xnGlyphStats',
        'xnSparkline', 'xnLegend', 'xnTyping', 'xnClock', 'kzBounceDot', 'kzMetronome', 'kzSpringCoils',
        'kzWhooshCurls', 'tzNoteMark', 'tzProgRule', 'tzTrackMarks', 'tzSideCaption', 'tzHeadEnd', 'tzNumStrip',
        'tzDotLeader', 'tzEmBox', 'wzRyusui', 'wzUme',
      ],
    },
    normal: {
      enter: [
        'knTypeToSlam', 'knHingeDrop', 'knLoopIn', 'knPushIn', 'knInertia', 'knStretchOut', 'tyZoomOne',
        'tyUnderLift', 'tyDotGrow', 'tyBracketOpen', 'tyRubyDrop', 'xeCenterDeal', 'xeEndsInward', 'xeFillGaps',
        'xeKanjiFirst', 'xeMarch', 'xeArcToss', 'xeOrbitIn', 'xeLeapfrog', 'xeChainBump', 'xeVanishPoint',
        'xeInchworm', 'xeSwingDoor', 'xeGlyphCurtain', 'xeCellSlide', 'xeCoinToss', 'xeBellows', 'xeUnevenScale',
        'xeBlanks', 'xfCornerBloom', 'xfChevron', 'xfSlantLouver', 'xfTriptych', 'xfRovingWindow', 'xfStaircase',
        'xfWiper', 'xfClosingHole', 'xfWeave', 'xfPassingWipes', 'xfStackStrips', 'xfUnderSweep', 'xfOutlineLead',
        'xfTraceFlood', 'xgGate', 'xgSignSpin', 'xgNoseDive', 'xgQuarterTurn', 'xgCornerUnfurl', 'xgWiper',
        'xgJelly', 'xgShearUp', 'xgNewsSpin', 'xgCoinSettle', 'xgPumpUp', 'xgHeavyDrop', 'xgHangSign', 'xgZipLine',
        'xgColorPour', 'xgRoughCut', 'kzWordWheel', 'kzSkipStone', 'kzSeesaw', 'kzTrampoline', 'kzOverrun',
        'kzBowSnap', 'tzCaretSet', 'tzRuleSlide', 'tzCloseUp', 'tzWeightUp', 'tzPointSize', 'tzIndexLead',
        'tzTextFrame', 'wzKakejiku', 'wzChochin', 'wzKamifubuki', 'wzHanabi', 'wzOrigami',
      ],
      exit: [
        'knWordKick', 'knPushOut', 'knLaunch', 'knCloseGap', 'knStackAway', 'tyStrike', 'tyToDot', 'tyLineFeed',
        'tyBracketClose', 'tyKeyLast', 'tyUnderSink', 'tyFoldVert', 'xhCentreThin', 'xhKanaFirst', 'xhCombOut',
        'xhEndsOut', 'xhCeiling', 'xhFlick', 'xhHopFar', 'xhGather', 'xhStairs', 'xhEatAlong', 'xhStomp',
        'xhCoinSpin', 'xhPageTurn', 'xhTiltSlide', 'xhConcertina', 'xhFullStop', 'xiFinder', 'xiCounterWipe',
        'xiCentreOut', 'xiDiagPinch', 'xiRadialBlinds', 'xiPortholes', 'xiLattice', 'xiRings', 'xiEyelid',
        'xiDrawers', 'xiCounterScroll', 'xiFillDrop', 'xiDotted', 'xjGateSwing', 'xjQuarterTurn', 'xjBigWheel',
        'xjWiper', 'xjYank', 'xjTrapdoor', 'xjEdgeTeeter', 'xjPuckHit', 'xjRubberSnap', 'xjCardToss',
        'xjWallSplat', 'xjSlump', 'xjSpringHop', 'xjColourDrain', 'xjComet', 'xjShellChase', 'xjShadowStay',
        'xjStepFade', 'kzSwingFling', 'kzCrouchDive', 'kzSlingAway', 'tzCondense', 'tzProofDelete', 'tzOverset',
        'tzRulesClose', 'tzToFootnote', 'wzHanaChiru', 'wzKasumi', 'wzOrizuru', 'wzToro',
      ],
      hold: [
        'knWordPulse', 'knCounterRock', 'knWordRide', 'knTickShift', 'knGapBreath', 'tyKeyPulse', 'tyReadCursor',
        'tyTrackStep', 'xkDepthRock', 'xkParallax', 'xkTallBreath', 'xkBeatBump', 'xkMetronome', 'xkBuoy',
        'xkReflection', 'xkLevelFill', 'xkLoudArch', 'xkMagnifier', 'xkNod', 'xkPairUp', 'xkRippleOut',
        'xkZigzagFlip', 'xkSpinOne', 'xkBigSmall', 'kzSquashWave', 'kzInertiaSway', 'kzSlinky', 'kzBeatSquat',
        'tzUnderGrow', 'tzIndexCount', 'tzCounterRules', 'wzShishiodoshi', 'wzTanzaku', 'wzNotan',
      ],
      cam: [
        'knTiltKick', 'xqArcSweep', 'xqWindUp', 'xqBeatBreath', 'xqWalkCam', 'xqTripodNudge', 'xqLevelOut',
        'xqSquashRelax', 'xqDriftTurn', 'xqCraneUp', 'xqTruckAround', 'xqLeafFall', 'xqPushPull', 'xqFindFrame',
        'kzWordNod', 'tzTabStep', 'tzItalicSet', 'tzMeasureZoom', 'wzKakejikuView', 'wzByobuPan', 'wzOjigi',
      ],
      treat: [
        'knWordScale', 'tyHollowKey', 'tyHeadBig', 'tyIndexSup', 'kzCrescendo', 'kzHopArc', 'xoRampAcross',
        'xoBeltBand', 'xoFoldHalf', 'xoFadeHem', 'xoBorderBands', 'xoAltHollow', 'xoGroundDots', 'xoLeadBar',
        'xoDimLine', 'xoSeparators', 'xoGlyphUnders', 'xoSwoosh', 'xoAccentTicks', 'xoTallWide', 'xoTrackRamp',
        'tzLineNo', 'tzSuperNote', 'tzTypeGuides', 'tzTocLeader', 'tzKanaSmall', 'wzRakkan', 'wzKinpaku',
        'wzKasure', 'wzObi', 'wzBinsen',
      ],
      decor: [
        'knWordTicks', 'tyColophon', 'tyRunningHead', 'tyGlyphBody', 'tyTypeScale', 'xlDashTrack', 'xlCurlyBrace',
        'xlRepeatBars', 'xlHairpin', 'xlWingLines', 'xlProtractor', 'xlAngleMark', 'xlLevel', 'xlPlumb',
        'xlCompass', 'xlBezier', 'xlHandArrow', 'xlAccentTicks', 'xlPennant', 'xlCheckBox', 'xlCutLine',
        'xmSettle', 'xmBounce', 'xmFountain', 'xmScatter', 'xmTruchet', 'xnFootnote', 'xnSyllables',
        'xnGlyphStats', 'xnBreadcrumb', 'xnVersionTags', 'xnTooltip', 'xnSparkline', 'xnVowels', 'xnLegend',
        'xnTrackList', 'xnStars', 'xnSliders', 'xnDropdown', 'xnPager', 'xnSearch', 'xnTyping', 'xnClock',
        'kzImpactTicks', 'kzBounceDot', 'kzUnderRun', 'kzWobbleArcs', 'kzMetronome', 'kzSpringCoils',
        'kzWhooshCurls', 'tzNoteMark', 'tzProgRule', 'tzTrackMarks', 'tzSideCaption', 'tzHeadEnd', 'tzNumStrip',
        'tzDotLeader', 'tzEmBox', 'tzReadCaret', 'wzRyusui', 'wzUme',
      ],
    },
    chaotic: {
      enter: [
        'knTypeToSlam', 'knHingeDrop', 'knLoopIn', 'knPushIn', 'knInertia', 'knStretchOut', 'tyZoomOne',
        'tyUnderLift', 'tyDotGrow', 'tyBracketOpen', 'tyRetype', 'tyRubyDrop', 'xeCenterDeal', 'xeEndsInward',
        'xeFillGaps', 'xeKanjiFirst', 'xeTripleBeat', 'xeMarch', 'xeBlockDrop', 'xeArcToss', 'xeOrbitIn',
        'xeRicochet', 'xeLeapfrog', 'xeCeilingFall', 'xeChainBump', 'xeVanishPoint', 'xeInchworm', 'xeSwingDoor',
        'xeSkewFlap', 'xeGlyphCurtain', 'xeCellSlide', 'xeGearTick', 'xeCoinToss', 'xeBellows', 'xeUnevenScale',
        'xeRedact', 'xeBlanks', 'xeCloneMorph', 'xfCornerBloom', 'xfChevron', 'xfJaws', 'xfSlantLouver',
        'xfTriptych', 'xfRovingWindow', 'xfStaircase', 'xfQuadRelay', 'xfWiper', 'xfClosingHole', 'xfWeave',
        'xfPassingWipes', 'xfPrintHead', 'xfThreeTier', 'xfStackStrips', 'xfUnderSweep', 'xfScanner',
        'xfOutlineLead', 'xfTraceFlood', 'xgGate', 'xgSignSpin', 'xgNoseDive', 'xgQuarterTurn', 'xgCornerUnfurl',
        'xgWiper', 'xgJelly', 'xgShearUp', 'xgNewsSpin', 'xgCoinSettle', 'xgPumpUp', 'xgHeavyDrop', 'xgHangSign',
        'xgRatchet', 'xgZipLine', 'xgStrobe', 'xgDoubleVision', 'xgColorPour', 'xgLensFringe', 'xgAfterimage',
        'xgKeyPoses', 'xgRoughCut', 'kzSideVolley', 'kzWordWheel', 'kzSkipStone', 'kzSeesaw', 'kzTrampoline',
        'kzOverrun', 'kzBowSnap', 'tzCaretSet', 'tzRuleSlide', 'tzCountSet', 'tzCloseUp', 'tzWeightUp',
        'tzPointSize', 'tzIndexLead', 'tzTextFrame', 'wzKakejiku', 'wzChochin', 'wzKamifubuki', 'wzHanabi',
        'wzOrigami',
      ],
      exit: [
        'knWordKick', 'knPushOut', 'knLaunch', 'knWordBlink', 'knCloseGap', 'knJumpCutOut', 'knStackAway',
        'tyStrike', 'tyToDot', 'tyLineFeed', 'tyBracketClose', 'tyToIndex', 'tyKeyLast', 'tyUnderSink',
        'tyFoldVert', 'xhCentreThin', 'xhKanaFirst', 'xhCombOut', 'xhEndsOut', 'xhRollCall', 'xhCeiling',
        'xhFlick', 'xhHopFar', 'xhConveyor', 'xhGather', 'xhStairs', 'xhEatAlong', 'xhShuffle', 'xhShutters',
        'xhStomp', 'xhCoinSpin', 'xhPageTurn', 'xhTiltSlide', 'xhConcertina', 'xhBarcode', 'xhMorse', 'xhFullStop',
        'xiCropTurns', 'xiFinder', 'xiCounterWipe', 'xiTwoPass', 'xiCentreOut', 'xiDiagPinch', 'xiSawBite',
        'xiRadialBlinds', 'xiPortholes', 'xiLattice', 'xiRings', 'xiSpiralTiles', 'xiEyelid', 'xiPicket',
        'xiFields', 'xiDrawers', 'xiCounterScroll', 'xiPistons', 'xiSliceWave', 'xiFillDrop', 'xiDotted',
        'xjGateSwing', 'xjQuarterTurn', 'xjNeedle', 'xjBigWheel', 'xjWiper', 'xjRatchet', 'xjYank', 'xjTrapdoor',
        'xjEdgeTeeter', 'xjPuckHit', 'xjRubberSnap', 'xjCardToss', 'xjWallSplat', 'xjSlump', 'xjSpringHop',
        'xjTug', 'xjColourDrain', 'xjComet', 'xjShellChase', 'xjShadowStay', 'xjStepFade', 'xjOnionSkin',
        'kzBatAway', 'kzYankOut', 'kzSwingFling', 'kzCrouchDive', 'kzSlingAway', 'kzHammerDown', 'kzCrashApart',
        'kzPinchShoot', 'tzCondense', 'tzProofDelete', 'tzHalfCut', 'tzOverset', 'tzRulesClose', 'tzToFootnote',
        'tzToTofu', 'wzHanaChiru', 'wzKasumi', 'wzOrizuru', 'wzToro',
      ],
      hold: [
        'knWordPulse', 'knCounterRock', 'knWordRide', 'knTickShift', 'knGapBreath', 'tyKeyPulse', 'tyReadCursor',
        'tyOutlineBlink', 'tyTrackStep', 'xkDepthRock', 'xkParallax', 'xkTallBreath', 'xkBeatBump', 'xkMetronome',
        'xkBuoy', 'xkTiltSnap', 'xkStopMotion', 'xkDoubleVision', 'xkReflection', 'xkSplitShear', 'xkLevelFill',
        'xkLoudArch', 'xkMagnifier', 'xkNod', 'xkPairUp', 'xkRippleOut', 'xkZigzagFlip', 'xkSpinOne', 'xkBlink',
        'xkStairStep', 'xkBigSmall', 'kzSquashWave', 'kzInertiaSway', 'kzSlinky', 'kzBeatSquat', 'tzUnderGrow',
        'tzIndexCount', 'tzCounterRules', 'wzShishiodoshi', 'wzTanzaku', 'wzNotan',
      ],
      cam: [
        'knTiltKick', 'knShearKick', 'knJumpCut', 'xqArcSweep', 'xqWindUp', 'xqBeatBreath', 'xqWalkCam',
        'xqTripodNudge', 'xqLongLens', 'xqStopMotion', 'xqLevelOut', 'xqSquashRelax', 'xqDriftTurn', 'xqCraneUp',
        'xqTruckAround', 'xqHeartbeat', 'xqLeafFall', 'xqLoudZoom', 'xqPushPull', 'xqFindFrame', 'xqTickRoll',
        'kzWordNod', 'tzTabStep', 'tzItalicSet', 'tzMeasureZoom', 'tzGridStep', 'wzKakejikuView', 'wzByobuPan',
        'wzOjigi',
      ],
      treat: [
        'knWordScale', 'knWordPlate', 'tyHollowKey', 'tyHeadBig', 'tyIndexSup', 'kzCrescendo', 'kzHopArc',
        'xoRampAcross', 'xoBeltBand', 'xoFoldHalf', 'xoFadeHem', 'xoBorderBands', 'xoAltHollow', 'xoGroundDots',
        'xoLeadBar', 'xoDimLine', 'xoCropMarks', 'xoSeparators', 'xoGlyphUnders', 'xoGlyphCorners', 'xoRuler',
        'xoSwoosh', 'xoAccentTicks', 'xoTallWide', 'xoTrackRamp', 'xoDoublePrint', 'xoTopCrop', 'tzLineNo',
        'tzSuperNote', 'tzTypeGuides', 'tzTocLeader', 'tzKanaSmall', 'wzRakkan', 'wzKinpaku', 'wzKasure', 'wzObi',
        'wzBinsen',
      ],
      decor: [
        'knSpeedTrail', 'knWordTicks', 'tyColophon', 'tyRunningHead', 'tyGlyphBody', 'tyTypeScale', 'xlHopCorners',
        'xlDashTrack', 'xlTransformBox', 'xlCurlyBrace', 'xlNestBracket', 'xlRepeatBars', 'xlHairpin',
        'xlWingLines', 'xlProtractor', 'xlAngleMark', 'xlLevel', 'xlPlumb', 'xlCompass', 'xlBezier',
        'xlEdgeTether', 'xlHandArrow', 'xlAccentTicks', 'xlPennant', 'xlCheckBox', 'xlCutLine', 'xmSettle',
        'xmSwarm', 'xmBounce', 'xmFuse', 'xmMagnet', 'xmFountain', 'xmScatter', 'xmBeatSteps', 'xmGauge',
        'xmTruchet', 'xnPrompt', 'xnFootnote', 'xnDiff', 'xnSyllables', 'xnGlyphStats', 'xnBoxCoords', 'xnRemain',
        'xnBreadcrumb', 'xnVersionTags', 'xnTooltip', 'xnSparkline', 'xnVowels', 'xnLegend', 'xnLevelMeter',
        'xnTimeline', 'xnTrackList', 'xnStars', 'xnBattery', 'xnSliders', 'xnDropdown', 'xnPager', 'xnSearch',
        'xnKeycaps', 'xnTyping', 'xnClock', 'kzImpactTicks', 'kzBounceDot', 'kzUnderRun', 'kzWobbleArcs',
        'kzMarchFrame', 'kzMetronome', 'kzSpringCoils', 'kzChevronRun', 'kzWhooshCurls', 'kzPushRods',
        'tzNoteMark', 'tzProgRule', 'tzTrackMarks', 'tzSideCaption', 'tzHeadEnd', 'tzNumStrip', 'tzDotLeader',
        'tzEmBox', 'tzCornerNums', 'tzReadCaret', 'wzRyusui', 'wzUme',
      ],
    },
  };
  // 2026-11-28 放出的上游部件（jizura-part-tables.js 的 RELEASE.ext；稽核 jizura-release-audit.json）：依動作分級加進擴充池
  // （q＝三級都加、n＝標準＋狂放、c＝只給狂放；文字處理在安靜段一律 none，跟原本一樣）
  const RELEASE_TIERS = { q: ['quiet', 'normal', 'chaotic'], n: ['normal', 'chaotic'], c: ['chaotic'] };
  for (const [g, rows] of Object.entries(PT.RELEASE.ext)) {
    for (const [k, tier] of rows) {
      for (const level of RELEASE_TIERS[tier] || []) {
        if (g === 'treat' && level === 'quiet') continue;
        const list = EXTENDED_ADDITIONS[level][g] || (EXTENDED_ADDITIONS[level][g] = []);
        if (!list.includes(k)) list.push(k);
      }
    }
  }
  for (const [k, quietOk] of PT.RELEASE.extLayouts) {
    if (!EXT_SAFE_LAYOUTS.includes(k)) EXT_SAFE_LAYOUTS.push(k);
    if (!EXT_CENTER_FREE_LAYOUTS.includes(k)) EXT_CENTER_FREE_LAYOUTS.push(k);
    if (quietOk && !EXT_QUIET_LAYOUTS.includes(k)) EXT_QUIET_LAYOUTS.push(k);
  }
  const EXTENDED_POOLS = Object.fromEntries(Object.entries(COMPONENT_POOLS).map(([tier, pool]) => [tier,
    Object.fromEntries(Object.entries(pool).map(([g, keys]) => [g, keys.concat((EXTENDED_ADDITIONS[tier][g] || []).filter((k) => !keys.includes(k)))]))]));

  // ─── 自選部件（面板「自選部件」三個開關，預設全關）───
  // 只因「耗時」「覆蓋率」或「恐怖風」沒進白名單的部件；排不進去、繪製出錯、畫出空白的一律不收，
  // 全畫面特效、背景、轉場、恐怖配色也不收（鐵則 #11）。
  // 2026-11-11 在 i5-13500／RTX 3060／Windows 10 用 tools/audit-jizura-parts.js、audit-jizura-layouts.js
  // 重測（全畫面＋兩側），每個部件的數值存在 tests/fixtures/jizura-optin-audit.json。
  // needs 位元：1＝高耗能（p95 超過 PR #50 的門檻）、2＝大面積（覆蓋率超標，或兩側模式蓋到中央保留區）、4＝恐怖風；
  // 要所有需要的開關都打開才會用。動作分級：q＝安靜段也可用、n＝標準＋狂放、c＝只給狂放（有 glitch tag）。
  const OPTIN_HEAVY = 1;
  const OPTIN_LARGE = 2;
  const OPTIN_HORROR = 4;
  // [key, needs, tier, sidesOk]
  const OPTIN_FLASHY = PT.OPTIN_FLASHY;
  const OPTIN_PARTS = PT.OPTIN_PARTS;

  // [key, needs, where(, cov)]：where 1＝全畫面可用、2＝兩側可用（表在 jizura-part-tables.js）
  const OPTIN_LAYOUTS = PT.OPTIN_LAYOUTS;


  function optinFlags() {
    const d = document.body.dataset;
    return (d.jizuraHeavy === '1' ? OPTIN_HEAVY : 0) | (d.jizuraLarge === '1' ? OPTIN_LARGE : 0) | (d.jizuraHorror === '1' ? OPTIN_HORROR : 0);
  }

  // 把自選部件依分級加進某一組強度的搭配池（不改原本的陣列）
  function withOptin(components, composition, flags, sides) {
    if (!flags) return components;
    const tiers = composition === 'quiet' ? ['q'] : composition === 'normal' ? ['q', 'n'] : ['q', 'n', 'c'];
    const out = {};
    for (const [g, keys] of Object.entries(components)) {
      const extra = (OPTIN_PARTS[g] || [])
        .filter(([k, needs, tier, sidesOk]) => (needs & flags) === needs && tiers.includes(tier) && (!sides || sidesOk) && !keys.includes(k))
        .map(([k]) => k);
      out[g] = extra.length ? keys.concat(extra) : keys;
    }
    return out;
  }

  function optinLayouts(flags, sides) {
    if (!flags) return [];
    return OPTIN_LAYOUTS.filter(([, needs, where]) => (needs & flags) === needs && (where & (sides ? 2 : 1))).map(([k]) => k);
  }

  // ─── 恐怖濃度「濃厚」（面板：恐怖風開關底下的子選項，預設「點綴」＝上面 withOptin 的行為）───
  // 點綴：恐怖部件摻進幾百個一般部件一起抽，實際出現比例很低（使用者回報「不夠恐怖」）。
  // 濃厚：各組的 enabled 清單改成「恐怖部件為主」，只在某組恐怖部件太少時補幾個安靜的一般部件
  //   （DENSE_FILLER，依序取、只取原本搭配池裡就有的），讓相鄰 cut 仍有不同的候選可換；
  //   再用上游的 style bias（權重）把恐怖部件的抽中權重乘 DENSE_BOOST、補位的一般部件乘 DENSE_FILLER_W。
  //   停留（hold）的抽選不看 style bias，只能靠 enabled 清單控制。
  // 自動納入需要「大面積」的恐怖部件（遮蔽本來就是恐怖演出的一部分）；需要「高耗能」的仍要使用者自己開高耗能。
  // 兩側模式仍照各部件的 sidesOk／where 標記（稽核時兩側中央保留區不透明比例 ≤2%）。
  // 安靜段落仍只用 q 級的恐怖動作；版面沒有分級，安靜段落不用帶 glitch tag 的恐怖版面（同動作分級的規則）。
  // 全畫面的 bg／fx／trans 一律不開（鐵則 #11）；配色與書體改用上游三套恐怖 style 之一（見 denseStyle）。
  const DENSE_MIN = { layout: 5, quietLayout: 3, enter: 4, exit: 4, hold: 3, cam: 3, decor: 4 };
  const DENSE_FILLER = {
    enter: ['fadeStagger', 'riseMask', 'wipe', 'type', 'trackIn', 'cut'],
    exit: ['sinkMask', 'wipe', 'shrink', 'riseOut', 'cut'],
    hold: ['still', 'breathe', 'drift', 'float'],
    cam: ['push', 'pullOut', 'tiltDown', 'panL', 'panR'],
    decor: ['cropMarks', 'brackets', 'leaders', 'constellation', 'waveLine'],
  };
  const DENSE_LAYOUT_FILLER = ['center', 'vcols', 'lowerThird', 'quote', 'type', 'footnote', 'halfVertical', 'genkou'];
  // 光敏：2026-11-26 在離線 Chromium（軟體繪製）逐一單獨規劃每個恐怖部件、30fps 取樣，看畫面上任一 25% 區塊的相對亮度
  // 一秒內來回變化（≥0.1、WCAG 一般閃爍的定義）幾次。這兩個版面在置中／偏左／偏右會讓大面積暗幕忽明忽暗
  // （街燈 7 次／秒、近づく人影 4 次／秒，超過 WCAG 的 3 次），濃厚模式在這三種版位不收；兩側模式量到 <3 次照收。
  // 點綴＋大面積（原本的行為）不動。只動到字本身的明滅（hrFlickerDie 等，點綴也有）靠警告文字說明。
  const DENSE_FLASH_EXCLUDE_FULL = PT.DENSE_FLASH_EXCLUDE_FULL;
  const DENSE_BOOST = 3;
  const DENSE_FILLER_W = 0.35;
  const DENSE_STYLES = ['hrRuin', 'hrNightRec', 'hrCurse'];
  // 再開「高耗能」會多出的恐怖部件數（needs 5／7）；面板提示文字寫的是這個數字，測試會核對。
  // 置中／偏左／偏右少一個（hzCloser 在 DENSE_FLASH_EXCLUDE_FULL）。
  const DENSE_HEAVY_EXTRA = Object.values(OPTIN_PARTS).flat().concat(OPTIN_LAYOUTS)
    .filter((row) => (row[1] & OPTIN_HORROR) && (row[1] & OPTIN_HEAVY)).length;

  // ─── 華麗度（jizuraFlair：auto／restrained 內斂／ornate 華麗／full 全開）───
  // 一個使用者看得懂的選項，背後把上面那些為「直播疊加不搶戲」做的限制放寬。
  //   auto（沒選過）：全畫面（置中）＝華麗；兩側／偏左／偏右＝內斂。全畫面就是歌詞當主秀（使用者的決定）；
  //     偏左／偏右是為了讓開站在中間的主播，跟兩側同一邊。
  //   內斂：完全是原本的行為（這個區塊的東西一個都不碰，輸出逐像素不變）。
  //   華麗／全開：細項開關當「下限」——擴充部件、大面積、聲嶼原創一定開（全開再加高耗能）；
  //     使用者另外開的（恐怖風、高耗能）照樣疊上去。動畫強度、動作節奏、恐怖濃度仍各自獨立。
  // 永遠不變的底線（各級都有測試）：兩側模式中央保留區不畫東西；不收大面積每秒超過 3 次的明滅；不閃白
  // （fx.flash 關、flash／invert 類事件與會閃的轉場不收）。
  const FLAIR_LEVELS = ['restrained', 'ornate', 'full'];
  function flairLevel() {
    const v = document.body.dataset.jizuraFlair;
    if (FLAIR_LEVELS.includes(v)) return v;
    // 自動：看使用者自己選的版位（後景「文字PV 置中」強制用原構圖置中，但華麗度要跟面板顯示的一樣，不偷偷升級）
    return userPlacement() === 'full' ? 'ornate' : 'restrained';
  }
  // 部件池往上推一級（安靜段用標準池、標準用狂放池），再加上下面各級的額外部件
  const FLAIR_TIER = { ornate: { quiet: 'normal', normal: 'chaotic', chaotic: 'chaotic' }, full: { quiet: 'normal', normal: 'chaotic', chaotic: 'chaotic' } };
  // 全畫面（置中）才加：覆蓋率超標（非恐怖、非閃爍）的板狀進退場、只在兩側稽核沒過的停留
  const FLAIR_FULLFRAME_PARTS = {
    enter: ['knDiveIn', 'xfTapeOff', 'xfRollerShutter', 'wzFusuma', 'wzHanko'],
    exit: ['knDiveGlyph', 'xiPlateCarry', 'xiTwinPlates', 'xiRollShutter', 'wzFuroshiki', 'wzDoron'],
    hold: ['knBeatLean', 'xkSlideBunch', 'xkWallBounce', 'xkMarchEdge', 'xkKaraoke', 'kzDivingBoard', 'tzCaretBlink', 'tzKernNudge', 'wzMikoshi'],
    treat: ['xoOffsetFrame', 'xoTapedNote'],
  };
  // 全開才加：拆筆畫（碎片）進退場；強烈鏡頭只在全畫面（兩側的窄帶會把字推出帶子被切掉）
  const FLAIR_FULL_PARTS = {
    enter: ['xePieceRain', 'xePieceVortex', 'xePieceStrata', 'xePiecePile'].concat(PT.RELEASE.fullOnly.enter || []),
    exit: ['xhPieceStrata', 'xhPieceThin', 'xhPieceSpin', 'xhPieceHeap', 'xhPieceParts'].concat(PT.RELEASE.fullOnly.exit || []),
  };
  const FLAIR_STRONG_CAMS = ['knCardFlip', 'knRushIn', 'xqWhipSpring', 'kzRecoil', 'kzKnockback'];
  // 畫面特效（全畫面才有；透明疊加時引擎的 alphaGuard 讓特效只作用在已經畫出來的字上）。
  // 兩側一律只用 chroma／shake：其他特效會把側帶的字平移、縮放進中央。
  // 不收 zoom（放射模糊）：每次複製並疊 6 次整個畫面，軟體繪製 1080p 一幀 70–150ms（perf 實測），而且會讓大字那塊亮一下。
  const FLAIR_FX = {
    ornate: ['chroma', 'shake', 'slice', 'block'],
    full: ['chroma', 'shake', 'slice', 'block', 'mosaic', 'zoomPunch', 'squash', 'rotateSnap', 'perspectiveTilt', 'whipBlur',
      'echoFrames', 'radialChroma', 'bulge', 'splitSlide', 'xrShearSnap', 'xrBandZoom', 'xrDropBounce', 'kzKnockSmear', 'kzCardSlam',
      'kzEdgeHit', 'xrSwingEcho', 'xrLongShadow', 'gridRepeat', 'loopScroll'],
  };
  // 轉場（全畫面才開；兩側不開，轉場與モーフ會把字移過中央）。2026-11-26 用 scratchpad 的 audit-trans 量：
  //   TEXT＝透明底上只動到字（比上一句∪這一句多出的覆蓋 ≤9%、白色像素 ≤6%、25% 區塊沒有明暗反轉）
  //   PANEL＝會鋪滿整個畫面的板（暗色、一次掃過、沒有明暗反轉）→ 只給全開
  //   不收：會閃的（flashCross、xqLightLeak、whipPan、inkBlob、cubeTurn…有明暗反轉）、恐怖風的
  const TRANS_TEXT = ['wipe', 'diagonalWipe', 'clockWipe', 'irisOpen', 'pushSlide', 'blinds', 'checker', 'sliceShift', 'pixelate',
    'tyRuleWipe', 'tyGridCells', 'xqBladeRun', 'xqPropeller', 'xqPolyIris', 'xqRingRipple', 'xqHalftone', 'xqChevronPush', 'xqSoftSweep',
    'xqWaveWipe', 'tzRuleSplit', 'tzColumnReplace', 'wzMakimonoRoll', 'knStutterCut', 'zoomThrough', 'kzShoveOff', 'kzCrushDown',
    'kzCarousel', 'tzBaselineFold', 'blockDissolve'];
  const TRANS_PANEL = ['knStripSlam', 'cover', 'uncover', 'doorsOpen', 'spinOut', 'shatterTiles', 'xqLouverTurn', 'xqDiagSplit',
    'xqAccordion', 'xqStripShuffle', 'xqWindowZoom', 'xqFlipOver', 'wzMawariButai'];
  // 全開的全畫面才加的重版面（實機要先預覽）；wordCloud／tunnel／wave／cylinder／neon 太重，任何級都不收
  const FLAIR_FULL_SKIP_LAYOUTS = ['esEdgeFall', 'esCornerL'];
  // 進場時燈光隨機明滅（每格 30% 機率暗一半）：兩側華麗的錄影實測 25% 區塊每秒 4.5 次明暗變化，華麗以上不收。
  // （引擎裡同樣寫法的其他部件都是恐怖風，只在使用者自己開恐怖風時才可能出現。）
  const FLAIR_FLICKER_LAYOUTS = ['wzAndon'];

  // ─── 閃爍類效果（jizuraFlashy，預設關）───
  // 只因為「閃爍量測超標」而被排除的部件，集中在這張表；開關打開才放回候選。開關只解除閃爍這一條：
  // 兩側中央保留區、為效能拿掉的モーフ與 zoom、各部件原本需要的華麗度／恐怖風／高耗能／版位條件都照舊。
  // 欄位：key、類型、實測（每秒幾次大面積明暗變化，量法見各列）、影響面積、放回的條件
  //   when.flair：'any'＝任何華麗度（原本就在那一級的池子裡，只是被閃爍規則擋掉）、'ornate'＝華麗以上、'full'＝全開
  //   when.place：'full'＝只在置中（兩側一律不放：會把側帶的字移進中央，或本來就只在置中被擋）
  //   when.horror：要開恐怖風；when.dense：要恐怖濃厚
  // 實測：layout＝錄影或單獨規劃的 25% 區塊明暗反轉（每秒）；trans＝scratchpad audit-trans 單次轉場內的反轉次數；
  //       fx／event＝audit-flashfx 單一事件疊在一句大字上（透明疊加時特效只作用在字上），legacy 量法的每秒次數。
  const FLASH_TABLE = [
    { key: 'hzStreetLamp', kind: 'layout', hz: 7, area: '大面積暗幕（置中／偏左／偏右）', when: { flair: 'any', horror: true, dense: true, place: 'notSides' } },
    { key: 'hzCloser', kind: 'layout', hz: 4, area: '大面積暗幕（置中／偏左／偏右）', when: { flair: 'any', horror: true, dense: true, place: 'notSides' } },
    { key: 'wzAndon', kind: 'layout', hz: 4.5, area: '燈籠板（約畫面 37%）', when: { flair: 'ornate' } },
    { key: 'flashCross', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'xqLightLeak', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'whipPan', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'inkBlob', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'cubeTurn', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'knCornerSwing', kind: 'trans', hz: 1, area: '字的範圍', when: { flair: 'full', place: 'full' } },
    { key: 'xqPagePeel', kind: 'trans', hz: 1, area: '約畫面 40%', when: { flair: 'full', place: 'full' } },
    { key: 'xqStretchSmear', kind: 'trans', hz: 1, area: '約畫面 60%', when: { flair: 'full', place: 'full' } },
    { key: 'wzFusumaPass', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full' } },
    { key: 'hrStaticCut', kind: 'trans', hz: 1, area: '全畫面', when: { flair: 'full', place: 'full', horror: true } },
    { key: 'hrBlink', kind: 'trans', hz: 0, area: '全畫面（整片暗下）', when: { flair: 'full', place: 'full', horror: true } },
    { key: 'hzBlackout', kind: 'trans', hz: 0, area: '全畫面（整片暗下）', when: { flair: 'full', place: 'full', horror: true } },
    { key: 'flash', kind: 'event', hz: 1.5, area: '字（透明疊加時只作用在字上）', when: { flair: 'ornate', place: 'full' } },
    { key: 'invert', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'ornate', place: 'full' } },
    { key: 'bandInvert', kind: 'fx', hz: 2.5, area: '字（橫帶）', when: { flair: 'ornate', place: 'full' } },
    { key: 'strobe', kind: 'fx', hz: 3.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'whiteFrame', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'blackFrame', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'xrColorStrobe', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'mirrorFlash', kind: 'fx', hz: 2, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'bloomFlash', kind: 'fx', hz: 1.5, area: '字', when: { flair: 'ornate', place: 'full' } },
    { key: 'xrCheckerInvert', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'xrClockInvert', kind: 'fx', hz: 1.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'negativeRing', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'tvStatic', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'xrLampFlicker', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'full', place: 'full' } },
    { key: 'hrSubliminal', kind: 'fx', hz: 2.5, area: '字', when: { flair: 'ornate', place: 'full', horror: true } },
    { key: 'hrSignalLoss', kind: 'fx', hz: 1.5, area: '字', when: { flair: 'ornate', place: 'full', horror: true } },
  ];
  // 例外（不受開關影響）：「內斂＋狂放」的原本搭配池就有 bandInvert（為了內斂輸出逐像素不變，維持原狀）。
  function flashyOn() { return document.body.dataset.jizuraFlashy === '1'; }

  // 踩拍閃光（閃爍類效果開著、華麗以上）：整個畫布疊一層短暫的半透明白（全畫面亮度疊加，不畫任何圖形，
  // 兩側模式也一樣——中央不會多出不透明的東西，只是整個畫面亮一下）。打在：重點句（kime）的開頭、副歌進來的第一拍、
  // 高潮段每個小節第一拍（全開再加每一拍的弱閃、每 4 小節一段十六分音符連閃），導歌每小節第一拍弱閃（全開）。
  // 天花板（使用者之後可以再調）：
  //   FLASHY_BURST_HZ／FLASHY_BURST_MAX：相鄰閃光間隔 < 1/6 秒（每秒 6 次以上）的連續快閃，一段最長 0.5 秒
  //   FLASHY_BURST_GAP_BEATS：快閃之後至少空一拍才能再閃
  //   FLASHY_ALPHA：白色疊加的最大不透明度（華麗／全開）；FLASHY_DECAY：每一閃從最亮退到 0 的秒數
  //   顏色固定白色（不用整片飽和紅色）
  const FLASHY_BURST_HZ = 6;
  const FLASHY_BURST_MAX = 0.5;
  const FLASHY_BURST_GAP_BEATS = 1;
  const FLASHY_ALPHA = { ornate: 0.3, full: 0.42 };
  const FLASHY_DECAY = 0.14;
  const FLASHY_COLOR = '255,255,255';

  // 套天花板：連續快閃超過 FLASHY_BURST_MAX 的部分拿掉，快閃結束後 FLASHY_BURST_GAP_BEATS 拍內的閃光拿掉
  function limitFlashes(list, beatLen) {
    list.sort((a, b) => a.t - b.t);
    const out = [];
    const minGap = 1 / FLASHY_BURST_HZ;
    let runStart = -1, quietUntil = -Infinity;
    for (const f of list) {
      const prev = out[out.length - 1];
      if (prev && f.t - prev.t < 0.02) { prev.a = Math.max(prev.a, f.a); continue; } // 同一刻的合併
      if (f.t < quietUntil) continue;
      if (prev && f.t - prev.t < minGap) {
        if (runStart < 0) runStart = prev.t;
        if (f.t - runStart > FLASHY_BURST_MAX) { quietUntil = prev.t + beatLen * FLASHY_BURST_GAP_BEATS; continue; }
      } else {
        if (runStart >= 0 && prev && f.t < prev.t + beatLen * FLASHY_BURST_GAP_BEATS) { runStart = -1; quietUntil = prev.t + beatLen * FLASHY_BURST_GAP_BEATS; if (f.t < quietUntil) continue; }
        runStart = -1;
      }
      out.push(f);
    }
    return out;
  }

  function planFlashes(p) {
    const flair = p && p.__jzFlair;
    if (!p || !p.__jzFlashy || !flair) return [];
    const list = [];
    const beats = p.beats || [];
    const beatLen = p.__jzAudio && p.__jzAudio.bpm > 0 ? 60 / p.__jzAudio.bpm : 0.5;
    const lyric = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude' && c.layout !== 'esBeatGrid');
    const firstBeatAfter = (t) => { for (const b of beats) if (b >= t - 0.03) return b; return t; };
    lyric.forEach((c, i) => {
      if (c.kime) list.push({ t: c.start, a: 1 });
      const prev = lyric[i - 1];
      if (c.__jzLoud && (!prev || !prev.__jzLoud)) {
        const t0 = firstBeatAfter(c.start);
        list.push({ t: t0, a: 1 });
        // 副歌進來：半拍連閃 4 下（華麗）／十六分音符 4 下（全開）
        const step = flair === 'full' ? beatLen / 4 : beatLen / 2;
        for (let k = 1; k < 4; k++) list.push({ t: t0 + k * step, a: 0.6 });
      }
    });
    if (beats.length) {
      beats.forEach((b, i) => {
        const c = J.cutAt(p, b);
        if (!c || c.line < 0 || c.layout === 'interlude' || c.layout === 'esBeatGrid') return;
        const down = i % 4 === 0;
        if (c.__jzLoud) {
          if (down) list.push({ t: b, a: 0.8 });
          else if (flair === 'full') list.push({ t: b, a: 0.35 });
          // 全開：每 4 小節的最後一小節第一拍來一段十六分音符連閃（4 下，約 0.35 秒）
          if (flair === 'full' && i % 16 === 12) for (let k = 1; k < 4; k++) list.push({ t: b + k * beatLen / 4, a: 0.55 });
        } else if (flair === 'full' && down && c.fx && c.fx.motion >= 0.7) list.push({ t: b, a: 0.35 });
      });
    }
    return limitFlashes(list, beatLen);
  }
  // 這一刻的閃光亮度（0–1）
  function flashLevel(p, t) {
    const fl = p && p.__jzFlashes;
    if (!fl || !fl.length) return 0;
    let lo = 0, hi = fl.length - 1, i = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (fl[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    let v = 0;
    for (let k = i; k >= 0 && t - fl[k].t < FLASHY_DECAY; k--) { const q = 1 - (t - fl[k].t) / FLASHY_DECAY; v = Math.max(v, fl[k].a * q * q); }
    return v;
  }
  // 這一組條件下，表裡哪些東西放回來（kind 篩選）
  function flashAllowed(kind, ctx) {
    if (!ctx.flashy) return [];
    const rank = { restrained: 0, ornate: 1, full: 2 };
    return FLASH_TABLE.filter((r) => r.kind === kind
      && (r.when.flair === 'any' || rank[ctx.flair] >= rank[r.when.flair])
      && (!r.when.place || (r.when.place === 'full' ? ctx.placement === 'full' : !ctx.sides))
      && (!r.when.horror || ctx.horror) && (!r.when.dense || ctx.dense)
      && (!r.when.quietOk ? !ctx.quiet || kind === 'layout' : true))
      .map((r) => r.key);
  }
  const FLAIR_HEAVY_LAYOUTS = ['ring', 'arcTop', 'perspective', 'depthStack', 'fisheye', 'balloons'];
  // 每句都不一樣：段落調色盤更大、重複使用的機率更低
  const FLAIR_UNIFY = {
    quiet: { paletteSpan: 4, avoidAdjacent: true, repeatMotion: false,
      layout: { size: 9, reuse: 0.04 }, enter: { size: 7, reuse: 0.08 }, exit: { size: 7, reuse: 0.08 },
      hold: { size: 4, reuse: 0.2 }, cam: { size: 5, reuse: 0.15 }, treat: { size: 3, reuse: 0.3 }, decor: { size: 4, reuse: 0.2 } },
    loud: { paletteSpan: 3, avoidAdjacent: true, repeatMotion: false,
      layout: { size: 12, reuse: 0.02 }, enter: { size: 9, reuse: 0.05 }, exit: { size: 9, reuse: 0.05 },
      hold: { size: 6, reuse: 0.12 }, cam: { size: 6, reuse: 0.1 }, treat: { size: 4, reuse: 0.2 }, decor: { size: 5, reuse: 0.15 } },
  };
  // 段落 profile 的力道（覆寫 PROFILES 的 fx；quietOnly／impactFirst 照舊）
  const FLAIR_FXP = {
    ornate: { quiet: { motion: 0.55, glitch: 0.1, chroma: 0.45, decor: 0.45, density: 0.45 },
      build: { motion: 0.8, glitch: 0.3, chroma: 0.7, decor: 0.65, density: 0.6 },
      loud: { motion: 1, glitch: 0.45, chroma: 0.9, decor: 0.9, density: 0.85 } },
    full: { quiet: { motion: 0.65, glitch: 0.2, chroma: 0.6, decor: 0.6, density: 0.55 },
      build: { motion: 0.95, glitch: 0.5, chroma: 0.85, decor: 0.8, density: 0.75 },
      loud: { motion: 1, glitch: 0.7, chroma: 1, decor: 1, density: 0.95 } },
  };
  // 有辨識度的部件加權（style bias 乘數）：聲嶼原創、上游 キネティック／文字PV系、會跟拍子或音量動的
  // 原創版面目前只有幾個，版面的權重乘得太高會整首一直重複同幾個構圖（實測 45% 的句子），所以版面另外算
  const FLAIR_WEIGHT = { ornate: { original: 2.5, originalLayout: 1.2, kinetic: 3, beat: 1.8, hero: 2 }, full: { original: 3, originalLayout: 1.3, kinetic: 3.5, beat: 2.2, hero: 2.2 } };
  // 第二批原創裡辨識度最高的主秀部件（主角詞特寫、詞級分鏡、逐詞砸入、重點詞色塊）：華麗以上再加權
  // （長音放大 esLongSwell 是停留動作，引擎抽停留不看 style，由搭配政策自己調 w）
  const FLAIR_HERO = ['esHeroClose', 'esWordStory', 'esWordSlam', 'esHeroBlock'];
  // 跟拍縮放脈衝的幅度（每拍 +N%，小節第一拍 ×1.5，約 0.1 秒衰減）
  const FLAIR_PULSE = { ornate: { quiet: 0.008, build: 0.02, loud: 0.04 }, full: { quiet: 0.015, build: 0.035, loud: 0.06 } };
  // 裝飾華麗程度（搭配政策的 decorOrnateness：上游 169 個分成華麗 42／普通 68／偏素 59，原創另列）：
  // 華麗以上抽裝飾時偏素的權重大幅降低（不排除，種類才不會變少）、華麗的提高。
  // 改判（2026-11-26 目視 scratchpad/showcase/decor1.jpg）：分類是單幀取樣，粒子類容易抽到還沒飄出來的那一刻被歸成偏素。
  //   紙吹雪 confetti 滿畫面都是 → 華麗；花瓣 petals、愛心星星 heartsStars、火花 sparks 量夠、有顏色 → 普通。
  //   螢火 fireflies、閃爍 twinkle、音符 musicNotes、星座 constellation 實際也很淡 → 維持偏素。
  const FLAIR_DECOR_W = { ornate: { ornate: 2, normal: 1, plain: 0.25 }, full: { ornate: 2.5, normal: 1, plain: 0.2 } };
  const DECOR_RECLASS = { confetti: 'ornate', petals: 'normal', heartsStars: 'normal', sparks: 'normal' };
  function decorClass(k) {
    if (DECOR_RECLASS[k]) return DECOR_RECLASS[k];
    const O = typeof window !== 'undefined' && window.JizuraOriginal;
    return (O && typeof O.decorOrnateness === 'function' && O.decorOrnateness(k)) || 'normal';
  }
  const BG_NONE_CHANCE_FLAIR = { quiet: 0.15, build: 0.05, loud: 0 };

  const beatAware = new Map();
  function isBeatAware(group, key) {
    const id = group + '.' + key;
    if (!beatAware.has(id)) {
      const d = group === 'layout' ? J.LAYOUTS[key] : (J.registry(group) || {})[key];
      let src = '';
      if (d) for (const f of ['draw', 'get', 'apply', 'p', 'pos']) if (typeof d[f] === 'function') src += String(d[f]);
      beatAware.set(id, /\.beat\b|\.beats\b|energy/.test(src));
    }
    return beatAware.get(id);
  }
  function isKinetic(group, key) {
    const d = group === 'layout' ? J.LAYOUTS[key] : (J.registry(group) || {})[key];
    return !!d && (d.set === 'kinetic' || d.set === 'typo' || /^(kn|ty|kz|tz)[A-Z]/.test(key));
  }
  function isOriginal(group, key) {
    const d = group === 'layout' ? J.LAYOUTS[key] : (J.registry(group) || {})[key];
    return !!d && d.pack === 'elitesand';
  }
  // 衍生 style：把上面三類部件的權重乘上去（不改原本 style）
  function flairStyle(styleKey, pools, flair) {
    const base = J.STYLES[styleKey];
    if (!base) return styleKey;
    const W = FLAIR_WEIGHT[flair];
    const st = JSON.parse(JSON.stringify(base));
    st.bias = st.bias || {};
    const mul = (g, k) => (isOriginal(g, k) ? (g === 'layout' ? W.originalLayout : W.original) : 1) * (isKinetic(g, k) ? W.kinetic : 1) * (isBeatAware(g, k) ? W.beat : 1)
      * (FLAIR_HERO.includes(k) ? W.hero : 1);
    for (const g of ['layout', 'enter', 'exit', 'cam', 'treat']) {
      const map = Object.assign({}, st.bias[g] || {});
      for (const k of pools[g] || []) {
        if (k === 'none') continue;
        const m = mul(g, k);
        if (m === 1) continue;
        const d = g === 'layout' ? J.LAYOUTS[k] : (J.registry(g) || {})[k];
        const w = map[k] != null ? map[k] : (d && d.w != null ? d.w : 1);
        map[k] = +(w * m).toFixed(4);
      }
      st.bias[g] = map;
    }
    const dec = Object.assign({}, st.decor || {});
    for (const k of pools.decor || []) {
      // 原創裝飾已經有原創加權＋搭配政策自己的加權，不再乘華麗程度（實測鐵窗花會變成三句一次）
      const m = mul('decor', k) * (isOriginal('decor', k) ? 1 : (FLAIR_DECOR_W[flair][decorClass(k)] || 1));
      if (m === 1) continue;
      const w = dec[k] != null ? dec[k] : (J.DECOR[k] && J.DECOR[k].w != null ? J.DECOR[k].w * 0.5 : 0.35);
      dec[k] = +(w * m).toFixed(4);
    }
    st.decor = dec;
    const id = '__jzFlair_' + flair + '_' + styleKey + '_' + hashString(JSON.stringify([st.bias, st.decor]));
    if (!J.STYLES[id]) J.STYLES[id] = st;
    return id;
  }

  // 轉場在透明疊加時：上游很多轉場先用底色鋪滿畫面再畫兩張畫面，透明底上會變成一整塊不透明色板。
  // 跟引擎 post 的 alphaGuard 一樣，把「用底色填滿」換成清除（只包一次；內斂不開轉場，所以不受影響）。
  (function wrapTransitions() {
    for (const k of Object.keys(J.TRANS || {})) {
      const def = J.TRANS[k];
      if (!def || def.__jzWrapped || typeof def.draw !== 'function') continue;
      const orig = def.draw;
      def.draw = function (ctx, A, B, p, o) {
        const proto = Object.getPrototypeOf(ctx);
        let bgN = null;
        try { const f = ctx.fillStyle; ctx.fillStyle = (o && o.sc && o.sc.bg) || '#101014'; bgN = ctx.fillStyle; ctx.fillStyle = f; } catch (e) { bgN = null; }
        ctx.fillRect = function (x, y, w, h) {
          if (bgN && typeof this.fillStyle === 'string' && this.fillStyle === bgN && this.globalCompositeOperation === 'source-over') return proto.clearRect.call(this, x, y, w, h);
          return proto.fillRect.call(this, x, y, w, h);
        };
        try { return orig.call(this, ctx, A, B, p, o); } finally { delete ctx.fillRect; }
      };
      def.__jzWrapped = true;
    }
  }());

  // ─── 節拍與音量（華麗以上）───
  // 伺服器分析（server/services/beat-analysis.js，跟引擎 J.analyzeAudio 同一套算法）並快取，歌詞頁用 /beatmap/:id 取；
  // 前景頁與後景頁拿到的是同一份 JSON。拿到之後只「掛」到現成的 plan 上（beats／energy、跟拍事件、數拍格的拍長），
  // 不重新規劃：plan 的版面與動作在有沒有節拍時完全一樣，所以晚到的節拍不會讓畫面中途換掉。
  // 內斂不取、不掛（輸出不變）；取不到（沒有音檔、分析失敗、離線）就照沒有節拍畫（部件有自己的退路）。
  const audioCache = new Map(); // trackId → { status: 'loading'|'ok'|'none', data }
  function wantAudio() { return flairLevel() !== 'restrained'; }
  function requestAudio(meta) {
    const id = meta && meta.id ? String(meta.id) : '';
    if (!id || audioCache.has(id) || typeof fetch !== 'function') return audioCache.get(id) || null;
    if (/^(preview|sample|demo)/.test(id) && !window.__jzBeatmapAny) { audioCache.set(id, { status: 'none' }); return audioCache.get(id); }
    const entry = { status: 'loading', data: null };
    audioCache.set(id, entry);
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 20000);
    let src = '';
    try { src = new URLSearchParams(window.location.search).get('source') || ''; } catch (e) { src = ''; }
    fetch('/beatmap/' + encodeURIComponent(id) + (src ? '?source=' + encodeURIComponent(src) : ''),
      { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { entry.data = normalizeAudio(j); entry.status = entry.data ? 'ok' : 'none'; })
      .catch(() => { entry.status = 'none'; })
      .finally(() => { clearTimeout(timer); audioDirty = true; });
    return entry;
  }
  // 伺服器的格式：{ ok, bpm, beats:[秒], energyRate, energy:[0–255] }
  function normalizeAudio(j) {
    if (!j || !j.ok || !Array.isArray(j.beats) || j.beats.length < 4) return null;
    const beats = j.beats.map(Number).filter((t) => Number.isFinite(t) && t >= 0).sort((a, b) => a - b);
    if (beats.length < 4) return null;
    let energy = null;
    if (Array.isArray(j.energy) && j.energy.length && Number(j.energyRate) > 0) energy = Float32Array.from(j.energy, (v) => Math.max(0, Math.min(1, Number(v) / 255)));
    return { bpm: Number(j.bpm) || 0, beats, energy, energyRate: energy ? Number(j.energyRate) : 0 };
  }
  let audioDirty = false;
  // 跟拍事件：只放色偏殘影的跳動（chroma，畫在殘影 pass 裡，幾乎不花成本）。原本試過每拍放 zoom（放射模糊），
  // 但它每次要把整個畫面複製、疊 6 次（軟體繪製 1080p 一幀 80–150ms），而且讓大字那塊亮一下（25% 區塊每秒 3 次明暗變化），
  // 拍子感改由鏡頭的縮放脈衝（FLAIR_PULSE）負責。
  const BEAT_EVENT = { ornate: { every: 1, type: 'chroma', amp: 1.2, dur: 0.2 }, full: { every: 1, type: 'chroma', amp: 1.8, dur: 0.2 } };
  function attachAudio(p, audio) {
    if (!p || p.__jzAudio === audio) return;
    // 先拿掉上一次掛的跟拍事件
    p.events = p.events.filter((e) => !e.__jzBeat);
    p.__jzAudio = audio || null;
    if (!audio) { p.beats = []; p.energy = null; p.energyRate = 0; if (p.__jzFlashy) p.__jzFlashes = planFlashes(p); return; }
    p.beats = audio.beats.slice();
    p.energy = audio.energy;
    p.energyRate = audio.energyRate;
    const info = p.__jzLines;
    const flair = info && info.flair;
    const period = audio.bpm > 0 ? 60 / audio.bpm : 0;
    // 間奏數拍格：一格一拍
    for (const c of p.cuts) if (c.layout === 'esBeatGrid' && c.params && period > 0.2) c.params = Object.assign({}, c.params, { beat: +period.toFixed(4) });
    // 跟拍事件：高潮段落、全畫面才加（兩側的特效只用 chroma／shake）。zoom 是引擎內建的放射模糊，只作用在字上；
    // 每拍（全開）或每兩拍（華麗）一次，120 BPM 時每秒最多 2 次、而且不是明暗變化。
    const B = BEAT_EVENT[flair];
    if (B && info && !p.centerFree) {
      const add = [];
      audio.beats.forEach((t, i) => {
        if (i % B.every) return;
        const cut = J.cutAt(p, t);
        if (!cut || cut.line < 0 || cut.layout === 'interlude' || !cut.__jzLoud) return;
        add.push({ t, type: B.type, amp: B.amp, dur: B.dur, __jzBeat: true });
      });
      p.events = p.events.concat(add).sort((a, b) => a.t - b.t);
    }
    if (p.__jzFlashy) p.__jzFlashes = planFlashes(p);
  }

  function horrorLevel() {
    return document.body.dataset.jizuraHorrorLevel === 'dense' ? 'dense' : 'accent';
  }
  function horrorPaletteOn() {
    return document.body.dataset.jizuraHorrorPalette !== '0';
  }
  function interludeMode() {
    // 後景「置中PV」可以另外選間奏畫面（jizuraBackInterlude；follow＝跟前景，預設）
    if (backCenter()) {
      const b = document.body.dataset.jizuraBackInterlude;
      if (b === 'auto' || b === 'rings' || b === 'off' || b === 'beats') return b;
    }
    const v = document.body.dataset.jizuraInterlude;
    return v === 'rings' || v === 'off' || v === 'beats' ? v : 'auto';
  }

  // 聲嶼原創部件（面板開關，預設關）：部件在 jizura-pack-elitesand.js、搭配政策在 lyric-template-jizura-original.js。
  // 關著時回 null，buildPlan 完全不碰它們（enabled 清單裡一律 false，輸出跟沒有這兩支檔時相同）。
  function originalParts() {
    return document.body.dataset.jizuraOriginal === '1' && typeof window !== 'undefined' && window.JizuraOriginal ? window.JizuraOriginal : null;
  }

  // 濃厚模式：恐怖部件只看「恐怖＋大面積＋使用者有開的高耗能」；一般部件（補位用）照舊只用原本的搭配池
  function denseFlags(flags) { return flags | OPTIN_LARGE; }

  function denseComponents(components, composition, flags, sides) {
    const tiers = composition === 'quiet' ? ['q'] : composition === 'normal' ? ['q', 'n'] : ['q', 'n', 'c'];
    const hf = denseFlags(flags);
    const out = {};
    for (const [g, keys] of Object.entries(components)) {
      if (g === 'fx' || !OPTIN_PARTS[g]) { out[g] = keys; continue; }
      const horror = OPTIN_PARTS[g]
        .filter(([, needs, tier, sidesOk]) => (needs & OPTIN_HORROR) && (needs & hf) === needs && tiers.includes(tier) && (!sides || sidesOk))
        .map(([k]) => k);
      if (g === 'treat') {
        // 文字處理大多數 cut 本來就是 none；安靜段只有 none
        out[g] = composition === 'quiet' ? keys : ['none'].concat(horror);
        continue;
      }
      const need = Math.max(0, (DENSE_MIN[g] || 3) - horror.length);
      const filler = (DENSE_FILLER[g] || []).filter((k) => keys.includes(k)).concat(keys).filter((k, i, a) => a.indexOf(k) === i && !horror.includes(k)).slice(0, need);
      out[g] = horror.concat(filler);
    }
    return out;
  }

  // 恐怖版面：版面沒有動作分級，比照動作分級的規則（有 glitch tag → 不給安靜段），安靜段不用雜訊／故障類的恐怖版面；
  // 不夠時從安全清單補安靜的一般版面
  function denseLayouts(flags, sides, quiet, safe) {
    const hf = denseFlags(flags);
    const horror = OPTIN_LAYOUTS
      .filter(([k, needs, where]) => (needs & OPTIN_HORROR) && (needs & hf) === needs && (where & (sides ? 2 : 1)) && J.LAYOUTS[k]
        && (sides || flashyOn() || !DENSE_FLASH_EXCLUDE_FULL.includes(k))
        && (!quiet || !(J.LAYOUTS[k].tags || []).includes('glitch')))
      .map(([k]) => k);
    const min = quiet ? DENSE_MIN.quietLayout : DENSE_MIN.layout;
    const filler = DENSE_LAYOUT_FILLER.concat([...safe]).filter((k, i, a) => a.indexOf(k) === i && safe.has(k) && !horror.includes(k))
      .slice(0, Math.max(0, min - horror.length));
    return { horror, pool: horror.concat(filler) };
  }

  // 恐怖 style：依 seed 從上游三套恐怖 style 選一套，衍生一份給轉接層用的 style（不改上游的定義）：
  //   - 只留深底的 scheme（呪いの手紙的第一組是黃紙黑字，透明疊加時會變成深色字壓在直播畫面上）
  //   - 非日文歌詞不用點陣字（DotGothic16 只有日文漢字，中文／韓文會一半點陣一半黑體）
  //   - bias：恐怖部件權重 ×DENSE_BOOST、補位的一般部件 ×DENSE_FILLER_W（上游 style 原本的偏好保留在乘數裡）
  function denseStyle(seed, lang, pools) {
    const key = DENSE_STYLES[seed % DENSE_STYLES.length];
    const base = J.STYLES[key];
    if (!base) return null;
    const st = JSON.parse(JSON.stringify(base));
    const dark = st.schemes.filter((s) => J.lum(s.bg) < 0.3);
    st.schemes = dark.length ? dark : st.schemes;
    if (lang !== 'ja') for (const role of Object.keys(st.fonts)) {
      const keep = st.fonts[role].filter((k) => k !== 'dot');
      st.fonts[role] = keep.length ? keep : ['mono'];
    }
    st.bias = st.bias || {};
    const weigh = (map, group, keys, horrorSet, defW) => {
      const out = Object.assign({}, map || {});
      for (const k of keys) {
        const def = group === 'layout' ? J.LAYOUTS[k] : (J.registry(group) || {})[k];
        const w = out[k] != null ? out[k] : defW(def);
        out[k] = w * (horrorSet.has(k) ? DENSE_BOOST : DENSE_FILLER_W);
      }
      return out;
    };
    const wOf = (d) => (d && d.w != null ? d.w : 1);
    for (const g of ['layout', 'enter', 'exit', 'cam', 'treat']) {
      const keys = pools[g] || [];
      st.bias[g] = weigh(st.bias[g], g, keys.filter((k) => k !== 'none'), pools.horror, wOf);
    }
    st.decor = weigh(st.decor, 'decor', pools.decor || [], pools.horror, (d) => (d && d.w != null ? d.w * 0.5 : 0.35));
    const id = '__jzDense_' + key + (lang !== 'ja' ? '_nodot' : '') + '_' + hashString(JSON.stringify([st.bias, st.decor]));
    if (!J.STYLES[id]) J.STYLES[id] = st;
    return { id, key, scheme: st.schemes[0] };
  }

  // 恐怖配色：文字色＝該 style 深底 scheme 的字色、強調色＝它的 accent。檔頭說明引擎的對比計算以「亮字疊暗處」為前提，
  // 直播畫面的實際底色未知，所以以轉接層固定的暗底 #101014 為準：字色至少 7:1、強調色至少 4.5:1（WCAG AA），
  // 不夠就往亮的方向推（暗紅會被推成稍亮的紅，仍是紅色系）。
  const OVERLAY_BG = '#101014';
  function horrorColors(scheme) {
    return { fg: J.fitContrast(scheme.fg, OVERLAY_BG, 7).toLowerCase(), accent: J.fitContrast(scheme.accent, OVERLAY_BG, 4.5).toLowerCase() };
  }

  // ─── 後景層（jizuraBackLayer，預設關）───
  // OBS 裡多一個 /display?layer=back 的瀏覽器來源，放在主播角色「下面」；原本的歌詞來源留在角色上面。
  // 後景頁只畫背景圖形（J.BG）與引擎標成 layer:'back' 的裝飾；前景頁改用 layer:'front'。
  // 單層時（設定關、或設定開了但沒有任何後景頁連上）前景頁的呼叫跟以前一模一樣：透明模式本來就不畫
  // 背景圖形（鐵則 #11），後景裝飾照舊畫在前景。
  //
  // 背景圖形不交給規劃器抽（pickBg 會多吃亂數，整份 plan 都會變），規劃完在這裡另外用自己的亂數流
  // 排成「背景段」（plan.__jzBg 不放進 cut）：段落交界或每 BG_BLOCK_LINES 句換一次，段落之間淡入淡出，
  // 跨過間奏與句間空檔不會斷。所以開關這個設定、或後景頁連上／斷線，歌詞那份 plan 完全不變。
  //
  // 背景圖形原本是畫在 style 的暗底上（不透明輸出），很多部件用「比底色亮一點／暗一點」的顏色畫霧、雲、
  // 花紋；直接畫在透明底上會變成一塊塊不透明的深色色塊。後景頁先把背景畫在一張鋪滿底色（#101014）的
  // 畫布上，再用 WebGL 做「去底色」（color to alpha）：疊回 #101014 時跟原設計一模一樣，疊在其他直播
  // 畫面上則變成同樣色調的半透明薄層。沒有 WebGL 時退回直接畫在透明底上。
  //
  // 可用的背景：2026-11-26 把上游全部 129 個背景（基本、追加、追加分2、恐怖）照後景頁的實際畫法（含去底色）逐一稽核，
  // 數值、門檻與量法在 tests/fixtures/jizura-backlayer-audit.json（測試核對這份清單＝該檔 verdict=ok 的列）。
  // 不收：把歌詞字畫出來的（巨大文字 bigChar、字の地紋 tzBgGlyphField）、透明底上幾乎看不見的（淡い大数字、数字の野、立涌）。
  // 沒有任何一個量到大面積每秒超過 3 次的明滅；繪製出錯的也沒有。
  // [key, needs, quiet]：needs 同自選部件（1＝高耗能、2＝大面積、4＝恐怖風；全部需要的開關都開才會用），
  // quiet＝安靜段可用（tag 有 calm 且沒有 glitch，同動作分級規則）。耗時是沙盒軟體繪製的相對值。
  const BACK_BG = [
    ['auroraRibbons', 0, 1], ['meshBlobs', 2, 1], ['duotoneSweep', 0, 1], ['horizonGlow', 1, 1], ['seigaiha', 0, 1],
    ['asanoha', 0, 1], ['houndstooth', 0, 0], ['herringbone', 0, 1], ['argyle', 0, 0], ['tartan', 0, 1],
    ['chevron', 0, 0], ['isoCubes', 0, 1], ['hexGrid', 1, 0], ['triTess', 0, 1], ['moire', 0, 0],
    ['squareTunnel', 0, 0], ['spiralArms', 0, 0], ['topoLines', 1, 1], ['ridgePlot', 1, 1], ['starfield', 0, 1],
    ['nightMoon', 0, 1], ['skyline', 0, 0], ['sunsetSun', 0, 1], ['oceanWaves', 0, 1], ['rainWindow', 0, 1],
    ['snowLayers', 0, 1], ['fireworks', 0, 0], ['cloudLayers', 0, 1], ['mountains', 0, 1], ['filmStrip', 0, 0],
    ['vhsBand', 0, 0], ['tornPaper', 0, 0], ['godRays', 1, 1], ['vignettePulse', 0, 1], ['kaleidoscope', 0, 0],
    ['marble', 0, 1], ['paperCut', 0, 1], ['hrFailingLamp', 5, 0], ['hrCorridor', 6, 0], ['hrMold', 4, 0],
    ['hrDeadTrees', 5, 1], ['sunburst', 0, 0], ['concentric', 0, 1], ['halftoneFade', 0, 0], ['bigStripes', 0, 0],
    ['splitV', 0, 0], ['splitH', 0, 1], ['splitDiag', 0, 0], ['gradientSweep', 0, 1], ['spotlight', 2, 1],
    ['tvBars', 0, 0], ['checker', 0, 0], ['speedLines', 0, 0], ['scanBars', 0, 0], ['dotGrid', 0, 1],
    ['retroGrid', 0, 0], ['bokehBg', 0, 1], ['particlesBg', 0, 1], ['ripples', 0, 1], ['polka', 0, 0],
    ['eqBars', 0, 0], ['borderFrame', 0, 0], ['letterbox', 2, 1], ['noiseField', 0, 0], ['xpDriftBars', 0, 1],
    ['xpBigPolygon', 0, 1], ['xpShiftRows', 0, 0], ['xpNestTri', 0, 0], ['xpCornerArcs', 0, 1], ['xpPanels', 0, 1],
    ['xpPlusField', 0, 0], ['xpFoldPlanes', 0, 1], ['xpFlowLines', 0, 1], ['xpHorizonLines', 0, 1],
    ['xpDialTicks', 0, 0], ['xpSineWeave', 0, 1], ['xpLissajous', 0, 1], ['xpPendulums', 0, 1], ['xpOrbits', 0, 1],
    ['xpMarchDash', 0, 0], ['xpDepthGrid', 0, 0], ['xpStringArt', 0, 1], ['xpDotSheet', 0, 1],
    ['xpWindStreaks', 0, 1], ['xpPlexus', 0, 0], ['xpPhyllo', 0, 1], ['xpBlinkCells', 0, 0], ['xpDriftMarks', 0, 0],
    ['xpRingDots', 0, 1], ['xpTwinDiscs', 0, 1], ['xpLeanVignette', 1, 1], ['xpCapsules', 0, 1],
    ['xpSlitLight', 0, 1], ['xpPosterGrad', 0, 1], ['xpBigRing', 0, 1], ['xpCurtain', 0, 1], ['xpRuler', 0, 1],
    ['xpGreekText', 0, 1], ['xpSevenSeg', 0, 0], ['xpCropMarks', 0, 0], ['xpScanner', 0, 0], ['xpStepBlocks', 0, 0],
    ['xpRadar', 0, 0], ['xpLoadBars', 0, 0], ['hzFogBanks', 5, 1], ['hzSwingLight', 6, 0], ['hzFarWindows', 4, 1],
    ['hzHeadlights', 4, 1], ['hzHallLights', 6, 0], ['hzWires', 4, 1], ['kzKickStreaks', 0, 0],
    ['kzRollSquare', 0, 1], ['kzBounceDiscs', 0, 1], ['kzRockHorizon', 0, 1], ['kzBigGears', 0, 0],
    ['kzSqueezeLines', 0, 0], ['tzBgBaseGrid', 0, 1], ['tzBgColumns', 0, 1], ['tzBgRules', 0, 1],
    ['wzBgShippo', 1, 1], ['wzBgSayagata', 0, 1], ['wzBgRyusui', 0, 1], ['wzBgYukiwa', 0, 1], ['wzBgYagasuri', 0, 0],
  ];
  // 2026-11-28 小修後放出的 5 個背景（jizura-part-tables.js RELEASE.bg）：畫歌詞字的兩個改讀「這一句」、太淡的三個去底色時加增益（BG_GAIN）
  for (const row of PT.RELEASE.bg) if (!BACK_BG.some((r) => r[0] === row[0])) BACK_BG.push(row.slice());
  // 讀 cut 文字的背景：用「正在唱的這一句」（不是背景段的第一句）
  const TEXT_BG = ['bigChar', 'tzBgGlyphField', 'tzBgBigDigits'];
  // 去底色後太淡的背景：去底色得到的不透明度乘上增益（顏色不變）——原本只比底色亮 3–10%，去底色後幾乎全透明
  const BG_GAIN = { bigChar: 5, tzBgGlyphField: 4, tzBgBigDigits: 5, tzBgNumField: 5, wzBgTatewaku: 5 };
  // bigChar 在後景頁的樣子（2026-11-28 看疊上前景的比較圖後選 C：白色全不透明的 A 會跟正在唱的歌詞搶）：A＝今天（×5、白）｜B＝×3、白｜C＝×3、染成強調色（同背後大字外框的規則）、
  // 最濃 0.6。換樣子只改 BIGCHAR_LOOK 這一行。
  const BIGCHAR_LOOKS = { A: { gain: 5 }, B: { gain: 3 }, C: { gain: 3, tint: true, cap: 0.6 } };
  const BIGCHAR_LOOK = 'C';
  let bigCharLookOverride = null; // 只給比較圖用（debugBigCharLook）
  function bigCharLook() { return BIGCHAR_LOOKS[bigCharLookOverride || BIGCHAR_LOOK] || BIGCHAR_LOOKS.A; }
  // 跟音樂動的六個背景（業主要求看得出在跟音樂）：本身畫得很淡、去底色後幾乎看不見，起伏也小。去底色時的增益改跟著
  // 音量（0.45–1.55 倍）與拍點（拍上再 ×1.6、0.17 秒內退回）走。只在擴充部件或華麗以上（標準＋內斂的後景跟以前一樣）
  const AUDIO_BG = { vignettePulse: 2, paperCut: 2.5, concentric: 3, ripples: 5, eqBars: 3, noiseField: 3 };
  function audioGain(key, env) {
    const g = AUDIO_BG[key];
    if (!g) return 1;
    const en = env.energy == null ? 0.5 : J.clamp(env.energy);
    const bt = env.beat ? Math.exp(-env.beat.since * 6) : 0;
    return g * (0.45 + 1.1 * en) * (1 + 0.6 * bt);
  }
  // 後景頁可以畫歌詞字的只有：depth 部件，以及這張稽核過的上游清單（背景 bigChar／tzBgGlyphField、後景裝飾 watermarkKanji）
  const BACK_TEXT_ALLOW = { bg: ['bigChar', 'tzBgGlyphField'], decor: ['watermarkKanji'] };
  const BG_BLOCK_LINES = 6;
  // 換景「每一句」：最短在畫面上的時間、交叉淡化、避開最近幾個用過的
  const BG_LINE_MIN = 1.2;
  const BG_FADE_LINE = 0.45;
  const BG_LINE_RECENT = 4;
  function bgSwitchMode() {
    return document.body.dataset.jizuraBgSwitch === 'line' ? 'line' : 'section';
  }
  const BG_FADE = 0.8;
  const BG_NONE_CHANCE = { quiet: 0.35, build: 0.2, loud: 0.1 };
  const BG_DENSE_MIN = 4;

  function backLayerOn() {
    return document.body.dataset.jizuraBackLayer === '1';
  }
  // 後景方案（jizuraBackMode，預設 depth）：
  //   depth  ＝背景圖形＋後景裝飾＋背後大字（depth 部件），歌詞在前景；前景把後景裝飾交給後景頁（原本的做法）
  //   center ＝背景圖形＋裝飾＋文字PV 置中：後景頁自己用「原構圖置中」畫一份完整的文字PV（歌詞、全部裝飾）再墊背景，
  //            放在角色後面；前景頁完全照單層畫（不交出後景裝飾、沒有背後大字），所以前景跟沒開後景層時一模一樣
  function backMode() {
    return document.body.dataset.jizuraBackMode === 'center' ? 'center' : 'depth';
  }
  function backCenter() {
    return layerRole() === 'back' && backLayerOn() && backMode() === 'center';
  }
  // 這一頁的角色：/display?layer=back 是後景頁，其餘（含 Spout 輸出）都是前景頁。由 display.js 提供。
  function layerRole() {
    const L = window.ElitesandDisplayLayer;
    return L && L.role === 'back' ? 'back' : 'front';
  }
  // 前景頁：有沒有任何後景頁已經在畫（伺服器轉來的狀態；面板預覽由父視窗告知）
  function backPeerReady() {
    const L = window.ElitesandDisplayLayer;
    return !!(L && L.backReady);
  }
  // 前景頁要不要把後景裝飾交出去：後景層開著、方案是 depth、而且有成對的後景頁在畫
  function frontSplit() {
    return layerRole() === 'front' && backLayerOn() && backMode() === 'depth' && backPeerReady();
  }
  // 後景濃淡：只作用在後景的背景圖形與後景裝飾（畫完後乘上這個不透明度）；後景字（depth 部件）的濃淡由部件自己決定
  // ─── 整層的可視範圍（viewport）：下半、頭臉框、前景／後景大小 ───
  // 前景頁的畫布直接擺在這個矩形（文字、裝飾、轉場、背後大字全部畫在裡面，不會跑出去）；
  // 後景頁的畫布仍鋪滿，畫完內容後整張搬進同一個矩形（背後大字、後景裝飾跟前景對齊），背景圖形照樣鋪滿。
  // 矩形邊緣落在畫面中間時淡出（不留硬邊；以前縮畫布被回報裝飾在畫布邊緣切出一條硬邊）。
  const HEAD_DEFAULT = { x: 400, y: 200, w: 200, h: 260 };
  const FEATHER = 0.06;
  function headNorm() {
    const d = document.body.dataset;
    const n = (k, def, lo) => { const v = Number(d[k]); return d[k] !== undefined && d[k] !== '' && Number.isFinite(v) ? Math.max(lo, Math.min(1000, v)) : def; };
    const w = n('jizuraHeadW', HEAD_DEFAULT.w, 30), h = n('jizuraHeadH', HEAD_DEFAULT.h, 30);
    return { x: Math.min(n('jizuraHeadX', HEAD_DEFAULT.x, 0), 1000 - w) / 1000, y: Math.min(n('jizuraHeadY', HEAD_DEFAULT.y, 0), 1000 - h) / 1000, w: w / 1000, h: h / 1000 };
  }
  function layerScale(key) {
    const raw = document.body.dataset[key];
    const v = Number(raw);
    return raw !== undefined && raw !== '' && Number.isFinite(v) ? Math.max(0.5, Math.min(1.5, v / 100)) : 1;
  }
  // 前景的矩形（b＝原本全畫面 16:9 的畫布矩形，CSS 像素）
  function frontViewport(b) {
    const bottom = userPlacement() === 'bottom';
    let r = { x: b.x, y: b.y, w: b.w, h: b.h };
    if (bottom) {
      // 下半：頭臉框下緣（再留 2%）到畫面底，放一個 16:9 的框，水平置中
      const hz = headNorm();
      const top = Math.min(b.y + b.h * 0.85, b.y + (hz.y + hz.h) * b.h + b.h * 0.02);
      let h = Math.max(b.h * 0.15, b.y + b.h - top), w = h * 16 / 9;
      if (w > b.w) { w = b.w; h = w * 9 / 16; }
      r = { x: b.x + (b.w - w) / 2, y: b.y + b.h - h, w, h };
    }
    const k = layerScale('jizuraFrontScale');
    if (k !== 1) {
      // 下半貼著底邊縮放；其他以中心縮放
      const cx = r.x + r.w / 2, ay = bottom ? r.y + r.h : r.y + r.h / 2;
      r = { x: cx - r.w * k / 2, y: bottom ? ay - r.h * k : ay - r.h * k / 2, w: r.w * k, h: r.h * k };
    }
    return r;
  }
  // 後景「置中PV」的矩形：只看後景大小，以中心縮放
  function backCenterViewport(b) {
    const k = layerScale('jizuraBackScale');
    return k === 1 ? { x: b.x, y: b.y, w: b.w, h: b.h } : { x: b.x + b.w * (1 - k) / 2, y: b.y + b.h * (1 - k) / 2, w: b.w * k, h: b.h * k };
  }
  function sameRect(a, b) { return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5; }
  // 矩形哪幾邊落在畫面內（要淡出）
  function featherSides(r, b) {
    return { l: r.x > b.x + 1, r: r.x + r.w < b.x + b.w - 1, t: r.y > b.y + 1, b: r.y + r.h < b.y + b.h - 1 };
  }
  // 後景頁：把整張畫布的內容搬進矩形 v（畫布像素），落在畫面內的邊淡出
  function fitCanvasTo(ctx, v) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none';
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(ctx.canvas, 0, 0, cw, ch, v.x, v.y, v.w, v.h);
    const sides = featherSides(v, { x: 0, y: 0, w: cw, h: ch });
    ctx.globalCompositeOperation = 'destination-out';
    const strip = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    };
    const fx = v.w * FEATHER, fy = v.h * FEATHER;
    if (sides.l) strip(v.x, 0, v.x + fx, 0, v.x, v.y, fx, v.h);
    if (sides.r) strip(v.x + v.w, 0, v.x + v.w - fx, 0, v.x + v.w - fx, v.y, fx, v.h);
    if (sides.t) strip(0, v.y, 0, v.y + fy, v.x, v.y, v.w, fy);
    if (sides.b) strip(0, v.y + v.h, 0, v.y + v.h - fy, v.x, v.y + v.h - fy, v.w, fy);
    ctx.restore();
  }
  // 後景頁用：前景／置中PV 的矩形換成「後景畫布上的像素座標」（後景畫布＝原本全畫面的矩形）
  let layerBase = null;
  function backViewportPx(center) {
    if (!layerBase || !canvas) return null;
    const b = layerBase;
    const v = center ? backCenterViewport(b) : frontViewport(b);
    if (sameRect(v, b)) return null;
    const k = canvas.width / b.w;
    return { x: (v.x - b.x) * k, y: (v.y - b.y) * k, w: v.w * k, h: v.h * k };
  }
  // 後景「置中PV」跟前景用同一個種子（預設）或另一個（外觀各自變化）
  function backSeedMode() {
    return document.body.dataset.jizuraBackSeed === 'different' ? 'different' : 'same';
  }

  function backOpacity() {
    const v = Number(document.body.dataset.jizuraBackOpacity);
    return Number.isFinite(v) ? Math.max(0.2, Math.min(1, v / 100)) : 1;
  }

  // ─── 角色區域（jizuraAvatarX/Y/W/H，千分比 0–1000；預設置中、寬 34%、高 80%、貼齊下緣）───
  // 給部件讀的 env.avatar = {x, y, w, h, cx, cy}：整個畫面的設計座標（1920×1080；兩側模式的側欄 env 也一樣，不是側欄內座標）。
  // 這一輪只吃面板設定（排版模式可以拖）；之後要從 OBS 自動偵測角色時，透過
  //   window.ElitesandAvatarZone.provide(() => ({ x, y, w, h }) /* 0–1 正規化；回傳 null＝沿用設定 */)
  // 接進來即可（例如 OBS 場景項目的位置大小換算成 0–1），部件與轉接層其他地方都不用改。
  const AVATAR_DEFAULT = { x: 330, y: 200, w: 340, h: 800 };
  const avatarSeam = { provider: null };
  if (typeof window !== 'undefined' && !window.ElitesandAvatarZone) {
    window.ElitesandAvatarZone = Object.freeze({ provide(fn) { avatarSeam.provider = typeof fn === 'function' ? fn : null; } });
  }
  function avatarNorm() {
    if (avatarSeam.provider) {
      try {
        const r = avatarSeam.provider();
        if (r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0.02 && r.h > 0.02) return { x: r.x, y: r.y, w: r.w, h: r.h };
      } catch (_) { /* 來源出錯就用設定 */ }
    }
    const ds = document.body.dataset;
    const n = (k, d) => { const v = Number(ds[k]); return Number.isFinite(v) && ds[k] !== '' && ds[k] != null ? Math.max(0, Math.min(1000, v)) : d; };
    let w = Math.max(50, n('jizuraAvatarW', AVATAR_DEFAULT.w)), h = Math.max(50, n('jizuraAvatarH', AVATAR_DEFAULT.h));
    let x = Math.min(n('jizuraAvatarX', AVATAR_DEFAULT.x), 1000 - Math.min(w, 1000)), y = Math.min(n('jizuraAvatarY', AVATAR_DEFAULT.y), 1000 - Math.min(h, 1000));
    w = Math.min(w, 1000 - x); h = Math.min(h, 1000 - y);
    return { x: x / 1000, y: y / 1000, w: w / 1000, h: h / 1000 };
  }
  function avatarZone(W, H) {
    const r = avatarNorm();
    const a = { x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H };
    a.cx = a.x + a.w / 2; a.cy = a.y + a.h / 2;
    return a;
  }
  // 每個部件的 env 都帶 env.avatar（只多一個欄位，不影響任何繪製）
  let avatarNow = null;
  (function wrapMakeEnv() {
    const proto = J.Renderer.prototype;
    if (proto.__jzAvatarWrapped) return;
    const make = proto.makeEnv;
    proto.makeEnv = function (ctx, p, cut, sc, o) {
      const env = make.call(this, ctx, p, cut, sc, o);
      env.avatar = avatarNow || (p ? avatarZone(p.W, p.H) : null);
      return env;
    };
    proto.__jzAvatarWrapped = true;
  }());

  // ─── 後景字（depth 部件）───
  // 後景頁平常只畫背景圖形與後景裝飾；depth 部件是唯一能在後景頁畫「歌詞字」的管道（主播站在字裡、字從主播後面露出來）。
  // 契約（給寫部件的人）：
  //   J.register('decor', key, { name, depth: true, special: true, layer: 'back', back(env, glyphs, bb, P), front?(env, glyphs, bb, P),
  //     plan?(rng, cut, ctx) → P, fits?(cut, ctx) → bool, rate?: { quiet, build, loud }, draw() {} }, pack)
  //   - special：不進 DECOR_ORDER，規劃器永遠抽不到；只由這裡在規劃「之後」用自己的亂數流指定（plan 本身一位元都不變）。
  //   - 前景頁可讀的那一句永遠照畫，部件不能拿掉或縮小它；front() 只能額外加東西（目前只有後景頁真的在畫、而且看得見時才呼叫）。
  //   - glyphs：這一刻主繪製的每一個字（前景頁實際畫在哪裡），欄位見 depthGlyphs()。bb：這些字的設計座標範圍（沒有字時 null）。
  //   - env：引擎同一套 env（ctx 已是設計座標、不套鏡頭；pass 一律 main），另有 env.avatar、env.depth（rest／handoff／energyAt…）。
  //   - 決定性：不可用 Math.random；每次呼叫約 2ms 以內；進場、退場都要有動畫；null 都要防。
  //   - layout?(info) → { box: {x0,y0,x1,y1}, … } | null：部件在這個 cut 要佔的範圍（設計座標）。每個 cut 在第一次要畫時
  //     算一次（info＝{ W, H, avatar, cut, P, rest, sides, zones }），回 null＝這個 cut 不用；結果放在 env.depth.layout。
  //   - 共用的不用規則（所有 depth 部件都適用）：前景版面是 busy（整片鋪滿）的 cut 規劃時就不排；
  //     第一次要畫時用低解析度量一次前景（停留時刻、一個 cut 一次，不是每幀）：蓋住畫面超過 35%、
  //     或蓋住部件自己的範圍一半以上，這個 cut 就不畫。
  const DEPTH_SKIP_LAYOUTS = ['interlude', 'title', 'esBeatGrid'];
  const DEPTH_MIN_DUR = 1.0;
  const DEPTH_COVER_FRAME = 0.35;   // 前景蓋住畫面超過這個比例：不用
  const DEPTH_COVER_PART = 0.5;     // 前景蓋住部件自己的範圍超過這個比例：不用
  const DEPTH_RATE = { quiet: 0.22, build: 0.32, loud: 0.45 };
  function depthKeys() {
    return Object.keys(J.DECOR).filter((k) => { const D = J.DECOR[k]; return D && D.depth === true && typeof D.back === 'function'; }).sort();
  }
  // 用不用：後景層開著、原創部件（或華麗以上）有開、而且有載入任何 depth 部件
  function depthOn() {
    return backLayerOn() && backMode() === 'depth' && !!(originalParts() || flairLevel() !== 'restrained') && depthKeys().length > 0;
  }
  // 逐字時間（秒）：每個字的起音 s、收音 e、第幾個詞 w（同 lyric-template-jizura-original.js 的 timeline）
  function depthTimeline(line) {
    if (!line || !Array.isArray(line.words) || line.words.length < 2) return null;
    const chars = []; const s = []; const e = []; const w = [];
    let wi = -1;
    for (const wd of line.words) {
      const cs = canonChars(wd && wd.text);
      const st = Number(wd && wd.start); const dur = Math.max(0, Number(wd && wd.duration) || 0);
      if (!cs.length || !Number.isFinite(st)) continue;
      wi++;
      cs.forEach((ch, i) => { chars.push(ch); s.push((line.time + st + dur * (i / cs.length)) / 1000); e.push((line.time + st + dur * ((i + 1) / cs.length)) / 1000); w.push(wi); });
    }
    return chars.join('') === canonChars(line.text).join('') ? { chars, s, e, w } : null;
  }
  function depthEligible(c) {
    const L = c && J.LAYOUTS[c.layout];
    return !!c && c.line >= 0 && !DEPTH_SKIP_LAYOUTS.includes(c.layout) && c.dur >= DEPTH_MIN_DUR && canonChars(c.text).length > 0 && !(L && L.busy);
  }
  // 前景在停留時刻蓋住多少（192×108 的不透明像素；一個 cut 量一次）：frame＝佔整個畫面的比例，box＝佔 box（設計座標）的比例
  let coverCtx = null;
  let coverRenderer = null;
  function frontCoverage(p, cut, t, box) {
    if (!coverCtx) {
      const c = document.createElement('canvas'); c.width = 192; c.height = 108;
      coverCtx = c.getContext('2d', { willReadFrequently: true });
      coverRenderer = new J.Renderer();
    }
    const k = 192 / p.W, savedFx = p.fx;
    try {
      if (cut.fx) p.fx = cut.fx;
      coverRenderer.frame(coverCtx, p, t, { scale: k, transparent: true, noHud: true, noTrans: true, noPost: true, noGhost: true, fast: true });
      const d = coverCtx.getImageData(0, 0, 192, 108).data;
      if (!d || !d.length) return { frame: 0, box: 0 };
      let all = 0, inBox = 0, boxN = 0;
      const bx0 = box ? Math.max(0, Math.floor(box.x0 * k)) : 0, bx1 = box ? Math.min(192, Math.ceil(box.x1 * k)) : 0;
      const by0 = box ? Math.max(0, Math.floor(box.y0 * k)) : 0, by1 = box ? Math.min(108, Math.ceil(box.y1 * k)) : 0;
      for (let y = 0; y < 108; y++) for (let x = 0; x < 192; x++) {
        const on = d[(y * 192 + x) * 4 + 3] > 40;
        if (on) all++;
        if (box && x >= bx0 && x < bx1 && y >= by0 && y < by1) { boxN++; if (on) inBox++; }
      }
      return { frame: all / (192 * 108), box: boxN ? inBox / boxN : 0 };
    } catch (e) {
      return { frame: 0, box: 0 };
    } finally { p.fx = savedFx; }
  }
  // 部件在這個 cut 的範圍＋共用的「被前景蓋住就不用」；null＝這個 cut 不畫
  function depthLayout(p, cut, rec, D) {
    let L = { box: null };
    if (typeof D.layout === 'function') {
      const twin = cut.companion && typeof cut.companion === 'object' ? cut.companion : null;
      try { L = D.layout({ W: p.W, H: p.H, avatar: avatarNow || avatarZone(p.W, p.H), cut, P: rec.P || {}, rest: rec.rest, sides: !!p.centerFree, zones: [cut.zone, twin && twin.zone].filter(Boolean) }); } catch (e) { L = null; }
    }
    if (!L) return null;
    const cov = frontCoverage(p, cut, rec.rest.t, L.box);
    rec.cover = cov;
    if (cov.frame > DEPTH_COVER_FRAME || (L.box && cov.box > DEPTH_COVER_PART)) return null;
    return L;
  }
  // 規劃完之後才決定哪個 cut 用哪個 depth 部件：自己的亂數流（seed＋':depth'），每個 cut 固定抽兩個數，
  // 所以結果只看 plan 與設定，前景頁、後景頁算出來一樣；同一個部件不會用在相鄰兩個 cut。
  function planDepth(p) {
    const info = p && p.__jzLines;
    const map = new Map();
    if (!info) return map;
    const keys = depthKeys();
    const rng = J.rng(hashString(info.seed + ':depth'));
    const trackLines = info.usable;
    // 巨大字一家（背後大字、watermarkKanji、bigChar）：同一句或前後一句已經有另外兩個的，這裡不排
    const familyLines = new Set();
    const addAround = (l) => { familyLines.add(l - 1); familyLines.add(l); familyLines.add(l + 1); };
    for (const c of p.cuts) if (c.line >= 0 && (c.decor || []).some((d) => d.id === 'watermarkKanji')) addAround(c.line);
    for (const b of ensureBackgrounds(p) || []) if (b.key === 'bigChar') for (let l = b.lines[0]; l <= b.lines[1]; l++) addAround(l);
    let prev = null;
    p.cuts.forEach((c, i) => {
      const roll = rng(); const pick = rng();
      if (!depthEligible(c) || familyLines.has(c.line)) { prev = null; return; }
      const profile = info.quietAll ? 'quiet' : (info.lineProfile[c.line] || 'build');
      const twin = c.companion && typeof c.companion === 'object' ? c.companion : null;
      const tl = depthTimeline(trackLines[c.line]);
      const ctx = { profile, loud: profile === 'loud' || !!c.__jzLoud, sides: !!p.centerFree, W: p.W, H: p.H, flair: info.flair || 'restrained',
        text: twin ? String(c.text || '') + (/[A-Za-z]$/.test(String(c.text || '')) ? ' ' : '') + String(twin.text || '') : String(c.text || ''),
        lineText: String(c.lineText || c.text || ''), timeline: tl, off: -1, twinOff: -1 };
      if (tl) {
        const a = findSeq(tl.chars, canonChars(c.text), 0);
        ctx.off = a;
        if (twin && a >= 0) ctx.twinOff = findSeq(tl.chars, canonChars(twin.text), a + canonChars(c.text).length);
      }
      const cands = keys.filter((k) => {
        const D = J.DECOR[k];
        if (prev && prev.key === k && prev.index === i - 1) return false;
        try { return !D.fits || D.fits(c, ctx); } catch (e) { return false; }
      });
      const rateOf = (k) => { const r = J.DECOR[k].rate || DEPTH_RATE; return Number.isFinite(r[profile]) ? r[profile] : DEPTH_RATE[profile]; };
      const total = cands.reduce((a, k) => a + rateOf(k), 0);
      if (!cands.length || roll >= Math.min(1, total)) { prev = null; return; }
      let acc = 0, key = cands[cands.length - 1];
      for (const k of cands) { acc += rateOf(k) / total; if (pick < acc) { key = k; break; } }
      const D = J.DECOR[key];
      let P = {};
      try { P = (D.plan && D.plan(J.rng(hashString(info.seed + ':depth:' + key + ':' + i)), c, ctx)) || {}; } catch (e) { P = null; }
      if (!P) { prev = null; return; }
      map.set(c, { key, index: i, P, ctx, rest: null });
      prev = { key, index: i };
    });
    return map;
  }
  function depthMap(p) {
    if (!p) return null;
    const on = depthOn();
    const key = on ? depthKeys().join(',') + '|' + bgSwitchMode() + optinFlags() + horrorLevel() : '';
    if (p.__jzDepthKey === key && p.__jzDepth) return p.__jzDepth;
    let map = new Map();
    if (on) { try { map = planDepth(p); } catch (e) { console.warn('[文字PV] 後景字規劃失敗:', e); map = new Map(); } }
    Object.defineProperty(p, '__jzDepth', { value: map, enumerable: false, configurable: true, writable: true });
    Object.defineProperty(p, '__jzDepthKey', { value: key, enumerable: false, configurable: true, writable: true });
    return map;
  }
  function isDepthCut(p, c) {
    const m = p && p.__jzDepth ? p.__jzDepth : (p ? depthMap(p) : null);
    return !!(m && c && m.has(c));
  }

  // 主繪製的字在哪裡：跑一次「只排版、不畫字」的 frame（layer:'glyphs'＋hideText＋glyphLog，同モーフ的做法），
  // 畫在 2×2 的小畫布上（變換矩陣跟畫布大小無關），所以跟前景頁同一個 t 的字位置一致。只有 depth cut 才跑。
  let probeRenderer = null;
  let probeCtx = null;
  function probeGlyphs(p, t, scale) {
    if (!probeCtx) {
      const c = document.createElement('canvas'); c.width = 2; c.height = 2;
      probeCtx = c.getContext('2d');
      probeRenderer = new J.Renderer();
    }
    const log = [];
    try {
      probeRenderer.frame(probeCtx, p, t, { scale, transparent: true, noHud: true, noTrans: true, noPost: true, noGhost: true, fast: true, layer: 'glyphs', glyphLog: log, hideText: true });
    } catch (e) { return []; }
    return log;
  }
  /* glyphs 每一筆：
   *   ch       這個字（畫出來的字元）
   *   m        裝置座標的變換矩陣 [a,b,c,d,e,f]（canvas 像素；字的中心在 (e,f)，字形以 font 的 px 大小畫在原點、置中）
   *   x, y     字中心的設計座標（1920×1080 空間；= m[4]／scale、m[5]／scale）
   *   size     字在設計座標的大小（px × √|det m| ／ scale）；rot 旋轉（弧度）
   *   font     canvas font 字串；px 字型像素；color 字色；a 不透明度（含進退場）；fill／stroke／strokeColor 同引擎
   *   part     'main'｜'twin'（兩側模式的另一半）
   *   k        這個字在整句逐字時間裡的位置（-1＝對不上）；s、e 起音／收音秒；w 第幾個詞（沒有逐字時間時都是 null）
   */
  function depthGlyphs(p, cut, t, scale, rec) {
    const log = probeGlyphs(p, t, scale);
    const twin = cut.companion && typeof cut.companion === 'object' ? cut.companion : null;
    const tl = rec && rec.ctx ? rec.ctx.timeline : null;
    const seqs = { main: canonChars(cut.text), twin: twin ? canonChars(twin.text) : [] };
    const offs = { main: rec && rec.ctx ? rec.ctx.off : -1, twin: rec && rec.ctx ? rec.ctx.twinOff : -1 };
    const ptr = { main: 0, twin: 0 };
    const out = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const g of log) {
      const part = g.cut === cut ? 'main' : (twin && g.cut === twin ? 'twin' : null);
      if (!part || !g.m) continue;
      const m = g.m, det = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
      const ch = FULLWIDTH[g.ch] || g.ch;
      const seq = seqs[part];
      let idx = seq.indexOf(ch, ptr[part]);
      if (idx < 0) idx = seq.indexOf(ch);
      if (idx >= 0) ptr[part] = idx + 1;
      const k = idx >= 0 && offs[part] >= 0 && tl ? offs[part] + idx : -1;
      const x = m[4] / scale, y = m[5] / scale, size = (g.px || 0) * det / scale;
      out.push({ ch: g.ch, m: m.slice(), x, y, size, rot: Math.atan2(m[1], m[0]), font: g.font, px: g.px, color: g.color, a: g.a, fill: g.fill, stroke: g.stroke, strokeColor: g.strokeColor,
        part, k, s: k >= 0 ? tl.s[k] : null, e: k >= 0 ? tl.e[k] : null, w: k >= 0 ? tl.w[k] : null });
      x0 = Math.min(x0, x - size / 2); x1 = Math.max(x1, x + size / 2); y0 = Math.min(y0, y - size / 2); y1 = Math.max(y1, y + size / 2);
    }
    const bb = out.length ? { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 } : null;
    return { glyphs: out, bb };
  }

  // 換層的元素（同一個東西從後景換到前景、或反過來）一律交疊：進來的那一層至少早 2 幀出現、離開的那一層至少晚 2 幀才消失，
  // 中間交叉淡化，不是瞬間切換——兩個 OBS 來源的時鐘差一兩幀也不會出現「兩邊都沒有」的空檔。
  // 回傳 { back, front }：兩層這一刻各自的不透明度（0–1）。幀數以 30fps 計（60fps 時餘量是 4 幀）。
  const HANDOFF_FRAMES = 2;
  const HANDOFF_FPS = 30;
  function layerHandoff(t, tx, from, opt = {}) {
    const m = Math.max(HANDOFF_FRAMES / HANDOFF_FPS, Number(opt.fade) > 0 ? Number(opt.fade) : 0.12);
    const ease = (v) => { const x = J.clamp(v); return x * x * (3 - 2 * x); };
    const incoming = ease((t - (tx - m)) / m);   // tx−m 開始出現，tx 時全亮
    const outgoing = 1 - ease((t - tx) / m);     // tx 之前全亮，tx＋m 才完全消失
    return from === 'front' ? { front: outgoing, back: incoming } : { back: outgoing, front: incoming };
  }

  // 後景頁也拿節拍與音量（背景圖形與 depth 部件用）；只在後景頁、而且後景層開著時才去抓。
  // 不掛到 plan 上（plan.beats／energy 只在華麗以上掛，前後景一致）：掛上去會讓跟拍的停留動作在兩頁不一樣，字就對不齊。
  let sideAudio = null;
  function beatInfoAt(beats, t) {
    if (!beats || !beats.length) return null;
    let lo = 0, hi = beats.length - 1, i = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (beats[m] <= t) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i < 0) return null;
    const len = i + 1 < beats.length ? beats[i + 1] - beats[i] : (i > 0 ? beats[i] - beats[i - 1] : 0.5);
    return { since: t - beats[i], len: Math.max(0.2, len), index: i };
  }
  function energyAt(audio, t, win = 0) {
    const e = audio && audio.energy, rate = audio && audio.energyRate;
    if (!e || !e.length || !(rate > 0)) return null;
    const at = (x) => e[Math.min(e.length - 1, Math.max(0, Math.floor(x * rate)))];
    if (!(win > 0)) return at(t);
    const n = Math.max(1, Math.min(64, Math.round(win * rate)));
    let s = 0;
    for (let k = 0; k < n; k++) s += at(t - win + (k + 0.5) * win / n);
    return s / n;
  }
  function audioFor(p) {
    if (p && p.__jzAudio) return p.__jzAudio;
    return layerRole() === 'back' ? sideAudio : null;
  }

  // 畫一個 depth 部件（side＝'back'｜'front'）。ctx 換到設計座標、不套鏡頭。
  function drawDepth(ctx, p, t, scale, cut, rec, side) {
    const D = J.DECOR[rec.key];
    const fn = D && (side === 'front' ? D.front : D.back);
    if (typeof fn !== 'function') return false;
    const stepDur = J.stepDur(p.fx, p.fps);
    const clock = J.komaOf(p.fx) > 0 ? stepDur : 1 / 24;
    const tq = Math.floor(t / stepDur + 1e-6) * stepDur;
    // 停留時（進場完成後）的字範圍：部件決定位置用（每個 cut 量一次；畫布大小或字型變了就重量）
    const A = avatarNow || avatarZone(p.W, p.H);
    const restKey = scale.toFixed(4) + ':' + fontsReadyFor + ':' + [A.x, A.y, A.w, A.h].map(Math.round).join(',');
    if (!rec.rest || rec.rest.key !== restKey) {
      const tr = cut.start + Math.min((cut.inDur || 0.3) + 0.15, cut.dur * 0.5);
      const r = depthGlyphs(p, cut, tr, scale, rec);
      rec.rest = { key: restKey, t: tr, glyphs: r.glyphs, bb: r.bb };
      rec.layout = depthLayout(p, cut, rec, D);
    }
    if (!rec.layout) return false;
    const { glyphs, bb } = depthGlyphs(p, cut, t, scale, rec);
    const audio = audioFor(p);
    const sc = p.style.schemes[cut.scheme % p.style.schemes.length] || p.style.schemes[0];
    const lt = tq - cut.start;
    const env = renderer.makeEnv(ctx, p, cut, sc, { pass: 'main', t: tq, lt, ltb: lt, step: Math.floor(tq / clock + 1e-6), scale,
      allowFilter: renderer.filterOK, energy: energyAt(audio, t), beat: beatInfoAt(audio && audio.beats, tq), layer: side });
    env.depth = {
      side, key: rec.key, rest: rec.rest, ctx: rec.ctx, layout: rec.layout,
      handoff: (tx, from, o) => layerHandoff(t, tx, from, o),
      energyAt: (tt, win) => energyAt(audio, tt, win),
    };
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    try { fn.call(D, env, glyphs, bb, rec.P || {}); } catch (e) { console.warn('[文字PV] 後景字繪製失敗:', rec.key, e); }
    ctx.restore();
    return true;
  }

  // 已經畫好的內容整體乘上 a（destination-in）：後景濃淡只壓背景圖形與後景裝飾
  function dimCanvas(ctx, a) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  // ─── 兩個 OBS 來源的對時 ───
  // (1) 除錯探針：網址加 ?jzprobe=1（介面沒有入口，預設關）時，前景頁在左上角、後景頁緊貼在它右邊各畫一條時間碼，
  //     錄下 OBS 畫面就能逐幀比對兩頁實際差幾幀。每條：上排 16 格＝t（10ms 為單位）的二進位、下排一格亮塊每秒掃過 10 格。
  // (2) 同源的 BroadcastChannel：前景頁每畫一幀就廣播它的 t，後景頁收得到就跟著它（推算到現在），收不到就照自己的時鐘。
  //     兩個 OBS 瀏覽器來源是不是共用同一個 BroadcastChannel（同一個 CEF 行程／同一個儲存分區）要在實機上確認；
  //     收不到時行為跟以前一模一樣。面板預覽、OBS 來源、Spout 輸出（前景＋後景兩個離屏視窗）各用各的頻道，互不干擾。
  const QS = (() => {
    const out = new Map();
    let q = '';
    try { q = String((window.location && window.location.search) || ''); } catch (_) { q = ''; }
    for (const part of q.replace(/^\?/, '').split('&')) {
      if (!part) continue;
      const i = part.indexOf('=');
      try { out.set(decodeURIComponent(i < 0 ? part : part.slice(0, i)), decodeURIComponent(i < 0 ? '' : part.slice(i + 1))); } catch (_) { /* 壞掉的參數略過 */ }
    }
    return out;
  })();
  const PROBE_ON = QS.get('jzprobe') === '1';
  const CLOCK_CHANNEL = 'elitesand-jizura-clock:' + (QS.get('preview') === '1' ? 'preview' : QS.get('output') === 'spout' ? 'spout' : 'obs');
  const CLOCK_FRESH_MS = 250;
  const clock = { ch: null, last: null, rate: 1, following: false };
  function clockChannel() {
    if (clock.ch !== null) return clock.ch;
    clock.ch = false;
    if (typeof BroadcastChannel !== 'function') return clock.ch;
    try {
      clock.ch = new BroadcastChannel(CLOCK_CHANNEL);
      clock.ch.onmessage = (e) => {
        const d = e && e.data;
        if (!d || d.type !== 'jz-clock' || !Number.isFinite(d.t) || !Number.isFinite(d.wall)) return;
        const prev = clock.last;
        if (prev && prev.song === d.song && d.wall > prev.wall + 4) {
          // 速度＝前景時間走多快（變速播放、暫停＝0）；跳轉（差太多）不算進去
          const r = (d.t - prev.t) / ((d.wall - prev.wall) / 1000);
          if (Math.abs(d.t - prev.t) < 0.002) clock.rate = 0;
          else if (r >= 0.2 && r <= 3) clock.rate = clock.rate > 0 ? clock.rate * 0.7 + r * 0.3 : r;
          else clock.rate = clock.rate > 0 ? clock.rate : 1;
        }
        clock.last = { t: d.t, wall: d.wall, song: d.song };
      };
    } catch (_) { clock.ch = false; }
    return clock.ch;
  }
  function songKey(tctx) {
    const meta = tctx && tctx.getTrackMeta ? tctx.getTrackMeta() : null;
    return String((meta && meta.id) || '');
  }
  function broadcastClock(t, tctx) {
    const ch = clockChannel();
    if (!ch) return;
    try { ch.postMessage({ type: 'jz-clock', t, wall: Date.now(), song: songKey(tctx) }); } catch (_) { /* 頻道關了 */ }
  }
  // 後景頁：前景頁的 t 推算到現在；沒有新鮮的前景時間（或不同首歌）時回 null
  function followedTime(tctx) {
    if (!clockChannel() || !clock.last) { clock.following = false; return null; }
    const age = Date.now() - clock.last.wall;
    if (age > CLOCK_FRESH_MS || age < -50 || clock.last.song !== songKey(tctx)) { clock.following = false; return null; }
    clock.following = true;
    return clock.last.t + Math.max(0, age) / 1000 * clock.rate;
  }
  function drawProbe(ctx, t, back) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const u = Math.max(2, Math.round(ch / 108)), cell = u * 2, bits = 16;
    const x0 = Math.round(cw * 0.01) + (back ? bits * cell + cell * 2 : 0), y0 = Math.round(ch * 0.01);
    const code = Math.max(0, Math.floor(t * 100)) & 0xffff;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.fillStyle = '#000000'; ctx.fillRect(x0 - u, y0 - u, bits * cell + u * 2, cell * 2 + u * 3);
    for (let b = 0; b < bits; b++) {
      ctx.fillStyle = (code >> (bits - 1 - b)) & 1 ? (back ? '#00e5ff' : '#ffea00') : '#333333';
      ctx.fillRect(x0 + b * cell, y0, cell - 1, cell);
    }
    const sweep = Math.floor((t % 1) * 10);
    for (let k = 0; k < 10; k++) {
      ctx.fillStyle = k === sweep ? '#ffffff' : '#222222';
      ctx.fillRect(x0 + k * (bits * cell / 10), y0 + cell + u, bits * cell / 10 - 1, cell);
    }
    ctx.restore();
  }

  let rootEl = null;
  let canvas = null;
  let ctx2d = null;
  let renderer = null;
  let plan = null;
  let planKey = '';
  let fontsReadyFor = '';
  let lastStepKey = '';
  let resizeHandler = null;
  let unsubscribeLayer = null;
  let lastDrawn = null; // 除錯用：最後一次實際畫的 cut
  let lastDrawnT = 0;
  let lastDrawnWall = 0;

  // ─── 小工具 ───

  function cssVar(name, fallback) {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (_) { return fallback; }
  }

  let typography = null;
  let restoreTypography = null;
  function syncTypography() {
    const next = document.body.dataset.jizuraTypography === '1' ? {
      family: cssVar('--display-font-family', 'sans-serif'),
      weight: Math.max(100, Math.min(900, Number(cssVar('--display-font-weight', '400')) || 400)),
      scale: Math.max(20, Math.min(96, parseFloat(cssVar('--display-font-size', '56')) || 56)) / 56,
    } : null;
    if (JSON.stringify(next) === JSON.stringify(typography)) return;
    typography = next;
    J.metrics.clear();
    J.glyphs.clear();
  }

  function installTypographyOverrides() {
    const faceOf = J.faceOf;
    const drawItem = J.drawItem;
    const scaledItem = Symbol('jizura-scaled-item');
    J.faceOf = key => {
      const face = faceOf(key);
      return typography ? { ...face, family: typography.family, weight: typography.weight, gf: null } : face;
    };
    J.drawItem = (env, item) => {
      if (!typography || typography.scale === 1 || item[scaledItem]) return drawItem(env, item);
      return drawItem(env, { ...item, size: item.size * typography.scale, _m: null, _lay: null, [scaledItem]: true });
    };
    return () => {
      J.faceOf = faceOf;
      J.drawItem = drawItem;
      if (typography) {
        typography = null;
        J.metrics.clear();
        J.glyphs.clear();
      }
    };
  }

  // 面板的顏色可能是 #rgb／rgba()／色名；引擎的對比計算只吃 #rrggbb
  const colorProbe = document.createElement('canvas').getContext('2d');
  function toHex(color, fallback) {
    if (!colorProbe) return fallback;
    colorProbe.fillStyle = '#000000';
    colorProbe.fillStyle = color || fallback;
    const v = colorProbe.fillStyle;
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v);
    if (!m) return fallback;
    return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  }

  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function placement() {
    // 後景「文字PV 置中」：後景頁一律用原構圖置中（plan 與版位跟著它走；華麗度自動仍看使用者的版位），前景頁照使用者選的版位
    if (backCenter()) return 'full';
    return userPlacement();
  }
  // 使用者選的版位：兩側（預設）／置中／下半。2026-12-01 起拿掉偏左／偏右（實看沒閃掉角色），舊設定一律當兩側
  function userPlacement() {
    const v = document.body.dataset.jizuraPlacement;
    return v === 'full' || v === 'bottom' ? v : 'sides';
  }

  // ─── 偏左／偏右：畫布維持全畫面，只把「這個 cut 的內容」整組往側邊推 ───
  // 不縮小畫布：縮成窄欄時裝飾（光線、紙片、長線條）碰到畫布邊緣會被切出一條明顯的邊界
  // （實機回報）。改用引擎的鏡頭位移（cam.x）把版面連同它附帶的框線／貼紙一起平移，
  // 位移量逐 cut 決定：先在小畫布上畫一次量出內容實際的左右範圍，只推到不會超出畫面為止——
  // 窄的版面推滿，橫跨整個畫面的版面（跑馬燈之類）少推或不推。
  // 目標：內容中心對到畫面寬的 72%（偏右）／28%（偏左）。不是固定推 N%——版面本身可能就把字
  // 放在另一側（例如靠左的印章版面），固定位移推完還在錯的那一邊。
  const TARGET_CENTER = { 1: 0.72, '-1': 0.28 };
  const EDGE_MARGIN = 0.03;      // 推完之後離畫面邊緣至少留 3%
  let measuring = false;
  let measureCtx = null;
  let measureRenderer = null;

  function sideSign() {
    const m = placement();
    return m === 'right' ? 1 : m === 'left' ? -1 : 0;
  }

  // 內容在設計座標裡的左右範圍與中心（取「進場完成後」與「cut 中段」兩個時間點）。
  // 用每一欄的不透明像素量的分布來算（累積 3%～97% 當範圍、50% 當中心），不是最左／最右的
  // 那個像素：吊牌版面的吊線、角落的小編號只佔很少像素，卻會把範圍撐成全寬、讓整句推不動。
  function measureCutExtent(p, cut) {
    if (!measureCtx) {
      const c = document.createElement('canvas');
      c.width = 192; c.height = 108;
      measureCtx = c.getContext('2d', { willReadFrequently: true });
      measureRenderer = new J.Renderer();
    }
    const scale = 192 / p.W;
    // 進場完成後、還沒開始退場的那一刻量一次就夠（版面在停留期間不會大幅改變寬度）
    const times = [cut.start + Math.min((cut.inDur || 0.3) + 0.2, cut.dur * 0.55)];
    const mass = new Float64Array(192);
    const savedFx = p.fx;
    // 只量「版面＋歌詞」：裝飾常常橫跨大半個畫面，算進去幾乎每句都推不動。裝飾跟著鏡頭一起
    // 平移，出了畫面邊緣就自然出畫——畫布是全畫面，不會有被切掉的硬邊界。
    const savedDecor = cut.decor;
    measuring = true;
    try {
      cut.decor = [];
      if (cut.fx) p.fx = cut.fx;
      for (const t of times) {
        measureRenderer.frame(measureCtx, p, t, { scale, transparent: true, noHud: true, noTrans: true, noPost: true, noGhost: true, fast: true });
        const d = measureCtx.getImageData(0, 0, 192, 108).data;
        for (let x = 0; x < 192; x++) {
          for (let y = 0; y < 108; y++) if (d[(y * 192 + x) * 4 + 3] > 30) mass[x] += 1;
        }
      }
    } catch (e) {
      return null;
    } finally {
      measuring = false;
      p.fx = savedFx;
      cut.decor = savedDecor;
    }
    let total = 0;
    for (let x = 0; x < 192; x++) total += mass[x];
    if (!total) return null;
    const at = (q) => { let acc = 0; for (let x = 0; x < 192; x++) { acc += mass[x]; if (acc >= total * q) return x; } return 191; };
    return { x0: at(0.03) / scale, x1: (at(0.97) + 1) / scale, center: (at(0.5) + 0.5) / scale };
  }

  // 後景頁只畫後景裝飾與後景字：兩者都沒有的 cut 在後景頁什麼都不畫，不必量歌詞範圍。
  // 有後景字的 cut 一定要量（字要跟前景頁的位置對齊，兩頁量法相同、字型載完會重量，見 ensurePlan）
  function hasBackDecor(cut) {
    return !!(cut && (cut.decor || []).some((d) => J.DECOR[d.id] && J.DECOR[d.id].layer === 'back'));
  }
  function backNeedsOffset(p, cut) {
    return hasBackDecor(cut) || isDepthCut(p, cut);
  }

  function cutOffset(p, cut) {
    const sign = sideSign();
    if (!cut || !sign || measuring) return 0;
    if (cut.__jzDx !== undefined) return cut.__jzDx;
    if (layerRole() === 'back' && !backNeedsOffset(p, cut)) return 0;
    const ext = measureCutExtent(p, cut);
    let dx = 0;
    if (ext) {
      const center = ext.center;
      const target = p.W * TARGET_CENTER[sign];
      // 已經在目標那一側（比目標更靠邊）就不動，不往中間拉回
      const alreadyThere = sign > 0 ? center >= target : center <= target;
      if (!alreadyThere) {
        const lo = p.W * EDGE_MARGIN - ext.x0;          // 左邊不可超出
        const hi = p.W * (1 - EDGE_MARGIN) - ext.x1;    // 右邊不可超出
        dx = Math.max(lo, Math.min(hi, target - center));
        // 內容比可用寬度還寬時 lo > hi：往目標方向能推多少算多少，但不反向推
        if (sign > 0) dx = Math.max(0, dx); else dx = Math.min(0, dx);
      }
    }
    cut.__jzDx = dx;
    return dx;
  }

  // 量測排在瀏覽器的閒置時間做，不佔播放中的幀（實測在播放幀裡量，每換一個 cut 就頓一下）：
  // plan 建好就從目前播放位置開始，有空檔才量一個；播放追到還沒量的 cut 時才在當下補量。
  let measureJob = 0;
  function scheduleMeasure(p) {
    const job = ++measureJob;
    if (!sideSign() || !p) return;
    const startIdx = Math.max(0, p.cuts.findIndex((c) => c.end > lastDrawnT));
    const order = p.cuts.slice(startIdx).concat(p.cuts.slice(0, startIdx));
    let i = 0;
    const idle = (fn) => (typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(fn, { timeout: 1000 })
      : setTimeout(() => fn({ timeRemaining: () => 8, didTimeout: false }), 50));
    const step = (deadline) => {
      if (job !== measureJob || plan !== p) return;
      let did = 0;
      const back = layerRole() === 'back';
      while (i < order.length && (did === 0 ? (deadline.didTimeout || deadline.timeRemaining() > 4) : deadline.timeRemaining() > 6)) {
        const c = order[i++];
        if (c.__jzDx === undefined && (!back || backNeedsOffset(p, c))) { cutOffset(p, c); did++; }
      }
      if (i < order.length) idle(step);
    };
    idle(step);
  }

  // 把位移接到引擎每個鏡頭的 get()（只包一次；只對帶 __jzOffset 的 plan 生效，引擎本身不改）
  (function wrapCameras() {
    for (const k of Object.keys(J.CAMERA)) {
      const def = J.CAMERA[k];
      if (!def || def.__jzWrapped) continue;
      const orig = def.get;
      def.get = function (env, P) {
        const c = (orig ? orig.call(this, env, P) : null) || {};
        const dx = env && env.plan && typeof env.plan.__jzOffset === 'function' ? env.plan.__jzOffset(env.cut) : 0;
        // 華麗以上、有節拍資料時：每拍一次的縮放脈衝（小節第一拍加重）。內斂的 cut 沒有 __jzPulse，不受影響。
        const amp = env && env.cut && env.cut.__jzPulse && env.beat ? env.cut.__jzPulse : 0;
        if (amp) {
          const k = Math.exp(-env.beat.since * 9) * (env.beat.index % 4 === 0 ? 1.5 : 1);
          return Object.assign({}, c, { x: (c.x || 0) + dx, s: (c.s ?? 1) * (1 + amp * k) });
        }
        return dx ? Object.assign({}, c, { x: (c.x || 0) + dx }) : c;
      };
      def.__jzWrapped = true;
    }
  }());

  // 動作節奏：流暢＝每個顯示幀都更新動作；作畫感＝引擎原本的 2 コマ打ち（每秒 12 張），
  // 日系文字 PV 刻意的頓挫。直播疊加預設流暢——實機回報「有點卡」就是這個頓挫。
  // 部件範圍：標準＝升級前稽核過的清單（預設，結果與升級前一致）；擴充＝另外加入新版 JIZURA
  // （v0.8 文字PV系／キネティック、v0.12 追加分2）通過 tools/audit-jizura-parts.js／audit-jizura-layouts.js 的部件。
  function partsMode() {
    return document.body.dataset.jizuraParts === 'extended' ? 'extended' : 'base';
  }

  function motionMode() {
    return document.body.dataset.jizuraMotion === 'koma' ? 'koma' : 'smooth';
  }

  function intensityMode() {
    const v = document.body.dataset.lyricIntensity;
    return v === 'calm' || v === 'chaotic' ? v : 'normal';
  }
  function intensityScale() {
    return INTENSITY_SCALE[intensityMode()] || 1;
  }

  // JIZURA 歌詞記法的保留字元（/ 切 cut、| 註解、* 強調、行尾 ! 衝擊、行首 # 註解）
  // 在一般歌詞裡是普通字，換成全形避免被當成指令。
  function escapeLyricText(text) {
    return String(text || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\//g, '／').replace(/\|/g, '｜').replace(/\*/g, '＊')
      .replace(/!+$/, (m) => '！'.repeat(m.length))
      .replace(/^#/, '＃').replace(/^\[/, '［')
      .trim();
  }

  function lrcTime(ms) {
    const t = Math.max(0, ms) / 1000;
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `[${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}]`;
  }

  function isInterludeText(text) {
    const t = (text || '').trim();
    return !t || /^[\s.…·。♪〜~-]+$/.test(t);
  }

  // 這個時間點落在第幾個段落（沒有段落資料時一律 0）；給 unify 切段用
  function sectionIndexAt(sections, tSec) {
    if (!sections || !sections.length) return 0;
    for (let i = 0; i < sections.length; i++) if (tSec >= sections[i].start && tSec < sections[i].end) return i;
    return tSec < sections[0].start ? 0 : sections.length - 1;
  }

  function profileAt(sections, tSec) {
    if (!sections || !sections.length) return DEFAULT_PROFILE;
    let label = null;
    for (const s of sections) if (tSec >= s.start && tSec < s.end) { label = s.label; break; }
    if (label === null) label = tSec < sections[0].start ? sections[0].label : sections[sections.length - 1].label;
    return PROFILE_OF_SECTION[label] || DEFAULT_PROFILE;
  }

  // 引擎的 style 決定書體、裝飾偏好與次要色；字色另外覆寫。只挑深底的 style，
  // 讓引擎的對比計算（貼紙底色、殘影色）都以「亮字疊在暗處」為前提。
  // 只用基本 style：上游 v0.8 起有開關控制的 style 組（ホラー的 hrRuin／hrNightRec 等，帶 set 標記）
  // 不進入候選——否則候選數改變會讓每首歌的 seed % 長度 換成另一個 style，直播也會抽到恐怖風。
  function pickStyle(seed) {
    const dark = J.STYLE_ORDER.filter((k) => {
      const s = J.STYLES[k];
      return s && !s.set && s.schemes && s.schemes[0] && J.lum(s.schemes[0].bg) < 0.3;
    });
    const pool = dark.length ? dark : J.STYLE_ORDER;
    return pool[seed % pool.length];
  }

  // ─── 逐字時間對齊 ───
  // 引擎把一句切成幾段（cut）時只知道字數，段落邊界是照字數比例分的；有逐字時間的歌，
  // 把每一段的開始時間改成「那一段第一個字真正開唱的時刻」，文字才會在唱到的當下出現。
  // 引擎本身不改：規劃完再校正 cut 的 start/end，排在舊邊界上的特效事件一起搬過去。

  // 比對用的正規化：去空白，並把 escapeLyricText 會換成全形的保留字元一律視為全形，
  // 讓「引擎切出來的 cut 文字」跟「逐字資料拼回來的文字」能逐字對上。
  const FULLWIDTH = { '/': '／', '|': '｜', '*': '＊', '!': '！', '#': '＃', '[': '［' };
  function canonChars(text) {
    return Array.from(String(text || '').replace(/\s+/g, '')).map((ch) => FULLWIDTH[ch] || ch);
  }

  // 一行的逐字時間表：每個字（去空白後）的開唱時刻（秒）。一個詞裡有多個字時在詞的時長內平均分。
  // 逐字資料拼回來的文字跟這行的文字對不上（資料不完整、來源不同）就回 null，維持引擎原本的切法。
  function charTimeline(line) {
    if (!line.words || line.words.length < 2) return null;
    const chars = []; const times = []; let end = 0;
    for (const w of line.words) {
      const cs = canonChars(w && w.text);
      const start = Number(w && w.start); const dur = Math.max(0, Number(w && w.duration) || 0);
      if (!cs.length || !Number.isFinite(start)) continue;
      cs.forEach((ch, i) => { chars.push(ch); times.push((line.time + start + dur * (i / cs.length)) / 1000); });
      end = Math.max(end, (line.time + start + dur) / 1000);
    }
    return chars.join('') === canonChars(line.text).join('') ? { chars, times, end } : null;
  }

  // 在字元陣列裡找子序列（不用字串 indexOf：emoji 之類佔兩個 UTF-16 碼元，索引會跟時間表錯開）
  function findSeq(hay, needle, from) {
    outer: for (let i = Math.max(0, from); i + needle.length <= hay.length; i++) {
      for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }

  const MIN_CUT = 0.22; // 跟引擎規劃時的最小段長一致
  const SUNG_TAIL = 0.35; // 最後一個字唱完後，這句再多停留一下才收
  const MIN_INTERLUDE = 1.0; // 間奏卡被往後推之後剩不到這麼久，就直接拿掉
  function alignCutsToWords(cuts, events, usable) {
    const byLine = new Map();
    for (const c of cuts) {
      if (c.line < 0 || c.layout === 'interlude' || c.layout === 'title') continue;
      if (!byLine.has(c.line)) byLine.set(c.line, []);
      byLine.get(c.line).push(c);
    }
    const moved = new Map(); // 舊開始時間 → 新開始時間（給事件用）
    for (const [li, list] of byLine) {
      const line = usable[li];
      const tl = line && charTimeline(line);
      if (!tl) continue;
      // 引擎會把一句的顯示時間上限壓在約 3.6 秒（它不知道實際唱多久），長句後段還沒唱這句就收了。
      // 有逐字時間就知道真正唱到哪：最後一段延長到最後一個字唱完，但不蓋到下一句；中間若排了
      // 間奏卡就往後推，推完太短就拿掉。
      const last = list[list.length - 1];
      const sungEnd = tl.end + SUNG_TAIL;
      if (sungEnd > last.end) {
        const gi = cuts.indexOf(last);
        const nextCut = cuts[gi + 1];
        let limit = nextCut ? nextCut.start : Infinity;
        if (nextCut && nextCut.layout === 'interlude') {
          if (nextCut.end - sungEnd < MIN_INTERLUDE) { cuts.splice(gi + 1, 1); limit = nextCut.end; }
          else limit = sungEnd;
        }
        const newEnd = Math.min(sungEnd, limit);
        if (newEnd > last.end) {
          last.end = newEnd;
          const after = cuts[gi + 1];
          if (after && after.layout === 'interlude' && after.start < newEnd) { after.start = newEnd; after.dur = after.end - after.start; }
        }
      }
      const lineEnd = last.end;
      const chunks = list.filter((c) => !c.recap);
      const recap = list.find((c) => c.recap) || null;
      // 一般段落：第一段維持引擎的開始時間（＝這行的 LRC 時間）；之後每段移到它第一個字的開唱時刻。
      // 上界要替後面還沒排的段落（和整句回顧）各留最小段長，前面的段落才不會把後面擠爆。
      let cursor = 0;
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const text = canonChars(c.text);
        if (!text.length) continue;
        const at = findSeq(tl.chars, text, cursor);
        if (at < 0) continue;
        cursor = at + text.length;
        if (k === 0) continue;
        const prev = chunks[k - 1];
        const lo = prev.start + MIN_CUT;
        const hi = lineEnd - MIN_CUT * (chunks.length - k + (recap ? 1 : 0));
        if (hi <= lo) continue;
        const target = Math.min(hi, Math.max(lo, tl.times[at]));
        if (Math.abs(target - c.start) < 0.02) continue;
        moved.set(c.start.toFixed(3), target);
        c.start = target;
      }
      // 段落首尾相接
      for (let k = 0; k < chunks.length - 1; k++) chunks[k].end = chunks[k + 1].start;
      const lastChunk = chunks[chunks.length - 1];
      // 整句回顧：等最後一個字唱完才出現，展示在句尾的空檔；空檔太短就不放，最後一段直接延續到句尾
      if (recap) {
        const recapStart = Math.max(lastChunk.start + MIN_CUT, Math.min(tl.end, lineEnd - MIN_CUT));
        if (lineEnd - recapStart < 0.6) {
          cuts.splice(cuts.indexOf(recap), 1);
          list.splice(list.indexOf(recap), 1);
          lastChunk.end = lineEnd;
        } else {
          if (Math.abs(recapStart - recap.start) >= 0.02) moved.set(recap.start.toFixed(3), recapStart);
          lastChunk.end = recapStart;
          recap.start = recapStart;
          recap.end = lineEnd;
        }
      } else {
        lastChunk.end = lineEnd;
      }
      for (const c of list) {
        c.dur = c.end - c.start;
        // 段長變了，進退場時間要跟著收，不然短段會整段都在進退場（跟引擎規劃時同一條規則）
        if ((c.inDur || 0) + (c.outDur || 0) > c.dur * 0.92) {
          const f = (c.dur * 0.92) / ((c.inDur || 0) + (c.outDur || 0));
          c.inDur *= f; c.outDur *= f;
        }
      }
      // 兩側模式：另一半（右側）在唱到它第一個字時才出現
      for (const c of list) syncCompanion(c, tl);
    }
    // 沒有逐字時間的句子，另一半也要跟著主 cut 的新時間走
    for (const c of cuts) if (c.companion && c.companion.__jzSynced !== c.start) syncCompanion(c, null);
    if (!moved.size) return;
    for (const e of events) {
      const to = moved.get(Number(e.t).toFixed(3));
      if (to !== undefined) e.t = to;
    }
  }

  // 兩側模式：引擎在規劃時把每個 cut 拆成兩半，右半是掛在 cut.companion 的附屬 cut，時間是當時複製的
  // （開始晚 0.12 秒、結束相同）。對齊逐字時間會移動主 cut，附屬 cut 要跟著改，不然兩半對不上。
  // 有逐字時間：右半在唱到它第一個字時出現；沒有：沿用引擎的固定延遲。
  function syncCompanion(c, tl) {
    const tw = c.companion;
    if (!tw) return;
    let start = c.start + Math.min(0.12, c.dur * 0.08);
    if (tl) {
      const head = canonChars(c.text);
      const tail = canonChars(tw.text);
      const at = head.length ? findSeq(tl.chars, head, 0) : -1;
      const bt = at >= 0 && tail.length ? findSeq(tl.chars, tail, at + head.length) : -1;
      if (bt >= 0) start = Math.max(start, Math.min(tl.times[bt], c.end - MIN_CUT));
    }
    tw.start = start;
    tw.end = c.end;
    tw.dur = tw.end - tw.start;
    tw.inDur = Math.min(c.inDur || 0.3, tw.dur * 0.45);
    tw.outDur = c.outDur;
    if (tw.inDur + tw.outDur > tw.dur * 0.92) {
      const scale = tw.dur * 0.92 / (tw.inDur + tw.outDur);
      tw.inDur *= scale; tw.outDur *= scale;
    }
    // 引擎在 typeset 限制裝飾前複製右半；同步限制，兩側都維持單一裝飾／文字處理。
    tw.decor = c.decor;
    tw.treat = c.treat;
    tw.treatP = c.treatP;
    tw.fx = c.fx;
    tw.__jzSynced = c.start;
  }

  // ─── 規劃 ───

  // 清單裡的部件在目前載入的引擎找不到（引擎換版、改名或被刪）時：不讓它進 enabled（引擎會默默換成
  // center／push 或略過），改成在這裡記下來、console 警告一次，debugLayouts().missingParts 可查。
  const missingParts = new Set();
  function noteMissing(components, layouts) {
    const before = missingParts.size;
    for (const [group, keys] of Object.entries(components)) {
      const reg = J.registry(group) || {};
      for (const k of keys) if (!reg[k]) missingParts.add(group + '.' + k);
    }
    for (const k of layouts) if (!J.LAYOUTS[k]) missingParts.add('layout.' + k);
    if (missingParts.size > before) console.warn('[文字PV] 搭配清單裡有引擎沒有的部件，已略過：', [...missingParts].join(', '));
  }

  // 華麗以上的搭配池：全畫面才加的大部件、全開的拆筆畫／強烈鏡頭、畫面特效（兩側只留 chroma／shake）
  function flairComponents(components, flair, sides, quiet, fctx) {
    const has = (g, k) => !!(J.registry(g) || {})[k];
    const out = {};
    for (const [g, keys] of Object.entries(components)) {
      let list = keys.filter((k) => k !== 'bandInvert' && k !== 'invert' && k !== 'flash');
      const extra = [];
      if (!sides && FLAIR_FULLFRAME_PARTS[g] && (!quiet || g === 'hold' || g === 'treat')) extra.push(...FLAIR_FULLFRAME_PARTS[g]);
      if (flair === 'full' && !quiet && FLAIR_FULL_PARTS[g]) extra.push(...FLAIR_FULL_PARTS[g]);
      if (flair === 'full' && !quiet && !sides && g === 'cam') extra.push(...FLAIR_STRONG_CAMS);
      if (g === 'fx') {
        list = sides ? ['chroma', 'shake'] : FLAIR_FX[flair].slice();
        // 2026-11-28 放出的畫面特效：只在全開的全畫面，開關照表（全開本來就強制開高耗能）
        if (!sides && flair === 'full' && fctx) for (const [k, needs] of PT.RELEASE.fx) if ((needs & fctx.optin) === needs && !list.includes(k)) list.push(k);
        // 閃爍類效果開著：表裡的畫面特效放回（只在置中、照表的華麗度與恐怖風條件；安靜段不放）
        if (fctx && !quiet) for (const k of flashAllowed('fx', fctx).concat(flashAllowed('event', fctx))) if (!list.includes(k)) list.push(k);
      }
      for (const k of extra) if (!list.includes(k)) list.push(k);
      out[g] = list.filter((k) => k === 'none' || has(g, k));
    }
    return out;
  }

  // 每句多一個小的輔助裝飾（置中、華麗＝高潮段／全開＝導歌＋高潮段，cut ≥1 秒，原本剛好一個裝飾時）：
  // 上游的文字整列規範是每句最多一個裝飾；這裡只加小型、貼角或零星的，跟主裝飾錯開類型
  // （主裝飾華麗→補零星的粒子；主裝飾普通／偏素→補角落的刻度、編號），避免兩個大圖形打架。
  const AUX_PARTICLE = ['sparks', 'twinkle', 'orbitDots', 'dots'];
  const AUX_CORNER = ['cropMarks', 'indexNum', 'rulerEdge', 'crosshair', 'dimension', 'leaders'];
  function addAuxDecor(c, flair, profileId) {
    if (!(profileId === 'loud' || (flair === 'full' && profileId === 'build'))) return;
    if (c.line < 0 || c.layout === 'interlude' || !c.decor || c.decor.length !== 1 || c.end - c.start < 1.0) return;
    const main = c.decor[0].id;
    const set = (decorClass(main) === 'ornate' ? AUX_PARTICLE : AUX_CORNER).filter((k) => k !== main && J.DECOR[k]);
    if (!set.length) return;
    const rng = J.rng(hashString(String(c.seed) + ':aux'));
    const k = set[rng.int(0, set.length - 1)];
    c.decor = c.decor.concat([{ id: k, seed: rng.int(1, 1e9), n: rng.int(1, 3) + (k === 'sparks' ? 4 : 0), right: rng.chance(0.5), low: rng.chance(0.5), accent: rng.chance(0.4),
      corner: rng.chance(0.5), big: false, mode: rng.pick(['count', 'index']), from: rng.int(0, 20), to: rng.int(30, 999), v: rng.int(0, 5), r: rng() }]);
  }

  // ─── 蓋住畫面的大板版面（華麗的全畫面）───
  // 業主規則：全畫面可以蓋到主播（要夠華麗），但大板不要連著兩句、而且偏好高潮段。全開不限。
  const COVER_SET = new Set(PT.COVER_LAYOUTS);
  const COVER_DAMP = 0.5;
  function coverBias(styleKey, pool, mul) {
    const base = J.STYLES[styleKey];
    const hit = pool.filter((k) => COVER_SET.has(k));
    if (!base || !hit.length) return styleKey;
    const st = JSON.parse(JSON.stringify(base));
    st.bias = st.bias || {};
    const map = Object.assign({}, st.bias.layout || {});
    for (const k of hit) { const d = J.LAYOUTS[k]; const w = map[k] != null ? map[k] : (d && d.w != null ? d.w : 1); map[k] = +(w * mul).toFixed(4); }
    st.bias.layout = map;
    const id = '__jzCover_' + styleKey + '_' + hashString(JSON.stringify(map));
    if (!J.STYLES[id]) J.STYLES[id] = st;
    return id;
  }
  // 規劃後：前一句（任一個 cut）用了大板，這一句的大板換成同一段落池裡不蓋畫面、排得下的版面（依 seed 決定，前後景一致）。
  // 非高潮段的大板再有一半（依 seed）換掉：上游的段落調色盤會把權重攤平，只調 style 權重偏不過去
  function spaceCoverLayouts(cuts, lineProfile, pools, seed, plan0) {
    let prevLineCover = false, curLine = -1, curCover = false;
    for (const c of cuts) {
      if (c.line < 0 || c.layout === 'interlude') continue;
      if (c.line !== curLine) { prevLineCover = curLine >= 0 && curLine === c.line - 1 ? curCover : false; curLine = c.line; curCover = false; }
      if (!COVER_SET.has(c.layout)) continue;
      const damp = lineProfile[c.line] !== 'loud' && hashString(seed + ':coverdamp:' + c.line) % 2 === 0;
      if (!prevLineCover && !damp) { curCover = true; continue; }
      const n = canonChars(c.text).length;
      const pool = (pools[lineProfile[c.line]] || []).filter((k) => !COVER_SET.has(k) && J.LAYOUTS[k] && (!J.LAYOUTS[k].fits || J.LAYOUTS[k].fits(n)));
      if (!pool.length) { curCover = true; continue; }
      const k = pool[hashString(seed + ':cover:' + c.index + ':' + c.start.toFixed(3)) % pool.length];
      const LD = J.LAYOUTS[k];
      let params = {};
      try { params = LD.plan(J.rng(hashString(seed + ':coverp:' + c.start.toFixed(3))), { text: c.text, n, W: plan0.W, H: plan0.H, dur: c.dur }, plan0.style) || {}; } catch (e) { params = {}; }
      c.layout = k; c.params = params;
      if (LD.treat === false && c.treat !== 'none') { c.treat = 'none'; c.treatP = {}; }
    }
  }

  function buildPlan(lines, meta) {
    const aspect = '16:9';
    const flair = flairLevel();
    const F = flair !== 'restrained';
    let mode = intensityMode();
    if (flair === 'full' && mode === 'normal') mode = 'chaotic';
    const heavy = new Set(HEAVY_LAYOUTS);
    const busy = new Set(BUSY_LAYOUTS.concat(EXT_BUSY_LAYOUTS));
    // 標準：排除太重與太吵的；狂放：只排除太重的；沉穩：只用安靜清單（見下面 quietOnly）
    const sides = placement() === 'sides';
    const extended = F || partsMode() === 'extended';
    // 華麗以上：大面積（全開再加高耗能）當下限；使用者另外開的照樣算
    const optin = optinFlags() | (F ? OPTIN_LARGE : 0) | (flair === 'full' ? OPTIN_HEAVY : 0);
    // 部件表的列另外看「閃爍類」（位元 8，華麗以上才算）；optin 本身維持原本的意義（決定要不要開上游的部件組）
    const optinRows = optin | (F && flashyOn() ? OPTIN_FLASHY : 0);
    const layoutCandidates = (sides
      ? CENTER_FREE_LAYOUTS.concat(extended ? EXT_CENTER_FREE_LAYOUTS : [])
      : SAFE_LAYOUTS_LANDSCAPE.concat(extended ? EXT_SAFE_LAYOUTS : [])).concat(optinLayouts(optinRows, sides));
    const quietLayouts = QUIET_LAYOUTS.concat(extended ? EXT_QUIET_LAYOUTS : []);
    // 全畫面的華麗以上不限覆蓋率：吵的版面也收（安靜段除外，見下面）；全開再加幾個較重的版面
    const safe = new Set(layoutCandidates.filter((k) => !heavy.has(k) && (mode === 'chaotic' || !busy.has(k) || (F && !sides))));
    if (flair === 'full' && !sides) for (const k of FLAIR_HEAVY_LAYOUTS) if (J.LAYOUTS[k]) safe.add(k);
    const profiles = mode === 'calm' ? PROFILES_CALM : PROFILES;
    const koma = motionMode() === 'koma';
    let sections = meta && Array.isArray(meta.sections) && meta.sections.length ? meta.sections : null;
    // 「換一組演出」：每首的變化號（0＝原本那一組，seed 不變）
    const salt = meta && Number.isInteger(meta.jizuraSalt) && meta.jizuraSalt > 0 ? meta.jizuraSalt : 0;
    const baseSeed = hashString((meta && meta.id) || (lines[0] && lines[0].text) || 'elitesand');
    const seed0 = salt ? hashString(baseSeed + ':variation:' + salt) : baseSeed;
    // 後景「置中PV」選「不同種子」：後景另抽一組（外觀跟前景各自變化）；預設跟前景同一個種子
    const seed = backCenter() && backSeedMode() === 'different' ? hashString(seed0 + ':back-layer') : seed0;
    let style = pickStyle(seed);
    const scale = intensityScale();
    let fg = toHex(cssVar('--lyric-color', '#ffffff'), '#ffffff');
    let accent = toHex(cssVar('--lyric-color-active', '#ffd6a5'), '#ffd6a5');
    const dense = !!(optin & OPTIN_HORROR) && horrorLevel() === 'dense';
    const flashy = flashyOn();
    const original = originalParts() || (F && typeof window !== 'undefined' && window.JizuraOriginal) || null;

    const usable = lines
      .map((line) => ({ time: Number(line.time) || 0, text: escapeLyricText(line.text), words: Array.isArray(line.words) ? line.words : null }))
      .filter((line) => !isInterludeText(line.text));
    if (!usable.length) return null;
    // 沒有段落分析：用歌詞重複與長空檔推估段落（lyric-sections.js，只看文字與時間，前後景一致；信心不夠時維持整首一段）
    if (!sections && window.LyricSections) sections = window.LyricSections.forPlan(usable);
    const hasWords = original ? original.songHasWords(usable) : false;
    // 濃厚：語言要在規劃前知道（決定要不要拿掉點陣字）；用引擎自己的偵測
    const denseLang = dense && J.resolveLang ? J.resolveLang({ lang: 'auto', lyrics: usable.map((l) => l.text).join('\n'), title: (meta && meta.title) || '' }) : 'ja';
    let denseStyleKey = null;

    // 用「這句前段」判斷段落，不是句首那一瞬間：歌詞時間與模型切的段落邊界常差個零點幾秒，
    // 副歌第一句的句首偶爾會落在前一段（主歌）的尾巴上。取句首到下一句之間的中點，最多 1.5 秒。
    const lineProfile = usable.map((line, i) => {
      const next = usable[i + 1] ? usable[i + 1].time : line.time + 3000;
      const probe = line.time + Math.min(1500, Math.max(0, next - line.time) / 2);
      return profileAt(sections, probe / 1000);
    });
    // unify 靠空行切段：段落交界（SongFormer 的段落，不是 profile——主歌一和主歌二是不同段）前插一個空行
    const lineSection = usable.map((line, i) => {
      const next = usable[i + 1] ? usable[i + 1].time : line.time + 3000;
      return sectionIndexAt(sections, (line.time + Math.min(1500, Math.max(0, next - line.time) / 2)) / 1000);
    });
    const used = [...new Set(lineProfile)];
    const poolOfProfile = {};
    const cuts = [];
    const events = [];
    let base = null;

    for (const profileId of used) {
      const prof = profiles[profileId];
      const composition = prof.quietOnly ? 'quiet' : mode === 'chaotic' ? 'chaotic' : 'normal';
      // 華麗以上：部件池往上推一級（安靜段用標準池、標準用狂放池）
      const poolTier = F ? FLAIR_TIER[flair][composition] : composition;
      const basePool = extended ? EXTENDED_POOLS[poolTier] : COMPONENT_POOLS[poolTier];
      let components = dense ? denseComponents(basePool, poolTier, optinRows, sides) : withOptin(basePool, poolTier, optinRows, sides);
      const fctx = { flashy, flair, placement: placement(), sides, horror: !!(optin & OPTIN_HORROR), dense, quiet: !!prof.quietOnly, optin: optinRows };
      if (F) components = flairComponents(components, flair, sides, !!prof.quietOnly, fctx);
      // 兩側模式下安靜清單跟輕量清單的交集只剩少數幾個，不夠時退回全部輕量版面（動作仍只用 calm 部品）
      const quietPool = quietLayouts.filter((k) => safe.has(k));
      let layoutPool = F ? [...safe].filter((k) => !(prof.quietOnly && busy.has(k)))
        : prof.quietOnly && quietPool.length >= 3 ? quietPool : [...safe];
      let profStyle = style;
      if (dense) {
        const dl = denseLayouts(optin, sides, !!prof.quietOnly, new Set(prof.quietOnly && quietPool.length >= 3 ? quietPool : [...safe]));
        layoutPool = dl.pool;
        const horrorKeys = new Set(dl.horror);
        for (const [g, rows] of Object.entries(OPTIN_PARTS)) for (const [k, needs] of rows) if (needs & OPTIN_HORROR) horrorKeys.add(k);
        const ds = denseStyle(seed, denseLang, Object.assign({ layout: layoutPool, horror: horrorKeys }, components));
        if (ds) {
          profStyle = ds.id;
          denseStyleKey = ds.key;
          if (horrorPaletteOn()) ({ fg, accent } = horrorColors(ds.scheme));
        }
      }
      // 聲嶼原創部件：加進搭配池並調高抽中權重（lyric-template-jizura-original.js）
      if (original) ({ components, layoutPool, style: profStyle } = original.augment({ components, layoutPool, composition: poolTier, quiet: !!prof.quietOnly, sides, hasWords, style: profStyle, allowLarge: F }));
      // 華麗以上：原創、キネティック／文字PV系、跟拍部件加權
      // 全畫面＝歌詞當主秀：原創裡「貼邊讓開主播」的直播側欄構圖不用（字會縮在畫面邊上）
      if (F && !sides) layoutPool = layoutPool.filter((k) => !FLAIR_FULL_SKIP_LAYOUTS.includes(k));
      if (F && !flashy) layoutPool = layoutPool.filter((k) => !FLAIR_FLICKER_LAYOUTS.includes(k));
      if (F) profStyle = flairStyle(profStyle, Object.assign({ layout: layoutPool }, components), flair);
      // 華麗的全畫面：蓋住畫面的大板版面（COVER_LAYOUTS）偏好高潮段，其他段權重 ×0.5（全開不限）
      if (flair === 'ornate' && !sides && profileId !== 'loud') profStyle = coverBias(profStyle, layoutPool, COVER_DAMP);
      poolOfProfile[profileId] = layoutPool;
      const lrc = usable.map((line, i) => {
        // 高潮段落的第一句＝衝擊句（引擎會給大字、閃爍與震動）
        const impact = prof.impactFirst && lineProfile[i] === profileId && (i === 0 || lineProfile[i - 1] !== profileId);
        const gap = i > 0 && lineSection[i] !== lineSection[i - 1] ? '\n' : '';
        return gap + lrcTime(line.time) + line.text + (impact ? '!' : '');
      }).join('\n');

      const project = Object.assign(J.defaultProject(), {
        lyrics: lrc,
        title: (meta && meta.title) || '',
        artist: (meta && meta.artist) || '',
        style: profStyle,
        seed,
        extra: true,
        wa: true,
        lang: 'auto',
        aspect,
        unify: true,
        unifyOptions: F ? (prof.quietOnly ? FLAIR_UNIFY.quiet : FLAIR_UNIFY.loud) : COMPOSITION_OPTIONS[composition],
        typeset: true,
        centerFree: sides,
        centerDir: 'lr',
        // 上游的部件組開關：ホラー一律關（直播疊加不用恐怖風）；文字PV系／キネティック／追加分2 只在擴充時開。
        // 標準模式下這些部件本來就不在 enabled 清單裡，明確關掉只是讓意圖清楚、不受上游預設值變動影響。
        // 自選部件可能來自這些部件組，有開任何自選就打開對應組；實際用哪些仍只看下面的 enabled 清單。
        typo: extended || !!optin, kinetic: extended || !!optin, horror: !!(optin & OPTIN_HORROR), extra2: extended || !!optin,
        colors: { enabled: true, lockSchemes: true, bg: '#101014', fg, accentOn: true, accent },
      });
      const profFx = F && mode !== 'calm' ? Object.assign({}, prof.fx, FLAIR_FXP[flair][profileId]) : prof.fx;
      project.fx = Object.assign(J.defaultProject().fx, profFx, {
        koma: koma ? (prof.fx.koma || 12) : SMOOTH_KOMA,
        onTwos: koma && !!prof.fx.koma,
        motion: Math.min(1, profFx.motion * scale),
        glitch: Math.min(1, profFx.glitch * scale),
        decor: Math.min(1, profFx.decor * scale),
        hud: 'off',
        flash: false,     // 全畫面閃白＝鐵則 #11 的全螢幕遮罩（例外見下一行）
        bgSwitch: 0,      // 不切 scheme：見檔頭「文字色」
      });
      // 例外：使用者打開「閃爍類效果」、華麗以上的置中、非安靜段才開引擎的 flash（透明疊加時引擎只閃在字上）
      if (F && !prof.quietOnly && flashAllowed('event', fctx).includes('flash')) project.fx.flash = true;
      const componentPool = (group) => Object.fromEntries(J.order(group).map((k) => [k, components[group].includes(k)]));
      noteMissing(components, layoutPool);
      project.enabled = {
        enter: componentPool('enter'), exit: componentPool('exit'), hold: componentPool('hold'),
        treat: componentPool('treat'), cam: componentPool('cam'), fx: componentPool('fx'), decor: componentPool('decor'),
        layout: Object.fromEntries(J.order('layout').map((k) => [k, layoutPool.includes(k)])),
        bg: Object.fromEntries(J.order('bg').map((k) => [k, k === 'none'])),
        trans: Object.fromEntries(J.order('trans').map((k) => [k, false])),
      };
      // 華麗以上的全畫面：只動到字的轉場；全開的非安靜段再加整片掃過的板（都不閃）
      if (F && !sides) {
        const tr = TRANS_TEXT.concat(flair === 'full' && !prof.quietOnly ? TRANS_PANEL.concat(flashAllowed('trans', fctx))
          .concat(PT.RELEASE.trans.filter(([, needs]) => (needs & optinRows) === needs).map(([k]) => k)) : []);
        project.enabled.trans = Object.fromEntries(J.order('trans').map((k) => [k, tr.includes(k)]));
      }

      const p = J.plan(project, null);
      if (!base) base = p;
      const fx = p.fx;
      for (const c of p.cuts) {
        // 歌詞 cut 看它那一句的段落；片頭歌名卡與間奏卡看 cut 開始時間
        const owner = c.line >= 0 && c.layout !== 'interlude' ? lineProfile[c.line] : profileAt(sections, c.start + 0.5);
        if (owner !== profileId) continue;
        // 片頭／間奏卡由上游直接指定動作，也要遵守相同預算，避免繞過 enabled 使用模糊／碎裂。
        if (c.line < 0 || c.layout === 'interlude') {
          for (const [group, fallback] of [['enter', 'fadeStagger'], ['exit', 'wipe'], ['hold', 'still'], ['cam', 'push'], ['treat', 'none']]) {
            if (!components[group].includes(c[group])) {
              c[group] = fallback;
              if (group === 'cam') c.camP = {};
              if (group === 'treat') c.treatP = {};
            }
          }
          c.inDur = Math.min(c.inDur || 0.3, c.dur * 0.45);
          c.outDur = Math.min(c.outDur || 0, c.dur * 0.35);
        }
        c.fx = fx;
        if (typography) c.weightGrow = false;
        // 色偏殘影會把整組文字再畫兩次；只留給非安靜段落的狂放全畫面模式。
        // 華麗：全畫面的非安靜段；全開：全畫面全部、兩側的高潮段。
        c.__jzNoGhost = !F ? (sides || prof.quietOnly || mode !== 'chaotic')
          : sides ? (flair !== 'full' || profileId !== 'loud') : (flair === 'ornate' && !!prof.quietOnly);
        if (F) {
          // モーフ（字形滑到下一段）在軟體繪製 1080p 實測一幀 200–950ms（逐字濾鏡），華麗以上不畫。
          // 規劃器替モーフ把這一段的進場設成 cut（直接切），直接拿掉會變成一連串「直接切」；改從這一組的進場池
          // 依 cut 的 seed 挑一個真的進場（決定性，前後景一致）。
          if (c.morph) {
            c.morph = null;
            const pool = components.enter.filter((k) => k !== 'cut' && J.ENTER[k]);
            if (c.enter === 'cut' && pool.length) {
              c.enter = pool[hashString(String(c.seed) + ':enter') % pool.length];
              const D = J.ENTER[c.enter];
              c.inDur = Math.min(D && D.dur ? D.dur : 0.35, c.dur * 0.4);
            }
          }
          c.__jzLoud = profileId === 'loud';
          if (!sides) addAuxDecor(c, flair, profileId);
          c.__jzPulse = FLAIR_PULSE[flair][profileId] || 0;
          if (c.companion) c.companion.__jzPulse = c.__jzPulse;
        }
        cuts.push(c);
      }
      for (const e of p.events) {
        if (profileAt(sections, e.t) !== profileId) continue;
        if (prof.quietOnly && !F && e.type !== 'chroma') continue;
        if (F && (e.type === 'flash' || e.type === 'invert') && !flashAllowed('event', fctx).concat(flashAllowed('fx', fctx)).includes(e.type)) continue; // 不閃白（閃爍類效果關著時）
        events.push(e);
      }
    }

    cuts.sort((a, b) => a.start - b.start);
    if (flair === 'ornate' && !sides) spaceCoverLayouts(cuts, lineProfile, poolOfProfile, seed, base);
    // 巨大字一家：watermarkKanji 不連著兩個 cut（第二個拿掉，兩側模式的另一半一起）
    let prevWm = false;
    for (const c of cuts) {
      const wm = (c.decor || []).some((d) => d.id === 'watermarkKanji');
      if (wm && prevWm) {
        c.decor = c.decor.filter((d) => d.id !== 'watermarkKanji');
        if (c.companion && typeof c.companion === 'object') c.companion.decor = c.decor;
        prevWm = false;
        continue;
      }
      prevWm = wm;
    }
    alignCutsToWords(cuts, events, usable);
    if (original) original.annotate(cuts, usable);
    // 華麗以上的兩側：間奏「自動」改用數拍格（中央的倒數會壓到主播；有節拍時一格一拍）
    applyInterludeMode(cuts, F && sides && interludeMode() === 'auto' && window.JizuraOriginal ? 'beats' : interludeMode());
    cuts.sort((a, b) => a.start - b.start);
    cuts.forEach((c, i) => { c.index = i; });
    events.sort((a, b) => a.t - b.t);
    const merged = Object.assign({}, base, { cuts, events, hud: false, beats: [], energy: null });
    if (dense) merged.__jzHorrorStyle = denseStyleKey;
    merged.__jzOffset = (cut) => cutOffset(merged, cut);
    if (F) Object.defineProperty(merged, '__jzFlair', { value: flair, enumerable: false, writable: true });
    if (F && flashy) {
      Object.defineProperty(merged, '__jzFlashy', { value: true, enumerable: false, writable: true });
      Object.defineProperty(merged, '__jzFlashes', { value: planFlashes(merged), enumerable: false, writable: true });
    }
    // 後景用：每句的段落／強度與 seed，背景段在需要時才排（planBackgrounds），不影響上面的 plan
    Object.defineProperty(merged, '__jzLines', { value: { usable, lineProfile, lineSection, seed, quietAll: mode === 'calm', dense, flair }, enumerable: false });
    return merged;
  }

  // ─── 後景：背景段的規劃 ───
  // 候選：BACK_BG 裡、引擎有載入、需要的開關都有開（濃厚時恐怖背景自動納入大面積）；安靜段只用 quiet 的。
  // 恐怖風關著時恐怖背景不進候選；濃厚時以恐怖背景為主（權重 ×DENSE_BOOST，不夠 BG_DENSE_MIN 個才補安靜的一般背景）。
  // released：2026-11-28 小修後放出的 5 個背景（PT.RELEASE.bg）只在擴充部件或華麗以上出現；標準部件＋內斂的後景跟以前一樣
  const RELEASED_BG = new Set(PT.RELEASE.bg.map((r) => r[0]));
  function backgroundPool(flags, quiet, dense, released) {
    const rows = BACK_BG.filter(([k, needs, q]) => J.BG[k] && (!quiet || q) && (released || !RELEASED_BG.has(k)));
    const ok = (needs, f) => (needs & f) === needs;
    if (dense) {
      const horror = rows.filter(([, needs]) => (needs & OPTIN_HORROR) && ok(needs, denseFlags(flags)));
      const filler = horror.length >= BG_DENSE_MIN ? [] : rows.filter(([, needs, q]) => !(needs & OPTIN_HORROR) && q && ok(needs, flags))
        .slice(0, BG_DENSE_MIN - horror.length);
      return horror.map(([k]) => [k, DENSE_BOOST]).concat(filler.map(([k]) => [k, DENSE_FILLER_W]));
    }
    return rows.filter(([, needs]) => ok(needs, flags)).map(([k]) => [k, 1]);
  }

  // ─── 上游的「巨大字」部件改用主角詞（跟「背後大字」同一套主角詞規則：部件包的 depthHero，斷詞在部件包裡呼叫；這支檔案不直接用斷詞模組）───
  // bigChar 原本取這句第一個非標點字、watermarkKanji 隨機取一個漢字；改成把 cut 的文字換成主角詞（1–2 個中日文字）再交給它們畫。
  // 沒有主角詞（英文、斷詞模組不在、主角詞太長）時照上游原本的選法。cut 的替身每個 cut 只建一次（上游用 cut 當 WeakMap 的鍵記時間）。
  const heroCuts = new WeakMap();
  function heroText(p, cut) {
    const pack = J.ES_PACK;
    if (!pack || typeof pack.depthHero !== 'function' || !cut) return null;
    const twin = cut.companion && typeof cut.companion === 'object' ? cut.companion : null;
    const text = twin ? String(cut.text || '') + String(twin.text || '') : String(cut.text || '');
    const info = p && p.__jzLines;
    const tl = info && cut.line >= 0 ? depthTimeline(info.usable[cut.line]) : null;
    let off = -1;
    if (tl) off = findSeq(tl.chars, canonChars(cut.text), 0);
    try { const h = pack.depthHero(cut, { text, timeline: tl, off, twinOff: -1, heroOnly: true }); return h && h.text ? h.text : null; } catch (e) { return null; }
  }
  function heroCut(p, cut, key) {
    let m = heroCuts.get(cut);
    if (!m) { m = {}; heroCuts.set(cut, m); }
    if (m.v === undefined) {
      // 單字部件（bigChar、watermarkKanji）一律用主角詞的第一個字，兩個部件同一句會是同一個字
      const full = heroText(p, cut);
      const hero = full ? [...full][0] : null;
      m.v = hero ? Object.create(cut, { text: { value: hero, enumerable: true }, lineText: { value: hero, enumerable: true }, __jzHeroOf: { value: cut } }) : cut;
    }
    return m.v;
  }
  // ─── 太淡的後景裝飾：後景頁上跟背景圖形一樣走去底色＋增益 ───
  // 2026-11-28 第四輪：放出的後景裝飾裡有幾個在後景頁幾乎看不見（上游用接近底色的顏色、或很低的 alpha 畫，
  // 疊在直播畫面上等於沒有）。只在後景頁：先鋪 scheme 底色、畫裝飾，再用跟背景同一個去底色 shader 乘上增益，
  // 讓最濃的地方到 45–60% 左右（數字見 shots3/INDEX.txt）。這些裝飾只在擴充池，標準部件的畫面不變。
  const FAINT_DECOR_GAIN = { grid: 7.5, halftonePatch: 3.6, smoke: 2.3, starField: 2.1, rainStreaks: 1.8, bokeh: 1.7, seigaiha: 1.6, asanoha: 1.5, ruledLines: 1.3 };
  let faintCv = null;
  (function wrapFaintDecor() {
    for (const [k, gain] of Object.entries(FAINT_DECOR_GAIN)) {
      const D = J.DECOR[k];
      if (!D || D.__jzFaint) continue;
      const draw = D.draw;
      D.draw = function (env, bb, P) {
        const ctx = env && env.ctx;
        if (!ctx || !ctx.canvas || layerRole() !== 'back' || c2a === false || !env.sc) return draw.call(this, env, bb, P);
        const dev = ctx.canvas;
        if (!faintCv) faintCv = document.createElement('canvas');
        if (faintCv.width !== dev.width || faintCv.height !== dev.height) { faintCv.width = dev.width; faintCv.height = dev.height; }
        const x = faintCv.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
        x.fillStyle = env.sc.bg; x.fillRect(0, 0, dev.width, dev.height);
        x.setTransform(ctx.getTransform()); x.globalAlpha = ctx.globalAlpha;
        // 引擎的 env 小工具（line、rect、circle…）綁死在原本的 ctx 上：用同一個 Renderer 重建一份綁在暫存畫布的 env，
        // 再把狀態欄位（時間、進退場、zone…）照抄過去
        if (!renderer || typeof renderer.makeEnv !== 'function' || !env.plan) return draw.call(this, env, bb, P);
        const fenv = renderer.makeEnv(x, env.plan, env.cut, env.sc, { pass: env.pass, t: env.t, lt: env.lt, ltb: env.ltb, step: env.step, scale: env.scale });
        for (const key of Object.keys(env)) if (key !== 'ctx' && typeof env[key] !== 'function') fenv[key] = env[key];
        let r;
        try { r = draw.call(this, fenv, bb, P); } catch (e) { return draw.call(this, env, bb, P); }
        const img = colorToAlpha(faintCv, env.sc.bg, gain);
        if (!img) return draw.call(this, env, bb, P);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(img, 0, 0, dev.width, dev.height);
        ctx.restore();
        return r;
      };
      D.__jzFaint = true;
    }
  }());

  (function wrapHeroParts() {
    const D = J.DECOR.watermarkKanji;
    if (!D || D.__jzHero) return;
    const draw = D.draw;
    D.draw = function (env, bb, P) {
      const cut = env && env.cut;
      if (!cut || cut.line < 0) return draw.call(this, env, bb, P);
      const hc = heroCut(env.plan, cut, 'watermarkKanji');
      return draw.call(this, hc === cut ? env : Object.assign({}, env, { cut: hc }), bb, P);
    };
    D.__jzHero = true;
  }());

  function planBackgrounds(p) {
    const info = p && p.__jzLines;
    if (!info || !info.usable.length) return [];
    const { usable, lineProfile, lineSection, seed, quietAll, dense, flair } = info;
    const F = flair && flair !== 'restrained';
    const flags = optinFlags() | (F ? OPTIN_LARGE : 0) | (flair === 'full' ? OPTIN_HEAVY : 0);
    const perLine = bgSwitchMode() === 'line';
    const groups = [];
    const cuts = p.cuts;
    if (perLine) {
      // 換景「每一句」：一句一段；這句在畫面上不到 BG_LINE_MIN 秒（到下一句開始）就併進上一段，背景不會一直閃換
      const lineEnd = (li) => (li + 1 < usable.length ? usable[li + 1].time / 1000 : Math.max(usable[li].time / 1000 + 4, ...cuts.filter((c) => c.line === li).map((c) => c.end)));
      for (let li = 0; li < usable.length; li++) {
        const short = lineEnd(li) - usable[li].time / 1000 < BG_LINE_MIN;
        if (short && groups.length) groups[groups.length - 1][1] = li;
        else groups.push([li, li]);
      }
    } else {
      // 換景「跟著段落」：段落交界一定換；同一段太長就平均切成每段不超過 BG_BLOCK_LINES 句（段落來自 profileAt／sectionIndexAt 那條路）
      let i = 0;
      while (i < usable.length) {
        let j = i;
        while (j + 1 < usable.length && lineSection[j + 1] === lineSection[i]) j++;
        const n = j - i + 1, parts = Math.ceil(n / BG_BLOCK_LINES);
        for (let k = 0; k < parts; k++) groups.push([i + Math.floor(n * k / parts), i + Math.floor(n * (k + 1) / parts) - 1]);
        i = j + 1;
      }
    }
    // 巨大字一家（背後大字、watermarkKanji、bigChar）不同時、不前後相連：有 watermarkKanji 的句子前後一句不放 bigChar
    const wmLines = new Set();
    for (const c of cuts) if (c.line >= 0 && (c.decor || []).some((d) => d.id === 'watermarkKanji')) { wmLines.add(c.line - 1); wmLines.add(c.line); wmLines.add(c.line + 1); }
    const first = cuts.length ? cuts[0].start : usable[0].time / 1000;
    const last = cuts.length ? Math.max(...cuts.map((c) => c.end)) : usable[usable.length - 1].time / 1000 + 4;
    const blocks = [];
    const recent = [];
    groups.forEach(([a, b], gi) => {
      const t0 = gi === 0 ? Math.max(0, Math.min(first, usable[a].time / 1000)) : usable[a].time / 1000;
      const profile = quietAll ? 'quiet' : lineProfile[a];
      const quiet = quietAll || PROFILES[profile].quietOnly;
      const rng = J.rng(hashString(seed + (perLine ? ':bgl:' : ':bg:') + gi));
      let key = 'none';
      // 每一句換景時不抽「空白」：忙碌的句子之間突然整片沒背景，看起來像沒載入（跟著段落照舊有機會空白）
      const noneRoll = rng.chance((F ? BG_NONE_CHANCE_FLAIR : BG_NONE_CHANCE)[profile] ?? 0.2);
      if (perLine || !noneRoll) {
        const bigBlocked = blocks.length && blocks[blocks.length - 1].key === 'bigChar' || [...Array(b - a + 1).keys()].some((d) => wmLines.has(a + d));
        // 每一句換的時候最近 BG_LINE_RECENT 個用過的直接不抽（池子太小時退回降權）
        const pool = backgroundPool(flags, quiet, dense, F || partsMode() === 'extended').filter(([k]) => !(k === 'bigChar' && bigBlocked));
        const fresh = perLine ? pool.filter(([k]) => !recent.includes(k)) : pool;
        const cands = (fresh.length >= 3 ? fresh : pool)
          .map(([k, w]) => [k, w * (J.BG[k].w ?? 1) * (recent.includes(k) ? 0.15 : 1)]);
        if (cands.length) key = rng.wpick(cands);
      }
      const anchor = cuts.find((c) => c.line >= a && c.line <= b && c.layout !== 'interlude') || cuts[0] || null;
      let P = {};
      if (key !== 'none' && J.BG[key].plan) { try { P = J.BG[key].plan(rng, p.style) || {}; } catch (e) { P = {}; } }
      blocks.push({ key, P, t0, t1: 0, anchor, lines: [a, b], fade: perLine ? BG_FADE_LINE : BG_FADE });
      recent.push(key); if (recent.length > (perLine ? BG_LINE_RECENT : 2)) recent.shift();
    });
    for (let k = 0; k < blocks.length; k++) blocks[k].t1 = k + 1 < blocks.length ? blocks[k + 1].t0 : last + 0.5;
    return blocks;
  }

  // 這一刻要畫的背景（最多兩個：段落交界前後 BG_FADE 秒交叉淡化；歌曲頭尾淡入淡出）
  function backgroundsAt(blocks, t) {
    const out = [];
    const bi = blocks.findIndex((b) => t >= b.t0 && t < b.t1);
    if (bi < 0) return out;
    const b = blocks[bi], prev = blocks[bi - 1];
    const fade = b.fade || BG_FADE;
    const fin = J.clamp((t - b.t0) / fade);
    const fout = bi === blocks.length - 1 ? J.clamp((b.t1 - t) / fade) : 1;
    if (b.key !== 'none') out.push({ block: b, alpha: (prev || bi === 0 ? fin : 1) * fout });
    if (prev && prev.key !== 'none' && fin < 1) out.push({ block: prev, alpha: 1 - fin, ending: true });
    return out.filter((x) => x.alpha > 0.002);
  }

  // ─── 後景：去底色（color to alpha，WebGL）───
  // 輸入是「鋪滿底色 bg 再畫背景」的不透明畫布；每個像素算它離底色多遠（各色版取最大，往亮、往暗分開算），
  // 那就是不透明度，顏色再除回去。疊回 bg 時跟原圖一樣；疊在別的畫面上就是同色調的半透明薄層。
  const C2A_FS = 'precision mediump float;uniform sampler2D u_tex;uniform vec3 u_bg;uniform float u_gain;uniform vec3 u_tint;uniform float u_tintK;uniform float u_cap;varying vec2 v_uv;'
    + 'void main(){vec3 c=texture2D(u_tex,v_uv).rgb;vec3 d=c-u_bg;'
    + 'vec3 up=d/max(vec3(1.0)-u_bg,vec3(0.001));vec3 dn=-d/max(u_bg,vec3(0.001));vec3 a3=max(up,dn);'
    + 'float a=clamp(max(max(a3.r,a3.g),a3.b),0.0,1.0);'
    + 'vec3 col=a>0.002?clamp(u_bg+d/a,0.0,1.0):vec3(0.0);a=min(clamp(a*u_gain,0.0,1.0),u_cap);col=mix(col,u_tint,u_tintK);gl_FragColor=vec4(col*a,a);}';
  const C2A_VS = 'attribute vec2 a_p;varying vec2 v_uv;void main(){v_uv=vec2(a_p.x*0.5+0.5,0.5-a_p.y*0.5);gl_Position=vec4(a_p,0.0,1.0);}';
  let c2a = null; // { canvas, gl, tex, uBg } | false（不支援）
  function colorToAlpha(src, bgHex, gain = 1, look = null) {
    if (c2a === false) return null;
    if (!c2a) {
      try {
        const cv = document.createElement('canvas');
        const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
        if (!gl) throw new Error('no webgl');
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, C2A_VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, C2A_FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a_p');
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
        c2a = { canvas: cv, gl, uBg: gl.getUniformLocation(prog, 'u_bg'), uGain: gl.getUniformLocation(prog, 'u_gain'), uTint: gl.getUniformLocation(prog, 'u_tint'), uTintK: gl.getUniformLocation(prog, 'u_tintK'), uCap: gl.getUniformLocation(prog, 'u_cap') };
      } catch (e) {
        console.warn('[文字PV] 後景去底色無法使用 WebGL，背景改直接畫在透明底上:', e && e.message);
        c2a = false;
        return null;
      }
    }
    const { canvas: cv, gl, uBg } = c2a;
    if (gl.isContextLost && gl.isContextLost()) { c2a = null; return null; }
    if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; }
    gl.viewport(0, 0, cv.width, cv.height);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const n = parseInt(String(bgHex).slice(1), 16);
    gl.uniform3f(uBg, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    gl.uniform1f(c2a.uGain, gain);
    const tn = look && look.tint ? parseInt(String(look.tint).slice(1), 16) : 0;
    gl.uniform3f(c2a.uTint, ((tn >> 16) & 255) / 255, ((tn >> 8) & 255) / 255, (tn & 255) / 255);
    gl.uniform1f(c2a.uTintK, look && look.tint ? 1 : 0);
    gl.uniform1f(c2a.uCap, look && look.cap ? look.cap : 1);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return cv;
  }

  // 把這一刻的背景畫到 ctx 的「既有內容下面」（destination-over）。背景用的時間從背景段開始算，
  // 所以跨 cut 不會跳；鏡頭不套（跟引擎一樣）。opts.plainAlpha：不做去底色（稽核比對用）。
  // 背景圖形是大片、柔和的底紋，用半解析度畫再放大（繪製＋去底色的成本約 1/4；後景頁的負擔主要在這裡）
  const BG_RES = 0.5;
  let bgCv = null;
  function drawBackgrounds(ctx, p, t, scale, opts = {}) {
    const blocks = p.__jzBgBlocks;
    if (!blocks || !blocks.length) return 0;
    const items = backgroundsAt(blocks, t);
    if (!items.length) return 0;
    const sc = p.style.schemes[0];
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    const res = opts.fullRes ? 1 : BG_RES;
    const bw = Math.max(2, Math.round(cw * res)), bh = Math.max(2, Math.round(ch * res));
    if (!bgCv) bgCv = document.createElement('canvas');
    if (bgCv.width !== bw || bgCv.height !== bh) { bgCv.width = bw; bgCv.height = bh; }
    const bx = bgCv.getContext('2d');
    const stepDur = J.stepDur(p.fx, p.fps);
    const clock = J.komaOf(p.fx) > 0 ? stepDur : 1 / 24;
    const tq = Math.floor(t / stepDur + 1e-6) * stepDur;
    let drawn = 0;
    for (const { block, alpha } of items) {
      const D = J.BG[block.key];
      if (!D) continue;
      const useC2A = !opts.plainAlpha && c2a !== false;
      bx.setTransform(1, 0, 0, 1, 0, 0); bx.globalAlpha = 1; bx.globalCompositeOperation = 'source-over'; bx.filter = 'none';
      if (useC2A) { bx.fillStyle = sc.bg; bx.fillRect(0, 0, bw, bh); } else bx.clearRect(0, 0, bw, bh);
      bx.setTransform(scale * bw / cw, 0, 0, scale * bh / ch, 0, 0);
      const lt = Math.max(0, tq - block.t0);
      const audio = audioFor(p);
      // 讀歌詞的背景跟著正在唱的這一句（片頭卡、間奏卡時沿用背景段的第一句）
      const cur = TEXT_BG.includes(block.key) ? J.cutAt(p, t) : null;
      const anchor = cur && cur.line >= 0 && cur.layout !== 'interlude' ? (block.key === 'bigChar' ? heroCut(p, cur, block.key) : cur) : block.anchor;
      const env = renderer.makeEnv(bx, p, anchor, sc, { pass: 'main', t: tq, lt, ltb: lt, step: Math.floor(tq / clock + 1e-6), scale,
        allowFilter: renderer.filterOK && !opts.fast, energy: energyAt(audio, t), beat: beatInfoAt(audio && audio.beats, tq), bgOnly: true });
      env.pIn = 1; env.pOut = 0;
      bx.save();
      try { D.draw(env, block.P || {}); } catch (e) { console.warn('[文字PV] 背景繪製失敗:', block.key, e); }
      bx.restore();
      const lively = (p.__jzLines && p.__jzLines.flair && p.__jzLines.flair !== 'restrained') || partsMode() === 'extended';
      let gain = BG_GAIN[block.key] || (lively ? audioGain(block.key, env) : 1), look = null;
      if (block.key === 'bigChar') {
        const L = bigCharLook();
        gain = L.gain;
        // 強調色：跟背後大字外框同一條規則（強調色跟底色對比 ≥1.8 才用，不然用字色）
        if (L.tint) look = { tint: J.contrast(sc.accent || sc.fg || '#ffffff', sc.bg) >= 1.8 && sc.accent ? sc.accent : (sc.fg || '#ffffff'), cap: L.cap };
      }
      const img = useC2A ? colorToAlpha(bgCv, sc.bg, gain, look) : bgCv;
      // WebGL 剛好不能用（第一次初始化失敗、context 遺失）：整批重畫一次（失敗就改成直接畫在透明底上）
      if (!img) { if (!opts.retried) return drawBackgrounds(ctx, p, t, scale, Object.assign({}, opts, { retried: true })); continue; }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-over';
      ctx.globalAlpha = alpha * (opts.alpha == null ? 1 : opts.alpha);
      ctx.drawImage(img, 0, 0, cw, ch);
      ctx.restore();
      drawn++;
    }
    return drawn;
  }

  // 間奏畫面（面板「間奏畫面」）：引擎在歌詞空檔超過 1.3 秒時自動插入間奏卡，版面參數隨機抽
  // counter（正中央一個高度 36% 的倒數數字＋三個同心圓）或 rings（只有同心圓）。
  //   auto＝照引擎（預設，跟以前一模一樣）；rings＝倒數一律換成只有圓環；off＝整張間奏卡拿掉（空檔畫面全空）；
  //   beats＝數拍格（聲嶼原創 esBeatGrid：一排小方格逐格填滿，全畫面在下緣、兩側模式拆在左右帶，不畫在中央）。
  // 片頭歌名卡（layout 'title'）不受影響。引擎檔不改，規劃完在轉接層處理。
  function applyInterludeMode(cuts, mode) {
    if (mode === 'auto') return;
    for (let i = cuts.length - 1; i >= 0; i--) {
      const c = cuts[i];
      if (c.layout !== 'interlude') continue;
      if (mode === 'off') cuts.splice(i, 1);
      else if (mode === 'beats' && window.JizuraOriginal) window.JizuraOriginal.toBeatGrid(c, 0);
      else if (c.params && c.params.variant === 'counter') c.params = Object.assign({}, c.params, { variant: 'rings' });
    }
  }

  function currentPlanKey(lines, meta) {
    const secs = meta && Array.isArray(meta.sections) ? meta.sections.length + ':' + (meta.sections[0] ? meta.sections[0].label : '') : '-';
    return [
      lines.length, lines[0] ? lines[0].time : 0, lines.length ? lines[lines.length - 1].time : 0,
      meta ? meta.id : '', meta ? meta.jizuraSalt || 0 : 0, secs, placement(), backCenter() ? backSeedMode() : '', flairLevel(), flashyOn(), motionMode(), partsMode(), optinFlags(), horrorLevel(), horrorPaletteOn(), interludeMode(), !!originalParts(),
      document.body.dataset.lyricIntensity || '',
      cssVar('--lyric-color', ''), cssVar('--lyric-color-active', ''), JSON.stringify(typography),
    ].join('|');
  }

  // 每幀都會進來：歌詞陣列、歌曲資訊物件都沒換、設定也沒動時直接用現成的 plan，
  // 不重算 key（key 要串整首歌詞、讀 computed style，60fps 下不便宜）。
  let lastLinesRef = null;
  let lastMetaRef = null;
  let settingsDirty = true;

  function ensurePlan(tctx) {
    const lines = tctx && tctx.getLyrics ? tctx.getLyrics() : [];
    const meta = tctx && tctx.getTrackMeta ? tctx.getTrackMeta() : null;
    if (lines === lastLinesRef && meta === lastMetaRef && !settingsDirty) return plan;
    lastLinesRef = lines; lastMetaRef = meta; settingsDirty = false;
    syncTypography();
    const key = currentPlanKey(lines, meta) + '|' + (lines.length ? hashString(lines.map((l) => l.text).join('\n')) : 0);
    if (key === planKey) return plan;
    planKey = key;
    lastStepKey = '';
    try {
      plan = lines.length ? buildPlan(lines, meta) : null;
    } catch (e) {
      console.warn('[文字PV] 規劃失敗:', e);
      plan = null;
    }
    scheduleMeasure(plan);
    // 書體走 Google Fonts，只載入這首歌用到的字、這份 plan 實際用到的字型（不是整個字型目錄）；
    // 載完重畫一次（載入前會先用系統字頂著）
    if (plan) {
      const text = lines.map((l) => l.text).join('') + ((meta && meta.title) || '') + '0123456789';
      if (fontsReadyFor !== planKey) {
        const forKey = planKey;
        const keys = typeof J.fontsOfPlan === 'function' ? J.fontsOfPlan(plan) : null;
        J.ensureFonts(text, keys).then(() => {
          if (planKey !== forKey) return;
          fontsReadyFor = forKey; lastStepKey = '';
          // 系統字頂著時量的偏左／偏右位移作廢、照真正的字型重量：前景頁與後景頁字型載完的時間不同，不重量的話兩頁會各自留著不同的位移
          if (plan && sideSign()) { for (const c of plan.cuts) { delete c.__jzDx; if (c.companion && typeof c.companion === 'object') delete c.companion.__jzDx; } scheduleMeasure(plan); }
        }).catch(() => {});
      }
    }
    return plan;
  }

  // 華麗以上：有節拍資料就掛上（不重新規劃）；每幀只做一次 Map 查詢
  // 後景頁（後景層開著時）不論華麗度都取：背景圖形與後景字用（sideAudio，不掛到 plan，見 audioFor）。
  // 取用是惰性的：第一次真的要畫這首歌時才發 /beatmap/:id，同一首只取一次（伺服器那邊第一次要解碼分析、之後讀快取）。
  function syncAudio(p, tctx) {
    const side = layerRole() === 'back' && backLayerOn();
    if (!p || (!p.__jzFlair && !side)) return;
    const meta = tctx && tctx.getTrackMeta ? tctx.getTrackMeta() : null;
    const entry = requestAudio(meta);
    const data = entry && entry.status === 'ok' ? entry.data : null;
    if (side && sideAudio !== data) { sideAudio = data; lastStepKey = ''; }
    if (!p.__jzFlair) return;
    if (p.__jzAudio !== data && (data || p.__jzAudio)) { attachAudio(p, data); lastStepKey = ''; }
    else if (p.__jzAudio === undefined) p.__jzAudio = null;
  }

  // ─── 版位與繪製 ───

  function layoutCanvas() {
    if (!canvas || !rootEl) return;
    const vw = rootEl.clientWidth || window.innerWidth || 1920;
    const vh = rootEl.clientHeight || window.innerHeight || 1080;
    const mode = placement();
    // 畫布一律全畫面 16:9（偏左／偏右靠 cutOffset 移動內容，不縮畫布）
    const padX = Math.max(0, parseFloat(cssVar('--lyric-padding-x', '0')) || 0);
    const padY = Math.max(0, parseFloat(cssVar('--lyric-padding-y', '0')) || 0);
    const maxWidth = Math.max(1, Math.min(100, parseFloat(cssVar('--lyric-max-width', '100')) || 100));
    const w = Math.max(2, Math.min(vw - 2 * padX, vw * maxWidth / 100, (vh - 2 * padY) * 16 / 9));
    const h = w * 9 / 16;
    const base = { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
    layerBase = base;
    // 前景頁：畫布擺在前景矩形（下半、大小）；後景頁畫布維持原本的矩形，內容在 draw() 裡搬
    const back = layerRole() === 'back';
    const r = back ? base : frontViewport(base);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.left = `${r.x}px`;
    canvas.style.top = `${r.y}px`;
    canvas.style.width = `${r.w}px`;
    canvas.style.height = `${r.h}px`;
    setFeatherMask(canvas, back ? null : featherSides(r, base));
    const pw = Math.max(2, Math.round(r.w * dpr));
    const ph = Math.max(2, Math.round(r.h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    rootEl.dataset.placement = mode;
    lastStepKey = '';
  }

  // 前景畫布落在畫面內的邊用 CSS 遮罩淡出；四邊都貼齊畫面就不加遮罩（跟以前一樣）
  function setFeatherMask(el, sides) {
    if (!el || !el.style) return;
    const on = !!(sides && (sides.l || sides.r || sides.t || sides.b));
    if (!on && !el.__jzMask) return;
    const f = Math.round(FEATHER * 100);
    const value = on ? [
      `linear-gradient(to right, ${sides.l ? 'transparent' : '#000'} 0%, #000 ${sides.l ? f : 0}%, #000 ${sides.r ? 100 - f : 100}%, ${sides.r ? 'transparent' : '#000'} 100%)`,
      `linear-gradient(to bottom, ${sides.t ? 'transparent' : '#000'} 0%, #000 ${sides.t ? f : 0}%, #000 ${sides.b ? 100 - f : 100}%, ${sides.b ? 'transparent' : '#000'} 100%)`,
    ].join(', ') : '';
    el.__jzMask = on;
    el.style.webkitMaskImage = value; el.style.maskImage = value;
    el.style.webkitMaskComposite = on ? 'source-in' : ''; el.style.maskComposite = on ? 'intersect' : '';
  }

  // 後景頁：背景段只在後景頁（與除錯）才排，前景頁完全不碰
  function ensureBackgrounds(p) {
    if (!p) return null;
    const key = String(optinFlags()) + horrorLevel() + bgSwitchMode() + partsMode();
    if (p.__jzBgBlocks && p.__jzBgKey === key) return p.__jzBgBlocks;
    p.__jzBgKey = key;
    try { p.__jzBgBlocks = planBackgrounds(p); } catch (e) { console.warn('[文字PV] 背景規劃失敗:', e); p.__jzBgBlocks = []; }
    return p.__jzBgBlocks;
  }

  // 後景頁的畫布不整張跟著歌詞位移（display.css：body.display-layer-back），背景圖形才鋪得滿；
  // 後景裝飾與後景字要跟前景字（前景畫布照樣整張位移）對齊，所以畫完它們之後在畫布裡挪同樣的距離。
  // 位移是 CSS 像素（--lyric-offset-x／y），換成畫布像素；'copy' 會把挪出來的空位清成透明，背景接著墊在下面。
  function lyricOffsetPx() {
    try {
      const cs = getComputedStyle(document.documentElement);
      const x = parseFloat(cs.getPropertyValue('--lyric-offset-x')) || 0;
      const y = parseFloat(cs.getPropertyValue('--lyric-offset-y')) || 0;
      const k = canvas && canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
      return { x: Math.round(x * k), y: Math.round(y * k) };
    } catch (_) { return { x: 0, y: 0 }; }
  }
  function shiftByLyricOffset(ctx) {
    const o = lyricOffsetPx();
    if (!o.x && !o.y) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none';
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(ctx.canvas, o.x, o.y);
    ctx.restore();
  }

  function draw(timeMs, tctx, force) {
    if (!ctx2d) return;
    const back = layerRole() === 'back';
    // 後景頁、但沒開「使用後景層」：整頁透明，不規劃也不畫
    if (back && !backLayerOn()) { if (lastStepKey !== 'off') { ctx2d.clearRect(0, 0, canvas.width, canvas.height); lastStepKey = 'off'; } return; }
    const p = ensurePlan(tctx);
    if (!p) { ctx2d.clearRect(0, 0, canvas.width, canvas.height); lastStepKey = ''; return; }
    syncAudio(p, tctx);
    // 後景頁：收得到前景頁廣播的時間就跟它走（見「兩個 OBS 來源的對時」），收不到照自己的時鐘
    const followT = back && backLayerOn() ? followedTime(tctx) : null;
    const t = Math.max(0, followT != null ? followT : timeMs / 1000);
    if (!back && backLayerOn()) broadcastClock(t, tctx);
    const cut = J.cutAt(p, t);
    avatarNow = avatarZone(p.W, p.H);
    // 每個 cut 用自己段落的 fx（動作強度、コマ打ち…）；renderer 從 plan.fx 讀
    if (cut && cut.fx) p.fx = cut.fx;
    // コマ打ち（12 張/秒）時同一格內畫面不變，不必每個 60fps 幀都重畫——OBS 裡省 GPU
    const stepDur = J.stepDur(p.fx, p.fps);
    // 前景頁：設定開著、後景方案是 depth 且有後景頁在畫 → 只畫前景（後景裝飾交給後景頁）；否則跟以前一樣單層
    const center = back && backMode() === 'center';
    const split = frontSplit();
    // 後景字：只有後景頁真的在畫（而且看得見）時才用；這個 cut 沒排到就完全不跑（文字PV 置中不畫後景字）
    const depthRec = ((back && !center) || split) && cut ? (depthMap(p) || new Map()).get(cut) || null : null;
    const stepKey = `${cut ? cut.index : -1}:${Math.floor(t / stepDur + 1e-6)}:${canvas.width}${split ? ':f' : ''}`;
    if (!force && stepKey === lastStepKey && J.komaOf(p.fx) > 0 && !PROBE_ON) return;
    lastStepKey = stepKey;
    const drawWall = Date.now(); // 這一幀取用時間點的牆鐘（除錯對時用；繪製本身要花的時間不算進去）
    try {
      // 兩側、安靜段與標準模式維持單次文字繪製；狂放全畫面的非安靜段才使用色偏殘影。
      // 轉場與モーフ只在華麗以上的全畫面畫（兩側會把字移過中央）
      const opt = { scale: canvas.width / p.W, transparent: true, noHud: true, noTrans: !(p.__jzFlair && !p.centerFree),
        noGhost: !!p.centerFree || !!(cut && cut.__jzNoGhost) };
      if (center) {
        // 後景頁「文字PV 置中」：整份文字PV（歌詞＋全部裝飾＋畫面特效）照單層畫法畫，背景圖形墊在最下面。
        // 後景濃淡只壓背景圖形（歌詞與裝飾畫在同一次，分不開；歌詞也不該被壓淡）
        // 歌詞位置微調（--lyric-offset）是給前景歌詞讓開角色用的，置中的文字PV 不跟著挪
        ensureBackgrounds(p);
        renderer.frame(ctx2d, p, t, opt);
        const v = backViewportPx(true);
        if (v) fitCanvasTo(ctx2d, v);
        drawBackgrounds(ctx2d, p, t, opt.scale, { alpha: backOpacity() });
        if (canvas.style.opacity) canvas.style.opacity = '';
      } else if (back) {
        // 後景頁：後景裝飾＋背景圖形。畫面特效（post）只留給前景，大面積背景不跟著反相／切片。
        opt.layer = 'back';
        opt.noPost = true;
        ensureBackgrounds(p);
        renderer.frame(ctx2d, p, t, opt);
        // 後景濃淡只壓背景圖形與後景裝飾：先把後景裝飾乘上去、再畫後景字（部件自己的濃淡）、最後背景圖形墊在最下面
        const op = backOpacity();
        if (op < 0.999) dimCanvas(ctx2d, op);
        if (depthRec) drawDepth(ctx2d, p, t, opt.scale, cut, depthRec, 'back');
        // 前景用了下半或調了大小：後景裝飾與背後大字搬進同一個矩形，跟前景對齊
        const v = backViewportPx(false);
        if (v) fitCanvasTo(ctx2d, v);
        shiftByLyricOffset(ctx2d);
        drawBackgrounds(ctx2d, p, t, opt.scale, { alpha: op });
        if (canvas.style.opacity) canvas.style.opacity = '';
      } else {
        if (split) opt.layer = 'front';
        renderer.frame(ctx2d, p, t, opt);
        if (split && depthRec) drawDepth(ctx2d, p, t, opt.scale, cut, depthRec, 'front');
        // 踩拍閃光：整個畫布疊一層短暫的半透明白（只在前景頁；不畫圖形）
        const fv = p.__jzFlashy ? flashLevel(p, t) : 0;
        if (fv > 0.004) {
          ctx2d.save(); ctx2d.setTransform(1, 0, 0, 1, 0, 0); ctx2d.globalCompositeOperation = 'source-over';
          ctx2d.globalAlpha = 1; ctx2d.fillStyle = `rgba(${FLASHY_COLOR},${(fv * FLASHY_ALPHA[p.__jzFlair]).toFixed(3)})`;
          ctx2d.fillRect(0, 0, canvas.width, canvas.height); ctx2d.restore();
        }
      }
      if (PROBE_ON) drawProbe(ctx2d, t, back);
    } catch (e) {
      console.warn('[文字PV] 繪製失敗:', e);
    }
    lastDrawn = cut;
    lastDrawnT = t;
    lastDrawnWall = drawWall;
  }

  LyricTemplates.register({
    id: 'jizura',
    label: '文字PV',
    settings: [
      { type: 'bool01', key: 'jizuraTypography', target: 'data:jizuraTypography', default: false },
      { type: 'enum', key: 'jizuraPlacement', target: 'data:jizuraPlacement', values: ['sides', 'full', 'bottom'], default: 'sides' },
      { type: 'enum', key: 'jizuraMotion', target: 'data:jizuraMotion', values: ['smooth', 'koma'], default: 'smooth' },
      { type: 'enum', key: 'jizuraParts', target: 'data:jizuraParts', values: ['base', 'extended'], default: 'base' },
      { type: 'bool01', key: 'jizuraHeavy', target: 'data:jizuraHeavy', default: false },
      { type: 'bool01', key: 'jizuraLarge', target: 'data:jizuraLarge', default: false },
      { type: 'bool01', key: 'jizuraHorror', target: 'data:jizuraHorror', default: false },
      { type: 'enum', key: 'jizuraHorrorLevel', target: 'data:jizuraHorrorLevel', values: ['accent', 'dense'], default: 'accent' },
      { type: 'bool01', key: 'jizuraHorrorPalette', target: 'data:jizuraHorrorPalette', default: true },
      { type: 'enum', key: 'jizuraInterlude', target: 'data:jizuraInterlude', values: ['auto', 'rings', 'off', 'beats'], default: 'auto' },
      { type: 'bool01', key: 'jizuraBackLayer', target: 'data:jizuraBackLayer', default: false },
      { type: 'int', key: 'jizuraBackOpacity', target: 'data:jizuraBackOpacity', min: 20, max: 100, default: 100 },
      // 後景方案：depth＝背景＋裝飾＋背後大字（預設，原本的做法）｜center＝背景＋裝飾＋文字PV 置中
      { type: 'enum', key: 'jizuraBackMode', target: 'data:jizuraBackMode', values: ['depth', 'center'], default: 'depth' },
      // 後景「置中PV」的種子：same＝跟前景同一個（預設）｜different＝另抽一組
      { type: 'enum', key: 'jizuraBackSeed', target: 'data:jizuraBackSeed', values: ['same', 'different'], default: 'same' },
      // 後景「置中PV」的間奏畫面：follow＝跟前景（預設）｜其他同 jizuraInterlude
      { type: 'enum', key: 'jizuraBackInterlude', target: 'data:jizuraBackInterlude', values: ['follow', 'auto', 'rings', 'off', 'beats'], default: 'follow' },
      // 整層大小（%，排版模式調）：前景＝前景矩形；後景＝置中PV（背後大字模式跟著前景）
      { type: 'int', key: 'jizuraFrontScale', target: 'data:jizuraFrontScale', min: 50, max: 150, default: 100 },
      { type: 'int', key: 'jizuraBackScale', target: 'data:jizuraBackScale', min: 50, max: 150, default: 100 },
      // 頭臉框（千分比；排版模式拖）：版位「下半」時歌詞排在它下面
      { type: 'int', key: 'jizuraHeadX', target: 'data:jizuraHeadX', min: 0, max: 1000, default: 400 },
      { type: 'int', key: 'jizuraHeadY', target: 'data:jizuraHeadY', min: 0, max: 1000, default: 200 },
      { type: 'int', key: 'jizuraHeadW', target: 'data:jizuraHeadW', min: 30, max: 1000, default: 200 },
      { type: 'int', key: 'jizuraHeadH', target: 'data:jizuraHeadH', min: 30, max: 1000, default: 260 },
      // 換景：跟著段落（預設，原本的行為）／每一句
      { type: 'enum', key: 'jizuraBgSwitch', target: 'data:jizuraBgSwitch', values: ['section', 'line'], default: 'section' },
      // 角色區域（千分比；排版模式拖）：給部件的 env.avatar
      { type: 'int', key: 'jizuraAvatarX', target: 'data:jizuraAvatarX', min: 0, max: 1000, default: 330 },
      { type: 'int', key: 'jizuraAvatarY', target: 'data:jizuraAvatarY', min: 0, max: 1000, default: 200 },
      { type: 'int', key: 'jizuraAvatarW', target: 'data:jizuraAvatarW', min: 50, max: 1000, default: 340 },
      { type: 'int', key: 'jizuraAvatarH', target: 'data:jizuraAvatarH', min: 50, max: 1000, default: 800 },
      { type: 'bool01', key: 'jizuraOriginal', target: 'data:jizuraOriginal', default: false },
      { type: 'enum', key: 'jizuraFlair', target: 'data:jizuraFlair', values: ['auto', 'restrained', 'ornate', 'full'], default: 'auto' },
      { type: 'bool01', key: 'jizuraFlashy', target: 'data:jizuraFlashy', default: false },
    ],

    mount(container, tctx) {
      restoreTypography = installTypographyOverrides();
      rootEl = document.createElement('div');
      rootEl.id = 'jizura-root';
      canvas = document.createElement('canvas');
      canvas.className = 'jizura-canvas';
      rootEl.appendChild(canvas);
      container.appendChild(rootEl);
      ctx2d = canvas.getContext('2d');
      renderer = renderer || new J.Renderer();
      plan = null; planKey = ''; lastStepKey = ''; settingsDirty = true;
      layoutCanvas();
      const now = () => (tctx.getCurrentTimeMs ? tctx.getCurrentTimeMs() : 0);
      resizeHandler = () => { settingsDirty = true; layoutCanvas(); draw(now(), tctx, true); };
      window.addEventListener('resize', resizeHandler);
      draw(now(), tctx, true);
      // 後景頁連上／斷線：前景頁立刻改畫法並重畫（暫停中也要換）；plan 不重排
      const L = window.ElitesandDisplayLayer;
      if (L && typeof L.subscribe === 'function') unsubscribeLayer = L.subscribe(() => draw(now(), tctx, true));
      // 後景頁：模板掛好、畫過第一幀才回報「後景在畫了」，前景頁收到才把後景裝飾交出來，中間不會空一拍
      if (layerRole() === 'back' && L && typeof L.reportReady === 'function') L.reportReady(true);
    },

    destroy() {
      restoreTypography?.();
      restoreTypography = null;
      if (unsubscribeLayer) unsubscribeLayer();
      unsubscribeLayer = null;
      if (layerRole() === 'back') { const L = window.ElitesandDisplayLayer; if (L && typeof L.reportReady === 'function') L.reportReady(false); }
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      resizeHandler = null;
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      rootEl = null; canvas = null; ctx2d = null; plan = null; planKey = ''; lastStepKey = '';
    },

    onLyricsLoaded(parsedLyrics, tctx) {
      planKey = ''; settingsDirty = true;
      draw(tctx.getCurrentTimeMs ? tctx.getCurrentTimeMs() : 0, tctx, true);
    },

    onFrame(timeMs, tctx) { draw(timeMs, tctx, false); },

    onSeek(timeMs, tctx) { draw(timeMs, tctx, true); },

    // 除錯用（唯讀）：某時間點落在哪個 cut、用哪個 profile。開發時在 /display 的 console 呼叫
    // LyricTemplates.get('jizura').debugCutAt(秒)。
    debugCuts() {
      return plan ? plan.cuts.map((c) => ({
        line: c.line, text: c.text, start: c.start, end: c.end, layout: c.layout, recap: !!c.recap, kime: !!c.kime, morph: !!c.morph,
        companion: c.companion ? { text: c.companion.text, start: c.companion.start, end: c.companion.end } : null,
      })) : null;
    },

    debugLastDrawn() {
      const c = lastDrawn;
      return c ? { layout: c.layout, enter: c.enter, exit: c.exit, hold: c.hold, treat: c.treat, cam: c.cam, decor: (c.decor || []).map((d) => d.id), start: c.start } : null;
    },

    // 除錯：最後一次實際繪製的時間點與 plan 指紋（兩個來源對時用）
    debugState() {
      return { role: layerRole(), t: lastDrawnT, wall: lastDrawnWall, cut: lastDrawn ? lastDrawn.index : -1,
        split: frontSplit(), backOn: backLayerOn(), clock: clock.following ? 'front' : 'own',
        depth: plan && depthOn() ? [...depthMap(plan).values()].map((r) => [r.index, r.key]) : [],
        plan: plan ? hashString(JSON.stringify(plan.cuts.map((c) => [c.text, c.layout, c.enter, c.exit, +c.start.toFixed(3), +c.end.toFixed(3), (c.decor || []).map((d) => d.id)]))) : 0 };
    },

    // 後景字除錯（唯讀）：哪些 cut 排到哪個 depth 部件、部件的 plan 參數
    debugDepth() {
      if (!plan) return null;
      return { on: depthOn(), keys: depthKeys(), cuts: [...depthMap(plan).values()].map((r) => { const c = plan.cuts[r.index]; return { index: r.index, key: r.key, text: c.text, start: c.start, end: c.end, layout: c.layout, P: r.P,
        state: r.layout === undefined ? 'pending' : r.layout ? 'ok' : 'skipped', cover: r.cover || null, size: r.layout ? r.layout.size : null,
        cols: r.rest ? [-1, 1].map((sd) => { const gs = r.rest.glyphs.filter((g) => (g.x < plan.W / 2) === (sd < 0)); return gs.length ? [Math.min(...gs.map((g) => g.x - g.size / 2)), Math.max(...gs.map((g) => g.x + g.size / 2)), Math.min(...gs.map((g) => g.y - g.size / 2)), Math.max(...gs.map((g) => g.y + g.size / 2))].map(Math.round) : null; }) : null }; }) };
    },

    // 後景除錯／稽核：這一刻的背景段與候選池（唯讀）
    debugBackground(tSec) {
      if (!plan) return null;
      const blocks = ensureBackgrounds(plan) || [];
      return { role: layerRole(), on: backLayerOn(), split: frontSplit(), webgl: c2a ? 'on' : c2a === false ? 'off' : 'unused',
        blocks: blocks.map((b) => ({ key: b.key, t0: +b.t0.toFixed(2), t1: +b.t1.toFixed(2), lines: b.lines })),
        at: tSec == null ? null : backgroundsAt(blocks, tSec).map((x) => ({ key: x.block.key, alpha: +x.alpha.toFixed(3) })) };
    },

    // 稽核工具用：把指定背景依後景頁的同一條管線（含去底色）畫進 ctx；不影響目前的 plan
    // 比較圖用：暫時把 bigChar 換成 A／B／C 的樣子（null＝照 BIGCHAR_LOOK）
    debugBigCharLook(v) { bigCharLookOverride = v && BIGCHAR_LOOKS[v] ? v : null; return bigCharLookOverride || BIGCHAR_LOOK; },

    debugDrawBackground(ctx, key, tSec, opts = {}) {
      const p = opts.plan || plan;
      if (!p || !J.BG[key]) return 0;
      const saved = p.__jzBgBlocks;
      const anchor = p.cuts.find((c) => c.line >= 0) || p.cuts[0] || null;
      let P = opts.P;
      if (!P) { try { P = J.BG[key].plan ? J.BG[key].plan(J.rng(opts.seed || 5), p.style) || {} : {}; } catch (e) { P = {}; } }
      p.__jzBgBlocks = [{ key, P, t0: opts.t0 || 0, t1: 1e9, anchor, lines: [0, 0] }];
      try {
        renderer = renderer || new J.Renderer();
        if (opts.clear !== false) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
        return drawBackgrounds(ctx, p, Math.max(tSec, (opts.t0 || 0) + BG_FADE), ctx.canvas.width / p.W, opts);
      } finally { p.__jzBgBlocks = saved; }
    },

    debugLayouts() {
      if (!plan) return null;
      const offs = plan.cuts.filter((c) => c.__jzDx !== undefined).map((c) => Math.round((c.__jzDx / plan.W) * 100));
      return { placement: placement(), motion: motionMode(), W: plan.W, H: plan.H, lang: plan.lang, unify: !!plan.unify, typeset: !!plan.typeset,
        centerFree: !!plan.centerFree, parts: partsMode(), layouts: [...new Set(plan.cuts.map((c) => c.layout))], offsetPercents: offs,
        missingParts: [...missingParts], flair: flairLevel(), flashes: plan.__jzFlashes ? plan.__jzFlashes.length : 0, beats: plan.beats ? plan.beats.length : 0, bpm: plan.__jzAudio ? plan.__jzAudio.bpm : 0 };
    },

    debugCutAt(tSec) {
      if (!plan) return null;
      const c = J.cutAt(plan, tSec);
      if (!c) return { cuts: plan.cuts.length, cut: null };
      return {
        cuts: plan.cuts.length, text: c.text, layout: c.layout, enter: c.enter, exit: c.exit, treat: c.treat,
        start: +c.start.toFixed(2), end: +c.end.toFixed(2), motion: c.fx && c.fx.motion, koma: c.fx && c.fx.koma,
        offsetPx: c.__jzDx === undefined ? null : Math.round(c.__jzDx),
        trans: c.trans || null, morphOn: !!(c.morph && tSec - c.start < c.morph.dur),
        ev: plan.events.filter((e) => tSec >= e.t && tSec < e.t + Math.max(e.dur, 0.05) && !['chroma', 'shake'].includes(e.type)).map((e) => e.type).join(','),
      };
    },

    // 版位／顏色／強度改了：plan key 會變、自動重規劃；這裡只負責重排 canvas 並立刻重畫
    // （暫停時沒有後續 onFrame）。
    onSettings(settings, tctx) {
      settingsDirty = true;
      layoutCanvas();
      draw(tctx && tctx.getCurrentTimeMs ? tctx.getCurrentTimeMs() : 0, tctx, true);
    },
  });
}());
