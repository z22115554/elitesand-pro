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
  const OPTIN_PARTS = {
    enter: [
      ['hrBlinkCreep', 4, 'n', 1], ['hrJumpScare', 6, 'c', 1], ['hrUneasy', 4, 'n', 1], ['hrVhold', 4, 'c', 1],
      ['hrMirrorSnap', 4, 'c', 1], ['hrManifest', 4, 'q', 1], ['hrClawReveal', 4, 'n', 1], ['knWordSlam', 2, 'c', 1],
      ['knReplaceIn', 1, 'c', 1], ['knWordSpin', 1, 'n', 1], ['tyKeyFirst', 1, 'n', 1], ['tyLineWipe', 1, 'q', 1],
      ['xfHolesMerge', 1, 'n', 1], ['xfSpiral', 1, 'n', 1], ['xfCrossOpen', 1, 'n', 1], ['xfTwoFields', 1, 'c', 1],
      ['xfStripSort', 1, 'c', 1], ['xfEqualizer', 1, 'c', 1], ['xfDiagStrips', 1, 'n', 1], ['xfRingDial', 1, 'c', 1],
      ['xgPushBar', 1, 'n', 1], ['xgWallHit', 2, 'c', 1], ['xgStampLift', 2, 'n', 1], ['xgPaperFall', 1, 'q', 1],
      ['xgComet', 2, 'c', 1], ['xgFillDock', 1, 'n', 1], ['xgBlockSink', 2, 'n', 1], ['hzAlreadyThere', 4, 'q', 1],
      ['hzUnwatched', 4, 'n', 1], ['hzShakyHand', 4, 'n', 1], ['hzFloorSeep', 4, 'n', 1], ['hzTooClose', 4, 'c', 1],
      ['hzWrongGlyph', 4, 'c', 1], ['hzFromScratch', 4, 'c', 1], ['hzLateSnap', 4, 'n', 1], ['hzLampSweep', 4, 'n', 1],
      ['kzPunchThrough', 1, 'c', 1], ['kzTowerUnstack', 1, 'n', 1], ['tzBaseAlign', 1, 'n', 1], ['wzMisu', 2, 'q', 1],
      ['wzSeigaiha', 2, 'q', 1],
    ],
    exit: [
      ['hrPulledDown', 4, 'c', 1], ['hrLookBack', 4, 'n', 1], ['hrTurnAway', 4, 'q', 1], ['hrShiver', 4, 'c', 1],
      ['hrFlickerDie', 4, 'c', 1], ['hrDrain', 4, 'n', 1], ['xiMothHoles', 1, 'q', 1], ['xiRedact', 2, 'c', 1],
      ['xjDoubleVision', 2, 'c', 1], ['hzOutOfLight', 4, 'q', 1], ['hzTaken', 4, 'c', 1], ['hzRetinal', 4, 'c', 1],
      ['hzDragCorner', 4, 'n', 1], ['hzFlatline', 4, 'n', 1], ['hzShadowOff', 6, 'n', 1], ['hzBackAway', 4, 'q', 1],
      ['tzSelectDelete', 2, 'c', 1], ['wzSumiNijimi', 2, 'q', 1],
    ],
    hold: [
      ['hrTwitch', 4, 'c', 1], ['hrStare', 4, 'n', 1], ['hrLagOne', 4, 'q', 1], ['hrFlickerLight', 4, 'c', 1],
      ['xkHeatHaze', 1, 'c', 1], ['xkLoudWeight', 1, 'n', 1], ['xkCradle', 1, 'q', 1], ['hzSlowBreath', 4, 'q', 1],
      ['hzLoneTremor', 4, 'c', 1], ['hzPassing', 4, 'n', 1], ['hzPresence', 4, 'q', 1], ['hzLoom', 5, 'n', 1],
    ],
    cam: [
      ['hrNervous', 4, 'c', 1], ['hzCreepFreeze', 4, 'q', 1], ['hzGlanceBack', 4, 'n', 1], ['hzHeldBreath', 4, 'q', 1],
      ['hzColdShiver', 4, 'c', 1],
    ],
    treat: [
      ['hrEroded', 4, 'n', 1], ['hrRedact', 6, 'n', 1], ['hrDoubleExp', 4, 'c', 1], ['tyHeadRules', 1, 'q', 1],
      ['hzUneven', 4, 'n', 1], ['hzHairlines', 4, 'c', 1], ['hzColdRim', 4, 'n', 1], ['hzHusk', 4, 'n', 1],
      ['hzDragMarks', 6, 'n', 1], ['kzSpeedShadow', 1, 'c', 1], ['kzOnionSkin', 1, 'n', 1], ['kzStepShear', 1, 'c', 1],
      ['xoGraphFill', 1, 'n', 1], ['xoHalfScreen', 1, 'n', 1], ['xoContour', 2, 'c', 1], ['xoCutLine', 2, 'n', 1],
      ['xoTwinOutline', 1, 'c', 1], ['xoBlobKnock', 2, 'n', 1], ['xoBandExtrude', 2, 'n', 1], ['xoFloorShadow', 1, 'q', 1],
      ['xoHollowBlock', 1, 'n', 1], ['xoBlowUp', 2, 'c', 1], ['xoThread', 1, 'q', 1], ['xoHiliter', 2, 'n', 1],
      ['xoAltWeight', 1, 'n', 1], ['xoMixedFills', 1, 'n', 1], ['xoHalfKnock', 2, 'n', 1], ['xoOverlapKern', 2, 'n', 1],
    ],
    decor: [
      ['hrScratches', 6, 'c', 1], ['hrSigil', 6, 'n', 1], ['hrWatchEye', 4, 'n', 1], ['hrStaticPatch', 7, 'c', 1],
      ['hrDustBeam', 4, 'q', 1], ['hrDrips', 6, 'n', 1], ['hrCracks', 4, 'c', 1], ['tyTextRule', 2, 'q', 1],
      ['tyBigPunct', 2, 'n', 1], ['xlGapFrame', 2, 'q', 1], ['xlSketchBox', 2, 'n', 1], ['xlBubbleLine', 2, 'n', 1],
      ['xlDoubleRule', 2, 'q', 1], ['xlArrowRules', 2, 'n', 1], ['xlSlur', 2, 'q', 1], ['xlLadder', 2, 'c', 1],
      ['xlCaliper', 2, 'n', 1], ['xlSeam', 2, 'q', 1], ['xmPendulum', 2, 'q', 1], ['xmDominoes', 2, 'n', 1],
      ['xmPong', 1, 'c', 1], ['xmConveyor', 2, 'n', 1], ['xmStairs', 2, 'n', 1], ['xmIsoCubes', 2, 'n', 1],
      ['xmSlide', 2, 'c', 1], ['xmGears', 2, 'n', 1], ['xmSortBars', 2, 'c', 1], ['xmPie', 2, 'n', 1],
      ['xmHatch', 3, 'n', 1], ['xmPolyGrow', 2, 'q', 1], ['xmTriLattice', 2, 'c', 1], ['xmDotWave', 2, 'c', 1],
      ['xmContour', 2, 'q', 1], ['xmMoire', 2, 'c', 1], ['xmSpiro', 2, 'q', 1], ['xmIris', 2, 'n', 1],
      ['xmWhirl', 2, 'c', 1], ['xmWaves', 2, 'q', 1], ['xnMicroPara', 2, 'q', 1], ['xnAsciiGauge', 1, 'c', 1],
      ['xnTicker', 2, 'c', 1], ['hzPairEyes', 4, 'n', 1], ['hzPeeker', 4, 'n', 1], ['hzFootprints', 4, 'n', 1],
      ['hzStrayGlyph', 4, 'c', 1], ['hzFingers', 4, 'n', 1], ['hzHandprints', 6, 'n', 1], ['hzBareBulb', 6, 'n', 1],
      ['hzDoorAjar', 4, 'n', 1], ['hzCobweb', 4, 'q', 1], ['hzFilmDirt', 4, 'c', 1], ['wzShippo', 2, 'q', 1],
      ['wzYagasuri', 2, 'n', 1], ['wzUroko', 2, 'c', 1], ['wzMizuhiki', 2, 'q', 1], ['wzYukiwa', 2, 'q', 1],
      ['wzChidori', 2, 'q', 1], ['wzTake', 2, 'q', 1], ['wzKazaguruma', 2, 'q', 1],
    ],
  };
  // [key, needs, where]：where 1＝全畫面可用、2＝兩側可用
  const OPTIN_LAYOUTS = [
    ['knSlamStack', 2, 3], ['knSwapCenter', 1, 3], ['knZoomDive', 2, 3], ['knFlowSnap', 1, 3],
    ['knTypeSlam', 2, 3], ['knRhythmCuts', 2, 3], ['knGearWords', 2, 3], ['knReflow', 1, 3],
    ['knPadGrid', 2, 3], ['tyKeySplit', 1, 3], ['tyCropGiant', 1, 3], ['tyCross', 1, 3],
    ['tyBandHide', 2, 3], ['tyRuby', 1, 3], ['tyJustify', 1, 3], ['tyIndexTable', 1, 3],
    ['tySplitType', 1, 3], ['tyErode', 1, 3], ['tyVRuler', 1, 3], ['tyFullTrack', 1, 3],
    ['tyStatCount', 1, 3], ['tyMargin', 1, 3], ['tyRotBlock', 1, 3], ['tySquare', 1, 3],
    ['kzConveyor', 1, 3], ['kzSwingKnock', 1, 3], ['kzReadLens', 1, 3], ['kzGateSwing', 1, 3],
    ['kzSlingshot', 1, 3], ['kzTiltTray', 1, 3], ['kzRelay', 1, 3], ['kzInchworm', 1, 3],
    ['xaPullQuote', 1, 3], ['xaReceipt', 3, 3], ['xaCatalogCard', 3, 3], ['xaTimetable', 2, 3],
    ['xaThumbIndex', 1, 3], ['xaColumns', 2, 3], ['xaInitialPlate', 1, 3], ['xaHalfKnock', 3, 3],
    ['xaWaybill', 2, 3], ['xaTriBand', 2, 3], ['xaAirmail', 3, 3], ['xaFigure', 2, 3],
    ['xaLineNumbers', 2, 3], ['xaPunchCard', 2, 3], ['xaBlockquote', 1, 3], ['xaScreenplay', 1, 3],
    ['xaTearTabs', 3, 3], ['xaBrace', 1, 3], ['xaNutrition', 2, 3], ['xaDogEar', 2, 3],
    ['xaRuleSpecimen', 1, 3], ['xaSwatchFan', 3, 3], ['xbHalfDisc', 3, 3], ['xbDiagSplit', 3, 3],
    ['xbChevronChain', 3, 3], ['xbTwistFrames', 3, 3], ['xbIsoStack', 3, 3], ['xbPolyTrack', 1, 3],
    ['xbPrimitives', 3, 3], ['xbArcPoster', 1, 3], ['xbZiggurat', 3, 3], ['xbHoneycomb', 3, 3],
    ['xbShear', 3, 3], ['xbPatternPanel', 2, 3], ['xbDiamond', 2, 3], ['xbShapeLens', 3, 3],
    ['xbConstruct', 2, 3], ['xbGolden', 2, 3], ['xbVenn', 3, 3], ['xbSlitDisc', 2, 3],
    ['xbDial', 1, 3], ['xbStripeDisc', 2, 3], ['xbWedge', 3, 3], ['xbGraph', 1, 3],
    ['xbCircleFit', 3, 3], ['xbTriangleSet', 3, 3], ['xcBrowser', 3, 3], ['xcPlayer', 2, 3],
    ['xcLoading', 3, 3], ['xcMapPin', 2, 3], ['xcVending', 3, 3], ['xcFolder', 2, 3],
    ['xcScoreboard', 3, 3], ['xcWeather', 3, 3], ['xcBattery', 3, 3], ['xcPopups', 3, 3],
    ['xcGauge', 1, 3], ['xcChipCard', 3, 3], ['xcPaperCup', 3, 3], ['xcTshirt', 3, 3],
    ['xcHandheld', 3, 3], ['xcBlackboard', 3, 3], ['xcTruck', 3, 3], ['xcPlate', 3, 3],
    ['xcDropdown', 3, 3], ['xcSelect', 3, 3], ['xcRadio', 2, 3], ['xcFloppy', 3, 3],
    ['xcMegaphone', 1, 3], ['xcDrawers', 3, 3], ['xcPoll', 3, 3], ['xcAwning', 2, 3],
    ['xdHelix', 1, 3], ['xdConstellation', 1, 3], ['xdUpSide', 1, 3], ['xdPivotFan', 3, 3],
    ['xdSlowSpread', 1, 3], ['xdBentRoad', 1, 3], ['xdStaff', 1, 3], ['xdOverlap', 2, 3],
    ['xdKaraoke', 1, 3], ['xdPassing', 1, 3], ['xdChecker', 2, 3], ['xdSquareWave', 1, 3],
    ['xdAxisAlt', 1, 3], ['xdSkewSweep', 1, 3], ['xdStretchEcho', 3, 3], ['xdRipple', 1, 3],
    ['xdTrace', 3, 3], ['xdTide', 3, 3], ['tzWarichu', 1, 3], ['tzDetail', 3, 3],
    ['tzAxis', 1, 3], ['tzSlash', 1, 3], ['tzHorizon', 1, 3], ['tzFunnel', 1, 3],
    ['tzZoomBox', 1, 3], ['tzPointSym', 1, 3], ['tzCanon', 1, 3], ['wzByobu', 2, 3],
    ['wzNobori', 2, 3], ['wzSenjafuda', 2, 3], ['wzAndon', 2, 3], ['wzShikishi', 2, 3],
    ['wzBanzuke', 2, 3], ['wzTenugui', 2, 3], ['wzChikkan', 2, 3], ['wzShogi', 2, 3],
    ['wzNoshi', 2, 3], ['wzGenjiGumo', 2, 3], ['wzTorii', 2, 3], ['wzUchiwa', 3, 3],
    ['wzSudare', 3, 3], ['hrFlashlight', 6, 3], ['hrDoorGap', 6, 3], ['hrWallScrawl', 5, 3],
    ['hrCctv', 7, 3], ['hrOuija', 7, 3], ['hrMissing', 7, 3], ['hrWrongOne', 5, 3],
    ['hrRisingDark', 6, 3], ['hrRedacted', 5, 3], ['hrStaticTv', 6, 3], ['hrSpiritPhoto', 6, 3],
    ['hrWrongShadow', 7, 3], ['hzKeyhole', 6, 3], ['hzEmptyRoom', 4, 3], ['hzWrongCopy', 7, 3],
    ['hzHangSign', 6, 3], ['hzElevator', 4, 3], ['hzReflection', 7, 3], ['hzFogWindow', 7, 3],
    ['hzVoicemail', 6, 3], ['hzStreetLamp', 6, 3], ['hzTornNote', 6, 3], ['hzUnderDoor', 4, 3],
    ['hzSlats', 6, 3], ['hzStoppedClock', 5, 3], ['hzCloser', 7, 3], ['hzStairs', 6, 3],
  ];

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
  const DENSE_FLASH_EXCLUDE_FULL = ['hzStreetLamp', 'hzCloser'];
  const DENSE_BOOST = 3;
  const DENSE_FILLER_W = 0.35;
  const DENSE_STYLES = ['hrRuin', 'hrNightRec', 'hrCurse'];
  // 再開「高耗能」會多出的恐怖部件數（needs 5／7）；面板提示文字寫的是這個數字，測試會核對。
  // 置中／偏左／偏右少一個（hzCloser 在 DENSE_FLASH_EXCLUDE_FULL）。
  const DENSE_HEAVY_EXTRA = Object.values(OPTIN_PARTS).flat().concat(OPTIN_LAYOUTS)
    .filter((row) => (row[1] & OPTIN_HORROR) && (row[1] & OPTIN_HEAVY)).length;

  function horrorLevel() {
    return document.body.dataset.jizuraHorrorLevel === 'dense' ? 'dense' : 'accent';
  }
  function horrorPaletteOn() {
    return document.body.dataset.jizuraHorrorPalette !== '0';
  }
  function interludeMode() {
    const v = document.body.dataset.jizuraInterlude;
    return v === 'rings' || v === 'off' ? v : 'auto';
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
        && (sides || !DENSE_FLASH_EXCLUDE_FULL.includes(k))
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

  let rootEl = null;
  let canvas = null;
  let ctx2d = null;
  let renderer = null;
  let plan = null;
  let planKey = '';
  let fontsReadyFor = '';
  let lastStepKey = '';
  let resizeHandler = null;
  let lastDrawn = null; // 除錯用：最後一次實際畫的 cut
  let lastDrawnT = 0;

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
    const v = document.body.dataset.jizuraPlacement;
    return v === 'left' || v === 'right' || v === 'full' ? v : 'sides';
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

  function cutOffset(p, cut) {
    const sign = sideSign();
    if (!cut || !sign || measuring) return 0;
    if (cut.__jzDx !== undefined) return cut.__jzDx;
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
      while (i < order.length && (did === 0 ? (deadline.didTimeout || deadline.timeRemaining() > 4) : deadline.timeRemaining() > 6)) {
        const c = order[i++];
        if (c.__jzDx === undefined) { cutOffset(p, c); did++; }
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

  function buildPlan(lines, meta) {
    const aspect = '16:9';
    const mode = intensityMode();
    const heavy = new Set(HEAVY_LAYOUTS);
    const busy = new Set(BUSY_LAYOUTS.concat(EXT_BUSY_LAYOUTS));
    // 標準：排除太重與太吵的；狂放：只排除太重的；沉穩：只用安靜清單（見下面 quietOnly）
    const sides = placement() === 'sides';
    const extended = partsMode() === 'extended';
    const optin = optinFlags();
    const layoutCandidates = (sides
      ? CENTER_FREE_LAYOUTS.concat(extended ? EXT_CENTER_FREE_LAYOUTS : [])
      : SAFE_LAYOUTS_LANDSCAPE.concat(extended ? EXT_SAFE_LAYOUTS : [])).concat(optinLayouts(optin, sides));
    const quietLayouts = QUIET_LAYOUTS.concat(extended ? EXT_QUIET_LAYOUTS : []);
    const safe = new Set(layoutCandidates.filter((k) => !heavy.has(k) && (mode === 'chaotic' || !busy.has(k))));
    const profiles = mode === 'calm' ? PROFILES_CALM : PROFILES;
    const koma = motionMode() === 'koma';
    const sections = meta && Array.isArray(meta.sections) && meta.sections.length ? meta.sections : null;
    const seed = hashString((meta && meta.id) || (lines[0] && lines[0].text) || 'elitesand');
    let style = pickStyle(seed);
    const scale = intensityScale();
    let fg = toHex(cssVar('--lyric-color', '#ffffff'), '#ffffff');
    let accent = toHex(cssVar('--lyric-color-active', '#ffd6a5'), '#ffd6a5');
    const dense = !!(optin & OPTIN_HORROR) && horrorLevel() === 'dense';

    const usable = lines
      .map((line) => ({ time: Number(line.time) || 0, text: escapeLyricText(line.text), words: Array.isArray(line.words) ? line.words : null }))
      .filter((line) => !isInterludeText(line.text));
    if (!usable.length) return null;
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
    const cuts = [];
    const events = [];
    let base = null;

    for (const profileId of used) {
      const prof = profiles[profileId];
      const composition = prof.quietOnly ? 'quiet' : mode === 'chaotic' ? 'chaotic' : 'normal';
      const basePool = extended ? EXTENDED_POOLS[composition] : COMPONENT_POOLS[composition];
      const components = dense ? denseComponents(basePool, composition, optin, sides) : withOptin(basePool, composition, optin, sides);
      // 兩側模式下安靜清單跟輕量清單的交集只剩少數幾個，不夠時退回全部輕量版面（動作仍只用 calm 部品）
      const quietPool = quietLayouts.filter((k) => safe.has(k));
      let layoutPool = prof.quietOnly && quietPool.length >= 3 ? quietPool : [...safe];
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
        unifyOptions: COMPOSITION_OPTIONS[composition],
        typeset: true,
        centerFree: sides,
        centerDir: 'lr',
        // 上游的部件組開關：ホラー一律關（直播疊加不用恐怖風）；文字PV系／キネティック／追加分2 只在擴充時開。
        // 標準模式下這些部件本來就不在 enabled 清單裡，明確關掉只是讓意圖清楚、不受上游預設值變動影響。
        // 自選部件可能來自這些部件組，有開任何自選就打開對應組；實際用哪些仍只看下面的 enabled 清單。
        typo: extended || !!optin, kinetic: extended || !!optin, horror: !!(optin & OPTIN_HORROR), extra2: extended || !!optin,
        colors: { enabled: true, lockSchemes: true, bg: '#101014', fg, accentOn: true, accent },
      });
      project.fx = Object.assign(J.defaultProject().fx, prof.fx, {
        koma: koma ? (prof.fx.koma || 12) : SMOOTH_KOMA,
        onTwos: koma && !!prof.fx.koma,
        motion: Math.min(1, prof.fx.motion * scale),
        glitch: Math.min(1, prof.fx.glitch * scale),
        decor: Math.min(1, prof.fx.decor * scale),
        hud: 'off',
        flash: false,     // 全畫面閃白＝鐵則 #11 的全螢幕遮罩
        bgSwitch: 0,      // 不切 scheme：見檔頭「文字色」
      });
      const componentPool = (group) => Object.fromEntries(J.order(group).map((k) => [k, components[group].includes(k)]));
      noteMissing(components, layoutPool);
      project.enabled = {
        enter: componentPool('enter'), exit: componentPool('exit'), hold: componentPool('hold'),
        treat: componentPool('treat'), cam: componentPool('cam'), fx: componentPool('fx'), decor: componentPool('decor'),
        layout: Object.fromEntries(J.order('layout').map((k) => [k, layoutPool.includes(k)])),
        bg: Object.fromEntries(J.order('bg').map((k) => [k, k === 'none'])),
        trans: Object.fromEntries(J.order('trans').map((k) => [k, false])),
      };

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
        c.__jzNoGhost = sides || prof.quietOnly || mode !== 'chaotic';
        cuts.push(c);
      }
      for (const e of p.events) {
        if (profileAt(sections, e.t) !== profileId) continue;
        if (prof.quietOnly && e.type !== 'chroma') continue;
        events.push(e);
      }
    }

    cuts.sort((a, b) => a.start - b.start);
    alignCutsToWords(cuts, events, usable);
    applyInterludeMode(cuts, interludeMode());
    cuts.sort((a, b) => a.start - b.start);
    cuts.forEach((c, i) => { c.index = i; });
    events.sort((a, b) => a.t - b.t);
    const merged = Object.assign({}, base, { cuts, events, hud: false, beats: [], energy: null });
    if (dense) merged.__jzHorrorStyle = denseStyleKey;
    merged.__jzOffset = (cut) => cutOffset(merged, cut);
    return merged;
  }

  // 間奏畫面（面板「間奏畫面」）：引擎在歌詞空檔超過 1.3 秒時自動插入間奏卡，版面參數隨機抽
  // counter（正中央一個高度 36% 的倒數數字＋三個同心圓）或 rings（只有同心圓）。
  //   auto＝照引擎（預設，跟以前一模一樣）；rings＝倒數一律換成只有圓環；off＝整張間奏卡拿掉（空檔畫面全空）。
  // 片頭歌名卡（layout 'title'）不受影響。引擎檔不改，規劃完在轉接層處理。
  function applyInterludeMode(cuts, mode) {
    if (mode === 'auto') return;
    for (let i = cuts.length - 1; i >= 0; i--) {
      const c = cuts[i];
      if (c.layout !== 'interlude') continue;
      if (mode === 'off') cuts.splice(i, 1);
      else if (c.params && c.params.variant === 'counter') c.params = Object.assign({}, c.params, { variant: 'rings' });
    }
  }

  function currentPlanKey(lines, meta) {
    const secs = meta && Array.isArray(meta.sections) ? meta.sections.length + ':' + (meta.sections[0] ? meta.sections[0].label : '') : '-';
    return [
      lines.length, lines[0] ? lines[0].time : 0, lines.length ? lines[lines.length - 1].time : 0,
      meta ? meta.id : '', secs, placement(), motionMode(), partsMode(), optinFlags(), horrorLevel(), horrorPaletteOn(), interludeMode(),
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
          if (planKey === forKey) { fontsReadyFor = forKey; lastStepKey = ''; }
        }).catch(() => {});
      }
    }
    return plan;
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
    const x = (vw - w) / 2;
    const y = (vh - h) / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.left = `${x}px`;
    canvas.style.top = `${y}px`;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const pw = Math.max(2, Math.round(w * dpr));
    const ph = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    rootEl.dataset.placement = mode;
    lastStepKey = '';
  }

  function draw(timeMs, tctx, force) {
    if (!ctx2d) return;
    const p = ensurePlan(tctx);
    if (!p) { ctx2d.clearRect(0, 0, canvas.width, canvas.height); lastStepKey = ''; return; }
    const t = Math.max(0, timeMs / 1000);
    const cut = J.cutAt(p, t);
    // 每個 cut 用自己段落的 fx（動作強度、コマ打ち…）；renderer 從 plan.fx 讀
    if (cut && cut.fx) p.fx = cut.fx;
    // コマ打ち（12 張/秒）時同一格內畫面不變，不必每個 60fps 幀都重畫——OBS 裡省 GPU
    const stepDur = J.stepDur(p.fx, p.fps);
    const stepKey = `${cut ? cut.index : -1}:${Math.floor(t / stepDur + 1e-6)}:${canvas.width}`;
    if (!force && stepKey === lastStepKey && J.komaOf(p.fx) > 0) return;
    lastStepKey = stepKey;
    try {
      // 兩側、安靜段與標準模式維持單次文字繪製；狂放全畫面的非安靜段才使用色偏殘影。
      renderer.frame(ctx2d, p, t, { scale: canvas.width / p.W, transparent: true, noHud: true, noTrans: true,
        noGhost: !!p.centerFree || !!(cut && cut.__jzNoGhost) });
    } catch (e) {
      console.warn('[文字PV] 繪製失敗:', e);
    }
    lastDrawn = cut;
    lastDrawnT = t;
  }

  LyricTemplates.register({
    id: 'jizura',
    label: '文字PV',
    settings: [
      { type: 'bool01', key: 'jizuraTypography', target: 'data:jizuraTypography', default: false },
      { type: 'enum', key: 'jizuraPlacement', target: 'data:jizuraPlacement', values: ['right', 'left', 'sides', 'full'], default: 'sides' },
      { type: 'enum', key: 'jizuraMotion', target: 'data:jizuraMotion', values: ['smooth', 'koma'], default: 'smooth' },
      { type: 'enum', key: 'jizuraParts', target: 'data:jizuraParts', values: ['base', 'extended'], default: 'base' },
      { type: 'bool01', key: 'jizuraHeavy', target: 'data:jizuraHeavy', default: false },
      { type: 'bool01', key: 'jizuraLarge', target: 'data:jizuraLarge', default: false },
      { type: 'bool01', key: 'jizuraHorror', target: 'data:jizuraHorror', default: false },
      { type: 'enum', key: 'jizuraHorrorLevel', target: 'data:jizuraHorrorLevel', values: ['accent', 'dense'], default: 'accent' },
      { type: 'bool01', key: 'jizuraHorrorPalette', target: 'data:jizuraHorrorPalette', default: true },
      { type: 'enum', key: 'jizuraInterlude', target: 'data:jizuraInterlude', values: ['auto', 'rings', 'off'], default: 'auto' },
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
      resizeHandler = () => { settingsDirty = true; layoutCanvas(); draw(tctx.getCurrentTimeMs ? tctx.getCurrentTimeMs() : 0, tctx, true); };
      window.addEventListener('resize', resizeHandler);
      draw(tctx.getCurrentTimeMs ? tctx.getCurrentTimeMs() : 0, tctx, true);
    },

    destroy() {
      restoreTypography?.();
      restoreTypography = null;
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

    debugLayouts() {
      if (!plan) return null;
      const offs = plan.cuts.filter((c) => c.__jzDx !== undefined).map((c) => Math.round((c.__jzDx / plan.W) * 100));
      return { placement: placement(), motion: motionMode(), W: plan.W, H: plan.H, lang: plan.lang, unify: !!plan.unify, typeset: !!plan.typeset,
        centerFree: !!plan.centerFree, parts: partsMode(), layouts: [...new Set(plan.cuts.map((c) => c.layout))], offsetPercents: offs,
        missingParts: [...missingParts] };
    },

    debugCutAt(tSec) {
      if (!plan) return null;
      const c = J.cutAt(plan, tSec);
      if (!c) return { cuts: plan.cuts.length, cut: null };
      return {
        cuts: plan.cuts.length, text: c.text, layout: c.layout, enter: c.enter, exit: c.exit, treat: c.treat,
        start: +c.start.toFixed(2), end: +c.end.toFixed(2), motion: c.fx && c.fx.motion, koma: c.fx && c.fx.koma,
        offsetPx: c.__jzDx === undefined ? null : Math.round(c.__jzDx),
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
