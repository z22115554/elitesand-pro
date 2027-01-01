'use strict';
// Bounded, one-shot fit. Reuse the sender's 96x96 alignment grid, never
// capture a desktop image or change the VTS model's persistent settings.
const mask = require('../../performer.js').createAlignmentMask();
const size = 96;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
function outline(grid, small = false) {
  if (grid?.byteLength !== size * size * 4) return null;
  const pixels = new Uint8Array(grid.buffer || grid, grid.byteOffset || 0, grid.byteLength);
  const { cells, kept, total, uncertain } = mask(pixels, size, size, 1, 96);
  if (uncertain || kept < 25 || total >= size * size * .99) return null;
  let l = size, r = -1, t = size, b = -1;
  for (let i = 0; i < cells.length; i++) if (cells[i]) {
    const x = i % size, y = (i - x) / size;
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  // An explicit refit can measure a small silhouette to enlarge it.
  // A small measurement never qualifies the final picture for broadcast.
  if (b - t < (small ? 15 : 22)) return null;
  return { left: l / size, right: (r + 1) / size, top: t / size, bottom: (b + 1) / size };
}
const inside = box => box.left >= .02 && box.right <= .98 && box.top >= .03 && box.bottom <= .97;
const clear = box => inside(box) && box.bottom - box.top >= .30;

function sampler() {
  let pending;
  function receive({ width, height, grid }) {
    if (!pending || !grid) return;
    const box = outline(grid, pending.small);
    if (!box) return;
    const dimensions = width + 'x' + height;
    if (pending.dimensions !== dimensions) { pending.dimensions = dimensions; pending.boxes = []; }
    const boxes = pending.boxes;
    boxes.push(box);
    if (boxes.length !== 3) return;
    const median = prop => boxes.map(item => item[prop]).sort((a,b) => a-b)[1];
    const result = Object.fromEntries(Object.keys(box).map(prop => [prop, median(prop)]));
    clearTimeout(pending.timer);
    pending.resolve(result);
    pending = null;
  }
  function sample(small = false) {
    if (pending) return Promise.reject(Error('正在量測角色。'));
    return new Promise((resolve, reject) => {
      pending = { resolve, small, timer: setTimeout(() => {
        pending = null;
        reject(Error('無法確認角色輪廓，請確認 Spout2 透明背景與模型。'));
      }, 2200) };
    });
  }
  return { receive, sample };
}

async function fit({ guard, sample, cancelled, status, wait = delay, refit = false }) {
  const check = () => { if (cancelled()) throw Error('已停止全身取景。'); };
  check();
  status('checking');
  const first = await sample(refit);
  check();
  const height = first.bottom - first.top;
  // Only the explicit refit button can recenter a fully visible model.
  const centred = Math.abs(first.left + first.right - 1) < .14 && Math.abs(first.top + first.bottom - 1) < .14;
  if (inside(first) && !refit) {
    if (!clear(first)) throw Error('角色大小異常，請恢復全身取景後重新連線。');
    return false;
  }
  if (clear(first) && centred && height >= .76 && height <= .93) return false;
  await guard.capture();
  check();
  status('adjusting');
  // Models use different Cubism pivots. Use the measured screen-space
  // error after every trial instead of a hard-coded per-avatar size.
  await guard.withModel(async (position, move) => {
    const scale = inside(first) ? Math.min(.87 / height, .90 / (first.right - first.left)) : .47;
    let next = { positionX: 0, positionY: 0, size: clamp((position.size + 100) * scale - 100, -99, 100) };
    let best;
    const deadline = Date.now() + 11000;
    for (let step = 0; step < 8 && Date.now() < deadline; step++) {
      check();
      await move(next, check);
      await wait(255);
      check();
      const box = await sample(refit);
      const height = box.bottom - box.top, width = box.right - box.left;
      if (clear(box)) {
        if (height >= .76 && height <= .93) return;
        if (height >= .48 && (!best || Math.abs(.87-height) < Math.abs(.87-best.height)))
          best = { height, position: next };
      }
      const cx = box.left + box.right - 1, cy = box.top + box.bottom - 1;
      // A cut edge only supplies a lower bound on size. Reduce the
      // scale until both ends are visible, then refine using the span.
      const cut = box.top === 0 || box.bottom === 1 || box.left === 0 || box.right === 1;
      const scale = cut ? .74 : clamp(Math.min(.87 / height, .90 / width), .73, 1.75);
      next = {
        positionX: clamp(next.positionX - cx, -3, 3),
        positionY: clamp(next.positionY + cy, -3, 3),
        size: clamp((next.size + 100) * scale - 100, -100, 100),
      };
    }
    if (best) {
      check();
      await move(best.position, check);
      await wait(255);
      if (clear(await sample())) return;
    }
    throw Error('角色未完整入鏡，請確認角色與配件後重試。');
  });
  check();
  return true;
}
module.exports = { sampler, fit, clear, outline };
