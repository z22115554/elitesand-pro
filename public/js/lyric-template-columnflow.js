/**
 * Elitesand Pro 排版模板：直書句流（2026-07，逐格分析使用者提供的兩支參考 MV 後設計）
 *
 * 機制（視覺重現，零程式碼取自參考）：
 * - 每句歌詞是一個直排（vertical-rl）直行，唱到哪個字哪個字浮現（逐字素時間）
 * - 直行以固定種子的隨機欄位錯落散佈，像把字寫滿一頁紙
 * - 唱過的直行留在原地，依「距今幾句」逐級模糊＋減淡（殘影保留軌跡又不干擾當前行）
 * - 固定保留最近四句；新句補上時，最舊的一句才淡出，落點由亂數種子決定
 * - 超長句子依可用高度切成多個延續直行，往左自然續接（傳統直書換行方向）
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
  const COLUMN_GLYPH_ADVANCE_EM = 1.34;
  const LATIN_OR_DIGIT = /[\p{Script=Latin}\p{Decimal_Number}]/u;
  const DIGIT_ONLY = /^\p{Decimal_Number}+$/u;
  const LATIN_GLUE = /^[!-\/:-@\[-`{-~\u2018\u2019\u201C\u201D\u2026\u2013\u2014]$/u;
  const OPENING_GLUE = /^["'(\[\u2018\u201C]$/u;
  const SIDEWAYS_FALLBACK_ADVANCE_EM = 0.6; // 量不到字寬時的保守估計（半形字大約半格多一點）
  const SIDEWAYS_EDGE_GAP_EM = 0.22;        // 橫躺的英文字跟前後中文字之間留的小空隙
  const FUDA_WORD_TAG_EM = 0.4;             // 字札外觀下，一張英文字札的留白＋邊框＋間距
  const DEFAULT_MAX_LINES = 4;
  const MIN_MAX_LINES = 1;
  const MAX_MAX_LINES = 6;
  const GHOST_BLUR = [0, 1.2, 2.4, 3.8];   // 依 age 的模糊 px
  const GHOST_OPACITY = [1, 0.6, 0.38, 0.2];
  const GHOST_RISE_PX = 6;    // sen 外觀殘影每級上飄量（fuda 不飄）
  const DEAD_REMOVE_MS = 750; // 淡出後移除 DOM 的延遲（略大於 CSS transition）
  const EDGE_GAP_PX = 8;
  const COLLISION_GAP_PX = 16;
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
  let plansHaveSideways = false;
  let plansFontPx = 0;
  let plansLatinWidth = 0;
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
  function onFontsChanged() {
    if (!plansHaveSideways || !plansFontPx) return;
    if (latinProbeWidth(plansFontPx) === plansLatinWidth) return;
    latinShiftKey = '';
    plansKey = '';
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

  /** 把連續的英文／數字標成「橫躺的字」，並算出每個字母在欄內佔多少格。 */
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
          run[k].cost = sidewaysAdvanceEm(run[k].char, fontPx) / COLUMN_GLYPH_ADVANCE_EM;
          if (startsWord && tagPerWord) run[k].cost += FUDA_WORD_TAG_EM / COLUMN_GLYPH_ADVANCE_EM;
        }
        run[0].sidewaysRunStart = i > 0;
        run[run.length - 1].sidewaysRunEnd = j < glyphs.length;
        const edge = SIDEWAYS_EDGE_GAP_EM / COLUMN_GLYPH_ADVANCE_EM;
        if (i > 0) run[0].cost += edge;
        if (j < glyphs.length) run[run.length - 1].cost += edge;
      }
      i = j;
    }
  }

  function buildPlans(lines, fontPx, maxLines) {
    const out = [];
    // 一欄放得下幾格。不取整數：中文一字一格，結果跟取整數一樣；
    // 橫躺的英文一個字母只佔半格左右，留著小數才不會白白少排半格就換欄。
    const perCol = Math.max(1, availableColumnHeight() / (fontPx * COLUMN_GLYPH_ADVANCE_EM));
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li];
      if (!line || !line.text) continue;
      const words = LyricMotion.ensureWordTimings(line, lines, li);
      const glyphs = [];
      const hasLatin = /\p{Script=Latin}/u.test(line.text);
      let runHasLatin = false;
      let spaceAfterLatin = false;
      for (const w of words) {
        for (const g of LyricMotion.buildGraphemeTimings(w)) {
          if (/\s/u.test(g.char)) {
            if (runHasLatin) spaceAfterLatin = true;
            runHasLatin = false;
            continue;
          }
          const latin = hasLatin && LATIN_OR_DIGIT.test(g.char);
          // Keep a real separator between Latin runs without making it an animated glyph.
          glyphs.push({ ...g, latin, ...(spaceAfterLatin && latin ? { wordGapBefore: true } : null) });
          spaceAfterLatin = false;
          runHasLatin ||= latin;
        }
      }
      if (glyphs.length === 0) continue;
      markSidewaysWords(glyphs, fontPx);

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

      // 超長句：依可用高度切段，段與段在直書流裡自然往左續接。
      // 切段單位是「一個直立字」或「一整個橫躺的英文字」——英文字不會被從中間切開。
      const segments = [];
      const gapCost = LATIN_WORD_GAP_EM / COLUMN_GLYPH_ADVANCE_EM;
      const units = [];
      for (const glyph of glyphs) {
        const last = units[units.length - 1];
        if (glyph.sideways && last && last.wordId === glyph.wordId) {
          last.glyphs.push(glyph);
          last.cost += glyph.cost;
        } else {
          units.push({ glyphs: [glyph], cost: glyph.sideways ? glyph.cost : 1, wordId: glyph.sideways ? glyph.wordId : -1 });
        }
      }
      let segment = [];
      let used = 0;
      for (const unit of units) {
        const first = unit.glyphs[0];
        let gap = segment.length && first.wordGapBefore ? gapCost : 0;
        if (segment.length && used + unit.cost + gap > perCol) {
          segments.push(segment);
          segment = [];
          used = 0;
          gap = 0; // The column break itself separates the words.
        }
        if (unit.cost > perCol && unit.glyphs.length > 1) {
          // 單一英文字比整欄還長：只好逐字母塞，塞滿就換欄
          for (const glyph of unit.glyphs) {
            if (segment.length && used + glyph.cost > perCol) { segments.push(segment); segment = []; used = 0; }
            segment.push(glyph);
            used += glyph.cost;
          }
          continue;
        }
        segment.push(...unit.glyphs);
        used += unit.cost + gap;
      }
      if (segment.length) segments.push(segment);

      out.push({
        ord,
        lineIndex: li,
        page,
        side,
        lane,
        row,
        segments,
        startMs: glyphs[0].startMs,
      });
    }
    return out;
  }

  function ensurePlans(lines) {
    const fontPx = fontPxFromSettings();
    const maxLines = currentMaxLines();
    const safeMargin = currentSafeMargin();
    syncSafeZoneGuide(safeMargin);
    const key = `${latinMode()}|${currentVariant()}|${currentEntrance()}|${currentPlacement()}|${maxLines}|${fontPx.toFixed(1)}|${Math.round(availableColumnHeight())}|${safeMargin}`;
    if (plansForLines === lines && plansKey === key) return plans;
    plans = buildPlans(lines, fontPx, maxLines);
    plansHaveSideways = plans.some((plan) => plan.segments.some((segment) => segment.some((g) => g.sideways)));
    plansFontPx = fontPx;
    plansLatinWidth = plansHaveSideways ? latinProbeWidth(fontPx) : 0;
    plansForLines = lines;
    plansKey = key;
    clearAllColumns(true);
    return plans;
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

  function overlapArea(a, b) {
    const left = Math.max(a.left - COLLISION_GAP_PX, b.left - COLLISION_GAP_PX);
    const right = Math.min(a.right + COLLISION_GAP_PX, b.right + COLLISION_GAP_PX);
    const top = Math.max(a.top - COLLISION_GAP_PX, b.top - COLLISION_GAP_PX);
    const bottom = Math.min(a.bottom + COLLISION_GAP_PX, b.bottom + COLLISION_GAP_PX);
    return Math.max(0, right - left) * Math.max(0, bottom - top);
  }

  function overflowAmount(rect, rootRect) {
    return Math.max(0, rootRect.left + EDGE_GAP_PX - rect.left)
      + Math.max(0, rect.right - (rootRect.right - EDGE_GAP_PX))
      + Math.max(0, rootRect.top + EDGE_GAP_PX - rect.top)
      + Math.max(0, rect.bottom - (rootRect.bottom - EDGE_GAP_PX));
  }

  function placeColumn(el, plan) {
    if (!rootEl || rootEl.clientWidth <= 0 || rootEl.clientHeight <= 0) return;
    // 太長的直行等比縮小到放得下（最小 8px）；字級沒寫在 inline 時改讀實際套用的大小。
    const fit = Math.min(1,
      availableColumnHeight() / Math.max(1, el.offsetHeight),
      rootEl.clientWidth * 0.38 / Math.max(1, el.offsetWidth));
    if (fit < 1) {
      const size = parseFloat(el.style.fontSize) || parseFloat(getComputedStyle(el).fontSize);
      if (Number.isFinite(size) && size > 0) el.style.fontSize = `${Math.max(8, size * fit)}px`;
    }
    const rootRect = rootEl.getBoundingClientRect();
    const otherColumns = Array.from(rootEl.querySelectorAll('.cf-col')).filter((node) => node !== el);
    const safeMargin = currentSafeMargin();
    const { leftLanes, rightLanes } = computeLanes(safeMargin);
    const lanes = plan.side === 'left' ? leftLanes : rightLanes;
    const maxTop = Math.max(0, rootEl.clientHeight - el.offsetHeight - EDGE_GAP_PX);
    // 中央安全區的硬邊界（px）：不管句子多長、多少段續接，欄位都不得跨進這條線。
    // 這是真正解決「歌詞跑到中間」的關鍵——車道只決定起始落點，長句實際佔用的寬度
    // 過去沒有另外檢查，遇到很長的續接段落就可能吃進中央保留區。
    const centerLeftLimitPx = rootEl.clientWidth * (50 - safeMargin) / 100;
    const centerRightLimitPx = rootEl.clientWidth * (50 + safeMargin) / 100;
    const laneLeft = (lane) => {
      const laneX = rootEl.clientWidth * lane / 100;
      // 左側欄位用左緣定位，右側欄位用右緣定位：同一個百分比不會因句子變長而推出畫面。
      const rawLeft = plan.side === 'right' ? laneX - el.offsetWidth : laneX;
      const minLeft = plan.side === 'right' ? Math.max(EDGE_GAP_PX, centerRightLimitPx) : EDGE_GAP_PX;
      const maxLeft = plan.side === 'left'
        ? Math.max(minLeft, Math.min(rootEl.clientWidth - el.offsetWidth - EDGE_GAP_PX, centerLeftLimitPx - el.offsetWidth))
        : Math.max(minLeft, rootEl.clientWidth - el.offsetWidth - EDGE_GAP_PX);
      return `${Math.round(Math.max(minLeft, Math.min(maxLeft, rawLeft)))}px`;
    };
    let best = null;

    for (let laneOffset = 0; laneOffset < lanes.length; laneOffset += 1) {
      const lane = lanes[(plan.lane + laneOffset) % lanes.length];
      for (let rowOffset = 0; rowOffset < TOP_RATIOS.length; rowOffset += 1) {
        const ratio = TOP_RATIOS[(plan.row + rowOffset) % TOP_RATIOS.length];
        const left = laneLeft(lane);
        el.style.left = left;
        el.style.top = `${Math.min(maxTop, Math.round(rootEl.clientHeight * ratio))}px`;
        const rect = el.getBoundingClientRect();
        const overlap = otherColumns.reduce((total, other) => total + overlapArea(rect, other.getBoundingClientRect()), 0);
        const overflow = overflowAmount(rect, rootRect);
        const score = overlap * 100 + overflow;
        if (!best || score < best.score) best = { left, top: el.style.top, score };
        if (score === 0) return;
      }
    }

    if (best) {
      el.style.left = best.left;
      el.style.top = best.top;
    }
  }

  function createColumn(plan, fontPx) {
    const el = document.createElement('div');
    el.className = 'cf-col';
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.fontSize = `${fontPx}px`;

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
        span.className = g.sideways ? 'cf-g cf-lat' : 'cf-g';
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

    rootEl.appendChild(el);
    placeColumn(el, plan);
    return { el, glyphs: glyphEls, words: wordEls, age: -1, onCount: -1 };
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
    if (!isActive) {
      if (item.onCount === item.glyphs.length && !item.el.querySelector('.cf-cur')) return;
      item.glyphs.forEach((g) => { g.el.classList.add('cf-on'); g.el.classList.remove('cf-cur'); });
      (item.words || []).forEach((w) => w.el.classList.add('cf-on'));
      item.onCount = item.glyphs.length;
      return;
    }
    let on = 0;
    for (let i = 0; i < item.glyphs.length; i += 1) {
      if (item.glyphs[i].startMs <= timeMs) on = i + 1; else break;
    }
    if (on === item.onCount) return;
    item.glyphs.forEach((g, i) => {
      g.el.classList.toggle('cf-on', i < on);
      g.el.classList.toggle('cf-cur', i === on - 1);
    });
    (item.words || []).forEach((w) => w.el.classList.toggle('cf-on', w.firstGlyph < on));
    item.onCount = on;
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

  function computeAndRender(timeMs, lines) {
    if (!rootEl) return;
    syncVariant();
    syncEntrance();
    syncIntensity();
    ensurePlans(lines);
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

    // 移除：超出目前保留句數視窗，或在目前時間之後（倒帶）。
    cols.forEach((item, ord) => {
      const plan = plans[ord];
      if (!plan || ord < firstVisibleOrd || ord > idx) {
        fadeRemoveColumn(item);
        cols.delete(ord);
      }
    });

    // 補齊並套用滾動視窗內的直行。
    for (let ord = firstVisibleOrd; ord <= idx; ord += 1) {
      const plan = plans[ord];
      if (!plan) break;
      let item = cols.get(ord);
      if (!item) {
        item = createColumn(plan, fontPx);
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
        computeAndRender(ctx.getCurrentTimeMs(), ctx.getLyrics());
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
    },

    onLyricsLoaded(lines, ctx) {
      plansForLines = null; // 新歌強制重建佈局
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
