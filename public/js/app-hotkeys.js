/**
 * 面板快捷鍵：監聽鍵盤、執行動作，以及「一般設定 → 快捷鍵」卡片的自訂按鍵。
 *
 * 動作一律走面板上現成的按鈕或 AppShared 函式，行為跟手動操作完全一樣
 * （播放/上下首/緊急隱藏都會照常同步到 OBS 與遙控器）。
 *
 * 設定存放：桌面版存在主程序（userData/hotkeys.json），全域那份也由主程序註冊；
 * 瀏覽器開的面板沒有全域快捷鍵，面板內那份存在 localStorage。
 */
(function () {
  'use strict';

  const H = window.Hotkeys;
  const shared = window.AppShared;
  if (!H || !shared) return;

  const shellApi = window.ElitesandShell && window.ElitesandShell.hotkeys;
  // 人聲混音只在 Windows 桌面版可用。VocalDesk 比快捷鍵晚載入，先看 preload 的能力。
  const platform = window.navigator?.userAgentData?.platform || window.navigator?.platform;
  const vocalAvailable = typeof window.electronVocal?.invoke === 'function' && (!platform || /^Win/i.test(platform));
  const isVocalAction = (id) => id.startsWith('vocal-');
  // Role selectors keep focus after a change. Allow a bound role shortcut
  // there, without stealing typing or unmodified native select navigation.
  const roleSelector = el => el?.id === 'vx-role' || el?.id === 'vx-quick-role';
  // 桌面版但主程序沒有啟用全域快捷鍵（測試用無頭模式、Spout 實驗版）時，全域欄要跟瀏覽器一樣停用。
  let globalAvailable = !!shellApi;
  const t = (key, vars) => (window.I18n && typeof window.I18n.t === 'function' ? window.I18n.t(key, vars) : key);
  const toast = (message, type) => { if (typeof shared.showToast === 'function') shared.showToast(message, type); };
  const dom = shared.dom || {};

  let config = H.defaults();
  let results = {};
  let recording = null; // { id, scope, button }
  const recordedPresses = new Set();

  // ─── 動作 ───
  function click(el) { if (el && !el.disabled) el.click(); }

  // 播放模式的偏移只屬於播放器這首；不要讓快捷鍵按到底下直播準備區的按鈕。
  function offsetButton(liveButton, playerSelector) {
    return window.PlayerMode?.isActive()
      ? document.querySelector(`#player-mode-screen ${playerSelector}`) : liveButton;
  }

  function seekShortcut(seconds) {
    const player = window.PlayerMode;
    if (player?.handleSeekShortcut?.(seconds) || player?.isActive?.()) return;
    shared.seekBy?.(seconds);
  }

  const RUN = {
    'play-toggle': (event) => event && typeof shared.clickPlayFromControl === 'function'
      ? shared.clickPlayFromControl(event) : click(dom.btnPlay),
    next: () => click(dom.btnNext),
    prev: () => click(dom.btnPrev),
    'seek-forward': () => seekShortcut(5),
    'seek-back': () => seekShortcut(-5),
    'volume-up': () => showVolume(shared.adjustVolume && shared.adjustVolume(10)),
    'volume-down': () => showVolume(shared.adjustVolume && shared.adjustVolume(-10)),
    'mute-toggle': () => showVolume(shared.toggleMute && shared.toggleMute()),
    'pitch-up': () => click(document.getElementById('pitch-up')),
    'pitch-down': () => click(document.getElementById('pitch-down')),
    'pitch-reset': () => click(document.getElementById('pitch-reset')),
    'lyrics-hide': () => click(dom.btnEmergency),
    'align-first': () => click(document.getElementById('offset-align')),
    'offset-plus': () => click(offsetButton(dom.offsetPlus01, '[data-pm-offset="0.1"]')),
    'offset-minus': () => click(offsetButton(dom.offsetMinus01, '[data-pm-offset="-0.1"]')),
    'offset-reset': () => click(offsetButton(dom.offsetReset, '#pm-offset-reset')),
    'restart-track': () => shared.seekBy && shared.seekBy(-1e9),
    'vocals-toggle': () => toggleVocals(),
    'metronome-toggle': () => click(dom.metronomeToggle),
    'christmas-card': () => click(document.getElementById('christmas-card-send')),
    'vocal-talk': () => window.VocalDesk?.switchRole('talk'),
    'vocal-sing': () => window.VocalDesk?.switchRole('sing'),
    'vocal-auto': () => window.VocalDesk?.switchRole('auto'),
    'show-help': () => openHelp(),
  };
  for (let i = 0; i < 20; i += 1) RUN[`template-${i + 1}`] = () => applyTemplateSlot(i);

  // 快捷模板 N：使用者只建了 count 個時，超過的號碼視同不存在（按鍵不攔、表格不顯示）
  function templateSlotNumber(id) {
    const match = /^template-(\d+)$/.exec(id);
    return match ? Number(match[1]) : 0;
  }
  function templateSlotExists(id) {
    const n = templateSlotNumber(id);
    if (!n) return true;
    return !!window.QuickTemplates && n <= window.QuickTemplates.count();
  }

  // 原唱人聲開關：只有開了 AI 人聲分離的歌才有人聲音量滑桿；跟音量一樣走滑桿的 input，
  // 所以會照常記住音量。關掉前的音量記在這裡，再按一次還原。
  const vocalsSlider = document.getElementById?.('separation-vocals-volume');
  const VOCALS_RESTORE_KEY = 'vk-separation-vocals-hotkey-restore-percent';
  let vocalsBeforeOff = null;
  let restoreStorageUnavailable = false;
  let vocalsHotkeyInput = null;

  function getVocalsRestore() {
    if (!restoreStorageUnavailable) {
      try {
        const saved = localStorage.getItem(VOCALS_RESTORE_KEY);
        const percent = /^[1-9]\d{0,2}$/.test(saved) ? Number(saved) : 0;
        return percent > 0 && percent <= Number(vocalsSlider.max) ? percent : null;
      } catch (_) { restoreStorageUnavailable = true; }
    }
    return vocalsBeforeOff;
  }

  function setVocalsRestore(value) {
    vocalsBeforeOff = value;
    if (restoreStorageUnavailable) return;
    try {
      if (value === null) localStorage.removeItem(VOCALS_RESTORE_KEY);
      else localStorage.setItem(VOCALS_RESTORE_KEY, String(value));
    } catch (_) { restoreStorageUnavailable = true; }
  }

  // 手動調整的人聲音量不是上一輪快捷鍵關閉的狀態，不要再套回舊值。
  vocalsSlider?.addEventListener?.('input', (event) => {
    if (event !== vocalsHotkeyInput && getVocalsRestore() !== null) setVocalsRestore(null);
  });

  function toggleVocals() {
    const row = document.getElementById('separation-vocals-row');
    if (!vocalsSlider || !row || row.hidden) { toast(t('hotkeys.toast.noVocals')); return; }
    const current = parseInt(vocalsSlider.value, 10) || 0;
    // 沒有快捷鍵關閉前的音量（例如手動拉到 0）時，重開用滑桿預設值，不跳到 100%。
    const next = current > 0 ? 0 : (getVocalsRestore() ?? Number(vocalsSlider.defaultValue));
    setVocalsRestore(current > 0 ? current : null);
    vocalsSlider.value = String(next);
    vocalsHotkeyInput = new Event('input', { bubbles: true });
    try { vocalsSlider.dispatchEvent(vocalsHotkeyInput); } finally { vocalsHotkeyInput = null; }
    toast(t(next > 0 ? 'hotkeys.toast.vocalsOn' : 'hotkeys.toast.vocalsOff'));
  }

  // 快捷模板在 quick-templates.js；它比這支晚初始化也沒關係，按下去的當下才去找。
  function applyTemplateSlot(index) {
    if (window.QuickTemplates) window.QuickTemplates.apply(index);
    else toast(t('quickTemplates.toast.notReady'));
  }

  function showVolume(value) {
    if (typeof value === 'number') toast(t('hotkeys.toast.volume', { value }));
  }

  function run(id, event) {
    const fn = RUN[id];
    if (!fn) return false;
    if (isVocalAction(id) && (!vocalAvailable || typeof window.VocalDesk?.switchRole !== 'function')) return false;
    try { fn(event); } catch (error) { console.warn('[Hotkeys] action failed:', id, error); }
    return true;
  }

  // ─── 面板內：鍵盤監聽 ───
  // 面板的對話框是靠 hidden 屬性開關（modal-focus.js 也是這樣判斷）。
  function modalOpen(id) {
    const allowDesk = isVocalAction(id);
    return [...document.querySelectorAll('.modal, .tour-welcome-layer, .eula-gate, dialog[open]')]
      .some((el) => !(allowDesk && el.id === 'vocal-desk') && !el.hidden && el.getClientRects().length > 0);
  }

  function findInApp(combo) {
    const id = H.ACTION_IDS.find((action) => config.inApp[action] === combo);
    if (!id || !templateSlotExists(id)) return null;
    // 同一個組合鍵也綁成全域快捷鍵時，按下去會由全域那邊執行一次，這裡不再重複。
    if (shellApi && results[id] === 'ok' && config.global[id] === combo) return null;
    return id;
  }

  document.addEventListener('keydown', (event) => {
    if (recording || event.defaultPrevented || event.isComposing) return;
    const combo = H.fromEvent(event);
    if (!combo) return;
    // 導覽會把焦點移到「下一步」或「繼續導覽」等按鈕。空白鍵交給瀏覽器按下它，不切換播放。
    if (combo === 'Space' && event.target?.closest?.('#tour-root:not([hidden]) button')) return;
    const parsed = H.parse(combo);
    // 錄製時一直按著同一個鍵不等於要執行；新的 keydown（甚至遺失 keyup 時）才解開。
    if (!event.repeat) recordedPresses.delete(parsed.code);
    const typing = H.isTypingTarget(event.target);
    // 正在打字時，只有帶 Ctrl/Alt/Win 的組合鍵有效；空白鍵、方括號這類單鍵要留給輸入框。
    if (typing && !(parsed.mods.has('Ctrl') || parsed.mods.has('Alt') || parsed.mods.has('Meta'))) return;
    // 直播清單的「清除全部」要走原生按鈕與現有確認，不觸發播放快捷鍵。
    const clear = dom.btnPlaylistClear;
    if (combo === 'Space' && !event.repeat && clear &&
        event.target === clear && document.activeElement === clear &&
        clear.matches('button:enabled') && clear.closest('.view.is-active[data-view="karaoke"]') &&
        !clear.closest('[hidden], [inert]') && clear.getClientRects().length > 0 &&
        findInApp(combo) === 'play-toggle') return;
    // 在批次選取的勾選框上，空白鍵交給瀏覽器勾選，不要讓直播意外起播或暫停。
    if (combo === 'Space' && event.target?.type === 'checkbox'
        && event.target.classList?.contains('pi-select') && dom.playlist?.contains(event.target)) return;
    // 預覽開關是原生 checkbox，空白鍵應切換預覽，不是播放／暫停歌曲。
    if (combo === 'Space' && event.target?.matches?.('#tpl-preview-toggle, #sl-tpl-preview-toggle')) return;
    const id = findInApp(combo);
    if (!id || modalOpen(id)) return;
    // The focused OBS card-layout canvas already uses Shift+Left/Right to nudge 5%.
    if ((id === 'seek-forward' || id === 'seek-back') &&
        (combo === 'Shift+ArrowLeft' || combo === 'Shift+ArrowRight') &&
        event.target === document.activeElement && event.target?.matches?.('#pc-view-body .pc-layout-canvas')) return;
    if (isVocalAction(id) && (!vocalAvailable || (typing && !roleSelector(event.target)))) return;
    // 讓主播用空白鍵勾選或取消「留言上畫面」，不切換直播播放狀態。
    if (combo === 'Space' && id === 'play-toggle' && event.target === document.activeElement &&
        event.target?.matches?.('#public-request-pending-list input[type="checkbox"][data-postcard-toggle]:enabled')) return;
    // 焦點在緊急隱藏時，Space 要按下這顆原生按鈕，不能誤觸播放／暫停。
    if (combo === 'Space' && id === 'play-toggle' && dom.btnEmergency && event.target === dom.btnEmergency) return;
    // The card theatre focuses native Flip / Skip buttons as its phase changes.
    // Let Space activate the focused theatre button, not the live transport below.
    if (combo === 'Space' && id === 'play-toggle' && event.target === document.activeElement &&
        event.target?.matches?.('#pc-theatre button:enabled') && !event.target.closest('[hidden], [inert]') &&
        event.target.getClientRects().length) return;
    if (id === 'play-toggle') {
      const playerAction = window.PlayerMode?.handlePanelPlayShortcut?.(event, combo === 'Space');
      if (playerAction === 'native') return;
      if (playerAction === true) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat && recordedPresses.has(parsed.code)) return;
    if (event.repeat && !['seek-forward', 'seek-back', 'volume-up', 'volume-down', 'offset-plus', 'offset-minus', 'pitch-up', 'pitch-down'].includes(id)) return;
    run(id, event);
  }, true);

  document.addEventListener('keyup', (event) => {
    recordedPresses.delete(event.code || event.key);
  }, true);

  // ─── 全域：主程序送來的動作 ───
  if (shellApi && typeof shellApi.onTrigger === 'function') {
    shellApi.onTrigger((id) => {
      if (!H.ACTION_IDS.includes(id) || !templateSlotExists(id)) return;
      if (isVocalAction(id)) {
        if (recording) return;
        // 切到 OBS 後 activeElement 仍可能是上一次輸入的欄位。
        const focused = document.activeElement;
        if (document.hasFocus() && ((H.isTypingTarget(focused) && !roleSelector(focused)) || modalOpen(id))) return;
      }
      run(id);
    });
  }

  // ─── 設定讀寫 ───
  function readLocal() {
    try { return JSON.parse(localStorage.getItem(H.STORAGE_KEY) || 'null'); } catch (_) { return null; }
  }

  async function load() {
    if (shellApi) {
      try {
        const state = await shellApi.get();
        if (state && state.available === false) globalAvailable = false;
        if (state && state.config) {
          config = H.normalize(state.config);
          results = state.results || {};
        } else {
          // 第一次用桌面版：把預設（含媒體鍵）交給主程序註冊。
          config = H.normalize(readLocal());
          await save();
        }
      } catch (error) {
        console.warn('[Hotkeys] desktop settings unavailable:', error);
        config = H.normalize(readLocal());
      }
    } else {
      config = H.normalize(readLocal());
    }
    render();
  }

  async function save() {
    try { localStorage.setItem(H.STORAGE_KEY, JSON.stringify(config)); } catch (_) { /* 無痕模式：只在這次有效 */ }
    if (!shellApi) return;
    try {
      const state = await shellApi.set({ config, accelerators: H.globalAccelerators(config) });
      results = (state && state.results) || {};
    } catch (error) {
      console.warn('[Hotkeys] desktop settings could not be saved:', error);
    }
  }

  // ─── 設定卡片 ───
  const table = document.getElementById('hotkeys-table');
  const resetBtn = document.getElementById('hotkeys-reset');
  const globalNote = document.getElementById('hotkeys-global-note');
  const errorLine = document.getElementById('hotkeys-error');

  function setError(message) {
    if (!errorLine) return;
    errorLine.textContent = message || '';
    errorLine.hidden = !message;
  }

  function keyButton(id, scope) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hotkey-key';
    button.dataset.action = id;
    button.dataset.scope = scope;
    const combo = config[scope][id];
    button.textContent = combo ? H.label(combo) : t('hotkeys.unset');
    button.classList.toggle('is-unset', !combo);
    if (scope === 'global') {
      if (!globalAvailable || H.isInAppOnly(id)) button.disabled = true;
      if (H.isInAppOnly(id)) { button.textContent = '—'; button.title = t('hotkeys.inAppOnly'); }
      else if (combo && results[id] === 'taken') {
        button.classList.add('is-taken');
        button.title = t('hotkeys.taken');
      }
    }
    return button;
  }

  function render() {
    if (!table) return;
    const body = table.tBodies[0] || table.createTBody();
    body.textContent = '';
    const qt = window.QuickTemplates;
    for (const id of H.ACTION_IDS) {
      if (!vocalAvailable && isVocalAction(id)) continue;
      const slotNumber = templateSlotNumber(id);
      if (slotNumber && !templateSlotExists(id)) continue;
      const row = body.insertRow();
      const name = row.insertCell();
      name.textContent = t(`hotkeys.action.${id}`);
      if (slotNumber) {
        row.className = 'hotkey-template-row';
        const tools = document.createElement('div');
        tools.className = 'hotkey-template-tools';
        tools.appendChild(templateSelect(slotNumber - 1));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn btn-sm btn-ghost hotkey-template-remove';
        remove.dataset.slot = String(slotNumber - 1);
        remove.textContent = t('quickTemplates.remove');
        remove.setAttribute('aria-label', t('quickTemplates.removeLabel', { n: slotNumber }));
        tools.appendChild(remove);
        name.appendChild(tools);
      }
      for (const scope of H.SCOPES) row.insertCell().appendChild(keyButton(id, scope));
      // 最後一個快捷模板後面放「新增」
      if (slotNumber && qt && slotNumber === qt.count()) body.appendChild(addTemplateRow(qt));
    }
    // 一個都沒有時，「新增」放在快捷模板原本的位置（快捷鍵一覽之前）
    if (qt && qt.count() === 0) {
      const helpRow = body.querySelector('.hotkey-key[data-action="show-help"]')?.closest('tr');
      body.insertBefore(addTemplateRow(qt), helpRow || null);
    }
    if (globalNote) globalNote.hidden = globalAvailable;
  }

  function addTemplateRow(qt) {
    const row = document.createElement('tr');
    row.className = 'hotkey-template-add-row';
    const cell = document.createElement('td');
    cell.colSpan = 3;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm hotkey-template-add';
    button.textContent = t('quickTemplates.add', { count: qt.count(), max: qt.MAX_SLOTS });
    button.disabled = qt.count() >= qt.MAX_SLOTS;
    cell.appendChild(button);
    row.appendChild(cell);
    return row;
  }

  function templateSelect(index) {
    const select = document.createElement('select');
    select.className = 'input hotkey-template-select';
    select.dataset.slot = String(index);
    select.setAttribute('aria-label', t('quickTemplates.slotLabel', { n: index + 1 }));
    const qt = window.QuickTemplates;
    const none = document.createElement('option');
    none.value = '';
    none.textContent = t('quickTemplates.choose');
    select.appendChild(none);
    if (!qt) { select.disabled = true; return select; }
    const current = qt.slots()[index];
    const ids = qt.availableIds();
    // 已存但目前下架的模板仍列出來，避免一打開設定就看起來像被清掉
    if (current && !ids.includes(current)) ids.push(current);
    for (const id of ids) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = qt.templateName(id);
      select.appendChild(option);
    }
    select.value = current || '';
    return select;
  }

  function stopRecording(restoreFocus = false) {
    if (!recording) return;
    const { button, id, scope } = recording;
    const wasFocused = restoreFocus && document.activeElement === button;
    button.classList.remove('is-recording');
    recording = null;
    document.removeEventListener('keydown', onRecordKey, true);
    render();
    if (wasFocused) {
      const replacement = table?.querySelector(`.hotkey-key[data-action="${id}"][data-scope="${scope}"]`);
      if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
    }
  }

  function onRecordKey(event) {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    const { id, scope } = recording;
    const noMods = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
    if (noMods && event.code === 'Escape') { setError(''); stopRecording(true); return; }
    if (noMods && (event.code === 'Backspace' || event.code === 'Delete')) {
      config[scope][id] = '';
      setError('');
      stopRecording();
      void save().then(render);
      return;
    }
    const combo = H.fromEvent(event);
    if (!combo) return; // 只按了修飾鍵：繼續等
    if (scope === 'inApp' && event.repeat && recordedPresses.has(H.parse(combo)?.code)) return;
    const problem = H.validate(combo, scope);
    if (problem) { setError(t(`hotkeys.error.${problem}`)); return; }
    const other = H.conflict(config, scope, combo, id);
    if (other) { setError(t('hotkeys.error.conflict', { action: t(`hotkeys.action.${other}`) })); return; }
    config[scope][id] = combo;
    if (scope === 'inApp') recordedPresses.add(H.parse(combo).code);
    setError('');
    stopRecording();
    void save().then(render);
  }

  if (table) {
    table.addEventListener('change', (event) => {
      const select = event.target.closest('.hotkey-template-select');
      if (!select || !window.QuickTemplates) return;
      window.QuickTemplates.setSlot(Number(select.dataset.slot), select.value);
    });
    table.addEventListener('click', (event) => {
      if (event.target.closest('.hotkey-template-add')) {
        if (window.QuickTemplates && window.QuickTemplates.addSlot()) {
          // 新增後把焦點放到新那列的選單，直接挑模板
          setTimeout(() => {
            const selects = table.querySelectorAll('.hotkey-template-select');
            const last = selects[selects.length - 1];
            if (last) { last.closest('tr')?.scrollIntoView({ block: 'nearest' }); last.focus(); }
          }, 0);
        }
        return;
      }
      const removeButton = event.target.closest('.hotkey-template-remove');
      if (removeButton) {
        if (window.QuickTemplates) window.QuickTemplates.removeSlot(Number(removeButton.dataset.slot));
        return;
      }
      const button = event.target.closest('.hotkey-key');
      if (!button || button.disabled) return;
      if (recording) stopRecording();
      const target = table.querySelector(`.hotkey-key[data-action="${button.dataset.action}"][data-scope="${button.dataset.scope}"]`);
      if (!target) return;
      recording = { id: target.dataset.action, scope: target.dataset.scope, button: target };
      target.classList.add('is-recording');
      target.textContent = t('hotkeys.recording');
      setError('');
      document.addEventListener('keydown', onRecordKey, true);
    });
    table.addEventListener('focusout', (event) => {
      if (recording && event.target === recording.button) stopRecording();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      stopRecording();
      config = H.defaults();
      setError('');
      await save();
      render();
      toast(t('hotkeys.resetDone'), 'success');
    });
  }

  // ─── 快捷鍵一覽（預設 ?）───
  let help = null;
  function buildHelp() {
    const modal = document.createElement('div');
    modal.id = 'hotkeys-help-modal';
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'hotkeys-help-title');
    modal.hidden = true;
    modal.innerHTML = '<div class="modal-card hotkeys-help-card" role="document"><div class="modal-head"><h3 id="hotkeys-help-title"></h3>'
      + '<button type="button" class="btn btn-sm btn-ghost hotkeys-help-close"></button></div>'
      + '<div class="modal-body"><dl class="hotkeys-help-list"></dl><p class="field-hint hotkeys-help-foot"></p></div></div>';
    modal.addEventListener('click', (event) => {
      if (event.target === modal || event.target.closest('.hotkeys-help-close')) closeHelp();
    });
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeHelp(); }
    });
    document.body.appendChild(modal);
    return modal;
  }
  function fillHelp() {
    help.querySelector('#hotkeys-help-title').textContent = t('hotkeys.helpTitle');
    help.querySelector('.hotkeys-help-close').textContent = t('hotkeys.helpClose');
    help.querySelector('.hotkeys-help-foot').textContent = t('hotkeys.helpFoot');
    const list = help.querySelector('.hotkeys-help-list');
    list.textContent = '';
    for (const id of H.ACTION_IDS) {
      if (!vocalAvailable && isVocalAction(id)) continue;
      const keys = [config.inApp[id], config.global[id]].filter(Boolean).map(H.label);
      if (!keys.length) continue;
      const dt = document.createElement('dt');
      dt.textContent = t(`hotkeys.action.${id}`);
      const slot = /^template-(\d+)$/.exec(id);
      const slotTemplate = slot && window.QuickTemplates ? (window.QuickTemplates.slots()[Number(slot[1]) - 1] || '') : '';
      if (slot && !slotTemplate) continue;
      if (slotTemplate) dt.textContent = t('quickTemplates.helpEntry', { action: t(`hotkeys.action.${id}`), name: window.QuickTemplates.templateName(slotTemplate) });
      const dd = document.createElement('dd');
      for (const label of [...new Set(keys)]) {
        const kbd = document.createElement('kbd');
        kbd.textContent = label;
        dd.appendChild(kbd);
      }
      list.append(dt, dd);
    }
  }
  function openHelp() {
    if (!help) help = buildHelp();
    fillHelp();
    help.hidden = false;
    help.querySelector('.hotkeys-help-close').focus();
  }
  function closeHelp() {
    if (help) help.hidden = true;
  }

  window.addEventListener('i18n:change', () => { if (!recording) render(); if (help && !help.hidden) fillHelp(); });
  // 模板清單要等歌詞設定載入後才完整（季節模板可能被收起）；槽位在別處改了也要同步選單
  window.addEventListener('lyric-templates:ready', () => { if (!recording) render(); });
  // 槽位改了只更新選單的值，不整張重畫（重畫會讓剛用鍵盤選完的選單失去焦點）；
  // 新增／移除才整張重畫。移除時最後一個號碼消失，它的全域快捷鍵要放掉，不再佔著按鍵。
  window.addEventListener('quick-templates:change', (event) => {
    if (!table || !window.QuickTemplates) return;
    const detail = event.detail || {};
    if (detail.removedNumber) {
      const id = `template-${detail.removedNumber}`;
      if (config.global[id]) { config.global[id] = ''; void save().then(render); }
      else render();
      return;
    }
    if (detail.added) { render(); return; }
    if (detail.slotCountChanged) { if (!recording) render(); return; }
    const current = window.QuickTemplates.slots();
    table.querySelectorAll('.hotkey-template-select').forEach((select) => {
      const value = current[Number(select.dataset.slot)] || '';
      if (select.value !== value) select.value = value;
    });
  });

  // 面板提示只顯示能用的按鍵，設定卡片仍保留被其他程式佔用的全域鍵供修改。
  function getBindingLabel(id) {
    if (!H.ACTION_IDS.includes(id) || !templateSlotExists(id)) return '';
    if (isVocalAction(id) && !vocalAvailable) return '';
    const global = globalAvailable && results[id] === 'ok' ? config.global[id] : '';
    return H.label(config.inApp[id] || global);
  }

  window.AppHotkeys = Object.freeze({ run, getConfig: () => H.normalize(config), getBindingLabel });
  void load();
})();
