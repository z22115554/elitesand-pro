/**
 * 排版模式的純計算（面板與預覽 iframe 共用，也能在 Node 裡單獨測試）
 *
 * 這裡只放「不碰 DOM」的函式：吸附、安全邊界、方向鍵微調、復原堆疊、縮放換算。
 * 拖動的事件處理分在 preview-layout-frame.js（預覽頁內）與 preview-layout-panel.js（面板）。
 * 歌單之後要做拖動時也用這一份，所以函式只認「方框＋位移」，不認得歌詞的欄位名稱。
 *
 * 座標一律是輸出像素（OBS 畫布 1920×1080 為基準）。預覽 iframe 本身就是用這個解析度渲染再整個縮小，
 * 所以 iframe 裡的指標座標已經是輸出像素；只有在面板層量到的螢幕像素才需要用縮放比例換算。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PreviewLayout = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OUTPUT_W = 1920;
  const OUTPUT_H = 1080;
  // 跟 lyric-template-defaults.js 的 MAX_OFFSET 同值：伺服器與滑桿都夾在這個範圍，拖動不能超過，
  // 否則放開後存檔會被夾回去、畫面突然跳一下。
  const MAX_OFFSET = 1080;
  // 吸附距離用「螢幕像素」想才直覺：預覽縮得越小，同樣幾個螢幕像素代表越多輸出像素。
  const SNAP_SCREEN_PX = 8;
  // 至少留這麼多輸出像素在畫面內，避免歌詞被拖到完全看不見、主播找不回來。
  const MIN_VISIBLE = 80;

  function finite(n, fallback = 0) {
    const v = Number(n);
    return Number.isFinite(v) ? v : fallback;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  // 面板量到的螢幕位移 → 輸出像素。scale 是 preview-scale.js 算出的「預覽寬 / 1920」。
  function screenToOutput(delta, scale) {
    const s = finite(scale, 0);
    return s > 0 ? finite(delta) / s : finite(delta);
  }

  function outputToScreen(value, scale) {
    const s = finite(scale, 0);
    return s > 0 ? finite(value) * s : finite(value);
  }

  // 吸附距離換成輸出像素；縮放比例異常時退回 1:1，至少還有 8px 的吸附。
  function snapThreshold(scale, screenPx = SNAP_SCREEN_PX) {
    return Math.max(1, screenToOutput(screenPx, scale));
  }

  // 參考線：畫面中線與三分線。中線排在前面，距離一樣時優先吸中線。
  function guideLines(frame) {
    const w = finite(frame && frame.width, OUTPUT_W);
    const h = finite(frame && frame.height, OUTPUT_H);
    return {
      x: [{ at: w / 2, kind: 'center' }, { at: w / 3, kind: 'third' }, { at: (w * 2) / 3, kind: 'third' }],
      y: [{ at: h / 2, kind: 'center' }, { at: h / 3, kind: 'third' }, { at: (h * 2) / 3, kind: 'third' }],
    };
  }

  function nearestLine(center, lines, threshold) {
    let best = null;
    for (const line of lines) {
      const dist = Math.abs(center - line.at);
      if (dist <= threshold && (!best || dist < best.dist)) best = { ...line, dist };
    }
    return best;
  }

  /**
   * 拖動中的位置計算。
   * - start：開始拖動時的位移 {x, y}；box：開始拖動時量到的區塊（輸出像素，left/top/width/height）
   * - delta：指標從按下到現在移動的輸出像素 {x, y}
   * - snap：false 時不吸附（按住 Alt）；threshold：吸附距離（輸出像素）
   * 回傳最終位移與要顯示的參考線。區塊尺寸在拖動中視為不變，只平移。
   */
  function resolveDrag(opts) {
    const o = opts || {};
    const frame = o.frame || { width: OUTPUT_W, height: OUTPUT_H };
    const start = { x: finite(o.start && o.start.x), y: finite(o.start && o.start.y) };
    const box = normalizeBox(o.box);
    let x = start.x + finite(o.delta && o.delta.x);
    let y = start.y + finite(o.delta && o.delta.y);
    const guides = [];
    if (o.snap !== false && box) {
      const threshold = finite(o.threshold, SNAP_SCREEN_PX);
      const lines = guideLines(frame);
      const cx = box.left + box.width / 2 + (x - start.x);
      const cy = box.top + box.height / 2 + (y - start.y);
      const hitX = nearestLine(cx, lines.x, threshold);
      const hitY = nearestLine(cy, lines.y, threshold);
      if (hitX) { x += hitX.at - cx; guides.push({ axis: 'x', at: hitX.at, kind: hitX.kind }); }
      if (hitY) { y += hitY.at - cy; guides.push({ axis: 'y', at: hitY.at, kind: hitY.kind }); }
    }
    const kept = keepVisible({ x, y }, { start, box, frame, minVisible: o.minVisible });
    // 被安全邊界推回來的那一軸，吸附參考線已經不準了，不要再畫出來誤導。
    const shownGuides = guides.filter((g) => (g.axis === 'x' ? kept.x === Math.round(x) : kept.y === Math.round(y)));
    return { x: kept.x, y: kept.y, guides: shownGuides };
  }

  function normalizeBox(box) {
    if (!box) return null;
    const width = finite(box.width);
    const height = finite(box.height);
    if (!(width > 0) || !(height > 0)) return null;
    return { left: finite(box.left), top: finite(box.top), width, height };
  }

  /**
   * 安全邊界：區塊每一軸至少留 min(minVisible, 區塊尺寸) 在畫面內，並夾在 ±MAX_OFFSET。
   * 沒有方框（量不到歌詞）時只做 ±MAX_OFFSET 的夾值。回傳整數像素。
   */
  function keepVisible(offset, opts) {
    const o = opts || {};
    const frame = o.frame || { width: OUTPUT_W, height: OUTPUT_H };
    const start = { x: finite(o.start && o.start.x), y: finite(o.start && o.start.y) };
    const box = normalizeBox(o.box);
    let x = finite(offset && offset.x);
    let y = finite(offset && offset.y);
    if (box) {
      const minVisible = Math.max(0, finite(o.minVisible, MIN_VISIBLE));
      const keepW = Math.min(minVisible, box.width);
      const keepH = Math.min(minVisible, box.height);
      const fw = finite(frame.width, OUTPUT_W);
      const fh = finite(frame.height, OUTPUT_H);
      // 區塊左緣 = box.left + (x - start.x)；要讓 [左緣, 左緣+寬] 跟 [0, fw] 重疊至少 keepW。
      const minX = start.x + (keepW - box.width) - box.left;
      const maxX = start.x + (fw - keepW) - box.left;
      const minY = start.y + (keepH - box.height) - box.top;
      const maxY = start.y + (fh - keepH) - box.top;
      if (minX <= maxX) x = clamp(x, minX, maxX);
      if (minY <= maxY) y = clamp(y, minY, maxY);
    }
    return {
      x: Math.round(clamp(x, -MAX_OFFSET, MAX_OFFSET)),
      y: Math.round(clamp(y, -MAX_OFFSET, MAX_OFFSET)),
    };
  }

  /**
   * 歌詞區塊的「最終排版範圍」：每一行給 {line: 行容器的方框, chars: 這行所有字的方框}。
   * - 逐字出現的模板，還沒出現的字其實已經排在 DOM 裡（只是透明），所以呼叫端要把透明的字也算進來；
   *   水平範圍取所有字的聯集＝整行排完的寬度，不會隨著字一個個冒出來而變寬。
   * - 進場動畫常讓單字上下彈跳；行容器高度合理（不超過字高 3 倍）時，垂直範圍以行容器的中線為準
   *   （高度取行高與字高較大者），外框才不會跟著跳。行容器是整塊大畫布之類的（太高）就退回字的範圍。
   * 回傳 {left, top, width, height} 或 null（沒有任何字）。
   */
  function unionLineBoxes(lines) {
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    for (const item of lines || []) {
      const chars = (item && item.chars || []).filter((r) => r && r.width > 0 && r.height > 0);
      if (!chars.length) continue;
      let cl = Infinity; let ct = Infinity; let cr = -Infinity; let cb = -Infinity; let maxH = 0;
      for (const r of chars) {
        cl = Math.min(cl, r.left); cr = Math.max(cr, r.left + r.width);
        ct = Math.min(ct, r.top); cb = Math.max(cb, r.top + r.height);
        maxH = Math.max(maxH, r.height);
      }
      const line = item.line;
      if (line && line.height > 0 && line.height <= maxH * 3) {
        // 字框常比行高高一點（行高 < 字型高度），以行的中線為準、取兩者較高的那個，字才不會凸出框外。
        const mid = line.top + line.height / 2;
        // 再多留字高的 6%：有些模板的字形（描邊、陰影、較大的下伸部）會略超出字框。
        const half = Math.max(line.height, maxH) / 2 + maxH * 0.06;
        ct = mid - half; cb = mid + half;
      }
      // 水平也左右各留字高的 6%：逐字進場時最後一個字會先放大一點才落定（classic 實測約超出 3.6px），
      // 兩側對稱加，外框中心不變，吸附位置不會因此偏移。
      const padX = maxH * 0.06;
      left = Math.min(left, cl - padX); right = Math.max(right, cr + padX);
      top = Math.min(top, ct); bottom = Math.max(bottom, cb);
    }
    if (!(right > left && bottom > top)) return null;
    return { left, top, width: right - left, height: bottom - top };
  }

  // 方向鍵微調：1px，Shift 10px。不是方向鍵回傳 null，讓呼叫端知道不要攔這個按鍵。
  function nudge(offset, key, shift) {
    const step = shift ? 10 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key];
    if (!delta) return null;
    return {
      x: Math.round(clamp(finite(offset && offset.x) + delta[0], -MAX_OFFSET, MAX_OFFSET)),
      y: Math.round(clamp(finite(offset && offset.y) + delta[1], -MAX_OFFSET, MAX_OFFSET)),
    };
  }

  // 復原／重做的按鍵判斷。Mac 用 Cmd、其他用 Ctrl；只認 Z，不搶 Ctrl+Y（面板別處可能有用途）。
  function historyAction(event, isMac) {
    if (!event || event.altKey) return null;
    const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod) return null;
    const isZ = event.code === 'KeyZ' || String(event.key || '').toLowerCase() === 'z';
    if (!isZ) return null;
    return event.shiftKey ? 'redo' : 'undo';
  }

  // 復原紀錄的值可以是位移 {x, y}，也可以是框 {x, y, w, h}：逐欄比較、逐欄複製。
  function samePoint(a, b) {
    if (!a || !b) return false;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) if (a[k] !== b[k]) return false;
    return true;
  }

  /**
   * 位置的復原堆疊。每筆記 {before, after, scope}：scope 是「這筆屬於哪個對象」（歌詞＝模板 id），
   * 換對象時呼叫端應該 clear()，避免把別的模板的位置套到現在的模板上。
   * push 帶 mergeKey 時，跟上一筆同 key 且在 mergeWindowMs 內就合併成一步（連按方向鍵算一步）。
   */
  function createHistory(limit = 50) {
    const max = Math.max(1, Math.floor(finite(limit, 50)));
    let undoStack = [];
    let redoStack = [];

    function push(entry, opts) {
      if (!entry || samePoint(entry.before, entry.after)) return false;
      const o = opts || {};
      const now = finite(o.now, Date.now());
      const top = undoStack[undoStack.length - 1];
      if (o.mergeKey && top && top.mergeKey === o.mergeKey && top.scope === entry.scope
          && now - top.at <= finite(o.mergeWindowMs, 800) && redoStack.length === 0) {
        top.after = { ...entry.after };
        top.at = now;
        if (samePoint(top.before, top.after)) undoStack.pop();
        return true;
      }
      undoStack.push({
        before: { ...entry.before },
        after: { ...entry.after },
        scope: entry.scope,
        mergeKey: o.mergeKey || null,
        at: now,
      });
      if (undoStack.length > max) undoStack = undoStack.slice(undoStack.length - max);
      redoStack = [];
      return true;
    }

    function undo() {
      const entry = undoStack.pop();
      if (!entry) return null;
      redoStack.push(entry);
      return { scope: entry.scope, value: { ...entry.before } };
    }

    function redo() {
      const entry = redoStack.pop();
      if (!entry) return null;
      // 重做之後的下一次微調不可以併進這一步，否則復原會一次退太多。
      undoStack.push({ ...entry, mergeKey: null });
      return { scope: entry.scope, value: { ...entry.after } };
    }

    function clear() { undoStack = []; redoStack = []; }

    return {
      push,
      undo,
      redo,
      clear,
      canUndo: () => undoStack.length > 0,
      canRedo: () => redoStack.length > 0,
      size: () => ({ undo: undoStack.length, redo: redoStack.length }),
    };
  }

  // ─── 框（歌單面板框）：移動、八向縮放、吸附、邊界、鍵盤 ───
  // 框一律用 {x, y, w, h}（輸出像素，左上角＋寬高）。

  const RECT_HANDLES = Object.freeze(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);

  // 框的參考線：畫面四邊、中線、三分線。框的邊與中心都可以對上去。
  function rectLines(frame) {
    const w = finite(frame && frame.width, OUTPUT_W);
    const h = finite(frame && frame.height, OUTPUT_H);
    return {
      x: [{ at: w / 2, kind: 'center' }, { at: 0, kind: 'edge' }, { at: w, kind: 'edge' }, { at: w / 3, kind: 'third' }, { at: (w * 2) / 3, kind: 'third' }],
      y: [{ at: h / 2, kind: 'center' }, { at: 0, kind: 'edge' }, { at: h, kind: 'edge' }, { at: h / 3, kind: 'third' }, { at: (h * 2) / 3, kind: 'third' }],
    };
  }

  // 一組候選位置（例如框的左邊、中心、右邊）裡，找離參考線最近、在吸附距離內的那一個。
  function bestSnap(values, lines, threshold) {
    let best = null;
    for (const v of values) {
      for (const line of lines) {
        const dist = Math.abs(v - line.at);
        if (dist <= threshold && (!best || dist < best.dist)) best = { shift: line.at - v, at: line.at, kind: line.kind, dist };
      }
    }
    return best;
  }

  function normalizeRect(r) {
    return { x: finite(r && r.x), y: finite(r && r.y), w: Math.max(0, finite(r && r.w)), h: Math.max(0, finite(r && r.h)) };
  }

  function roundRect(r) {
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
  }

  // 框至少留 minVisible（或整個框比較小時整個框）在畫面內。
  function keepRectVisible(rect, opts) {
    const o = opts || {};
    const frame = o.frame || { width: OUTPUT_W, height: OUTPUT_H };
    const fw = finite(frame.width, OUTPUT_W);
    const fh = finite(frame.height, OUTPUT_H);
    const r = normalizeRect(rect);
    const minVisible = Math.max(0, finite(o.minVisible, MIN_VISIBLE));
    const keepW = Math.min(minVisible, r.w);
    const keepH = Math.min(minVisible, r.h);
    r.x = clamp(r.x, keepW - r.w, fw - keepW);
    r.y = clamp(r.y, keepH - r.h, fh - keepH);
    return roundRect(r);
  }

  /** 拖框內：整個框平移。吸附對象是框的左右邊與中心（垂直同理）。 */
  function moveRect(opts) {
    const o = opts || {};
    const frame = o.frame || { width: OUTPUT_W, height: OUTPUT_H };
    const start = normalizeRect(o.start);
    let x = start.x + finite(o.delta && o.delta.x);
    let y = start.y + finite(o.delta && o.delta.y);
    const guides = [];
    if (o.snap !== false) {
      const threshold = finite(o.threshold, SNAP_SCREEN_PX);
      const lines = rectLines(frame);
      const sx = bestSnap([x, x + start.w / 2, x + start.w], lines.x, threshold);
      const sy = bestSnap([y, y + start.h / 2, y + start.h], lines.y, threshold);
      if (sx) { x += sx.shift; guides.push({ axis: 'x', at: sx.at, kind: sx.kind }); }
      if (sy) { y += sy.shift; guides.push({ axis: 'y', at: sy.at, kind: sy.kind }); }
    }
    const rect = keepRectVisible({ x, y, w: start.w, h: start.h }, { frame, minVisible: o.minVisible });
    return { rect, guides: guides.filter((g) => (g.axis === 'x' ? rect.x === Math.round(x) : rect.y === Math.round(y))) };
  }

  /**
   * 拖把手：handle 是 nw/n/ne/e/se/s/sw/w。對角的邊（或角）固定不動。
   * - keepRatio（按住 Shift）：維持開始時的寬高比；拖角以變化較大的那一軸為準，拖邊時另一軸以中心對稱縮放。
   * - 有最小尺寸，也不超過畫面大小；被移動的邊會吸附到參考線（等比時不吸，避免比例被吸歪）。
   */
  function resizeRect(opts) {
    const o = opts || {};
    const frame = o.frame || { width: OUTPUT_W, height: OUTPUT_H };
    const fw = finite(frame.width, OUTPUT_W);
    const fh = finite(frame.height, OUTPUT_H);
    const start = normalizeRect(o.start);
    const handle = RECT_HANDLES.includes(o.handle) ? o.handle : 'se';
    const minW = Math.max(1, finite(o.min && o.min.w, 160));
    const minH = Math.max(1, finite(o.min && o.min.h, 90));
    const dx = finite(o.delta && o.delta.x);
    const dy = finite(o.delta && o.delta.y);
    const hasW = handle.includes('w'); const hasE = handle.includes('e');
    const hasN = handle.includes('n'); const hasS = handle.includes('s');
    let l = start.x; let t = start.y; let r = start.x + start.w; let b = start.y + start.h;
    if (hasW) l += dx;
    if (hasE) r += dx;
    if (hasN) t += dy;
    if (hasS) b += dy;
    const guides = [];
    if (o.snap !== false && !o.keepRatio) {
      const threshold = finite(o.threshold, SNAP_SCREEN_PX);
      const lines = rectLines(frame);
      const snapEdge = (value, axisLines, axis) => {
        const hit = bestSnap([value], axisLines, threshold);
        if (!hit) return value;
        guides.push({ axis, at: hit.at, kind: hit.kind });
        return hit.at;
      };
      if (hasW) l = snapEdge(l, lines.x, 'x');
      if (hasE) r = snapEdge(r, lines.x, 'x');
      if (hasN) t = snapEdge(t, lines.y, 'y');
      if (hasS) b = snapEdge(b, lines.y, 'y');
    }
    let w = Math.min(fw, Math.max(minW, r - l));
    let h = Math.min(fh, Math.max(minH, b - t));
    if (o.keepRatio && start.w > 0 && start.h > 0) {
      const sw = w / start.w;
      const sh = h / start.h;
      let k;
      if ((hasW || hasE) && (hasN || hasS)) k = Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh;
      else k = hasW || hasE ? sw : sh;
      k = Math.max(k, minW / start.w, minH / start.h);
      k = Math.min(k, fw / start.w, fh / start.h);
      w = start.w * k;
      h = start.h * k;
    }
    // 依把手決定固定的那一側：拉左邊就固定右邊，只拉上下邊時水平以中心對稱（等比時）。
    let x;
    if (hasW) x = start.x + start.w - w;
    else if (hasE) x = start.x;
    else x = start.x + (start.w - w) / 2;
    let y;
    if (hasN) y = start.y + start.h - h;
    else if (hasS) y = start.y;
    else y = start.y + (start.h - h) / 2;
    // 被最小尺寸或比例改掉的邊，參考線已經不準了。
    const rect = roundRect({ x, y, w, h });
    const kept = guides.filter((g) => {
      if (g.axis === 'x') return Math.abs((hasW ? rect.x : rect.x + rect.w) - g.at) < 1;
      return Math.abs((hasN ? rect.y : rect.y + rect.h) - g.at) < 1;
    });
    return { rect, guides: kept };
  }

  // 參考線：一個矩形的三條（兩邊＋中心）。給區塊吸附用（面板框、另一塊區塊）。
  function linesOfRect(r, kind) {
    const n = normalizeRect(r);
    return {
      x: [{ at: n.x + n.w / 2, kind: `${kind}-center` }, { at: n.x, kind: `${kind}-edge` }, { at: n.x + n.w, kind: `${kind}-edge` }],
      y: [{ at: n.y + n.h / 2, kind: `${kind}-center` }, { at: n.y, kind: `${kind}-edge` }, { at: n.y + n.h, kind: `${kind}-edge` }],
    };
  }

  /**
   * 拖一個區塊（歌單的「正在唱」或「清單」）。區塊的大小由版型決定，這裡只平移。
   * - start：開始拖時區塊的矩形；container：面板框（或整個畫面）的矩形；others：其他要對齊的區塊。
   * - 吸附對象：面板框的邊與中心、其他區塊的邊與中心。
   * - 邊界：區塊至少留 minVisible（或整塊比較小時整塊）在面板框內，因為框外的部分會被裁掉。
   * 回傳區塊的新矩形與參考線；位移＝新矩形與 start 的差。
   */
  function moveBlock(opts) {
    const o = opts || {};
    const start = normalizeRect(o.start);
    const box = normalizeRect(o.container || { x: 0, y: 0, w: OUTPUT_W, h: OUTPUT_H });
    let x = start.x + finite(o.delta && o.delta.x);
    let y = start.y + finite(o.delta && o.delta.y);
    const guides = [];
    if (o.snap !== false) {
      const threshold = finite(o.threshold, SNAP_SCREEN_PX);
      const sets = [linesOfRect(box, 'panel'), ...(o.others || []).map((r) => linesOfRect(r, 'block'))];
      const lx = sets.flatMap((l) => l.x);
      const ly = sets.flatMap((l) => l.y);
      const sx = bestSnap([x, x + start.w / 2, x + start.w], lx, threshold);
      const sy = bestSnap([y, y + start.h / 2, y + start.h], ly, threshold);
      if (sx) { x += sx.shift; guides.push({ axis: 'x', at: sx.at, kind: sx.kind }); }
      if (sy) { y += sy.shift; guides.push({ axis: 'y', at: sy.at, kind: sy.kind }); }
    }
    const minVisible = Math.max(0, finite(o.minVisible, 40));
    const keepW = Math.min(minVisible, start.w);
    const keepH = Math.min(minVisible, start.h);
    const cx = clamp(x, box.x + keepW - start.w, box.x + box.w - keepW);
    const cy = clamp(y, box.y + keepH - start.h, box.y + box.h - keepH);
    const rect = roundRect({ x: cx, y: cy, w: start.w, h: start.h });
    return { rect, guides: guides.filter((g) => (g.axis === 'x' ? rect.x === Math.round(x) : rect.y === Math.round(y))) };
  }

  /**
   * 把位移差限制在「這個矩形移動後仍至少留 minVisible 在 container 內」的範圍。
   * 連動拖動時，用另一塊的矩形再夾一次，兩塊的限制就取到交集。
   */
  function clampDeltaInside(rect, delta, container, minVisible) {
    const r = normalizeRect(rect);
    const box = normalizeRect(container);
    const m = Math.max(0, finite(minVisible, 40));
    const keepW = Math.min(m, r.w);
    const keepH = Math.min(m, r.h);
    return {
      x: clamp(finite(delta && delta.x), box.x + keepW - r.w - r.x, box.x + box.w - keepW - r.x),
      y: clamp(finite(delta && delta.y), box.y + keepH - r.h - r.y, box.y + box.h - keepH - r.y),
    };
  }

  /**
   * 連動：拖其中一塊時，另一塊跟著移動同樣的位移（各自的位移欄位都加上同一個差）。
   * 不連動時只改被拖的那一塊。offsets＝{now:{x,y}, list:{x,y}}，which＝'now'|'list'。
   */
  function applyBlockDelta(offsets, which, delta, linked) {
    const o = offsets || {};
    const add = (p) => ({ x: Math.round(finite(p && p.x) + finite(delta && delta.x)), y: Math.round(finite(p && p.y) + finite(delta && delta.y)) });
    const keep = (p) => ({ x: Math.round(finite(p && p.x)), y: Math.round(finite(p && p.y)) });
    return {
      now: which === 'now' || linked ? add(o.now) : keep(o.now),
      list: which === 'list' || linked ? add(o.list) : keep(o.list),
    };
  }

  // 方向鍵：移動 1px／Shift 10px；按住 Alt 改成調整大小（右、下變大，左、上變小）。
  function nudgeRect(rect, key, shift, alt, min) {
    const step = shift ? 10 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key];
    if (!delta) return null;
    const r = normalizeRect(rect);
    if (alt) {
      const minW = finite(min && min.w, 160);
      const minH = finite(min && min.h, 90);
      return roundRect({ x: r.x, y: r.y, w: clamp(r.w + delta[0], minW, OUTPUT_W), h: clamp(r.h + delta[1], minH, OUTPUT_H) });
    }
    return keepRectVisible({ x: r.x + delta[0], y: r.y + delta[1], w: r.w, h: r.h });
  }

  /**
   * 同一時間只能有一個預覽在排版模式（面板上有好幾個預覽框：設定頁、詳細設定視窗、歌單…），
   * 否則兩邊會同時送位置。claim(id, off)：開啟時登記，之前登記的那一個會先被關掉；release(id)：關閉時註銷。
   */
  function createExclusive() {
    let owner = null;
    return {
      claim(id, off) {
        if (owner && owner.id !== id) {
          const prev = owner;
          owner = null;
          try { prev.off(); } catch (_) { /* 關不掉也不能擋住新的那一個 */ }
        }
        owner = { id, off };
      },
      release(id) { if (owner && owner.id === id) owner = null; },
      current: () => (owner ? owner.id : null),
    };
  }

  return Object.freeze({
    exclusive: createExclusive(),
    createExclusive,
    OUTPUT_W, OUTPUT_H, MAX_OFFSET, SNAP_SCREEN_PX, MIN_VISIBLE,
    screenToOutput, outputToScreen, snapThreshold, guideLines,
    resolveDrag, keepVisible, unionLineBoxes, nudge, historyAction, createHistory,
    RECT_HANDLES, rectLines, moveRect, resizeRect, keepRectVisible, nudgeRect, moveBlock, applyBlockDelta, clampDeltaInside,
  });
}));
