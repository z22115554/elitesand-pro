/**
 * Elitesand Pro 排版模板：直書句流（2026-07，逐格分析使用者提供的兩支參考 MV 後設計）
 *
 * 機制（視覺重現，零程式碼取自參考）：
 * - 每句歌詞是一個直排（vertical-rl）直行，唱到哪個字哪個字浮現（逐字素時間）
 * - 直行以固定種子的隨機欄位錯落散佈，像把字寫滿一頁紙
 * - 唱過的直行留在原地，依「距今幾句」逐級模糊＋減淡（殘影保留軌跡又不干擾當前行）
 * - 固定保留最近幾句；新句補上時，最舊的一句才淡出，落點由亂數種子決定
 * - 只超出一點點的句子不換欄，整句縮小一點（最多縮到 85%）排成一欄
 * - 真的太長才換欄：欄數取最少、每欄字數盡量平均，往左自然續接（傳統直書換行方向）；
 *   盡量斷在標點、空白或詞的邊界，英文字不會被切開，最後一欄不會只剩一個字
 * - 每一句的落點在排版時就整首算好：新的一句不會蓋在舊句上；真的沒有空位時，
 *   被擋到的舊句提早淡出（新句優先）
 *
 * 兩種外觀（同一模板、同一機制）：
 * - sen（素筆）：細明朝素字，逐字浮現＋輕微下沉入定
 * - fuda（字札）：每字一格白色字札，歪斜掉入再擺正（傾角由亂數種子決定）
 * 外觀由 body.dataset.columnflowVariant 驅動（display.js 套設定時寫入），逐幀比對字串成本可忽略。
 *
 * 逐字進場效果（columnflowEntrance，獨立一欄、可疊在任一外觀上）：
 * - native（原樣）：吃 sen／fuda 各自的浮現／掉入
 * - drift（漂字）：每個字輪流從左上／右上／左下／右下帶弧度漂入定點，入場後完全靜止；
 *   漂入距離／模糊／旋轉／時長吃「動畫強度」（沉穩／標準／狂放，body.dataset.lyricIntensity）。
 *   之後要再擴充逐字效果，就是多一個 enum 值 + 一段 CSS keyframe（見 memory wordscape-glyph-effects）。
 *
 * 完全時間驅動（同 KTV 模板）：onFrame/onSeek 都只吃 timeMs 自算，不依賴行索引事件，
 * 倒帶/大跳轉天然正確。逐幀成本：二分搜尋＋單一活躍行的字素線性掃描（<40 字）。
 */
