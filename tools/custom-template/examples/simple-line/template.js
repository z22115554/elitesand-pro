/*
 * 範例一：單句上色（模板 API v1 的最小可行模板）
 *
 * - 只顯示目前這一句
 * - 每個字唱到時換成「正在唱」的顏色（ctx.getWordTimings 給逐字時間；沒有逐字歌詞就整句平均分）
 * - 字型、顏色、位置、對齊、陰影全部沿用面板設定：manifest.inherits 宣告後，
 *   轉接層會在 root 上設好 --ct-* CSS 變數，template.css 直接用即可
 *
 * 規則：只動 root 底下的東西；不要碰 window 上的其他全域；畫面完全由時間決定（seek 不會錯亂）。
 */
(function () {
  'use strict';

  let lineEl = null;
  let shownIndex = -2;
  let chars = [];   // [{ el, startMs }]
  let litCount = -1;

  function build(ctx, index) {
    shownIndex = index;
    litCount = -1;
    chars = [];
    lineEl.textContent = '';
    const line = ctx.getLines()[index];
    lineEl.classList.toggle('is-empty', !line || !line.text);
    if (!line) return;
    for (const timing of ctx.getWordTimings(index)) {
      const span = document.createElement('span');
      span.className = 'ch';
      span.textContent = timing.text;
      lineEl.appendChild(span);
      chars.push({ el: span, startMs: timing.startMs });
    }
    // 換句時的進場：重新觸發 CSS 動畫
    lineEl.classList.remove('enter');
    void lineEl.offsetWidth;
    lineEl.classList.add('enter');
  }

  function paint(ctx, timeMs) {
    if (!lineEl) return;
    const index = ctx.getLineIndex();
    if (index !== shownIndex) build(ctx, index);
    let lit = 0;
    for (let i = 0; i < chars.length; i += 1) {
      if (timeMs >= chars[i].startMs) lit = i + 1; else break;
    }
    if (lit === litCount) return;
    for (let i = 0; i < chars.length; i += 1) chars[i].el.classList.toggle('on', i < lit);
    litCount = lit;
  }

  ElitesandTemplates.define({
    id: 'x-elitesand-simple-line',
    apiVersion: 1,
    mount(root, ctx) {
      lineEl = document.createElement('div');
      lineEl.className = 'line';
      root.appendChild(lineEl);
      shownIndex = -2;
      paint(ctx, ctx.getTimeMs());
    },
    destroy() {
      if (lineEl && lineEl.parentNode) lineEl.parentNode.removeChild(lineEl);
      lineEl = null;
      chars = [];
    },
    onLyricsLoaded(lines, ctx) { shownIndex = -2; paint(ctx, ctx.getTimeMs()); },
    onSeek(timeMs, ctx) { shownIndex = -2; paint(ctx, timeMs); },
    onFrame(timeMs, ctx) { paint(ctx, timeMs); },
    onSettings(settings, ctx) { shownIndex = -2; paint(ctx, ctx.getTimeMs()); },
  });
})();
