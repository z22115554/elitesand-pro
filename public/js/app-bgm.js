/**
 * BGM 待機音樂（仿「歌回救星」雙軌切換）。
 *
 * 播放引擎完全在這個檔案、完全獨立於主播放鏈（app-playback.js）：自己的 <audio>、
 * 自己的 AudioContext/GainNode。BGM 清單本身是伺服器端一份旁路清單（server/services/
 * bgm-playlist.js），只存媒體庫 id，不進 playState.playlist、不進 setlist——這是待機
 * 音樂，不是要唱的歌。
 *
 * 對外只曝露 AppBgm.syncWithPlayback(isSongPlaying, reason)，由 app-playback.js 在
 * 「使用者按下播放/暫停」與「播放清單播完」兩個時機呼叫：唱歌開始→BGM 立刻淡出暫停；
 * 唱歌暫停/結束→BGM 淡入恢復，但不是立刻——使用者實測回報立刻接回來太突兀（可能還在
 * 調整麥克風、準備下一首），所以恢復前有一段可調的等待時間，「暫停」跟「播完」各自
 * 一個延遲值（reason: 'pause' | 'end'）。不清楚競品（歌回救星）怎麼算這段空白，所以
 * 做成使用者自己可調的參數，不是我們猜一個數字硬編碼。
 *
 * 開關（bgm:enable/disable）與播放狀態回報（bgm:status）走 socket 同步，讓手機遙控器
 * 也能看到並操作，跟一般播放控制同一個待遇（不像 Twitch/公開點歌限桌面）。音量／延遲
 * 調整與清單管理（含本機上傳、YouTube 匯入）只在桌面面板——實際播放引擎只在這裡。
 */