(function () {
  if (typeof LyricTemplates === 'undefined' || typeof LyricMotion === 'undefined') {
    console.warn('[Columnflow] 依賴未載入，模板停用');
    return;
  }

  const { hashNoise } = LyricMotion;

  const LATIN_WORD_GAP_EM = 0.36;
  const COLUMN_GLYPH_ADVANCE_EM = 1.34; // 量不到實際大小時：一個直立字佔多高（故意抓大一點）
  const LATIN_OR_DIGIT = /[\p{Script=Latin}\p{Decimal_Number}]/u;
  const DIGIT_ONLY = /^\p{Decimal_Number}+$/u;
  const LATIN_GLUE = /^[!-\/:-@\[-`{-~\u2018\u2019\u201C\u201D\u2026\u2013\u2014]$/u;
  const OPENING_GLUE = /^["'(\[\u2018\u201C]$/u;
  const SIDEWAYS_FALLBACK_ADVANCE_EM = 0.6; // 量不到字寬時的保守估計（半形字大約半格多一點）
  const SIDEWAYS_EDGE_GAP_EM = 0.22;        // 橫躺的英文字跟前後中文字之間留的小空隙
  const FUDA_WORD_TAG_EM = 0.4;             // 字札外觀下，一張英文字札的留白＋邊框＋間距
  // 為了少換一欄，一句最多縮到原本字級的 85%。排版時用的是估出來的高度（英文字寬、邊框都會有一點誤差），
  // 所以門檻抓 87%，多留 2%，實際排出來才不會低於 85%。
  const MIN_LINE_SCALE = 0.87;
  const FALLBACK_SUB_EM = 1.6;              // 量不到實際大小時：一欄的寬度（字寬 1.16 + 欄距 0.44）
  const FALLBACK_SUB_LATIN_EM = 2.05;       // 量不到實際大小時：有橫躺英文的那一欄會寬一點
  // 換欄時的標點規則：開頭類的標點不放在欄尾，結尾類的標點（含長音、小假名）不放在欄首
  const OPENING_PUNCT = /^[「『（(\[［{｛〈《【〔〖“‘]$/u;
  const CLOSING_PUNCT = /^[」』）)\]］}｝〉》】〕〗”’、。，．,.!?！？；;：:…‥・·～~—–ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]$/u;
  const BREAK_AFTER_PUNCT = /^[」』）)\]］}｝〉》】〕〗”’、。，．,.!?！？；;：:…‥～~—–]$/u;
  const ROUGH = 6; // 換欄排得很勉強時加的分數：剩一個字、標點落在不該落的地方、或某一欄要縮到 85% 以下
  const ASCII_DIGIT = /^[0-9]$/;
  const NUMBER_JOINER = /^[.,:\/\-]$/;      // 3.14、12:30 這類數字不拆開來並排
  const DEFAULT_MAX_LINES = 4;
  const MIN_MAX_LINES = 1;
  const MAX_MAX_LINES = 6;
  const GHOST_BLUR = [0, 1.2, 2.4, 3.8];   // 依 age 的模糊 px
  const GHOST_OPACITY = [1, 0.6, 0.38, 0.2];
  const GHOST_RISE_PX = 6;    // sen 外觀殘影每級上飄量（fuda 不飄）
  const DEAD_REMOVE_MS = 750; // 淡出後移除 DOM 的延遲（略大於 CSS transition）
  const EDGE_GAP_PX = 8;
  const COLLISION_GAP_PX = 16; // 兩句之間至少隔這個數字的兩倍
  const FINE_X_STEPS = 24;     // 車道之間再細找的位置數
  const FINE_Y_STEPS = 8;
  const LANE_COUNT = 4;
  const OUTER_EDGE_PERCENT = 9; // 最外側車道跟畫面邊緣的距離（沿用原本 9%）
  const DEFAULT_SAFE_MARGIN = 11; // 沿用原本 LEFT_LANES/RIGHT_LANES 隱含的中央留白（39~61）
  const MIN_SAFE_MARGIN = 5;
  const MAX_SAFE_MARGIN = 25;
  const TOP_RATIOS = [0.04, 0.23, 0.42, 0.61];

  /** 依「中央安全距離」百分比算出左右車道位置；margin 越大，中央留白越寬。 */
  function computeLanes(safeMargin) {
    const leftMax = 50 - safeMargin;
    const rightMin = 50 + safeMargin;
    const leftLanes = [];
    const rightLanes = [];
    for (let i = 0; i < LANE_COUNT; i += 1) {
      const t = i / (LANE_COUNT - 1);
      leftLanes.push(OUTER_EDGE_PERCENT + t * (leftMax - OUTER_EDGE_PERCENT));
      rightLanes.push((100 - OUTER_EDGE_PERCENT) - t * ((100 - OUTER_EDGE_PERCENT) - rightMin));
    }
    return { leftLanes, rightLanes };
  }

  function currentSafeMargin() {
    const parsed = Math.round(Number(document.body.dataset.columnflowSafeMargin));
    if (!Number.isFinite(parsed)) return DEFAULT_SAFE_MARGIN;
    return Math.max(MIN_SAFE_MARGIN, Math.min(MAX_SAFE_MARGIN, parsed));
  }

  let rootEl = null;
  let guideEl = null; // 中央安全區可視化——只在面板即時預覽（body.preview-mode）顯示，OBS 正式輸出不會看到
  let guideMargin = null;
  let cols = new Map();       // planOrdinal -> { el, glyphs: [{el, startMs}], age, onCount }
  let plans = [];
  let plansForLines = null;
  let plansKey = '';
  let variantApplied = '';

  /** 建立／更新中央安全區的可視化引導線，讓使用者調整安全距離時看得到邊界在哪。 */
  function syncSafeZoneGuide(safeMargin) {
    if (!rootEl) return;
    if (guideMargin === safeMargin && guideEl) return;
    guideMargin = safeMargin;
    if (!guideEl) {
      guideEl = document.createElement('div');
      guideEl.className = 'cf-safe-zone-guide';
      guideEl.innerHTML = '<span class="cf-safe-zone-band"></span>'
        + '<span class="cf-safe-zone-line cf-safe-zone-line-left"></span>'
        + '<span class="cf-safe-zone-line cf-safe-zone-line-right"></span>'
        + '<span class="cf-safe-zone-label">安全距離：中央保留區，直行不會跨入</span>';
      rootEl.appendChild(guideEl);
    }
    guideEl.style.setProperty('--cf-safe-left', `${50 - safeMargin}%`);
    guideEl.style.setProperty('--cf-safe-right', `${50 + safeMargin}%`);
  }

  function getCssVar(name, fallback) {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }

  function fontPxFromSettings() {
    const px = parseFloat(getCssVar('--display-font-size', '34'));
    return Number.isFinite(px) && px > 0 ? Math.min(px, 96) : 34;
  }

  /** 直行可用高度跟著顯示區縮放，所以上下邊距設定也會重算斷行。 */
  function availableColumnHeight() {
    const vh = (rootEl && rootEl.clientHeight) || window.innerHeight || 720;
    return Math.max(1, vh * 0.86);
  }

  const VARIANTS = ['sen', 'fuda'];
  function currentVariant() {
    const value = document.body.dataset.columnflowVariant;
    return VARIANTS.includes(value) ? value : 'sen';
  }

  // 漂字（drift）進場：四角輪替方向 + 依動畫強度縮放的距離／模糊／旋轉／時長，
  // 全部讀共用的 LyricMotion.quadDrift（跟 particle 模板同一份規格，數字不重複硬寫）。
  // 純 CSS keyframe 驅動（.cf-ent-drift .cf-g.cf-on 觸發），沿用本模板「class 切換 + CSS」的作法。
  const QUAD_DRIFT = LyricMotion.quadDrift || null;

  // 逐字進場效果：獨立一欄，可疊在 sen／fuda 任一外觀上。
  const ENTRANCES = ['native', 'drift'];
  function currentEntrance() {
    const value = document.body.dataset.columnflowEntrance;
    // kernel 是舊快取、還沒有 quadDrift 時，drift 沒有方向規格可用，安全退回 native——
    // 不在這裡另外硬寫一份方向表當備援，否則兩份數字遲早會走鐘（就是這次重構要解決的事）。
    if (value === 'drift' && !QUAD_DRIFT) return 'native';
    return ENTRANCES.includes(value) ? value : 'native';
  }
  let entranceApplied = '';
  const CF_INTENSITY = ['calm', 'normal', 'chaotic'];
  let intensityApplied = '';
  function currentIntensity() {
    const v = document.body.dataset.lyricIntensity;
    return CF_INTENSITY.includes(v) ? v : 'normal';
  }
  function syncIntensity() {
    if (!rootEl) return;
    const v = currentIntensity();
    if (v === intensityApplied) return;
    intensityApplied = v;
    CF_INTENSITY.forEach((n) => rootEl.classList.toggle(`cf-int-${n}`, n === v));
    // CSS 仍負責直書句流本身的動畫，但強度數值改讀 Motion Kernel 的同一份規格；
    // particle 也讀這份規格，因此兩邊不會再各自漂出不同手感。
    if (QUAD_DRIFT) {
      const cfg = QUAD_DRIFT.intensity(v);
      rootEl.style.setProperty('--cf-drift-dist', String(cfg.dist));
      rootEl.style.setProperty('--cf-drift-blur', String(cfg.blur));
      rootEl.style.setProperty('--cf-drift-rot', String(cfg.rot));
      rootEl.style.setProperty('--cf-drift-dur', `${cfg.durMs}ms`);
    }
  }

  function currentPlacement() {
    const value = document.body.dataset.columnflowPlacement;
    return ['left', 'right', 'split'].includes(value) ? value : 'split';
  }

  function currentMaxLines() {
    const parsed = Math.round(Number(document.body.dataset.columnflowMaxLines));
    if (!Number.isFinite(parsed)) return DEFAULT_MAX_LINES;
    return Math.max(MIN_MAX_LINES, Math.min(MAX_MAX_LINES, parsed));
  }

  // ─── 佈局計畫：整首歌攤平成「直行計畫」陣列（只含有文字的行）───

  // ─── 英文排法 ───
  // 直排裡的英文照一般直排書的慣例「整個字橫躺」（順時針轉 90 度、字母照原本的寬度排），
  // 不再一個字母佔一格。單獨一個字母、或夾在中文裡的一兩位數字，維持直立佔一格。
  function latinMode() {
    const value = document.body.dataset.columnflowLatin;
    return value === 'upright' ? 'upright' : 'sideways';
  }

  let measureCtx = null;
  let measureFont = '';
  function measureContext(fontPx) {
    try {
      if (!measureCtx && typeof document.createElement === 'function') {
        const canvas = document.createElement('canvas');
        measureCtx = canvas.getContext ? canvas.getContext('2d') : null;
      }
      if (!measureCtx || !rootEl) return null;
      const cs = getComputedStyle(rootEl);
      const font = `${cs.fontWeight || 600} ${fontPx}px ${cs.fontFamily || 'serif'}`;
      if (font !== measureFont) { measureCtx.font = font; measureFont = font; }
      return measureCtx;
    } catch (e) { return null; }
  }

  function sidewaysAdvanceEm(char, fontPx) {
    try {
      const ctx = measureContext(fontPx);
      if (!ctx) return SIDEWAYS_FALLBACK_ADVANCE_EM;
      const width = ctx.measureText(char).width;
      if (!(width > 0)) return SIDEWAYS_FALLBACK_ADVANCE_EM;
      return width / fontPx + 0.06; // 加上 .cf-col 的 letter-spacing
    } catch (e) { return SIDEWAYS_FALLBACK_ADVANCE_EM; }
  }

  /**
   * 橫躺的英文要對齊中文字的中線。瀏覽器會把英文的「基線」放在直行的中線上，
   * 所以整個字看起來偏右；這裡依實際字型量出要往回推多少（字型不同，量出來的值也不同）。
   */
  let latinShiftKey = '';
  // 只保留這份排版用過的橫字與量出的原始字寬；不為測試字型重掃整首。
  const sidewaysWidths = new Map();
  let plansFontPx = 0;
  let plansLatinWidth = 0;
  let plansFont = '';
  let plansMetrics = null;
  const LATIN_PROBE = 'Hamburgefonstiv 0123456789';
  function latinProbeWidth(fontPx) {
    try {
      measureFont = ''; // 字型可能剛換，強迫 canvas 重新套一次
      const ctx = measureContext(fontPx);
      return ctx ? Math.round(ctx.measureText(LATIN_PROBE).width * 10) : 0;
    } catch (e) { return 0; }
  }
  // 英文字母的寬度跟字型有關：字型晚一步才載入完成時，要照新字型重排一次，
  // 不然欄高會跟一開始量的不一樣。只有「英文字寬真的變了」才重排——
  // 全中文的歌、或只是多載了一批中文字，都不動。
  // 中文字的格子大小通常跟字型無關，但還是量一次確認：真的變了（例如換到直排間距不同的字型）也要重排。
  function onFontsChanged() {
    if (!plansFontPx) return;
    const latinMoved = sidewaysWidths.size && latinProbeWidth(plansFontPx) !== plansLatinWidth;
    if (!columnMetricsMoved() && !latinMoved) return;
    latinShiftKey = '';
    plansKey = '';
  }
  function columnMetricsMoved() {
    const now = measureColumnMetrics(plansFontPx);
    return !!plansMetrics && ['cellPx', 'subPx', 'subLatinPx'].some((name) => Math.abs(now[name] - plansMetrics[name]) > 0.2);
  }

  // 已安裝的字型切換不一定觸發 loadingdone。設定更新時核對字族、字重，
  // 再比實際用字（抽樣總寬相同，不代表每個字一樣寬）。逐鍵輸入尚未命中時不拆欄。
  function installedFontMoved() {
    if (!sidewaysWidths.size || !measureContext(plansFontPx) || measureFont === plansFont) return false;
    for (const [char, width] of sidewaysWidths) {
      if (sidewaysAdvanceEm(char, plansFontPx) !== width) return true;
    }
    syncLatinShift(plansFontPx); // 同寬仍可能需要更新橫字基線
    plansLatinWidth = latinProbeWidth(plansFontPx);
    plansFont = measureFont;
    return columnMetricsMoved();
  }
  function syncLatinShift(fontPx) {
    if (!rootEl) return;
    const ctx = measureContext(fontPx);
    const key = `${measureFont}|${ctx ? 1 : 0}`;
    if (key === latinShiftKey) return;
    latinShiftKey = key;
    let boxShift = 0.36; // 整塊（字札的底）往回推的量
    let body = 0.31;     // 字母本體中心離基線的距離
    try {
      if (ctx) {
        const cap = ctx.measureText('H');
        const low = ctx.measureText('x');
        const ascent = cap.fontBoundingBoxAscent;
        const descent = cap.fontBoundingBoxDescent;
        if (ascent > 0 && descent >= 0) boxShift = (ascent - descent) / 2 / fontPx;
        if (cap.actualBoundingBoxAscent > 0 && low.actualBoundingBoxAscent > 0) {
          body = (cap.actualBoundingBoxAscent + low.actualBoundingBoxAscent) / 4 / fontPx;
        }
      }
    } catch (e) { /* 量不到就用預設值 */ }
    rootEl.style.setProperty('--cf-w-shift', `${boxShift.toFixed(3)}em`);
    rootEl.style.setProperty('--cf-lat-nudge', `${(boxShift - body).toFixed(3)}em`);
  }

  /** 把連續的英文／數字標成「橫躺的字」，並算出每個字母在欄內佔多高（單位 em）。 */
  function markSidewaysWords(glyphs, fontPx) {
    if (latinMode() !== 'sideways') return;
    syncLatinShift(fontPx);
    const tagPerWord = currentVariant() === 'fuda';
    let wordId = 0;
    let i = 0;
    // 英文裡的標點（逗號、撇號、引號…）跟著英文字一起橫躺，不然 don't 會被拆成三塊
    const glue = (g) => LATIN_GLUE.test(g.char);
    while (i < glyphs.length) {
      if (!glyphs[i].latin && !glue(glyphs[i])) { i += 1; continue; }
      let j = i;
      let latinCount = 0;
      while (j < glyphs.length && (glyphs[j].latin || glue(glyphs[j]))) { if (glyphs[j].latin) latinCount += 1; j += 1; }
      if (latinCount === 0) { i = j; continue; }
      // 開頭的引號跟後面的字算同一個字：把字距移到引號前面
      for (let k = i; k < j - 1; k += 1) {
        if (!glyphs[k].latin && !glyphs[k].wordGapBefore && glyphs[k + 1].wordGapBefore && OPENING_GLUE.test(glyphs[k].char)) {
          glyphs[k].wordGapBefore = true;
          delete glyphs[k + 1].wordGapBefore;
        }
      }
      const run = glyphs.slice(i, j);
      const text = run.map((g) => g.char).join('');
      // 單一字母直立；一兩位數字（例如「第 2 次」「24 小時」）也直立，比較像直排書
      const keepUpright = latinCount === 1 && run.length === 1 || (run.length <= 2 && DIGIT_ONLY.test(text));
      if (!keepUpright) {
        for (let k = 0; k < run.length; k += 1) {
          const startsWord = k === 0 || run[k].wordGapBefore;
          if (startsWord) wordId += 1;
          run[k].sideways = true;
          run[k].wordId = wordId;
          run[k].em = sidewaysAdvanceEm(run[k].char, fontPx);
          sidewaysWidths.set(run[k].char, run[k].em);
          if (startsWord && tagPerWord) run[k].em += FUDA_WORD_TAG_EM;
        }
        run[0].sidewaysRunStart = i > 0;
        run[run.length - 1].sidewaysRunEnd = j < glyphs.length;
        if (i > 0) run[0].em += SIDEWAYS_EDGE_GAP_EM;
        if (j < glyphs.length) run[run.length - 1].em += SIDEWAYS_EDGE_GAP_EM;
      }
      i = j;
    }
  }

  /**
   * 夾在中文裡的兩位數字（例如「24 小時」）並排擠在同一格，直排書都這樣排。
   * 只處理剛好兩位的半形數字；一位數照舊一格，三位以上照舊（有英文的句子裡橫躺）。
   * 回傳新的字陣列；owners[n] 是原本第 n 個字現在歸在哪個字上。
   */
  function combineDigitPairs(glyphs) {
    const owners = glyphs.slice();
    if (latinMode() !== 'sideways') return { glyphs, owners };
    const isDigit = (g) => !!g && !g.sideways && ASCII_DIGIT.test(g.char);
    const out = [];
    let i = 0;
    while (i < glyphs.length) {
      const g = glyphs[i];
      if (!isDigit(g)) { out.push(g); i += 1; continue; }
      let j = i + 1;
      while (j < glyphs.length && isDigit(glyphs[j]) && !glyphs[j].spaceBefore) j += 1;
      const before = glyphs[i - 1];
      const after = glyphs[j];
      const partOfNumber = (!g.spaceBefore && before && NUMBER_JOINER.test(before.char) && isDigit(glyphs[i - 2]))
        || (after && !after.spaceBefore && NUMBER_JOINER.test(after.char) && isDigit(glyphs[j + 1]));
      if (j - i === 2 && !partOfNumber) {
        // 兩個數字合成一個字：跟著第一個數字的時間亮，佔一格
        const pair = { ...g, char: g.char + glyphs[i + 1].char, endMs: glyphs[i + 1].endMs, combine: true };
        owners[i] = pair;
        owners[i + 1] = pair;
        out.push(pair);
      } else {
        for (let k = i; k < j; k += 1) out.push(glyphs[k]);
      }
      i = j;
    }
    return { glyphs: out, owners };
  }

  /**
   * 量一個直立字實際佔多高、一欄實際多寬（外觀不同、字級不同，數字都不一樣）。
   * 排版只在換歌或改設定時重算，所以這裡每次重量一次就好，不放進逐幀的路徑。
   */
  function measureColumnMetrics(fontPx) {
    const fallback = {
      cellPx: fontPx * COLUMN_GLYPH_ADVANCE_EM,
      subPx: fontPx * FALLBACK_SUB_EM,
      subLatinPx: fontPx * FALLBACK_SUB_LATIN_EM,
    };
    if (!rootEl) return fallback;
    try {
      const SAMPLE = 20;
      const col = document.createElement('div');
      col.className = 'cf-col';
      col.style.visibility = 'hidden';
      col.style.left = '0px';
      col.style.top = '0px';
      col.style.fontSize = `${fontPx}px`;
      const glyph = (char, className) => {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = char;
        return span;
      };
      const plain = document.createElement('div');
      plain.className = 'cf-sub';
      for (let i = 0; i < SAMPLE; i += 1) plain.appendChild(glyph('永', 'cf-g'));
      const mixed = document.createElement('div');
      mixed.className = 'cf-sub';
      mixed.appendChild(glyph('永', 'cf-g'));
      const word = document.createElement('span');
      word.className = 'cf-w';
      word.appendChild(glyph('H', 'cf-g cf-lat'));
      word.appendChild(glyph('g', 'cf-g cf-lat'));
      mixed.appendChild(word);
      col.appendChild(plain);
      col.appendChild(mixed);
      rootEl.appendChild(col);
      const cellPx = plain.offsetHeight / SAMPLE;
      const plainWidth = plain.offsetWidth;
      const mixedWidth = mixed.offsetWidth;
      const colWidth = col.offsetWidth;
      rootEl.removeChild(col);
      if (!(cellPx > 0) || !(plainWidth > 0) || !(mixedWidth > 0) || !(colWidth > 0)) return fallback;
      const margin = Math.max(0, (colWidth - plainWidth - mixedWidth) / 2);
      return { cellPx, subPx: plainWidth + margin, subLatinPx: Math.max(plainWidth, mixedWidth) + margin };
    } catch (e) { return fallback; }
  }

  // ─── 換欄 ───
  // 切段單位是「一個直立字」或「一整個橫躺的英文字」——英文字不會被從中間切開。
  function buildUnits(glyphs, fontPx, metrics) {
    const units = [];
    for (const glyph of glyphs) {
      const last = units[units.length - 1];
      const px = glyph.sideways ? glyph.em * fontPx : metrics.cellPx;
      if (glyph.sideways && last && last.wordId === glyph.wordId) {
        last.glyphs.push(glyph);
        last.px += px;
      } else {
        units.push({
          glyphs: [glyph],
          px,
          gapPx: glyph.wordGapBefore ? LATIN_WORD_GAP_EM * fontPx : 0, // 在欄首時不算（換欄本身就把字隔開了）
          wordId: glyph.sideways ? glyph.wordId : -1,
        });
      }
    }
    return units;
  }

  function unitsHeightPx(units) {
    let px = 0;
    units.forEach((unit, i) => { px += unit.px + (i > 0 ? unit.gapPx : 0); });
    return px;
  }

  /**
   * 在這兩個字之間換欄有多不自然：0 最自然，數字越大越要避開。
   * 這些數字是拿來跟「兩欄不一樣高」比的（見 wrapUnits）：為了斷在標點後，
   * 可以接受兩欄差到大約 13 比 7；為了不切開一個詞，可以接受差到大約 12 比 8。
   */
  function breakPenalty(prev, next) {
    if (OPENING_PUNCT.test(prev.char) || CLOSING_PUNCT.test(next.char)) return ROUGH;
    if (BREAK_AFTER_PUNCT.test(prev.char) || OPENING_PUNCT.test(next.char)) return 0; // 標點後、上引號前
    const prevAlnum = LATIN_OR_DIGIT.test(prev.char);
    const nextAlnum = LATIN_OR_DIGIT.test(next.char);
    // 英文字跟英文字之間的空白、中文句子裡拿來分段的空白，都是自然的斷點；
    // 「氣溫 21 度」這種數字或英文旁邊的空白只是排版習慣，當成一般的詞邊界就好
    if (next.wordGapBefore || (next.spaceBefore && prevAlnum === nextAlnum)) return 0.02;
    // 舊的直立英文排法沒有「整個字」的單位，只能盡量不切在字中間
    if (prevAlnum && nextAlnum) return 1.2;
    if (next.wordStart || next.spaceBefore || prevAlnum !== nextAlnum) return 0.2;
    return 0.3;
  }

  /**
   * 把一句切成幾欄：欄數取最少，每欄的高度盡量平均（14 個字切成 7＋7，不是 11＋3），
   * 並且盡量斷在自然的地方。capPx 是一欄最多能排多高（已經算進可以縮小的那一點）；
   * fit 是整句最多能多寬、一欄多寬，用來處理「欄數多到太寬」的句子。
   */
  function wrapUnits(units, capPx, fit) {
    const n = units.length;
    const sum = [0];
    const count = [0];
    for (let i = 0; i < n; i += 1) {
      sum.push(sum[i] + units[i].px + units[i].gapPx);
      count.push(count[i] + units[i].glyphs.length);
    }
    const height = (a, b) => sum[b] - sum[a] - units[a].gapPx;
    const total = height(0, n);
    if (n < 2 || total <= capPx) return [units];
    const penalty = [0];
    for (let i = 1; i < n; i += 1) {
      const before = units[i - 1].glyphs;
      penalty.push(breakPenalty(before[before.length - 1], units[i].glyphs[0]));
    }
    const fullPx = capPx * MIN_LINE_SCALE; // 不用縮小就放得下的高度
    let cap = capPx;
    const solve = (columnCount) => {
      const target = total / columnCount;
      const columnCost = (a, b) => {
        const h = height(a, b);
        const off = (h - target) / target;
        let cost = off * off;
        if (h > fullPx) cost += 3 * (h / fullPx - 1);             // 這一欄會害整句縮小：能不縮就不縮
        if (h > cap + 0.5) cost += ROUGH + 50 * (h - cap) / cap; // 這一欄會縮到 85% 以下
        const glyphCount = count[b] - count[a];
        if (b === n) {
          // 最後一欄不要只剩一個字，最好有三個字以上
          if (glyphCount < 2) cost += ROUGH; else if (glyphCount < 3) cost += 0.4;
        } else {
          if (glyphCount < 2) cost += 1.5;
          cost += penalty[b];
        }
        return cost;
      };
      // best[j]：前 j 個單位排成目前欄數的最小代價；from 記下每一欄從哪裡開始
      let best = new Array(n + 1).fill(Infinity);
      best[0] = 0;
      const from = [];
      for (let c = 1; c <= columnCount; c += 1) {
        const next = new Array(n + 1).fill(Infinity);
        const start = new Array(n + 1).fill(-1);
        for (let j = c; j <= n - (columnCount - c); j += 1) {
          for (let a = c - 1; a < j; a += 1) {
            if (best[a] === Infinity) continue;
            const cost = best[a] + columnCost(a, j);
            if (cost < next[j]) { next[j] = cost; start[j] = a; }
          }
        }
        from.push(start);
        best = next;
      }
      const cuts = [n];
      for (let c = columnCount - 1; c >= 0; c -= 1) cuts.unshift(from[c][cuts[0]]);
      return { cost: best[n], cuts };
    };
    const fewest = Math.min(n, Math.ceil(total / capPx));
    let plan = solve(fewest);
    // 最少欄數排不好（例如會剩一個字，或被很長的英文字卡住）才多給一欄
    if (plan.cost >= ROUGH && fewest < n) {
      const roomier = solve(fewest + 1);
      if (roomier.cost + 0.3 < plan.cost) plan = roomier;
    }
    // 欄數多到整句太寬時，整句會被等比縮小；縮小後每欄其實排得下更多字，
    // 這時改用比較少的欄數，字反而比較大。一欄一欄減，減到字不再變大為止。
    if (fit && fit.subPx > 0) {
      const widthScale = (cuts) => fit.maxWidthPx / ((cuts.length - 1) * fit.subPx);
      const heightScale = (cuts) => {
        let tallest = 1;
        for (let i = 0; i < cuts.length - 1; i += 1) tallest = Math.max(tallest, height(cuts[i], cuts[i + 1]));
        return fullPx / tallest;
      };
      cap = Infinity;
      while (plan.cuts.length > 2 && widthScale(plan.cuts) < Math.min(1, heightScale(plan.cuts))) {
        const fewer = solve(plan.cuts.length - 2);
        if (Math.min(widthScale(fewer.cuts), heightScale(fewer.cuts)) <= widthScale(plan.cuts) + 0.001) break;
        plan = fewer;
      }
    }
    const segments = [];
    for (let i = 0; i < plan.cuts.length - 1; i += 1) segments.push(units.slice(plan.cuts[i], plan.cuts[i + 1]));
    return segments;
  }

  /** 標出每個「詞」的第一個字（例如「我們」「不會」），換欄時盡量不把詞切開。只有要換欄的句子才算。 */
  function markWordStarts(words, owners) {
    if (typeof LyricMotion.buildDisplayWords !== 'function') return;
    try {
      let n = 0;
      for (const word of LyricMotion.buildDisplayWords(words)) {
        let first = true;
        for (const g of word.graphemes) {
          if (/\s/u.test(g.char)) continue;
          if (first && owners[n]) owners[n].wordStart = true;
          first = false;
          n += 1;
        }
      }
    } catch (e) { /* 分不出詞就當作每個字都能斷 */ }
  }

  function buildPlans(lines, fontPx, maxLines) {
    sidewaysWidths.clear();
    const out = [];
    const metrics = measureColumnMetrics(fontPx);
    plansMetrics = metrics;
    // 一欄最多能排多高：只超出一點點的句子寧可整句縮小也不換欄，
    // 所以上限是「縮到最小後剛好放得下」的高度。用實際量到的字高來算。
    const capPx = availableColumnHeight() / MIN_LINE_SCALE;
    const maxWidthPx = maxLineWidthPx();
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li];
      if (!line || !line.text) continue;
      const words = LyricMotion.ensureWordTimings(line, lines, li);
      const rawGlyphs = [];
      const hasLatin = /\p{Script=Latin}/u.test(line.text);
      let runHasLatin = false;
      let spaceAfterLatin = false;
      let spaceBefore = false;
      for (const w of words) {
        for (const g of LyricMotion.buildGraphemeTimings(w)) {
          if (/\s/u.test(g.char)) {
            if (runHasLatin) spaceAfterLatin = true;
            runHasLatin = false;
            spaceBefore = rawGlyphs.length > 0;
            continue;
          }
          const latin = hasLatin && LATIN_OR_DIGIT.test(g.char);
          // Keep a real separator between Latin runs without making it an animated glyph.
          rawGlyphs.push({
            ...g,
            latin,
            ...(spaceAfterLatin && latin ? { wordGapBefore: true } : null),
            ...(spaceBefore ? { spaceBefore: true } : null), // 原文這裡有空白：換欄時是自然的斷點
          });
          spaceAfterLatin = false;
          spaceBefore = false;
          runHasLatin ||= latin;
        }
      }
      if (rawGlyphs.length === 0) continue;
      markSidewaysWords(rawGlyphs, fontPx);
      const { glyphs, owners } = combineDigitPairs(rawGlyphs);

      const ord = out.length;
      const page = Math.floor(ord / maxLines);
      const slot = ord % maxLines;
      // seed 讓相鄰句的左右落點穩定但不固定。
      const seed = li * 131 + page * 977;
      const layoutSlot = (slot + Math.floor(hashNoise(page, 5) * maxLines)) % maxLines;
      // 直書只落在左右保留區；split 交錯側別，避免所有句子擠在同一側。
      const placement = currentPlacement();
      const side = placement === 'split'
        ? (layoutSlot % 2 === 0 ? 'left' : 'right')
        : placement;
      const lane = placement === 'split' ? Math.floor(layoutSlot / 2) : layoutSlot;
      const row = (Math.floor(hashNoise(seed, 2) * TOP_RATIOS.length) + Math.floor(layoutSlot / 2)) % TOP_RATIOS.length;

      // 超長句才換欄，段與段在直書流裡自然往左續接。
      const units = buildUnits(glyphs, fontPx, metrics);
      if (units.length > 1 && unitsHeightPx(units) > capPx) markWordStarts(words, owners);
      const unitSegments = wrapUnits(units, capPx, {
        maxWidthPx,
        subPx: (units.some((unit) => unit.wordId >= 0) ? metrics.subLatinPx : metrics.subPx) + 1,
      });
      const segments = unitSegments.map((segment) => segment.flatMap((unit) => unit.glyphs));

      out.push({
        ord,
        lineIndex: li,
        page,
        side,
        lane,
        row,
        segments,
        startMs: glyphs[0].startMs,
        // 以下由 layoutPlans 填：這一句實際多大、放在哪裡、會被第幾句擠掉
        heightPx: Math.max(...unitSegments.map(unitsHeightPx)),
        widthPx: unitSegments.reduce((total, segment) => total
          + (segment.some((unit) => unit.wordId >= 0) ? metrics.subLatinPx : metrics.subPx) + 1, 0),
        scale: 1,
        box: null,
        hideAt: Infinity,
      });
    }
    layoutPlans(out, fontPx, maxLines);
    return out;
  }

  // ─── 落點 ───
  // 整首歌每一句放在哪裡，在排版時就照順序一次算完（只做加減乘除，不碰畫面）：
  // 每一句只看「它出現時還留在畫面上的前幾句」來找空位，所以結果只跟歌詞和設定有關，
  // 跟怎麼播到這裡無關——正常播、倒帶、跳轉，同一個時間點看到的畫面都一樣。
  function boxesTooClose(left, top, width, height, other, gap) {
    return left < other.left + other.width + gap && other.left < left + width + gap
      && top < other.top + other.height + gap && other.top < top + height + gap;
  }

  /** 一句最多能佔多寬：不超過畫面的 38%，也不超過單側保留區（中央安全區到畫面邊緣）。 */
  function maxLineWidthPx() {
    const rootWidth = rootEl ? rootEl.clientWidth : 0;
    if (!(rootWidth > 0)) return Infinity;
    return Math.max(1, Math.min(rootWidth * 0.38, rootWidth * (50 - currentSafeMargin()) / 100 - EDGE_GAP_PX));
  }

  function layoutPlans(list, fontPx, maxLines) {
    const rootWidth = rootEl ? rootEl.clientWidth : 0;
    const rootHeight = rootEl ? rootEl.clientHeight : 0;
    if (!(rootWidth > 0) || !(rootHeight > 0)) return;
    const available = availableColumnHeight();
    const safeMargin = currentSafeMargin();
    const lanes = computeLanes(safeMargin);
    const placement = currentPlacement();
    const gap = Math.max(COLLISION_GAP_PX * 2, Math.round(fontPx * 0.6));
    // 素筆外觀的殘影會慢慢往上飄，最上面要先留這段，不然會飄出畫面
    const rise = currentVariant() === 'fuda' ? 0 : GHOST_RISE_PX * (GHOST_BLUR.length - 1);
    // 中央安全區的硬邊界（px）：不管句子多長、多少段續接，欄位都不得跨進這條線。
    const centerLeftLimitPx = rootWidth * (50 - safeMargin) / 100;
    const centerRightLimitPx = rootWidth * (50 + safeMargin) / 100;
    const maxWidthPx = maxLineWidthPx();

    for (const plan of list) {
      // 太高或太寬的句子等比縮小到放得下（最小 8px）
      const scale = Math.max(8 / fontPx, Math.min(1,
        available / Math.max(1, plan.heightPx),
        maxWidthPx / Math.max(1, plan.widthPx)));
      const width = Math.ceil(plan.widthPx * scale);
      const height = Math.ceil(plan.heightPx * scale) + 1;
      const topMax = Math.max(0, Math.floor(rootHeight - height - EDGE_GAP_PX));
      const topMin = Math.min(EDGE_GAP_PX + rise, topMax);
      const clampTop = (y) => Math.round(Math.max(topMin, Math.min(topMax, y)));

      // 這一句出現時還在畫面上的舊句（已經被擠掉的不算）
      const older = [];
      for (let ord = Math.max(0, plan.ord - (maxLines - 1)); ord < plan.ord; ord += 1) {
        if (list[ord].box && list[ord].hideAt === Infinity) older.push(list[ord]);
      }
      // 同一刻剛好輪到淡出的那一句：能避開就避開，避不開也沒關係（它馬上就不見了）
      const leaving = plan.ord - maxLines >= 0 ? list[plan.ord - maxLines] : null;
      const fading = leaving && leaving.box && leaving.hideAt === Infinity ? [leaving] : [];

      // 每一側可以試的位置只算一次，後面幾輪共用
      const spotsBySide = {};
      const positions = (side) => {
        if (spotsBySide[side]) return spotsBySide[side];
        const xMin = Math.ceil(side === 'left' ? EDGE_GAP_PX : Math.max(EDGE_GAP_PX, centerRightLimitPx));
        const xMax = Math.max(xMin, Math.floor((side === 'left' ? centerLeftLimitPx : rootWidth - EDGE_GAP_PX) - width));
        const clampLeft = (x) => Math.round(Math.max(xMin, Math.min(xMax, x)));
        const sideLanes = side === 'left' ? lanes.leftLanes : lanes.rightLanes;
        // 左側欄位用左緣定位，右側欄位用右緣定位：同一個百分比不會因句子變長而推出畫面。
        const laneXs = sideLanes.map((_, i) => {
          const laneX = rootWidth * sideLanes[(plan.lane + i) % sideLanes.length] / 100;
          return clampLeft(side === 'right' ? laneX - width : laneX);
        });
        const rowYs = TOP_RATIOS.map((_, i) => clampTop(rootHeight * TOP_RATIOS[(plan.row + i) % TOP_RATIOS.length]));
        // 車道以外再細找：平均撒一些位置，再加上「剛好貼著某一句旁邊／上下」的位置
        const xs = new Set(laneXs);
        const ys = new Set(rowYs);
        for (let i = 0; i <= FINE_X_STEPS; i += 1) xs.add(clampLeft(xMin + (xMax - xMin) * i / FINE_X_STEPS));
        for (let i = 0; i <= FINE_Y_STEPS; i += 1) ys.add(clampTop(topMin + (topMax - topMin) * i / FINE_Y_STEPS));
        older.concat(fading).forEach((other) => {
          xs.add(clampLeft(other.box.left + other.box.width + gap));
          xs.add(clampLeft(other.box.left - gap - width));
          ys.add(clampTop(other.box.top + other.box.height + gap));
          ys.add(clampTop(other.box.top - gap - height));
        });
        spotsBySide[side] = { laneXs, rowYs, xs: Array.from(xs), ys: Array.from(ys) };
        return spotsBySide[side];
      };

      const findFree = (side, obstacles) => {
        const spots = positions(side);
        const free = (x, y) => !obstacles.some((other) => boxesTooClose(x, y, width, height, other.box, gap));
        // 先照原本的車道跟高度找，畫面沒擠的時候看起來跟以前一樣
        for (const x of spots.laneXs) for (const y of spots.rowYs) if (free(x, y)) return { left: x, top: y };
        // 車道都被佔了：找離原本落點最近的空位
        let best = null;
        for (const x of spots.xs) {
          const sideways = Math.abs(x - spots.laneXs[0]);
          if (best && sideways >= best.distance) continue;
          // 先挑出左右會碰到的舊句，上下只要跟這幾句比（大多數位置一句都碰不到）
          const beside = obstacles.filter((other) => x < other.box.left + other.box.width + gap && other.box.left < x + width + gap);
          for (const y of spots.ys) {
            const distance = sideways + Math.abs(y - spots.rowYs[0]) * 0.5;
            if (best && distance >= best.distance) continue;
            if (!beside.some((other) => y < other.box.top + other.box.height + gap && other.box.top < y + height + gap)) best = { left: x, top: y, distance };
          }
        }
        return best;
      };

      // 真的沒有空位：新句優先，找一個「擋到的舊句最少、最舊」的位置
      const leastHarm = (side) => {
        const spots = positions(side);
        let chosen = null;
        for (const x of spots.xs) {
          const beside = older.filter((other) => x < other.box.left + other.box.width + gap && other.box.left < x + width + gap);
          for (const y of spots.ys) {
            let harm = 0;
            for (const other of beside) {
              if (y < other.box.top + other.box.height + gap && other.box.top < y + height + gap) harm += 2 ** (maxLines - (plan.ord - other.ord));
            }
            const distance = Math.abs(x - spots.laneXs[0]) + Math.abs(y - spots.rowYs[0]) * 0.5;
            if (!chosen || harm < chosen.harm || (harm === chosen.harm && distance < chosen.distance)) {
              chosen = { left: x, top: y, harm, distance };
            }
          }
        }
        return chosen;
      };

      // split 是兩側都能放：原本輪到的那一側沒位置，就先看另一側，還是沒有才擠掉舊句
      const sides = placement === 'split' ? [plan.side, plan.side === 'left' ? 'right' : 'left'] : [plan.side];
      let spot = null;
      for (const side of sides) {
        spot = (fading.length ? findFree(side, older.concat(fading)) : null) || findFree(side, older);
        if (spot) break;
      }
      if (!spot) {
        for (const side of sides) {
          const found = leastHarm(side);
          if (!spot || found.harm < spot.harm) spot = found; // 一樣糟的話留在原本輪到的那一側
        }
        for (const other of older) {
          if (boxesTooClose(spot.left, spot.top, width, height, other.box, gap)) other.hideAt = plan.ord;
        }
      }
      plan.scale = scale;
      plan.box = { left: spot.left, top: spot.top, width, height };
    }
  }

  function ensurePlans(lines, checkFont) {
    const fontPx = fontPxFromSettings();
    const maxLines = currentMaxLines();
    const safeMargin = currentSafeMargin();
    syncSafeZoneGuide(safeMargin);
    // 落點是照畫面的寬高算的，所以寬度變了也要重排
    const key = `${latinMode()}|${currentVariant()}|${currentEntrance()}|${currentPlacement()}|${maxLines}|${fontPx.toFixed(1)}|${Math.round(availableColumnHeight())}|${rootEl ? rootEl.clientWidth : 0}|${safeMargin}`;
    const sameLayout = plansForLines === lines && plansKey === key;
    if (sameLayout && !(checkFont && installedFontMoved())) return null;
    const previous = sameLayout ? new Map(cols) : null;
    plans = buildPlans(lines, fontPx, maxLines);
    plansFontPx = fontPx;
    plansLatinWidth = sidewaysWidths.size ? latinProbeWidth(fontPx) : 0;
    plansFont = measureFont;
    plansForLines = lines;
    plansKey = key;
    clearAllColumns(true);
    return previous;
  }

  function findPlanAtOrBefore(timeMs) {
    let lo = 0; let hi = plans.length - 1; let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (plans[mid].startMs <= timeMs) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  // ─── DOM ───

  /** 把直行放到排版時算好的位置；真的排出來比預留的位置大時，再照實際大小縮一點。 */
  function placeColumn(el, plan) {
    const box = plan.box;
    if (!box) return; // 畫面還沒有大小：先放著，等有大小時整個重排
    el.style.left = `${box.left}px`;
    el.style.top = `${box.top}px`;
    const fit = Math.min(1,
      (box.height + 0.5) / Math.max(1, el.offsetHeight),
      (box.width + 0.5) / Math.max(1, el.offsetWidth));
    if (fit < 1) {
      const size = parseFloat(el.style.fontSize) || parseFloat(getComputedStyle(el).fontSize);
      if (Number.isFinite(size) && size > 0) el.style.fontSize = `${Math.max(8, size * fit)}px`;
    }
  }

  function createColumn(plan, fontPx, previous) {
    const el = document.createElement('div');
    el.className = 'cf-col';
    el.style.left = '0px';
    el.style.top = '0px';
    const scale = plan.scale > 0 && plan.scale < 1 ? plan.scale : 1;
    el.style.fontSize = `${Number((fontPx * scale).toFixed(2))}px`;

    const isDrift = currentEntrance() === 'drift';
    let driftIdx = 0;
    const glyphEls = [];
    const wordEls = [];
    plan.segments.forEach((segment) => {
      const sub = document.createElement('div');
      sub.className = 'cf-sub';
      let wordEl = null;
      let wordId = -1;
      segment.forEach((g, gi) => {
        const span = document.createElement('span');
        span.className = g.sideways ? 'cf-g cf-lat' : (g.combine ? 'cf-g cf-tcy' : 'cf-g');
        span.textContent = g.char;
        if (gi > 0 && g.wordGapBefore) span.style.marginInlineStart = `${LATIN_WORD_GAP_EM}em`;
        else if (gi > 0 && g.sidewaysRunStart) span.style.marginInlineStart = `${SIDEWAYS_EDGE_GAP_EM}em`;
        if (g.sidewaysRunEnd && gi < segment.length - 1) span.style.marginInlineEnd = `${SIDEWAYS_EDGE_GAP_EM}em`;
        // 字札外觀的傾角（素筆外觀不讀這兩個變數，共存無害）
        const gSeed = plan.lineIndex * 97 + gi * 31;
        const direction = hashNoise(gSeed, 3) > 0.5 ? 1 : -1;
        const startRotation = direction * (18 + hashNoise(gSeed, 4) * 18);
        const restRotation = direction * hashNoise(gSeed, 5) * 2.6;
        span.style.setProperty('--cf-rotate-start', `${startRotation.toFixed(1)}deg`);
        span.style.setProperty('--cf-rotate-rest', `${restRotation.toFixed(1)}deg`);
        span.style.setProperty('--cf-entry-x', `${(0.12 + hashNoise(gSeed, 6) * 0.16).toFixed(2)}em`);
        span.style.setProperty('--cf-entry-y', `${(0.05 + hashNoise(gSeed, 7) * 0.14).toFixed(2)}em`);
        if (isDrift) {
          // 四角輪替方向；每字自己的旋轉正負由亂數種子決定。
          // isDrift 只有在 QUAD_DRIFT 存在時才會是 true（見 currentEntrance()），
          // 這裡不需要再判斷一次或另外準備備援方向表。
          const driftSpec = QUAD_DRIFT.glyphSpec(driftIdx, gi);
          driftIdx += 1;
          span.style.setProperty('--cf-qx', `${driftSpec.direction[0].toFixed(2)}em`);
          span.style.setProperty('--cf-qy', `${driftSpec.direction[1].toFixed(2)}em`);
          span.style.setProperty('--cf-qr', `${driftSpec.rotationDeg}deg`);
        }
        if (g.sideways) {
          // 橫躺的英文字整個包成一塊：字札外觀下是「一個字一張札」，不是一個字母一張
          if (!wordEl || wordId !== g.wordId) {
            wordEl = document.createElement('span');
            wordEl.className = 'cf-w';
            wordEl.style.setProperty('--cf-rotate-start', `${(startRotation * 0.4).toFixed(1)}deg`);
            wordEl.style.setProperty('--cf-rotate-rest', `${(restRotation * 0.5).toFixed(1)}deg`);
            wordId = g.wordId;
            // 字跟字之間的空隙要留在札的外面
            if (span.style.marginInlineStart) {
              wordEl.style.marginInlineStart = span.style.marginInlineStart;
              span.style.marginInlineStart = '';
            }
            sub.appendChild(wordEl);
            wordEls.push({ el: wordEl, firstGlyph: glyphEls.length });
          }
          wordEl.appendChild(span);
          if (span.style.marginInlineEnd) { wordEl.style.marginInlineEnd = span.style.marginInlineEnd; span.style.marginInlineEnd = ''; }
        } else {
          wordEl = null;
          sub.appendChild(span);
        }
        glyphEls.push({ el: span, startMs: g.startMs });
      });
      el.appendChild(sub);
    });

    const item = { el, glyphs: glyphEls, words: wordEls, age: -1, onCount: 0, currentGlyph: -1 };
    if (previous && previous.glyphs.length === glyphEls.length) {
      // 同句只換字型：第一次量 DOM 前就還原已亮字，不把它們當成剛唱到而重新進場。
      applyAge(item, previous.age);
      setGlyphStates(item, previous.onCount, previous.currentGlyph);
      if (isDrift) {
        for (let i = 0; i < previous.onCount; i += 1) glyphEls[i].el.style.animationName = 'none';
      }
    }
    rootEl.appendChild(el);
    placeColumn(el, plan);
    return item;
  }

  function fadeRemoveColumn(item) {
    item.el.classList.add('cf-dead');
    const dead = item.el;
    setTimeout(() => { if (dead.parentNode) dead.parentNode.removeChild(dead); }, DEAD_REMOVE_MS);
  }

  function clearAllColumns(immediate) {
    cols.forEach((item) => {
      if (immediate) {
        if (item.el.parentNode) item.el.parentNode.removeChild(item.el);
      } else {
        fadeRemoveColumn(item);
      }
    });
    cols.clear();
  }

  function applyAge(item, age) {
    if (item.age === age) return;
    item.age = age;
    const isSen = variantApplied !== 'fuda';
    const rise = isSen ? -(age * GHOST_RISE_PX) : 0;
    item.el.style.transform = `translateY(${rise}px)`;
    item.el.style.filter = `blur(${GHOST_BLUR[age] || 0}px)`;
    item.el.style.opacity = String(GHOST_OPACITY[age] != null ? GHOST_OPACITY[age] : 0.2);
  }

  /** 活躍行逐字顯影；殘影行全亮。倒帶時同一迴圈自然把未來的字關回去。 */
  function applyGlyphStates(item, timeMs, isActive) {
    let on = item.glyphs.length;
    if (isActive) {
      on = 0;
      while (on < item.glyphs.length && item.glyphs[on].startMs <= timeMs) on += 1;
    }
    setGlyphStates(item, on, isActive ? on - 1 : -1);
  }

  function setGlyphStates(item, on, current) {
    if (on !== item.onCount) {
      const from = Math.min(on, item.onCount);
      const to = Math.max(on, item.onCount);
      for (let i = from; i < to; i += 1) {
        const el = item.glyphs[i].el;
        el.classList.toggle('cf-on', i < on);
        if (i >= on && el.style?.animationName === 'none') el.style.animationName = ''; // 倒帶後仍可再進場
      }
      (item.words || []).forEach((w) => {
        if (w.firstGlyph >= from && w.firstGlyph < to) w.el.classList.toggle('cf-on', w.firstGlyph < on);
      });
      item.onCount = on;
    }
    if (current !== item.currentGlyph) {
      if (item.currentGlyph >= 0) item.glyphs[item.currentGlyph].el.classList.remove('cf-cur');
      if (current >= 0) item.glyphs[current].el.classList.add('cf-cur');
      item.currentGlyph = current;
    }
  }

  function syncVariant() {
    const v = currentVariant();
    if (v === variantApplied || !rootEl) return;
    variantApplied = v;
    rootEl.classList.toggle('cf-sen', v === 'sen');
    rootEl.classList.toggle('cf-fuda', v === 'fuda');
    // 外觀切換影響殘影位移公式；plansKey 也含 variant，ensurePlans 會接著重建欄位
    cols.forEach((item) => { item.age = -1; });
  }

  // 逐字進場效果：只切一個 class；plansKey 也含 entrance，ensurePlans 會重建欄位（drift 需逐字寫方向變數）
  function syncEntrance() {
    if (!rootEl) return;
    const e = currentEntrance();
    if (e === entranceApplied) return;
    entranceApplied = e;
    rootEl.classList.toggle('cf-ent-drift', e === 'drift');
  }

  // ─── 逐幀主邏輯 ───

  function computeAndRender(timeMs, lines, checkFont) {
    if (!rootEl) return;
    syncVariant();
    syncEntrance();
    syncIntensity();
    const previous = ensurePlans(lines, checkFont);
    if (plans.length === 0) { clearAllColumns(true); return; }

    const idx = findPlanAtOrBefore(timeMs);
    if (idx < 0) {
      // 前奏：畫面留白（同參考的空頁）
      if (cols.size > 0) clearAllColumns(false);
      return;
    }

    const maxLines = currentMaxLines();
    const firstVisibleOrd = Math.max(0, idx - (maxLines - 1));
    const fontPx = fontPxFromSettings();

    // 移除：超出目前保留句數視窗、在目前時間之後（倒帶），或已經被比較新的句子擠掉。
    // 「被第幾句擠掉」是排版時就算好寫在 plan.hideAt 的，所以這裡只是拿目前唱到第幾句去比：
    // 那一句還在畫面上的期間，被擠掉的舊句不會再冒出來；倒帶回那一句之前，舊句會照原位回來。
    cols.forEach((item, ord) => {
      const plan = plans[ord];
      if (!plan || ord < firstVisibleOrd || ord > idx || plan.hideAt <= idx) {
        fadeRemoveColumn(item);
        cols.delete(ord);
      }
    });

    // 補齊並套用滾動視窗內的直行。
    for (let ord = firstVisibleOrd; ord <= idx; ord += 1) {
      const plan = plans[ord];
      if (!plan) break;
      if (plan.hideAt <= idx) continue;
      let item = cols.get(ord);
      if (!item) {
        item = createColumn(plan, fontPx, previous && previous.get(ord));
        cols.set(ord, item);
      }
      applyAge(item, Math.min(idx - ord, GHOST_BLUR.length - 1));
      applyGlyphStates(item, timeMs, ord === idx);
    }
  }

  // ─── 模板註冊 ───

  LyricTemplates.register({
    id: 'columnflow',
    label: '直書句流',

    // 專屬設定：由 LyricTemplateSettings.apply() 統一寫進 body.dataset / class，
    // 切走此模板時同一批 key 會被自動清掉（取代 display.js 舊的 else-delete）。
    settings: [
      { key: 'columnflowVariant', type: 'enum', values: ['sen', 'fuda'], default: 'sen', target: 'data:columnflowVariant' },
      { key: 'columnflowEntrance', type: 'enum', values: ['native', 'drift'], default: 'native', target: 'data:columnflowEntrance' },
      { key: 'columnflowPlacement', type: 'enum', values: ['left', 'right', 'split'], default: 'split', target: 'data:columnflowPlacement' },
      { key: 'columnflowMaxLines', type: 'int', min: 1, max: 6, default: 4, target: 'data:columnflowMaxLines' },
      { key: 'columnflowSafeMargin', type: 'int', min: 5, max: 25, default: 11, target: 'data:columnflowSafeMargin' },
      { key: 'columnflowShowSafeZoneOnObs', type: 'flag', className: 'cf-show-safe-zone' },
    ],

    mount(container, ctx) {
      rootEl = document.createElement('div');
      rootEl.id = 'columnflow-root';
      container.appendChild(rootEl);
      cols = new Map();
      plansForLines = null;
      variantApplied = '';
      entranceApplied = '';
      intensityApplied = '';
      guideEl = null;
      guideMargin = null;
      syncVariant();
      syncEntrance();
      syncIntensity();
      syncSafeZoneGuide(currentSafeMargin());
      measureFont = '';
      latinShiftKey = '';
      try { if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', onFontsChanged); } catch (e) { /* 舊環境沒有就算了 */ }
    },

    // 安全距離只影響引導線與排版車道，不影響哪一句該顯示——不能只靠 onFrame 同步
    // （暫停或還沒開始播放時，karaoke.js 根本不會再呼叫 onFrame）。karaoke.js 在套用
    // 設定時會直接同步呼叫這裡，使用者拖曳滑桿就能立刻在預覽看到引導線跟著動。
    onSettings(settings, ctx) {
      syncVariant();
      syncEntrance();
      syncIntensity();
      syncSafeZoneGuide(currentSafeMargin());
      // 外觀／強度切換時，暫停中也要立刻在預覽重排
      if (ctx && typeof ctx.getCurrentTimeMs === 'function' && typeof ctx.getLyrics === 'function') {
        computeAndRender(ctx.getCurrentTimeMs(), ctx.getLyrics(), true);
      }
    },

    destroy() {
      try { if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener('loadingdone', onFontsChanged); } catch (e) { /* 同上 */ }
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      rootEl = null;
      guideEl = null;
      guideMargin = null;
      cols = new Map();
      plans = [];
      plansForLines = null;
      sidewaysWidths.clear();
    },

    onLyricsLoaded(lines, ctx) {
      plansForLines = null; // 新歌強制重建佈局
      sidewaysWidths.clear();
      clearAllColumns(true);
    },

    onSeek(timeMs, ctx) {
      computeAndRender(timeMs, ctx.getLyrics());
    },

    onFrame(timeMs, ctx) {
      computeAndRender(timeMs, ctx.getLyrics());
    },
  });
})();
