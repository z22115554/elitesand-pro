/**
 * Elitesand Pro 歌詞斷詞模組（LyricPhrases）
 *
 * 給「以詞為單位」做動畫的模板共用：一次彈出一個詞、挑一個主角詞放大、依詞換行……
 * 過去各模板各自切詞（kernel 的 tokenizeLineText／buildDisplayWords、particle 的 breakPhrase、
 * KTV 的 splitLineByWidth…），中文常常只能逐字或硬湊 3 字。這支把切詞集中成一份，新模板直接用。
 *
 *   LyricPhrases.analyze(text, options?) →
 *     {
 *       text, lang: 'zh'|'ja'|'ko'|'latin'|'none', method: 'segmenter'|'fallback',
 *       phrases: [{ text, start, end, coreStart, coreEnd, core, isWord, script }],
 *       breaks:  [可以斷行的位置（UTF-16 偏移；在這個位置之前斷）],
 *       heroes:  [{ index, phrase, score, reasons }]   // 主角詞候選，分數高的在前
 *     }
 *   LyricPhrases.withTimings(analysis, line, options?) → phrases 加上 startMs／endMs（絕對毫秒）
 *   LyricPhrases.charBreaks(text) → 逐字層級的可斷行位置（套標點禁則、不切開英文單字）
 *   LyricPhrases.wrap(analysis, measure, maxWidth) → 依 breaks 折行，回傳每行的 [start,end)
 *
 * 約定：
 *   - phrases 首尾相接、完整覆蓋原文（phrases[0].start === 0、最後一個 end === text.length），
 *     每個字都落在剛好一個 phrase 裡，所以逐字時間一定對得上。
 *   - 標點禁則：句讀與右括號類黏在前一個詞的尾巴（不會出現在行首）；左括號類黏在後一個詞的開頭
 *     （不會留在行尾）；空白黏在前一個詞的尾巴。core 是去掉這些附著物之後的詞本體。
 *   - 中日文優先用瀏覽器內建的 Intl.Segmenter（granularity: 'word'）；沒有時退回依字種切分
 *     （中文逐字、日文「漢字＋後接平假名」為一節、片假名與拉丁字串各成一詞）。
 *     韓文與英文等以空白分詞的語言一律以空白為準。
 *   - 主角詞啟發式與虛詞表都是這支自己寫的小表，數量刻意很小，方便維護。
 *
 * 瀏覽器用 <script src> 載入後掛在 window.LyricPhrases；Node 端 require() 取得同一份。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LyricPhrases = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ─── 字種 ───
  const RE_HAN = /\p{Script=Han}/u;
  const RE_HIRA = /\p{Script=Hiragana}/u;
  const RE_KATA = /[\p{Script=Katakana}ー]/u;
  const RE_HANGUL = /\p{Script=Hangul}/u;
  const RE_LATIN = /[\p{Script=Latin}\p{Nd}'’\-]/u;
  const RE_SPACE = /\s/u;

  // 不能放行首：句讀、右括號、長音與小假名以外的收尾符號（小假名一律跟著詞走，不會單獨成段）
  const NO_LINE_START = new Set(Array.from('、。，．,.!?！？；;：:…‥・)）」』】》〉〕］]}｝〙〗〟’”%％ー～〜'));
  // 不能放行尾：左括號類
  const NO_LINE_END = new Set(Array.from('(（「『【《〈〔［[{｛〘〖〝‘“'));

  // ─── 虛詞（主角詞不挑這些）：自己整理的小表，只收最常出現在歌詞裡的 ───
  const FUNCTION_WORDS = {
    zh: ['的', '了', '著', '着', '過', '过', '地', '得', '吧', '嗎', '吗', '呢', '啊', '呀', '喔', '哦', '嗯', '啦', '是', '在', '和', '與', '与', '跟', '也', '都', '就', '還', '还', '又', '很', '把', '被', '讓', '让', '給', '给', '我', '你', '他', '她', '它', '我們', '我们', '你們', '你们', '他們', '他们', '這', '这', '那', '這個', '这个', '那個', '那个', '一', '個', '个', '不', '沒', '没', '會', '会', '要', '能', '說', '说', '再', '才', '只', '從', '从', '到', '對', '对', '為', '为', '而', '如果', '因為', '因为', '所以', '但', '可是'],
    ja: ['が', 'の', 'を', 'に', 'へ', 'と', 'で', 'や', 'は', 'も', 'から', 'まで', 'より', 'ね', 'よ', 'な', 'か', 'さ', 'て', 'た', 'だ', 'です', 'ます', 'ない', 'の', 'こと', 'もの', 'これ', 'それ', 'あれ', 'この', 'その', 'あの', '私', '僕', '君', 'あなた', '俺', 'する', 'いる', 'ある', 'なる'],
    ko: ['그', '이', '저', '나', '너', '내', '네', '우리', '그리고', '하지만', '그래서', '또', '더', '다', '잘', '좀', '그냥'],
    latin: ['a', 'an', 'the', 'and', 'or', 'but', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'am', 'i', "i'm", 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'my', 'your', 'our', 'his', 'her', 'its', 'this', 'that', 'so', 'just', 'oh', 'yeah', 'do', "don't", 'not', 'no', 'all', 'can', 'will'],
  };
  // 日文助詞／助動詞：Segmenter 把它們切成獨立段時，黏回前一個詞，組成「文節」（声が、夜空に）
  const JA_ATTACH = new Set(['が', 'の', 'を', 'に', 'へ', 'と', 'で', 'や', 'は', 'も', 'から', 'まで', 'より', 'ね', 'よ', 'な', 'か', 'さ', 'て', 'た', 'だ', 'です', 'ます', 'ない', 'ず', 'ぬ', 'う', 'よう', 'たい', 'てる', 'ている', 'でも', 'だけ', 'しか', 'って', 'けど', 'のに', 'ので', 'よね', 'わ', 'ぞ', 'ぜ']);
  // て形後面接的補助動詞（呼んで＋いた）也黏回前一節
  const JA_AFTER_TE = new Set(['いた', 'いる', 'いく', 'いった', 'きた', 'くる', 'しまう', 'しまった', 'みる', 'みた', 'ほしい', 'あげる', 'くれる', 'くれた']);
  // 退路切分時，漢字後面那串平假名若以這些單字助詞開頭，就在助詞後面切開（夜空に｜ひとつ）
  const JA_SINGLE_PARTICLE = new Set(Array.from('がのをにへとではもや'));
  // 中文句尾語氣詞：挑主角詞時從詞尾剝掉（「好嗎」看的是「好」）
  const ZH_FINAL_PARTICLE = /[嗎吗呢吧啊呀啦喔哦嘛]+$/u;
  const FUNCTION_SETS = Object.fromEntries(Object.entries(FUNCTION_WORDS).map(([k, v]) => [k, new Set(v)]));

  function scriptOf(ch) {
    if (RE_SPACE.test(ch)) return 'space';
    if (RE_HAN.test(ch)) return 'han';
    if (RE_HIRA.test(ch)) return 'hira';
    if (RE_KATA.test(ch)) return 'kata';
    if (RE_HANGUL.test(ch)) return 'hangul';
    if (RE_LATIN.test(ch)) return 'latin';
    return 'punct';
  }

  /** 以「出現的字種」判斷主要語言：有假名＝日文；有諺文＝韓文；有漢字＝中文；否則拉丁。 */
  function detectLang(text) {
    let han = 0; let kana = 0; let hangul = 0; let latin = 0;
    for (const ch of text) {
      const s = scriptOf(ch);
      if (s === 'han') han += 1;
      else if (s === 'hira' || s === 'kata') kana += 1;
      else if (s === 'hangul') hangul += 1;
      else if (s === 'latin') latin += 1;
    }
    if (kana > 0) return 'ja';
    if (hangul > 0) return 'ko';
    if (han > 0) return 'zh';
    if (latin > 0) return 'latin';
    return 'none';
  }

  const LOCALE_OF = { zh: 'zh', ja: 'ja', ko: 'ko', latin: 'en', none: 'en' };

  function hasSegmenter() {
    return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  }

  // ─── 原始切段：回傳 [{start,end,wordLike}]，首尾相接覆蓋全文 ───

  /** 依空白切（韓文、英文）：每個非空白連續段一個詞；標點也先留在詞裡，後面統一剝成附著物。 */
  function rawBySpace(text) {
    const out = [];
    const re = /\S+|\s+/gu;
    let m;
    while ((m = re.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, wordLike: !/^\s+$/u.test(m[0]) });
    return out;
  }

  /** 退路：依字種切。中文逐字；日文「漢字或片假名串＋後接平假名」一節；拉丁串各一詞。 */
  function rawByScript(text, lang) {
    const out = [];
    const chars = Array.from(text);
    let pos = 0;
    let cur = null;
    const flush = () => { if (cur) { out.push(cur); cur = null; } };
    for (const ch of chars) {
      const s = scriptOf(ch);
      const start = pos;
      pos += ch.length;
      const kind = (s === 'hira' && lang === 'ja') ? 'hira' : s;
      if (cur && cur.kind === kind && (kind === 'latin' || kind === 'kata' || kind === 'space' || kind === 'punct' || kind === 'hangul' || (kind === 'han' && lang === 'ja') || kind === 'hira')) {
        cur.end = pos;
        continue;
      }
      // 日文：漢字後面接平假名（送り仮名、助詞）併成同一節
      if (cur && lang === 'ja' && kind === 'hira' && (cur.kind === 'han' || cur.kind === 'kata')) {
        cur.end = pos; cur.kind = 'han+hira'; cur.hira = 1; cur.particleCut = JA_SINGLE_PARTICLE.has(ch);
        continue;
      }
      if (cur && lang === 'ja' && kind === 'hira' && cur.kind === 'han+hira') {
        // 助詞後面還接著一串平假名：在助詞後面切開，剩下的另起一節
        if (cur.particleCut && cur.hira === 1) {
          flush();
          cur = { start, end: pos, kind: 'hira' };
          continue;
        }
        cur.end = pos; cur.hira += 1;
        continue;
      }
      flush();
      cur = { start, end: pos, kind };
    }
    flush();
    return out.map((r) => ({ start: r.start, end: r.end, wordLike: r.kind !== 'space' && r.kind !== 'punct' }));
  }

  function rawBySegmenter(text, lang, segmenter) {
    const seg = segmenter || new Intl.Segmenter(LOCALE_OF[lang] || undefined, { granularity: 'word' });
    const out = [];
    for (const s of seg.segment(text)) {
      out.push({ start: s.index, end: s.index + s.segment.length, wordLike: s.isWordLike !== false && !/^[\s\p{P}\p{S}]+$/u.test(s.segment) });
    }
    return out;
  }

  // ─── 後處理 ───

  /** 日文：助詞、助動詞、送り仮名被切成獨立段時黏回前一段（文節）。 */
  function mergeJapanese(text, raw) {
    const out = [];
    for (const r of raw) {
      const piece = text.slice(r.start, r.end);
      const prev = out[out.length - 1];
      const prevText = prev ? text.slice(prev.start, prev.end) : '';
      const prevLast = Array.from(prevText).pop() || '';
      const isHiraOnly = /^\p{Script=Hiragana}+$/u.test(piece);
      if (prev && prev.wordLike && r.wordLike && isHiraOnly && scriptOf(prevLast) !== 'punct'
        && (JA_ATTACH.has(piece) || (/^\p{Script=Hiragana}{1,2}$/u.test(piece) && /[てで]$/u.test(piece) && /\p{Script=Hiragana}$/u.test(prevText) && !JA_ATTACH.has(prevText)) || ((prevLast === 'て' || prevLast === 'で') && Array.from(JA_AFTER_TE).some((aux) => aux.startsWith(piece))) || (scriptOf(prevLast) === 'han' && Array.from(piece).length <= 2 && !FUNCTION_SETS.ja.has(piece) && !JA_ATTACH.has(prevText)))) {
        prev.end = r.end;
        continue;
      }
      out.push({ ...r });
    }
    return out;
  }

  /** 把標點與空白依禁則黏到前後的詞上，回傳首尾相接的 phrases。 */
  function attachPunctuation(text, raw) {
    // 先拆成「詞本體」與「非詞」兩種最小單位（非詞段裡的每個字都要個別判斷禁則）
    const units = [];
    for (const r of raw) {
      if (r.wordLike) {
        // 詞段內頭尾的標點（空白切分時常見：「hello,」「(love)」）剝出來另外處理
        let s = r.start; let e = r.end;
        while (s < e && !isCoreChar(text, s)) s += charLen(text, s);
        while (e > s && !isCoreChar(text, prevIndex(text, e))) e = prevIndex(text, e);
        pushChars(units, text, r.start, s);
        if (e > s) units.push({ start: s, end: e, word: true });
        pushChars(units, text, e, r.end);
      } else {
        pushChars(units, text, r.start, r.end);
      }
    }
    const phrases = [];
    let pendingOpen = null; // 左括號：等下一個詞
    for (const u of units) {
      if (u.word) {
        const start = pendingOpen !== null ? pendingOpen : u.start;
        pendingOpen = null;
        phrases.push({ start, end: u.end, coreStart: u.start, coreEnd: u.end, isWord: true });
        continue;
      }
      const ch = text.slice(u.start, u.end);
      const last = phrases[phrases.length - 1];
      if (NO_LINE_END.has(ch)) {
        if (pendingOpen === null) pendingOpen = u.start;
        continue;
      }
      if (pendingOpen !== null) continue; // 左括號後面的空白／標點也一起等
      if (last) { last.end = u.end; continue; } // 句讀、右括號、空白、其他符號：黏前一個詞
      // 行首的符號（前面沒有詞）：當成下一個詞的開頭
      pendingOpen = u.start;
    }
    if (pendingOpen !== null) {
      const last = phrases[phrases.length - 1];
      if (last) last.end = text.length;
      else phrases.push({ start: pendingOpen, end: text.length, coreStart: pendingOpen, coreEnd: pendingOpen, isWord: false });
    }
    if (phrases.length) phrases[phrases.length - 1].end = text.length;
    return mergeShortBrackets(text, phrases);
  }

  const BRACKET_CLOSE = { '「': '」', '『': '』', '（': '）', '(': ')', '【': '】', '《': '》', '〈': '〉', '“': '”', '‘': '’', '[': ']' };
  const SHORT_BRACKET_CHARS = 8;
  /** 短的括號內容（「別走」、(oh)）不要從中間斷開：同一對括號裡的詞併成一個。 */
  function mergeShortBrackets(text, phrases) {
    const spans = [];
    const chars = Array.from(text);
    let pos = 0;
    const offsets = chars.map((ch) => { const o = pos; pos += ch.length; return o; });
    chars.forEach((ch, k) => {
      const close = BRACKET_CLOSE[ch];
      if (!close) return;
      for (let j = k + 1; j < chars.length && j - k <= SHORT_BRACKET_CHARS + 1; j += 1) {
        if (chars[j] === close) { spans.push([offsets[k], offsets[j] + close.length]); break; }
      }
    });
    if (!spans.length) return phrases;
    const out = [];
    for (const p of phrases) {
      const prev = out[out.length - 1];
      if (prev && spans.some(([a, b]) => p.start > a && p.start < b)) {
        prev.end = p.end;
        if (p.isWord) { prev.coreEnd = p.coreEnd; prev.isWord = true; if (!prev.coreStart && prev.coreStart !== 0) prev.coreStart = p.coreStart; }
        continue;
      }
      out.push({ ...p });
    }
    return out;
  }

  function charLen(text, i) { const c = text.codePointAt(i); return c > 0xffff ? 2 : 1; }
  function prevIndex(text, i) { const c = text.charCodeAt(i - 1); return (c >= 0xdc00 && c <= 0xdfff && i >= 2) ? i - 2 : i - 1; }
  function isCoreChar(text, i) { const s = scriptOf(String.fromCodePoint(text.codePointAt(i))); return s !== 'space' && s !== 'punct'; }
  function pushChars(units, text, from, to) {
    for (let i = from; i < to; i += charLen(text, i)) units.push({ start: i, end: i + charLen(text, i), word: false });
  }

  function dominantScript(core) {
    const counts = {};
    for (const ch of core) { const s = scriptOf(ch); counts[s] = (counts[s] || 0) + 1; }
    let best = 'punct'; let n = 0;
    for (const [s, c] of Object.entries(counts)) if (c > n) { best = s; n = c; }
    return best;
  }

  // ─── 主角詞 ───

  function coreUnits(core, script) {
    if (script === 'latin') return Math.min(4, Math.max(1, Math.round(core.length / 3)));
    return Array.from(core).length;
  }

  /**
   * 主角詞候選（自訂啟發式）：
   *   1. 排除虛詞（小表）、純標點與只有一個字的漢字詞以外的過短詞（英文 2 個字母以下）
   *   2. 分數 = 長度分（實詞字數，封頂 4）＋ 句尾詞 +1.5 ＋ 同一句重複出現每次 +1
   *            ＋ 在整首歌（options.context）裡重複出現 +0.5（封頂 +1.5）＋ 唱得長（有時間時）最多 +1.5
   *   3. 同分取較後面的（句尾的情緒通常較重）
   */
  function pickHeroes(text, lang, phrases, options) {
    const langSet = FUNCTION_SETS[lang === 'none' ? 'latin' : lang] || FUNCTION_SETS.latin;
    const isFunction = (key, script) => langSet.has(key) || (script === 'latin' && FUNCTION_SETS.latin.has(key)) || (script === 'hangul' && FUNCTION_SETS.ko.has(key));
    const norm = (s) => s.toLowerCase().replace(/[’]/g, "'");
    const words = phrases.map((p, index) => ({ p, index, key: norm(p.core) })).filter((w) => w.p.isWord && w.key);
    const lastWordIndex = words.length ? words[words.length - 1].index : -1;
    const counts = {};
    words.forEach((w) => { counts[w.key] = (counts[w.key] || 0) + 1; });
    const contextCounts = {};
    if (Array.isArray(options.context)) {
      for (const lineText of options.context) {
        if (typeof lineText !== 'string' || lineText === text) continue;
        words.forEach((w) => { if (lineText.toLowerCase().includes(w.key)) contextCounts[w.key] = (contextCounts[w.key] || 0) + 1; });
      }
    }
    const durations = phrases.map((p) => (Number.isFinite(p.startMs) && Number.isFinite(p.endMs) ? p.endMs - p.startMs : null));
    const knownDur = durations.filter((d) => d !== null);
    const meanDur = knownDur.length ? knownDur.reduce((a, b) => a + b, 0) / knownDur.length : 0;

    const seen = new Set();
    const out = [];
    for (const w of words) {
      const { p, index, key } = w;
      if (isFunction(key, p.script)) continue;
      // 日文文節「声が」：本體去掉尾端助詞後再查虛詞表；中文剝掉句尾語氣詞
      const jaStem = lang === 'ja' ? stripJaParticle(key) : (lang === 'zh' ? key.replace(ZH_FINAL_PARTICLE, '') : key);
      if ((lang === 'ja' || lang === 'zh') && (!jaStem || isFunction(jaStem, p.script))) continue;
      if (p.script === 'latin' && key.length <= 2) continue;
      const reasons = [];
      let score = Math.min(4, coreUnits(jaStem, p.script));
      reasons.push('length');
      // 句尾加分只給「有份量」的詞：中日文本體至少兩個字（「好嗎」的「好」不算）
      if (index === lastWordIndex && (p.script === 'latin' || p.script === 'hangul' || Array.from(jaStem).length >= 2)) { score += 1.5; reasons.push('line-end'); }
      if (counts[key] > 1) { score += counts[key] - 1; reasons.push('repeat'); }
      if (contextCounts[key]) { score += Math.min(1.5, contextCounts[key] * 0.5); reasons.push('song-repeat'); }
      if (durations[index] !== null && meanDur > 0) {
        const bonus = Math.max(0, Math.min(1.5, (durations[index] / meanDur - 1)));
        if (bonus > 0.05) { score += bonus; reasons.push('long-note'); }
      }
      if (seen.has(key)) continue; // 重複的詞只列第一次出現的位置（分數已含重複加分）
      seen.add(key);
      out.push({ index, phrase: p.core, score: Math.round(score * 100) / 100, reasons });
    }
    out.sort((a, b) => (b.score - a.score) || (b.index - a.index));
    return out;
  }

  function stripJaParticle(core) {
    let s = core;
    for (let guard = 0; guard < 3; guard += 1) {
      let cut = false;
      for (const part of JA_ATTACH) {
        if (s.length > part.length && s.endsWith(part) && /^\p{Script=Hiragana}+$/u.test(part)) {
          const head = s.slice(0, -part.length);
          if (/[\p{Script=Han}\p{Script=Katakana}]$/u.test(head)) { s = head; cut = true; break; }
        }
      }
      if (!cut) break;
    }
    return s;
  }

  // ─── 公開介面 ───

  /**
   * @param {string} text 一行歌詞
   * @param {object} [options]
   * @param {string} [options.lang] 強制語言（'zh'|'ja'|'ko'|'latin'）；省略時依字種判斷
   * @param {boolean} [options.useSegmenter=true] false＝強制走退路（測試、或想要跟舊模板一樣逐字）
   * @param {{segment(text:string): Iterable}} [options.segmenter] 注入自己的 Segmenter（測試用）
   * @param {string[]} [options.context] 整首歌的其他行：主角詞「在整首歌重複出現」加分用
   */
  function analyze(text, options = {}) {
    const src = typeof text === 'string' ? text : '';
    const lang = options.lang || detectLang(src);
    let method = 'fallback';
    let raw;
    if (!src) raw = [];
    else if (lang === 'ko' || lang === 'latin' || lang === 'none') {
      raw = rawBySpace(src);
      method = 'space';
    } else if (options.useSegmenter !== false && (options.segmenter || hasSegmenter())) {
      try { raw = rawBySegmenter(src, lang, options.segmenter); method = 'segmenter'; } catch (_) { raw = null; }
    }
    if (!raw) raw = rawByScript(src, lang);
    if (lang === 'ja') raw = mergeJapanese(src, raw);
    const phrases = attachPunctuation(src, raw).map((p) => {
      const core = src.slice(p.coreStart, p.coreEnd);
      return { text: src.slice(p.start, p.end), start: p.start, end: p.end, coreStart: p.coreStart, coreEnd: p.coreEnd, core, isWord: p.isWord, script: dominantScript(core) };
    });
    const breaks = phrases.slice(1).map((p) => p.start);
    const analysis = { text: src, lang, method, phrases, breaks, heroes: [] };
    analysis.heroes = pickHeroes(src, lang, phrases, options);
    return analysis;
  }

  /**
   * 把逐字時間對到 phrases 上。line 的格式同 karaoke.js：{ time, text, words:[{text,start,duration}] }
   * （word.start 相對句首）。沒有 words 時用 options.lineEndMs（或 line.duration、預設 3 秒）平均分。
   * 回傳新的 analysis（phrases 多了 startMs／endMs，heroes 依唱的長度重算）。
   */
  function withTimings(analysis, line, options = {}) {
    const text = analysis.text;
    const base = Number(line && line.time) || 0;
    const stamps = new Array(text.length).fill(null); // 每個 UTF-16 位置的 [start,end]
    const words = line && Array.isArray(line.words) ? line.words : [];
    if (words.length) {
      let cursor = 0;
      for (const w of words) {
        const wt = String(w.text || '');
        const ws = base + (Number(w.start) || 0);
        const we = ws + (Number(w.duration) || 0);
        const chars = Array.from(wt);
        const per = chars.length ? (we - ws) / chars.length : 0;
        chars.forEach((ch, k) => {
          // 跟原文逐字對齊；對不上的字（例如簡繁轉換後）就照順序往前推
          let at = text.indexOf(ch, cursor);
          if (at < 0 || at - cursor > 3) at = cursor;
          if (at < text.length) {
            stamps[at] = [ws + per * k, ws + per * (k + 1)];
            if (ch.length === 2 && at + 1 < text.length) stamps[at + 1] = stamps[at];
          }
          cursor = at + ch.length;
        });
      }
    } else {
      const end = Number(options.lineEndMs) || (Number(line && line.duration) > 0 ? base + Number(line.duration) : base + 3000);
      const n = Math.max(1, text.length);
      for (let i = 0; i < text.length; i += 1) stamps[i] = [base + ((end - base) * i) / n, base + ((end - base) * (i + 1)) / n];
    }
    let lastEnd = base;
    const phrases = analysis.phrases.map((p) => {
      let s = null; let e = null;
      for (let i = p.start; i < p.end; i += 1) {
        if (!stamps[i]) continue;
        if (s === null) s = stamps[i][0];
        e = stamps[i][1];
      }
      if (s === null) { s = lastEnd; e = lastEnd; }
      lastEnd = e;
      return { ...p, startMs: s, endMs: e };
    });
    const timed = { ...analysis, phrases };
    timed.heroes = pickHeroes(text, analysis.lang, phrases, options);
    return timed;
  }

  /** 逐字層級的可斷行位置：任兩個字之間都可斷，除了不切開拉丁單字／韓文詞節、禁則字元與空白之前。 */
  function charBreaks(text) {
    const src = typeof text === 'string' ? text : '';
    const out = [];
    const chars = [];
    for (let i = 0; i < src.length;) { const l = charLen(src, i); chars.push({ i, ch: src.slice(i, i + l) }); i += l; }
    for (let k = 1; k < chars.length; k += 1) {
      const a = chars[k - 1].ch; const b = chars[k].ch;
      const sa = scriptOf(a); const sb = scriptOf(b);
      if (sb === 'space') continue;
      if (sa === 'space') { out.push(chars[k].i); continue; }
      if (NO_LINE_START.has(b) || NO_LINE_END.has(a)) continue;
      if ((sa === 'latin' && sb === 'latin') || (sa === 'hangul' && sb === 'hangul')) continue;
      if (/[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u.test(b)) continue; // 小假名不放行首
      out.push(chars[k].i);
    }
    return out;
  }

  /**
   * 依 analysis.breaks 折行。measure(str) 回傳寬度（任何單位），maxWidth 同單位。
   * 單一詞就超寬時，退到 charBreaks 在詞內找位置。回傳 [{ start, end, text }]。
   */
  function wrap(analysis, measure, maxWidth) {
    const text = analysis.text;
    if (!text) return [];
    const cuts = [0, ...analysis.breaks, text.length];
    const lines = [];
    let lineStart = 0;
    let lastFit = 0;
    for (let k = 1; k < cuts.length; k += 1) {
      const end = cuts[k];
      if (measure(text.slice(lineStart, end).trimEnd()) <= maxWidth) { lastFit = end; continue; }
      if (lastFit > lineStart) {
        lines.push(lineStart === lastFit ? null : { start: lineStart, end: lastFit });
        lineStart = lastFit;
        k -= 1; // 同一個切點用新的行首再試一次
        continue;
      }
      // 單一詞超寬：在詞內依逐字斷點切
      const inner = charBreaks(text).filter((b) => b > lineStart && b < end);
      let cut = lineStart;
      for (const b of inner) { if (measure(text.slice(lineStart, b)) <= maxWidth) cut = b; else break; }
      if (cut === lineStart) cut = inner[0] || end;
      lines.push({ start: lineStart, end: cut });
      lineStart = cut; lastFit = cut;
      k -= 1;
    }
    if (lineStart < text.length) lines.push({ start: lineStart, end: text.length });
    return lines.filter(Boolean).map((l) => ({ ...l, text: text.slice(l.start, l.end) }));
  }

  return {
    analyze, withTimings, charBreaks, wrap, detectLang, hasSegmenter,
    NO_LINE_START, NO_LINE_END, FUNCTION_WORDS,
  };
}));
