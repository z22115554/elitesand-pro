/**
 * 排版模式：預覽頁（/display?preview=1）裡的拖動層
 *
 * 只有面板預覽 iframe 收到父視窗的 'lyric-layout:set' 時，display.js 才會動態載入這支；
 * 給 OBS 的 /display 不會載入，也就沒有任何外框或事件監聽。
 *
 * 為什麼事件在 iframe 裡接：預覽 iframe 用真實的 1920×1080 渲染再整個縮小，iframe 裡的
 * 指標座標本來就是輸出像素，歌詞方框也只有這裡量得到，拖動時本地改 CSS 變數最即時。
 * 面板只負責「狀態」：位移值、滑桿、送 OBS、存檔、復原紀錄。這裡把結果用 postMessage 回報給父視窗。
 */
(function () {
  'use strict';

  const L = window.PreviewLayout;
  if (!L) return;

  // 量歌詞方框時要排除的元素：連線橫幅、節拍器、進度條不是「歌詞」，拖動層自己也不能算進去。
  const EXCLUDE = '#connection-banner, #intro-metronome, #obs-progress-bar, [data-layout-ui]';
  // 方框外圍多算一圈可按的範圍：預覽縮小後細字很難精準按到。
  const HIT_PAD = 28;
  const MEASURE_EVERY_MS = 120;
  // 放開後一小段時間內，伺服器回彈的舊位移（拖動中途送出的）不套用，避免畫面倒退一下。
  const ECHO_HOLD_MS = 800;
  const IS_MAC = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');

  const STYLE = `
html.pl-on, html.pl-on * { -webkit-user-select: none !important; user-select: none !important; }
.pl-layer { position: fixed; inset: 0; z-index: 2147483000; touch-action: none; --pl-u: 4; }
.pl-box { position: absolute; box-sizing: border-box; border: calc(1.5px * var(--pl-u)) dashed rgba(233, 185, 73, 0.95);
  background: rgba(233, 185, 73, 0.07); border-radius: calc(3px * var(--pl-u)); cursor: grab;
  box-shadow: 0 0 0 calc(1px * var(--pl-u)) rgba(0, 0, 0, 0.45); }
.pl-layer.is-dragging .pl-box { cursor: grabbing; border-style: solid; background: rgba(233, 185, 73, 0.12); }
.pl-chip { position: absolute; left: calc(-1.5px * var(--pl-u)); bottom: 100%; margin-bottom: calc(4px * var(--pl-u));
  padding: calc(2px * var(--pl-u)) calc(7px * var(--pl-u)); border-radius: calc(3px * var(--pl-u));
  background: #E9B949; color: #151309; white-space: nowrap; pointer-events: none;
  font: 600 calc(11px * var(--pl-u)) / 1.35 'IBM Plex Sans', 'Noto Sans TC', system-ui, sans-serif; }
.pl-box.is-near-top .pl-chip { bottom: auto; top: 100%; margin: calc(4px * var(--pl-u)) 0 0; }
.pl-guide { position: absolute; pointer-events: none; background: #E9B949; opacity: 0.9; }
.pl-guide[data-axis="x"] { top: 0; bottom: 0; width: calc(1px * var(--pl-u)); }
.pl-guide[data-axis="y"] { left: 0; right: 0; height: calc(1px * var(--pl-u)); }
.pl-guide[data-kind="third"] { opacity: 0.6; }
.pl-zone { position: absolute; box-sizing: border-box; cursor: move;
  border: calc(1.5px * var(--pl-u)) dotted rgba(143, 203, 155, 0.95); background: rgba(143, 203, 155, 0.06); }
.pl-zone.is-selected { border-style: solid; border-width: calc(2.5px * var(--pl-u)); background: rgba(143, 203, 155, 0.12); }
.pl-zone .pl-chip { left: calc(8px * var(--pl-u)); top: calc(8px * var(--pl-u)); bottom: auto; margin: 0; background: #8FCB9B; color: #10200f; }
.pl-zone.is-selected .pl-chip { outline: calc(1.5px * var(--pl-u)) solid #10200f; }
.pl-handle { position: absolute; width: calc(12px * var(--pl-u)); height: calc(12px * var(--pl-u)); box-sizing: border-box;
  background: #E9B949; z-index: 2; border: calc(1.5px * var(--pl-u)) solid #151309; border-radius: calc(2px * var(--pl-u)); }
.pl-handle::after { content: ''; position: absolute; inset: calc(-4px * var(--pl-u)); }
.pl-handle[data-handle="nw"], .pl-handle[data-handle="se"] { cursor: nwse-resize; }
.pl-handle[data-handle="ne"], .pl-handle[data-handle="sw"] { cursor: nesw-resize; }
.pl-handle[data-handle="n"], .pl-handle[data-handle="s"] { cursor: ns-resize; }
.pl-handle[data-handle="e"], .pl-handle[data-handle="w"] { cursor: ew-resize; }
.pl-box.is-selected { border-width: calc(2.5px * var(--pl-u)); }
`;
  // 文字PV 的「角色區域」框（主播角色站的位置，給部件的 env.avatar）：跟歌單排版模式的區塊同一套樣子——
  // 綠色點線＋左上角名稱標籤（同歌單面板框）＋八個黃色把手。設定是千分比（jizuraAvatarX/Y/W/H），拖動時換算成輸出像素。
  const HANDLE_POS = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  const ZONE_KEYS = ['jizuraAvatarX', 'jizuraAvatarY', 'jizuraAvatarW', 'jizuraAvatarH'];
  const ZONE_DEFAULT = { x: 330, y: 200, w: 340, h: 800 };
  const ZONE_MIN = 50; // 千分比

  function attach(hooks) {
    let active = false;
    let scale = 0.25;
    let labels = { hint: '', approx: '', zone: '' };
    let zoneEl = null;
    let zoneChipEl = null;
    let zdrag = null;
    let zhold = null;
    let selected = 'lyrics';
    let layer = null;
    let boxEl = null;
    let chipEl = null;
    let styleEl = null;
    let guideEls = [];
    let measured = null;
    let lastMeasureAt = 0;
    let rafId = 0;
    let drag = null;
    let hold = null;
    let sampleShown = false;

    function frameSize() {
      return { width: window.innerWidth || L.OUTPUT_W, height: window.innerHeight || L.OUTPUT_H };
    }

    function currentOffset() {
      const s = hooks.getSettings() || {};
      return { x: Number.isFinite(s.offsetX) ? s.offsetX : 0, y: Number.isFinite(s.offsetY) ? s.offsetY : 0 };
    }

    // 行容器：字往上找到的第一個區塊層級元素。整行是否看得見看它（淡出的舊行整行透明），
    // 個別字透明只代表「還沒輪到」，仍算在範圍裡。
    function lineOf(el, root) {
      for (let node = el; node && node !== root; node = node.parentElement) {
        const display = getComputedStyle(node).display;
        if (!display.startsWith('inline') && display !== 'contents') return node;
      }
      return root;
    }

    function lineVisible(line) {
      if (typeof line.checkVisibility === 'function') return line.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      return line.getClientRects().length > 0;
    }

    // 歌詞方框＝所有看得見的行「整行排完」的範圍（計算在 PreviewLayout.unionLineBoxes）。
    // 不同模板的 DOM 結構差很多，從文字節點往上找行容器最通用；畫在 canvas 上的模板量不到字，
    // 退回以畫面中心加位移的概略方框。
    function measureTextBox() {
      const root = hooks.root();
      if (!root) return null;
      const lines = new Map();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const el = node.parentElement;
          if (!el || el.closest(EXCLUDE)) return NodeFilter.FILTER_REJECT;
          // display:none／visibility:hidden 的字不算（那是真的不顯示，不是還沒輪到）
          if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true })) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const line = lineOf(node.parentElement, root);
        let entry = lines.get(line);
        if (!entry) {
          entry = { visible: lineVisible(line), line: line.getBoundingClientRect(), chars: [] };
          lines.set(line, entry);
        }
        if (!entry.visible) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) entry.chars.push(r);
      }
      const box = L.unionLineBoxes([...lines.values()].filter((e) => e.visible));
      return box ? { ...box, approx: false } : null;
    }

    function approxBox() {
      const f = frameSize();
      const o = currentOffset();
      const w = f.width / 2; const h = f.height / 4.5;
      return { left: (f.width - w) / 2 + o.x, top: (f.height - h) / 2 + o.y, width: w, height: h, approx: true };
    }

    function measure() {
      lastMeasureAt = performance.now();
      measured = measureTextBox() || (hooks.hasCanvasLyrics() ? approxBox() : null);
      return measured;
    }

    function ensureUi() {
      if (layer) return;
      styleEl = document.createElement('style');
      styleEl.dataset.layoutUi = '1';
      styleEl.textContent = STYLE;
      document.head.appendChild(styleEl);
      layer = document.createElement('div');
      layer.className = 'pl-layer';
      layer.dataset.layoutUi = '1';
      boxEl = document.createElement('div');
      boxEl.className = 'pl-box';
      chipEl = document.createElement('div');
      chipEl.className = 'pl-chip';
      boxEl.appendChild(chipEl);
      zoneEl = document.createElement('div');
      zoneEl.className = 'pl-zone';
      zoneEl.hidden = true;
      zoneChipEl = document.createElement('div');
      zoneChipEl.className = 'pl-chip';
      zoneEl.appendChild(zoneChipEl);
      for (const h of L.RECT_HANDLES) {
        const el = document.createElement('div');
        el.className = 'pl-handle';
        el.dataset.handle = h;
        el.style.left = `${HANDLE_POS[h][0] * 100}%`;
        el.style.top = `${HANDLE_POS[h][1] * 100}%`;
        el.style.transform = `translate(${-HANDLE_POS[h][0] * 100}%, ${-HANDLE_POS[h][1] * 100}%)`;
        zoneEl.appendChild(el);
      }
      layer.appendChild(zoneEl);
      layer.appendChild(boxEl);
      document.body.appendChild(layer);
      layer.addEventListener('pointerdown', onPointerDown);
      layer.addEventListener('pointermove', onPointerMove);
      layer.addEventListener('pointerup', onPointerEnd);
      layer.addEventListener('pointercancel', onPointerEnd);
      layer.addEventListener('lostpointercapture', onPointerEnd);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onAltChange, true);
    }

    function removeUi() {
      if (!layer) return;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onAltChange, true);
      layer.remove();
      if (styleEl) styleEl.remove();
      layer = null; boxEl = null; chipEl = null; styleEl = null; guideEls = []; zoneEl = null; zoneChipEl = null;
    }

    function renderBox(box, offset) {
      if (!boxEl) return;
      layer.style.setProperty('--pl-u', String(1 / Math.max(0.05, scale)));
      if (!box) { boxEl.hidden = true; return; }
      boxEl.hidden = false;
      boxEl.style.left = `${box.left}px`;
      boxEl.style.top = `${box.top}px`;
      boxEl.style.width = `${box.width}px`;
      boxEl.style.height = `${box.height}px`;
      boxEl.classList.toggle('is-near-top', box.top < 60 / Math.max(0.05, scale));
      chipEl.textContent = drag
        ? `X ${offset.x} · Y ${offset.y}`
        : (box.approx && labels.approx ? labels.approx : labels.hint);
    }

    function renderGuides(guides) {
      guideEls.forEach((el) => el.remove());
      guideEls = (guides || []).map((g) => {
        const el = document.createElement('div');
        el.className = 'pl-guide';
        el.dataset.axis = g.axis;
        el.dataset.kind = g.kind;
        if (g.axis === 'x') el.style.left = `${g.at}px`; else el.style.top = `${g.at}px`;
        layer.appendChild(el);
        return el;
      });
    }

    function shiftedBox(box, offset) {
      if (!box || !drag) return box;
      return { ...box, left: box.left + offset.x - drag.start.x, top: box.top + offset.y - drag.start.y };
    }

    // ─── 角色區域（只有文字PV）───
    function zoneOn() { const s = hooks.getSettings() || {}; return s.template === 'jizura' && typeof hooks.applyZone === 'function'; }
    function zoneMille() {
      const s = hooks.getSettings() || {};
      const n = (k, d) => (Number.isFinite(s[k]) ? s[k] : d);
      return { x: n('jizuraAvatarX', ZONE_DEFAULT.x), y: n('jizuraAvatarY', ZONE_DEFAULT.y), w: n('jizuraAvatarW', ZONE_DEFAULT.w), h: n('jizuraAvatarH', ZONE_DEFAULT.h) };
    }
    function milleToRect(z) { const f = frameSize(); return { x: z.x * f.width / 1000, y: z.y * f.height / 1000, w: z.w * f.width / 1000, h: z.h * f.height / 1000 }; }
    function rectToMille(r) {
      const f = frameSize();
      const w = Math.max(ZONE_MIN, Math.min(1000, Math.round(r.w * 1000 / f.width)));
      const h = Math.max(ZONE_MIN, Math.min(1000, Math.round(r.h * 1000 / f.height)));
      return { x: Math.max(0, Math.min(1000 - w, Math.round(r.x * 1000 / f.width))), y: Math.max(0, Math.min(1000 - h, Math.round(r.y * 1000 / f.height))), w, h };
    }
    function zoneMinPx() { const f = frameSize(); return { w: f.width * ZONE_MIN / 1000, h: f.height * ZONE_MIN / 1000 }; }
    // 角色區域整個框都要在畫面內（設定是千分比，超出就會被夾回來）
    function clampInside(r) {
      const f = frameSize();
      const w = Math.min(f.width, r.w), h = Math.min(f.height, r.h);
      return { x: Math.max(0, Math.min(f.width - w, r.x)), y: Math.max(0, Math.min(f.height - h, r.y)), w, h };
    }
    function renderZone(z) {
      if (!zoneEl) return;
      if (!zoneOn()) { zoneEl.hidden = true; return; }
      const r = milleToRect(z || zoneMille());
      zoneEl.hidden = false;
      zoneEl.style.left = `${r.x}px`; zoneEl.style.top = `${r.y}px`;
      zoneEl.style.width = `${r.w}px`; zoneEl.style.height = `${r.h}px`;
      zoneEl.classList.toggle('is-selected', selected === 'zone');
      if (boxEl) boxEl.classList.toggle('is-selected', selected === 'lyrics' && zoneOn());
      const m = z || zoneMille();
      zoneChipEl.textContent = zdrag ? `${labels.zone} · ${(m.w / 10).toFixed(1)}% × ${(m.h / 10).toFixed(1)}%` : labels.zone;
    }
    function resolveZone(d) {
      const common = { start: d.start, delta: d.delta, frame: frameSize(), snap: !d.altKey, threshold: L.snapThreshold(scale) };
      const r = d.handle ? L.resizeRect({ ...common, handle: d.handle, keepRatio: d.shiftKey, min: zoneMinPx() }) : L.moveRect(common);
      return { rect: clampInside(r.rect), guides: r.guides };
    }
    function zoneTick() {
      if (!zdrag || !zdrag.dirty) return;
      zdrag.dirty = false;
      const r = resolveZone(zdrag);
      const m = rectToMille(r.rect);
      const changed = ['x', 'y', 'w', 'h'].some((k) => m[k] !== zdrag.current[k]);
      zdrag.current = m;
      if (changed) {
        hooks.applyZone(m);
        hooks.post({ type: 'lyric-layout:zone', phase: 'move', ...m });
      }
      renderGuides(r.guides);
      renderZone(m);
    }

    function tick() {
      rafId = 0;
      if (!active) return;
      if (zdrag) zoneTick();
      else if (drag) {
        if (drag.dirty) {
          drag.dirty = false;
          const r = L.resolveDrag({
            start: drag.start, box: drag.box, delta: drag.delta, frame: frameSize(),
            snap: !drag.altKey, threshold: L.snapThreshold(scale),
          });
          const changed = r.x !== drag.current.x || r.y !== drag.current.y;
          drag.current = { x: r.x, y: r.y };
          if (changed) {
            hooks.applyOffset(r.x, r.y);
            hooks.post({ type: 'lyric-layout:drag', phase: 'move', x: r.x, y: r.y });
          }
          renderGuides(r.guides);
          renderBox(shiftedBox(drag.box, drag.current), drag.current);
        }
        // 拖動中內容也可能換行、換句：定期重量，換算回「開始拖時的位置」再給吸附用。
        // 位移只由指標移動量決定，所以重量方框不會讓歌詞跳離抓取點。
        if (performance.now() - lastMeasureAt > MEASURE_EVERY_MS) {
          const now = measure();
          if (now) {
            drag.box = { ...now, left: now.left - (drag.current.x - drag.start.x), top: now.top - (drag.current.y - drag.start.y) };
            renderBox(now, drag.current);
          }
        }
      } else if (performance.now() - lastMeasureAt > MEASURE_EVERY_MS) {
        renderBox(measure(), currentOffset());
        renderZone();
      }
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() { if (!rafId) rafId = requestAnimationFrame(tick); }

    function hitBox(x, y) {
      const box = measured;
      if (!box) return false;
      return x >= box.left - HIT_PAD && x <= box.left + box.width + HIT_PAD
        && y >= box.top - HIT_PAD && y <= box.top + box.height + HIT_PAD;
    }

    function onPointerDown(e) {
      // 排版模式下整個預覽都不能選字、不能點到底下的元素；不管有沒有按到方框都吃掉這個事件。
      e.preventDefault();
      // 擋掉預設動作後瀏覽器不一定會把焦點移進 iframe；方向鍵微調要靠焦點在這裡，自己拿。
      try { window.focus(); } catch (_) { /* 拿不到焦點時仍可用面板上的按鈕操作 */ }
      if (drag || zdrag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      measure();
      // 先看角色區域的把手，再看歌詞（重疊時歌詞優先，跟以前一樣），最後才是角色區域的框內
      const t = e.target;
      const handleEl = zoneOn() && t && t.closest ? t.closest('.pl-handle') : null;
      const inZone = zoneOn() && zoneEl && !zoneEl.hidden && (() => { const r = milleToRect(zoneMille()); return e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h; })();
      if (handleEl || (!hitBox(e.clientX, e.clientY) && inZone)) { startZoneDrag(e, handleEl ? handleEl.dataset.handle : null); return; }
      if (!hitBox(e.clientX, e.clientY)) return;
      selected = 'lyrics';
      renderZone();
      try { layer.setPointerCapture(e.pointerId); } catch (_) { /* 舊版 WebView 沒有也能拖，只是指標離開預覽會斷 */ }
      const start = currentOffset();
      drag = {
        pointerId: e.pointerId, origin: { x: e.clientX, y: e.clientY }, start, current: { ...start },
        delta: { x: 0, y: 0 }, box: measured, altKey: e.altKey, dirty: false, pending: null,
      };
      hold = null;
      layer.classList.add('is-dragging');
      hooks.post({ type: 'lyric-layout:drag', phase: 'start', x: start.x, y: start.y });
      renderBox(measured, start);
    }

    function startZoneDrag(e, handle) {
      try { layer.setPointerCapture(e.pointerId); } catch (_) { /* 舊版 WebView 沒有也能拖 */ }
      const start = zoneMille();
      selected = 'zone';
      zdrag = { pointerId: e.pointerId, origin: { x: e.clientX, y: e.clientY }, handle, start: milleToRect(start), before: start, current: start,
        delta: { x: 0, y: 0 }, altKey: e.altKey, shiftKey: e.shiftKey, dirty: false };
      zhold = null;
      layer.classList.add('is-dragging');
      hooks.post({ type: 'lyric-layout:zone', phase: 'start', ...start });
      renderZone(start);
    }
    function endZoneDrag(e) {
      if (!zdrag || (e && e.pointerId !== undefined && e.pointerId !== zdrag.pointerId)) return;
      if (zdrag.dirty) zoneTick();
      const finished = zdrag;
      zdrag = null;
      try { if (layer && layer.hasPointerCapture(finished.pointerId)) layer.releasePointerCapture(finished.pointerId); } catch (_) { /* 已經釋放 */ }
      if (layer) layer.classList.remove('is-dragging');
      renderGuides([]);
      const s = hooks.getSettings() || {};
      zhold = { ...finished.current, template: s.template, until: performance.now() + ECHO_HOLD_MS };
      hooks.post({ type: 'lyric-layout:zone', phase: 'end', ...finished.current });
      renderZone();
    }

    function onPointerMove(e) {
      if (zdrag && e.pointerId === zdrag.pointerId) {
        e.preventDefault();
        zdrag.delta = { x: e.clientX - zdrag.origin.x, y: e.clientY - zdrag.origin.y };
        zdrag.altKey = e.altKey; zdrag.shiftKey = e.shiftKey; zdrag.dirty = true;
        startLoop();
        return;
      }
      if (!drag || e.pointerId !== drag.pointerId) return;
      e.preventDefault();
      drag.delta = { x: e.clientX - drag.origin.x, y: e.clientY - drag.origin.y };
      drag.altKey = e.altKey;
      drag.dirty = true;
      startLoop();
    }

    function onPointerEnd(e) {
      if (zdrag) { endZoneDrag(e); return; }
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
      const finished = drag;
      // 放開前最後一次移動可能還沒等到下一格，先算完再收尾，放開的位置才會跟游標一致。
      if (finished.dirty) {
        const r = L.resolveDrag({
          start: finished.start, box: finished.box, delta: finished.delta, frame: frameSize(),
          snap: !finished.altKey, threshold: L.snapThreshold(scale),
        });
        finished.current = { x: r.x, y: r.y };
        hooks.applyOffset(r.x, r.y);
      }
      drag = null;
      if (finished.pending) {
        const latest = { ...finished.pending, offsetX: finished.current.x, offsetY: finished.current.y };
        if (!sameSettings(latest, hooks.getSettings())) hooks.applySettings(latest);
      }
      try { if (layer && layer.hasPointerCapture(finished.pointerId)) layer.releasePointerCapture(finished.pointerId); } catch (_) { /* 已經釋放 */ }
      if (layer) layer.classList.remove('is-dragging');
      renderGuides([]);
      const s = hooks.getSettings() || {};
      hold = { ...finished.current, template: s.template, until: performance.now() + ECHO_HOLD_MS };
      hooks.post({ type: 'lyric-layout:drag', phase: 'end', x: finished.current.x, y: finished.current.y });
      renderBox(measure(), finished.current);
    }

    function onAltChange(e) {
      if (zdrag && (e.key === 'Alt' || e.key === 'Shift')) { zdrag[e.key === 'Alt' ? 'altKey' : 'shiftKey'] = e.type === 'keydown'; zdrag.dirty = true; startLoop(); return; }
      if (!drag || e.key !== 'Alt') return;
      drag.altKey = e.type === 'keydown';
      drag.dirty = true;
      startLoop();
    }

    function onKeyDown(e) {
      if (e.key === 'Alt' || (zdrag && e.key === 'Shift')) { onAltChange(e); return; }
      if (e.isComposing) return;
      const action = L.historyAction(e, IS_MAC);
      if (action) {
        e.preventDefault();
        if (!e.repeat || action === 'undo' || action === 'redo') hooks.post({ type: 'lyric-layout:history', action });
        return;
      }
      if (drag || zdrag || e.ctrlKey || e.metaKey) return;
      if (!L.nudge({ x: 0, y: 0 }, e.key, e.shiftKey)) return;
      // 選了角色區域：方向鍵移動它（Alt＋方向鍵＝調大小，同歌單排版模式）；否則照舊微調歌詞
      if (selected === 'zone' && zoneOn()) { e.preventDefault(); hooks.post({ type: 'lyric-layout:nudge', target: 'zone', key: e.key, shift: e.shiftKey, alt: e.altKey }); return; }
      if (e.altKey) return;
      e.preventDefault();
      hooks.post({ type: 'lyric-layout:nudge', key: e.key, shift: e.shiftKey });
    }

    function enable() {
      active = true;
      document.documentElement.classList.add('pl-on');
      ensureUi();
      // 沒有歌在播、畫面上也沒有歌詞時放示範歌詞，讓主播有東西可以拖。正在唱的歌詞不換掉。
      if (!measureTextBox() && !hooks.isPlaying()) {
        hooks.showSample();
        sampleShown = true;
      }
      hooks.post({ type: 'lyric-layout:ready', sample: sampleShown });
      measure();
      renderBox(measured, currentOffset());
      renderZone();
      startLoop();
    }

    function disable() {
      active = false;
      if (drag || zdrag) onPointerEnd();
      drag = null;
      zdrag = null;
      hold = null;
      zhold = null;
      selected = 'lyrics';
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      document.documentElement.classList.remove('pl-on');
      removeUi();
    }

    return {
      set(msg) {
        if (Number.isFinite(msg.scale) && msg.scale > 0) scale = msg.scale;
        if (msg.labels && typeof msg.labels === 'object') {
          labels = { hint: String(msg.labels.hint || ''), approx: String(msg.labels.approx || ''), zone: String(msg.labels.zone || '') };
        }
        if (msg.on && !active) enable();
        else if (!msg.on && active) disable();
        else if (active) { renderBox(measured, drag ? drag.current : currentOffset()); renderZone(zdrag ? zdrag.current : null); }
      },
      // 拖動中與剛放開時以本地位置為準（細節見 filterOffsets），其他設定照常套用。
      filterIncoming(s, source) {
        if (!active || !s || typeof s !== 'object') return s;
        const out = filterOffsets(s, source);
        // 跟目前畫面完全一樣的設定（伺服器回彈、面板轉送）不再套一次：display.js 收到位移沒變的設定會
        // 整個重建歌詞，排版時一拖一放就會讓進場動畫重播。
        return out && sameSettings(out, hooks.getSettings()) ? null : out;
      },
      refresh() { if (active && !drag) renderBox(measure(), currentOffset()); if (active && !zdrag) renderZone(); },
      isActive: () => active,
    };

    // 角色區域：同歌詞位移的道理——拖動中先不套用伺服器的設定，剛放開時伺服器回彈的舊框不採用
    function filterZone(s, source) {
      if (zdrag) return null;
      if (zhold && source !== 'socket' && ZONE_KEYS.some((k, i) => s[k] !== zhold[['x', 'y', 'w', 'h'][i]])) zhold = null;
      if (zhold && source === 'socket' && s.template === zhold.template) {
        if (performance.now() <= zhold.until) return { ...s, jizuraAvatarX: zhold.x, jizuraAvatarY: zhold.y, jizuraAvatarW: zhold.w, jizuraAvatarH: zhold.h };
        zhold = null;
      }
      return s;
    }
    function filterOffsets(s0, source) {
      const s = filterZone(s0, source);
      if (!s) return null;
      // 拖動中一律先不套用（位置以本地為準，其他設定這時也不會有人在改）；伺服器來的最後一份留著，
      // 放開時補套，以免漏掉遙控器等其他地方剛好改的設定。面板那份只是伺服器回彈的轉送，不必留。
      if (drag) { if (source === 'socket') drag.pending = s; return null; }
      // 面板送來跟放開位置不同的值＝使用者又做了新的調整（方向鍵、復原、滑桿），以面板為準。
      if (hold && source !== 'socket' && (s.offsetX !== hold.x || s.offsetY !== hold.y)) hold = null;
      if (hold && source === 'socket' && s.template === hold.template) {
        if (performance.now() <= hold.until && (s.offsetX !== hold.x || s.offsetY !== hold.y)) {
          return { ...s, offsetX: hold.x, offsetY: hold.y };
        }
        hold = null;
      }
      return s;
    }
  }

  // 模板快照與預設清單是整包物件、每次都是新的參照，display.js 本來就不拿它們判斷要不要重建。
  const IGNORED_KEYS = ['lyricTemplateSettings', 'lyricPresets'];
  function sameSettings(a, b) {
    if (!a || !b) return false;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (IGNORED_KEYS.includes(key) || a[key] === b[key]) continue;
      if (typeof a[key] !== 'object' || typeof b[key] !== 'object' || JSON.stringify(a[key]) !== JSON.stringify(b[key])) return false;
    }
    return true;
  }

  window.PreviewLayoutFrame = Object.freeze({ attach });
})();
