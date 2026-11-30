/**
 * Elitesand Pro 歌詞段落推估（LyricSections）
 *
 * 沒有段落分析（track.sections）的歌，只靠歌詞文字與每句時間猜出主歌／副歌／橋段，
 * 輸出跟段落分析一樣的形狀，讓文字PV 的安靜／蓄力／高潮照段落變化。不用 AI、不聽音檔。
 *
 *   LyricSections.infer(lines, options?) →
 *     { sections: [{ start, end, label }] | null,   // 秒；信心不夠時是 null（照舊：整首一個段落）
 *       confidence: 0–1, labels: [每句的 label | null], chorus: { length, count } | null, reason }
 *   LyricSections.forPlan(lines) → 信心過門檻時的 sections，否則 null
 *
 *   lines：[{ time（毫秒）, text }]，照時間排好；空白／間奏行請先拿掉（文字PV 的 usable 就是這樣）。
 *
 * 判斷方式：
 *   1. 每句正規化（NFKC、小寫、去標點空白與括號裡的和聲），同一時間的多句（雙語歌詞）併成一列。
 *   2. 兩句「一樣」＝正規化後相同，或字元雙字組的 Dice 相似度 ≥ 0.72（容許多一個「喔」、改一兩個字）。
 *   3. 副歌＝重複最多次的 2–8 列區塊（每次最多錯一列，給「最後一句改掉」的最後副歌）；分數＝(次數−1)×列數。
 *      區塊後面緊接著、跟副歌某一列相同的列也算進那次副歌（最後副歌多唱一次 hook）。
 *   4. 每次副歌前面那幾列若在兩次以上副歌前都一樣 → pre_chorus；副歌後面緊接著重複的 → post_chorus。
 *   5. 其他：第一次副歌前＝verse（開頭一兩句、後面接長空檔＝intro）；第二次副歌之後、下一次副歌之前的
 *      短段落＝bridge；最後一次副歌之後的短段落＝outro；長空檔（≥ 8 秒且 ≥ 句距中位數 2.5 倍）＝inst。
 *   6. 信心＝重複強度 × 副歌佔比是否合理 × 比對品質；低於 MIN_CONFIDENCE 一律不推估。
 *      全首都在重複（一段 hook 唱到底）、完全沒重複、句數太少、只有填詞（la la la）都回 null。
 *
 * 純函式：同樣的輸入一定得到同樣的輸出（前景頁與後景頁各算一次也一致），不讀時間、不用亂數、不看音量。
 * 瀏覽器用 <script src> 載入後掛在 window.LyricSections；Node 端 require() 取得同一份。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricSections = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_CONFIDENCE = 0.5;
  const SAME_ROW_MS = 60;          // 同一時間（雙語歌詞）的句子併成一列
  const SIMILAR_DICE = 0.72;
  const MIN_BLOCK = 2;
  const MAX_BLOCK = 8;
  const MIN_ROWS = 8;              // 少於這麼多列不推估
  const GAP_MIN_MS = 8000;         // 長空檔：至少 8 秒……
  const GAP_RATIO = 2.5;           // ……而且至少是句距中位數的 2.5 倍
  const LABELS = ['intro', 'verse', 'pre_chorus', 'chorus', 'post_chorus', 'bridge', 'inst', 'outro'];

  function normKey(text) {
    let s = String(text == null ? '' : text).normalize('NFKC').toLowerCase();
    s = s.replace(/[(（\[【][^)）\]】]*[)）\]】]/g, ' ');
    return s.replace(/[\p{P}\p{S}\p{Z}\s]+/gu, '');
  }

  function isFiller(key) {
    const chars = [...key];
    if (!chars.length) return true;
    if (chars.length < 3) return false;
    return new Set(chars).size <= Math.max(1, Math.floor(chars.length * 0.34));
  }

  // 雙字組（一個字的句子就是那個字本身）→ 次數表；字串先換成整數編號，比對只做整數運算
  function gramCounts(key, ids) {
    const chars = [...key];
    const counts = new Map();
    const add = (g) => {
      let id = ids.get(g);
      if (id === undefined) { id = ids.size; ids.set(g, id); }
      counts.set(id, (counts.get(id) || 0) + 1);
    };
    if (chars.length === 1) add(key);
    for (let i = 0; i + 1 < chars.length; i++) add(chars[i] + chars[i + 1]);
    return counts;
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // 句子 → 列（同時間的併在一起），每列一個群組編號（相似的列同一號）
  function buildRows(lines) {
    const rows = [];
    lines.forEach((line, index) => {
      const time = Number(line && line.time) || 0;
      const key = normKey(line && line.text);
      const last = rows[rows.length - 1];
      if (last && Math.abs(time - last.time) <= SAME_ROW_MS) { last.lines.push(index); last.key += key; return; }
      rows.push({ time, lines: [index], key });
    });
    // 每列跟之前的代表列比：完全相同直接同號；否則用倒排索引算雙字組交集（多重集合），
    // 取 Dice 最高、且 ≥ SIMILAR_DICE 的那一號（長度差一倍以上、或少於 3 個字的不算相似）
    const ids = new Map();
    const reps = [];
    const byKey = new Map();
    const index = new Map();
    const shared = new Float64Array(rows.length + 1);
    for (const r of rows) {
      r.len = [...r.key].length;
      r.filler = isFiller(r.key);
      const counts = gramCounts(r.key, ids);
      let total = 0;
      counts.forEach((c) => { total += c; });
      let id = byKey.has(r.key) ? byKey.get(r.key) : -1;
      if (id < 0 && r.len >= 3) {
        const touched = [];
        counts.forEach((c, g) => {
          const list = index.get(g);
          if (!list) return;
          for (const [k, ck] of list) { if (!shared[k]) touched.push(k); shared[k] += Math.min(c, ck); }
        });
        let best = 0;
        for (const k of touched) {
          const rep = reps[k];
          const short = Math.min(r.len, rep.len), long = Math.max(r.len, rep.len);
          const d = (2 * shared[k]) / (total + rep.total);
          if (rep.len >= 3 && short / long >= 0.5 && d >= SIMILAR_DICE && (d > best || (d === best && k < id))) { best = d; id = k; }
          shared[k] = 0;
        }
      }
      if (id < 0) {
        id = reps.length;
        reps.push({ len: r.len, total });
        byKey.set(r.key, id);
        counts.forEach((c, g) => { if (!index.has(g)) index.set(g, []); index.get(g).push([id, c]); });
      }
      r.id = id;
    }
    return rows;
  }

  // 找副歌：重複最多的區塊（每一次出現的第一列一定要相同，其他列最多錯一列）。
  // 分數＝其他每次出現對上的非填詞列數總和；同分取比對品質高的、再取次數多的、再取短的。
  function findChorus(rows) {
    const n = rows.length;
    const posOf = new Map();
    rows.forEach((r, i) => { if (!posOf.has(r.id)) posOf.set(r.id, []); posOf.get(r.id).push(i); });
    let best = null;
    for (let L = MIN_BLOCK; L <= Math.min(MAX_BLOCK, n >> 1); L++) {
      const tol = L >= 4 ? 1 : 0;
      for (let a = 0; a + L <= n; a++) {
        const starts = posOf.get(rows[a].id);
        // 第一列只出現一次、或是填詞（不讓 la la la 當副歌開頭）：不可能是副歌開頭
        if (starts.length < 2 || rows[a].filler) continue;
        let solid = 0;
        for (let k = 0; k < L; k++) if (!rows[a + k].filler) solid++;
        if (solid < MIN_BLOCK) continue;
        const occ = [];
        let score = 0, quality = 0, free = 0;
        for (const b of starts) {
          if (b < free || b + L > n) continue;
          let hit = 0, got = 0;
          for (let k = 0; k < L; k++) if (rows[a + k].id === rows[b + k].id) { hit++; if (!rows[b + k].filler) got++; }
          if (hit < L - tol) continue;
          occ.push(b); quality += hit / L; if (b !== a) score += got; free = b + L;
        }
        if (occ.length < 2 || !occ.includes(a)) continue;
        quality /= occ.length;
        const better = !best || score > best.score
          || (score === best.score && (quality > best.quality + 1e-9
            || (Math.abs(quality - best.quality) < 1e-9 && occ.length > best.occ.length)));
        if (better) best = { start: a, length: L, solid, occ, score, quality };
      }
    }
    return best;
  }

  function infer(lines, options) {
    const opts = options || {};
    const minConfidence = typeof opts.minConfidence === 'number' ? opts.minConfidence : MIN_CONFIDENCE;
    const list = Array.isArray(lines) ? lines.filter((l) => l && typeof l.text === 'string') : [];
    const none = (reason, confidence) => ({ sections: null, confidence: confidence || 0, labels: list.map(() => null), chorus: null, reason });
    if (!list.length) return none('empty');
    const rows = buildRows(list);
    const n = rows.length;
    if (n < MIN_ROWS) return none('too-short');
    if (rows.every((r) => r.filler)) return none('filler');

    const chorus = findChorus(rows);
    if (!chorus) return none('no-repeat');

    const label = new Array(n).fill(null);
    const occOf = new Array(n).fill(-1);
    const chorusIds = new Set();
    for (let k = 0; k < chorus.length; k++) chorusIds.add(rows[chorus.start + k].id);
    const gapsMs = [];
    for (let i = 1; i < n; i++) gapsMs.push(rows[i].time - rows[i - 1].time);
    const medGap = median(gapsMs) || 3000;
    const longGapBefore = (i) => i > 0 && rows[i].time - rows[i - 1].time >= Math.max(GAP_MIN_MS, medGap * GAP_RATIO);

    // 副歌每一次出現；後面緊接著、跟副歌某列相同的列也算進去（最多再多一倍長）
    const occ = chorus.occ.map((b) => [b, b + chorus.length - 1]);
    occ.forEach((o, k) => {
      const limit = Math.min(n - 1, o[1] + chorus.length, k + 1 < occ.length ? occ[k + 1][0] - 1 : n - 1);
      while (o[1] < limit && chorusIds.has(rows[o[1] + 1].id) && !longGapBefore(o[1] + 1)) o[1]++;
      for (let i = o[0]; i <= o[1]; i++) { label[i] = 'chorus'; occOf[i] = k; }
    });

    // pre_chorus：副歌前面緊接著（中間沒有長空檔）、在兩次以上副歌前都一樣的那幾列（2–4 列，取最長的）
    const runBefore = (start) => {
      const out = [];
      if (longGapBefore(start)) return out;
      for (let i = start - 1; i >= 0 && label[i] === null && out.length < 4; i--) { out.unshift(i); if (longGapBefore(i)) break; }
      return out;
    };
    const sameRows = (x, y) => x.length === y.length && x.every((row, k) => rows[row].id === rows[y[k]].id);
    for (let s = 4; s >= 2; s--) {
      const tails = occ.map((o) => runBefore(o[0])).map((r) => (r.length >= s ? r.slice(-s) : null));
      const hit = tails.map((t, x) => !!t && tails.some((u, y) => y !== x && u && sameRows(t, u)));
      if (!hit.some(Boolean)) continue;
      tails.forEach((t, x) => { if (hit[x]) t.forEach((i) => { label[i] = 'pre_chorus'; }); });
      break;
    }

    // post_chorus：副歌後面緊接著、在兩次以上副歌後都一樣的 1–2 列
    const runAfter = (end) => { const out = []; for (let i = end + 1; i < n && label[i] === null && out.length < 2; i++) { if (longGapBefore(i)) break; out.push(i); } return out; };
    const heads = occ.map((o) => runAfter(o[1]));
    heads.forEach((h, x) => {
      if (!h.length) return;
      let s = 0;
      for (let y = 0; y < heads.length; y++) {
        if (y === x) continue;
        let k = 0;
        while (k < h.length && k < heads[y].length && rows[h[k]].id === rows[heads[y][k]].id) k++;
        s = Math.max(s, k);
      }
      for (let k = 0; k < s; k++) label[h[k]] = 'post_chorus';
    });

    // 其他連續的列：依位置決定 verse／bridge／intro／outro；長空檔也切段
    const firstChorus = occ[0][0];
    const lastChorusEnd = occ[occ.length - 1][1];
    const runs = [];
    for (let i = 0; i < n;) {
      if (label[i] !== null) { i++; continue; }
      let j = i;
      while (j + 1 < n && label[j + 1] === null && !longGapBefore(j + 1)) j++;
      runs.push([i, j]); i = j + 1;
    }
    const verseLens = runs.filter(([a]) => a < firstChorus).map(([a, b]) => b - a + 1);
    const verseLen = Math.max(4, median(verseLens.length ? verseLens : [4]));
    for (const [a, b] of runs) {
      const len = b - a + 1;
      const choirsBefore = occ.filter((o) => o[1] < a).length;
      let l = 'verse';
      if (a === 0 && len <= 2 && b + 1 < n && longGapBefore(b + 1) && b + 1 <= firstChorus) l = 'intro';
      else if (a > lastChorusEnd) l = len <= 3 ? 'outro' : 'verse';
      else if (choirsBefore >= 2 && len <= Math.max(4, Math.round(verseLen * 0.75))) l = 'bridge';
      for (let i = a; i <= b; i++) label[i] = l;
    }

    // 信心
    const solidRows = rows.filter((r) => !r.filler).length;
    let chorusRows = 0;
    for (let i = 0; i < n; i++) if (label[i] === 'chorus' && !rows[i].filler) chorusRows++;
    const coverage = chorusRows / Math.max(1, solidRows);
    const s1 = Math.min(1, chorus.score / 6);
    const s2 = coverage < 0.15 ? Math.max(0, (coverage - 0.05) / 0.1) : coverage > 0.65 ? Math.max(0, (0.85 - coverage) / 0.2) : 1;
    const others = n - label.filter((l) => l === 'chorus' || l === 'post_chorus').length;
    const s3 = others >= 3 ? 1 : 0;
    const confidence = Math.round(s1 * s2 * s3 * chorus.quality * 1000) / 1000;
    const chorusInfo = { length: chorus.length, count: occ.length };
    if (confidence < minConfidence) return Object.assign(none(coverage > 0.65 ? 'all-chorus' : 'weak', confidence), { chorus: chorusInfo });

    // 列 → 段落（秒）。同一種 label 但不同次副歌、或中間隔了長空檔，都是不同段落。
    const sections = [];
    const push = (start, end, l) => { if (end > start + 1e-6) sections.push({ start: +start.toFixed(3), end: +end.toFixed(3), label: l }); };
    const firstT = rows[0].time / 1000;
    if (firstT >= GAP_MIN_MS / 1000) push(0, firstT, 'intro');
    let segStart = 0;
    for (let i = 1; i <= n; i++) {
      const boundary = i === n || label[i] !== label[segStart] || occOf[i] !== occOf[segStart] || longGapBefore(i);
      if (!boundary) continue;
      const t0 = segStart === 0 && firstT < GAP_MIN_MS / 1000 ? 0 : rows[segStart].time / 1000;
      if (i < n && longGapBefore(i)) {
        // 長空檔：最後一句唱完（估句距中位數、至少 2 秒、最多 6 秒）到下一句之間是 inst
        const lastT = rows[i - 1].time / 1000;
        const gapStart = lastT + Math.min(6, Math.max(2, medGap / 1000 * 1.2));
        push(t0, gapStart, label[segStart]);
        push(gapStart, rows[i].time / 1000, 'inst');
      } else {
        const t1 = i === n ? rows[n - 1].time / 1000 + Math.min(8, Math.max(4, medGap / 1000 * 2)) : rows[i].time / 1000;
        push(t0, t1, label[segStart]);
      }
      segStart = i;
    }
    const lineLabels = new Array(list.length).fill(null);
    rows.forEach((r, i) => r.lines.forEach((li) => { lineLabels[li] = label[i]; }));
    return { sections, confidence, labels: lineLabels, chorus: chorusInfo, reason: 'ok' };
  }

  function forPlan(lines) {
    try { return infer(lines).sections; } catch (e) { return null; }
  }

  return { infer, forPlan, normKey, isFiller, MIN_CONFIDENCE, LABELS };
}));
