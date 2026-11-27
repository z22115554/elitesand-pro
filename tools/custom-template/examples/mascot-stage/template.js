/*
 * 範例二：砂糰糰舞台（示範客製化重點）
 *
 * - 吉祥物圖片（assets/sandumpling.png，用 ctx.asset() 取得網址）站在歌詞旁，
 *   每一句唱到句尾時跳一下；平常輕輕上下晃（使用者系統設定「減少動態」時不晃）
 * - 實況主名稱牌：文字、顏色、開關都是模板自己的設定（manifest.options）
 * - 逐字上色；拼音／諧音跟著面板「歌詞顯示模式」（ctx.phonetics()），翻譯有就顯示（自己的開關）
 * - 字型、顏色、位置、邊距、對齊、陰影、拼音諧音外觀沿用面板設定（--ct-* CSS 變數）
 *
 * 所有動態都由「目前時間」算出來，倒帶／跳轉後畫面一定正確。
 */
(function () {
  'use strict';

  const HOP_MS = 520;        // 跳一下的長度
  const HOP_LEAD_MS = 320;   // 句尾前多久起跳

  let root = null;
  let els = null;
  let shownIndex = -2;
  let chars = [];
  let litCount = -1;
  let lastOptionsKey = '';
  let mascotPx = 128;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function applyOptions(ctx) {
    const o = ctx.getSettings().options;
    const key = JSON.stringify(o);
    if (key === lastOptionsKey) return;
    lastOptionsKey = key;
    mascotPx = o.mascotSize;
    root.style.setProperty('--mascot-size', `${o.mascotSize}px`);
    root.style.setProperty('--plate-color', o.plateColor);
    els.stage.classList.toggle('side-right', o.mascotSide === 'right');
    els.plate.hidden = !o.showNameplate || !o.nameplateText;
    els.plate.textContent = o.nameplateText;
    shownIndex = -2; // 翻譯開關可能改變 → 重建目前這一句
  }

  function buildLine(ctx, index) {
    shownIndex = index;
    litCount = -1;
    chars = [];
    els.text.textContent = '';
    const line = ctx.getLines()[index];
    const ph = ctx.phonetics();
    const o = ctx.getSettings().options;
    els.bubble.classList.toggle('is-idle', !line);
    els.romaji.textContent = line && ph.romaji ? line.phonetic : '';
    els.xieyin.textContent = line && ph.xieyin ? line.xieyin : '';
    els.translation.textContent = line && o.showTranslation ? line.translation : '';
    els.romaji.hidden = !els.romaji.textContent;
    els.xieyin.hidden = !els.xieyin.textContent;
    els.translation.hidden = !els.translation.textContent;
    if (!line) return;
    for (const t of ctx.getWordTimings(index)) {
      const span = el('span', 'ch', t.text);
      els.text.appendChild(span);
      chars.push({ el: span, startMs: t.startMs });
    }
    els.bubble.classList.remove('pop');
    void els.bubble.offsetWidth;
    els.bubble.classList.add('pop');
  }

  function paint(ctx, timeMs) {
    if (!root) return;
    applyOptions(ctx);
    const lines = ctx.getLines();
    const index = ctx.getLineIndex();
    if (index !== shownIndex) buildLine(ctx, index);

    let lit = 0;
    for (let i = 0; i < chars.length; i += 1) {
      if (timeMs >= chars[i].startMs) lit = i + 1; else break;
    }
    if (lit !== litCount) {
      for (let i = 0; i < chars.length; i += 1) chars[i].el.classList.toggle('on', i < lit);
      litCount = lit;
    }

    // 吉祥物：句尾跳一下（前一句或這一句的句尾都算），平常輕晃
    let hop = 0;
    for (const i of [index - 1, index]) {
      const line = lines[i];
      if (!line) continue;
      const d = timeMs - (line.endTime - HOP_LEAD_MS);
      if (d >= 0 && d <= HOP_MS) hop = Math.max(hop, Math.sin(Math.PI * d / HOP_MS));
    }
    const calm = ctx.reducedMotion();
    const bob = calm ? 0 : Math.sin(timeMs / 420) * 3;
    const squash = hop > 0 ? 1 + 0.08 * Math.sin(Math.PI * hop) : 1;
    els.mascot.style.transform = `translateY(${-hop * 0.38 * mascotPx + bob}px) scale(${2 - squash}, ${squash})`;
  }

  ElitesandTemplates.define({
    id: 'x-elitesand-mascot-stage',
    apiVersion: 1,
    mount(rootEl, ctx) {
      root = rootEl;
      const stage = el('div', 'stage');
      const mascot = el('img', 'mascot');
      mascot.src = ctx.asset('assets/sandumpling.png');
      mascot.alt = '';
      const column = el('div', 'column');
      const plate = el('div', 'plate');
      const bubble = el('div', 'bubble');
      const text = el('div', 'text');
      const romaji = el('div', 'romaji');
      const xieyin = el('div', 'xieyin');
      const translation = el('div', 'translation');
      bubble.append(text, romaji, xieyin, translation);
      column.append(plate, bubble);
      stage.append(mascot, column);
      root.appendChild(stage);
      els = { stage, mascot, column, plate, bubble, text, romaji, xieyin, translation };
      lastOptionsKey = '';
      shownIndex = -2;
      paint(ctx, ctx.getTimeMs());
    },
    destroy() {
      if (root) root.textContent = '';
      root = null;
      els = null;
      chars = [];
    },
    onLyricsLoaded(lines, ctx) { shownIndex = -2; paint(ctx, ctx.getTimeMs()); },
    onSeek(timeMs, ctx) { shownIndex = -2; paint(ctx, timeMs); },
    onFrame(timeMs, ctx) { paint(ctx, timeMs); },
    onSettings(settings, ctx) { lastOptionsKey = ''; shownIndex = -2; paint(ctx, ctx.getTimeMs()); },
  });
})();
