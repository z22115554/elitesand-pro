/**
 * 排版模式：歌單預覽頁（/setlist?preview=1）裡的「歌單面板框」與「區塊」
 *
 * 只有面板的歌單預覽 iframe 收到父視窗的 'setlist-layout:set' 時，setlist.js 才會動態載入這支；
 * 給 OBS 的 /setlist 不會載入。跟歌詞那邊（preview-layout-frame.js）一樣：事件在 iframe 裡接
 * （座標就是輸出像素、本地重排最即時），結果用 postMessage 回報給面板，由面板送 OBS、存檔、記復原。
 *
 * 面板框用 {x, y, w, h}（1920×1080 基準的像素）。w／h 為 0＝沒設定＝填滿整個來源；這時外框畫在整個畫面上，
 * 一拖就從「整個畫面」開始變成有設定的框。
 * 可分開的版型（schema 的 BLOCK_LAYOUTS）另有「正在唱」「清單」兩個區塊外框，拖它們改的是區塊位移
 * {nx, ny, lx, ly}（也是基準像素）；連動時兩塊一起動。點一下外框＝選取，方向鍵作用在選取的那一個。
 */
(function () {
  'use strict';

  const L = window.PreviewLayout;
  const schema = window.SetlistStyleSchema;
  if (!L || !schema) return;

  const MIN = { w: schema.PANEL.MIN_W, h: schema.PANEL.MIN_H };
  const ECHO_HOLD_MS = 800;
  const MEASURE_EVERY_MS = 150;
  const IS_MAC = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  const STATE_KEYS = ['panelX', 'panelY', 'panelW', 'panelH', 'blockNowX', 'blockNowY', 'blockListX', 'blockListY', 'blockLink'];

  // 外觀沿用面板的主色（base.css 的 --accent）與「完成」綠（--ok）；這裡是另一份文件吃不到面板的
  // CSS 變數，所以寫死同樣的顏色。面板框＝主色虛線＋把手；區塊＝綠色點線＋名稱標籤，一眼分得出來。
  // 把手與線寬乘上 --pl-u（＝1／預覽縮放），預覽縮得再小，螢幕上也有約 12px 可以按。
  const STYLE = `
html.pls-on, html.pls-on * { -webkit-user-select: none !important; user-select: none !important; }
.pls-layer { position: fixed; inset: 0; z-index: 2147483000; touch-action: none; --pl-u: 4; }
.pls-box { position: absolute; box-sizing: border-box; border: calc(1.5px * var(--pl-u)) dashed rgba(233, 185, 73, 0.95);
  background: rgba(233, 185, 73, 0.05); cursor: move; box-shadow: 0 0 0 calc(1px * var(--pl-u)) rgba(0, 0, 0, 0.45); }
.pls-box.is-fill { border-style: dotted; background: transparent; }
.pls-box.is-selected { border-width: calc(2.5px * var(--pl-u)); }
.pls-layer.is-dragging .pls-box { border-style: solid; }
.pls-handle { position: absolute; width: calc(12px * var(--pl-u)); height: calc(12px * var(--pl-u)); box-sizing: border-box;
  background: #E9B949; z-index: 2;
  border: calc(1.5px * var(--pl-u)) solid #151309; border-radius: calc(2px * var(--pl-u)); }
.pls-handle::after { content: ''; position: absolute; inset: calc(-4px * var(--pl-u)); }
.pls-handle[data-handle="nw"], .pls-handle[data-handle="se"] { cursor: nwse-resize; }
.pls-handle[data-handle="ne"], .pls-handle[data-handle="sw"] { cursor: nesw-resize; }
.pls-handle[data-handle="n"], .pls-handle[data-handle="s"] { cursor: ns-resize; }
.pls-handle[data-handle="e"], .pls-handle[data-handle="w"] { cursor: ew-resize; }
.pls-chip { position: absolute; left: calc(8px * var(--pl-u)); top: calc(8px * var(--pl-u)); max-width: calc(100% - 16px * var(--pl-u));
  padding: calc(2px * var(--pl-u)) calc(7px * var(--pl-u)); border-radius: calc(3px * var(--pl-u));
  background: #E9B949; color: #151309; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none;
  font: 600 calc(11px * var(--pl-u)) / 1.35 'IBM Plex Sans', 'Noto Sans TC', system-ui, sans-serif; }
.pls-block { position: absolute; box-sizing: border-box; z-index: 1; cursor: move;
  border: calc(1.5px * var(--pl-u)) dotted rgba(143, 203, 155, 0.95); background: rgba(143, 203, 155, 0.06); }
.pls-block.is-selected { border-style: solid; border-width: calc(2.5px * var(--pl-u)); background: rgba(143, 203, 155, 0.12); }
.pls-block .pls-chip { left: auto; right: calc(4px * var(--pl-u)); top: auto; bottom: calc(4px * var(--pl-u));
  background: #8FCB9B; color: #10200f; }
.pls-block.is-selected .pls-chip { outline: calc(1.5px * var(--pl-u)) solid #10200f; }
.pls-guide { position: absolute; pointer-events: none; background: #E9B949; opacity: 0.9; z-index: 3; }
.pls-guide[data-axis="x"] { top: 0; bottom: 0; width: calc(1px * var(--pl-u)); }
.pls-guide[data-axis="y"] { left: 0; right: 0; height: calc(1px * var(--pl-u)); }
.pls-guide[data-kind="third"] { opacity: 0.6; }
.pls-guide[data-kind^="block"] { background: #8FCB9B; }
`;

  // 把手在框上的相對位置（0／0.5／1）
  const HANDLE_POS = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };

  function attach(hooks) {
    let active = false;
    let scale = 0.25;
    let labels = { now: '', list: '' };
    let layer = null;
    let boxEl = null;
    let chipEl = null;
    let styleEl = null;
    const blockEls = { now: null, list: null };
    let guideEls = [];
    let rafId = 0;
    let lastMeasureAt = 0;
    let drag = null;
    let hold = null;
    let demoShown = false;
    let selected = 'panel';

    function frameSize() {
      return { width: window.innerWidth || L.OUTPUT_W, height: window.innerHeight || L.OUTPUT_H };
    }
    // 預覽裡的畫布就是 1920×1080；萬一不是（面板還沒切好尺寸），依比例換算，跟 OBS 端同一套。
    function ratio() {
      const f = frameSize();
      return { x: f.width / L.OUTPUT_W, y: f.height / L.OUTPUT_H };
    }
    function baseFrame() { return { width: L.OUTPUT_W, height: L.OUTPUT_H }; }

    function currentRect() {
      const s = hooks.getStyle() || {};
      const w = Number(s.panelW); const h = Number(s.panelH);
      if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w: 0, h: 0 };
      return { x: Number(s.panelX) || 0, y: Number(s.panelY) || 0, w, h };
    }
    // 沒設定時，編輯的起點是「整個畫面」。
    function editableRect(r) {
      return r.w > 0 && r.h > 0 ? r : { x: 0, y: 0, w: L.OUTPUT_W, h: L.OUTPUT_H };
    }
    function blockInfo() {
      return schema.resolveBlocks(hooks.getStyle(), hooks.getLayout());
    }
    function currentBlocks() {
      const b = blockInfo();
      const s = hooks.getStyle() || {};
      const link = ['linked', 'free'].includes(s.blockLink) ? s.blockLink : 'auto';
      return b ? { nx: b.now.x, ny: b.now.y, lx: b.list.x, ly: b.list.y, link } : { nx: 0, ny: 0, lx: 0, ly: 0, link };
    }
    // 區塊目前在畫面上的矩形（已含位移），換成基準像素。
    function measureBlock(which) {
      const b = blockInfo();
      const el = b && hooks.root.querySelector(b.selectors[which]);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0) || !(r.height > 0)) return null;
      const k = ratio();
      return { x: r.left / k.x, y: r.top / k.y, w: r.width / k.x, h: r.height / k.y };
    }

    function ensureUi() {
      if (layer) return;
      styleEl = document.createElement('style');
      styleEl.dataset.layoutUi = '1';
      styleEl.textContent = STYLE;
      document.head.appendChild(styleEl);
      layer = document.createElement('div');
      layer.className = 'pls-layer';
      layer.dataset.layoutUi = '1';
      boxEl = document.createElement('div');
      boxEl.className = 'pls-box';
      chipEl = document.createElement('div');
      chipEl.className = 'pls-chip';
      boxEl.appendChild(chipEl);
      L.RECT_HANDLES.forEach((h) => {
        const el = document.createElement('div');
        el.className = 'pls-handle';
        el.dataset.handle = h;
        // 把手整個放在框的內側（角落把手貼著框角往內）：框貼齊畫面邊緣時，把手才不會有一半在預覽外面按不到。
        el.style.left = `${HANDLE_POS[h][0] * 100}%`;
        el.style.top = `${HANDLE_POS[h][1] * 100}%`;
        el.style.transform = `translate(${-HANDLE_POS[h][0] * 100}%, ${-HANDLE_POS[h][1] * 100}%)`;
        boxEl.appendChild(el);
      });
      layer.appendChild(boxEl);
      ['now', 'list'].forEach((which) => {
        const el = document.createElement('div');
        el.className = 'pls-block';
        el.dataset.block = which;
        el.hidden = true;
        const chip = document.createElement('div');
        chip.className = 'pls-chip';
        el.appendChild(chip);
        layer.appendChild(el);
        blockEls[which] = el;
      });
      document.body.appendChild(layer);
      layer.addEventListener('pointerdown', onPointerDown);
      layer.addEventListener('pointermove', onPointerMove);
      layer.addEventListener('pointerup', onPointerEnd);
      layer.addEventListener('pointercancel', onPointerEnd);
      layer.addEventListener('lostpointercapture', onPointerEnd);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onModifierChange, true);
    }

    function removeUi() {
      if (!layer) return;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onModifierChange, true);
      layer.remove();
      if (styleEl) styleEl.remove();
      layer = null; boxEl = null; chipEl = null; styleEl = null; guideEls = [];
      blockEls.now = null; blockEls.list = null;
    }

    function render(rect) {
      if (!boxEl) return;
      layer.style.setProperty('--pl-u', String(1 / Math.max(0.05, scale)));
      const isFill = !(rect.w > 0 && rect.h > 0);
      const r = editableRect(rect);
      const k = ratio();
      boxEl.classList.toggle('is-fill', isFill);
      boxEl.classList.toggle('is-selected', selected === 'panel');
      boxEl.style.left = `${r.x * k.x}px`;
      boxEl.style.top = `${r.y * k.y}px`;
      boxEl.style.width = `${r.w * k.x}px`;
      boxEl.style.height = `${r.h * k.y}px`;
      // 平常不在框上放文字標籤（會蓋到版型內容，例如 label 的貼紙）；說明與目前數值在面板的工具列。
      // 只在拖框時顯示座標，讓使用者對得上數字。
      chipEl.textContent = drag && !drag.block ? `X ${r.x} · Y ${r.y} · ${r.w}×${r.h}` : '';
      chipEl.hidden = !chipEl.textContent;
      renderBlocks();
    }

    function renderBlocks() {
      const info = blockInfo();
      ['now', 'list'].forEach((which) => {
        const el = blockEls[which];
        if (!el) return;
        const r = info ? measureBlock(which) : null;
        el.hidden = !r;
        if (!r) return;
        const k = ratio();
        el.style.left = `${r.x * k.x}px`;
        el.style.top = `${r.y * k.y}px`;
        el.style.width = `${r.w * k.x}px`;
        el.style.height = `${r.h * k.y}px`;
        el.classList.toggle('is-selected', selected === which);
        const b = currentBlocks();
        const off = which === 'now' ? [b.nx, b.ny] : [b.lx, b.ly];
        el.firstChild.textContent = drag && drag.block ? `${labels[which]} ${off[0]}, ${off[1]}` : labels[which];
      });
      if (!info && selected !== 'panel') select('panel');
    }

    function renderGuides(guides) {
      guideEls.forEach((el) => el.remove());
      const k = ratio();
      guideEls = (guides || []).map((g) => {
        const el = document.createElement('div');
        el.className = 'pls-guide';
        el.dataset.axis = g.axis;
        el.dataset.kind = g.kind;
        if (g.axis === 'x') el.style.left = `${g.at * k.x}px`; else el.style.top = `${g.at * k.y}px`;
        layer.appendChild(el);
        return el;
      });
    }

    function select(which) {
      if (selected === which) return;
      selected = which;
      hooks.post({ type: 'setlist-layout:select', which });
      if (boxEl) boxEl.classList.toggle('is-selected', which === 'panel');
      ['now', 'list'].forEach((w) => { if (blockEls[w]) blockEls[w].classList.toggle('is-selected', w === which); });
    }

    function resolve(d) {
      const common = { start: d.start, delta: d.delta, frame: baseFrame(), snap: !d.altKey, threshold: L.snapThreshold(scale) };
      if (d.handle) return L.resizeRect({ ...common, handle: d.handle, keepRatio: d.shiftKey, min: MIN });
      return L.moveRect(common);
    }

    // 拖區塊：被拖的那塊依面板框與另一塊吸附、受面板框限制；算出的位移差（連動時兩塊都加）就是新的區塊位移。
    function resolveBlock(d) {
      const r = L.moveBlock({
        start: d.start, delta: d.delta, container: d.container, others: d.others,
        snap: !d.altKey, threshold: L.snapThreshold(scale),
      });
      let delta = { x: r.rect.x - d.start.x, y: r.rect.y - d.start.y };
      // 連動時另一塊也跟著移動，同樣不能被帶到完全離開面板框：兩塊的限制取交集。
      if (d.linked && d.otherRect) delta = L.clampDeltaInside(d.otherRect, delta, d.container, 40);
      const offs = L.applyBlockDelta({ now: { x: d.before.nx, y: d.before.ny }, list: { x: d.before.lx, y: d.before.ly } }, d.block, delta, d.linked);
      return { blocks: { nx: offs.now.x, ny: offs.now.y, lx: offs.list.x, ly: offs.list.y, link: d.before.link }, guides: r.guides };
    }

    function sameBlocks(a, b) { return a.nx === b.nx && a.ny === b.ny && a.lx === b.lx && a.ly === b.ly; }

    function tick() {
      rafId = 0;
      if (!active) return;
      if (drag && drag.dirty) {
        drag.dirty = false;
        if (drag.block) {
          const r = resolveBlock(drag);
          if (!sameBlocks(r.blocks, drag.current)) {
            drag.current = r.blocks;
            hooks.applyBlocks(r.blocks);
            hooks.post({ type: 'setlist-layout:blocks', phase: 'move', blocks: r.blocks });
          }
          renderGuides(r.guides);
          renderBlocks();
        } else {
          const r = resolve(drag);
          const c = drag.current;
          const changed = r.rect.x !== c.x || r.rect.y !== c.y || r.rect.w !== c.w || r.rect.h !== c.h;
          drag.current = r.rect;
          if (changed) {
            hooks.applyPanel(r.rect);
            hooks.post({ type: 'setlist-layout:drag', phase: 'move', rect: r.rect });
          }
          renderGuides(r.guides);
          render(drag.current);
        }
      } else if (!drag && performance.now() - lastMeasureAt > MEASURE_EVERY_MS) {
        // 區塊的大小跟著歌單內容變（換歌、列數），定期重量外框。
        lastMeasureAt = performance.now();
        renderBlocks();
      }
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() { if (!rafId) rafId = requestAnimationFrame(tick); }

    function toBase(e) {
      const k = ratio();
      return { x: e.clientX / k.x, y: e.clientY / k.y };
    }

    function onPointerDown(e) {
      e.preventDefault();
      try { window.focus(); } catch (_) { /* 拿不到焦點時仍可用面板上的按鈕操作 */ }
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const t = e.target;
      const handleEl = t.closest && t.closest('.pls-handle');
      const blockEl = !handleEl && t.closest && t.closest('.pls-block');
      const inBox = t.closest && t.closest('.pls-box');
      if (!handleEl && !blockEl && !inBox) return;
      try { layer.setPointerCapture(e.pointerId); } catch (_) { /* 舊版 WebView 沒有也能拖 */ }
      hold = null;
      if (blockEl) {
        const which = blockEl.dataset.block;
        select(which);
        const start = measureBlock(which);
        if (!start) return;
        const info = blockInfo();
        const before = currentBlocks();
        const other = which === 'now' ? 'list' : 'now';
        const otherRect = measureBlock(other);
        drag = {
          block: which, pointerId: e.pointerId, origin: toBase(e), start, before, current: { ...before },
          // 不連動時另一塊是吸附對象；連動時兩塊一起動，對齊彼此沒有意義，只拿來算邊界。
          container: editableRect(currentRect()), others: otherRect && !info.link ? [otherRect] : [], otherRect, linked: info.link,
          delta: { x: 0, y: 0 }, altKey: e.altKey, shiftKey: e.shiftKey, dirty: false, pending: null,
        };
        layer.classList.add('is-dragging');
        hooks.post({ type: 'setlist-layout:blocks', phase: 'start', blocks: before });
        return;
      }
      select('panel');
      const before = currentRect();
      drag = {
        pointerId: e.pointerId, origin: toBase(e), before, start: editableRect(before), current: editableRect(before),
        handle: handleEl ? handleEl.dataset.handle : null, delta: { x: 0, y: 0 },
        altKey: e.altKey, shiftKey: e.shiftKey, dirty: false, pending: null,
      };
      layer.classList.add('is-dragging');
      hooks.post({ type: 'setlist-layout:drag', phase: 'start', rect: before });
      render(drag.current);
    }

    function onPointerMove(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      e.preventDefault();
      const p = toBase(e);
      drag.delta = { x: p.x - drag.origin.x, y: p.y - drag.origin.y };
      drag.altKey = e.altKey;
      drag.shiftKey = e.shiftKey;
      drag.dirty = true;
      startLoop();
    }

    function onPointerEnd(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
      const finished = drag;
      drag = null;
      try { if (layer && layer.hasPointerCapture(finished.pointerId)) layer.releasePointerCapture(finished.pointerId); } catch (_) { /* 已經釋放 */ }
      if (layer) layer.classList.remove('is-dragging');
      renderGuides([]);
      if (finished.block) {
        if (finished.dirty) { finished.current = resolveBlock(finished).blocks; hooks.applyBlocks(finished.current); }
        const moved = !sameBlocks(finished.current, finished.before);
        if (finished.pending) hooks.applyStyle({ ...finished.pending, ...blockFields(finished.current) });
        hold = { fields: { ...stateFields(), ...blockFields(finished.current) }, until: performance.now() + ECHO_HOLD_MS };
        hooks.post({ type: 'setlist-layout:blocks', phase: 'end', blocks: finished.current, moved });
        render(currentRect());
        return;
      }
      if (finished.dirty) {
        finished.current = resolve(finished).rect;
        hooks.applyPanel(finished.current);
      }
      // 沒有真的動到（只是點一下）就不要把「填滿」改成有設定的框。
      const moved = finished.current.x !== finished.start.x || finished.current.y !== finished.start.y
        || finished.current.w !== finished.start.w || finished.current.h !== finished.start.h;
      const result = moved ? finished.current : finished.before;
      if (finished.pending) hooks.applyStyle({ ...finished.pending, ...panelFields(result) });
      hold = { fields: { ...stateFields(), ...panelFields(result) }, until: performance.now() + ECHO_HOLD_MS };
      hooks.post({ type: 'setlist-layout:drag', phase: 'end', rect: result, moved });
      render(result);
    }

    function onModifierChange(e) {
      if (!drag || (e.key !== 'Alt' && e.key !== 'Shift')) return;
      drag.altKey = e.altKey || (e.type === 'keydown' && e.key === 'Alt');
      drag.shiftKey = e.shiftKey || (e.type === 'keydown' && e.key === 'Shift');
      drag.dirty = true;
      startLoop();
    }

    function onKeyDown(e) {
      if (e.key === 'Alt' || e.key === 'Shift') { onModifierChange(e); return; }
      if (e.isComposing) return;
      const action = L.historyAction(e, IS_MAC);
      if (action) {
        e.preventDefault();
        hooks.post({ type: 'setlist-layout:history', action });
        return;
      }
      if (drag || e.ctrlKey || e.metaKey) return;
      if (!L.nudge({ x: 0, y: 0 }, e.key, e.shiftKey)) return;
      e.preventDefault();
      hooks.post({ type: 'setlist-layout:nudge', key: e.key, shift: e.shiftKey, alt: e.altKey, target: selected });
    }

    function enable(msg) {
      active = true;
      document.documentElement.classList.add('pls-on');
      ensureUi();
      // 沒有歌單資料時，只在這個預覽裡畫示範資料，讓使用者有東西可以排。
      if (!hooks.hasData() && msg.demo && typeof msg.demo === 'object') {
        hooks.showDemo(msg.demo);
        demoShown = true;
      }
      render(currentRect());
      startLoop();
    }

    function disable() {
      active = false;
      if (drag) onPointerEnd();
      drag = null;
      hold = null;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      document.documentElement.classList.remove('pls-on');
      removeUi();
      selected = 'panel';
      if (demoShown) { demoShown = false; hooks.restoreData(); }
    }

    function panelFields(r) {
      return { panelX: r.x, panelY: r.y, panelW: r.w, panelH: r.h };
    }
    function blockFields(b) {
      return { blockNowX: b.nx, blockNowY: b.ny, blockListX: b.lx, blockListY: b.ly, blockLink: b.link };
    }
    function stateFields() {
      const s = hooks.getStyle() || {};
      const out = {};
      STATE_KEYS.forEach((k) => { out[k] = s[k]; });
      return out;
    }

    return {
      set(msg) {
        if (Number.isFinite(msg.scale) && msg.scale > 0) scale = msg.scale;
        if (msg.labels && typeof msg.labels === 'object') {
          labels = { now: String(msg.labels.now || ''), list: String(msg.labels.list || '') };
        }
        if (msg.on && !active) enable(msg);
        else if (!msg.on && active) disable();
        else if (active) render(drag && !drag.block ? drag.current : currentRect());
      },
      // 拖動中：收到的設定先不套用，伺服器來的最後一份放開時補套。剛放開時：伺服器回彈的舊值改成放開的值。
      // 其他時候（含面板復原、方向鍵送出的新值）照常套用，並更新外框。
      filterIncoming(style) {
        if (!active || !style || typeof style !== 'object') return style;
        if (drag) { drag.pending = style; return null; }
        let out = style;
        if (hold) {
          const same = STATE_KEYS.every((k) => hold.fields[k] === undefined || style[k] === hold.fields[k]);
          if (!same && performance.now() <= hold.until) out = { ...style, ...hold.fields };
          else hold = null;
        }
        requestAnimationFrame(() => { if (active && !drag) render(currentRect()); });
        return out;
      },
      // 面板送來新值（方向鍵、復原、重設、連動開關）時立刻在本地套用，不等伺服器回彈。
      applyState(msg) {
        if (!active || drag) return;
        hold = null;
        if (msg.rect) hooks.applyPanel(msg.rect);
        if (msg.blocks) hooks.applyBlocks(msg.blocks);
        if (msg.select && ['panel', 'now', 'list'].includes(msg.select)) select(msg.select);
        render(currentRect());
      },
      isActive: () => active,
    };
  }

  window.PreviewLayoutSetlist = Object.freeze({ attach });
})();
