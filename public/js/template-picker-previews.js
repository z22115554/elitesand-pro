/**
 * Elitesand Pro — 歌詞模板選擇器的動態預覽
 *
 * 使用者回饋：只看名稱和說明不知道每個模板長什麼樣，甚至不知道有哪些。這支把畫廊裡每張
 * .lyric-template-card 改成「預覽是主角」：上面一段真實 /display 錄下來的短循環（同一張假直播背景、
 * 同一首自編示範歌），下面是名稱、一句話特色與支援項目小標記；長說明收進畫廊下方的「關於這個模板」。
 *
 * 預覽檔由 tools/template-previews/record.js 產生，放在 /assets/template-previews/<id>.webm／.webp。
 * 新增模板後重跑那支工具就會多一段；還沒錄的模板（或檔案載不到）保留原本的小縮圖，不會壞版。
 *
 * 播放規則（面板負擔）：
 *   - 平常只顯示靜態首格（WebP 圖片，lazy 載入）
 *   - 只有「卡片在視野內」而且「滑鼠移上／鍵盤焦點在上面／是目前選中的模板」才播放；同時最多播 2 段
 *   - 系統開了「減少動態效果」就永遠不自動播放
 *   - 面板分頁被藏起來或視窗不在前景時全部暫停
 *
 * 這支只改卡片的外觀，不碰選擇邏輯：點選、鍵盤方向鍵、role="radio"／aria-checked、套用到面板預覽與 OBS
 * 仍然由 lyric-extras.js 的 selectTemplate() 負責。
 */
