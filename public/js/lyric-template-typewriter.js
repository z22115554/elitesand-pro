/**
 * Elitesand Pro 排版模板：打字機（Typewriter）
 *
 * 仿 iMessage 聊天室：每句歌詞是一顆對話泡泡，字元逐字打出、游標貼著剛打出的字閃爍。
 * 已唱的句子不消失、往上疊；最新一句大約落在畫面下方 1/4 處。刻意極簡：不吃拼音／諧音／翻譯。
 *
 * 靠邊規則：
 *  - 合唱歌曲（歌詞帶聲部標記，出現 ≥2 個聲部）→ 一邊固定代表一個聲部；「合唱／未標」句左右隨機。
 *  - 非合唱：吃面板「歌詞位置」——全左 / 全右 / 左右分散（分散＝以 1–5 句為一段隨機交替）。
 * 泡泡色（藍／灰）、左右邊距、文字色都由面板設定即時套用（走 CSS 變數）。
 *
 * 完全時間驅動：onFrame／onSeek 只吃 adjustedTimeMs 自算「目前哪一句、已打幾個字」。
 * 逐幀成本：二分搜尋目前句 ＋ 單一活躍泡泡的字元線性掃描；只有換句才 append 一顆泡泡，
 * 其餘每幀只切「已打字數」的差集 class。倒帶／大跳轉／換靠邊模式由整段重建處理。
 *
 * 依賴：LyricTemplates；LyricMotion（kernel）有就用逐字時間，沒有就退回整句線性平分。
 */
