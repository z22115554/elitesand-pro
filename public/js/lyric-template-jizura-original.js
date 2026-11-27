/**
 * 文字PV：聲嶼原創部件（面板「聲嶼原創部件」開關，預設關）的搭配政策。
 *
 * 部件本身在 jizura-pack-elitesand.js（上游 pack 寫法，只呼叫 J.register）；這支檔只管「什麼時候、用多少」，
 * 由 lyric-template-jizura.js 在規劃時呼叫（window.JizuraOriginal）。開關關著時轉接層完全不呼叫這裡，
 * 原創部件在 enabled 清單裡一律是 false，規劃與繪製跟沒有這兩支檔時逐位元相同（測試釘住雜湊）。
 *
 * 分級沿用自選部件（OPTIN_PARTS）的概念：q＝安靜段也可用、n＝標準＋狂放、c＝只給狂放；sidesOk＝兩側模式可用。
 * 版面另標 where（1 全畫面、2 兩側）與 quiet（安靜段落可用）。needsWords＝要逐字時間才有意義：整首沒有逐字時間
 * （只有逐行時間）的歌不進候選；有逐字時間但某一句對不上的，規劃後把那個 cut 換回一般部件（annotate）。
 *
 * 出現機會：上游的挑選是「部件權重 × style 偏好 × 近期使用懲罰」。原創部件只有十來個，混進幾百個一般部件
 * （擴充模式更多）會被稀釋到幾乎看不到（恐怖風「點綴」的教訓）。這裡衍生一份 style（只改 bias／decor 權重，
 * 配色與書體不變），把原創部件在各組的抽中權重調到大約 SHARE 的比例——跟池子大小無關，標準、擴充、
 * 安靜段都差不多。停留（hold）的抽選不看 style，改用部件自己的 w（esSustainTail w: 1.6）。
 * 重複計數印不進隨機池：同一句第 2 次以後出現時，由 annotate 直接放在那句的第一個 cut 上。
 */