(function () {
  'use strict';

  const BASE = '/assets/template-previews/';
  const MAX_PLAYING = 2;

  // 支援項目小標記。phonetic＝會顯示拼音／諧音；original＝只顯示原文（不支援拼音／諧音／翻譯）；
  // vertical＝可直書；settings＝有這個模板專屬的設定；experimental＝實驗性。
  // 新模板沒有登記時不顯示任何標記（不會擋住畫面），之後補上一行即可。
  const FEATURES = {
    classic: ['phonetic', 'settings'],
    pulse: ['original'],
    facet: ['original'],
    drift: ['original'],
    aura: ['original'],
    ktv: ['original', 'settings'],
    columnflow: ['original', 'vertical', 'settings'],
    paperstrip: ['original', 'vertical', 'settings'],
    mirror: ['original'],
    typewriter: ['original', 'settings'],
    lightboard: ['original', 'settings'],
    particle: ['original', 'vertical', 'settings'],
    dewdrop: ['original'],
    beatblocks: ['original'],
    spellbook: ['original', 'settings'],
    jizura: ['original', 'settings', 'experimental'],
  };
  const CHIP_KEYS = {
    phonetic: 'templatePreview.chip.phonetic',
    original: 'templatePreview.chip.original',
    vertical: 'templatePreview.chip.vertical',
    settings: 'templatePreview.chip.settings',
    experimental: 'templatePreview.chip.experimental',
  };
  const CHIP_FALLBACK = {
    phonetic: '拼音／諧音', original: '只顯示原文', vertical: '可直書', settings: '專屬設定', experimental: '實驗性',
  };

  const T = (key, fallback, vars) => {
    if (!window.I18n) return fallback;
    const value = window.I18n.t(key, vars);
    return value === key ? fallback : value;
  };

  const picker = document.getElementById('template-buttons');
  if (!picker) return;

  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {} };
  const states = new Map(); // card → { id, media, poster, video, visible, hover, focus, playing, since }

  const enhanced = new WeakMap(); // 保留同一張暫離畫廊的卡片結構，不保留已丟棄的 DOM

  function observeCard(card, state) {
    states.set(card, state);
    if (io) io.observe(card);
    else state.visible = true;
  }

  function el(tag, cls, attrs = {}) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    return node;
  }

  function enhanceCard(card) {
    if (states.has(card)) return;
    const existing = enhanced.get(card);
    if (existing) { observeCard(card, existing); return; }
    const id = card.dataset.template;
    if (!id) return;
    card.classList.add('tpl-card');

    const media = el('span', 'tpl-media', { 'aria-hidden': 'true' });
    const poster = el('img', 'tpl-poster', { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' });
    poster.addEventListener('error', () => { card.classList.add('tpl-card--no-preview'); }, { once: true });
    poster.src = `${BASE}${encodeURIComponent(id)}.webp`;
    media.append(poster, el('span', 'tpl-check'));
    // 原本的小縮圖搬進預覽框：預覽檔不存在時當後備
    const thumb = card.querySelector(':scope > .style-thumb-preview');
    if (thumb) media.appendChild(thumb);

    const body = el('span', 'tpl-body');
    const name = card.querySelector(':scope > strong');
    const desc = card.querySelector(':scope > span[data-i18n$="Desc"]');
    if (name) body.appendChild(name);
    if (desc) { desc.classList.add('tpl-desc'); body.appendChild(desc); }
    const chips = FEATURES[id] || [];
    if (chips.length) {
      const row = el('span', 'tpl-chips');
      chips.forEach((chip) => {
        const c = el('span', `tpl-chip tpl-chip--${chip}`, { 'data-i18n': CHIP_KEYS[chip] });
        c.textContent = T(CHIP_KEYS[chip], CHIP_FALLBACK[chip]);
        row.appendChild(c);
      });
      body.appendChild(row);
    }
    card.prepend(media);
    card.appendChild(body);

    const state = { id, media, poster, video: null, playAttempt: null, visible: false, hover: false, focus: false, playing: false, since: 0 };
    enhanced.set(card, state);
    card.addEventListener('pointerenter', () => { state.hover = true; schedule(); });
    card.addEventListener('pointerleave', () => { state.hover = false; schedule(); });
    card.addEventListener('focus', () => { state.focus = true; schedule(); });
    card.addEventListener('blur', () => { state.focus = false; schedule(); });
    observeCard(card, state);
  }

  // 「動態預覽」開關（2026-11-28 使用者：預覽很佔位，要能自己選開或關）。
  // 關掉＝卡片收成只有名稱、特色與標記的小卡，也不載預覽檔。這是面板自己的顯示偏好，跟歌詞設定無關，存在這台瀏覽器。
  const PREVIEW_PREF_KEY = 'elitesand.templatePreviews';
  let previewsOn = true;
  try { previewsOn = localStorage.getItem(PREVIEW_PREF_KEY) !== 'off'; } catch (_) { /* 無痕模式：照預設開 */ }

  function applyPreviewPref() {
    picker.classList.toggle('tpl-picker--compact', !previewsOn);
    schedule();
  }

  function buildPreviewToggle() {
    const wrap = el('label', 'tpl-preview-toggle');
    const text = el('span', 'tpl-preview-toggle-text', { 'data-i18n': 'templatePreview.toggle', 'data-new-feature': 'template-preview-toggle', 'data-new-placement': 'after' });
    text.textContent = T('templatePreview.toggle', '動態預覽');
    const sw = el('span', 'switch');
    const input = el('input', '', { type: 'checkbox', id: 'tpl-preview-toggle' });
    input.checked = previewsOn;
    input.addEventListener('change', () => {
      previewsOn = input.checked;
      try { localStorage.setItem(PREVIEW_PREF_KEY, previewsOn ? 'on' : 'off'); } catch (_) { /* 不能存就只套用這一次 */ }
      applyPreviewPref();
    });
    sw.append(input, el('span', 'track'));
    wrap.append(text, sw);
    const head = picker.closest('.oslim-section')?.querySelector('.oslim-section-head');
    if (head) head.appendChild(wrap);
    else picker.before(wrap);
  }

  function wantsPlay(card, state) {
    if (!previewsOn) return false;
    if (reduceMotion.matches || document.hidden) return false;
    if (card.classList.contains('tpl-card--no-preview') || card.hidden || card.classList.contains('oslim-folded')) return false;
    if (!state.visible) return false;
    return state.hover || state.focus || card.getAttribute('aria-checked') === 'true';
  }

  function startVideo(card, state) {
    if (!state.video) {
      const video = el('video', 'tpl-video', { muted: '', loop: '', playsinline: '', preload: 'none', disablepictureinpicture: '', tabindex: '-1' });
      video.muted = true;
      video.addEventListener('playing', () => {
        if (state.playing && picker.contains(card)) card.classList.add('tpl-card--playing');
      });
      video.addEventListener('error', () => { card.classList.add('tpl-card--no-video'); stopVideo(card, state); });
      video.src = `${BASE}${encodeURIComponent(state.id)}.webm`;
      state.media.insertBefore(video, state.poster.nextSibling);
      state.video = video;
    }
    if (card.classList.contains('tpl-card--no-video')) return;
    state.playing = true;
    state.since = performance.now();
    const attempt = {};
    state.playAttempt = attempt;
    const p = state.video.play();
    if (p && p.catch) p.catch(() => {
      // pause() can reject a previous play request after this card starts again.
      if (state.playAttempt === attempt) state.playing = false;
    });
  }

  function stopVideo(card, state) {
    state.playAttempt = null;
    state.playing = false;
    card.classList.remove('tpl-card--playing');
    if (state.video) {
      state.video.pause();
      // 回到首格：下次播放與靜態圖一致（循環檔本來就是從首格開始）
      try { state.video.currentTime = 0; } catch (_) { /* 尚未載入 */ }
    }
  }

  function update() {
    const want = [];
    states.forEach((state, card) => {
      if (!card.isConnected || !picker.contains(card)) {
        io?.unobserve(card);
        stopVideo(card, state);
        state.visible = state.hover = state.focus = false;
        states.delete(card);
        return;
      }
      if (wantsPlay(card, state)) want.push([card, state]);
      else if (state.playing) stopVideo(card, state);
    });
    // 同時最多 MAX_PLAYING 段：滑鼠／焦點優先，其次是選中的那張
    want.sort((a, b) => Number(b[1].hover || b[1].focus) - Number(a[1].hover || a[1].focus));
    want.forEach(([card, state], i) => {
      if (i < MAX_PLAYING) { if (!state.playing) startVideo(card, state); } else if (state.playing) stopVideo(card, state);
    });
  }

  let timer = 0;
  function schedule() {
    if (timer) return;
    timer = requestAnimationFrame(() => { timer = 0; update(); });
  }

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const state = states.get(entry.target);
        if (state) state.visible = entry.isIntersecting;
      });
      schedule();
    }, { threshold: 0.2 })
    : null;

  // 「關於這個模板」：原本攤在畫廊下方的長說明與可調項目，收進一個展開區
  function buildAbout() {
    const desc = document.getElementById('template-desc');
    const scope = document.getElementById('lyric-template-scope');
    const about = el('details', 'tpl-about');
    const summary = el('summary', 'tpl-about-summary');
    const title = el('span', 'tpl-about-title');
    summary.appendChild(title);
    const body = el('div', 'tpl-about-body');
    const pDesc = el('p', 'tpl-about-desc');
    const pScope = el('p', 'tpl-about-scope');
    body.append(pDesc, pScope);
    about.append(summary, body);
    const ABOUT_STORE_KEY = 'elitesand:oslim-open:lyrics:about';
    try {
      const savedAbout = localStorage.getItem(ABOUT_STORE_KEY);
      if (savedAbout === '1') about.open = true;
      else if (savedAbout === '0') about.open = false;
    } catch (_) { /* 私密視窗等：不記也沒關係 */ }
    about.addEventListener('toggle', () => {
      try { localStorage.setItem(ABOUT_STORE_KEY, about.open ? '1' : '0'); } catch (_) {}
    });
    // 放在畫廊下方（若有舊版按鈕列則接在後面）
    const more = picker.nextElementSibling;
    (more && more.classList.contains('oslim-more-row') ? more : picker).after(about);
    const sync = () => {
      const active = picker.querySelector('.lyric-template-card[aria-checked="true"] strong');
      const name = active ? active.textContent.trim() : '';
      const text = T('templatePreview.about', `關於「${name}」`, { name });
      if (title.textContent !== text) title.textContent = text;
      const d = desc ? desc.textContent.trim() : '';
      const s = scope ? scope.textContent.trim() : '';
      if (pDesc.textContent !== d) pDesc.textContent = d;
      if (pScope.textContent !== s) pScope.textContent = s;
      about.hidden = !d && !s;
    };
    [desc, scope].filter(Boolean).forEach((node) => new MutationObserver(sync).observe(node, { childList: true, characterData: true, subtree: true }));
    window.addEventListener('i18n:change', sync);
    return sync;
  }

  // NEW：標在畫廊的標題上（瘦身版面是「選一個樣子」，舊版面是模板標籤）
  function markNew() {
    const host = picker.closest('.oslim-section')?.querySelector('.oslim-section-title') || document.getElementById('lyric-template-label');
    if (host && !host.dataset.newFeature) {
      host.dataset.newFeature = 'template-previews';
      // 標題文字會被 i18n 整段改寫，標記放在標題後面才不會被洗掉
      host.dataset.newPlacement = 'after';
    }
    if (window.NewBadges && typeof window.NewBadges.scan === 'function') window.NewBadges.scan();
  }

  function enhanceAll() {
    picker.classList.add('tpl-picker');
    picker.querySelectorAll('.lyric-template-card[data-template]').forEach(enhanceCard);
  }

  enhanceAll();
  buildPreviewToggle();
  applyPreviewPref();
  const syncAbout = buildAbout();
  syncAbout();
  markNew();

  // 選中狀態、季節模板顯示／隱藏、「全部 N 種」收合：都是改卡片屬性，統一重新判斷要不要播
  new MutationObserver((records) => {
    if (records.some((r) => r.type === 'childList')) enhanceAll();
    syncAbout();
    schedule();
  }).observe(picker, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'hidden', 'class'] });
  document.addEventListener('visibilitychange', () => {
    // Hidden windows may stop receiving animation frames while media is still playing.
    if (document.hidden) update();
    else schedule();
  });
  document.addEventListener('view:change', schedule);
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', schedule);
  window.addEventListener('i18n:change', () => {
    picker.querySelectorAll('.tpl-chip[data-i18n]').forEach((chip) => {
      const key = chip.getAttribute('data-i18n');
      const kind = Object.keys(CHIP_KEYS).find((k) => CHIP_KEYS[k] === key);
      chip.textContent = T(key, CHIP_FALLBACK[kind] || chip.textContent);
    });
  });
  schedule();

  // ═══ 歌單版型選擇器：靜態 WebP 預覽縮圖（輕量、不播影片） ═══
  // 預覽檔由 tools/template-previews/record-setlist.js 產生於 /assets/setlist-previews/<id>.webp。
  // 關掉「預覽縮圖」開關＝縮回原本 44px 純文字小卡；開關狀態持久化在 localStorage。
  function initSetlistPreviews() {
    const slField = typeof document.querySelector === 'function'
      ? document.querySelector('.view[data-view="setlist"] .setlist-layout-field')
      : null;
    if (!slField) return;
    const SL_BASE = '/assets/setlist-previews/';
    const SL_PREF_KEY = 'elitesand.setlistPreviews';
    let slOn = true;
    try { slOn = localStorage.getItem(SL_PREF_KEY) !== 'off'; } catch (_) {}

    function enhanceSetlistCard(card) {
      if (card.classList.contains('sl-tpl-card')) return;
      const id = card.dataset.setlistLayout;
      if (!id) return;
      card.classList.add('sl-tpl-card');

      const media = el('span', 'tpl-media', { 'aria-hidden': 'true' });
      const poster = el('img', 'tpl-poster', { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' });
      poster.addEventListener('error', () => { card.classList.add('sl-tpl-card--no-preview'); }, { once: true });
      poster.src = `${SL_BASE}${encodeURIComponent(id)}.webp`;
      media.append(poster, el('span', 'tpl-check'));

      const body = el('span', 'tpl-body');
      const name = card.querySelector(':scope > strong');
      const desc = Array.from(card.querySelectorAll(':scope > span')).find((s) => !s.classList.contains('new-badge') && !s.classList.contains('tpl-media') && !s.classList.contains('tpl-body'));
      if (name) body.appendChild(name);
      if (desc) { desc.classList.add('tpl-desc'); body.appendChild(desc); }
      card.prepend(media);
      card.appendChild(body);
    }

    slField.classList.add('tpl-picker', 'sl-tpl-picker');
    slField.querySelectorAll('.setlist-layout-card[data-setlist-layout]').forEach(enhanceSetlistCard);

    function applySlPref() {
      slField.classList.toggle('tpl-picker--compact', !slOn);
    }

    const wrap = el('label', 'tpl-preview-toggle');
    const text = el('span', 'tpl-preview-toggle-text', {
      'data-i18n': 'templatePreview.setlistToggle',
      'data-new-feature': 'setlist-previews',
      'data-new-placement': 'after',
    });
    text.textContent = T('templatePreview.setlistToggle', '預覽縮圖');
    const sw = el('span', 'switch');
    const input = el('input', '', { type: 'checkbox', id: 'sl-tpl-preview-toggle' });
    input.checked = slOn;
    input.addEventListener('change', () => {
      slOn = input.checked;
      try { localStorage.setItem(SL_PREF_KEY, slOn ? 'on' : 'off'); } catch (_) {}
      applySlPref();
    });
    sw.append(input, el('span', 'track'));
    wrap.append(text, sw);
    const head = slField.closest('.oslim-section')?.querySelector('.oslim-section-head');
    if (head) head.appendChild(wrap);
    else slField.before(wrap);
    applySlPref();
    if (window.NewBadges && typeof window.NewBadges.scan === 'function') window.NewBadges.scan();
  }

  initSetlistPreviews();

  // 給測試與除錯用：目前在播的模板
  window.TemplatePickerPreviews = {
    playing: () => Array.from(states.values()).filter((s) => s.playing).map((s) => s.id),
    FEATURES,
    MAX_PLAYING,
  };
})();