(function () {
  'use strict';

  const { escapeHtml } = SharedUtils;
  const el = (id) => document.getElementById(id);
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);

  let enabled = false;
  let tracks = [];          // 可播放清單（伺服器端已過濾出音檔還在的）
  let currentIndex = -1;
  let localPlaying = false; // BGM 引擎目前實際是不是在播
  let reportedPlayingOnSocket = null;
  let songIsPlaying = false; // 目前是不是正在唱歌（由 app-playback.js 回報）
  let manualPause = false;  // 使用者在 BGM 頁自己按暫停（跟「唱歌中被自動暫停」分開）
  let pendingResumeTimer = null;
  let volume = 70;               // 0-100
  let pauseResumeDelayMs = 3000;
  let endResumeDelayMs = 5000;
  // 觀眾演出時 BGM 讓路（設定與狀態；邏輯在下面「觀眾演出」那一段）
  let alertTiming = { bgm: 'duck', bgmDuck: 25 };
  let alertActive = '';
  let pausedForAlert = false;
  let alertSafetyTimer = null;
  let alertResumeTimer = null;

  const audioEl = document.createElement('audio');
  audioEl.id = 'bgm-audio-player';
  audioEl.preload = 'auto';
  audioEl.style.display = 'none';
  document.body.appendChild(audioEl);

  let actx = null, sourceNode = null, trackGainNode = null, volumeGainNode = null, fadeGainNode = null, duckGainNode = null;
  function ensureAudioGraph() {
    if (actx) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    actx = new Ctor();
    sourceNode = actx.createMediaElementSource(audioEl);
    trackGainNode = actx.createGain();  // 每首歌的響度校正（跟主播放鏈同一套 -14 LUFS 對齊）
    volumeGainNode = actx.createGain(); // 使用者自訂 BGM 音量
    volumeGainNode.gain.value = volume / 100;
    fadeGainNode = actx.createGain();   // 淡入/淡出的音量包絡
    fadeGainNode.gain.value = 0;
    duckGainNode = actx.createGain();   // 觀眾演出時把 BGM 壓低（跟淡入淡出分開，兩者互不干擾）
    // 第一次播放可能在演出開始後：當時還沒有 GainNode 可以壓低。
    duckGainNode.gain.value = alertActive && alertTiming.bgm === 'duck' ? alertTiming.bgmDuck / 100 : 1;
    sourceNode.connect(trackGainNode);
    trackGainNode.connect(volumeGainNode);
    volumeGainNode.connect(fadeGainNode);
    fadeGainNode.connect(duckGainNode);
    duckGainNode.connect(actx.destination);
  }

  const FADE_SECONDS = 0.25; // 人耳可接受、不會喀一聲，也不會拖太久顯得反應遲鈍
  function fadeTo(target, seconds = FADE_SECONDS) {
    ensureAudioGraph();
    if (!actx) return;
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    const now = actx.currentTime;
    fadeGainNode.gain.cancelScheduledValues(now);
    fadeGainNode.gain.setValueAtTime(fadeGainNode.gain.value, now);
    fadeGainNode.gain.linearRampToValueAtTime(target, now + seconds);
  }

  // 重整清單可能換掉同一 id 的音檔。開關只重套目前 <audio> 真正載入的版本。
  let loadedLufs = null;
  function applyTrackLoudness(track) {
    ensureAudioGraph();
    loadedLufs = Number.isFinite(track?.loudnessLufs) ? track.loudnessLufs : null;
    applyNormalization(window.AudioProcessor?.isNormalizationEnabled?.() !== false);
  }

  function applyNormalization(on, smooth = false) {
    if (!trackGainNode) return;
    const gain = trackGainNode.gain;
    const target = on && window.LoudnessGain
      ? LoudnessGain.dbToLinear(LoudnessGain.computeTrackGainDb(loadedLufs)) : 1;
    const now = actx.currentTime;
    const current = gain.value;
    gain.cancelScheduledValues(now);
    if (smooth && localPlaying) {
      gain.setValueAtTime(current, now);
      gain.linearRampToValueAtTime(target, now + 0.02);
    } else {
      gain.setValueAtTime(target, now);
    }
  }

  function applyVolume() {
    if (volumeGainNode) volumeGainNode.gain.value = volume / 100;
  }

  function clearPendingResume() {
    if (pendingResumeTimer) { clearTimeout(pendingResumeTimer); pendingResumeTimer = null; }
    renderStatus();
  }

  function cancelAlertResume() {
    clearTimeout(alertResumeTimer);
    alertResumeTimer = null;
    pausedForAlert = false;
  }

  function reportStatus(playing) {
    if (localPlaying !== playing) {
      localPlaying = playing;
      if (SocketClient.send('bgm:status', { playing })) {
        reportedPlayingOnSocket = playing ? SocketClient.getId() : null;
      }
    }
    renderStatus();
  }

  function reconcileReportedStop(serverPlaying) {
    if (localPlaying || !reportedPlayingOnSocket || typeof serverPlaying !== 'boolean') return;
    // 面板斷線時漏送暫停，重連後只撤回此面板自己送出的播放中回報。
    if (!serverPlaying || SocketClient.send('bgm:status', { playing: false, stoppedOnSocket: reportedPlayingOnSocket })) {
      reportedPlayingOnSocket = null;
    }
  }

  // 換曲時 localPlaying 可能沿用上首的狀態，只有本次 play() 成功才接手後續媒體錯誤。
  let playingSource = '';
  function loadTrack(index, autoplay) {
    const track = tracks[index];
    if (!track || !track.filename) return false;
    currentIndex = index;
    applyTrackLoudness(track);
    playingSource = '';
    audioEl.src = `/audio/${encodeURIComponent(track.filename)}`;
    renderTrackList();
    if (autoplay) startPlayback({ automaticSwitch: localPlaying });
    return true;
  }

  // 淡出後才真正 pause 的計時器：淡出那 0.25 秒內又要播（手動連按、恢復延遲設 0 秒時暫停歌曲
  // 又馬上繼續），舊計時器會在新的播放開始後把它暫停，畫面顯示播放中、其實沒有聲音。
  let pauseAfterFadeTimer = null;
  let pendingPlay = null;

  function isPlaybackHeld() {
    return window.ElitesandShell?.confirmRendererRecovery && window.AppShared?.rendererRecoveryPending !== false;
  }

  function startPlayback({ automaticSwitch = false } = {}) {
    clearPendingResume();
    if (!enabled || !tracks.length || songIsPlaying || manualPause || isPlaybackHeld()) return;
    if (alertActive && alertTiming.bgm === 'pause') { pausedForAlert = true; return; } // 演出結束後再接回來
    // 只有真的要起播，才能取消前一次淡出後排好的暫停。
    cancelAlertResume();
    clearTimeout(pauseAfterFadeTimer);
    pauseAfterFadeTimer = null;
    ensureAudioGraph();
    if (currentIndex === -1 || !audioEl.src) loadTrack(0, false);
    const source = audioEl.src;
    const attempt = audioEl.play();
    pendingPlay = attempt;
    renderTransportState();
    attempt.then(() => {
      if (pendingPlay !== attempt) return;
      pendingPlay = null;
      // 載入完成前播放條件可能改變，仍要確認目前可以淡入。
      if (songIsPlaying || !enabled || manualPause || isPlaybackHeld() || (alertActive && alertTiming.bgm === 'pause')) {
        try { audioEl.pause(); } catch (e) { /* 靜默 */ }
        if (alertActive && alertTiming.bgm === 'pause') pausedForAlert = true;
        reportStatus(false);
        return;
      }
      playingSource = source;
      fadeTo(1);
      reportStatus(true);
    }).catch(() => {
      if (pendingPlay !== attempt) return;
      pendingPlay = null;
      renderTransportState();
      if (automaticSwitch) reportTrackError(source);
    });
  }

  // 只有這次的來源確定失敗才撤掉播放中狀態，不處理手動操作或載入中斷。
  function reportTrackError(source) {
    if (!source || !localPlaying || !audioEl.paused
      || audioEl.src !== source || audioEl.currentSrc !== source
      || ![2, 3, 4].includes(audioEl.error?.code)) return;
    reportStatus(false);
    const reason = SharedUtils.getAudioErrorMessage(audioEl.error, 'media');
    AppShared.showToast?.(t('bgm.trackStopped', { reason }), 'error');
  }

  audioEl.addEventListener('error', () => reportTrackError(playingSource));

  function pausePlayback() {
    const wasStarting = pendingPlay !== null;
    if (!localPlaying && !wasStarting) return;
    pendingPlay = null;
    fadeTo(0);
    clearTimeout(pauseAfterFadeTimer);
    if (wasStarting) {
      // 音檔還在載入時就撤銷這次起播，避免較晚完成的 play() 跳過恢復等待。
      pauseAfterFadeTimer = null;
      audioEl.pause();
    } else {
      pauseAfterFadeTimer = setTimeout(() => {
        pauseAfterFadeTimer = null;
        try { audioEl.pause(); } catch (e) { /* 靜默 */ }
      }, FADE_SECONDS * 1000 + 30);
    }
    reportStatus(false);
  }

  function holdPlayback() {
    manualPause = true;
    songIsPlaying = false;
    clearPendingResume();
    cancelAlertResume();
    pendingPlay = null;
    clearTimeout(pauseAfterFadeTimer);
    pauseAfterFadeTimer = null;
    audioEl.pause();
    reportStatus(false);
  }

  function scheduleResume(reason) {
    clearPendingResume();
    if (!enabled || manualPause || songIsPlaying || !tracks.length) { renderStatus(); return; }
    const delay = reason === 'end' ? endResumeDelayMs : pauseResumeDelayMs;
    pendingResumeTimer = setTimeout(() => { pendingResumeTimer = null; startPlayback(); }, delay);
    renderStatus();
  }

  audioEl.addEventListener('ended', () => {
    if (!audioEl.ended || pendingPlay !== null || !tracks.length || currentIndex === -1) return;
    const next = (currentIndex + 1) % tracks.length;
    // 淡出期間播完可以先選下一首，起播仍由原本的暫停或恢復流程決定。
    loadTrack(next, localPlaying);
    renderTransportState();
  });

  // ─── 觀眾演出（訂閱／贈訂／揪團）時 BGM 讓路 ───
  // 設定在觀眾演出的「時機與測試」：duck＝壓低音量、pause＝暫停、none＝不動。演出結束（overlay-show:clear）
  // 就恢復；保底計時器確保斷線收不到 clear 時也會恢復，不會讓 BGM 一直卡在小聲或暫停。

  function rampDuck(target, seconds) {
    if (!duckGainNode || !actx) return;
    const now = actx.currentTime;
    duckGainNode.gain.cancelScheduledValues(now);
    duckGainNode.gain.setValueAtTime(duckGainNode.gain.value, now);
    duckGainNode.gain.linearRampToValueAtTime(target, now + seconds);
  }

  function onAlertStart(message) {
    if (!message || (message.kind !== 'alert' && message.kind !== 'raid' && message.kind !== 'donation')) return;
    alertActive = String(message.id || 'alert');
    clearTimeout(alertResumeTimer);
    alertResumeTimer = null;
    clearTimeout(alertSafetyTimer);
    alertSafetyTimer = setTimeout(() => onAlertEnd({ id: alertActive }), Math.max(3000, Number(message.durationMs) || 8000) + 3000);
    if (alertTiming.bgm === 'duck') rampDuck(alertTiming.bgmDuck / 100, 0.3);
    else if (alertTiming.bgm === 'pause' && (localPlaying || pendingPlay !== null)) {
      pausedForAlert = true;
      pausePlayback();
    }
  }

  function onAlertEnd(message) {
    if (!alertActive) return;
    if (message && message.id && message.id !== alertActive) return; // 別的演出的收場，不是這一個
    alertActive = '';
    clearTimeout(alertSafetyTimer);
    rampDuck(1, 0.8);
    if (pausedForAlert) {
      // 下一個演出緊接著開始時，保留本次暫停的接回意圖，最後一場結束再計時。
      clearTimeout(alertResumeTimer);
      alertResumeTimer = setTimeout(() => {
        alertResumeTimer = null;
        if (alertActive) return;
        pausedForAlert = false;
        // 唱歌暫停或播完已排好恢復時間，演出收場不能搶先接回、取消該倒數。
        if (!manualPause && !songIsPlaying && pendingResumeTimer === null) startPlayback();
      }, 700);
    }
  }

  function applyAlertTiming(settings) {
    const tm = settings && settings.alerts && settings.alerts.timing;
    if (!tm) return;
    alertTiming = { bgm: tm.bgm === 'pause' || tm.bgm === 'none' ? tm.bgm : 'duck', bgmDuck: Math.max(0, Math.min(90, Number(tm.bgmDuck) || 0)) };
  }

  SocketClient.on('overlay-show:play', onAlertStart);
  SocketClient.on('overlay-show:clear', onAlertEnd);
  SocketClient.on('overlay-show:settings', applyAlertTiming);
  SocketClient.on('connection-change', (connected) => {
    if (connected) SocketClient.sendWithCallback('overlay-show:settings:get', {}, (result) => { if (result?.ok) applyAlertTiming(result.settings); });
    else if (alertActive) onAlertEnd({ id: alertActive });
  });

  /** 由 app-playback.js 呼叫：isSongPlaying=true 表示正在唱歌，BGM 該讓路；
   *  reason 只在 isSongPlaying=false 時有意義：'pause'=使用者暫停歌曲、'end'=播放清單自然播完。 */
  function syncWithPlayback(isSongPlaying, reason) {
    songIsPlaying = isSongPlaying;
    renderTransportState();
    if (!enabled) return;
    if (isSongPlaying) {
      clearPendingResume();
      pausePlayback();
    } else {
      scheduleResume(reason);
    }
  }

  // 直接切歌起播也要讓路。停播／切回待命只解除按鈕鎖定，不新排接回；
  // 使用者暫停、自然唱完和播放模式仍各自決定何時恢復。
  function observeLivePlayback(playing) {
    if (songIsPlaying === playing || window.PlayerMode?.isActive()) return;
    if (playing) return syncWithPlayback(true);
    songIsPlaying = false;
    renderTransportState();
  }

  // ─── 手動播放/暫停/下一首（BGM 頁自己的傳輸控制，跟自動跟隨唱歌狀態分開） ───
  function manualTogglePlay() {
    if (songIsPlaying) return; // 唱歌中不可手動搶播，傳輸鍵本來就會被停用
    if (localPlaying || pendingPlay !== null) {
      manualPause = true;
      clearPendingResume();
      pausePlayback();
    } else {
      manualPause = false;
      startPlayback();
    }
  }

  function manualNext() {
    if (!tracks.length) return;
    const next = (currentIndex + 1) % tracks.length;
    const shouldPlay = localPlaying || (!songIsPlaying && !manualPause && enabled);
    if (!loadTrack(next, false)) return;
    if (shouldPlay) startPlayback();
    else renderTransportState();
  }

  // ─── UI ───
  function renderStatus() {
    const toggle = el('bgm-enable-toggle');
    if (toggle) toggle.checked = enabled;
    const chip = el('bgm-status-chip');
    if (chip) {
      if (!enabled) { chip.textContent = t('bgm.statusDisabled'); chip.dataset.state = 'off'; }
      else if (localPlaying) { chip.textContent = t('bgm.statusPlaying'); chip.dataset.state = 'on'; }
      else if (pendingResumeTimer) { chip.textContent = t('bgm.statusWaiting'); chip.dataset.state = 'warn'; }
      else { chip.textContent = t('bgm.statusPaused'); chip.dataset.state = 'muted'; }
    }
    renderTransportState();
  }

  function renderTransportState() {
    const playBtn = el('bgm-transport-play');
    const nextBtn = el('bgm-transport-next');
    const disabled = !enabled || !tracks.length || songIsPlaying;
    if (playBtn) {
      playBtn.disabled = disabled;
      playBtn.textContent = localPlaying || pendingPlay !== null ? t('bgm.transportPause') : t('bgm.transportPlay');
    }
    if (nextBtn) nextBtn.disabled = disabled;
    const nowPlaying = el('bgm-now-playing');
    if (nowPlaying) nowPlaying.textContent = tracks[currentIndex]?.title || t('bgm.nowPlayingEmpty');
  }

  function renderTrackList() {
    const list = el('bgm-track-list');
    if (!list) return;
    if (!tracks.length) {
      list.innerHTML = `<li class="bgm-track-empty">${escapeHtml(t('bgm.listEmpty'))}</li>`;
      return;
    }
    list.innerHTML = tracks.map((track, index) => `
      <li class="bgm-track-item${index === currentIndex ? ' active' : ''}" data-id="${escapeHtml(track.id)}">
        <span class="bgm-track-title">${escapeHtml(track.title || track.id)}</span>
        <button type="button" class="btn btn-sm btn-ghost bgm-track-remove" data-id="${escapeHtml(track.id)}" aria-label="${escapeHtml(t('common.delete'))}">✕</button>
      </li>
    `).join('');
  }

  // The Library's authoritative push can rename a BGM member without changing audio or membership.
  function syncLibraryTitles(libraryById) {
    if (!tracks.length) return;
    const list = el('bgm-track-list');
    let nextTracks = null;
    let repaint = false;
    for (let index = 0; index < tracks.length; index++) {
      const track = tracks[index];
      const id = String(track.id);
      const title = libraryById.get(id)?.title;
      if (typeof title !== 'string' || !title.trim() || title === track.title) continue;
      if (!nextTracks) nextTracks = tracks.slice();
      nextTracks[index] = { ...track, title };
      const row = list?.children?.[index];
      const label = row?.dataset.id === id ? row.querySelector('.bgm-track-title') : null;
      if (label) label.textContent = title;
      else if (list) repaint = true;
      if (index === currentIndex) {
        const nowPlaying = el('bgm-now-playing');
        if (nowPlaying) nowPlaying.textContent = title;
      }
    }
    if (!nextTracks) return;
    tracks = nextTracks;
    if (repaint) renderTrackList();
  }

  function renderSettingsUi() {
    const volumeSlider = el('bgm-volume-slider');
    const volumeVal = el('bgm-volume-val');
    if (volumeSlider && document.activeElement !== volumeSlider) volumeSlider.value = String(volume);
    if (volumeVal) volumeVal.textContent = `${volume}%`;
    const pauseSlider = el('bgm-pause-delay-slider');
    const pauseVal = el('bgm-pause-delay-val');
    if (pauseSlider && document.activeElement !== pauseSlider) pauseSlider.value = String(Math.round(pauseResumeDelayMs / 1000 * 10) / 10);
    if (pauseVal) pauseVal.textContent = t('bgm.delaySeconds', { seconds: (pauseResumeDelayMs / 1000).toFixed(1) });
    const endSlider = el('bgm-end-delay-slider');
    const endVal = el('bgm-end-delay-val');
    if (endSlider && document.activeElement !== endSlider) endSlider.value = String(Math.round(endResumeDelayMs / 1000 * 10) / 10);
    if (endVal) endVal.textContent = t('bgm.delaySeconds', { seconds: (endResumeDelayMs / 1000).toFixed(1) });
  }

  function applyPlaylist(payload) {
    // A failed read is not an empty playlist and must not stop standby audio.
    if (payload?.ok === false || !Array.isArray(payload?.tracks)) return;
    const previousTracks = tracks;
    const previousIndex = currentIndex;
    const previousId = previousTracks[previousIndex]?.id || null;
    tracks = payload.tracks;
    currentIndex = previousId ? tracks.findIndex((track) => track.id === previousId) : -1;
    const removedPendingTrack = currentIndex === -1 && pendingPlay !== null;
    if (removedPendingTrack) pendingPlay = null; // 舊 play() 即使晚到，也不再回報或控制新的一首。
    // 正在播的那首被移出 BGM 清單（或音檔被清掉）：換 src 會讓音樂停掉，要接著播下一首，
    // 不然畫面還顯示播放中、其實已經沒有聲音（'ended' 也不會再觸發）。
    if (currentIndex === -1 && tracks.length && localPlaying) {
      let successor = 0;
      if (previousIndex >= 0 && previousIndex < previousTracks.length - 1) {
        const byId = new Map(tracks.map((track, index) => [track.id, index]));
        // Continue after the removed song, skipping any other removed rows.
        for (let i = previousIndex + 1; i < previousTracks.length; i++) {
          const index = byId.get(previousTracks[i].id);
          if (index !== undefined) { successor = index; break; }
        }
      }
      loadTrack(successor, true);
    } else if (!tracks.length && localPlaying) pausePlayback();
    else if (removedPendingTrack) {
      // play() 還在載入時 localPlaying 仍是 false，需要自己取消已被移除的來源。
      audioEl.pause();
      if (tracks.length && !manualPause && enabled && !songIsPlaying) loadTrack(0, true);
    }
    renderTrackList();
    renderTransportState();
  }

  function requestPlaylist() {
    SocketClient.sendWithCallback('bgm:list', null, (result) => applyPlaylist(result));
  }

  function pushSettings(patch) {
    SocketClient.sendWithCallback('bgm:settings:set', patch, (result) => {
      if (!result?.ok) return;
      volume = result.settings.volume;
      pauseResumeDelayMs = result.settings.pauseResumeDelayMs;
      endResumeDelayMs = result.settings.endResumeDelayMs;
      applyVolume();
      renderSettingsUi();
    });
  }

  function importYouTubeUrl(url) {
    if (typeof AppShared.queueYouTubeImport !== 'function') return;
    AppShared.queueYouTubeImport(url, {
      source: 'BGM',
      sourceKey: 'bgm.importSource',
      skipPlaylistInsert: true,
      onLibraryImported: (track) => new Promise((resolve, reject) => {
        const fail = (code, key) => reject(Object.assign(new Error(t(key)), { code }));
        if (!track?.id) { fail('BGM_IMPORT_NOT_ADDED', 'bgm.importNotAdded'); return; }
        SocketClient.sendWithCallback('bgm:addTracks', { trackIds: [track.id] }, (result) => {
          if (result?.ok && Array.isArray(result.trackIds) && result.trackIds.includes(track.id)) {
            requestPlaylist();
            resolve('bgm.importAdded');
          } else if (result) {
            fail('BGM_IMPORT_NOT_ADDED', 'bgm.importNotAdded');
          } else {
            fail('BGM_IMPORT_ADD_UNCONFIRMED', 'bgm.importAddUnconfirmed');
          }
        }, { reportTransportError: false, notifyIfDisconnectedAfterSend: true });
      }),
    }).catch(() => {}); // The import work center owns the result and its retry action.
  }

  async function uploadLocalFiles(files) {
    if (!files || !files.length) return;
    const ready = typeof ErrorHandler !== 'undefined' ? ErrorHandler.filterOversizeAudioUploads?.(files) : null;
    if (ready?.warning) {
      if (!ready.files.length) {
        AppShared.showToast?.(t('bgm.uploadFailed', { message: ready.warning }), 'error');
        return;
      }
      AppShared.showToast?.(ready.warning, 'warning');
    }
    const uploadFiles = ready?.files || files;
    // Match the /api/upload multipart limit after the existing size filter.
    const limit = 20;
    if (uploadFiles.length > limit) {
      const message = AppShared.getAudioUploadFailure({ code: 'LOCAL_AUDIO_UPLOAD_TOO_MANY', limit });
      AppShared.showToast?.(t('bgm.uploadFailed', { message }), 'error');
      return;
    }
    const formData = new FormData();
    Array.from(uploadFiles).forEach((file) => formData.append('files', file));
    try {
      const res = await PinAuth.fetchWithPin('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      const failedFiles = AppShared.getAudioUploadFailure(data);
      if (!data.success || !Array.isArray(data.tracks)) throw new Error(failedFiles || data.error || 'upload failed');
      if (failedFiles) AppShared.showToast?.(failedFiles, 'warning');
      const ids = data.tracks.map((track) => track.id).filter(Boolean);
      if (!ids.length) return;
      SocketClient.sendWithCallback('bgm:addTracks', { trackIds: ids }, (result) => {
        if (result?.ok) requestPlaylist();
      });
    } catch (error) {
      AppShared.showToast?.(t('bgm.uploadFailed', { message: error?.message || '' }), 'error');
    }
  }

  function wireUi() {
    el('normalization-toggle')?.addEventListener('change', (event) => {
      applyNormalization(event.target.checked, true);
    });
    const toggle = el('bgm-enable-toggle');
    if (toggle) {
      toggle.addEventListener('change', () => {
        const event = toggle.checked ? 'bgm:enable' : 'bgm:disable';
        toggle.disabled = true;
        SocketClient.sendWithCallback(event, null, (result) => {
          toggle.disabled = false;
          if (!result?.ok) { toggle.checked = enabled; return; }
        });
      });
    }
    el('bgm-transport-play')?.addEventListener('click', manualTogglePlay);
    el('bgm-transport-next')?.addEventListener('click', manualNext);

    const volumeSlider = el('bgm-volume-slider');
    if (volumeSlider) {
      volumeSlider.addEventListener('input', () => {
        volume = Number(volumeSlider.value) || 0;
        applyVolume();
        const volumeVal = el('bgm-volume-val');
        if (volumeVal) volumeVal.textContent = `${volume}%`;
      });
      volumeSlider.addEventListener('change', () => pushSettings({ volume }));
    }
    const pauseSlider = el('bgm-pause-delay-slider');
    if (pauseSlider) {
      pauseSlider.addEventListener('change', () => pushSettings({ pauseResumeDelayMs: Math.round(Number(pauseSlider.value) * 1000) }));
    }
    const endSlider = el('bgm-end-delay-slider');
    if (endSlider) {
      endSlider.addEventListener('change', () => pushSettings({ endResumeDelayMs: Math.round(Number(endSlider.value) * 1000) }));
    }

    const importButton = el('bgm-import-button');
    const importInput = el('bgm-import-url');
    if (importButton && importInput) {
      importButton.addEventListener('click', () => {
        const url = importInput.value.trim();
        if (!url) return;
        importInput.value = '';
        importYouTubeUrl(url);
      });
      importInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') importButton.click();
      });
    }
    const uploadButton = el('bgm-upload-button');
    const uploadInput = el('bgm-upload-input');
    if (uploadButton && uploadInput) {
      uploadButton.addEventListener('click', () => uploadInput.click());
      uploadInput.addEventListener('change', () => {
        uploadLocalFiles(uploadInput.files);
        uploadInput.value = '';
      });
    }
    const list = el('bgm-track-list');
    if (list) {
      list.addEventListener('click', (event) => {
        const button = event.target.closest('.bgm-track-remove');
        if (!button) return;
        const id = button.dataset.id;
        SocketClient.sendWithCallback('bgm:removeTracks', { trackIds: [id] }, (result) => {
          if (result?.ok) requestPlaylist();
        });
      });
    }
  }

  SocketClient.on('bgm:settings:update', (settings) => {
    if (!settings) return;
    const wasEnabled = enabled;
    enabled = settings.enabled === true;
    if (typeof settings.volume === 'number') volume = settings.volume;
    if (typeof settings.pauseResumeDelayMs === 'number') pauseResumeDelayMs = settings.pauseResumeDelayMs;
    if (typeof settings.endResumeDelayMs === 'number') endResumeDelayMs = settings.endResumeDelayMs;
    applyVolume();
    renderSettingsUi();
    renderStatus();
    if (enabled) reconcileReportedStop(settings.playing);
    else reportedPlayingOnSocket = null;
    if (wasEnabled && !enabled) {
      manualPause = false;
      clearPendingResume();
      cancelAlertResume();
      pausePlayback();
    }
    if (!wasEnabled && enabled) requestPlaylist();
  });
  SocketClient.on('bgm:playlist', applyPlaylist);
  SocketClient.on('bgm:playlist:pruned', requestPlaylist);
  SocketClient.on('connection-change', (connected) => { if (connected && enabled) requestPlaylist(); });

  document.addEventListener('DOMContentLoaded', wireUi);
  if (document.readyState !== 'loading') wireUi();
  window.addEventListener('i18n:change', () => { renderStatus(); renderTrackList(); renderSettingsUi(); });

  window.AppBgm = {
    syncWithPlayback,
    observeLivePlayback,
    syncLibraryTitles,
    holdAfterRendererLoss: holdPlayback,
    isPlaying: () => localPlaying,
    // 只讀：給自動化測試確認「演出時 BGM 讓路」有生效
    alertDebug: () => ({ alertActive, pausedForAlert, localPlaying, duck: duckGainNode ? duckGainNode.gain.value : null, timing: { ...alertTiming } }),
  };
})();
