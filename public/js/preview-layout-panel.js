/**
 * 排版模式：面板這一側（開關、復原／重做、重設、送 OBS 與存檔）
 *
 * 拖動本身在預覽 iframe 裡（preview-layout-frame.js），那裡量得到歌詞方框、座標也已經是輸出像素；
 * 這裡是位置的唯一管理者：收 iframe 回報的位移，寫進歌詞設定（LyricOffsetBridge）、同步滑桿、
 * 節流送給 OBS，並保存復原紀錄。開關狀態只存在記憶體，重開面板一律是關的。
 *
 * 面板上有好幾個歌詞預覽（設定頁、詳細設定視窗）。每個預覽各有自己的開關與工具列（後者從設定頁那份
 * 複製），但狀態與復原紀錄只有這一份：紀錄跟著模板走，不跟著預覽走；同一時間只有一個預覽在排版模式
 * （PreviewLayout.exclusive，連歌單的排版模式也算在內）。
 */
(function () {
  'use strict';

  const L = window.PreviewLayout;
  const bridge = window.LyricOffsetBridge;
  const mainWrap = document.querySelector('.obs-preview-wrap[data-layout-target="lyrics"]');
  const mainToggle = document.getElementById('btn-preview-layout');
  const mainTools = document.getElementById('preview-layout-tools');
  if (!L || !bridge || !mainWrap || !mainToggle || !mainTools) return;

  const IS_MAC = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  // 拖動中送 OBS 的間隔：OBS 拖動中就跟著動，又不會每一格都打一次 socket 與存檔計時器。
  const SEND_EVERY_MS = 50;
  // 放開後這段時間內伺服器回彈的舊位移不採用（跟 iframe 那邊同一個道理）。
  const ECHO_HOLD_MS = 800;
  const NUDGE_MERGE_MS = 700;

  const t = (key, fallback) => {
    const v = window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key) : '';
    return v && v !== key ? v : fallback;
  };

  // ─── 預覽框（host）───
  function makeHost(id, wrap, toggle, tools) {
    const host = { id, wrap, toggle, tools, frame: wrap.querySelector('iframe.obs-preview') };
    host.stateEl = toggle.querySelector('[data-layout-state]');
    const action = (name) => tools.querySelector(`[data-layout-action="${name}"]`);
    host.undoBtn = action('undo');
    host.redoBtn = action('redo');
    host.resetBtn = action('reset');
    host.sizes = tools.querySelector('[data-layout-sizes]');
    host.sizeInputs = { front: tools.querySelector('[data-layout-size="front"]'), back: tools.querySelector('[data-layout-size="back"]') };
    host.sizeVals = { front: tools.querySelector('[data-layout-size-val="front"]'), back: tools.querySelector('[data-layout-size-val="back"]') };
    host.sizeBackNote = tools.querySelector('[data-layout-size-note="back"]');
    return host;
  }
  // 其他預覽（例如詳細設定視窗）在 HTML 只放一個 [data-layout-clone="lyrics"] 位置，
  // 開關與工具列從設定頁那份複製過來（拿掉 id），文案與樣式自然一致。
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
  const hosts = [makeHost('lyrics-main', mainWrap, mainToggle, mainTools)];
  document.querySelectorAll('[data-layout-clone="lyrics"]').forEach((slot, i) => {
    const wrap = slot.parentElement && slot.parentElement.querySelector('.obs-preview-wrap');
    if (!wrap) return;
    const { toggle, tools } = cloneInto(slot);
    hosts.push(makeHost(`lyrics-${i + 1}`, wrap, toggle, tools));
  });

  const history = L.createHistory(50);
  let active = null; // 目前在排版模式的 host
  let drag = null; // { before, lastSentAt, timer }
  let holdUntil = 0;
  let holdValue = null;
  let sampleUsed = false;
  let sliderBefore = null;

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
    sendToFrame(host, {
      type: 'lyric-layout:set',
      on: active === host,
      scale: scale(host),
      labels: {
        hint: t('previewLayout.dragHint', '按住拖動'),
        approx: t('previewLayout.approxHint', '按住拖動（範圍為概略）'),
        zone: t('previewLayout.avatarZone', '角色區域'),
        head: t('previewLayout.headZone', '頭臉框'),
      },
    });
  }

  function renderHost(host) {
    const on = active === host;
    host.toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    host.wrap.classList.toggle('is-layout-mode', on);
    if (host.stateEl) host.stateEl.textContent = on ? t('previewLayout.on', '開') : t('previewLayout.off', '關');
    host.tools.hidden = !on;
    // 只有排版模式才讓預覽可以用 Tab 選到（方向鍵微調要焦點在預覽上），關掉時維持原本的 Tab 順序。
    if (on) host.wrap.setAttribute('tabindex', '0'); else host.wrap.removeAttribute('tabindex');
    if (on) host.wrap.setAttribute('aria-label', t('previewLayout.previewLabel', '歌詞排版預覽：用方向鍵移動歌詞')); else host.wrap.removeAttribute('aria-label');
    if (host.undoBtn) host.undoBtn.disabled = !history.canUndo();
    if (host.redoBtn) host.redoBtn.disabled = !history.canRedo();
    renderSizes(host);
  }
  // ─── 文字PV 前景／後景大小（%） ───
  const sizeBridge = window.LyricLayerSizeBridge || null;
  function renderSizes(host) {
    if (!host.sizes || !sizeBridge) return;
    const s = sizeBridge.get();
    host.sizes.hidden = s.template !== 'jizura';
    if (host.sizes.hidden) return;
    for (const which of ['front', 'back']) {
      const input = host.sizeInputs[which];
      if (!input) continue;
      if (document.activeElement !== input) input.value = String(s[which]);
      if (host.sizeVals[which]) host.sizeVals[which].textContent = `${which === 'back' && !s.backEditable ? s.front : s[which]}%`;
    }
    // 後景大小只對「置中PV」有作用：沒開後景層、或是背後大字模式時鎖住，並寫出原因
    const backInput = host.sizeInputs.back;
    if (backInput) backInput.disabled = !s.backEditable;
    if (host.sizeBackNote) {
      host.sizeBackNote.hidden = s.backEditable;
      host.sizeBackNote.textContent = s.backLayer
        ? t('previewLayout.backSizeFollows', '背後大字模式：後景跟著前景的大小')
        : t('previewLayout.backSizeOff', '開了後景層並選「置中PV」才能調');
    }
  }
  function render() { hosts.forEach(renderHost); }

  function turnOff() {
    const host = active;
    if (!host) return;
    if (drag) finishDrag(bridge.get());
    active = null;
    L.exclusive.release('lyrics');
    renderHost(host);
    syncFrame(host);
    // 排版模式自己放上去的示範歌詞，關掉時重新載入預覽，讓預覽回到跟 OBS 一樣的畫面。
    if (sampleUsed && host.frame && host.frame.getAttribute('src')) {
      sampleUsed = false;
      const src = host.frame.getAttribute('src');
      host.frame.removeAttribute('src');
      host.frame.setAttribute('src', src);
    }
  }

  function turnOn(host) {
    if (active === host) return;
    turnOff();
    // 歌單那邊或另一個預覽正在排版時先關掉它，避免兩邊同時送位置。
    L.exclusive.claim('lyrics', turnOff);
    active = host;
    sampleUsed = false;
    render();
    syncFrame(host);
  }

  function current() { return bridge.get(); }
  // 角色區域／頭臉框（文字PV）：復原紀錄的 scope 是「模板＋#zone」或「模板＋#head」，跟歌詞位移的紀錄分得開
  const zoneBridge = window.LyricZoneBridge || null;
  const ZONE_SUFFIX = { zone: '#zone', head: '#head' };
  const zoneIdOf = (v) => (v === 'head' ? 'head' : 'zone');
  const zoneOfScope = (scope) => Object.keys(ZONE_SUFFIX).find((id) => String(scope).endsWith(ZONE_SUFFIX[id])) || null;
  let zdrag = null;
  const zholdValue = { zone: null, head: null };
  const zholdUntil = { zone: 0, head: 0 };
  const zoneOf = (z) => ({ x: z.x, y: z.y, w: z.w, h: z.h });

  // 拖完後有新的調整時，就不能再把伺服器回彈改回放開的位置，否則新調整會被蓋掉。
  function releaseHold() { holdValue = null; holdUntil = 0; }

  // 套用一個位置（復原、重做、重設、方向鍵）：預覽、滑桿、OBS、存檔一次到位。
  function apply(value) {
    releaseHold();
    bridge.set(value.x, value.y, { preview: true, persist: true });
  }

  function record(before, after, opts) {
    const scope = current().template;
    history.push({ before, after, scope }, opts);
    render();
  }

  // ─── 拖動（iframe 回報） ───
  function startDrag(msg) {
    if (drag) return;
    drag = { before: current(), lastSentAt: 0, timer: 0, latest: null };
    holdValue = null;
    bridge.setHold(() => (drag && drag.latest ? drag.latest : (holdValue && performance.now() < holdUntil ? holdValue : null)));
    if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) drag.latest = { x: msg.x, y: msg.y, template: drag.before.template };
  }

  function sendThrottled() {
    if (!drag || !drag.latest) return;
    const now = performance.now();
    const wait = SEND_EVERY_MS - (now - drag.lastSentAt);
    if (wait <= 0) {
      drag.lastSentAt = now;
      if (drag.timer) { clearTimeout(drag.timer); drag.timer = 0; }
      bridge.set(drag.latest.x, drag.latest.y, { preview: false, persist: true });
    } else if (!drag.timer) {
      drag.timer = setTimeout(() => { if (drag) { drag.timer = 0; sendThrottled(); } }, wait);
    }
  }

  function moveDrag(msg) {
    if (!drag) startDrag(msg);
    drag.latest = { x: msg.x, y: msg.y, template: drag.before.template };
    // 滑桿與數值每一格都跟著走（只改面板，不送網路），送 OBS 另外節流。
    bridge.set(msg.x, msg.y, { preview: false, persist: false });
    sendThrottled();
  }

  function finishDrag(value) {
    if (!drag) return;
    const before = drag.before;
    if (drag.timer) clearTimeout(drag.timer);
    drag = null;
    holdValue = { x: value.x, y: value.y, template: before.template };
    holdUntil = performance.now() + ECHO_HOLD_MS;
    // 放開時送最終值並照常存檔；也同步給其他預覽。
    bridge.set(value.x, value.y, { preview: true, persist: true });
    record({ x: before.x, y: before.y }, { x: value.x, y: value.y });
  }

  function onDragMessage(msg) {
    if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    if (msg.phase === 'start') startDrag(msg);
    else if (msg.phase === 'move') moveDrag(msg);
    else if (msg.phase === 'end') finishDrag({ x: msg.x, y: msg.y });
  }

  // ─── 角色區域的拖動（iframe 回報，千分比） ───
  function onZoneMessage(msg) {
    if (!zoneBridge || !['x', 'y', 'w', 'h'].every((k) => Number.isFinite(msg[k]))) return;
    const id = zoneIdOf(msg.zone);
    const z = zoneOf(msg);
    if (zdrag && zdrag.id !== id) return; // 同一時間只拖一個框
    if (msg.phase === 'start' || !zdrag) {
      if (!zdrag) {
        zdrag = { id, before: zoneOf(zoneBridge.get(id)), template: zoneBridge.get(id).template, latest: null, lastSentAt: 0, timer: 0 };
        zholdValue[id] = null;
        zoneBridge.setHold(() => (zdrag && zdrag.id === id && zdrag.latest ? zdrag.latest : (zholdValue[id] && performance.now() < zholdUntil[id] ? zholdValue[id] : null)), id);
      }
      if (msg.phase === 'start') return;
    }
    zdrag.latest = { ...z, template: zdrag.template };
    if (msg.phase === 'move') {
      zoneBridge.set(z, { preview: false, persist: false }, id);
      const now = performance.now();
      if (now - zdrag.lastSentAt >= SEND_EVERY_MS) { zdrag.lastSentAt = now; zoneBridge.set(z, { preview: false, persist: true }, id); }
      else if (!zdrag.timer) zdrag.timer = setTimeout(() => { if (zdrag && zdrag.latest) { zdrag.timer = 0; zdrag.lastSentAt = performance.now(); zoneBridge.set(zdrag.latest, { preview: false, persist: true }, zdrag.id); } }, SEND_EVERY_MS);
    } else if (msg.phase === 'end') {
      const d = zdrag;
      if (d.timer) clearTimeout(d.timer);
      zdrag = null;
      zholdValue[id] = { ...z, template: d.template };
      zholdUntil[id] = performance.now() + ECHO_HOLD_MS;
      zoneBridge.set(z, { preview: true, persist: true }, id);
      history.push({ before: d.before, after: z, scope: d.template + ZONE_SUFFIX[id] });
      render();
    }
  }
  function nudgeZone(key, shift, alt, id = 'zone') {
    if (!zoneBridge) return false;
    const before = zoneOf(zoneBridge.get(id));
    const W = L.OUTPUT_W, H = L.OUTPUT_H;
    const px = { x: before.x * W / 1000, y: before.y * H / 1000, w: before.w * W / 1000, h: before.h * H / 1000 };
    const r = L.nudgeRect(px, key, shift, alt, { w: W * 0.05, h: H * 0.05 });
    if (!r) return false;
    const w = Math.max(50, Math.min(1000, Math.round(r.w * 1000 / W))), h = Math.max(50, Math.min(1000, Math.round(r.h * 1000 / H)));
    const next = { x: Math.max(0, Math.min(1000 - w, Math.round(r.x * 1000 / W))), y: Math.max(0, Math.min(1000 - h, Math.round(r.y * 1000 / H))), w, h };
    zholdValue[id] = null;
    zoneBridge.set(next, { preview: true, persist: true }, id);
    history.push({ before, after: next, scope: zoneBridge.get(id).template + ZONE_SUFFIX[id] }, { mergeKey: id + '-nudge', mergeWindowMs: NUDGE_MERGE_MS });
    render();
    return true;
  }

  // ─── 方向鍵、復原、重做、重設 ───
  function nudgeBy(key, shift) {
    const before = current();
    const next = L.nudge(before, key, shift);
    if (!next) return false;
    apply(next);
    record({ x: before.x, y: before.y }, next, { mergeKey: 'nudge', mergeWindowMs: NUDGE_MERGE_MS });
    return true;
  }

  function step(action) {
    if (drag) return;
    const result = action === 'redo' ? history.redo() : history.undo();
    if (!result) return;
    const zid = zoneOfScope(result.scope);
    const scopeTpl = zid ? String(result.scope).slice(0, -ZONE_SUFFIX[zid].length) : result.scope;
    if (scopeTpl !== current().template) { history.clear(); render(); return; }
    if (zid) { if (zoneBridge) { zholdValue[zid] = null; zoneBridge.set(result.value, { preview: true, persist: true }, zid); } }
    else apply(result.value);
    render();
  }

  function resetPosition() {
    const before = current();
    apply({ x: 0, y: 0 });
    record({ x: before.x, y: before.y }, { x: 0, y: 0 });
  }

  // ─── 事件 ───
  hosts.forEach((host) => {
    for (const which of ['front', 'back']) {
      const input = host.sizeInputs && host.sizeInputs[which];
      if (!input || !sizeBridge) continue;
      // 拖滑桿時只更新預覽（不存檔、不送 OBS 太多次）；放開才存
      input.addEventListener('input', () => { sizeBridge.set(which, Number(input.value), { preview: true, persist: false }); renderSizes(host); });
      input.addEventListener('change', () => { sizeBridge.set(which, Number(input.value), { preview: true, persist: true }); render(); });
    }
    host.toggle.addEventListener('click', () => (active === host ? turnOff() : turnOn(host)));
    if (host.undoBtn) host.undoBtn.addEventListener('click', () => step('undo'));
    if (host.redoBtn) host.redoBtn.addEventListener('click', () => step('redo'));
    if (host.resetBtn) host.resetBtn.addEventListener('click', resetPosition);
    // 預覽會因為切頁、展開收合、開關視窗被卸載又重新載入；載好後把排版狀態再告訴它一次。
    if (host.frame) host.frame.addEventListener('load', () => { if (active === host) { sampleUsed = false; syncFrame(host); } });
  });

  window.addEventListener('message', (event) => {
    const host = active;
    if (event.origin !== window.location.origin || !host || !host.frame || event.source !== host.frame.contentWindow) return;
    const data = event.data;
    if (!data || typeof data.type !== 'string' || !data.type.startsWith('lyric-layout:')) return;
    if (data.type === 'lyric-layout:drag') onDragMessage(data);
    else if (data.type === 'lyric-layout:zone') onZoneMessage(data);
    else if (data.type === 'lyric-layout:nudge' && data.target === 'zone') nudgeZone(data.key, !!data.shift, !!data.alt, zoneIdOf(data.zone));
    else if (data.type === 'lyric-layout:nudge') nudgeBy(data.key, !!data.shift);
    else if (data.type === 'lyric-layout:history') step(data.action === 'redo' ? 'redo' : 'undo');
    else if (data.type === 'lyric-layout:ready') { if (data.sample) sampleUsed = true; }
  });

  // 焦點在面板這層的預覽框上時的按鍵。掛在 window 的捕獲階段，比 app-hotkeys.js（document 捕獲）早，
  // 所以 Shift+方向鍵在這裡是微調、不會被當成快轉；焦點不在預覽上時完全不攔，其他快捷鍵照舊。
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
    if (!inPreview || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!L.nudge({ x: 0, y: 0 }, event.key, event.shiftKey)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    nudgeBy(event.key, event.shiftKey);
  }, true);

  // 用滑桿或「重置微調」改位置也記進復原紀錄，讓 Ctrl+Z 在排版模式下行為一致。
  // 「之前的值」在按下的那一刻記住（之後收到的伺服器回彈可能已經是中途值）。
  ['ls-offset-x', 'ls-offset-y'].forEach((id) => {
    const input = document.getElementById(id);
    if (!input) return;
    const remember = () => { if (!sliderBefore) sliderBefore = current(); };
    input.addEventListener('pointerdown', remember);
    input.addEventListener('keydown', remember);
    input.addEventListener('input', releaseHold, true);
    input.addEventListener('change', () => {
      const before = sliderBefore;
      sliderBefore = null;
      if (!before) return;
      const after = current();
      if (before.template === after.template) record({ x: before.x, y: before.y }, { x: after.x, y: after.y });
    });
  });
  const offsetReset = document.getElementById('ls-offset-reset');
  if (offsetReset) {
    let before = null;
    offsetReset.addEventListener('click', () => { releaseHold(); before = current(); }, true);
    offsetReset.addEventListener('click', () => {
      const after = current();
      if (before && before.template === after.template) record({ x: before.x, y: before.y }, { x: after.x, y: after.y });
      before = null;
    });
  }

  // 直播頁的小預覽不放開關（把手與外框縮得太小、直播中也容易誤觸），只放捷徑：跳到畫面頁並開啟排版模式。
  document.querySelectorAll('[data-layout-goto="lyrics"]').forEach((button) => {
    button.addEventListener('click', () => {
      const nav = document.querySelector('.nav-item[data-nav="settings"]');
      if (nav) nav.click();
      setTimeout(() => { turnOn(hosts[0]); hosts[0].wrap.scrollIntoView({ block: 'nearest' }); }, 120);
    });
  });

  // 換模板後，舊紀錄的位置屬於別的模板，直接清掉，不要把它套到新模板上。
  window.addEventListener('lyric-template:change', () => { history.clear(); render(); });
  // 後景層開關、後景方案改了，大小滑桿的鎖定狀態跟著變
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('[data-jizura-back-mode], #ls-jizura-back-layer, [data-jizura-placement]')) setTimeout(render, 0); });
  window.addEventListener('i18n:change', () => { render(); if (active) syncFrame(active); });
  window.addEventListener('resize', () => { if (active) syncFrame(active); });
  // 預覽所在的分頁或視窗看不到了（切頁、關掉詳細設定視窗），排版模式也一起關掉。
  const stillVisible = (host) => host.wrap.getClientRects().length > 0;
  document.addEventListener('view:change', () => setTimeout(() => { if (active && !stillVisible(active)) turnOff(); }, 0));
  document.addEventListener('click', () => setTimeout(() => { if (active && !stillVisible(active)) turnOff(); }, 0));

  render();
})();
