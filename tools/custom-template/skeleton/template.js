/*
 * 模板骨架：複製整個 skeleton 資料夾後改名開始寫。
 * 1. 改 manifest.json 的 id（x-你的代號-模板名，全部小寫英數與連字號）、name、author
 * 2. 下面 define() 裡的 id 要跟 manifest 一模一樣
 * 3. 開發時用面板「管理客製模板 › 開發者模式」指向這個資料夾即時預覽
 * 4. 做好後：node tools/custom-template/pack.js <這個資料夾>
 * API 說明：tools/custom-template/CUSTOM-TEMPLATE-API.txt
 */
(function () {
  'use strict';

  let lineEl = null;
  let shown = -2;
  let chars = [];

  function render(ctx, timeMs) {
    if (!lineEl) return;
    const index = ctx.getLineIndex();
    if (index !== shown) {
      shown = index;
      lineEl.textContent = '';
      chars = ctx.getWordTimings(index).map((t) => {
        const span = document.createElement('span');
        span.className = 'ch';
        span.textContent = t.text;
        lineEl.appendChild(span);
        return { el: span, startMs: t.startMs };
      });
    }
    for (const c of chars) c.el.classList.toggle('on', timeMs >= c.startMs);
  }

  ElitesandTemplates.define({
    id: 'x-yourname-template-name',
    apiVersion: 1,
    mount(root, ctx) {
      lineEl = document.createElement('div');
      lineEl.className = 'line';
      root.appendChild(lineEl);
      this.onSettings(ctx.getSettings(), ctx);
      render(ctx, ctx.getTimeMs());
    },
    destroy() { lineEl = null; chars = []; shown = -2; },
    onLyricsLoaded(lines, ctx) { shown = -2; render(ctx, ctx.getTimeMs()); },
    onSeek(timeMs, ctx) { shown = -2; render(ctx, timeMs); },
    onFrame(timeMs, ctx) { render(ctx, timeMs); },
    onSettings(settings, ctx) {
      if (lineEl) lineEl.classList.toggle('boxed', settings.options.showBox);
    },
  });
})();
