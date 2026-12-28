/**
 * 歌詞時間軸編輯器的純計算（不碰 DOM，面板與 Node 測試共用同一份）
 *
 *   splitUnits(text)                 一句歌詞切成可以對時的「字」（中日韓一字一個、英文一個單字一個，標點黏前一個）
 *   remapWordsForText(line, newText) 改字後把原本的逐字時間搬到新文字上（字元層級 LCS 比對）
 *   makeDraft / commitDraft          編輯中的逐字草稿（絕對毫秒）與寫回歌詞行（相對毫秒）
 *   createTap / tapStamp / tapUndo   「邊聽邊敲」的狀態機
 *   nudgeWord / setWordStart         微調單一個字（夾在前後字之間）
 *   splitDraftUnit / mergeDraftUnits 把一個計時單位拆成幾個字／跟下一個字合併
 *   distributeEvenly                 平均分配
 *   prepareLinesForApply / validateLine
 *   buildRawLyrics(lines, opts)      依編輯後的歌詞行重新產生原始歌詞文字（KRC／LRC）
 *
 * 時間單位一律毫秒。歌詞行：{ time, duration?, endTime?, text, phonetic, xieyin?, translation?, furigana?,
 * singer?, singerLabel?, words?: [{ text, start（相對 line.time）, duration, phonetic }] }。
 * 瀏覽器用 <script src> 載入後掛在 window.LyricWordTiming；Node 端 require() 取得同一份。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LyricWordTiming = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WORD_MAX_MS = 5000;      // 最後一個字沒敲結尾時，最長給 5 秒
  const WORD_MIN_MS = 120;       // 也至少 120ms
  const WORD_GLUE_MS = 40;   // 兩個字之間的空隙不到這麼長，就當作本來是連著的
  const INSERT_MIN_MS = 80;      // 改字插入新字時，切出來的兩段都盡量不短於這個長度
  const REWRITE_SURVIVAL = 0.5;  // 留下的字少於一半＝整句重寫

  // ─── 字素（grapheme）：表情符號、組合字元不可拆開 ───
  let segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  } catch (_) { segmenter = null; }

  const RE_EXTEND = /^[\p{M}‍\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/u;
  function graphemes(text) {
    const value = String(text == null ? '' : text);
    if (!value) return [];
    if (segmenter) return Array.from(segmenter.segment(value), (s) => s.segment);
    const out = [];
    for (const ch of value) {
      const prev = out[out.length - 1];
      if (prev !== undefined && (RE_EXTEND.test(ch) || prev.endsWith('‍')
        || (/^[\u{1F1E6}-\u{1F1FF}]$/u.test(ch) && /^[\u{1F1E6}-\u{1F1FF}]$/u.test(prev)))) {
        out[out.length - 1] = prev + ch;
      } else out.push(ch);
    }
    return out;
  }

  const RE_CJK = /^[\p{Script=Han}々〆〇]/u;
  const RE_KANA_TAIL = /^[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶー゛゜ㇰ-ㇿ]/u;
  const RE_KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const RE_HANGUL = /^\p{Script=Hangul}/u;
  const RE_ALNUM = /^[\p{L}\p{N}]/u;
  const RE_JOIN = /^['’\-‐]$/u;

  function classify(g) {
    if (RE_CJK.test(g)) return 'cjk';
    if (RE_KANA_TAIL.test(g)) return 'kanaTail';
    if (RE_KANA.test(g)) return 'kana';
    if (RE_HANGUL.test(g)) return 'hangul';
    if (RE_ALNUM.test(g)) return 'latin';
    if (RE_JOIN.test(g)) return 'join';
    return 'attach';
  }
  /** 空白、標點、符號、表情：不單獨成為一個要對時的字 */
  function isAttachable(g) { const c = classify(g); return c === 'attach' || c === 'join'; }

  /**
   * 一句歌詞切成對時單位。中日韓一字一個（小寫假名與長音黏前一個假名）、連續英數字（含 ' -）一個，
   * 空白標點黏前一個；開頭的標點黏後一個。單位接起來一定等於原文。
   */
  function splitUnits(text) {
    const gs = graphemes(text);
    const units = [];
    let lastKind = null;
    let open = false;   // 最後一個單位還在吃英數字
    let pending = '';
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      let kind = classify(g);
      if (kind === 'join') {
        const nextAlnum = i + 1 < gs.length && classify(gs[i + 1]) === 'latin';
        kind = (open || nextAlnum) ? 'latin' : 'attach';
      }
      if (kind === 'attach') {
        if (units.length) { units[units.length - 1] += g; open = false; } else pending += g;
        continue;
      }
      if (kind === 'kanaTail' && units.length && (lastKind === 'kana' || lastKind === 'kanaTail') && !/[\s\p{P}]$/u.test(units[units.length - 1])) {
        units[units.length - 1] += g;
        lastKind = 'kanaTail';
        continue;
      }
      if (kind === 'latin' && open) { units[units.length - 1] += g; continue; }
      units.push(pending + g);
      pending = '';
      lastKind = kind === 'kanaTail' ? 'kana' : kind;
      open = kind === 'latin';
    }
    if (pending) units.push(pending);
    return units;
  }

  const hasWords = (line) => !!(line && Array.isArray(line.words) && line.words.length > 0);
  const finite = (n) => typeof n === 'number' && Number.isFinite(n);
  const cloneWord = (w) => ({ ...w });

  /** 一句的時間範圍（絕對毫秒）。逐字的以最後一個字結尾；否則用 duration、下一句開頭，最後一句給 5 秒。 */
  function lineSpan(line, nextLine) {
    const start = finite(line && line.time) ? line.time : 0;
    let end = null;
    if (hasWords(line)) {
      const last = line.words[line.words.length - 1];
      end = start + (Number(last.start) || 0) + (Number(last.duration) || 0);
    }
    if (finite(line && line.duration) && line.duration > 0) end = Math.max(end || 0, start + line.duration);
    if (end == null && nextLine && finite(nextLine.time) && nextLine.time > start) end = nextLine.time;
    if (end == null) end = start + WORD_MAX_MS;
    return { start, end: Math.max(end, start + 300) };
  }

  // ═══ 改字：把原本的逐字時間搬到新文字 ═══

  function lcsPairs(a, b) {
    const n = a.length; const m = b.length;
    // 歌詞一句通常幾十個字；太長就退化成「只比頭尾」以免卡住面板
    if (n * m > 250000) {
      const pairs = [];
      let i = 0;
      while (i < n && i < m && a[i] === b[i]) { pairs.push([i, i]); i++; }
      let j = 0;
      const tail = [];
      while (j < n - i && j < m - i && a[n - 1 - j] === b[m - 1 - j]) { tail.unshift([n - 1 - j, m - 1 - j]); j++; }
      return pairs.concat(tail);
    }
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const pairs = [];
    let i = 0; let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
      else j++;
    }
    return pairs;
  }

  /** 原文每個字素屬於哪個 word（-1＝不在任何 word 的文字裡，例如來源丟掉的純空白 word） */
  function mapTextToWords(textGs, words) {
    const owner = new Array(textGs.length).fill(-1);
    let t = 0;
    for (let w = 0; w < words.length; w++) {
      const wg = graphemes(words[w].text);
      for (const g of wg) {
        let k = t;
        while (k < textGs.length && textGs[k] !== g) k++;
        if (k >= textGs.length) break;
        owner[k] = w;
        t = k + 1;
      }
    }
    return owner;
  }

  const countSolid = (gs) => gs.filter((g) => !/^\s+$/u.test(g)).length;

  function spreadUnits(units, startRel, endRel) {
    const n = units.length;
    if (!n) return [];
    const span = Math.max(0, endRel - startRel);
    const step = n ? span / n : 0;
    return units.map((text, i) => {
      const s = Math.round(startRel + step * i);
      const e = i === n - 1 ? Math.round(endRel) : Math.round(startRel + step * (i + 1));
      return { text, start: s, duration: Math.max(0, e - s), phonetic: '' };
    });
  }

  /** 從 [s,e] 切出後段（插入用）：兩段都盡量不少於 INSERT_MIN_MS；太短就對半 */
  function cutPoint(s, e, fromHead) {
    const len = Math.max(0, e - s);
    if (len < INSERT_MIN_MS * 2) return Math.round(s + len / 2);
    const half = len / 2;
    return Math.round(fromHead ? s + Math.max(INSERT_MIN_MS, half) : e - Math.max(INSERT_MIN_MS, half));
  }

  /**
   * 改字後重新對應逐字時間。
   * @returns {{ words: Array|null, rewritten: boolean, changed: boolean[] }}
   *   words：新的逐字（相對毫秒）；原本沒有逐字就回 null。changed[i]：新 words[i] 的文字是否跟原本不同。
   *   rewritten：幾乎整句重寫，改成平均分配（面板標「時間待重對」）。
   */
  function remapWordsForText(line, newText) {
    const oldText = String((line && line.text) || '');
    newText = String(newText == null ? '' : newText);
    if (!hasWords(line)) return { words: null, rewritten: false, changed: [] };
    const oldWords = line.words;
    if (newText === oldText) return { words: oldWords.map(cloneWord), rewritten: false, changed: oldWords.map(() => false) };

    const joined = oldWords.map((w) => String(w.text || '')).join('');
    const baseText = graphemes(oldText).length && mapTextToWords(graphemes(oldText), oldWords).some((o) => o >= 0) ? oldText : joined;
    const oldGs = graphemes(baseText);
    const newGs = graphemes(newText);
    const owner = mapTextToWords(oldGs, oldWords);
    const pairs = lcsPairs(oldGs, newGs);

    const survived = pairs.filter(([i]) => !/^\s+$/u.test(oldGs[i])).length;
    const denom = Math.max(countSolid(oldGs), countSolid(newGs), 1);
    const first = oldWords[0];
    const last = oldWords[oldWords.length - 1];
    const spanStart = Number(first.start) || 0;
    const spanEnd = (Number(last.start) || 0) + (Number(last.duration) || 0);
    if (survived / denom < REWRITE_SURVIVAL) {
      const words = spreadUnits(splitUnits(newText), spanStart, spanEnd);
      return { words, rewritten: true, changed: words.map(() => true) };
    }

    // 1) 每個新字素指派給：原本的某個 word（key 'w:i'）、插入組（'n:<前一個原 word>:<序號>'）或「不在 word 裡」
    const assign = new Array(newGs.length).fill(null);
    let insertSeq = 0;
    const pairAt = pairs.concat([[oldGs.length, newGs.length]]);
    let pi = 0; let ni = 0;
    const lastOwnerBefore = (oi) => { for (let k = oi - 1; k >= 0; k--) if (owner[k] >= 0) return owner[k]; return -1; };
    const firstOwnerFrom = (oi) => { for (let k = oi; k < owner.length; k++) if (owner[k] >= 0) return owner[k]; return -1; };
    const latin = (grapheme) => !!grapheme && classify(grapheme) === 'latin';
    const joiner = (grapheme) => !!grapheme && classify(grapheme) === 'join';
    const startsLatin = (graphemes, start) => latin(graphemes[start])
      || (joiner(graphemes[start]) && latin(graphemes[start + 1]));
    const endsLatin = (graphemes, end) => latin(graphemes[end])
      || (joiner(graphemes[end]) && latin(graphemes[end - 1]));
    for (const [oe, ne] of pairAt) {
      // 這一段：舊 [pi, oe) 對新 [ni, ne)
      const oldRun = []; for (let k = pi; k < oe; k++) oldRun.push(k);
      const newRun = []; for (let k = ni; k < ne; k++) newRun.push(k);
      if (newRun.length) {
        const mapped = oldRun.filter((k) => owner[k] >= 0);
        if (mapped.length) {
          // 取代：新字依比例落在被取代的那幾個 word 裡（時間不動）
          newRun.forEach((k, idx) => { assign[k] = { w: owner[mapped[Math.floor(idx * mapped.length / newRun.length)]] }; });
        } else {
          // 插入：前後是同一個 word 就併進去；否則成為新的字
          const before = lastOwnerBefore(pi);
          const after = firstOwnerFrom(oe);
          // 英文單字的數字、字母或連字標點接尾／接頭，延用整個單字的時間
          const joinsBefore = before >= 0 && owner[pi - 1] === before
            && (latin(oldGs[pi - 1]) || (owner[pi - 2] === before && endsLatin(oldGs, pi - 1)))
            && startsLatin(newGs, newRun[0]);
          const joinsAfter = after >= 0 && owner[oe] === after
            && (latin(oldGs[oe]) || (owner[oe + 1] === after && startsLatin(oldGs, oe)))
            && endsLatin(newGs, newRun[newRun.length - 1]);
          if (before >= 0 && before === after) newRun.forEach((k) => { assign[k] = { w: before }; });
          else if (joinsBefore) newRun.forEach((k) => { assign[k] = { w: before }; });
          else if (joinsAfter) newRun.forEach((k) => { assign[k] = { w: after }; });
          else {
            const id = insertSeq++;
            newRun.forEach((k) => { assign[k] = { ins: id, after: before }; });
          }
        }
      }
      if (oe < oldGs.length && ne < newGs.length) assign[ne] = owner[oe] >= 0 ? { w: owner[oe] } : { none: true };
      pi = oe + 1; ni = ne + 1;
    }

    // 2) 依閱讀順序組出片段
    const segs = [];
    newGs.forEach((g, k) => {
      const a = assign[k];
      if (!a || a.none) return; // 原本就不在 word 裡的字（保持不在）
      const key = a.w !== undefined ? `w${a.w}` : `n${a.ins}`;
      const prev = segs[segs.length - 1];
      if (prev && prev.key === key) prev.text += g;
      else segs.push({ key, w: a.w, ins: a.ins, text: g });
    });

    // 3) 原本的 word：時間不動，只換文字；被刪光的 word 把時間讓給前一個（開頭的讓給後一個）
    const out = [];
    const keptOld = new Set(segs.filter((s) => s.w !== undefined).map((s) => s.w));
    let carryHead = null; // 開頭被刪掉的 word：時間讓給下一個 word
    let segIdx = 0;
    for (let w = 0; w < oldWords.length; w++) {
      // 先放「接在原 word w 前面」的插入片段（after === w-1 的）
      while (segIdx < segs.length && segs[segIdx].w === undefined) { out.push({ seg: segs[segIdx] }); segIdx++; }
      const ow = oldWords[w];
      if (!keptOld.has(w)) {
        const s = Number(ow.start) || 0; const e = s + (Number(ow.duration) || 0);
        const prevOld = [...out].reverse().find((o) => o.word);
        if (prevOld) prevOld.word.duration = Math.max(prevOld.word.duration, e - prevOld.word.start);
        else carryHead = carryHead == null ? s : Math.min(carryHead, s);
        continue;
      }
      const seg = segs[segIdx++];
      const word = cloneWord(ow);
      let changed = false;
      if (seg.text !== String(ow.text || '')) {
        word.text = seg.text; word.phonetic = ''; delete word.xieyin; delete word.xieyinManual; changed = true;
      }
      if (carryHead != null) {
        const e = word.start + word.duration;
        word.start = carryHead; word.duration = e - carryHead; carryHead = null;
      }
      out.push({ word, changed, orig: String(ow.text || '') });
    }
    while (segIdx < segs.length) { out.push({ seg: segs[segIdx] }); segIdx++; }

    // 4) 插入片段：開頭的空白標點黏前一個字；其餘切成單位，從前一個字的尾巴切時間（開頭插入從後一個字的頭切）
    const result = [];
    for (let i = 0; i < out.length; i++) {
      const item = out[i];
      if (item.word) {
        // 取代後字變多（「寫」→「輕輕刻」）：照切字規則拆開，平分原本那個字的時間
        const units = item.changed ? splitUnits(item.word.text) : null;
        if (units && units.length > splitUnits(item.orig).length) {
          spreadUnits(units, item.word.start, item.word.start + item.word.duration).forEach((w) => result.push({ word: w, changed: true }));
        } else result.push({ word: item.word, changed: item.changed });
        continue;
      }
      let text = item.seg.text;
      const gs = graphemes(text);
      let lead = 0;
      while (lead < gs.length && isAttachable(gs[lead])) lead++;
      const prev = result[result.length - 1];
      if (lead && prev) {
        prev.word.text += gs.slice(0, lead).join('');
        prev.word.phonetic = ''; delete prev.word.xieyin; prev.changed = true;
        text = gs.slice(lead).join('');
      }
      if (!text) continue;
      const units = splitUnits(text);
      if (prev) {
        const s = prev.word.start; const e = s + prev.word.duration;
        const cut = cutPoint(s, e, true);
        prev.word.duration = cut - s;
        spreadUnits(units, cut, e).forEach((w) => result.push({ word: w, changed: true }));
      } else {
        const nextItem = out.slice(i + 1).find((o) => o.word);
        if (!nextItem) {
          spreadUnits(units, spanStart, spanEnd).forEach((w) => result.push({ word: w, changed: true }));
          continue;
        }
        const s = nextItem.word.start; const e = s + nextItem.word.duration;
        const cut = cutPoint(s, e, false);
        spreadUnits(units, s, cut).forEach((w) => result.push({ word: w, changed: true }));
        nextItem.word.duration = e - cut; nextItem.word.start = cut;
      }
    }

    // 5) 改過、卻只剩空白標點的 word 併進前一個（開頭的併進後一個）
    for (let i = 0; i < result.length; i++) {
      const r = result[i];
      if (!r.changed || graphemes(r.word.text).some((g) => !isAttachable(g))) continue;
      if (result.length === 1) break;
      const e = r.word.start + r.word.duration;
      if (i > 0) {
        const p = result[i - 1];
        p.word.text += r.word.text; p.word.duration = Math.max(p.word.duration, e - p.word.start);
        if (p.changed === false) { p.word.phonetic = ''; delete p.word.xieyin; p.changed = true; }
      } else {
        const n = result[i + 1];
        const ne = n.word.start + n.word.duration;
        n.word.text = r.word.text + n.word.text; n.word.start = r.word.start; n.word.duration = ne - r.word.start;
        n.word.phonetic = ''; delete n.word.xieyin; n.changed = true;
      }
      result.splice(i, 1); i--;
    }
    return { words: result.map((r) => r.word), rewritten: false, changed: result.map((r) => r.changed) };
  }

  /**
   * 套用改字到一行：回傳新的行物件（不改原物件）。拼音、諧音、振假名改成空的，讓伺服器重新產生；
   * 手動諧音（xieyinManual）對應的是舊字，一起清掉。譯文、聲部不動。
   */
  function applyTextEdit(line, newText) {
    const text = String(newText == null ? '' : newText);
    if (!text.trim()) return { ok: false, reason: 'empty' };
    if (text === line.text) return { ok: true, line: { ...line, words: hasWords(line) ? line.words.map(cloneWord) : line.words }, rewritten: false, unchanged: true };
    const next = { ...line, text, phonetic: '' };
    delete next.xieyin; delete next.xieyinManual; delete next.furigana;
    const r = remapWordsForText(line, text);
    if (r.words) next.words = r.words;
    return { ok: true, line: next, rewritten: r.rewritten, unchanged: false };
  }

  // ═══ 逐字草稿（絕對毫秒）═══

  /** 從歌詞行做出草稿。沒有逐字的行先依文字切好單位、時間都還沒設。 */
  function makeDraft(line) {
    const lineTime = finite(line.time) ? line.time : 0;
    if (hasWords(line)) {
      // 只調開頭時，字的結尾怎麼辦：
      //   後面有停頓的字記 endAbs（原本唱到哪裡，絕對毫秒）：結尾留在原地，停頓不會被填滿；
      //   原本就緊接下一個字的記 tailGap（和下一個字之間那一點點空隙）：結尾照舊跟著下一個字的開頭走。
      const units = line.words.map((w, i) => {
        const start = lineTime + (Number(w.start) || 0);
        const dur = Number(w.duration);
        const nextWord = line.words[i + 1];
        const gap = nextWord && Number.isFinite(dur) && dur > 0 ? (Number(nextWord.start) || 0) - ((Number(w.start) || 0) + dur) : 0;
        const hasDur = !!nextWord && Number.isFinite(dur) && dur > 0;
        return { ...w, start, ...(hasDur && gap > WORD_GLUE_MS ? { endAbs: start + dur } : {}), ...(hasDur && gap >= 0 && gap <= WORD_GLUE_MS ? { tailGap: gap } : {}) };
      });
      const last = line.words[line.words.length - 1];
      return { lineTime, units, end: lineTime + (Number(last.start) || 0) + (Number(last.duration) || 0), hadWords: true };
    }
    return { lineTime, units: splitUnits(line.text).map((text) => ({ text, phonetic: '', start: null })), end: null, hadWords: false };
  }
  const cloneDraft = (d) => ({ ...d, units: d.units.map((u) => ({ ...u })) });
  const draftComplete = (d) => d.units.length > 0 && d.units.every((u) => finite(u.start));

  function shiftDraft(draft, delta) {
    const d = cloneDraft(draft);
    d.lineTime += delta;
    d.units.forEach((u) => { if (finite(u.start)) u.start += delta; if (finite(u.endAbs)) u.endAbs += delta; });
    if (finite(d.end)) d.end += delta;
    return d;
  }

  /** 最後一個字的結尾：有敲就用；否則下一句開頭，夾在 120ms～5 秒之間 */
  function fallbackEnd(lastStart, nextLineTime, line) {
    let candidate = finite(nextLineTime) ? nextLineTime
      : (line && finite(line.duration) && line.duration > 0 ? line.time + line.duration : lastStart + WORD_MAX_MS);
    candidate = Math.min(candidate, lastStart + WORD_MAX_MS);
    return Math.max(candidate, lastStart + WORD_MIN_MS);
  }

  /**
   * 草稿寫回歌詞行（回傳新物件）。每個字都有開頭才寫成逐字；否則維持逐句（拿掉 words）。
   * 開頭不往回跑（夾成遞增、不早於行首）；字的結尾＝原本的結尾（沒有、或已經被開頭超過，就到下一個字開頭），
   * 而且不超過下一個字的開頭；最後一個字用 end 或 fallbackEnd。
   */
  function commitDraft(line, draft, nextLineTime) {
    const next = { ...line, time: Math.max(0, Math.round(draft.lineTime)) };
    if (!draftComplete(draft)) {
      if (!draft.hadWords) delete next.words;
      return next;
    }
    const starts = [];
    let floor = next.time;
    for (const u of draft.units) { const s = Math.max(floor, Math.round(u.start)); starts.push(s); floor = s; }
    const lastStart = starts[starts.length - 1];
    let end = finite(draft.end) && draft.end >= lastStart ? Math.round(draft.end) : Math.round(fallbackEnd(lastStart, nextLineTime, line));
    end = Math.max(end, lastStart);
    next.words = draft.units.map((u, i) => {
      const w = { ...u };
      let e = i + 1 < starts.length ? starts[i + 1] : end;
      if (i + 1 < starts.length) {
        if (finite(u.endAbs) && u.endAbs > starts[i]) e = Math.min(e, Math.round(u.endAbs));
        else if (finite(u.tailGap)) e = Math.max(starts[i], e - u.tailGap);
      }
      delete w.endAbs; delete w.tailGap;
      w.start = starts[i] - next.time;
      w.duration = Math.max(0, e - starts[i]);
      return w;
    });
    const lastEnd = end - next.time;
    const oldEndAbs = finite(line.duration) && line.duration > 0 ? line.time + line.duration : null;
    if (oldEndAbs != null) next.duration = Math.max(lastEnd, oldEndAbs - next.time, 0);
    if (finite(line.endTime) && line.endTime > 0) next.endTime = Math.max(line.endTime, end);
    return next;
  }

  // ═══ 邊聽邊敲 ═══

  function createTap(draft) {
    return { draft: cloneDraft(draft), next: 0, last: null, history: [], finished: false };
  }
  /** 敲一下：前 n 下是每個字的開頭；第 n+1 下是最後一個字的結尾。比上一下早的敲擊不算。 */
  function tapStamp(state, rawTime) {
    if (state.finished || !finite(rawTime)) return { accepted: false, reason: 'finished' };
    // 排序和復原保留負偏移的先後；寫入草稿的時間不得早於零或微調後的行首。
    const t = Math.max(0, rawTime);
    if (state.last != null && (rawTime < state.last || t < state.draft.lineTime)) return { accepted: false, reason: 'early' };
    const n = state.draft.units.length;
    if (!n) return { accepted: false, reason: 'empty' };
    state.history.push({ draft: cloneDraft(state.draft), next: state.next, last: state.last });
    const first = state.next === 0;
    if (state.next < n) {
      state.draft.units[state.next].start = t;
      delete state.draft.units[state.next].endAbs; delete state.draft.units[state.next].tailGap; // 重新敲過的字：結尾重新算（到下一個字）
      if (first) state.draft.lineTime = t;
      state.next += 1;
    } else {
      // 負結尾沿用原本的 fallbackEnd，恰好零則是有效結尾。
      state.draft.end = rawTime < 0 ? null : t;
      state.finished = true;
    }
    state.last = rawTime;
    return { accepted: true, first, finished: state.finished };
  }
  function tapUndo(state) {
    const prev = state.history.pop();
    if (!prev) return false;
    state.draft = prev.draft; state.next = prev.next; state.last = prev.last; state.finished = false;
    return true;
  }
  /** 中途離開：敲過的保留；還沒敲到的字維持原本的時間（原本沒有就是未設定）。 */
  function tapResult(state) {
    const d = cloneDraft(state.draft);
    if (!state.finished && state.next < d.units.length && state.next > 0 && !d.hadWords) d.end = null;
    return d;
  }

  // ═══ 微調 ═══

  function wordBounds(draft, i) {
    let lo = draft.lineTime;
    for (let k = i - 1; k >= 0; k--) if (finite(draft.units[k].start)) { lo = draft.units[k].start; break; }
    let hi = Infinity;
    for (let k = i + 1; k < draft.units.length; k++) if (finite(draft.units[k].start)) { hi = draft.units[k].start; break; }
    if (hi === Infinity && finite(draft.end)) hi = draft.end;
    return { lo, hi };
  }
  /** 指定某個字的開頭，夾在前後字之間。回傳 { draft, value, clamped } */
  function setWordStart(draft, i, t) {
    const d = cloneDraft(draft);
    if (!d.units[i] || !finite(t)) return { draft: d, value: null, clamped: false };
    const { lo, hi } = wordBounds(d, i);
    const value = Math.round(Math.min(hi, Math.max(lo, t)));
    d.units[i].start = value;
    return { draft: d, value, clamped: value !== Math.round(t) };
  }
  function nudgeWord(draft, i, delta) {
    if (!draft.units[i] || !finite(draft.units[i].start)) return { draft: cloneDraft(draft), value: null, clamped: false };
    return setWordStart(draft, i, draft.units[i].start + delta);
  }

  /** 平均分配：把每個字平均放進 [start, end]（每個字最長 5 秒） */
  function distributeEvenly(draft, start, end) {
    const d = cloneDraft(draft);
    const n = d.units.length;
    if (!n) return d;
    const step = Math.min(WORD_MAX_MS, Math.max(0, end - start) / n);
    d.units.forEach((u, i) => { u.start = Math.round(start + step * i); delete u.endAbs; delete u.tailGap; });
    d.end = Math.round(start + step * n);
    d.lineTime = Math.min(d.lineTime, start);
    return d;
  }

  // ═══ 拆開／合併（編輯器的「字」是一個計時單位；來源常把兩個字當一個單位）═══

  /** 這個字（單位）能不能拆：照 splitUnits 的規則切出兩段以上才行（單一個字、單一個英文單字不能再拆） */
  function canSplitUnit(draft, i) {
    const u = draft && draft.units && draft.units[i];
    return !!u && splitUnits(u.text).length >= 2;
  }
  function canMergeUnit(draft, i) {
    return !!(draft && draft.units && i >= 0 && i + 1 < draft.units.length);
  }
  /** 文字變了的單位：跟改字一樣，拼音清掉讓伺服器重算，手動諧音（對應舊字）一起丟掉 */
  function markUnitTextChanged(u) {
    u.phonetic = ''; delete u.xieyin; delete u.xieyinManual;
    return u;
  }
  /** 一個單位實際唱到哪裡（絕對毫秒）：跟 commitDraft 算結尾的規則一樣 */
  function unitEffectiveEnd(draft, i, ctx) {
    const u = draft.units[i];
    const fixedEnd = i + 1 < draft.units.length && finite(u.endAbs) && u.endAbs > u.start ? u.endAbs : null;
    for (let k = i + 1; k < draft.units.length; k++) {
      const nextStart = draft.units[k].start;
      if (!finite(nextStart)) continue;
      // Match commitDraft: a fixed word end cannot extend past the next known start.
      const end = fixedEnd == null ? nextStart - (finite(u.tailGap) ? u.tailGap : 0) : Math.min(fixedEnd, nextStart);
      return { end: Math.max(u.start, end), fallback: false };
    }
    if (fixedEnd != null) return { end: fixedEnd, fallback: false };
    if (finite(draft.end) && draft.end >= u.start) return { end: draft.end, fallback: false };
    return { end: fallbackEnd(u.start, ctx && ctx.nextLineTime, ctx && ctx.line), fallback: true };
  }

  /**
   * 把第 i 個字拆成 splitUnits 切出來的幾段。有開頭：幾段平分這個字自己的時間（第一段維持原本的開頭）；
   * 沒有開頭：幾段都沒有。最後一段接手原本的 endAbs／tailGap（其他段彼此緊接）。
   * @param ctx { line, nextLineTime }：這個字是最後一個、又沒有任何結尾資訊時，用跟 commitDraft 一樣的備用結尾
   * @returns {{ ok: boolean, reason?: string, draft: object, select: number, count: number }}
   */
  function splitDraftUnit(draft, i, ctx) {
    const d = cloneDraft(draft);
    const u = d.units[i];
    if (!u) return { ok: false, reason: 'missing', draft: d, select: i, count: 0 };
    const pieces = splitUnits(u.text);
    if (pieces.length < 2) return { ok: false, reason: 'single', draft: d, select: i, count: 1 };
    const timed = finite(u.start);
    let span = 0;
    if (timed) {
      const e = unitEffectiveEnd(d, i, ctx);
      span = Math.max(0, e.end - u.start);
      // 最後一個字原本沒有明確的結尾：現在釘住，免得它的開頭往後挪之後結尾跟著飄
      if (e.fallback) d.end = Math.round(e.end);
    }
    let floor = timed ? u.start : null;
    const made = pieces.map((text, k) => {
      const piece = { ...u, text };
      delete piece.endAbs; delete piece.tailGap;
      markUnitTextChanged(piece);
      if (timed) {
        const s = k === 0 ? u.start : Math.max(floor, Math.round(u.start + span * k / pieces.length));
        piece.start = s; floor = s;
      } else piece.start = null;
      if (k === pieces.length - 1) {
        if (finite(u.endAbs)) piece.endAbs = u.endAbs;
        if (finite(u.tailGap)) piece.tailGap = u.tailGap;
      }
      return piece;
    });
    d.units.splice(i, 1, ...made);
    return { ok: true, draft: d, select: i, count: pieces.length };
  }

  /**
   * 第 i 個字跟後一個字併成一個。文字接起來；開頭用前一個字的（前一個沒有開頭就沒有，
   * 不拿後一個字的時間去冒充前一個字的開頭）；結尾（endAbs／tailGap）用後一個字的。
   */
  function mergeDraftUnits(draft, i) {
    const d = cloneDraft(draft);
    const a = d.units[i];
    const b = d.units[i + 1];
    if (!a || !b) return { ok: false, reason: 'last', draft: d, select: i };
    const merged = { ...a, text: String(a.text || '') + String(b.text || '') };
    delete merged.endAbs; delete merged.tailGap;
    markUnitTextChanged(merged);
    if (finite(a.start)) {
      merged.start = a.start;
      if (finite(b.endAbs)) merged.endAbs = b.endAbs;
      if (finite(b.tailGap)) merged.tailGap = b.tailGap;
    } else merged.start = null;
    d.units.splice(i, 2, merged);
    return { ok: true, draft: d, select: i };
  }

  // ═══ 套用前的整理與檢查 ═══

  function normalizeWords(line) {
    if (!hasWords(line)) return line;
    const out = { ...line };
    let floor = 0;
    out.words = line.words.map((w) => {
      const s = Math.max(floor, Math.round(Number(w.start) || 0));
      const word = { ...w, start: s, duration: Math.max(0, Math.round(Number(w.duration) || 0)) };
      floor = s;
      return word;
    });
    for (let i = 0; i + 1 < out.words.length; i++) {
      const room = out.words[i + 1].start - out.words[i].start;
      if (out.words[i].duration > room) out.words[i].duration = room;
    }
    if (finite(out.duration) && out.duration > 0) {
      const last = out.words[out.words.length - 1];
      out.duration = Math.max(out.duration, last.start + last.duration);
    }
    return out;
  }
  /** 套用前：逐字排好、不重疊，整份依時間排序（同時間保持原順序） */
  function prepareLinesForApply(lines) {
    return lines.map((l, i) => ({ l: normalizeWords(l), i }))
      .sort((a, b) => (a.l.time - b.l.time) || (a.i - b.i))
      .map((x) => x.l);
  }
  function validateLine(line) {
    const errors = [];
    if (!finite(line.time) || line.time < 0) errors.push('time');
    if (!String(line.text || '').trim()) errors.push('text');
    if (hasWords(line)) {
      let prevEnd = -Infinity; let prevStart = -Infinity;
      line.words.forEach((w, i) => {
        if (!finite(w.start) || w.start < 0) errors.push(`start@${i}`);
        if (!finite(w.duration) || w.duration < 0) errors.push(`duration@${i}`);
        if (w.start < prevStart) errors.push(`order@${i}`);
        if (w.start < prevEnd) errors.push(`overlap@${i}`);
        prevStart = w.start; prevEnd = w.start + w.duration;
      });
      if (finite(line.duration) && line.duration > 0 && line.duration < prevEnd) errors.push('duration');
    }
    return errors;
  }

  // ═══ 整行新增／刪除（編輯器的列：每列有固定 id，不靠陣列位置）═══
  //   row = { id, line, orig（打開時的樣子；新加的列是 null）, deleted, isNew }

  const NEW_LINE_GAP_MS = 2000;   // 加在第一行上面：比第一行早 2 秒
  const NEW_LINE_TAIL_MS = 3000;  // 加在最後一行下面：前一行的長度，不知道就 3 秒

  function createRows(lines) {
    return (lines || []).map((line, i) => ({ id: i, line, orig: cloneLine(line), deleted: false, isNew: false }));
  }
  function cloneLine(l) { return { ...l, ...(Array.isArray(l.words) ? { words: l.words.map(cloneWord) } : {}) }; }

  /** 新的一行放在兩個鄰居中間；最上面＝第一行前 2 秒（不小於 0）；最下面＝最後一行加它的長度（不知道就 3 秒） */
  function newLineTime(prev, next) {
    if (prev && next) return Math.round((prev.time + next.time) / 2);
    if (next) return Math.max(0, Math.round(next.time - NEW_LINE_GAP_MS));
    if (prev) {
      let len = 0;
      if (hasWords(prev)) { const last = prev.words[prev.words.length - 1]; len = (Number(last.start) || 0) + (Number(last.duration) || 0); }
      if (finite(prev.duration) && prev.duration > 0) len = Math.max(len, prev.duration);
      return Math.round(prev.time + (len > 0 ? len : NEW_LINE_TAIL_MS));
    }
    return 0;
  }
  /** 在 refId 那一列的上方／下方加一行（鄰居只看沒被刪的列）。回傳 { rows, row } */
  function insertRow(rows, refId, where, newId) {
    const list = rows.slice();
    const at = list.findIndex((r) => r.id === refId);
    if (at < 0) return { rows: list, row: null };
    const live = (from, step) => { for (let k = from; k >= 0 && k < list.length; k += step) if (!list[k].deleted) return list[k].line; return null; };
    const pos = where === 'above' ? at : at + 1;
    const prev = live(pos - 1, -1);
    const next = live(pos, 1);
    const row = { id: newId, line: { time: newLineTime(prev, next), text: '', phonetic: '' }, orig: null, deleted: false, isNew: true };
    list.splice(pos, 0, row);
    return { rows: list, row };
  }
  /** 刪除＝先標記（套用前都能復原）；新加、還沒打字的列直接拿掉 */
  function deleteRow(rows, id) {
    const row = rows.find((r) => r.id === id);
    if (row && row.isNew && !String(row.line.text || '').trim()) return removeRow(rows, id);
    return rows.map((r) => (r.id === id ? { ...r, deleted: true } : r));
  }
  function restoreRow(rows, id) { return rows.map((r) => (r.id === id ? { ...r, deleted: false } : r)); }
  function removeRow(rows, id) { return rows.filter((r) => r.id !== id); }

  /** 有沒有任何改動（時間、文字、逐字、加行、刪行） */
  function rowsChanged(rows) {
    return rows.some((r) => r.deleted || r.isNew || !r.orig || JSON.stringify(r.line) !== JSON.stringify(r.orig));
  }
  /** 結構或文字／逐字改過（要重建原始文字）；只改行首時間不算 */
  function rowsNeedRawRebuild(rows) {
    const strip = (l) => ({ ...l, time: 0 });
    return rows.some((r) => r.deleted || r.isNew || !r.orig || JSON.stringify(strip(r.line)) !== JSON.stringify(strip(r.orig)));
  }
  /** 套用：拿掉刪除的列與沒打字的新列，依時間排序；全部刪光不行 */
  function rowsForApply(rows) {
    const kept = rows.filter((r) => !r.deleted && !(r.isNew && !String(r.line.text || '').trim()));
    if (!kept.length) return { ok: false, reason: 'all-deleted' };
    return { ok: true, lines: prepareLinesForApply(kept.map((r) => r.line)) };
  }

  // ═══ 原始歌詞文字（KRC／LRC）重新產生 ═══

  const pad = (n, w = 2) => String(n).padStart(w, '0');
  function ts(ms) {
    ms = Math.max(0, Math.round(ms));
    return `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
  }
  const krcSafe = (s) => String(s).replace(/</g, '＜').replace(/\[/g, '［').replace(/\]/g, '］').replace(/[\r\n]+/g, ' ');
  const lrcSafe = (s) => String(s).replace(/[\r\n]+/g, ' ');
  const HEADER_RE = /^\[[A-Za-z#][\w#]*:[^\]]*\]\s*$/;

  /**
   * 依歌詞行重新產生原始文字，讓「原始文字」與 parsedLyrics 一致（面板預覽、重新解析都看得到改過的字）。
   * - 原本是 KRC、或每一行都有逐字 → KRC：每行 [時間]<行長>，聲部代號照 ttml 的寫法 \x01代號\x01，
   *   沒有逐字的行整句當一個字；譯文寫成同時間的純文字行接在最後（parseKrc 會收回 translation）。
   * - 其他 → LRC：保留原本的 [ti:]／[offset:] 等標頭；譯文同時間寫在下一行；有 duration 的行在結尾補空白時間標記。
   * 聲部標籤（singerLabel，原本寫在句首的「男：」）照原樣寫回句首。
   */
  function buildRawLyrics(lines, { originalRaw = '', originalType = 'lrc' } = {}) {
    const list = (lines || []).filter((l) => l && finite(l.time) && String(l.text || '').trim());
    const headers = String(originalRaw || '').split(/\r?\n/).filter((row) => HEADER_RE.test(row.trim())).map((row) => row.trim());
    const wordLevel = originalType === 'krc' || (list.length > 0 && list.every(hasWords));
    const label = (l) => (l.singerLabel ? `${l.singerLabel}：` : '');
    const out = headers.filter((h) => !wordLevel || !/^\[offset:/i.test(h));
    if (wordLevel) {
      const translations = [];
      for (let li = 0; li < list.length; li++) {
        const l = list[li];
        const words = hasWords(l) ? l.words.filter((w) => String(w.text || '').trim()) : [];
        const lastEnd = words.length ? Math.max(...words.map((w) => (Number(w.start) || 0) + (Number(w.duration) || 0))) : 0;
        // 沒有逐字的行（KRC 寫不出逐句）：整句當一個字，長度用這一句的時間範圍
        const dur = Math.max(Math.round(Number(l.duration) || 0), lastEnd, words.length ? 0 : Math.round(lineSpan(l, list[li + 1]).end - l.time));
        const code = l.singer && !l.singerLabel ? `\x01${l.singer}\x01` : '';
        const body = words.length
          ? words.map((w, i) => `${krcSafe((i === 0 ? label(l) : '') + w.text)}<${Math.max(0, Math.round(w.start))},${Math.max(0, Math.round(w.duration))}>`).join('')
          : `${krcSafe(label(l) + l.text)}<0,${dur}>`;
        out.push(`[${ts(l.time)}]<${dur}>${code}${body}`);
        if (l.translation && String(l.translation).trim()) translations.push(`[${ts(l.time)}]${String(l.translation).trim().replace(/</g, '＜').replace(/[\r\n]+/g, ' ')}`);
      }
      return { lyrics: out.concat(translations).join('\n'), lyricsType: 'krc' };
    }
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      out.push(`[${ts(l.time)}]${lrcSafe(label(l) + l.text)}`);
      if (l.translation && String(l.translation).trim()) out.push(`[${ts(l.time)}]${lrcSafe(String(l.translation).trim())}`);
      const end = finite(l.duration) && l.duration > 0 ? l.time + l.duration : null;
      const next = list[i + 1];
      if (end != null && (!next || next.time > end)) out.push(`[${ts(end)}]`);
    }
    return { lyrics: out.join('\n'), lyricsType: 'lrc' };
  }

  return {
    WORD_MAX_MS, WORD_MIN_MS, INSERT_MIN_MS, REWRITE_SURVIVAL,
    graphemes, splitUnits, isAttachable, hasWords, lineSpan,
    remapWordsForText, applyTextEdit,
    makeDraft, cloneDraft, draftComplete, shiftDraft, commitDraft, fallbackEnd,
    createTap, tapStamp, tapUndo, tapResult,
    wordBounds, setWordStart, nudgeWord, distributeEvenly,
    canSplitUnit, canMergeUnit, splitDraftUnit, mergeDraftUnits,
    normalizeWords, prepareLinesForApply, validateLine,
    buildRawLyrics, formatTimestamp: ts,
    createRows, newLineTime, insertRow, deleteRow, restoreRow, removeRow, rowsChanged, rowsNeedRawRebuild, rowsForApply,
  };
}));
