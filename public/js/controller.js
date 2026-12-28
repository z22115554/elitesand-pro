/**
 * Elitesand Pro 遙控器模式主程式 v3 (Phase 5)
 * 手機優化的遠端控制介面
 * 
 * Phase 5 增強：
 * - ⏱ 時間偏移 +/- 按鈕
 * - 📝 手動歌詞補救（上傳/貼上）
 * - 📋 播放列表狀態徽章（✅ 手動匯入、offset）
 * - 🔔 Toast 通知
 */
(function () {
  'use strict';

  const { formatTime, escapeHtml, safeHttpUrl } = SharedUtils;
  const t = (key, values) => (
    typeof window !== 'undefined' && window.I18n ? window.I18n.t(key, values) : key
  );

  // ─── 初始化 Socket ───
  SocketClient.init('remote');

  SocketClient.on('auth:access-required', () => {
    const notice = document.getElementById('controller-pairing-notice');
    if (notice) notice.hidden = false;
  });
  SocketClient.on('auth:ok', () => {
    const notice = document.getElementById('controller-pairing-notice');
    if (notice) notice.hidden = true;
  });

  // 初始化錯誤處理系統
  if (typeof ErrorHandler !== 'undefined') {
    ErrorHandler.init();
  }

  // ─── DOM 引用 ───
  const dom = {
    connectionStatus: document.getElementById('connection-status'),
    connectionText: document.getElementById('connection-text'),
    albumArt: document.getElementById('album-art'),
    trackTitle: document.getElementById('track-title'),
    trackArtist: document.getElementById('track-artist'),
    trackNext: document.getElementById('track-next'),
    timeCurrent: document.getElementById('time-current'),
    timeTotal: document.getElementById('time-total'),
    progressTrack: document.getElementById('progress-track'),
    progressFill: document.getElementById('progress-fill'),
    btnPrev: document.getElementById('btn-prev'),
    btnPlay: document.getElementById('btn-play'),
    playIcon: document.getElementById('play-icon'),
    btnNext: document.getElementById('btn-next'),
    btnEmergency: document.getElementById('btn-emergency'),
    playlistToggle: document.getElementById('playlist-toggle'),
    playlist: document.getElementById('playlist'),
    toggleArrow: document.getElementById('toggle-arrow'),
    // Phase 5: Offset
    offsetDisplay: document.getElementById('offset-display'),
    offsetPlus05: document.getElementById('offset-plus05'),
    offsetMinus05: document.getElementById('offset-minus05'),
    offsetPlus01: document.getElementById('offset-plus01'),
    offsetMinus01: document.getElementById('offset-minus01'),
    offsetReset: document.getElementById('offset-reset'),
    // Phase 5: Manual lyrics
    btnLyricsDrop: document.getElementById('btn-lyrics-drop'),
    btnLyricsPaste: document.getElementById('btn-lyrics-paste'),
    lyricsFileInput: document.getElementById('lyrics-file-input'),
    lyricsPasteModal: document.getElementById('lyrics-paste-modal'),
    lyricsPasteTextarea: document.getElementById('lyrics-paste-textarea'),
    lyricsPasteTrack: document.getElementById('lyrics-paste-track'),
    lyricsPasteConfirm: document.getElementById('lyrics-paste-confirm'),
    lyricsPasteCancel: document.getElementById('lyrics-paste-cancel'),
    // Phase 7: Pitch/Speed
    pitchSlider: document.getElementById('ctrl-pitch-slider'),
    pitchValue: document.getElementById('ctrl-pitch-value'),
    pitchReset: document.getElementById('ctrl-pitch-reset'),
    pitchUp: document.getElementById('ctrl-pitch-up'),
    pitchDown: document.getElementById('ctrl-pitch-down'),
    speedSlider: document.getElementById('ctrl-speed-slider'),
    speedValue: document.getElementById('ctrl-speed-value'),
    speedReset: document.getElementById('ctrl-speed-reset'),
    speedUp: document.getElementById('ctrl-speed-up'),
    speedDown: document.getElementById('ctrl-speed-down'),
    metronomeToggle: document.getElementById('ctrl-metronome-toggle'),
    lyricPreset: document.getElementById('ctrl-lyric-preset'),
    lyricPresetApply: document.getElementById('ctrl-lyric-preset-apply'),
  };

  // ─── 狀態 ───
  let isPlaying = false;
  let isEmergencyHidden = false;
  let playlist = [];
  let hasPlaybackSnapshot = false;
  let currentTrackIndex = -1;
  let currentTrackId = null;
  let currentEntryId = null;
  let playlistVisible = false;
  let currentOffsetMs = 0;
  let currentPitchShift = 0;
  let currentPlaybackRate = 1.0;
  let lastDuration = 0; // 只保留目前歌曲的時長；實際播放器的同步可更新媒體庫資料。
  let lyricSettings = {};

  // controller 重開時只會拿到目前歌曲物件和清單摘要；索引不能沿用舊分頁的值。
  // 集中走與桌面面板相同的純函式，讓貼歌詞、上傳歌詞與 offset 都指向正確歌曲。
  function reconcileCurrentTrackIndex(track) {
    currentTrackId = track && track.id != null ? track.id : null;
    currentEntryId = track && track.entryId != null ? track.entryId : null;
    currentTrackIndex = PlaylistState.reconcilePlaylist(playlist, currentTrackId, currentEntryId).currentTrackIndex;
    return currentTrackIndex;
  }

  const { TEMPLATE_IDS, templateDefaults, normalizeAnchor } = LyricTemplateDefaults;
  const COLUMNFLOW_VARIANTS = ['sen', 'fuda'];
  const COLUMNFLOW_ENTRANCES = ['native', 'drift'];
  const COLUMNFLOW_PLACEMENTS = ['left', 'right', 'split'];
  const PARTICLE_ENTRANCES = ['auto', 'quaddrift'];
  const COLUMNFLOW_MIN_LINES = 1;
  const COLUMNFLOW_MAX_LINES = 6;
  const TEMPLATE_SETTING_KEY = 'lyricTemplateSettings';
  const PRESET_KEY = 'lyricPresets';
  function templateSupportsIntensity(template) {
    return ['pulse', 'facet', 'aura', 'mirror', 'columnflow', 'dewdrop', 'beatblocks', 'particle', 'spellbook'].includes(template);
  }

  function normalizeColumnflowMaxLines(value) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return 4;
    return Math.max(COLUMNFLOW_MIN_LINES, Math.min(COLUMNFLOW_MAX_LINES, parsed));
  }

  function settingSnapshot(value) {
    const out = { ...(value || {}) };
    delete out[TEMPLATE_SETTING_KEY];
    delete out[PRESET_KEY];
    delete out.convertTraditional;
    delete out.showProgressBar;
    return out;
  }

  function applyLyricSettings(value) {
    if (!value || typeof value !== 'object') return;
    lyricSettings = { ...value };
    const template = TEMPLATE_IDS.includes(lyricSettings.template) ? lyricSettings.template : 'classic';
    const isColumnflow = template === 'columnflow';
    const isClassic = template === 'classic';
    const isMirror = template === 'mirror';
    const isParticle = template === 'particle';
    // 風息成字自己處理左右／分散位置（renderer 讀 data-lyric-pos），所以位置列要放行。
    const isFixedPosition = template === 'ktv' || isColumnflow || isMirror;
    document.querySelectorAll('.ctrl-template-btn').forEach((b) => b.classList.toggle('active', b.dataset.template === template));
    document.querySelectorAll('.ctrl-columnflow-variant-btn').forEach((b) => b.classList.toggle('active', b.dataset.columnflowVariant === (lyricSettings.columnflowVariant || 'sen')));
    document.querySelectorAll('.ctrl-columnflow-entrance-btn').forEach((b) => b.classList.toggle('active', b.dataset.columnflowEntrance === (lyricSettings.columnflowEntrance || 'native')));
    document.querySelectorAll('.ctrl-columnflow-placement-btn').forEach((b) => b.classList.toggle('active', b.dataset.columnflowPlacement === (lyricSettings.columnflowPlacement || 'split')));
    const columnflowMaxLines = normalizeColumnflowMaxLines(lyricSettings.columnflowMaxLines);
    document.querySelectorAll('.ctrl-columnflow-max-lines-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.columnflowMaxLines) === columnflowMaxLines));
    document.querySelectorAll('.ctrl-position-btn').forEach((b) => b.classList.toggle('active', b.dataset.position === (lyricSettings.lyricPosition || 'center')));
    document.querySelectorAll('.ctrl-intensity-btn').forEach((b) => b.classList.toggle('active', b.dataset.intensity === (lyricSettings.animationIntensity || 'normal')));
    document.querySelectorAll('.ctrl-particle-orient-btn').forEach((b) => b.classList.toggle('active', b.dataset.particleOrient === (lyricSettings.particleOrient || 'vertical')));
    document.querySelectorAll('.ctrl-particle-entrance-btn').forEach((b) => b.classList.toggle('active', b.dataset.particleEntrance === (lyricSettings.particleEntrance || 'auto')));
    const positionGroup = document.getElementById('ctrl-lyric-position-group');
    const columnflowGroup = document.getElementById('ctrl-columnflow-variant-group');
    const columnflowEntranceGroup = document.getElementById('ctrl-columnflow-entrance-group');
    const columnflowPlacementGroup = document.getElementById('ctrl-columnflow-placement-group');
    const columnflowMaxLinesGroup = document.getElementById('ctrl-columnflow-max-lines-group');
    const intensityGroup = document.getElementById('ctrl-intensity-group');
    const particleOptionsGroup = document.getElementById('ctrl-particle-options-group');
    const classicStyleGroup = document.getElementById('ctrl-classic-style-group');
    if (positionGroup) positionGroup.hidden = isFixedPosition;
    if (columnflowGroup) columnflowGroup.hidden = !isColumnflow;
    if (columnflowEntranceGroup) columnflowEntranceGroup.hidden = !isColumnflow;
    if (columnflowPlacementGroup) columnflowPlacementGroup.hidden = !isColumnflow;
    if (columnflowMaxLinesGroup) columnflowMaxLinesGroup.hidden = !isColumnflow;
    // 直書句流只有「四相漂字」逐字進場吃動畫強度；原樣進場不吃
    const columnflowHidesIntensity = isColumnflow && (lyricSettings.columnflowEntrance || 'native') !== 'drift';
    if (intensityGroup) intensityGroup.hidden = !templateSupportsIntensity(template) || columnflowHidesIntensity;
    if (particleOptionsGroup) particleOptionsGroup.hidden = !isParticle;
    if (classicStyleGroup) classicStyleGroup.hidden = !isClassic;

    if (dom.lyricPreset) {
      const selected = dom.lyricPreset.value;
      const presets = Array.isArray(lyricSettings[PRESET_KEY]) ? lyricSettings[PRESET_KEY] : [];
      dom.lyricPreset.innerHTML = '';
      const empty = document.createElement('option');
      empty.value = '';
      empty.textContent = presets.length ? t('controller.savedPreset') : t('controller.noPreset');
      dom.lyricPreset.appendChild(empty);
      presets.forEach((preset) => {
        const option = document.createElement('option');
        option.value = String(preset.id || '');
        option.textContent = String(preset.name || '').slice(0, 40);
        dom.lyricPreset.appendChild(option);
      });
      if (presets.some((preset) => String(preset.id) === selected)) dom.lyricPreset.value = selected;
    }
  }

  function applyAndSendLyricSettings(payload) {
    applyLyricSettings(payload);
    // 預設清單只給手機選用，不跟著外觀寫回。
    const changes = { ...payload };
    delete changes[PRESET_KEY];
    SocketClient.send('lyric-settings:update', changes);
  }

  function pushLyricPatch(patch) {
    const currentTemplate = TEMPLATE_IDS.includes(lyricSettings.template) ? lyricSettings.template : 'classic';
    const stores = { ...(lyricSettings[TEMPLATE_SETTING_KEY] || {}) };
    stores[currentTemplate] = { ...settingSnapshot(lyricSettings), ...patch, template: currentTemplate };
    const payload = { ...lyricSettings, ...patch, [TEMPLATE_SETTING_KEY]: stores };
    applyAndSendLyricSettings(payload);
  }

  document.querySelectorAll('.ctrl-template-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTemplate = btn.dataset.template;
      if (!TEMPLATE_IDS.includes(nextTemplate)) return;
      const currentTemplate = TEMPLATE_IDS.includes(lyricSettings.template) ? lyricSettings.template : 'classic';
      const stores = { ...(lyricSettings[TEMPLATE_SETTING_KEY] || {}) };
      stores[currentTemplate] = { ...settingSnapshot(lyricSettings), template: currentTemplate };
      if (nextTemplate === currentTemplate) return;
      const next = normalizeAnchor({
        ...templateDefaults(nextTemplate),
        ...settingSnapshot(stores[nextTemplate]),
        template: nextTemplate,
      }, nextTemplate);
      if ((nextTemplate === 'classic' || nextTemplate === 'ktv') && next.lyricPosition === 'split') next.lyricPosition = 'center';
      if (nextTemplate === 'mirror') next.lyricPosition = 'split';
      if (nextTemplate === 'particle' && !PARTICLE_ENTRANCES.includes(next.particleEntrance)) next.particleEntrance = 'auto';
      if (nextTemplate === 'columnflow' && !COLUMNFLOW_VARIANTS.includes(next.columnflowVariant)) next.columnflowVariant = 'sen';
      if (nextTemplate === 'columnflow' && !COLUMNFLOW_ENTRANCES.includes(next.columnflowEntrance)) next.columnflowEntrance = 'native';
      if (nextTemplate === 'columnflow' && !COLUMNFLOW_PLACEMENTS.includes(next.columnflowPlacement)) next.columnflowPlacement = 'split';
      if (nextTemplate === 'columnflow') next.columnflowMaxLines = normalizeColumnflowMaxLines(next.columnflowMaxLines);
      stores[nextTemplate] = { ...next };
      const payload = { ...next, [TEMPLATE_SETTING_KEY]: stores, [PRESET_KEY]: lyricSettings[PRESET_KEY] || [] };
      applyAndSendLyricSettings(payload);
    });
  });

  document.querySelectorAll('.ctrl-position-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const position = btn.dataset.position;
      if (!['center', 'left', 'right', 'split'].includes(position)) return;
      if (position === 'split' && (lyricSettings.template === 'classic' || lyricSettings.template === 'ktv')) {
        showToast(t('controller.unsupportedSplit'), 'info');
        return;
      }
      pushLyricPatch({ lyricPosition: position });
    });
  });

  document.querySelectorAll('.ctrl-intensity-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!templateSupportsIntensity(lyricSettings.template)) return;
      pushLyricPatch({ animationIntensity: btn.dataset.intensity });
    });
  });

  document.querySelectorAll('.ctrl-particle-orient-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (lyricSettings.template !== 'particle' || !['horizontal', 'vertical'].includes(btn.dataset.particleOrient)) return;
      pushLyricPatch({ particleOrient: btn.dataset.particleOrient });
    });
  });

  document.querySelectorAll('.ctrl-particle-entrance-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entrance = btn.dataset.particleEntrance;
      if (lyricSettings.template !== 'particle' || !PARTICLE_ENTRANCES.includes(entrance)) return;
      pushLyricPatch({ particleEntrance: entrance });
    });
  });

  document.querySelectorAll('.ctrl-columnflow-variant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const variant = btn.dataset.columnflowVariant;
      if (lyricSettings.template !== 'columnflow' || !COLUMNFLOW_VARIANTS.includes(variant)) return;
      pushLyricPatch({ columnflowVariant: variant });
    });
  });

  document.querySelectorAll('.ctrl-columnflow-entrance-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entrance = btn.dataset.columnflowEntrance;
      if (lyricSettings.template !== 'columnflow' || !COLUMNFLOW_ENTRANCES.includes(entrance)) return;
      pushLyricPatch({ columnflowEntrance: entrance });
    });
  });

  document.querySelectorAll('.ctrl-columnflow-placement-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const placement = btn.dataset.columnflowPlacement;
      if (lyricSettings.template !== 'columnflow' || !COLUMNFLOW_PLACEMENTS.includes(placement)) return;
      pushLyricPatch({ columnflowPlacement: placement });
    });
  });

  document.querySelectorAll('.ctrl-columnflow-max-lines-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const maxLines = normalizeColumnflowMaxLines(btn.dataset.columnflowMaxLines);
      if (lyricSettings.template !== 'columnflow') return;
      pushLyricPatch({ columnflowMaxLines: maxLines });
    });
  });

  if (dom.lyricPresetApply) {
    dom.lyricPresetApply.addEventListener('click', () => {
      const presets = Array.isArray(lyricSettings[PRESET_KEY]) ? lyricSettings[PRESET_KEY] : [];
      const preset = presets.find((item) => String(item.id) === dom.lyricPreset.value);
      if (!preset || !preset.settings) return showToast(t('controller.choosePreset'), 'info');
      const next = { ...settingSnapshot(preset.settings) };
      if (!TEMPLATE_IDS.includes(next.template)) {
        const isCustomId = window.CustomTemplateSchema?.isCustomTemplateId;
        const custom = typeof isCustomId === 'function' ? isCustomId(next.template)
          : typeof next.template === 'string' && next.template.startsWith('x-');
        // Without its custom template this preset must never replace the Classic appearance.
        if (custom) return showToast(t('lyricStyle.presetTemplateUnavailable'), 'warning');
        next.template = 'classic';
      }
      if (next.template === 'columnflow' && !COLUMNFLOW_VARIANTS.includes(next.columnflowVariant)) next.columnflowVariant = 'sen';
      if (next.template === 'columnflow' && !COLUMNFLOW_ENTRANCES.includes(next.columnflowEntrance)) next.columnflowEntrance = 'native';
      if (next.template === 'columnflow' && !COLUMNFLOW_PLACEMENTS.includes(next.columnflowPlacement)) next.columnflowPlacement = 'split';
      if (next.template === 'columnflow') next.columnflowMaxLines = normalizeColumnflowMaxLines(next.columnflowMaxLines);
      if (next.template === 'particle' && !PARTICLE_ENTRANCES.includes(next.particleEntrance)) next.particleEntrance = 'auto';
      if ((next.template === 'classic' || next.template === 'ktv') && next.lyricPosition === 'split') next.lyricPosition = 'center';
      const stores = { ...(lyricSettings[TEMPLATE_SETTING_KEY] || {}), [next.template]: { ...next } };
      const payload = { ...next, [TEMPLATE_SETTING_KEY]: stores, [PRESET_KEY]: presets };
      applyAndSendLyricSettings(payload);
      showToast(t('controller.presetApplied'), 'success');
    });
  }

  // ═══════════════════════════════════════════
  // 桌面在「播放模式」：直播的清單與播放不能從手機改（伺服器也擋），
  // 這些區塊變成不能按、不能聚焦，最上面說明原因。切回直播就恢復。
  // ═══════════════════════════════════════════

  function applyDesktopMode(mode) {
    const isPlayer = mode === 'player';
    document.body.classList.toggle('is-desktop-player-mode', isPlayer);
    const notice = document.getElementById('controller-player-mode-notice');
    if (notice) notice.hidden = !isPlayer;
    document.querySelectorAll('[data-live-only]').forEach((node) => {
      if (isPlayer) node.setAttribute('inert', '');
      else node.removeAttribute('inert');
    });
  }
  SocketClient.on('player:mode', (payload) => applyDesktopMode(payload && payload.mode));

  // ═══════════════════════════════════════════
  // 連線狀態
  // ═══════════════════════════════════════════

  let progressWasOffline = false;
  let awaitingProgressSnapshot = false;
  SocketClient.on('connection-change', (connected) => {
    if (!connected) awaitingProgressSnapshot = false;
    else if (progressWasOffline) awaitingProgressSnapshot = true;
    progressWasOffline = !connected;
    if (!connected) hasPlaybackSnapshot = false;
    const banner = document.getElementById('connection-banner');
    if (connected) {
      dom.connectionStatus.className = 'status-dot connected';
      dom.connectionText.textContent = t('status.connected');
      if (banner) banner.classList.remove('visible');
    } else {
      dom.connectionStatus.className = 'status-dot disconnected';
      dom.connectionText.textContent = t('status.connecting');
      if (banner) banner.classList.add('visible');
    }
  });

  // ═══════════════════════════════════════════
  // 播放控制
  // ═══════════════════════════════════════════

  dom.btnPrev.addEventListener('click', () => {
    SocketClient.send('play:prev');
  });

  dom.btnPlay.addEventListener('click', () => {
    // 只在本次連線已確認清單與目前歌曲都空時，避免送出無法播放的「開始」；
    // 外部控制若仍顯示播放中，保留「暫停」讓使用者可以停止。
    if (hasPlaybackSnapshot && !isPlaying && playlist.length === 0 && !currentTrackId && !currentEntryId) {
      showToast(t('controller.addFromPanel'), 'info');
      return;
    }
    SocketClient.send('play:toggle');
  });

  dom.btnNext.addEventListener('click', () => {
    SocketClient.send('play:next');
  });

  function updateSeekDuration(duration) {
    lastDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
    dom.timeTotal.textContent = formatTime(lastDuration);
  }

  function renderProgress(seconds) {
    awaitingProgressSnapshot = false;
    const time = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    dom.timeCurrent.textContent = formatTime(time);
    if (dom.progressFill) {
      const pct = lastDuration ? Math.min(100, time / lastDuration * 100) : 0;
      dom.progressFill.style.width = pct + '%';
    }
  }

  // 進度條點擊跳轉：切歌後不能用上一首的時長換算。
  dom.progressTrack.addEventListener('click', (e) => {
    if (!currentTrackId || !lastDuration) return;
    const rect = dom.progressTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const seconds = ratio * lastDuration;
    SocketClient.send('play:seek', { time: seconds, trackId: currentTrackId, entryId: currentEntryId });
    renderProgress(seconds);
  });

  // ═══════════════════════════════════════════
  // Phase 5: 時間偏移控制
  // ═══════════════════════════════════════════

  function updateOffsetDisplay() {
    if (dom.offsetDisplay) {
      const sign = currentOffsetMs >= 0 ? '+' : '';
      dom.offsetDisplay.textContent = `${sign}${(currentOffsetMs / 1000).toFixed(1)}s`;
    }
  }

  if (dom.offsetPlus05) {
    dom.offsetPlus05.addEventListener('click', () => adjustOffset(500));
  }
  if (dom.offsetMinus05) {
    dom.offsetMinus05.addEventListener('click', () => adjustOffset(-500));
  }
  if (dom.offsetPlus01) {
    dom.offsetPlus01.addEventListener('click', () => adjustOffset(100));
  }
  if (dom.offsetMinus01) {
    dom.offsetMinus01.addEventListener('click', () => adjustOffset(-100));
  }
  if (dom.offsetReset) {
    dom.offsetReset.addEventListener('click', () => {
      const trackId = playlist[currentTrackIndex] ? playlist[currentTrackIndex].id : null;
      if (!trackId) return;
      currentOffsetMs = 0;
      updateOffsetDisplay();
      SocketClient.send('offset:reset', trackId);
    });
  }

  function adjustOffset(deltaMs) {
    const trackId = playlist[currentTrackIndex] ? playlist[currentTrackIndex].id : null;
    if (!trackId) {
      showToast(t('controller.chooseTrack'), 'error');
      return;
    }
    currentOffsetMs += deltaMs;
    updateOffsetDisplay();
    SocketClient.send('offset:adjust', { trackId, delta: deltaMs });
  }

  SocketClient.on('offset:update', (data) => {
    if (playlist[currentTrackIndex] && data.trackId === playlist[currentTrackIndex].id) {
      currentOffsetMs = data.offset || 0;
      updateOffsetDisplay();
    }
    // 偏移跟歌曲走；同一首在播放清單中可能有多列。
    let matched = false;
    for (const track of playlist) {
      if (!track || track.id !== data.trackId) continue;
      track.offset = data.offset || 0;
      matched = true;
    }
    if (matched) renderPlaylist();
  });

  // ═══════════════════════════════════════════
  // Phase 5: 手動歌詞補救
  // ═══════════════════════════════════════════

  let lyricsFileTrackId = null;
  if (dom.btnLyricsDrop) {
    dom.btnLyricsDrop.addEventListener('click', () => {
      // The host can change songs while the phone's file picker is open.
      lyricsFileTrackId = playlist[currentTrackIndex]?.id || null;
      if (!lyricsFileTrackId) {
        showToast(t('controller.chooseTrack'), 'error');
        return;
      }
      dom.lyricsFileInput?.click();
    });
  }

  if (dom.lyricsFileInput) {
    dom.lyricsFileInput.addEventListener('cancel', () => { lyricsFileTrackId = null; });
    dom.lyricsFileInput.addEventListener('change', () => {
      const file = dom.lyricsFileInput.files[0];
      const trackId = lyricsFileTrackId;
      lyricsFileTrackId = null;
      dom.lyricsFileInput.value = '';
      if (file && trackId) uploadLyricsFile(file, trackId);
    });
  }

  async function uploadLyricsFile(file, trackId) {
    const formData = new FormData();
    formData.append('lyrics', file);
    formData.append('locale', window.I18n?.current?.() || '');

    try {
      showToast(t('controller.uploading'), 'info');
      const res = await PinAuth.fetchWithPin('/api/lyrics/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (data.success) {
        const sent = SocketClient.send('lyrics:manual', {
          trackId,
          lyrics: data.lyrics,
          ...importedOffset(data),
          lyricsType: data.lyricsType,
          parsedLyrics: data.parsedLyrics,
        });
        // Local parsing and sending the event are not server confirmation.
        if (!sent) {
          showToast(t('controller.lyricsFileNotSent'), 'warning');
          return;
        }
        showToast(t('controller.lyricsFileSent', { count: data.lineCount }), 'info');

        // 更新本地 playlist
        const track = playlist.find(t => t.id === trackId);
        if (track) {
          track.lyrics = data.lyrics;
          track.lyricsType = data.lyricsType;
          track.manualLyrics = true;
          renderPlaylist();
        }
      } else {
        showToast(data.error || t('controller.lyricsParseFailed'), 'error');
      }
    } catch (err) {
      showToast(t('controller.uploadFailed', { message: err.message }), 'error');
    }
  }

  let lyricsPasteSession = null;

  // 增強 LRC 正規化成 KRC 後已沒有 [offset:]。只補傳這個預設，不是要求覆蓋手調偏移。
  function importedOffset(data) {
    return data.lyricsType === 'krc' && Number.isFinite(data.offset) && data.offset !== 0
      ? { importedLrcOffset: data.offset } : {};
  }

  function closeLyricsPaste() {
    lyricsPasteSession = null;
    dom.lyricsPasteModal?.classList.remove('active');
  }

  if (dom.btnLyricsPaste) {
    dom.btnLyricsPaste.addEventListener('click', () => {
      const track = playlist[currentTrackIndex];
      if (!track?.id) {
        showToast(t('controller.chooseTrack'), 'error');
        return;
      }
      if (dom.lyricsPasteModal) {
        lyricsPasteSession = { trackId: track.id };
        if (dom.lyricsPasteTrack) {
          dom.lyricsPasteTrack.textContent = track.title || t('player.unknownTrack');
        }
        if (dom.lyricsPasteConfirm) dom.lyricsPasteConfirm.disabled = false;
        dom.lyricsPasteModal.classList.add('active');
        dom.lyricsPasteTextarea.disabled = false;
        dom.lyricsPasteTextarea.value = '';
        dom.lyricsPasteTextarea.focus();
      }
    });
  }

  if (dom.lyricsPasteConfirm) {
    dom.lyricsPasteConfirm.addEventListener('click', async () => {
      const session = lyricsPasteSession;
      if (!session || session.pending) return;
      const content = dom.lyricsPasteTextarea ? dom.lyricsPasteTextarea.value.trim() : '';
      if (!content) {
        showToast(t('controller.enterLyrics'), 'error');
        return;
      }

      const { trackId } = session;
      session.pending = true;
      dom.lyricsPasteTextarea.disabled = true;
      dom.lyricsPasteConfirm.disabled = true;

      try {
        const res = await PinAuth.fetchWithPin('/api/lyrics/paste', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content }),
        });
        const data = await res.json();
        // 解析不是儲存；關閉或重開後不可讓舊結果套用歌詞。
        if (lyricsPasteSession !== session) return;

        if (data.success) {
          const sent = SocketClient.send('lyrics:manual', {
            trackId,
            lyrics: data.lyrics,
            ...importedOffset(data),
            lyricsType: data.lyricsType,
            parsedLyrics: data.parsedLyrics,
          });
          if (!sent) {
            showToast(t('controller.lyricsPasteNotSent'), 'warning');
            return;
          }
          showToast(t('controller.lyricsLoaded', { count: data.lineCount }), 'success');

          const track = playlist.find(t => t.id === trackId);
          if (track) {
            track.lyrics = data.lyrics;
            track.lyricsType = data.lyricsType;
            track.manualLyrics = true;
            renderPlaylist();
          }
          closeLyricsPaste();
        } else {
          showToast(data.error || t('controller.lyricsParseFailed'), 'error');
        }
      } catch (err) {
        if (lyricsPasteSession === session) {
          showToast(t('controller.parseFailed', { message: err.message }), 'error');
        }
      } finally {
        if (lyricsPasteSession === session) {
          session.pending = false;
          dom.lyricsPasteTextarea.disabled = false;
          dom.lyricsPasteConfirm.disabled = false;
        }
      }
    });
  }

  if (dom.lyricsPasteCancel) {
    dom.lyricsPasteCancel.addEventListener('click', closeLyricsPaste);
  }

  // ═══════════════════════════════════════════
  // Phase 7: 變調控制
  // ═══════════════════════════════════════════

  if (dom.pitchSlider) {
    dom.pitchSlider.addEventListener('input', () => {
      currentPitchShift = parseInt(dom.pitchSlider.value, 10);
      if (dom.pitchValue) {
        const sign = currentPitchShift >= 0 ? '+' : '';
        dom.pitchValue.textContent = sign + currentPitchShift;
      }
      SocketClient.send('pitch:change', { value: currentPitchShift, trackId: currentTrackId, entryId: currentEntryId });
    });
  }

  if (dom.pitchReset) {
    dom.pitchReset.addEventListener('click', () => {
      currentPitchShift = 0;
      if (dom.pitchSlider) dom.pitchSlider.value = 0;
      if (dom.pitchValue) dom.pitchValue.textContent = '0';
      SocketClient.send('pitch:change', { value: 0, trackId: currentTrackId, entryId: currentEntryId });
    });
  }

  // ═══════════════════════════════════════════
  // Phase 7: 變速控制
  // ═══════════════════════════════════════════

  if (dom.speedSlider) {
    dom.speedSlider.addEventListener('input', () => {
      currentPlaybackRate = parseFloat(dom.speedSlider.value);
      if (dom.speedValue) {
        dom.speedValue.textContent = currentPlaybackRate.toFixed(2) + 'x';
      }
      SocketClient.send('speed:change', { value: currentPlaybackRate, trackId: currentTrackId, entryId: currentEntryId });
    });
  }

  if (dom.speedReset) {
    dom.speedReset.addEventListener('click', () => {
      currentPlaybackRate = 1.0;
      if (dom.speedSlider) dom.speedSlider.value = 1;
      if (dom.speedValue) dom.speedValue.textContent = '1.00x';
      SocketClient.send('speed:change', { value: 1.0, trackId: currentTrackId, entryId: currentEntryId });
    });
  }

  // 變調/變速 上下按鈕：調整隱藏 slider 並觸發 input
  function ctrlStep(slider, delta) {
    if (!slider) return;
    const step = parseFloat(slider.step) || 1;
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    let v = parseFloat(slider.value) + delta * step;
    v = Math.round(v / step) * step;
    v = Math.max(min, Math.min(max, v));
    slider.value = v;
    slider.dispatchEvent(new Event('input'));
  }
  function ctrlPitchStep(step) {
    if (!dom.pitchSlider) return;
    if (!currentTrackId || !currentEntryId) return ctrlStep(dom.pitchSlider, step);
    // 舊的變調回音可能還在路上；按鍵的加減量不應取決於滑桿此刻顯示的絕對值。
    SocketClient.send('pitch:change', { step, trackId: currentTrackId, entryId: currentEntryId });
  }
  if (dom.pitchUp) dom.pitchUp.addEventListener('click', () => ctrlPitchStep(+1));
  if (dom.pitchDown) dom.pitchDown.addEventListener('click', () => ctrlPitchStep(-1));
  function ctrlSpeedStep(step) {
    if (!dom.speedSlider) return;
    if (!currentTrackId || !currentEntryId) return ctrlStep(dom.speedSlider, step);
    // 避免先前的速度回播把滑桿值改回去，讓下一次按鍵漏掉一格。
    SocketClient.send('speed:change', { step, trackId: currentTrackId, entryId: currentEntryId });
  }
  if (dom.speedUp) dom.speedUp.addEventListener('click', () => ctrlSpeedStep(+1));
  if (dom.speedDown) dom.speedDown.addEventListener('click', () => ctrlSpeedStep(-1));

  // ═══════════════════════════════════════════
  // Phase 7: 前奏倒數提示開關
  // ═══════════════════════════════════════════

  let metronomeAuthority = null;
  function renderMetronomeToggle(enabled) {
    metronomeAuthority = typeof enabled === 'boolean' ? { enabled } : null;
    if (dom.metronomeToggle) dom.metronomeToggle.checked = !!enabled;
  }

  if (dom.metronomeToggle) {
    dom.metronomeToggle.addEventListener('change', () => {
      const toggle = dom.metronomeToggle;
      const enabled = toggle.checked;
      const authority = metronomeAuthority;
      const sent = SocketClient.send('metronome:toggle', enabled);
      if (!authority || metronomeAuthority !== authority) return;
      if (sent === true) {
        // 等新的權威狀態；已送出的變更可能生效，不能拿舊值還原。
        metronomeAuthority = null;
      } else if (sent === false && toggle.checked === enabled) {
        toggle.checked = authority.enabled;
      }
    });
  }

  // ═══════════════════════════════════════════
  // BGM 待機音樂開關（實際播放引擎只在桌面面板；這裡只是開關與狀態顯示）
  // ═══════════════════════════════════════════
  const bgmToggle = document.getElementById('ctrl-bgm-toggle');
  const bgmStatus = document.getElementById('ctrl-bgm-status');
  let lastBgmEnabled = false;
  function renderBgmStatus(settings) {
    if (!settings) return;
    lastBgmEnabled = settings.enabled === true;
    if (bgmToggle) bgmToggle.checked = lastBgmEnabled;
    if (!bgmStatus) return;
    if (!settings.enabled) { bgmStatus.dataset.state = 'off'; bgmStatus.setAttribute('data-i18n', 'bgm.statusDisabled'); }
    else if (settings.playing) { bgmStatus.dataset.state = 'on'; bgmStatus.setAttribute('data-i18n', 'bgm.statusPlaying'); }
    else { bgmStatus.dataset.state = 'muted'; bgmStatus.setAttribute('data-i18n', 'bgm.statusPaused'); }
    if (window.I18n) window.I18n.apply(bgmStatus);
  }
  if (bgmToggle) {
    bgmToggle.addEventListener('change', () => {
      bgmToggle.disabled = true;
      SocketClient.sendWithCallback(bgmToggle.checked ? 'bgm:enable' : 'bgm:disable', null, (result, transport) => {
        bgmToggle.disabled = false;
        if (result?.settings) renderBgmStatus(result.settings);
        else if (transport?.code === 'DISCONNECTED') {
          // 僅送出前已斷線可確定沒送出。逾時或送出後才斷線時，不回滾可能已生效的設定。
          bgmToggle.checked = lastBgmEnabled;
          showToast(t('controller.bgmNotSent'), 'warning');
        }
      });
    });
  }
  SocketClient.on('bgm:settings:update', renderBgmStatus);

  // 視覺風格切換
  // ═══════════════════════════════════════════

  document.querySelectorAll('.ctrl-style-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (lyricSettings.template !== 'classic') return;
      const style = btn.dataset.style;

      document.querySelectorAll('.ctrl-style-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      SocketClient.send('style:change', style);
    });
  });

  // ═══════════════════════════════════════════
  // 顯示模式切換
  // ═══════════════════════════════════════════

  document.querySelectorAll('.ctrl-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;

      document.querySelectorAll('.ctrl-mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      SocketClient.send('romanization:mode', mode);
    });
  });

  // ═══════════════════════════════════════════
  // 緊急隱藏
  // ═══════════════════════════════════════════

  // 只有顏色看不出現在藏住了沒（直播中很關鍵）：文字跟著換成「已隱藏・點此恢復」，報讀器也讀得到
  function renderEmergencyButton() {
    const btn = dom.btnEmergency;
    if (!btn) return;
    const key = isEmergencyHidden ? 'controller.emergencyActive' : 'controller.emergency';
    btn.classList.toggle('active', isEmergencyHidden);
    btn.setAttribute('aria-pressed', String(isEmergencyHidden));
    btn.setAttribute('data-i18n', key);
    btn.textContent = window.I18n ? window.I18n.t(key) : btn.textContent;
  }

  dom.btnEmergency.addEventListener('click', () => {
    const hidden = !isEmergencyHidden;
    if (SocketClient.send(hidden ? 'emergency:hide' : 'emergency:show') === false) return;
    isEmergencyHidden = hidden;
    renderEmergencyButton();
  });

  // ═══════════════════════════════════════════
  // 播放列表展開/收起
  // ═══════════════════════════════════════════

  dom.playlistToggle.addEventListener('click', () => {
    playlistVisible = !playlistVisible;
    dom.playlistToggle.setAttribute('aria-expanded', String(playlistVisible));
    dom.playlist.classList.toggle('visible', playlistVisible);
    dom.playlistToggle.classList.toggle('open', playlistVisible);
  });

  // ═══════════════════════════════════════════
  // Socket 事件處理 - 更新 UI
  // ═══════════════════════════════════════════

  // 通知調性顯示（app-song-key.js）目前是哪首歌；沒有瀏覽器事件環境時略過。
  function announceSongKeyTrack(reloaded = false) {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
    window.dispatchEvent(new CustomEvent('song-key:track', {
      detail: { id: currentTrackId, entryId: currentEntryId, reloaded },
    }));
  }

  // 播放歌曲
  SocketClient.on('play:track', (track) => {
    reconcileCurrentTrackIndex(track);
    updateSeekDuration(track.duration);
    renderProgress(0);
    announceSongKeyTrack(true);
    dom.trackTitle.textContent = track.title || t('player.unknownTrack');
    dom.trackArtist.textContent = track.artist || '';

    const coverUrl = safeHttpUrl(track.cover);
    if (coverUrl) {
      dom.albumArt.style.backgroundImage = `url(${JSON.stringify(coverUrl)})`;
    } else {
      dom.albumArt.style.backgroundImage = 'none';
    }

    isPlaying = true;
    dom.playIcon.textContent = '❚❚';

    // Phase 5: Offset
    if (typeof track.offset === 'number') {
      currentOffsetMs = track.offset;
      updateOffsetDisplay();
    }
    renderPlaylist();
  });

  // 播放/暫停
  SocketClient.on('play:toggle', ({ playing } = {}) => {
    isPlaying = playing;
    dom.playIcon.textContent = playing ? '❚❚' : '▶';
  });

  // 播放清單播完最後一首、沒有下一首可接：跟 state:sync 沒有 currentTrack 時的空狀態一致。
  SocketClient.on('play:stop', () => {
    reconcileCurrentTrackIndex(null);
    announceSongKeyTrack();
    dom.trackTitle.textContent = t('player.noTrack');
    dom.trackArtist.textContent = '';
    dom.albumArt.style.backgroundImage = 'none';
    isPlaying = false;
    dom.playIcon.textContent = '▶';
    updateSeekDuration(0);
    renderProgress(0);
  });

  // 歌詞時間同步（同時驅動進度條填色與總時長）
  SocketClient.on('lyrics:sync', (data) => {
    if (!currentTrackId || !Number.isFinite(data?.currentTime)
      || (data.trackId && data.trackId !== currentTrackId)
      || (data.entryId && data.entryId !== currentEntryId)) return;
    if (Number.isFinite(data.duration) && data.duration > 0) updateSeekDuration(data.duration);
    renderProgress(data.currentTime);
  });

  // 風格切換同步
  SocketClient.on('style:change', (style) => {
    document.querySelectorAll('.ctrl-style-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.style === style);
    });
  });

  // 羅馬拼音模式同步
  SocketClient.on('romanization:mode', (mode) => {
    document.querySelectorAll('.ctrl-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  });

  SocketClient.on('lyric-settings:update', applyLyricSettings);

  // 緊急隱藏同步
  SocketClient.on('emergency:hide', () => {
    isEmergencyHidden = true;
    renderEmergencyButton();
  });

  SocketClient.on('emergency:show', () => {
    isEmergencyHidden = false;
    renderEmergencyButton();
  });

  // 播放列表更新
  SocketClient.on('playlist:update', (newPlaylist) => {
    playlist = Array.isArray(newPlaylist) ? newPlaylist : [];
    reconcileCurrentTrackIndex((currentTrackId || currentEntryId) ? { id: currentTrackId, entryId: currentEntryId } : null);
    renderPlaylist();
  });

  // 完整狀態同步
  SocketClient.on('state:sync', (state) => {
    // 暫停時可能不再有時間推播，只補重新連線後的第一包。已播報或點過跳轉的進度優先。
    const restoreProgress = awaitingProgressSnapshot;
    awaitingProgressSnapshot = false;
    const hasCurrentTrack = Object.prototype.hasOwnProperty.call(state || {}, 'currentTrack');
    const hasPlaylist = Array.isArray(state?.playlist);
    if (hasCurrentTrack && hasPlaylist) hasPlaybackSnapshot = true;

    // 清單必須先更新，才能用 currentTrack.id 找到正確列。
    if (hasPlaylist) playlist = state.playlist;

    // 風格
    if (state.style) {
      document.querySelectorAll('.ctrl-style-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.style === state.style);
      });
    }

    // 羅馬模式
    if (state.romanizationMode) {
      document.querySelectorAll('.ctrl-mode-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === state.romanizationMode);
      });
    }
    if (state.lyricSettings) applyLyricSettings(state.lyricSettings);

    // 播放狀態
    if (state.isPlaying !== undefined) {
      isPlaying = state.isPlaying;
      dom.playIcon.textContent = isPlaying ? '❚❚' : '▶';
    }

    // 當前歌曲
    if (state.currentTrack) {
      const track = state.currentTrack;
      const changed = track.id !== currentTrackId || (track.entryId ?? null) !== currentEntryId;
      reconcileCurrentTrackIndex(track);
      if (changed || (!lastDuration && Number.isFinite(track.duration) && track.duration > 0)) {
        updateSeekDuration(track.duration);
        renderProgress(state.currentTime);
      } else if (restoreProgress && track.id != null && state.isPlaying === false
        && Number.isFinite(state.currentTime) && state.currentTime >= 0 && state.currentTime <= lastDuration) {
        renderProgress(state.currentTime);
      }
      announceSongKeyTrack();
      dom.trackTitle.textContent = track.title || t('player.unknownTrack');
      dom.trackArtist.textContent = track.artist || '';
      const coverUrl = safeHttpUrl(track.cover);
      if (coverUrl) {
        dom.albumArt.style.backgroundImage = `url(${JSON.stringify(coverUrl)})`;
      } else {
        dom.albumArt.style.backgroundImage = 'none';
      }
      // Phase 5: Offset
      if (typeof track.offset === 'number') {
        currentOffsetMs = track.offset;
        updateOffsetDisplay();
      }
    } else if (hasCurrentTrack) {
      reconcileCurrentTrackIndex(null);
      updateSeekDuration(0);
      renderProgress(0);
      announceSongKeyTrack();
      dom.trackTitle.textContent = t('player.noTrack');
      dom.trackArtist.textContent = '';
      dom.albumArt.style.backgroundImage = 'none';
    }

    renderNextTrack();

    // 緊急隱藏
    if (state.emergencyHide !== undefined) {
      isEmergencyHidden = state.emergencyHide;
      renderEmergencyButton();
    }

    // 播放列表
    if (hasPlaylist || hasCurrentTrack) {
      if (!hasCurrentTrack) reconcileCurrentTrackIndex(currentTrackId ? { id: currentTrackId, entryId: currentEntryId } : null);
      renderPlaylist();
    }

    // Phase 5: Offset
    if (typeof state.currentOffset === 'number') {
      currentOffsetMs = state.currentOffset;
      updateOffsetDisplay();
    }
    // Phase 7: Pitch/Speed
    if (typeof state.pitchShift === 'number') {
      currentPitchShift = state.pitchShift;
      if (dom.pitchSlider) dom.pitchSlider.value = state.pitchShift;
      if (dom.pitchValue) {
        const sign = state.pitchShift >= 0 ? '+' : '';
        dom.pitchValue.textContent = sign + state.pitchShift;
      }
    }
    if (typeof state.playbackRate === 'number') {
      currentPlaybackRate = state.playbackRate;
      if (dom.speedSlider) dom.speedSlider.value = state.playbackRate;
      if (dom.speedValue) dom.speedValue.textContent = state.playbackRate.toFixed(2) + 'x';
    }
    if (typeof state.metronomeEnabled === 'boolean') renderMetronomeToggle(state.metronomeEnabled);
  });

  // Phase 7: 接收遠端 pitch/speed 變更
  SocketClient.on('pitch:update', (semitones) => {
    if (typeof semitones !== 'number') return;
    currentPitchShift = semitones;
    if (dom.pitchSlider) dom.pitchSlider.value = semitones;
    if (dom.pitchValue) {
      const sign = semitones >= 0 ? '+' : '';
      dom.pitchValue.textContent = sign + semitones;
    }
  });

  SocketClient.on('speed:update', (rate) => {
    if (typeof rate !== 'number') return;
    currentPlaybackRate = rate;
    if (dom.speedSlider) dom.speedSlider.value = rate;
    if (dom.speedValue) dom.speedValue.textContent = rate.toFixed(2) + 'x';
  });

  SocketClient.on('metronome:update', renderMetronomeToggle);

  // Phase 5: 音訊錯誤通知
  SocketClient.on('audio:error', (data) => {
    showToast(data.message || t('controller.audioError'), 'error');
  });

  SocketClient.on('audio:skip', () => {
    showToast(t('controller.skipping'), 'info');
  });

  // ═══════════════════════════════════════════
  // 播放列表渲染
  // ═══════════════════════════════════════════

  // 逐列比對更新：offset:update（連點微調）、play:track、playlist:update 都會呼叫這裡，
  // 以前每次都 innerHTML 整份重建，2000 首時手機明顯卡頓、封面也每次重新解碼。
  // 現在只重畫內容真的變了的那幾列；點擊改用清單容器上的單一委派監聽。
  let playlistRows = []; // [{ el, sig }]，順序與 playlist 對齊
  let playlistClickBound = false;

  function bindPlaylistClick() {
    if (playlistClickBound || !dom.playlist) return;
    playlistClickBound = true;
    let press = null;
    const rowIndex = (target) => {
      const item = target.closest('.ctrl-playlist-item');
      return item && dom.playlist.contains(item) ? Number.parseInt(item.dataset.index, 10) : -1;
    };
    // 列節點按索引重用。手指按下後若清單推播更新，原來那個節點可能已是另一首。
    const entryKey = (track) => track.entryId != null ? `entry:${track.entryId}` : track.id != null ? `track:${track.id}` : track;
    dom.playlist.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      const track = playlist[rowIndex(event.target)];
      press = track ? { pointerId: event.pointerId, key: entryKey(track) } : null;
    });
    dom.playlist.addEventListener('pointercancel', (event) => {
      if (press?.pointerId === event.pointerId) press = null;
    });
    dom.playlist.addEventListener('click', (event) => {
      const original = press;
      press = null;
      const index = rowIndex(event.target);
      const track = playlist[index];
      if (!track) return;
      if (event.detail > 0 && original && original.key !== entryKey(track)) {
        showToast(t('controller.playlistTapChanged'), 'info');
        return;
      }
      // 點歌可能缺檔或未送達；調時與歌詞編輯仍跟著 play:track / state:sync 確認的歌曲。
      SocketClient.send('play:track', track);
    });
  }

  function playlistRowSignature(track, isActive) {
    // 翻譯字串也放進簽章：切換介面語言時，badge／「未知歌手」才會跟著重畫。
    return JSON.stringify([
      track.title || '', track.artist || '', track.cover || '', track.manualLyrics ? 1 : 0,
      track.lyricsType || '', track.offset || 0, isActive ? 1 : 0,
      t('controller.selected'), t('player.unknownArtist'),
    ]);
  }

  function fillPlaylistRow(el, track, isActive) {
    // Phase 5: Status badges
    let statusBadge = '';
    if (track.manualLyrics) {
      statusBadge = `<span class="ctrl-status-badge manual">${escapeHtml(t('controller.selected'))}</span>`;
    } else if (track.lyricsType) {
      statusBadge = `<span class="ctrl-status-badge">${escapeHtml(track.lyricsType.toUpperCase())}</span>`;
    }

    const offsetMs = track.offset || 0;
    const offsetBadge = offsetMs !== 0
      ? `<span class="ctrl-status-badge offset">${offsetMs > 0 ? '+' : ''}${(offsetMs / 1000).toFixed(1)}s</span>`
      : '';

    el.className = `ctrl-playlist-item ${isActive ? 'active' : ''}`;
    el.innerHTML = `
          <div class="ctrl-playlist-item-cover"></div>
          <div class="ctrl-playlist-item-info">
            <div class="ctrl-playlist-item-title">${escapeHtml(track.title)}</div>
            <div class="ctrl-playlist-item-artist">${escapeHtml(track.artist || t('player.unknownArtist'))}</div>
          </div>
          <div class="ctrl-playlist-item-badges">
            ${statusBadge}
            ${offsetBadge}
          </div>`;

    // 封面網址用 CSSOM 寫入，不把外部資料拼進 style HTML 屬性。
    const coverUrl = track.cover ? safeHttpUrl(track.cover) : null;
    if (coverUrl) el.firstElementChild.style.backgroundImage = `url(${JSON.stringify(coverUrl)})`;
  }

  // 手機看不到電腦上的清單：在歌名下面直接寫下一首是什麼
  function renderNextTrack() {
    if (!dom.trackNext) return;
    const next = playlist[currentTrackIndex + 1];
    dom.trackNext.hidden = !next;
    dom.trackNext.textContent = next ? t('controller.nextUp', { title: next.title || t('player.unknownTrack') }) : '';
  }

  function renderPlaylist() {
    renderNextTrack();
    bindPlaylistClick();
    if (playlist.length === 0) {
      playlistRows = [];
      dom.playlist.innerHTML = `
        <div class="ctrl-playlist-empty">
          <p>${escapeHtml(t('controller.emptyPlaylist'))}</p>
          <p class="hint">${escapeHtml(t('controller.addFromPanel'))}</p>
        </div>`;
      return;
    }
    if (playlistRows.length === 0) dom.playlist.innerHTML = ''; // 清掉空清單提示

    playlist.forEach((track, i) => {
      if (!track) return;
      const isActive = i === currentTrackIndex;
      const sig = playlistRowSignature(track, isActive);
      let row = playlistRows[i];
      if (!row) {
        const el = document.createElement('div');
        dom.playlist.appendChild(el);
        row = { el, sig: null };
        playlistRows[i] = row;
      }
      row.el.dataset.index = String(i);
      if (row.sig !== sig) {
        fillPlaylistRow(row.el, track, isActive);
        row.sig = sig;
      }
    });

    while (playlistRows.length > playlist.length) {
      const row = playlistRows.pop();
      if (row && row.el.parentNode) row.el.parentNode.removeChild(row.el);
    }
  }

  // ═══════════════════════════════════════════
  // 收藏歌單：只做「載入到播放清單」。兩段式點擊（第一下選中、第二下送出）代替確認視窗。
  // 載入走伺服器端 savedPlaylists:load：音檔在的一次附加；音檔不在的手機不能重抓（鐵則 12：
  // YouTube 下載只能走桌面面板的匯入佇列），只提示數量。
  // ═══════════════════════════════════════════
  const collectionsCard = document.getElementById('ctrl-collections-card');
  const collectionsEl = document.getElementById('ctrl-collections');
  let collections = [];
  let armedCollectionId = null;
  let armedTimer = null;
  let collectionLoading = false;

  function disarmCollection() {
    armedCollectionId = null;
    if (armedTimer) { clearTimeout(armedTimer); armedTimer = null; }
    renderCollections();
  }

  function renderCollections() {
    if (!collectionsCard || !collectionsEl) return;
    collectionsCard.hidden = collections.length === 0;
    collectionsEl.innerHTML = '';
    for (const item of collections) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctrl-collection-btn' + (item.id === armedCollectionId ? ' armed' : '');
      btn.dataset.collectionId = item.id;
      btn.disabled = collectionLoading;
      btn.textContent = item.id === armedCollectionId
        ? t('controller.collectionArmed', { name: item.name })
        : `${item.name} · ${item.trackIds.length}`;
      collectionsEl.appendChild(btn);
    }
  }

  function loadCollection(item) {
    if (collectionLoading) return;
    collectionLoading = true;
    armedCollectionId = null;
    if (armedTimer) { clearTimeout(armedTimer); armedTimer = null; }
    renderCollections();
    showToast(t('controller.collectionLoading'), 'info');
    SocketClient.sendWithCallback('savedPlaylists:load', { id: item.id }, (res) => {
      collectionLoading = false;
      renderCollections();
      if (!res?.ok) { showToast(res?.error || t('library.playlists.serverNoAck'), 'error'); return; }
      const pending = (res.needsDownload || []).length;
      const missing = Number.isSafeInteger(res.missing) && res.missing > 0 ? res.missing : 0;
      if (!res.added && !pending && !res.overflow && !missing) {
        showToast(t('controller.collectionNothing'), 'info');
        return;
      }
      // 找不到曲目或本機檔案且沒有來源網址，不能混進可重新下載的數量。
      if (missing) {
        showToast(pending
          ? t('controller.collectionMixedSources', { added: res.added, pending, missing })
          : t('controller.collectionMissingSource', { added: res.added, missing }), 'warning');
      } else if (res.added || pending) {
        showToast(pending
          ? t('controller.collectionLoadedPartial', { added: res.added, pending })
          : t('controller.collectionLoaded', { added: res.added }), pending ? 'warning' : 'success');
      }
      if (res.overflow) showToast(t('controller.collectionOverflow', { overflow: res.overflow }), 'warning');
    });
  }

  if (collectionsEl) {
    collectionsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.ctrl-collection-btn');
      if (!btn || collectionLoading) return;
      const item = collections.find((c) => c.id === btn.dataset.collectionId);
      if (!item) return;
      if (armedCollectionId === item.id) { loadCollection(item); return; }
      armedCollectionId = item.id;
      if (armedTimer) clearTimeout(armedTimer);
      armedTimer = setTimeout(disarmCollection, 4000);
      renderCollections();
    });
    function applyCollections(list) {
      // null is a failed request, not an authoritative empty collection list.
      if (!Array.isArray(list) || !list.every((item) =>
        typeof item?.id === 'string' && typeof item.name === 'string' && Array.isArray(item.trackIds)
      )) return;
      const armed = armedCollectionId && collections.find((item) => item.id === armedCollectionId);
      collections = list;
      if (armed) {
        // 載入只送 ID，伺服器會依最新順序加入；內容變動後不能沿用第一次點選。
        const next = collections.find((item) => item.id === armed.id);
        if (!next || next.name !== armed.name || next.trackIds.length !== armed.trackIds.length ||
            next.trackIds.some((id, i) => id !== armed.trackIds[i])) {
          disarmCollection();
          if (next) showToast(t('controller.collectionChanged'), 'warning');
          return;
        }
      }
      renderCollections();
    }

    SocketClient.on('savedPlaylists:list', applyCollections);
    SocketClient.on('connection-change', (connected) => {
      if (connected) SocketClient.sendWithCallback('savedPlaylists:get', null, applyCollections);
    });
    if (typeof window !== 'undefined') window.addEventListener('i18n:change', renderCollections);
  }

  // ═══════════════════════════════════════════
  // Toast 通知
  // ═══════════════════════════════════════════

  function showToast(message, type = 'info') {
    if (typeof ErrorHandler !== 'undefined') {
      ErrorHandler.showToast(message, type);
    } else {
      // Fallback
      const toast = document.getElementById('ctrl-toast');
      if (!toast) return;

      toast.textContent = message;
      toast.className = `ctrl-toast ${type} visible`;

      clearTimeout(toast._timeout);
      toast._timeout = setTimeout(() => {
        toast.classList.remove('visible');
      }, 4000);
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('i18n:change', () => {
      applyLyricSettings(lyricSettings);
      renderPlaylist();
      const connected = dom.connectionStatus.classList.contains('connected');
      dom.connectionText.textContent = t(connected ? 'status.connected' : 'status.connecting');
      if (currentTrackIndex < 0) dom.trackTitle.textContent = t('player.noTrack');
    });
  }

})();