(function () {
  if (typeof J === 'undefined' || !J.ES_PACK || typeof J.register !== 'function') return;

  // [group, key, tier, sidesOk, needsWords]
  const ORIGINAL_PARTS = [
    ['treat', 'esSungFill', 'q', 1, 1],
    ['enter', 'esSungLand', 'q', 1, 1],
    ['hold', 'esSustainTail', 'q', 1, 1],
    ['decor', 'esOnsetRuler', 'q', 1, 1],
    ['decor', 'esNextLine', 'q', 1, 0],
    ['decor', 'esWindowGrille', 'n', 1, 0],
  ];
  // [key, where（1 全畫面、2 兩側）, quiet（安靜段落可用）]
  const ORIGINAL_LAYOUTS = [
    ['esEdgeFall', 3, 1],
    ['esCornerL', 3, 1],
    ['esChunlian', 3, 1],
    ['esEyeChart', 3, 0],
  ];
  /* 第二批（主秀部件）的分級與標記。給搭配政策，也給面板「華麗度」直接取用：
   *   tier   q 安靜段可用／n 標準＋狂放／c 只給狂放
   *   sides  兩側模式（centerFree）可用
   *   words  'need'＝要逐字時間（沒有就不進候選、對不上的 cut 換回一般部件）；'prefer'＝有逐字時間最好，沒有時在 cut 前段均分；0＝不看
   *   hero   用到主角詞（LyricPhrases；沒有時部件自己打分）
   *   large  大面積：全畫面實測覆蓋率超過目前預設搭配的 25% 上限。全畫面預設不進候選，augment({ allowLarge: true }) 才加入；
   *          兩側模式的覆蓋率都很小（見 cov 第二個數），不受這個旗標限制
   *   heavy  高耗能（沙盒軟體繪製 p95 明顯高於同組；未在實機量測）
   *   cov    稽核實測的最大覆蓋率（全畫面／兩側；tests/fixtures/jizura-optin-audit.json 的 original2 段）
   *   wa     和風（墨、筆）
   */
  const ORIGINAL_PARTS2 = [
    { g: 'layout', k: 'esHeroClose', tier: 'n', sides: 1, words: 'prefer', hero: 1, large: 0, heavy: 0, quiet: 0, cov: [0.19, 0.065] },
    { g: 'layout', k: 'esWordStory', tier: 'n', sides: 1, words: 'prefer', hero: 1, large: 0, heavy: 0, quiet: 0, cov: [0.234, 0.055] },
    { g: 'layout', k: 'esStepStack', tier: 'q', sides: 1, words: 'prefer', hero: 1, large: 1, heavy: 0, quiet: 1, cov: [0.28, 0.035] },
    { g: 'enter', k: 'esWordSlam', tier: 'n', sides: 1, words: 'prefer', hero: 1, large: 0, heavy: 0, cov: [0.144, 0.078] },
    { g: 'enter', k: 'esGatherIn', tier: 'q', sides: 1, words: 'prefer', hero: 0, large: 0, heavy: 0, cov: [0.078, 0.063] },
    { g: 'enter', k: 'esInkBloom', tier: 'q', sides: 1, words: 'prefer', hero: 0, large: 0, heavy: 0, wa: 1, cov: [0.078, 0.063] },
    { g: 'hold', k: 'esLongSwell', tier: 'q', sides: 1, words: 'need', hero: 1, large: 0, heavy: 0, cov: [0.093, 0.063] },
    { g: 'treat', k: 'esHeroBlock', tier: 'n', sides: 1, words: 0, hero: 1, large: 0, heavy: 0, cov: [0.197, 0.151] },
    { g: 'exit', k: 'esTailHold', tier: 'q', sides: 1, words: 'prefer', hero: 0, large: 0, heavy: 0, cov: [0.081, 0.062] },
  ];
  // 只由 annotate 指定、不進隨機池的；間奏數拍格是間奏卡專用（special）
  const ASSIGNED = { decor: ['esRepeatMark'] };
  const SPECIAL = ['esBeatGrid'];
  // 各組原創部件合計的目標抽中比例（以權重計；unify 的段落調色盤與近期懲罰會再讓實際比例上下浮動）
  // 第二批加進來後各組原創部件變多：layout／enter／hold 的合計比例調高，新增 exit（第一批的個別出現率因此約降一半）
  const SHARE = { layout: 0.36, enter: 0.3, treat: 0.5, decor: 0.3, hold: 0.22, exit: 0.2 };
  // 同一組裡個別再加權：視力表不進安靜段、鐵窗花只有標準以上，不加權的話整體出現比例不到 2%
  // 第二批的主秀版面與逐詞砸入再加權：它們是「像 PV」的主力，標準以上的段落才有，不加權只佔 3% 左右
  const BOOST = { esEyeChart: 2, esWindowGrille: 2.2, esHeroClose: 2.6, esWordStory: 2.6, esWordSlam: 2.2 };

  const FULL = { '/': '／', '|': '｜', '*': '＊', '!': '！', '#': '＃', '[': '［' };
  const canon = (t) => Array.from(String(t || '').replace(/\s+/g, '')).map((ch) => FULL[ch] || ch);
  function findSeq(hay, needle, from) {
    outer: for (let i = Math.max(0, from | 0); i + needle.length <= hay.length; i++) {
      for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }
  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // 一句的逐字時間（秒）：每個字的起音 s、收音 e、屬於第幾個詞 w。一個詞裡有多個字時在詞的時長內平均分（跟轉接層 charTimeline 同一套對法）。
  function timeline(line) {
    if (!line || !Array.isArray(line.words) || line.words.length < 2) return null;
    const chars = []; const s = []; const e = []; const wi = [];
    for (const w of line.words) {
      const cs = canon(w && w.text);
      const st = Number(w && w.start); const dur = Math.max(0, Number(w && w.duration) || 0);
      if (!cs.length || !Number.isFinite(st)) continue;
      cs.forEach((ch, i) => {
        chars.push(ch);
        s.push((line.time + st + dur * (i / cs.length)) / 1000);
        e.push((line.time + st + dur * ((i + 1) / cs.length)) / 1000);
        wi.push(wi.length ? wi[wi.length - 1] + (i === 0 ? 1 : 0) : 0);
      });
    }
    return chars.join('') === canon(line.text).join('') ? { chars, s, e, w: wi } : null;
  }

  // 整首有沒有可用的逐字時間（至少一半的句子對得上）
  function songHasWords(usable) {
    if (!usable || !usable.length) return false;
    let ok = 0;
    for (const l of usable) if (timeline(l)) ok++;
    return ok / usable.length >= 0.5;
  }

  function tiersOf(composition) {
    return composition === 'quiet' ? ['q'] : composition === 'normal' ? ['q', 'n'] : ['q', 'n', 'c'];
  }

  // 這一組強度可用的原創部件（不含版面）
  function partsFor(composition, sides, hasWords, allowLarge) {
    const tiers = tiersOf(composition);
    const two = ORIGINAL_PARTS2.filter((r) => r.g !== 'layout' && tiers.includes(r.tier) && (!sides || r.sides) && (hasWords || r.words !== 'need') && (allowLarge || !r.large || sides))
      .map((r) => [r.g, r.k]);
    return ORIGINAL_PARTS.filter(([, , tier, sidesOk, needs]) => tiers.includes(tier) && (!sides || sidesOk) && (hasWords || !needs) && J.registry).concat(two);
  }
  function layoutsFor(quiet, sides, composition, hasWords, allowLarge) {
    const tiers = tiersOf(composition || (quiet ? 'quiet' : 'normal'));
    const two = ORIGINAL_PARTS2.filter((r) => r.g === 'layout' && (quiet ? r.quiet : tiers.includes(r.tier)) && (!sides || r.sides) && (hasWords || r.words !== 'need') && (allowLarge || !r.large || sides))
      .map((r) => r.k);
    return ORIGINAL_LAYOUTS.filter(([k, where, q]) => (where & (sides ? 2 : 1)) && (!quiet || q)).map(([k]) => k).concat(two).filter((k) => J.LAYOUTS[k]);
  }

  // 衍生 style：原創部件的權重調到 SHARE（不改原本 style 的任何其他欄位）
  function biasedStyle(styleKey, pools, ours) {
    const base = J.STYLES[styleKey];
    if (!base) return null;
    const st = JSON.parse(JSON.stringify(base));
    st.bias = st.bias || {};
    const wOf = (g, k) => {
      const d = g === 'layout' ? J.LAYOUTS[k] : (J.registry(g) || {})[k];
      const b = st.bias[g] && st.bias[g][k] != null ? st.bias[g][k] : null;
      return b != null ? b : (d && d.w != null ? d.w : 1);
    };
    for (const g of ['layout', 'enter', 'treat', 'exit']) {
      const keys = (pools[g] || []).filter((k) => k !== 'none');
      const mine = keys.filter((k) => ours.has(k)), others = keys.filter((k) => !ours.has(k));
      if (!mine.length || !others.length) continue;
      const sumO = others.reduce((a, k) => a + wOf(g, k), 0), sumE = mine.reduce((a, k) => a + wOf(g, k), 0);
      const m = (SHARE[g] / (1 - SHARE[g])) * sumO / Math.max(1e-6, sumE);
      st.bias[g] = Object.assign({}, st.bias[g]);
      for (const k of mine) st.bias[g][k] = +(wOf(g, k) * m * (BOOST[k] || 1)).toFixed(4);
    }
    const decor = pools.decor || [];
    const dMine = decor.filter((k) => ours.has(k)), dOthers = decor.filter((k) => !ours.has(k));
    if (dMine.length && dOthers.length) {
      const dw = (k) => (st.decor && st.decor[k] != null ? st.decor[k] : (J.DECOR[k] && J.DECOR[k].w != null ? J.DECOR[k].w * 0.5 : 0.35));
      const sumO = dOthers.reduce((a, k) => a + dw(k), 0), sumE = dMine.reduce((a, k) => a + dw(k), 0);
      const m = (SHARE.decor / (1 - SHARE.decor)) * sumO / Math.max(1e-6, sumE);
      st.decor = Object.assign({}, st.decor);
      for (const k of dMine) st.decor[k] = +(dw(k) * m * (BOOST[k] || 1)).toFixed(4);
    }
    const id = '__jzEs_' + styleKey + '_' + hashString(JSON.stringify([st.bias, st.decor]));
    if (!J.STYLES[id]) J.STYLES[id] = st;
    return id;
  }

  /**
   * 把原創部件加進某一組強度的搭配池（不改原本的陣列），並給一份調過權重的 style。
   * o = { components, layoutPool, composition, quiet, sides, hasWords, style, allowLarge? }
   * allowLarge：把標成「大面積」的第二批部件也加進候選（給較高的華麗度用；預設不加）。
   */
  function augment(o) {
    const ours = new Set();
    const components = {};
    const add = partsFor(o.composition, o.sides, o.hasWords, !!o.allowLarge);
    for (const [g, keys] of Object.entries(o.components)) {
      const extra = add.filter(([grp, k]) => grp === g && (J.registry(g) || {})[k] && !keys.includes(k)).map(([, k]) => k);
      extra.forEach((k) => ours.add(k));
      components[g] = extra.length ? keys.concat(extra) : keys;
    }
    const lay = layoutsFor(o.quiet, o.sides, o.composition, o.hasWords, !!o.allowLarge).filter((k) => !o.layoutPool.includes(k));
    lay.forEach((k) => ours.add(k));
    const layoutPool = o.layoutPool.concat(lay);
    const style = biasedStyle(o.style, Object.assign({ layout: layoutPool }, components), ours) || o.style;
    // 停留的抽選不看 style（引擎 pickHold 只看部件的 w）：依這組停留池的權重和，把 esSustainTail 的 w 設成約 SHARE.hold。
    // 只有在它進了 enabled 清單時才會被讀到，所以改 w 不影響開關關著的規劃；每次 J.plan 前都重算，同一份池得到同一個值。
    const mineH = (components.hold || []).filter((k) => ours.has(k) && J.HOLD[k]);
    if (mineH.length) {
      const others = components.hold.filter((k) => !ours.has(k) && J.HOLD[k]);
      const HW = { still: 1, jitter: 1.2, drift: 1, breathe: 0.7, wave: 0.4, glitchtick: 0.9 };
      const sum = others.reduce((a, k) => a + (HW[k] != null ? HW[k] : (J.HOLD[k].w != null ? J.HOLD[k].w : 0.8)), 0);
      // 長音拉絲本來就偏重（1.6），兩個原創停留部件照 3:2 分
      const RATIO = { esSustainTail: 0.6, esLongSwell: 0.4 };
      const totR = mineH.reduce((a, k) => a + (RATIO[k] || 0.5), 0);
      for (const k of mineH) J.HOLD[k].w = +Math.max(0.6, (SHARE.hold / (1 - SHARE.hold)) * sum * (RATIO[k] || 0.5) / totR).toFixed(3);
    }
    return { components, layoutPool, style };
  }

  function decorParams(seed, id) {
    const r = (k) => (J.h(seed, k, 31) % 10000) / 10000;
    return { id, seed: 1 + (J.h(seed, 1, 37) % 999999999), n: 1, right: r(1) < 0.75, low: r(2) < 0.5, accent: true, corner: r(3) < 0.5, big: false,
      mode: 'count', from: 0, to: 99, v: J.h(seed, 4, 41) % 6, r: r(5) };
  }

  const WORD_PARTS = { treat: [['esSungFill', 'none']], enter: [['esSungLand', 'fadeStagger']], hold: [['esSustainTail', 'still'], ['esLongSwell', 'still']] };
  function dropWordParts(c) {
    for (const [g, rows] of Object.entries(WORD_PARTS)) for (const [k, fb] of rows) {
      if (c[g] !== k) continue;
      c[g] = fb;
      if (g === 'treat') c.treatP = {};
    }
    if (Array.isArray(c.decor) && c.decor.some((d) => d.id === 'esOnsetRuler')) c.decor = c.decor.filter((d) => d.id !== 'esOnsetRuler');
  }

  // 照起音逐字／逐詞進場的部件：進場要撐到這個 cut 最後一個字開唱之後，動作做完為止（數字＝最後一個字開唱後還要多久）
  const TIMED_ENTER = { esSungLand: 0.32, esWordSlam: 0.55, esGatherIn: 0.5, esInkBloom: 0.85 };
  function stretchLand(c) {
    const tail = TIMED_ENTER[c.enter]; if (tail == null) return;
    const n = canon(c.text).length; if (!n) return;
    let want;
    if (c.__esTl && c.__esOff >= 0) {
      const last = c.__esTl.s[Math.min(c.__esTl.s.length - 1, c.__esOff + n - 1)];
      want = last - c.start + tail;
    } else if (c.enter === 'esWordSlam') want = c.dur * 0.5 + tail;   // 沒有逐字時間：詞組在 cut 前半均分（jizura-pack-elitesand.js phraseModel）
    else return;                                                       // 其餘在進場時間內均分，用部件自己的 inDur
    c.inDur = Math.min(c.dur * 0.88, Math.max(c.inDur || 0.3, want));
    if (c.inDur + (c.outDur || 0) > c.dur * 0.92) c.outDur = Math.max(0, c.dur * 0.92 - c.inDur);
  }
  // 句尾定格：退場從最後一個詞開唱後一點點開始，最後一個詞留到尾音唱完（部件裡依實際時間決定它什麼時候走）
  function stretchTail(c) {
    if (c.exit !== 'esTailHold' || !(c.dur > 1)) return;
    const n = canon(c.text).length; if (!n) return;
    let want = Math.min(1.6, c.dur * 0.4);
    if (c.__esTl && c.__esOff >= 0) {
      const tl = c.__esTl, kl = Math.min(tl.s.length - 1, c.__esOff + n - 1);
      let k0 = kl; while (k0 > c.__esOff && tl.w && tl.w[k0 - 1] === tl.w[kl]) k0--;
      want = c.end - (tl.s[k0] + 0.12);
    }
    c.outDur = Math.max(c.outDur || 0, Math.min(c.dur * 0.55, Math.max(0.5, want)));
    if ((c.inDur || 0) + c.outDur > c.dur * 0.92) c.inDur = Math.max(0.12, c.dur * 0.92 - c.outDur);
  }

  /**
   * 規劃後處理（只在開關打開時呼叫）：掛逐字時間、對不上的換回一般部件、拉長「唱到才落地」的進場、放重複計數印。
   * cuts 是合併後、已對齊逐字時間的 cut 陣列；usable 是轉接層 buildPlan 的 usable（time／text／words）。
   */
  function annotate(cuts, usable) {
    mergeLines(cuts);
    const firstCut = attachTimelines(cuts, usable);
    stampRepeats(firstCut, usable);
    heroBlocks(cuts);
  }

  // 掛逐字時間＋對不上的換回一般部件＋拉長「唱到才落地」；回傳每句的第一個 cut（給重複計數印用）。稽核工具也直接用這個。
  function attachTimelines(cuts, usable) {
    const tls = usable.map((l) => timeline(l));
    const cursor = new Map();
    const firstCut = new Map();
    for (const c of cuts) {
      if (c.line < 0 || c.layout === 'interlude' || c.layout === 'title' || SPECIAL.includes(c.layout)) continue;
      if (!firstCut.has(c.line) || c.start < firstCut.get(c.line).start) firstCut.set(c.line, c);
      const twin = c.companion && typeof c.companion === 'object' ? c.companion : null;
      const tl = tls[c.line];
      let ok = false;
      if (tl) {
        const seq = canon(c.text);
        let at = seq.length ? findSeq(tl.chars, seq, c.recap ? 0 : (cursor.get(c.line) || 0)) : -1;
        if (at < 0 && seq.length) at = findSeq(tl.chars, seq, 0);
        if (at >= 0) {
          c.__esTl = tl; c.__esOff = at; ok = true;
          if (!c.recap) cursor.set(c.line, at + seq.length);
          if (twin) {
            const ts = canon(twin.text);
            let bt = ts.length ? findSeq(tl.chars, ts, at + seq.length) : -1;
            if (bt < 0 && ts.length) bt = findSeq(tl.chars, ts, 0);
            if (bt >= 0) { twin.__esTl = tl; twin.__esOff = bt; if (!c.recap) cursor.set(c.line, Math.max(cursor.get(c.line), bt + ts.length)); }
          }
        }
      }
      if (!ok) dropWordParts(c);
      if (twin && !twin.__esTl) dropWordParts(twin);
      stretchLand(c); stretchTail(c);
      if (twin) { stretchLand(twin); stretchTail(twin); }
    }
    return firstCut;
  }

  // 第二批的「整句構圖」版面（主角詞特寫、詞級分鏡、階梯疊字）要看到整句才有主次：上游把一句切成幾個 cut 時，
  // 這句第一個 cut 抽到這些版面就把同一句後面的 cut 併進來（全畫面才併；兩側模式每個 cut 已經拆成左右兩半，不併）。
  // 併完的字數超過版面的 fits 上限、或中間夾著重唱回顧（recap）就不併。
  const LINE_LAYOUTS = { esHeroClose: 22, esWordStory: 20, esStepStack: 18 };
  function mergeLines(cuts) {
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i], max = LINE_LAYOUTS[c.layout];
      if (!max || c.line < 0 || c.recap || c.zone || (c.companion && typeof c.companion === 'object')) continue;
      let j = i + 1;
      while (j < cuts.length && cuts[j].line === c.line && !cuts[j].recap && cuts[j].layout !== 'interlude') j++;
      if (j === i + 1) continue;
      const group = cuts.slice(i, j);
      const latin = /[A-Za-z]/.test(c.lineText || '');
      const text = group.map((x) => String(x.text || '').trim()).join(latin ? ' ' : '');
      if (canon(text).length > max) continue;
      const last = group[group.length - 1];
      c.text = c.lineText && canon(c.lineText).join('') === canon(text).join('') ? String(c.lineText) : text;
      c.words = J.chunkText ? J.chunkText(c.text) : c.words;
      c.end = last.end; c.dur = c.end - c.start;
      c.exit = last.exit; c.outDur = last.outDur;
      c.morph = null; c.trans = null;
      cuts.splice(i + 1, j - i - 1);
    }
  }

  // 重點詞色塊：上游的文字加工本來就少（每句最多一個裝飾，有裝飾就拿掉加工），隨機池裡幾乎抽不到。
  // 這裡直接放：不是安靜段落（profile 的 motion ≥ 0.55；安靜段落最多 0.5）、這個 cut 沒有裝飾也沒有加工、版面允許加工時，
  // 強調句一半、其他句約 16% 換上（照 cut 的 seed 決定，同一首歌每次一樣）。
  function heroBlocks(cuts) {
    if (!J.TREAT.esHeroBlock) return;
    for (const c of cuts) {
      if (c.line < 0 || c.layout === 'interlude' || c.layout === 'title' || SPECIAL.includes(c.layout)) continue;
      if (!c.fx || !(c.fx.motion >= 0.55)) continue;
      const L = J.LAYOUTS[c.layout];
      if (!L || L.treat === false || L.treat === 'safe') continue;
      const r = (J.h(c.seed | 0, 91, 7) % 1000) / 1000;
      if (r >= (c.emph ? 0.5 : 0.16)) continue;
      for (const x of [c, c.companion && typeof c.companion === 'object' ? c.companion : null]) {
        if (!x || x.treat !== 'none' || (x.decor && x.decor.length)) continue;
        x.treat = 'esHeroBlock';
        x.treatP = { skew: r < 0.06 ? -10 : 0, pad: 0.15 };
      }
    }
  }

  function stampRepeats(firstCut, usable) {
    // 重複計數印：同一句（去空白與標點）第 2 次以後出現，那句的第一個 cut 換上這個裝飾（每句最多一個裝飾）
    const norm = (t) => String(t || '').replace(/[\s、。，．,.!！?？…・「」『』（）()"'“”‘’~〜ー―-]/g, '');
    const seen = new Map();
    usable.forEach((l, li) => {
      const k = norm(l.text);
      if (!k || k.length < 2) return;
      const n = (seen.get(k) || 0) + 1; seen.set(k, n);
      const c = firstCut.get(li);
      if (n < 2 || !c || !J.DECOR.esRepeatMark) return;
      const d = [decorParams(c.seed | 0, 'esRepeatMark')];
      c.decor = d;
      if (c.treat !== 'none') { c.treat = 'none'; c.treatP = {}; }
      if (c.companion && typeof c.companion === 'object') { c.companion.decor = d; c.companion.treat = 'none'; c.companion.treatP = {}; }
    });
  }

  // 間奏畫面「數拍格」：間奏卡換成 esBeatGrid（引擎沒有這個部件時退回只有圓環）。間奏卡的隨機裝飾拿掉，
  // 確保兩側模式中央不會有東西。beatSec：有節拍資料時每拍秒數（目前轉接層沒有，傳 0＝固定約 0.6 秒一格）。
  function toBeatGrid(c, beatSec) {
    if (!J.LAYOUTS.esBeatGrid) { c.params = Object.assign({}, c.params, { variant: 'rings' }); return; }
    c.layout = 'esBeatGrid';
    c.params = { variant: 'grid', beat: beatSec > 0.2 ? +beatSec : 0 };
    c.decor = [];
  }

  /* 上游裝飾（decor）的華麗程度分類：給面板「華麗度」在較高等級少抽偏素、多抽華麗。
   * 只分類、不改權重。量法與每個裝飾的數值在 tests/fixtures/jizura-decor-ornateness.json（自動量圖形量＋目視總表確認）。
   * 不在兩份清單裡、但在搭配池／自選部件裡的上游裝飾＝普通（normal）；原創裝飾另列在 ES_DECOR_ORNATENESS。 */
  const DECOR_ORNATENESS = {
    ornate: [
      'wzRyusui', 'kzChevronRun', 'bracketsJP', 'xmTruchet', 'hrStaticPatch', 'kzMarchFrame', 'knSpeedTrail', 'hrCracks', 'tzEmBox', 'tyBigPunct',
      'xlHairpin', 'xlArrowRules', 'waveLine', 'waveform', 'rulerEdge', 'wzUroko', 'xmPendulum', 'wzTake', 'xmPolyGrow', 'xlDashTrack', 'xmDominoes',
      'xlLadder', 'xlGapFrame', 'xlTransformBox', 'xmSpiro', 'xlBubbleLine', 'xnTicker', 'xlCaliper', 'xlDoubleRule', 'xmConveyor', 'xlSketchBox',
      'hrDrips', 'xmIris', 'xmDotWave', 'xlSeam', 'hrSigil', 'xmContour', 'xmHatch', 'xmMoire', 'wzShippo', 'xmWaves', 'xmWhirl',
    ],
    plain: [
      'hzFingers', 'xmTriLattice', 'fireflies', 'tyGlyphBody', 'tzDotLeader', 'tzNumStrip', 'tzReadCaret', 'sparks', 'hzPairEyes', 'dots',
      'hzFilmDirt', 'kzBounceDot', 'hzPeeker', 'xlHandArrow', 'xlAccentTicks', 'xnBattery', 'xlHopCorners', 'xnLegend', 'xnPager', 'xnTyping',
      'xlPennant', 'tzHeadEnd', 'xnBoxCoords', 'tzCornerNums', 'xnSyllables', 'knWordTicks', 'xnTooltip', 'hzStrayGlyph', 'progressRing',
      'xnAsciiGauge', 'xnFootnote', 'kzImpactTicks', 'xnVersionTags', 'arrows', 'xlAngleMark', 'twinkle', 'xnSparkline', 'petals', 'xmPong',
      'xlEdgeTether', 'xnBreadcrumb', 'xnStars', 'seal', 'xnSliders', 'hzFootprints', 'xnClock', 'xlCheckBox', 'hzHandprints', 'constellation',
      'kzWhooshCurls', 'xnPrompt', 'xnRemain', 'musicNotes', 'confetti', 'hrDustBeam', 'heartsStars', 'hzDoorAjar', 'xnDiff', 'wzChidori',
    ],
  };
  const ES_DECOR_ORNATENESS = { esWindowGrille: 'ornate', esRepeatMark: 'ornate', esOnsetRuler: 'normal', esNextLine: 'normal' };
  const ORN_SETS = { ornate: new Set(DECOR_ORNATENESS.ornate), plain: new Set(DECOR_ORNATENESS.plain) };
  /** 裝飾 key 的華麗程度：'ornate' | 'normal' | 'plain'；引擎裡沒有這個裝飾時回傳 null */
  function decorOrnateness(key) {
    if (ES_DECOR_ORNATENESS[key]) return ES_DECOR_ORNATENESS[key];
    if (!J.DECOR || !J.DECOR[key]) return null;
    return ORN_SETS.ornate.has(key) ? 'ornate' : ORN_SETS.plain.has(key) ? 'plain' : 'normal';
  }
  /** 從一串裝飾 key 挑出某一類（例：decorsByOrnateness(pool.decor, 'plain')） */
  function decorsByOrnateness(keys, cls) {
    return (keys || []).filter((k) => decorOrnateness(k) === cls);
  }

  window.JizuraOriginal = {
    ORIGINAL_PARTS, ORIGINAL_LAYOUTS, ORIGINAL_PARTS2, ASSIGNED, SPECIAL, SHARE,
    timeline, songHasWords, augment, annotate, attachTimelines, mergeLines, toBeatGrid,
    DECOR_ORNATENESS, ES_DECOR_ORNATENESS, decorOrnateness, decorsByOrnateness,
  };
}());
