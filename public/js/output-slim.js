/**
 * Elitesand Pro — 畫面頁瘦身（2026-09-28 改版 v3，docs/UIUX-REDESIGN.md）
 *
 * 使用者回饋：歌詞／歌單設定「太多、太亂、沒辦法一目了然」。問題不在外觀，而在所有設定同一層攤開，
 * 分類又是照程式（版面／可讀性／外觀／進階）而不是照「想解決的問題」。
 *
 * 這支腳本在載入時把「既有的」設定元素搬進三層容器，不重建任何控制項：
 *   1 選一個樣子（樣式縮圖＋我的預設）
 *   2 快速調整（所有樣式共通的幾項）
 *   3 哪裡不對？（依問題分組的收合區塊，一次只開一個）
 * 元素的 id、data-ls-control、事件綁定與「依樣式顯示／隱藏」全部照舊，所以設定邏輯、即時儲存與
 * OBS 同步（鐵則 4、5、13）都不受影響。畫面上的說明段落改成滑鼠停留提示（文字保留在 title）。
 */
(function () {
  'use strict';

  const T = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const $ = (sel, root = document) => root.querySelector(sel);

  function el(tag, cls, attrs = {}) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    });
    return node;
  }

  function i18nNode(tag, cls, key) {
    const node = el(tag, cls, { 'data-i18n': key });
    node.textContent = T(key);
    return node;
  }

  // 說明段落 → 滑鼠停留提示：把文字掛到最近的標籤上，段落本身在瘦身容器內用 CSS 隱藏
  function hintsToTooltips(root) {
    root.querySelectorAll('.field-hint, .switch-row .sub').forEach((hint) => {
      const text = hint.textContent.trim();
      if (!text) return;
      const host = hint.closest('.switch-row')?.querySelector('.label')
        || hint.closest('.field')?.querySelector('label')
        || hint.previousElementSibling;
      if (!host || host.title) return;
      host.title = text;
      // 帶上翻譯 key，切換語言時 i18n 會跟著更新提示（只複製文字的話會一直停在載入當下的語言）
      const key = hint.getAttribute('data-i18n');
      if (key) host.setAttribute('data-i18n-title', key);
    });
  }

  // 一個「哪裡不對？」分組：<details> 收合，一次只開一個
  function intent(key, parts) {
    const box = el('details', 'oslim-intent');
    box.dataset.intent = key;
    const summary = el('summary', 'oslim-intent-summary');
    const q = i18nNode('span', 'oslim-intent-q', `outputSlim.${key}.q`);
    const hint = i18nNode('span', 'oslim-intent-hint', `outputSlim.${key}.hint`);
    summary.append(q, hint);
    const body = el('div', 'oslim-intent-body');
    parts.filter(Boolean).forEach((node) => {
      node.classList?.remove('settings-workspace__section-hidden');
      // 從詳細設定搬出來的 <details class="card card-collapse">：在分組裡直接展開、去掉卡片外框
      if (node.tagName === 'DETAILS') { node.open = true; node.classList.add('oslim-embedded'); }
      body.appendChild(node);
    });
    box.append(summary, body);
    box.addEventListener('toggle', () => {
      // Search opens all matching groups, rather than picking one accordion item.
      if (!box.open || box.closest('.oslim-panel.is-searching')) return;
      box.parentElement?.querySelectorAll('.oslim-intent[open]').forEach((other) => { if (other !== box) other.open = false; });
    });
    return box;
  }

  // 分組裡的東西全被「依樣式隱藏」時，整組藏起來，避免點開是空的
  function isShown(node) {
    if (node.hidden) return false;
    if (node.tagName === 'SUMMARY') return false;
    return getComputedStyle(node).display !== 'none';
  }
  function refreshIntents(panel) {
    panel.querySelectorAll('.oslim-intent').forEach((box) => {
      const body = box.querySelector('.oslim-intent-body');
      const any = Array.from(body.children).some(isShown);
      if (box.hidden !== !any) box.hidden = !any;
    });
  }

  // ═══ 記憶展開／收起狀態（2026-12-12 使用者：歌單與歌詞設定都要記住上次展開或收起）═══
  const OPEN_STORE_PREFIX = 'elitesand:oslim-open:';
  function readOpen(key) {
    try { return localStorage.getItem(OPEN_STORE_PREFIX + key); } catch (_) { return null; }
  }
  function writeOpen(key, value) {
    try {
      if (value === null || value === undefined || value === '') localStorage.removeItem(OPEN_STORE_PREFIX + key);
      else localStorage.setItem(OPEN_STORE_PREFIX + key, String(value));
    } catch (_) { /* 私密視窗等：不記也沒關係 */ }
  }
  function persistDetails(box, key) {
    if (!box) return;
    const saved = readOpen(key);
    if (saved === '1') box.open = true;
    else if (saved === '0') box.open = false;
    box.addEventListener('toggle', () => {
      if (box.closest('.oslim-panel.is-searching')) return;
      writeOpen(key, box.open ? '1' : '0');
    });
  }
  function persistIntentAccordion(scope, panel, intents) {
    const storeKey = `intent:${scope}`;
    const saved = readOpen(storeKey);
    if (saved) {
      const target = intents.find((box) => box.dataset.intent === saved);
      if (target) target.open = true;
    }
    intents.forEach((box) => {
      box.addEventListener('toggle', () => {
        if (panel.classList.contains('is-searching')) return;
        const active = intents.find((item) => item.open);
        writeOpen(storeKey, active ? active.dataset.intent : '');
      });
    });
  }

  // ═══ 分頁＋搜尋（2026-12-01 使用者：預覽太大、設定太窄、東西不好找）═══
  // 三層設定改成三個分頁（樣式／快速調整／細部調整），一次只看一頁；最上方的搜尋框打字就跨分頁找，
  // 只留下字面或滑鼠提示裡有這個字的設定，「哪裡不對？」的分組有符合的會自動展開。
  // 控制項本身一個都不動，只切 class，所以「依樣式顯示／隱藏」照舊由原本的程式負責。
  const TAB_STORE_KEY = 'elitesand:oslim-tab:';
  function readTab(scope) {
    try { return localStorage.getItem(TAB_STORE_KEY + scope) || ''; } catch (_) { return ''; }
  }
  function writeTab(scope, key) {
    try { localStorage.setItem(TAB_STORE_KEY + scope, key); } catch (_) { /* 私密視窗等：不記也沒關係 */ }
  }
  function textOf(node, scope) {
    // 一張歌單設定卡裡可能只有部分欄位適用。從副本排除整列，連同翻譯、提示一起略過。
    const unavailable = '.sl-field-unsupported, [hidden]';
    if (scope === 'setlist' && node.querySelector(unavailable)) {
      node = node.cloneNode(true);
      node.querySelectorAll(unavailable).forEach((row) => row.remove());
    }
    const base = window.I18n && typeof window.I18n.searchText === 'function' ? window.I18n.searchText(node) : node.textContent;
    const titles = [node, ...node.querySelectorAll('[title], [placeholder], [aria-label]')]
      .map((n) => [n.getAttribute('title'), n.getAttribute('placeholder'), n.getAttribute('aria-label')].filter(Boolean).join(' '))
      .join(' ');
    return `${base} ${titles}`.toLowerCase();
  }
  function tabsAndSearch(scope, panel, tabs) {
    const bar = el('div', 'oslim-toolbar');
    const search = el('input', 'input oslim-search', { type: 'search', 'data-i18n-placeholder': 'outputSlim.searchPlaceholder', 'data-i18n-aria-label': 'outputSlim.searchPlaceholder' });
    search.placeholder = T('outputSlim.searchPlaceholder');
    search.setAttribute('aria-label', T('outputSlim.searchPlaceholder'));
    const tabRow = el('div', 'oslim-tabs', { role: 'tablist' });
    const empty = i18nNode('p', 'oslim-search-empty', 'outputSlim.searchEmpty');
    empty.hidden = true;
    const buttons = tabs.map((tab) => {
      const btn = i18nNode('button', 'oslim-tab', tab.labelKey);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.dataset.tab = tab.key;
      tab.sec.dataset.oslimTab = tab.key;
      tab.sec.setAttribute('role', 'tabpanel');
      btn.addEventListener('click', () => { search.value = ''; select(tab.key); });
      tabRow.appendChild(btn);
      return btn;
    });
    bar.append(search, tabRow);
    panel.prepend(bar);
    panel.appendChild(empty);

    let active = tabs.some((t) => t.key === readTab(scope)) ? readTab(scope) : tabs[0].key;
    const openedBySearch = new Set();

    function clearSearchMarks() {
      panel.querySelectorAll('.oslim-search-off').forEach((n) => n.classList.remove('oslim-search-off'));
      openedBySearch.forEach((box) => { box.open = false; });
      openedBySearch.clear();
      // 上次搜尋可能讓整組暫時隱藏。先以當前版型重新判斷，再套用下一次過濾。
      if (panel.classList.contains('is-searching')) refreshIntents(panel);
    }
    function select(key) {
      active = key;
      writeTab(scope, key);
      clearSearchMarks();
      panel.classList.remove('is-searching');
      empty.hidden = true;
      buttons.forEach((btn) => {
        const on = btn.dataset.tab === key;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      tabs.forEach((tab) => { tab.sec.classList.toggle('oslim-tab-off', tab.key !== key); });
    }
    // 縮圖逐一比對；縮圖同頁的預設與工具也要搜，不能把整個縮圖容器當成單一結果。
    function units(sec) {
      const cards = Array.from(sec.querySelectorAll('.lyric-template-card, .setlist-layout-card'));
      const list = [...cards];
      Array.from(sec.children).forEach((child) => {
        if (child.classList.contains('oslim-section-head') || cards.some((card) => child === card || child.contains(card))) return;
        if (child.classList.contains('oslim-intent')) {
          list.push(...child.querySelector('.oslim-intent-body').children);
        } else if (child.classList.contains('oslim-section-foot')) {
          // 檢查預設卡片本身的 hidden，不把空的外框算作命中。
          list.push(...child.children);
        } else list.push(child);
      });
      return list;
    }
    function runSearch() {
      const q = search.value.trim().toLowerCase();
      if (!q) { select(active); return; }
      clearSearchMarks();
      panel.classList.add('is-searching');
      tabs.forEach((tab) => tab.sec.classList.remove('oslim-tab-off'));
      buttons.forEach((btn) => { btn.classList.remove('is-active'); btn.setAttribute('aria-selected', 'false'); });
      let hits = 0;
      tabs.forEach((tab) => {
        let secHits = 0;
        units(tab.sec).forEach((node) => {
          const match = textOf(node, scope).includes(q);
          node.classList.toggle('oslim-search-off', !match);
          if (match && isShown(node)) {
            secHits += 1;
            const box = node.closest('.oslim-intent');
            if (box && !box.open) { box.open = true; openedBySearch.add(box); }
          }
        });
        tab.sec.querySelectorAll('.oslim-intent').forEach((box) => {
          const any = Array.from(box.querySelectorAll('.oslim-intent-body > *')).some((n) => !n.classList.contains('oslim-search-off') && isShown(n));
          box.classList.toggle('oslim-search-off', !any);
        });
        tab.sec.classList.toggle('oslim-search-off', secHits === 0);
        hits += secHits;
      });
      empty.hidden = hits > 0;
    }
    search.addEventListener('input', runSearch);
    search.addEventListener('keydown', (event) => { if (event.key === 'Escape') { search.value = ''; select(active); } });
    function refreshSearch() {
      if (search.value.trim()) runSearch();
    }
    window.addEventListener('i18n:change', refreshSearch);
    select(active);
    return { select, refreshSearch };
  }

  // ═══ 可拖拉的預覽寬度（2026-12-01 使用者：改成可調整的預覽窗）═══
  // 預覽與設定之間一條分隔線：拖動改預覽寬度、放開記住（每個畫面各記各的），雙擊回到預設。
  // 鍵盤也能調（左右鍵每次 24px），寬度夾在 320px 與「留給設定至少 380px」之間。
  const WIDTH_STORE_KEY = 'elitesand:oslim-stage-w:';
  const STAGE_MIN = 320;
  const PANEL_MIN = 380;
  function resizableStage(scope, shell, stage) {
    const handle = el('div', 'oslim-resizer', { role: 'separator', 'aria-orientation': 'vertical', tabindex: '0', 'data-i18n-title': 'outputSlim.resizeHint', 'data-i18n-aria-label': 'outputSlim.resizeHint' });
    handle.title = T('outputSlim.resizeHint');
    handle.setAttribute('aria-label', T('outputSlim.resizeHint'));
    stage.after(handle);
    function apply(px, availableWidth) {
      if (!px) { shell.style.removeProperty('--oslim-stage-w'); return false; }
      const width = Math.max(STAGE_MIN, Math.min(px, (availableWidth ?? shell.clientWidth) - PANEL_MIN));
      const value = `${Math.round(width)}px`;
      if (shell.style.getPropertyValue('--oslim-stage-w') === value) return false;
      shell.style.setProperty('--oslim-stage-w', value);
      return true;
    }
    let preferredWidth = 0;
    try { preferredWidth = Number(localStorage.getItem(WIDTH_STORE_KEY + scope)) || 0; } catch (_) { /* 使用預設寬度 */ }
    function save(px) {
      preferredWidth = Math.round(px);
      try { if (preferredWidth) localStorage.setItem(WIDTH_STORE_KEY + scope, String(preferredWidth)); else localStorage.removeItem(WIDTH_STORE_KEY + scope); } catch (_) { /* 只在這次有效 */ }
    }
    function resize(event) {
      if (shell.classList.contains('is-resizing')) {
        if (event?.type === 'resize' && shell.style.getPropertyValue('--oslim-stage-w')) apply(stage.getBoundingClientRect().width);
        return;
      }
      // Recompute from the operator's choice, not the temporary width of a clamped or stacked layout.
      if (!preferredWidth) return;
      const availableWidth = shell.clientWidth;
      if (availableWidth && apply(preferredWidth, availableWidth) && event?.type === 'resize') {
        window.PreviewScale?.apply?.();
      }
    }
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('view:change', resize);

    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const startW = stage.getBoundingClientRect().width;
      handle.setPointerCapture(event.pointerId);
      shell.classList.add('is-resizing');
      let frame = 0;
      const move = (e) => {
        apply(startW + (e.clientX - startX));
        // 拖動中就讓預覽跟著縮放（preview-scale.js 平常只聽視窗 resize）
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; window.PreviewScale?.apply?.(); });
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        shell.classList.remove('is-resizing');
        save(stage.getBoundingClientRect().width);
        window.dispatchEvent(new Event('resize'));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
    handle.addEventListener('dblclick', () => { apply(0); save(0); window.dispatchEvent(new Event('resize')); });
    handle.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const next = stage.getBoundingClientRect().width + (event.key === 'ArrowRight' ? 24 : -24);
      apply(next);
      save(stage.getBoundingClientRect().width);
      window.dispatchEvent(new Event('resize'));
    });
  }

  function section(numberKey, titleKey) {
    const sec = el('section', 'oslim-section');
    const head = el('div', 'oslim-section-head');
    head.appendChild(i18nNode('span', 'oslim-section-title', titleKey));
    sec.appendChild(head);
    return { sec, head };
  }

  // ═══ 歌詞畫面 ═══
  function slimLyrics() {
    const view = $('.view[data-view="settings"]');
    const stageBar = view && $('.settings-preview-bar', view);
    const body = view && $('.settings-body', view);
    const picker = $('#template-buttons');
    if (!view || !stageBar || !body || !picker) return;

    const shell = el('div', 'oslim');
    const stage = el('div', 'oslim-stage');
    const panel = el('aside', 'oslim-panel', { 'aria-label': T('outputSlim.panelLabel'), 'data-i18n-aria-label': 'outputSlim.panelLabel' });
    stage.appendChild(stageBar);
    // 先把外殼掛進文件：後面的 getElementById 才找得到已搬進新容器的元素
    shell.append(stage, panel);
    view.prepend(shell);
    resizableStage('lyrics', shell, stage);

    // 1 選一個樣子
    const s1 = section(1, 'outputSlim.pick');
    const s2 = section(2, 'outputSlim.quick');
    const s3 = section(3, 'outputSlim.wrong');
    panel.append(s1.sec, s2.sec, s3.sec);
    const presets = $('.lyric-preset-section');
    const tplHeading = $('.lyric-template-heading');
    s1.sec.appendChild(picker);
    if (tplHeading) { tplHeading.classList.add('oslim-hidden'); }
    const galleryFoot = el('div', 'oslim-section-foot');
    s1.sec.appendChild(galleryFoot);
    if (presets) {
      presets.classList.add('oslim-presets');
      galleryFoot.appendChild(presets);
      persistDetails(presets, 'lyrics:presets');
      // 摘要只留「儲存外觀」，長說明改滑鼠提示
      const sum = presets.querySelector('summary');
      const hint = sum && sum.querySelector('[data-i18n="lyricStyle.saveAppearanceHint"]');
      if (hint) { sum.title = hint.textContent.trim(); sum.setAttribute('data-i18n-title', 'lyricStyle.saveAppearanceHint'); }
    }
    // 萬聖咒字的七種效果是這個模板的主角，不能收在「哪裡不對？」裡讓人找不到：
    // 直接放在樣式縮圖正下方（只有選到萬聖咒字時才出現，lyric-extras.js 照舊切 hidden）
    const spellbookField = $('#spellbook-field');
    if (spellbookField) {
      spellbookField.classList.add('oslim-featured');
      s1.sec.appendChild(spellbookField);
    }
    // 匯入／管理客製模板不是常用功能：放在這一區最後面（custom-template-panel.js 的 placeUnderPicker 也照這個規則）
    ['ct-toolbar', 'ct-manage'].forEach((id) => { const node = document.getElementById(id); if (node) s1.sec.appendChild(node); });

    // 2 快速調整
    [
      $('#particle-fontsize-field'),
      $('#ls-color')?.closest('.field'),
      $('#font-family-fields'),
      // 燈牌模板不用一般字體欄，改用自己的字體選單（lyric-extras.js 依模板切 hidden）
      $('#lightboard-font-field'),
      $('#classic-only-display-mode'),
      $('#lyric-pos-field'),
    ].filter(Boolean).forEach((node) => s2.sec.appendChild(node));

    // 快速調整只留主字體：英文／數字字體、字重等細項移到「其他顯示選項」，
    // 並跟著原本的 #font-family-fields 一起被「依樣式隱藏」（舊程式只切換那個容器）
    const fontBox = $('#font-family-fields');
    const fontExtra = el('div', 'oslim-font-extra');
    if (fontBox) {
      // 英文字體等欄位是字型模組之後才動態插進來的：持續把「第一欄以外」的欄位搬過去
      const moveExtras = () => { Array.from(fontBox.children).slice(1).forEach((child) => fontExtra.appendChild(child)); };
      const syncFontExtra = () => { if (fontExtra.hidden !== fontBox.hidden) fontExtra.hidden = fontBox.hidden; };
      new MutationObserver(() => { moveExtras(); syncFontExtra(); }).observe(fontBox, { childList: true, attributes: true, attributeFilter: ['hidden'] });
      moveExtras();
      syncFontExtra();
    }

    // 3 哪裡不對？
    const byId = (id) => document.getElementById(id);
    const workspaceCard = (group) => document.querySelector(`#display-advanced-modal [data-settings-workspace-group="${group}"], .settings-workspace details[data-settings-workspace-group="${group}"][data-lyrics-search]`);
    const templateOnlyIds = [
      'columnflow-variant-field', 'columnflow-entrance-field', 'columnflow-placement-field', 'columnflow-max-lines-field',
      'jizura-typography-field', 'jizura-placement-field', 'jizura-flair-field', 'jizura-flashy-field', 'jizura-motion-field', 'jizura-parts-field', 'jizura-optin-field', 'jizura-interlude-field', 'jizura-backlayer-field', 'jizura-original-field', 'jizura-variation-field', 'lightboard-scroll-field',
      'particle-orient-field', 'particle-entrance-field', 'particle-effects-field',
      'paperstrip-orient-field', 'paperstrip-color-field', 'ktv-text-field',
      'typewriter-colors-field', 'tw-sticker-field',
    ];
    const displaySwitches = ['metronome-toggle', 'ls-traditional', 'ls-progress-bar']
      .map((id) => byId(id)?.closest('.switch-row')).filter(Boolean);
    const intents = [
      intent('readability', [byId('classic-only-advanced-effect-card')]),
      intent('blocking', [byId('lyric-pos-fine-wrap'), workspaceCard('layout'), byId('stage-safe-margin-field'), byId('columnflow-safe-margin-field'), byId('typewriter-padding-field')]),
      intent('motion', [byId('style-preset-field'), byId('style-tune-field'), byId('intensity-field')]),
      intent('templateOnly', templateOnlyIds.map(byId)),
      intent('more', [...displaySwitches, fontExtra, byId('particle-fontweight-field'), byId('romaji-xieyin-card'), workspaceCard('appearance advanced'), byId('audio-viz-card'), byId('ls-reset')]),
    ];
    intents.forEach((box) => s3.sec.appendChild(box));

    // 文字PV 專屬（2026-11-28 使用者：選項太多太亂）：常用的歌詞位置／華麗度／間奏畫面放最前面，
    // 其餘收進「進階設定」，後景層（要在 OBS 多開一個來源）自成一組；兩組預設收起。
    // 欄位本身、id 與「依模板顯示／隱藏」都不動，只換位置；子分組的顯示由 refresh() 依欄位 hidden 決定。
    const templateOnlyBody = intents[3].querySelector('.oslim-intent-body');
    function subGroup(id, titleKey, nodes) {
      const box = el('details', 'oslim-sub', { id });
      const summary = el('summary', 'oslim-sub-summary');
      summary.appendChild(i18nNode('span', 'oslim-sub-title', titleKey));
      const inner = el('div', 'oslim-sub-body');
      nodes.filter(Boolean).forEach((node) => inner.appendChild(node));
      box.append(summary, inner);
      persistDetails(box, `lyrics:sub:${id}`);
      return box;
    }
    const jizuraInterlude = byId('jizura-interlude-field');
    if (jizuraInterlude && templateOnlyBody.contains(jizuraInterlude)) {
      ['jizura-placement-field', 'jizura-flair-field', 'jizura-variation-field'].map(byId).filter(Boolean)
        .forEach((node) => templateOnlyBody.insertBefore(node, jizuraInterlude));
      const forcedNote = byId('jizura-flair-forced-note');
      if (forcedNote) forcedNote.classList.add('oslim-note');
      const advanced = subGroup('jizura-advanced', 'jizura.advancedTitle', [
        forcedNote,
        byId('jizura-motion-field'), byId('jizura-parts-field'), byId('jizura-original-field'),
        byId('jizura-optin-field'), byId('jizura-flashy-field'), byId('jizura-typography-field'),
      ]);
      const backGroup = subGroup('jizura-backlayer-group', 'jizura.backLayerTitle', [byId('jizura-backlayer-field')]);
      jizuraInterlude.after(advanced, backGroup);
    }

    // 保險：舊容器裡還留著控制項的欄位（之後新增、忘了分組的）一律收進「其他顯示選項」，
    // 不能因為舊容器被藏起來就讓設定消失（2026-10-04 實測漏了字重與燈牌字體）
    const moreBody = intents[4].querySelector('.oslim-intent-body');
    body.querySelectorAll('.field, .switch-row, details.card').forEach((node) => {
      if (!body.contains(node) || node.parentElement.closest('.field, .switch-row, details.card')) return;
      if (node.id === 'setlist-theme-field') return;
      if (node.querySelector('input:not([type="hidden"]), select, textarea')) moreBody.appendChild(node);
    });

    // 位置微調要在「擋到臉或字幕」裡；其他模組初始化時可能把它重新插回 #lyric-pos-field，
    // 所以盯著那個容器，一出現就搬回來（冪等，不管重建幾次結果都一樣）
    const blockingBody = intents[1].querySelector('.oslim-intent-body');
    const posField = byId('lyric-pos-field');
    const keepFine = () => {
      const fine = byId('lyric-pos-fine-wrap');
      if (fine && fine.parentElement !== blockingBody) blockingBody.prepend(fine);
    };
    if (posField) new MutationObserver(keepFine).observe(posField, { childList: true, subtree: true });
    keepFine();

    body.hidden = true;
    body.classList.add('oslim-retired');
    view.classList.add('has-oslim');
    // 原本的「詳細外觀設定」視窗內容已全部搬到「哪裡不對？」，入口卡片收起
    $('#btn-display-advanced')?.closest('.preview-detail-card')?.setAttribute('hidden', '');

    hintsToTooltips(panel);
    persistIntentAccordion('lyrics', panel, intents);
    tabsAndSearch('lyrics', panel, [
      { key: 'pick', labelKey: 'outputSlim.tabPick', sec: s1.sec },
      { key: 'quick', labelKey: 'outputSlim.quick', sec: s2.sec },
      { key: 'fine', labelKey: 'outputSlim.tabFine', sec: s3.sec },
    ]);

    // 「{目前樣式}專屬」：標題跟著目前樣式；沒有專屬設定時整組藏起來
    const templateOnly = intents[3];
    function refresh() {
      const active = picker.querySelector('.lyric-template-card.active strong');
      const q = templateOnly.querySelector('.oslim-intent-q');
      const title = T('outputSlim.templateOnly.q', { name: active ? active.textContent.trim() : '' });
      if (q && q.textContent !== title) q.textContent = title;
      // 子分組裡的欄位全被「依模板隱藏」時整組藏起來（說明列不算），換到別的模板才不會留下空的「進階設定」
      panel.querySelectorAll('.oslim-sub').forEach((box) => {
        const any = Array.from(box.querySelector('.oslim-sub-body').children).some((node) => !node.hidden && !node.classList.contains('oslim-note'));
        if (box.hidden !== !any) box.hidden = !any;
      });
      refreshIntents(panel);
    }
    let timer = 0;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 30); };
    new MutationObserver(schedule).observe(panel, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    window.addEventListener('i18n:change', schedule);
    document.addEventListener('view:change', schedule);
    refresh();
  }

  // ═══ 歌單畫面 ═══
  // 原本：左欄模板＋右欄「快速調整」一長串（依版型顯示／隱藏）＋「詳細設定」視窗 10 張卡。
  // 現在：跟歌詞畫面同一套三層；元素照舊由 app-setlist-panel.js 依版型切 hidden，這裡只負責擺放。
  function slimSetlist() {
    const view = $('.view[data-view="setlist"]');
    const split = view && $('.setlist-split', view);
    const stageBar = split && $(':scope > .setlist-preview-bar', split);
    const main = split && $(':scope > .setlist-main', split);
    const layoutField = $('.setlist-layout-field', view || document);
    const collapse = document.getElementById('setlist-style-collapse');
    const modal = document.getElementById('setlist-advanced-modal');
    if (!view || !stageBar || !main || !layoutField || !collapse || !modal) return;

    const byId = (id) => document.getElementById(id);
    const fieldOf = (id) => byId(id)?.closest('.field, .switch-row');
    const cards = Array.from(modal.querySelectorAll('.mw-settings > details.card-collapse'));
    const cardBy = (summaryInput) => cards.find((d) => d.querySelector(summaryInput)) || null;

    const shell = el('div', 'oslim oslim--setlist');
    const stage = el('div', 'oslim-stage');
    const panel = el('aside', 'oslim-panel', { 'aria-label': T('outputSlim.setlistPanelLabel'), 'data-i18n-aria-label': 'outputSlim.setlistPanelLabel' });
    stage.appendChild(stageBar);
    shell.append(stage, panel);
    split.parentElement.insertBefore(shell, split);
    resizableStage('setlist', shell, stage);

    const s1 = section(1, 'outputSlim.pickLayout');
    const s2 = section(2, 'outputSlim.quick');
    const s3 = section(3, 'outputSlim.wrong');
    panel.append(s1.sec, s2.sec, s3.sec);

    // 1 選一個版型：三組縮圖攤平成一格，直接全展開不收起（分頁後不佔其他設定空間）
    s1.sec.appendChild(layoutField);
    layoutField.querySelectorAll('.setlist-layout-group-title, .setlist-layout-heading, #setlist-sizing-hint')
      .forEach((n) => n.classList.add('oslim-hidden'));
    const galleryFoot = el('div', 'oslim-section-foot');
    s1.sec.appendChild(galleryFoot);
    const presets = collapse.querySelector('.setlist-quick-presets');
    if (presets) {
      presets.classList.add('oslim-presets');
      galleryFoot.appendChild(presets);
      persistDetails(presets, 'setlist:presets');
    }

    // 2 快速調整：顯示模式、未演唱時顯示、大小、配色、歌手名字、唱過的歌
    [
      fieldOf('sls-display-mode'),
      fieldOf('setlist-idle-layout'),
      fieldOf('sls-scale'), fieldOf('sls-scene-scale'),
      fieldOf('sls-accent'), fieldOf('sls-note-now-color'),
      // 極簡歌單的外觀／跑馬燈速度／曲序（只在選到這個版型時顯示）
      fieldOf('sls-minimal-skin'),
      // 單曲看板的外觀／對齊／待機文字與閒聊歌單
      fieldOf('sls-now-skin'),
      // 沒播歌時的待機文字（所有版型；單曲看板與其他版型各有一個開關，依版型輪流顯示）
      fieldOf('sls-now-idle-show'), fieldOf('sls-idle-slot-show'), byId('sls-idle-text-field'),
      fieldOf('sls-show-artist'),
      fieldOf('sls-show-key'),
      fieldOf('sls-done-opacity'), fieldOf('sls-strikethrough'),
    ].filter(Boolean).forEach((node) => s2.sec.appendChild(node));

    // 3 哪裡不對？
    const intents = [
      intent('sl.readability', [fieldOf('sls-readability-guard'), fieldOf('sls-card-color'), fieldOf('sls-text-theme'),
        cardBy('#sls-text-sec'), cardBy('#sls-blur')]),
      intent('sl.sizeLayout', [fieldOf('sls-size-now'), cardBy('#sls-font-display'), cardBy('#sls-radius'), cardBy('#sls-line-height')]),
      intent('sl.labels', [fieldOf('sls-show-upcoming'), cardBy('#sls-show-number'), cardBy('#sls-label-now')]),
      intent('templateOnly', [fieldOf('sls-round-decor'), fieldOf('sls-flap-stops'), fieldOf('sls-glow-header'),
        cardBy('#sls-scene-x'), ...cards.filter((d) => d.getAttribute('data-sl-scope') === 'classic')]),
    ];
    // 其他：還沒被分走的卡片全部收這裡——寧可多一組，也不能讓哪個設定消失
    const used = new Set(intents.flatMap((box) => Array.from(box.querySelectorAll('.oslim-intent-body > *'))));
    intents.push(intent('sl.more', [...cards.filter((d) => !used.has(d)), byId('sls-reset')]));
    intents.forEach((box) => s3.sec.appendChild(box));

    main.hidden = true;
    main.classList.add('oslim-retired');
    stageBar.querySelector('.preview-detail-card')?.setAttribute('hidden', '');
    hintsToTooltips(panel);
    persistIntentAccordion('setlist', panel, intents);
    const { refreshSearch } = tabsAndSearch('setlist', panel, [
      { key: 'pick', labelKey: 'outputSlim.tabPickLayout', sec: s1.sec },
      { key: 'quick', labelKey: 'outputSlim.quick', sec: s2.sec },
      { key: 'fine', labelKey: 'outputSlim.tabFine', sec: s3.sec },
    ]);

    const templateOnly = intents[3];
    function refresh() {
      const active = layoutField.querySelector('.setlist-layout-card.is-selected strong, .setlist-layout-card[aria-checked="true"] strong');
      const q = templateOnly.querySelector('.oslim-intent-q');
      const title = T('outputSlim.templateOnly.q', { name: active ? active.textContent.trim() : '' });
      if (q && q.textContent !== title) q.textContent = title;
      refreshIntents(panel);
    }
    let timer = 0;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 30); };
    new MutationObserver(schedule).observe(panel, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-checked'] });
    window.addEventListener('i18n:change', schedule);
    document.addEventListener('view:change', schedule);
    refresh();
    return refreshSearch;
  }

  slimLyrics();
  const refreshSetlistSearch = slimSetlist();
  window.OutputSlim = { refreshIntents, refreshSetlistSearch };
})();