(function () {
  if (typeof LyricTemplates === 'undefined') return;

  const KEEP = 16;               // DOM 裡最多保留幾顆泡泡（更舊的移出畫面就砍）
  const FALLBACK_LINE_MS = 2600; // 沒有下一句時間可參考時的整句時長
  const RUN_MIN = 1;             // 左右分散：同一側最少連續幾句
  const RUN_SPAN = 5;            // 段長 = RUN_MIN + [0, RUN_SPAN) → 1..5
  const SINGER_CODES = ['a', 'b', 'c', 'd'];

  let rootEl = null;
  // 依 DOM 順序（idx 遞增）：{ idx, text, side, bubble, charEls, charStartMs, shown }
  let entries = [];
  let runCache = [];          // 左右分散模式：第 i 句的側（含 _side/_left 進度）
  let sideMode = 'split';     // 'split' | 'left' | 'right' | 'duet'
  let duetMap = null;         // duet 模式：{ 聲部碼 -> 'left'|'right' }
  let lastT = 0;

  // ── 長間奏貼圖：像聊天室在冷場時發張貼圖 ──
  const STICKER_LEAD_MS = 1200;      // 這句大約唱完後多久跳第一張
  const STICKER_TAIL_MS = 500;       // 下一句前多久停止跳新貼圖
  let stickerPool = [];              // [url, ...]（內建 + 使用者上傳）
  let stickerPlaced = new Set();     // 已跳過的間奏 key，避免 prune 後又補回
  function stickerEnabled() { return document.body.dataset.twStickerEnabled !== '0'; }
  function stickerGapMs() {
    const v = parseInt(document.body.dataset.twStickerGapMs, 10);
    return Number.isFinite(v) ? Math.max(3000, v) : 6000;
  }
  let stickerRequest = 0;
  let stopStickerUpdates = null;
  let lastStickerSettings = '';
  function watchStickerPool(ctx) {
    if (typeof SocketClient === 'undefined') return;
    const refresh = () => refreshStickerPool(ctx);
    const reconnect = (connected) => { if (connected) refresh(); };
    SocketClient.on('typewriter-stickers:changed', refresh);
    SocketClient.on('connection-change', reconnect);
    stopStickerUpdates = () => {
      SocketClient.off('typewriter-stickers:changed', refresh);
      SocketClient.off('connection-change', reconnect);
    };
  }
  function refreshStickerPool(ctx) {
    const request = ++stickerRequest;
    const root = rootEl;
    try {
      fetch('/api/typewriter-stickers', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!d || root !== rootEl || request !== stickerRequest) return;
        // builtin 從「URL 字串陣列」改成「{id,url} 陣列」（內建貼圖現在可個別隱藏／reset）
        const builtinUrls = (d.builtin || []).map((b) => (typeof b === 'string' ? b : (b && b.url)));
        const urls = [].concat(builtinUrls, (d.custom || []).map((c) => c && c.url))
          .filter((u) => typeof u === 'string' && u);
        if (urls.length === stickerPool.length && urls.every((url, i) => url === stickerPool[i])) return;
        stickerPool = urls;
        if (ctx && stickerEnabled()) render(ctx, lastT, true);
      }).catch(() => {});
    } catch (_) { /* 沒有伺服器就沒有貼圖，靜默 */ }
  }
  function stickerTimedEndMs(line) {
    // 明確行尾或逐字時點才有資格延後貼圖；純字數估計不能拿來延後另一聲部。
    let end = Number.isFinite(line.duration) && line.duration > 0 ? line.duration : 0;
    if (Array.isArray(line.words)) {
      for (const word of line.words) {
        if (!word || !Number.isFinite(word.start) || word.start < 0) continue;
        const duration = Number.isFinite(word.duration) && word.duration > 0 ? word.duration : 0;
        end = Math.max(end, word.start + duration);
      }
    }
    return end > 0 ? line.time + end : null;
  }

  function visibleLines(ctx) {
    const list = ctx && typeof ctx.getLyrics === 'function' ? ctx.getLyrics() : [];
    return Array.isArray(list) ? list.filter((l) => l && typeof l.time === 'number' && l.text) : [];
  }

  function lineIndexAt(lines, t) {
    let lo = 0;
    let hi = lines.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function hash32(n) {
    n = (n ^ 61) ^ (n >>> 16);
    n = (n + (n << 3)) | 0;
    n ^= n >>> 4;
    n = Math.imul(n, 0x27d4eb2d);
    n ^= n >>> 15;
    return n >>> 0;
  }

  // 決定這首歌整體怎麼靠邊。合唱（≥2 聲部）永遠優先，其餘吃面板「歌詞位置」。
  function computeLayout(lines) {
    const seen = [];
    for (const l of lines) {
      const s = l && l.singer;
      if (s && s !== 'both' && SINGER_CODES.includes(s) && !seen.includes(s)) seen.push(s);
    }
    if (seen.length >= 2) {
      duetMap = {};
      seen.forEach((code, i) => { duetMap[code] = i % 2 === 0 ? 'right' : 'left'; });
      return 'duet';
    }
    duetMap = null;
    const pos = (document.body && document.body.dataset && document.body.dataset.lyricPos) || 'split';
    if (pos === 'left' || pos === 'right') return pos;
    return 'split'; // center / split / 未設 → 左右分散
  }

  // 左右分散：以 1–5 句為一段交替，段長依 index 決定 → 可重現，seek 不跳動。
  function runSideForIndex(i) {
    for (let k = runCache.length; k <= i; k += 1) {
      if (k === 0) {
        runCache._side = 'right';
        runCache._left = RUN_MIN + (hash32(0) % RUN_SPAN) - 1;
      } else if (runCache._left <= 0) {
        runCache._side = runCache._side === 'right' ? 'left' : 'right';
        runCache._left = RUN_MIN + (hash32(k) % RUN_SPAN) - 1;
      } else {
        runCache._left -= 1;
      }
      runCache[k] = runCache._side;
    }
    return runCache[i];
  }

  function sideForLine(line, idx) {
    if (sideMode === 'left' || sideMode === 'right') return sideMode;
    if (sideMode === 'duet') {
      const s = line && line.singer;
      if (s && s !== 'both' && duetMap && duetMap[s]) return duetMap[s];
      return (hash32((idx + 1) * 2654435761 >>> 0) & 1) ? 'right' : 'left'; // 合唱／未標：左右隨機
    }
    return runSideForIndex(idx);
  }

  // 回傳「目前句每個字元的絕對起始毫秒」。有逐字時間就用；對不上就整句線性平分。
  // endHint：整句唱到什麼時候（同時雙聲部時傳「整組結束」，不然第一句會被夥伴句的
  //          起點壓成 150ms 打完）。
  function charStartsFor(line, lines, idx, kernel, endHint) {
    const chars = Array.from(String(line.text || ''));
    if (kernel && typeof kernel.ensureWordTimings === 'function') {
      const out = [];
      try {
        for (const w of kernel.ensureWordTimings(line, lines, idx)) {
          const gs = typeof kernel.buildGraphemeTimings === 'function'
            ? kernel.buildGraphemeTimings(w)
            : [{ char: w.text, startMs: w.startMs }];
          for (const g of gs) out.push(Number(g.startMs) || line.time);
        }
      } catch (_) { out.length = 0; }
      if (out.length === chars.length) return out;
    }
    const start = line.time;
    const auto = lines[idx + 1] && lines[idx + 1].time > start ? lines[idx + 1].time : start + FALLBACK_LINE_MS;
    const next = Number.isFinite(endHint) && endHint > start ? endHint : auto;
    const per = (next - start) / Math.max(1, chars.length);
    return chars.map((_, i) => start + per * i);
  }

  let bubbleSegmenter;
  function bubbleTyping(line, lines, idx, kernel, endHint) {
    const text = String(line.text || '');
    const starts = charStartsFor(line, lines, idx, kernel, endHint);
    if (bubbleSegmenter === undefined) {
      try { bubbleSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); }
      catch (_) { bubbleSegmenter = null; }
    }
    const chars = bubbleSegmenter
      ? Array.from(bubbleSegmenter.segment(text), (part) => part.segment)
      : Array.from(text);
    if (chars.length === starts.length) return { chars, starts };

    // paintEntry 遇到未到的碼點就停止。字形在原首碼點可見時補全，
    // 但其餘碼點的門檻仍限制後字（詞的時間可能重疊）。
    let point = 0, gate = -Infinity;
    const grouped = chars.map((glyph) => {
      const start = Math.max(gate, starts[point]);
      for (const _ of glyph) gate = Math.max(gate, starts[point++]);
      return start;
    });
    return { chars, starts: grouped };
  }

  function buildBubble(line, lines, idx, kernel, instant, endHint) {
    const side = sideForLine(line, idx);
    const bubble = document.createElement('div');
    bubble.className = `tw-bubble tw-${side}${instant ? ' tw-in' : ''}`;
    const body = document.createElement('div');
    body.className = 'tw-body';
    const charEls = [];
    const typing = bubbleTyping(line, lines, idx, kernel, endHint);
    for (const ch of typing.chars) {
      const s = document.createElement('span');
      s.className = 'tw-ch';
      s.textContent = ch;
      body.appendChild(s);
      charEls.push(s);
    }
    const caret = document.createElement('span');
    caret.className = 'tw-caret';
    caret.setAttribute('aria-hidden', 'true');
    body.appendChild(caret);
    bubble.appendChild(body);
    bubble.setAttribute('aria-label', String(line.text || ''));
    rootEl.appendChild(bubble);
    if (!instant) {
      const b = bubble;
      const kick = window.requestAnimationFrame || window.setTimeout;
      kick(() => { if (b.isConnected) b.classList.add('tw-in'); });
    }
    const estimatedEnd = line.time + Math.min((charEls.length || 1) * 280, 6000);
    const timedEnd = stickerTimedEndMs(line);
    return {
      idx,
      text: String(line.text || ''),
      side,
      bubble,
      charEls,
      stickerEndMs: Math.max(estimatedEnd, timedEnd ?? estimatedEnd),
      stickerTimedEndMs: timedEnd,
      charStartMs: typing.starts,
      shown: -1,
    };
  }

  // 同時雙聲部：整組唱到什麼時候（用組內第二句的下一句起點，沒有就估）
  function pairEndMs(lines, secondIdx) {
    const after = lines[secondIdx + 1];
    return after && after.time > lines[secondIdx].time
      ? after.time
      : lines[secondIdx].time + FALLBACK_LINE_MS;
  }

  // 逐字揭露：只切「已打字數」的差集 class；打完整句標記 tw-done（收游標）。
  function paintEntry(e, t) {
    let n = 0;
    for (let i = 0; i < e.charStartMs.length; i += 1) {
      if (t >= e.charStartMs[i]) n = i + 1; else break;
    }
    if (n === e.shown) return;
    e.charEls[e.shown - 1]?.classList.remove('tw-current');
    e.charEls[n - 1]?.classList.add('tw-current');
    const from = Math.min(e.shown < 0 ? 0 : e.shown, n);
    const to = Math.max(e.shown < 0 ? e.charEls.length : e.shown, n);
    for (let i = from; i < to && i < e.charEls.length; i += 1) {
      e.charEls[i].classList.toggle('on', i < n);
    }
    e.bubble.classList.toggle('tw-done', n >= e.charEls.length && e.charEls.length > 0);
    e.shown = n;
  }

  function finishEntry(e) {
    e.charEls[e.shown - 1]?.classList.remove('tw-current');
    for (let i = 0; i < e.charEls.length; i += 1) e.charEls[i].classList.add('on');
    e.bubble.classList.add('tw-done');
    e.shown = e.charEls.length;
  }

  // 收尾最新那顆泡泡；若它是「同時雙聲部」的一員，另一半也一起收尾
  function sealTail() {
    const last = topLineEntry();
    if (!last) return;
    finishEntry(last);
    if (last.pairMate && entries.includes(last.pairMate)) finishEntry(last.pairMate);
  }

  // 這一句大約唱／打到什麼時候（用來判斷下一句換聲部時，這句是否其實還沒跑完）。
  // 不可夾「下一句起點」——在 concurrentNext 裡下一句正是要比對的夥伴句，夾了會讓 overlap 永遠為 false
  // （這是「上一句還沒跑完，下一句一出現就直接被清掉」的真因：對唱／call-response 常常沒有可靠的
  // 逐字結束時間，來源只給下一句的起點，於是舊版把上一句的估計結束時間夾成跟下一句起點一樣早）。
  const CONCURRENT_ONSET_MS = 700;   // 兩句起點相差在此內 → 視為同時起唱
  const EST_MS_PER_CHAR = 260;       // 沒有逐字時間可用時，用這個節奏估這句大概唱／打多久
  function lineSpanEst(lines, i) {
    const n = Array.from(String(lines[i] && lines[i].text || '')).length || 1;
    return lines[i].time + Math.min(Math.max(n * EST_MS_PER_CHAR, 900), 6000);
  }
  // [i, i+1] 是不是「兩個聲部同時唱」的一組（相鄰、不同真聲部、時間上同時／重疊）
  function concurrentNext(lines, i) {
    const a = lines[i];
    const b = lines[i + 1];
    if (!a || !b) return -1;
    const sa = a.singer;
    const sb = b.singer;
    if (!sa || !sb || sa === sb || sa === 'both' || sb === 'both') return -1;
    if (!SINGER_CODES.includes(sa) || !SINGER_CODES.includes(sb)) return -1;
    const coOnset = Math.abs(b.time - a.time) <= CONCURRENT_ONSET_MS;
    const overlap = b.time >= a.time && b.time < lineSpanEst(lines, i);
    return (coOnset || overlap) ? i + 1 : -1;
  }

  function prune() {
    while (entries.length > KEEP) {
      const e = entries.shift();
      if (e.bubble && e.bubble.parentNode) e.bubble.remove();
    }
  }

  function clearAll() {
    for (const e of entries) { if (e.bubble && e.bubble.parentNode) e.bubble.remove(); }
    entries = [];
    stickerPlaced = new Set();
  }

  // 目前 DOM 裡最新的「真句」（略過貼圖）
  function topLineEntry() {
    for (let i = entries.length - 1; i >= 0; i -= 1) if (!entries[i].isSticker) return entries[i];
    return null;
  }

  function topIdx() { return topLineEntry()?.idx ?? -1; }

  // 一張間奏貼圖：無底框、沿用 tw-in 彈入與 tw-left／tw-right 靠邊
  function buildSticker(lines, li, url, key) {
    const side = sideForLine(lines[li] || {}, li);
    const bubble = document.createElement('div');
    bubble.className = `tw-bubble tw-sticker tw-${side}`;
    const img = document.createElement('img');
    img.className = 'tw-sticker-img';
    img.src = url;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    bubble.appendChild(img);
    rootEl.appendChild(bubble);
    const b = bubble;
    const kick = window.requestAnimationFrame || window.setTimeout;
    kick(() => { if (b.isConnected) b.classList.add('tw-in'); });
    return { idx: li, isSticker: true, side, bubble, charEls: [], charStartMs: [], shown: 0, gapKey: key };
  }

  // 冷場偵測：最新那句大約唱完 → 下一句還很久，就在泡泡串塞貼圖。長間奏塞第二張。
  function maybePlaceStickers(lines, t) {
    if (!stickerEnabled() || !stickerPool.length) return;
    const top = topLineEntry();
    if (!top || top.idx >= lines.length - 1) return;
    const li = top.idx;
    const endEst = Math.max(top.stickerEndMs, top.pairMate?.stickerTimedEndMs ?? top.stickerEndMs);
    const gap = lines[li + 1].time - endEst;
    const gapMs = stickerGapMs();
    if (gap < gapMs) return;
    if (t >= lines[li + 1].time - STICKER_TAIL_MS) return;
    const slots = gap >= Math.max(12000, gapMs * 2) ? 2 : 1;
    const pick0 = hash32(li * 131 + 977) % stickerPool.length;
    // 第二張避開第一張（圖庫只有一張時只好重複）
    const pick1 = stickerPool.length > 1
      ? (pick0 + 1 + hash32(li * 17 + 53) % (stickerPool.length - 1)) % stickerPool.length
      : pick0;
    for (let k = 0; k < slots; k += 1) {
      const key = `g${li}.${k}`;
      if (stickerPlaced.has(key)) continue;
      const appearAt = k === 0
        ? endEst + STICKER_LEAD_MS
        : endEst + STICKER_LEAD_MS + Math.min(gap * 0.42, 7000);
      if (t < appearAt) continue;
      stickerPlaced.add(key);
      entries.push(buildSticker(lines, li, stickerPool[k === 0 ? pick0 : pick1], key));
    }
    prune();
  }

  // 整段重建：倒帶／大跳轉／換靠邊模式／文字被改（簡繁切換）時用；只鋪目前句之前的 KEEP 顆。
  function rebuild(lines, idx, kernel, t) {
    clearAll();
    const lo = Math.max(0, idx - (KEEP - 1));
    // 尾端若是「同時雙聲部」的一組（idx-1 與 idx），兩顆都留著逐字、不先收尾其中一顆
    const tailPair = concurrentNext(lines, idx - 1) === idx ? idx - 1 : -1;
    const tailEnd = tailPair >= 0 ? pairEndMs(lines, idx) : undefined;
    for (let i = lo; i <= idx; i += 1) {
      const inTailPair = tailPair >= 0 && (i === tailPair || i === idx);
      const e = buildBubble(lines[i], lines, i, kernel, true, inTailPair ? tailEnd : undefined);
      entries.push(e);
      if (!(i === idx || inTailPair)) finishEntry(e);
    }
    if (tailPair >= 0 && entries.length >= 2) {
      const b = entries[entries.length - 1];
      const a = entries[entries.length - 2];
      a.pairMate = b; b.pairMate = a;
      paintEntry(a, t);
    }
    if (entries.length) paintEntry(entries[entries.length - 1], t);
  }

  function render(ctx, t, force) {
    if (!rootEl) return;
    lastT = t;
    const lines = visibleLines(ctx);
    if (!lines.length) { clearAll(); return; }
    const idx = lineIndexAt(lines, t);
    if (idx < 0) { clearAll(); return; }
    const kernel = ctx && ctx.kernel;

    const mode = computeLayout(lines);
    if (mode !== sideMode) { sideMode = mode; runCache = []; force = true; }
    if (!force && entries.length) {
      const match = entries.find((e) => !e.isSticker && e.idx === idx);
      if (match && lines[idx] && match.text !== lines[idx].text) force = true;
    }

    if (force || idx < topIdx()) { rebuild(lines, idx, kernel, t); maybePlaceStickers(lines, t); return; }

    let cur = topIdx();
    // 單聲部往後跳時，更早的泡泡同幀就會被 prune；保留末句彈入和合唱原本的配對順序。
    if (mode !== 'duet' && idx - cur > KEEP) cur = idx - KEEP;
    while (cur < idx) {
      cur += 1;
      // 補配：上一顆泡泡（cur-1）跟這句其實是「同時雙聲部」，只是補上一顆時這句還沒到
      // （mate > idx 那時還不成立），沒能一次配成對。這裡發現了就補：不收尾上一顆，
      // 重算它的逐字時間到「整組結束」為界，兩顆一起逐字（不然上一句就會被下面的 sealTail()
      // 直接打完收尾，看起來像「還沒唱完就被清掉」）。
      const prevEntry = entries.length ? entries[entries.length - 1] : null;
      if (prevEntry && !prevEntry.isSticker && prevEntry.idx === cur - 1
        && !prevEntry.pairMate && concurrentNext(lines, cur - 1) === cur) {
        const end = pairEndMs(lines, cur);
        prevEntry.charStartMs = bubbleTyping(lines[cur - 1], lines, cur - 1, kernel, end).starts;
        prevEntry.shown = -1;
        prevEntry.bubble.classList.remove('tw-done');
        const second = buildBubble(lines[cur], lines, cur, kernel, true, end);
        prevEntry.pairMate = second; second.pairMate = prevEntry;
        entries.push(second);
        continue;
      }
      // 換句：把前一組泡泡就地定案（整句打完、收游標），不再逐幀重繪
      sealTail();
      // 同時雙聲部：夥伴句也已起唱 → 兩顆一起上、各自從真正的整組唱段內逐字（KTV 式雙排同時掃）
      const mate = concurrentNext(lines, cur);
      if (mate > 0 && mate <= idx) {
        const end = pairEndMs(lines, mate);
        const first = buildBubble(lines[cur], lines, cur, kernel, cur !== idx, end);
        const second = buildBubble(lines[mate], lines, mate, kernel, true, end);
        first.pairMate = second; second.pairMate = first;
        entries.push(first, second);
        cur = mate;
      } else {
        entries.push(buildBubble(lines[cur], lines, cur, kernel, cur !== idx));
      }
    }
    prune();
    // 最新的歌詞泡泡＋（若成組）它的夥伴，一起逐幀逐字
    const last = topLineEntry();
    if (last) {
      if (last.pairMate && entries.includes(last.pairMate)) paintEntry(last.pairMate, t);
      paintEntry(last, t);
    }
    maybePlaceStickers(lines, t);
  }

  LyricTemplates.register({
    id: 'typewriter',
    label: '對話氣泡',

    // 長間奏貼圖：開關 + 觸發門檻（毫秒）。
    settings: [
      { key: 'twStickerEnabled', type: 'bool01', default: true, target: 'data:twStickerEnabled' },
      { key: 'twStickerGapMs', type: 'int', min: 3000, max: 20000, default: 6000, target: 'data:twStickerGapMs' },
    ],

    mount(container, ctx) {
      rootEl = document.createElement('div');
      rootEl.id = 'typewriter-root';
      container.appendChild(rootEl);
      entries = [];
      runCache = [];
      sideMode = 'split';
      duetMap = null;
      lastStickerSettings = `${stickerEnabled()}|${stickerGapMs()}`;
      watchStickerPool(ctx);
      refreshStickerPool(ctx);
    },

    destroy() {
      stopStickerUpdates?.();
      stopStickerUpdates = null;
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      rootEl = null;
      entries = [];
      runCache = [];
      duetMap = null;
      stickerPool = [];
      stickerPlaced = new Set();
    },

    onLyricsLoaded(_lines, ctx) {
      lastT = ctx?.getCurrentTimeMs?.() ?? 0;
      clearAll();
      runCache = [];
      sideMode = 'split';
      duetMap = null;
    },

    onSettings(_settings, ctx) {
      const stickerSettings = `${stickerEnabled()}|${stickerGapMs()}`;
      const stickerSettingsChanged = stickerSettings !== lastStickerSettings;
      lastStickerSettings = stickerSettings;
      // 貼圖清單只在圖庫變動或重連時重新讀；其他外觀調整不打 HTTP。
      // CSS 外觀與位移會直接套到現有泡泡。render 會自行處理靠邊方式的變更。
      if (ctx) render(ctx, lastT, stickerSettingsChanged);
    },
    onSeek(timeMs, ctx) { render(ctx, timeMs, true); },
    onFrame(timeMs, ctx) { render(ctx, timeMs, false); },
  });
})();
