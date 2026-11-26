/**
 * 排版模式：歌單這一側的面板（開關、復原／重做、重設、連動開關、送 OBS 與存檔）
 *
 * 拖框、拉大小、拖區塊在歌單預覽 iframe 裡（preview-layout-setlist.js）；這裡跟歌詞那邊
 * （preview-layout-panel.js）分工相同：收 iframe 回報的值，節流經 setlist:style 送給 OBS，
 * 放開時存檔並記一步復原。開關狀態只存在記憶體，重開面板一律是關的。
 *
 * 復原紀錄存的是「整組排版狀態」{x, y, w, h, nx, ny, lx, ly, link}：面板框、兩塊區塊位移與連動，
 * 不管改的是哪一項，一步就是一步，還原時整組送出。
 *
 * 歌單預覽有兩個（側欄、詳細設定視窗）：各有開關與工具列（後者從側欄那份複製），狀態與復原紀錄
 * 只有這一份、跟著版型走；同一時間只有一個預覽在排版模式（PreviewLayout.exclusive，含歌詞那邊）。
 */
(function () {
  'use strict';

  const L = window.PreviewLayout;
  const bridge = window.SetlistPanelBridge;
  const schema = window.SetlistStyleSchema;
  const mainToggle = document.getElementById('btn-setlist-layout');
  const mainTools = document.getElementById('setlist-layout-tools');
  const mainFrame = document.getElementById('setlist-preview');
  const mainWrap = mainFrame && mainFrame.closest('.setlist-preview-wrap');
  if (!L || !bridge || !schema || !mainToggle || !mainTools || !mainWrap) return;

  const sizeButtons = Array.from(document.querySelectorAll('[data-setlist-preview-size]'));
  const IS_MAC = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  const MIN = { w: schema.PANEL.MIN_W, h: schema.PANEL.MIN_H };
  const FULL = { x: 0, y: 0, w: L.OUTPUT_W, h: L.OUTPUT_H };
  // 跟歌詞一樣：拖動中每 50ms 送一次 OBS；放開後 800ms 內的伺服器回彈以放開的值為準。
  const SEND_EVERY_MS = 50;
  const ECHO_HOLD_MS = 800;
  const NUDGE_MERGE_MS = 700;

  const t = (key, fallback, vars) => {
    const v = window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key, vars) : '';
    return v && v !== key ? v : fallback;
  };

  // ─── 預覽框（host）───
  function makeHost(id, wrap, toggle, tools) {
    const q = (sel) => tools.querySelector(sel);
    return {
      id, wrap, toggle, tools, frame: wrap.querySelector('iframe.setlist-preview'),
      stateEl: toggle.querySelector('[data-layout-state]'),
      undoBtn: q('[data-layout-action="undo"]'),
      redoBtn: q('[data-layout-action="redo"]'),
      resetBtn: q('[data-layout-action="reset"]'),
      linkBtn: q('[data-layout-action="link"]'),
      resetNowBtn: q('[data-layout-action="reset-now"]'),
      resetListBtn: q('[data-layout-action="reset-list"]'),
      readout: q('[data-layout-part="readout"]'),
      filmHint: q('[data-layout-part="film-hint"]'),
      blockTools: q('[data-layout-part="blocks"]'),
    };
  }
  function cloneInto(slot) {
    const toggle = mainToggle.cloneNode(true);
    const tools = mainTools.cloneNode(true);
    [toggle, tools, ...toggle.querySelectorAll('[id]'), ...tools.querySelectorAll('[id]')].forEach((el) => el.removeAttribute('id'));
    toggle.removeAttribute('aria-controls');
    toggle.removeAttribute('data-new-feature');
    tools.hidden = true;
    slot.append(toggle, tools);
    return { toggle, tools };
  }
  const hosts = [makeHost('setlist-main', mainWrap, mainToggle, mainTools)];
  document.querySelectorAll('[data-layout-clone="setlist"]').forEach((slot, i) => {
    const wrap = slot.parentElement && slot.parentElement.querySelector('.setlist-preview-wrap');
    if (!wrap) return;
    const { toggle, tools } = cloneInto(slot);
    hosts.push(makeHost(`setlist-${i + 1}`, wrap, toggle, tools));
  });

  const history = L.createHistory(50);
  let active = null;
  let editTarget = null;
  let drag = null;
  let hold = null; // { state, until }
  let selected = 'panel';

  const isSet = (r) => r && r.w > 0 && r.h > 0;
  const rectOf = (s) => ({ x: s.x, y: s.y, w: s.w, h: s.h });
  const blocksOf = (s) => ({ nx: s.nx, ny: s.ny, lx: s.lx, ly: s.ly, link: s.link });
  const target = () => editTarget || bridge.target();
  const blockDef = () => schema.BLOCK_LAYOUTS[target()] || null;
  // 連動的實際狀態（'auto' 依版型預設）。
  const isLinked = (s) => (s.link === 'linked' ? true : s.link === 'free' ? false : !!(blockDef() && blockDef().link));

  function current() {
    if (hold && performance.now() < hold.until) return { ...hold.state };
    return { ...bridge.getPanel(target()), ...bridge.getBlocks(target()) };
  }

  function scale(host) {
    const raw = parseFloat(host.wrap.style.getPropertyValue('--preview-scale'));
    return raw > 0 ? raw : host.wrap.clientWidth / L.OUTPUT_W;
  }

  function sendToFrame(host, data) {
    if (host && host.frame && host.frame.getAttribute('src') && host.frame.contentWindow) {
      host.frame.contentWindow.postMessage(data, window.location.origin);
    }
  }

  function syncFrame(host) {
    const on = active === host;
    sendToFrame(host, {
      type: 'setlist-layout:set',
      on,
      layout: on ? editTarget : null,
      scale: scale(host),
      demo: on ? bridge.demoPayload() : null,
      labels: {
        now: t('setlistLayout.blockNow', '正在唱'),
        list: t('setlistLayout.blockList', '清單'),
      },
    });
  }

  function readoutText(s) {
    const panel = isSet(s)
      ? `X ${s.x} · Y ${s.y} · ${s.w}×${s.h}`
      : t('setlistLayout.readoutFill', '填滿整個來源');
    return blockDef() && (s.nx || s.ny || s.lx || s.ly)
      ? `${panel}　${t('setlistLayout.blockNow', '正在唱')} ${s.nx}, ${s.ny} · ${t('setlistLayout.blockList', '清單')} ${s.lx}, ${s.ly}`
      : panel;
  }

  function renderHost(host, s) {
    const on = active === host;
    host.toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    host.wrap.classList.toggle('is-layout-mode', on);
    if (host.stateEl) host.stateEl.textContent = on ? t('previewLayout.on', '開') : t('previewLayout.off', '關');
    host.tools.hidden = !on;
    if (on) host.wrap.setAttribute('tabindex', '0'); else host.wrap.removeAttribute('tabindex');
    if (on) host.wrap.setAttribute('aria-label', t('setlistLayout.previewLabel', '歌單排版預覽：方向鍵移動，Alt＋方向鍵調整大小')); else host.wrap.removeAttribute('aria-label');
    if (!on) return;
    // 版型專屬的提醒（例如底片會貼在框的右緣），只在目前版型適用時出現，不要讓使用者以為框沒作用。
    if (host.filmHint) host.filmHint.hidden = target() !== 'film';
    // 區塊工具只給可分開的版型；其他版型整組不出現（預覽裡也不會有區塊外框）。
    if (host.blockTools) host.blockTools.hidden = !blockDef();
    if (host.linkBtn) host.linkBtn.setAttribute('aria-pressed', isLinked(s) ? 'true' : 'false');
    if (host.resetNowBtn) host.resetNowBtn.disabled = !(s.nx || s.ny);
    if (host.resetListBtn) host.resetListBtn.disabled = !(s.lx || s.ly);
    if (host.resetBtn) host.resetBtn.disabled = !isSet(s);
    if (host.undoBtn) host.undoBtn.disabled = !history.canUndo();
    if (host.redoBtn) host.redoBtn.disabled = !history.canRedo();
    if (host.readout) host.readout.textContent = `${bridge.label(target())} · ${readoutText(s)}`;
  }

  function render() {
    const s = drag && drag.latest ? drag.latest : current();
    // 排版只在 1920×1080 的畫布上做；開著時其他模擬尺寸先停用，避免看到的位置跟 OBS 對不上。
    sizeButtons.forEach((b) => { b.disabled = !!active && b.dataset.setlistPreviewSize !== '16x9'; });
    hosts.forEach((host) => renderHost(host, s));
  }

  function turnOff() {
    const host = active;
    if (!host) return;
    if (drag) finishDrag(drag.latest || drag.before, true);
    active = null;
    editTarget = null;
    hold = null;
    selected = 'panel';
    L.exclusive.release('setlist');
    render();
    syncFrame(host);
  }

  function turnOn(host) {
    if (active === host) return;
    const nextTarget = bridge.editTarget(host.frame?.contentDocument?.documentElement.dataset.layout);
    if (target() !== nextTarget) history.clear();
    turnOff();
    // 歌詞那邊或另一個預覽正在排版時先關掉它，避免兩邊同時送位置。
    L.exclusive.claim('setlist', turnOff);
    active = host;
    editTarget = nextTarget;
    bridge.useFullCanvas();
    render();
    // 切尺寸後 preview-scale 要先算好新的縮放，再告訴 iframe。
    setTimeout(() => syncFrame(host), 0);
  }

  // 套用一整組狀態（復原、重做、重設、方向鍵、連動開關）：本地預覽立刻變、送 OBS 並存檔。
  function apply(state) {
    hold = { state: { ...state }, until: performance.now() + ECHO_HOLD_MS };
    bridge.setPanel(rectOf(state), { target: target() });
    bridge.setBlocks(blocksOf(state), { target: target() });
    sendToFrame(active, { type: 'setlist-layout:apply', rect: rectOf(state), blocks: blocksOf(state) });
    render();
  }

  function record(before, after, opts) {
    history.push({ before, after, scope: target() }, opts);
    render();
  }

  // ─── 拖動（iframe 回報） ───
  function sendThrottled() {
    if (!drag || !drag.latest) return;
    const now = performance.now();
    const wait = SEND_EVERY_MS - (now - drag.lastSentAt);
    if (wait <= 0) {
      drag.lastSentAt = now;
      if (drag.timer) { clearTimeout(drag.timer); drag.timer = 0; }
      if (drag.kind === 'blocks') bridge.setBlocks(blocksOf(drag.latest), { target: target() });
      else bridge.setPanel(rectOf(drag.latest), { target: target() });
    } else if (!drag.timer) {
      drag.timer = setTimeout(() => { if (drag) { drag.timer = 0; sendThrottled(); } }, wait);
    }
  }

  function finishDrag(state, moved) {
    if (!drag) return;
    const before = drag.before;
    const kind = drag.kind;
    if (drag.timer) clearTimeout(drag.timer);
    drag = null;
    if (!moved) { render(); return; }
    hold = { state: { ...state }, until: performance.now() + ECHO_HOLD_MS };
    if (kind === 'blocks') bridge.setBlocks(blocksOf(state), { target: target() });
    else bridge.setPanel(rectOf(state), { target: target() });
    record(before, state);
  }

  function onDrag(kind, msg) {
    const value = kind === 'blocks' ? msg.blocks : msg.rect;
    if (!value || typeof value !== 'object') return;
    if (msg.phase === 'start' || !drag) {
      drag = { kind, before: current(), latest: null, lastSentAt: 0, timer: 0 };
      hold = null;
      if (msg.phase === 'start') return;
    }
    const merged = kind === 'blocks'
      ? { ...drag.before, nx: value.nx, ny: value.ny, lx: value.lx, ly: value.ly }
      : { ...drag.before, x: value.x, y: value.y, w: value.w, h: value.h };
    if (msg.phase === 'move') {
      drag.latest = merged;
      hosts.forEach((h) => { if (h.readout && active === h) h.readout.textContent = readoutText(merged); });
      sendThrottled();
    } else if (msg.phase === 'end') {
      finishDrag(merged, msg.moved !== false);
    }
  }

  function nudgeBy(key, shift, alt, target) {
    const before = current();
    const which = target === 'now' || target === 'list' ? target : 'panel';
    let next;
    if (which === 'panel' || !blockDef()) {
      const r = L.nudgeRect(isSet(before) ? before : FULL, key, shift, alt, MIN);
      if (!r) return false;
      next = { ...before, ...r };
    } else {
      // 區塊：方向鍵移動被選取的那塊（連動時兩塊一起）；區塊大小由版型決定，Alt 不改大小。
      const step = L.nudge({ x: 0, y: 0 }, key, shift);
      if (!step) return false;
      const offs = L.applyBlockDelta({ now: { x: before.nx, y: before.ny }, list: { x: before.lx, y: before.ly } }, which, step, isLinked(before));
      next = { ...before, nx: offs.now.x, ny: offs.now.y, lx: offs.list.x, ly: offs.list.y };
    }
    apply(next);
    record(before, next, { mergeKey: `${which}-${alt ? 'resize' : 'move'}`, mergeWindowMs: NUDGE_MERGE_MS });
    return true;
  }

  function step(action) {
    if (drag) return;
    const result = action === 'redo' ? history.redo() : history.undo();
    if (!result) return;
    if (result.scope !== target()) { history.clear(); render(); return; }
    apply(result.value);
  }

  function change(mutate) {
    const before = current();
    const next = { ...before, ...mutate(before) };
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    apply(next);
    record(before, next);
  }

  // ─── 事件 ───
  hosts.forEach((host) => {
    host.toggle.addEventListener('click', () => (active === host ? turnOff() : turnOn(host)));
    if (host.undoBtn) host.undoBtn.addEventListener('click', () => step('undo'));
    if (host.redoBtn) host.redoBtn.addEventListener('click', () => step('redo'));
    if (host.resetBtn) host.resetBtn.addEventListener('click', () => change(() => ({ x: 0, y: 0, w: 0, h: 0 })));
    if (host.resetNowBtn) host.resetNowBtn.addEventListener('click', () => change(() => ({ nx: 0, ny: 0 })));
    if (host.resetListBtn) host.resetListBtn.addEventListener('click', () => change(() => ({ lx: 0, ly: 0 })));
    // 連動開關只改「之後的拖動」怎麼動，不會把兩塊拉回一起；存成使用者明確的選擇（不再跟著版型預設）。
    if (host.linkBtn) host.linkBtn.addEventListener('click', () => change((s) => ({ link: isLinked(s) ? 'free' : 'linked' })));
    // 預覽因為切頁、換版型網址、開關視窗被重新載入後，把排版狀態再告訴它一次。
    if (host.frame) host.frame.addEventListener('load', () => { if (active === host) { selected = 'panel'; syncFrame(host); } });
  });

  window.addEventListener('message', (event) => {
    const host = active;
    if (event.origin !== window.location.origin || !host || !host.frame || event.source !== host.frame.contentWindow) return;
    const data = event.data;
    if (!data || typeof data.type !== 'string' || !data.type.startsWith('setlist-layout:')) return;
    if (data.type === 'setlist-layout:drag') onDrag('panel', data);
    else if (data.type === 'setlist-layout:blocks') onDrag('blocks', data);
    else if (data.type === 'setlist-layout:nudge') nudgeBy(data.key, !!data.shift, !!data.alt, data.target);
    else if (data.type === 'setlist-layout:history') step(data.action === 'redo' ? 'redo' : 'undo');
    else if (data.type === 'setlist-layout:select') selected = ['now', 'list'].includes(data.which) ? data.which : 'panel';
  });

  // 焦點在面板這層的預覽框上時的按鍵（同歌詞：window 捕獲階段，早於 app-hotkeys 的快捷鍵）。
  window.addEventListener('keydown', (event) => {
    if (!active || event.isComposing || event.defaultPrevented) return;
    const focus = document.activeElement;
    const inPreview = focus && active.wrap.contains(focus);
    const inTools = focus && active.tools.contains(focus);
    if (!inPreview && !inTools) return;
    const action = L.historyAction(event, IS_MAC);
    if (action) {
      event.preventDefault();
      event.stopImmediatePropagation();
      step(action);
      return;
    }
    if (!inPreview || event.ctrlKey || event.metaKey) return;
    if (!L.nudge({ x: 0, y: 0 }, event.key, event.shiftKey)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    nudgeBy(event.key, event.shiftKey, event.altKey, selected);
  }, true);

  // 換版型：每個版型各有自己的框與區塊，舊紀錄不能套到新版型；外框也要換成新版型的。
  document.addEventListener('change', (event) => {
    if (!['setlist-layout', 'setlist-idle-layout', 'setlist-preview-activity'].includes(event.target?.id)) return;
    turnOff();
    history.clear();
    hold = null;
    selected = 'panel';
    render();
  }, true);
  window.addEventListener('i18n:change', () => { render(); if (active) syncFrame(active); });
  window.addEventListener('resize', () => { if (active) syncFrame(active); });
  // 預覽所在的分頁或視窗看不到了（切頁、關掉詳細設定視窗），排版模式也一起關掉。
  const stillVisible = (host) => host.wrap.getClientRects().length > 0;
  document.addEventListener('view:change', () => setTimeout(() => { if (active && !stillVisible(active)) turnOff(); }, 0));
  document.addEventListener('click', () => setTimeout(() => { if (active && !stillVisible(active)) turnOff(); }, 0));

  render();
})();
