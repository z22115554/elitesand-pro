/**
 * 播放控制 —— 播放/暫停/上一首/下一首/進度條拖曳/offset 校正/變調變速/音量/SoundTouch。
 *
 * 風險最高的一批：SoundTouch/Tone.js 初始化時序、<audio> 元素狀態、迷你播放器代理呼叫
 * 全部在這裡。playlist/currentTrackIndex 仍由 app.js 持有（透過 AppShared.state 代理讀寫）；
 * currentOffsetMs/lastPlayTimeMs/currentPitchShift/currentPlaybackRate 這幾個只有播放相關
 * 程式碼會用到，改成由「這個檔案」當本體，同樣透過 AppShared.state 代理曝露。
 *
 * 對外暴露：playTrack/stopPlayback/updatePlayButton/updateMiniPlayerInfo/updateOffsetDisplay/
 * applyPitchAndSpeed（供 app.js 的 state:sync 等跨模組 dispatch 呼叫）。
 */
(function () {
  'use strict';

  const { formatTime, safeHttpUrl } = SharedUtils;
  const { dom } = AppShared;
  const state = AppShared.state;
  const t = (key, vars) => window.I18n ? window.I18n.t(key, vars) : key;

  const audioPlayer = document.getElementById('audio-player');
  let audioErrorCount = 0;
  let audioErrorSkipAllowed = false;
  let audioErrorSkipTimer = null;
  let pendingAudioMetadataSeek = null;

  let lastSyncTime = 0;
  const SYNC_INTERVAL = 200;
  let isSeeking = null; // 正在拖曳的進度條、指標和音軌載入序號

  // Phase 7: 變調與變速狀態
  let currentPitchShift = 0;   // 半音偏移，-12 ~ +12
  let currentPlaybackRate = 1.0; // 播放速率，0.5 ~ 1.5
  let audioProcessorReady = false;

  // 即時變調由 AudioWorklet 處理，Signalsmith 初始化失敗時由 SoundTouch 接手。
  // AudioWorklet 不可用或解碼失敗時，交給既有的 <audio>+Tone 備援。
  const useSoundTouch = true;
  // ── 連續播放：ON＝一首播完自動播下一首（player 模式）；OFF（預設）＝單曲，播完停 ──
  let continuousPlay = false;
  try { continuousPlay = localStorage.getItem('vk-continuous') === '1'; } catch (e) { /* 靜默 */ }
  let stReady = false;            // 當前歌的 buffer 是否已 decode 完成
  let stCtx = null, stGain = null;
  let stTrackGain = null;         // 統一音量：每首歌的響度校正增益（-14 LUFS 對齊）
  let stLimiter = null;           // 統一音量提升小聲歌時的防爆音保險（高門檻，平常完全透明）
  let isPlaying = false;
  // Acknowledged native start, independent of the PracticeCards one-shot intent.
  let nativeMixerIntent = null;

  // ── AI 分離雙軌播放：已完成分離且同時有伴奏／人聲 stem 的歌曲自動啟用。
  // 伴奏＝主 SoundTouchEngine（跟一般單軌播放共用同一份，只是把它載入的檔案換成伴奏檔）；
  // 人聲＝第二份獨立的 SoundTouchEngine（同一個
  // AudioContext、各自的 AudioWorkletNode），跟著伴奏同步 play/pause/seek/pitch/tempo。
  // 兩軌共用輸出 frame，播放位置依已渲染的 sample 數推進。
  let separationActive = false; // 目前這首歌是否實際使用伴奏＋人聲雙 stem
  let vocalsSTEngine = null, vocalsGain = null, vocalsDelay = null, vocalsMasterGain = null;
  // 練唱「示範」用的分接點：人聲引擎 → vocalsTap（增益 1，聽感不變）→ vocalsGain。
  // 練唱頁從這裡接出原唱人聲做音高偵測，不受人聲音量（可能調到 0）影響。
  let vocalsTap = null;
  const practiceVocalTaps = new Set();
  // A1：伴奏鏈上有 stLimiter（DynamicsCompressor，Chromium 有 lookahead 前視延遲），人聲鏈
  // 沒有，導致分離播放時伴奏固定慢人聲幾 ms。人聲鏈補一個等長 DelayNode 補回來。
  // 實測基準約 6ms；留 localStorage 覆寫（vk-separation-comp-latency-ms）方便實機微調。
  let separationCompLatencySec = 0.006;
  try {
    const savedComp = parseFloat(localStorage.getItem('vk-separation-comp-latency-ms'));
    if (Number.isFinite(savedComp)) separationCompLatencySec = Math.max(0, Math.min(50, savedComp)) / 1000;
  } catch (e) { /* 靜默 */ }
  // 「載入待命」與「按播放」是兩個獨立時機（點清單只載入不播放，稍後才按播放鍵）。
  // 伴奏／人聲平行解碼，誰先好誰不一定；若使用者在人聲還沒解完前就按播放，伴奏
  // 這邊可能已經 ready 而直接開播，此時必須知道「人聲還在飛」才能等它、而不是
  // 誤判成「這首沒有人聲」直接放棄（見 requestPlayback 的 startST）。
  let vocalsLoadPromise = null;
  // 新使用者預設保留 20% 導唱；已有使用者沿用既有 localStorage 設定。
  let vocalsVolume = 0.2;
  try {
    const saved = parseFloat(localStorage.getItem('vk-separation-vocals-volume'));
    if (Number.isFinite(saved)) vocalsVolume = Math.max(0, Math.min(1.5, saved));
  } catch (e) { /* 靜默 */ }

  function trackSupportsSeparation(track) {
    return !!(track && track.separationStatus === 'done' && track.vocalsFile && track.instrumentalFile);
  }

  function ensureVocalsChain() {
    if (vocalsSTEngine) return;
    stInitChain(); // 確保 stCtx 存在（人聲共用同一個 AudioContext；idempotent，可安全重複呼叫）
    if (!stCtx || typeof window.createSoundTouchEngine !== 'function') return; // 極罕見：SoundTouch 完全不可用，人聲留空、伴奏正常播放
    vocalsSTEngine = window.createSoundTouchEngine({ preserveFormants: true });
    vocalsGain = stCtx.createGain();
    vocalsGain.gain.value = vocalsVolume;
    vocalsMasterGain = stCtx.createGain();
    // 人聲不跟「音量」拉桿（那條只管伴奏，使用者 2026-11-23 確認），只跟靜音：靜音時一起關。
    vocalsMasterGain.gain.value = isVolumeMuted() ? 0 : 1;
    // 人聲鏈：vocalsGain → vocalsDelay →（下游看雙路路由開了沒：直接到 destination
    // 或接雙路耳機節點）。vocalsDelay 補的是「伴奏鏈那顆 limiter 的前視延遲」，人聲仍
    // 不經過 stTrackGain/limiter（不套響度標準化，維持既有決定）。
    vocalsDelay = stCtx.createDelay(1);
    vocalsDelay.delayTime.value = separationCompLatencySec;
    vocalsGain.connect(vocalsMasterGain);
    vocalsMasterGain.connect(vocalsDelay);
    // 這裡必須自己判斷下游，不能一律接 destination 等 wireDualRouting() 來改：雙路路由
    // 已經接上時（前一首沒分離、人聲鏈那時還不存在），playTrack() 之後呼叫的
    // wireDualRouting(true) 會因為「狀態沒變」直接 return，這條新的人聲鏈就永遠留在
    // destination 上、繞過 dualHeadphoneDelay。伴奏有那顆延遲、人聲沒有，聽起來就是
    // 「伴奏慢了同步偏移那麼多」，暫停時伴奏還會多播那一小段（實測回報）。
    if (dualRoutingWired && dualHeadphoneDelay) vocalsDelay.connect(dualHeadphoneDelay);
    else vocalsDelay.connect(stCtx.destination);
    vocalsTap = stCtx.createGain();
    vocalsTap.connect(vocalsGain);
    for (const node of practiceVocalTaps) { try { vocalsTap.connect(node); } catch (e) {} }
    vocalsSTEngine.attach(stCtx, vocalsTap);
  }

  function retireVocalsChain() {
    // Capture this generation's graph before the next song creates its own.
    // Preserve the 6ms compensation delay long enough to emit the worklet tail.
    const retired = [vocalsTap, vocalsGain, vocalsMasterGain, vocalsDelay].filter(Boolean);
    const delayMs = Math.ceil((separationCompLatencySec + 128 / (stCtx?.sampleRate || 48000)) * 1000);
    let released;
    try { released = vocalsSTEngine?.dispose(); } catch (_) {}
    Promise.resolve(released).catch(() => {}).then(() => {
      setTimeout(() => {
        for (const node of retired) { try { node.disconnect(); } catch (_) {} }
      }, delayMs);
    });
    vocalsSTEngine = null; vocalsGain = null; vocalsMasterGain = null;
    vocalsDelay = null; vocalsTap = null; vocalsLoadPromise = null;
  }

  /** 練唱示範：把原唱人聲（升降 Key 後、音量前）接到 node；回傳解除函式。換歌重建人聲鏈時會自動接回。 */
  function connectPracticeVocalTap(node) {
    if (!node) return () => {};
    practiceVocalTaps.add(node);
    if (vocalsTap) { try { vocalsTap.connect(node); } catch (e) {} }
    return () => {
      practiceVocalTaps.delete(node);
      if (vocalsTap) { try { vocalsTap.disconnect(node); } catch (e) {} }
    };
  }

  /** 載入這首歌的人聲，並把 promise 記在模組層——requestPlayback 按播放鍵時若伴奏已經
   * ready、人聲卻還沒解完，要能拿到這個 promise 等它，而不是直接放棄人聲。 */
  function loadVocalsFor(track, masterPromise) {
    const token = stLoadToken;
    const initial = vocalsSTEngine
      ? vocalsSTEngine.load('/audio/' + encodeURIComponent(track.vocalsFile))
      : Promise.resolve(false);
    vocalsLoadPromise = (async () => {
      const [ok] = await Promise.all([initial, masterPromise]);
      if (!ok || token !== stLoadToken || !stReady) return false;
      const masterBackend = SoundTouchEngine.getBackend?.(), vocalBackend = vocalsSTEngine.getBackend?.();
      if (masterBackend && vocalBackend && masterBackend !== vocalBackend) {
        stReady = false;
        const [masterOk, vocalOk] = await Promise.all([
          SoundTouchEngine.load('/audio/' + encodeURIComponent(track.instrumentalFile), { backend: 'soundtouch' }),
          vocalsSTEngine.load('/audio/' + encodeURIComponent(track.vocalsFile), { backend: 'soundtouch' }),
        ]);
        if (token !== stLoadToken) return false;
        stReady = masterOk;
        return masterOk && vocalOk;
      }
      return true;
    })();
    return vocalsLoadPromise;
  }

  // 已分離歌曲自動顯示人聲音量列；未分離歌曲維持單軌 UI。
  function updateSeparationUiForTrack() {
    if (dom.separationVocalsRow) dom.separationVocalsRow.hidden = !separationActive;
  }

  // 分離完成時，「目前已載入的這首歌」載的還是原始混音——面板不會因為 state:sync
  // 重跑 playTrack（restorePlaybackState 看到 loadedTrackEntryId 相同就早退），
  // 使用者按下播放聽到的仍是原唱，得回清單重點一次同一首才會換成伴奏軌（實測回報）。
  // 這裡在分離完成的當下自動重載一次，換成雙 stem 並維持目前播放位置。
  let sepReloadTimer = null;
  function reloadLoadedTrackForSeparation(trackId, attempt = 0) {
    if (sepReloadTimer) { clearTimeout(sepReloadTimer); sepReloadTimer = null; }
    if (separationActive) return;                                // 已經在用分離音軌
    const index = state.currentTrackIndex;
    if (index < 0 || index >= state.playlist.length) return;
    const track = state.playlist[index];
    if (!track || String(track.id) !== String(trackId)) return;  // 分離的不是這首
    if (!trackSupportsSeparation(track)) {
      // separation:progress 與帶著 stem 檔名的 state:sync 是兩個事件、會競速；
      // 檔名還沒回填就等一下再試，別把這次完成事件丟掉（最多等約 4 秒）。
      if (attempt >= 10) return;
      sepReloadTimer = setTimeout(() => reloadLoadedTrackForSeparation(trackId, attempt + 1), 400);
      return;
    }
    playTrack(index, isPlaying, { notifyServer: false, startTime: lastPlayTimeMs / 1000 });
    AppShared.showToast(`「${track.title}」分離完成，已改用伴奏軌播放`, 'success');
  }

  SocketClient.on('separation:progress', (payload) => {
    if (!payload || payload.stage !== 'done') return;
    if (payload.trackId === undefined || payload.trackId === null) return;
    reloadLoadedTrackForSeparation(payload.trackId);
  });

  if (dom.separationVocalsVolume) {
    dom.separationVocalsVolume.value = Math.round(vocalsVolume * 100);
    if (dom.separationVocalsVolumeVal) dom.separationVocalsVolumeVal.textContent = Math.round(vocalsVolume * 100) + '%';
    updateRangeFill(dom.separationVocalsVolume);
    dom.separationVocalsVolume.addEventListener('input', () => {
      vocalsVolume = parseInt(dom.separationVocalsVolume.value, 10) / 100;
      if (dom.separationVocalsVolumeVal) dom.separationVocalsVolumeVal.textContent = dom.separationVocalsVolume.value + '%';
      updateRangeFill(dom.separationVocalsVolume);
      if (vocalsGain) { try { vocalsGain.gain.value = vocalsVolume; } catch (e) { /* 靜默 */ } }
      try { localStorage.setItem('vk-separation-vocals-volume', String(vocalsVolume)); } catch (e) { /* 靜默 */ }
    });
  }

  // ── 雙路音訊路由（實驗性，docs/AI-SEPARATION-PLAN.md §14 路線 A）：本地監聽（耳機）
  // 與對外（OBS 擷取）分別送到兩個實體裝置、各自獨立音量，對所有歌曲生效；額外疊加的
  // 導唱（觀眾只聽伴奏、主播耳機多聽原唱）才需要這首歌已分離人聲。刻意不搬探索分支的
  // 獨立 DualAudioEngine 模組——這裡要的只是把「已經同步好的伴奏/人聲雙 SoundTouchEngine
  // 輸出」分別送到兩個實體裝置，是下游的路由/扇出問題，不是要不要疊加變調的問題，直接在
  // stGain/vocalsGain（兩個引擎各自的最終輸出節點，平常直接接 stCtx.destination）後面
  // 插入 DelayNode+GainNode 路由層即可，完全複用已驗證的雙 SoundTouch 架構，不必重做
  // pause/seek/變調。
  let dualAudioModeEnabled = false;
  try { dualAudioModeEnabled = localStorage.getItem('vk-dual-audio-mode') === '1'; } catch (e) { /* 靜默 */ }
  let dualAudioActive = false; // 目前這首歌是否「實際」在用雙路路由（等同 dualAudioModeEnabled，獨立追蹤方便其他地方判斷）
  let dualStreamDeviceId = '', dualHeadphoneDeviceId = '';
  try { dualStreamDeviceId = localStorage.getItem('vk-dual-audio-stream-device') || ''; } catch (e) { /* 靜默 */ }
  try { dualHeadphoneDeviceId = localStorage.getItem('vk-dual-audio-headphone-device') || ''; } catch (e) { /* 靜默 */ }
  let dualSyncOffsetMs = 0;
  try {
    const savedOffset = parseFloat(localStorage.getItem('vk-dual-audio-sync-offset-ms'));
    if (Number.isFinite(savedOffset)) dualSyncOffsetMs = Math.max(-1000, Math.min(1000, savedOffset));
  } catch (e) { /* 靜默 */ }
  // 本地監聽／對外各自的音量，疊加在主音量（stGain）之上；一次設定好、很少再動，
  // 所以跟裝置選擇/同步偏移一樣存 localStorage，重開面板不用重調。
  let dualHeadphoneVolume = 1.0, dualStreamVolume = 1.0;
  try {
    const savedHp = parseFloat(localStorage.getItem('vk-dual-audio-headphone-volume'));
    if (Number.isFinite(savedHp)) dualHeadphoneVolume = Math.max(0, Math.min(3.0, savedHp));
  } catch (e) { /* 靜默 */ }
  try {
    const savedStream = parseFloat(localStorage.getItem('vk-dual-audio-stream-volume'));
    if (Number.isFinite(savedStream)) dualStreamVolume = Math.max(0, Math.min(3.0, savedStream));
  } catch (e) { /* 靜默 */ }
  let dualStreamDelay = null, dualHeadphoneDelay = null, dualStreamGain = null, dualHeadphoneGain = null;
  let dualStreamMediaDest = null, dualStreamAudioEl = null;
  let dualRoutingWired = false; // stGain/vocalsGain 目前是接到雙路節點還是直接接 stCtx.destination
  // 兩個實體輸出裝置的切換是非同步的。雙路模式啟用期間把輸出鏈保持 warm，並把
  // setSinkId()/play() 串成單一序列：第一首歌會等裝置真正就緒才起播，快速換裝置時也
  // 保證最後一次設定最後落地，不會被較慢完成的舊 Promise 蓋回去。
  let dualSinkGeneration = 0;
  let dualSinkApplyChain = Promise.resolve(false);
  let dualSinkReadyPromise = null;
  let dualSinkPendingKey = '';
  let dualSinkAppliedKey = '';
  const desktopRouting = !!window.ElitesandShell;
  const issuePanel = document.getElementById('audio-output-issue');
  const issueMessage = document.getElementById('audio-output-issue-message');
  const issueRetry = document.getElementById('audio-output-retry');
  const issueSelect = document.getElementById('audio-output-select');
  const issueContinue = document.getElementById('audio-output-continue');
  const issueNote = document.getElementById('audio-output-continue-note');
  const outputLabels = new Map();
  let routeFailure = null;
  let outputFault = null;
  let lastDualSinkError = null;
  let singleOutputEntry = null;
  let lastDeviceNotice = 0;
  let outputDeviceProbeId = 0;

  function recordDualSinkError(role, stage, errorName) {
    lastDualSinkError = {
      role: role || 'unknown',
      stage: stage || 'unknown',
      errorName: (typeof errorName === 'string' && errorName.trim()) ? errorName.trim().slice(0, 64) : 'Error',
    };
  }

  function rememberAudioOutputLabels(devices) {
    for (const device of devices) {
      if (device.kind === 'audiooutput' && device.label) outputLabels.set(device.deviceId, device.label);
    }
  }

  function outputName(role) {
    const id = role === 'monitor' ? dualHeadphoneDeviceId : dualStreamDeviceId;
    const input = document.getElementById(role === 'monitor' ? 'dual-audio-headphone-device' : 'dual-audio-stream-device');
    const option = input?.selectedOptions?.[0];
    return outputLabels.get(id) || (id && option?.value === id ? option.textContent : '') || t('dualAudio.issueUnnamed');
  }

  function renderOutputIssue() {
    if (!issuePanel) return;
    issuePanel.hidden = !outputFault;
    if (!outputFault) return;
    const { code, role } = outputFault;
    const labels = { monitor: 'dualAudio.issueRole.monitor', program: 'dualAudio.issueRole.program' };
    const messages = {
      missing: 'dualAudio.issue.missing', connect: 'dualAudio.issue.connect', same: 'dualAudio.issue.same',
      removed: 'dualAudio.issue.removed', unsupported: 'dualAudio.issue.unsupported', decode: 'dualAudio.issue.decode',
    };
    const variables = role ? { name: outputName(role), role: t(labels[role]) } : {};
    issueMessage.textContent = t(messages[code], variables);
    issueSelect.hidden = issueContinue.hidden = code === 'decode';
    issueNote.hidden = true;
    issueContinue.textContent = t('dualAudio.issueContinue');
  }

  function clearOutputIssue() {
    outputFault = null;
    routeFailure = null;
    lastDualSinkError = null;
    renderOutputIssue();
  }

  function reportOutputFault(issue = routeFailure || { code: 'unsupported' }) {
    outputFault = issue;
    renderOutputIssue();
    ++dualSinkGeneration;
    dualSinkAppliedKey = '';
    if (dualStreamAudioEl) dualStreamAudioEl.pause();
    ++stLoadToken;
    cancelOutroPauseFinish();
    stopDualAudioClickTest();
    try { SoundTouchEngine.pause(); } catch (_) {}
    try { vocalsSTEngine?.pause(); } catch (_) {}
    audioPlayer.pause();
    christmasVolume?.cancel();
    isPlaying = false;
    updatePlayButton();
    SocketClient.send('play:toggle', false);
  }

  function distinctSinkIds() {
    const physical = (id) => id && id !== 'default' && id !== 'communications';
    return physical(dualHeadphoneDeviceId) && physical(dualStreamDeviceId)
      && dualHeadphoneDeviceId !== dualStreamDeviceId;
  }

  function currentSinksMatch() {
    return distinctSinkIds() && stCtx?.sinkId === dualHeadphoneDeviceId
      && dualStreamAudioEl?.sinkId === dualStreamDeviceId;
  }

  const currentEntryUsesSingleOutput = () => singleOutputEntry !== null && singleOutputEntry === loadedTrackEntryId;

  issueRetry?.addEventListener('click', () => {
    const index = state.currentTrackIndex;
    if (!outputFault || index < 0) return;
    const startTime = lastPlayTimeMs / 1000;
    singleOutputEntry = null;
    clearOutputIssue();
    playTrack(index, true, { notifyServer: false, resumeAfterIssue: true, startTime });
  });
  issueSelect?.addEventListener('click', () => {
    document.querySelector('.nav-item[data-nav="general"]')?.click();
    const card = document.getElementById('dual-audio-card');
    if (card) {
      // 設定總覽、其他分類和搜尋結果都可能隱藏這張卡；先切到正確分類再捲動。
      document.dispatchEvent(new CustomEvent('ui:reveal', { detail: { target: card } }));
      card.open = true;
    }
    card?.scrollIntoView({ block: 'center' });
    const refresh = document.getElementById('dual-audio-refresh-devices');
    refresh?.focus();
    // 導覽會在下一幀還原舊捲動位置；若使用者已移走焦點就不要干擾。
    requestAnimationFrame(() => {
      if (refresh && document.activeElement === refresh && refresh.getClientRects().length) {
        refresh.scrollIntoView({ block: 'nearest' });
      }
    });
  });
  issueContinue?.addEventListener('click', () => {
    if (!outputFault || outputFault.code === 'decode' || state.currentTrackIndex < 0) return;
    if (issueNote.hidden) {
      const role = outputFault.code === 'same' ? 'both' : outputFault.role || 'both';
      const consequences = {
        monitor: 'dualAudio.issueConsequence.monitor', program: 'dualAudio.issueConsequence.program', both: 'dualAudio.issueConsequence.both',
      };
      issueNote.textContent = t(consequences[role]);
      issueNote.hidden = false;
      issueContinue.textContent = t('dualAudio.issueConfirm');
      return;
    }
    const startTime = lastPlayTimeMs / 1000;
    playTrack(state.currentTrackIndex, true, { notifyServer: false, resumeAfterIssue: true, startTime, singleOutput: true });
  });
  document.addEventListener('i18n:changed', renderOutputIssue);
  function placeOutputIssue(view) {
    if (!issuePanel) return;
    if (view === 'karaoke') document.querySelector('.now-playing-hero')?.appendChild(issuePanel);
    else dom.miniPlayer?.after(issuePanel);
  }
  placeOutputIssue('karaoke');
  document.addEventListener('view:change', (event) => placeOutputIssue(event.detail?.view));


  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    const probeId = ++outputDeviceProbeId;
    if (!desktopRouting || !isPlaying) return;
    if (!dualAudioModeEnabled || currentEntryUsesSingleOutput()) {
      const now = Date.now();
      if (now - lastDeviceNotice > 5000) {
        lastDeviceNotice = now;
        AppShared.showToast(t('dualAudio.issueSingleNotice'), 'info');
      }
      return;
    }
    const appliedKey = dualSinkAppliedKey;
    if (!appliedKey) return;
    const routingGeneration = dualSinkGeneration;
    const outputs = await navigator.mediaDevices.enumerateDevices().catch(() => null);
    // An older device snapshot can arrive after a replug or after the same
    // output IDs have been reopened. It cannot stop the current playback.
    if (probeId !== outputDeviceProbeId || routingGeneration !== dualSinkGeneration) return;
    if (!isPlaying || !dualAudioModeEnabled || appliedKey !== dualSinkAppliedKey || currentEntryUsesSingleOutput() || !outputs) return;
    rememberAudioOutputLabels(outputs);
    const available = (id) => outputs.some((device) => device.kind === 'audiooutput' && device.deviceId === id);
    if (!available(dualHeadphoneDeviceId)) reportOutputFault({ code: 'removed', role: 'monitor' });
    else if (!available(dualStreamDeviceId)) reportOutputFault({ code: 'removed', role: 'program' });
  });

  function ensureDualAudioRouting() {
    if (dualStreamDelay) return;
    stInitChain(); // 確保 stCtx 存在（idempotent，可安全重複呼叫）
    if (!stCtx) return;
    dualStreamDelay = stCtx.createDelay(1); // 手動偏移，修音的補償另外處理
    dualHeadphoneDelay = stCtx.createDelay(1);
    dualStreamGain = stCtx.createGain();
    dualStreamGain.gain.value = dualStreamVolume;
    dualHeadphoneGain = stCtx.createGain();
    dualHeadphoneGain.gain.value = dualHeadphoneVolume;
    dualBackingMix = connectDualBacking();
    dualStreamMediaDest = stCtx.createMediaStreamDestination();
    connectAudienceOutput();
    dualStreamAudioEl = new Audio();
    dualStreamAudioEl.srcObject = dualStreamMediaDest.stream;
    if (audienceEq) {
      const reset = () => scheduleAudienceFocus(false, true);
      dualStreamAudioEl.addEventListener('pause', reset);
      window.addEventListener('track:loaded', reset);
    }
    if (desktopRouting) {
      dualStreamAudioEl.addEventListener('error', () => {
        if (dualSinkAppliedKey && isPlaying) {
          const code = dualStreamAudioEl.error?.code;
          recordDualSinkError('program', 'event', code ? `MediaError_${code}` : 'AudioElementError');
          reportOutputFault({ code: 'connect', role: 'program' });
        }
      });
      stCtx.addEventListener?.('sinkchange', () => {
        if (dualSinkAppliedKey && isPlaying && stCtx.sinkId !== dualHeadphoneDeviceId) {
          recordDualSinkError('monitor', 'event', 'SinkChanged');
          reportOutputFault({ code: 'removed', role: 'monitor' });
        }
      });
    }
    dualHeadphoneDelay.connect(dualHeadphoneGain);
    dualHeadphoneGain.connect(stCtx.destination);
    applyDualSyncOffset(dualSyncOffsetMs);
  }

  // 手動偏移後再分兩路。固定延遲那路平時也持續收音，切換時只交叉淡化音量。
  // 若直接滑動 delayTime，35 ms 的變化會讓觀眾聽到伴奏短暫降調、升調。
  const dualBackingFadeSeconds = 0.020;
  let dualBackingMix = null, dualBackingDelayMs = 0;
  function connectDualBacking() {
    const direct = stCtx.createGain(), delayed = stCtx.createGain();
    const hold = stCtx.createDelay(0.2);
    let target = dualBackingDelayMs;
    hold.delayTime.value = (target || 35) / 1000;
    direct.gain.value = target ? 0 : 1;
    delayed.gain.value = target ? 1 : 0;
    dualStreamDelay.connect(direct);
    dualStreamDelay.connect(hold);
    hold.connect(delayed);
    direct.connect(dualStreamGain);
    delayed.connect(dualStreamGain);
    return {
      get seconds() { return hold.delayTime.value * delayed.gain.value; },
      set(ms) {
        if (ms === target) return;
        target = ms;
        if (ms && Math.round(hold.delayTime.value * 1000) !== ms) hold.delayTime.value = ms / 1000;
        const now = stCtx.currentTime;
        const mix = delayed.gain.value;
        for (const [gain, from, to] of [[direct.gain, 1 - mix, ms ? 0 : 1], [delayed.gain, mix, ms ? 1 : 0]]) {
          gain.cancelScheduledValues(now);
          gain.setValueAtTime(from, now);
          gain.linearRampToValueAtTime(to, now + dualBackingFadeSeconds);
        }
      },
    };
  }

  // 只在兩條串流伴奏匯合之後避開歌聲，不改手動偏移、耳機、導唱或 OBS 的整個音訊來源。
  // 失去歌聲通知（例如面板暫停執行）時，AudioContext 也會自行把增益還原。
  let audienceEq = null, focusUntil = 0;
  function connectAudienceOutput() {
    if (desktopRouting && stCtx.createBiquadFilter) {
      let eq;
      try {
        eq = stCtx.createBiquadFilter();
        if (eq.gain?.cancelScheduledValues && eq.gain.setValueAtTime && eq.gain.linearRampToValueAtTime) {
          eq.type = 'peaking';
          eq.frequency.value = 2400;
          eq.Q.value = 0.9;
          eq.gain.value = 0;
          eq.connect(dualStreamMediaDest);
          dualStreamGain.connect(eq);
          audienceEq = eq;
          return;
        }
      } catch (_) {
        try { eq?.disconnect(); } catch (_) {}
      }
    }
    dualStreamGain.connect(dualStreamMediaDest);
  }

  function scheduleAudienceFocus(active, reset = false) {
    if (!audienceEq) return;
    const now = stCtx.currentTime;
    const holdUntil = active ? now + 0.65 : now;
    const end = reset ? now : holdUntil + 0.18;
    if (!active && end >= focusUntil) return; // 連續收到停唱通知也不能拖長釋放時間
    const gain = audienceEq.gain;
    try {
      const from = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(reset ? 0 : from, now);
      if (active) {
        gain.linearRampToValueAtTime(-2.5, now + 0.035);
        gain.setValueAtTime(-2.5, holdUntil);
      }
      focusUntil = end;
      if (!reset) gain.linearRampToValueAtTime(0, focusUntil);
    } catch (_) {
      // 自動化失敗時保留原本的直通接線，不能讓伴奏消失或一直被壓低。
      try { dualStreamGain.disconnect(audienceEq); } catch (_) {}
      try { audienceEq.disconnect(); } catch (_) {}
      audienceEq = null;
      dualStreamGain.connect(dualStreamMediaDest);
    }
  }

  function setAudienceVocalFocus(active) {
    if (!audienceEq) return;
    const ready = dualAudioModeEnabled && dualAudioActive && dualRoutingWired && isPlaying && stActive()
      && !isSeeking && !isDualAudioClickTestRunning() && !outputFault && !routeFailure && dualSinkAppliedKey
      && !dualStreamAudioEl.paused && !dualStreamAudioEl.muted && stCtx.state === 'running';
    scheduleAudienceFocus(active === true && ready, !ready);
  }

  function dualSinkKey() {
    return JSON.stringify([dualHeadphoneDeviceId, dualStreamDeviceId]);
  }

  /** 真正套用一次兩個輸出裝置。呼叫端用 generation 保證舊請求不會覆蓋新裝置。 */
  async function applyDualDeviceSinksNow(generation, key) {
    const current = () => generation === dualSinkGeneration && dualAudioModeEnabled;
    const noteError = (role, stage, errorName) => {
      if (current() && typeof recordDualSinkError === 'function') recordDualSinkError(role, stage, errorName);
    };
    const fail = (code, role, stage, errorName) => {
      if (current()) {
        routeFailure = { code, role };
        if (stage) noteError(role, stage, errorName);
      }
      return false;
    };
    const errorNameOf = (err) => {
      if (err && typeof err.name === 'string' && err.name.trim()) return err.name.trim().slice(0, 64);
      return 'Error';
    };
    if (!current()) return false;
    const headphone = dualHeadphoneDeviceId;
    const program = dualStreamDeviceId;
    if (!stCtx || !dualStreamAudioEl) return fail('unsupported');
    if (desktopRouting) {
      if (!headphone || headphone === 'default' || headphone === 'communications') return fail('missing', 'monitor');
      if (!program || program === 'default' || program === 'communications') return fail('missing', 'program');
      if (headphone === program) return fail('same', 'monitor');
      if (typeof stCtx.setSinkId !== 'function' || typeof dualStreamAudioEl.setSinkId !== 'function') return fail('unsupported');
      const devices = await navigator.mediaDevices?.enumerateDevices()?.catch(() => null);
      if (!current()) return false;
      if (devices) {
        rememberAudioOutputLabels(devices);
        if (!devices.some((d) => d.kind === 'audiooutput' && d.deviceId === headphone)) return fail('missing', 'monitor', 'enumerate', 'DeviceNotInList');
        if (!devices.some((d) => d.kind === 'audiooutput' && d.deviceId === program)) return fail('missing', 'program', 'enumerate', 'DeviceNotInList');
      }
    }
    const previouslyAppliedKey = dualSinkAppliedKey;
    const previousMonitor = stCtx.sinkId;
    const previousProgram = dualStreamAudioEl.sinkId;
    dualSinkAppliedKey = '';
    dualStreamAudioEl.pause();
    let stage = 'resume';
    try {
      if (stCtx.state === 'suspended') await stCtx.resume();
      if (!current()) return false;
      stage = 'setSinkId';
      if (headphone && typeof stCtx.setSinkId === 'function') await setDualMonitorSink(stCtx, headphone, current);
      stage = 'verify';
      if (desktopRouting && stCtx.sinkId !== headphone) return fail('connect', 'monitor', stage, 'SinkMismatch');
    } catch (err) { return fail('connect', 'monitor', stage, errorNameOf(err)); }
    if (!current()) return false;
    stage = 'setSinkId';
    try {
      if (program && typeof dualStreamAudioEl.setSinkId === 'function') await dualStreamAudioEl.setSinkId(program);
      if (!current()) return false;
      stage = 'verify';
      if (desktopRouting && dualStreamAudioEl.sinkId !== program) return fail('connect', 'program', stage, 'SinkMismatch');
      stage = 'play';
      await dualStreamAudioEl.play();
    } catch (err) { return fail('connect', 'program', stage, errorNameOf(err)); }
    if (!current()) { dualStreamAudioEl.pause(); return false; }
    dualSinkAppliedKey = key;
    routeFailure = null;
    if (typeof lastDualSinkError !== 'undefined') lastDualSinkError = null;
    // A paused player may not publish another position after a device change.
    // Only announce a newly confirmed desktop pair or restored physical sink.
    if (desktopRouting && stCtx.sinkId === headphone && dualStreamAudioEl.sinkId === program &&
        (previouslyAppliedKey !== key || previousMonitor !== headphone || previousProgram !== program)) {
      notifyPracticePlayback();
    }
    return true;
  }

  const dualMonitorWrites = new WeakMap();
  function waitForMonitorWrite(promise) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(Error('Audio device switch timed out'), {name:'TimeoutError'})), 5000);
    })]).finally(() => clearTimeout(timer));
  }

  // Only serialize physical writes to the same AudioContext; a blocked program play/enumeration
  // must not delay returning the monitor to default. Keep actual OS writes tracked after timeout.
  function setDualMonitorSink(ctx, id, current) {
    const previous = dualMonitorWrites.get(ctx);
    let expired = false;
    const apply = () => { if (!expired && current()) return ctx.setSinkId(id); };
    const write = previous ? previous.then(apply, apply) : Promise.resolve(apply());
    dualMonitorWrites.set(ctx, write);
    const clear = () => { if (dualMonitorWrites.get(ctx) === write) dualMonitorWrites.delete(ctx); };
    write.then(clear, clear);
    // The default reset is fire-and-forget. A later enable may fail, but never issue a
    // late abandoned write or hold the playback readiness gate on an unresponsive reset.
    if (!previous || id === '') return write;
    return waitForMonitorWrite(write).catch(error => { expired = true; throw error; });
  }

  /**
   * 將裝置切換排進同一條 Promise chain。已經 warm 的相同裝置直接回傳；同一組正在
   * 初始化的裝置也共用同一個 Promise，避免每次 playTrack 都重新 setSinkId。
   */
  function applyDualDeviceSinks({ force = false } = {}) {
    if (!dualAudioModeEnabled) return Promise.resolve(false);
    ensureDualAudioRouting();
    if (!stCtx || !dualStreamAudioEl) return Promise.resolve(false);

    const key = dualSinkKey();
    if (!force && dualSinkAppliedKey === key && !dualStreamAudioEl.paused
      && (!desktopRouting || (currentSinksMatch() && !outputFault))) return Promise.resolve(true);
    if (!force && dualSinkReadyPromise && dualSinkPendingKey === key) return dualSinkReadyPromise;

    const generation = ++dualSinkGeneration;
    dualSinkPendingKey = key;
    const run = dualSinkApplyChain
      .catch(() => false)
      .then(() => applyDualDeviceSinksNow(generation, key));
    let tracked = null;
    tracked = run.then(
      (value) => {
        if (dualSinkReadyPromise === tracked) {
          dualSinkReadyPromise = null;
          dualSinkPendingKey = '';
        }
        return value;
      },
      () => {
        if (dualSinkReadyPromise === tracked) {
          dualSinkReadyPromise = null;
          dualSinkPendingKey = '';
        }
        return false;
      },
    );
    dualSinkApplyChain = tracked;
    dualSinkReadyPromise = tracked;
    return tracked;
  }

  /** 雙路歌曲真正起播前的 readiness gate；已 warm 時同步進入 resolved Promise。 */
  function ensureDualAudioReady(options = {}) {
    if (!dualAudioModeEnabled) return Promise.resolve(true);
    wireDualRouting(true);
    return applyDualDeviceSinks(options);
  }

  /** 切換 stGain/vocalsGain 的下游接線：雙路路由節點 vs 直接接 stCtx.destination。 */
  function wireDualRouting(active) {
    if (active === dualRoutingWired) return;
    if (active) {
      ensureDualAudioRouting();
      if (!dualStreamDelay) return; // 極罕見：SoundTouch 完全不可用，放棄雙路路由，伴奏/人聲仍正常播放
      dualRoutingWired = true;
      try { stGain.disconnect(stCtx.destination); } catch (e) { /* 靜默 */ }
      stGain.connect(dualHeadphoneDelay);
      stGain.connect(dualStreamDelay); // 伴奏兩路都要
      if (vocalsDelay) {
        // 人聲鏈尾端是 vocalsDelay（A1 補償節點），改接的是它、不是 vocalsGain
        try { vocalsDelay.disconnect(stCtx.destination); } catch (e) { /* 靜默 */ }
        vocalsDelay.connect(dualHeadphoneDelay); // 人聲只接主播路，觀眾/串流路收不到
      }
    } else {
      // 只有真的關閉雙路模式才拆輸出；一般歌曲播完會保留這條 routing，下一首直接沿用
      // 已 warm 的裝置，不再讓 Windows/Chromium 每首歌重新建立兩條輸出時鐘。
      const generation = ++dualSinkGeneration;
      dualSinkAppliedKey = '';
      dualSinkPendingKey = '';
      dualSinkReadyPromise = null;
      if (dualStreamAudioEl) { try { dualStreamAudioEl.pause(); } catch (e) { /* 靜默 */ } }
      dualRoutingWired = false;
      stopDualAudioClickTest(); // 雙路拆線後 click 只會到預設裝置，沒意義，一併停掉
      if (dualStreamDelay) {
        try { stGain.disconnect(dualHeadphoneDelay); } catch (e) { /* 靜默 */ }
        try { stGain.disconnect(dualStreamDelay); } catch (e) { /* 靜默 */ }
        if (vocalsDelay) { try { vocalsDelay.disconnect(dualHeadphoneDelay); } catch (e) { /* 靜默 */ } }
      }
      if (stGain && stCtx) { try { stGain.connect(stCtx.destination); } catch (e) { /* 靜默 */ } }
      if (vocalsDelay && stCtx) { try { vocalsDelay.connect(stCtx.destination); } catch (e) { /* 靜默 */ } }
      if (stCtx && typeof stCtx.setSinkId === 'function') {
        setDualMonitorSink(stCtx, '', () => generation === dualSinkGeneration).catch(() => {});
      }
    }
  }

  // 送給觀眾的歌聲因修音而變晚時，觀眾那一路的伴奏跟著延後（毫秒）。由人聲混音自動設定，
  // 不存檔、不改使用者的滑桿；主播耳機不能跟著延後，否則會跟著晚唱，等於沒對齊。
  function setAudienceBackingDelay(ms) {
    const next = Math.max(0, Math.min(200, Number(ms) || 0));
    if (next === dualBackingDelayMs) return;
    dualBackingDelayMs = next;
    if (!isDualAudioClickTestRunning()) dualBackingMix?.set(next);
  }

  /** 手動同步偏移（毫秒）。正值延遲主播路、負值延遲觀眾路，跟文件校正 UI 的正負號慣例
   * 一致；setTargetAtTime 平滑過渡，播放中就能調，不用停止重播。 */
  function applyDualSyncOffset(ms) {
    dualSyncOffsetMs = Math.max(-1000, Math.min(1000, Number(ms) || 0));
    if (!dualStreamDelay || !stCtx) return;
    const sec = Math.abs(dualSyncOffsetMs) / 1000;
    const now = stCtx.currentTime;
    dualStreamDelay.delayTime.setTargetAtTime(dualSyncOffsetMs < 0 ? sec : 0, now, 0.05);
    dualHeadphoneDelay.delayTime.setTargetAtTime(dualSyncOffsetMs > 0 ? sec : 0, now, 0.05);
  }

  // ─── 點擊對時測試（test7）───
  // 對「主播耳機」與「觀眾／OBS」兩路同時送每秒一下的短促方波「嗒」聲，讓使用者邊聽邊調
  // 「同步偏移」滑桿把兩下對齊；讓它持續跑就能聽出長時間漂移。click 餵進 stGain，走既有扇出
  // （dualRoutingWired 時 stGain 同時接 dualHeadphoneDelay / dualStreamDelay），不另外接線。
  let dualClickTimer = null;
  let dualClickGain = null;
  function isDualAudioClickTestRunning() { return dualClickTimer != null; }
  function _emitDualClick() {
    if (!stCtx || !dualClickGain) return;
    try {
      // 第一聲也要等修音補償淡出，否則會把自動對齊一起量進去。
      const t = stCtx.currentTime + (dualBackingDelayMs ? dualBackingFadeSeconds : 0);
      const osc = stCtx.createOscillator();
      const env = stCtx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1400;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.42, t + 0.001);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      osc.connect(env); env.connect(dualClickGain);
      osc.start(t);
      osc.stop(t + 0.06);
      osc.onended = () => { try { osc.disconnect(); env.disconnect(); } catch (e) { /* 靜默 */ } };
    } catch (e) { /* 靜默 */ }
  }
  function startDualAudioClickTest() {
    stInitChain();
    if (!stCtx || !stGain) return false;
    if (!dualRoutingWired) return false; // 雙路沒接上時 stGain 只到預設裝置，測不了兩路
    if (dualClickTimer) return true;
    if (!dualClickGain) { dualClickGain = stCtx.createGain(); dualClickGain.gain.value = 1; }
    try { dualClickGain.disconnect(); } catch (e) { /* 靜默 */ }
    try { dualClickGain.connect(stGain); } catch (e) { /* 靜默 */ }
    if (dualBackingDelayMs) dualBackingMix.set(0);
    dualClickTimer = setInterval(_emitDualClick, 1000);
    window.AppShared?.setAudienceVocalFocus?.(false);
    _emitDualClick();
    return true;
  }
  function stopDualAudioClickTest() {
    const wasRunning = isDualAudioClickTestRunning();
    if (dualClickTimer) { clearInterval(dualClickTimer); dualClickTimer = null; }
    if (wasRunning && dualBackingDelayMs) dualBackingMix.set(dualBackingDelayMs);
    if (dualClickGain) { try { dualClickGain.disconnect(); } catch (e) { /* 靜默 */ } }
    // 播完、遠端停播或輸出異常也可能終止測試，讓設定頁同步按鈕狀態。
    if (wasRunning) window.dispatchEvent(new Event('dual-audio:click-test-stopped'));
  }

  // 對外入口（UI 接線在 public/js/nav.js，「連線與系統」頁的裝置選擇/校正卡片，不在這裡
  // 直接綁 DOM——那組控制項是獨立的一張卡片，不是 app-shared.js 的 dom 表既有成員）。
  async function setDualAudioMode(enabled) {
    if (enabled && window.ExclusiveMusic?.active) {
      AppShared.showToast(vx('analysis.disableExclusive', '請先關閉獨佔監聽，再開啟雙路輸出。'), 'info');
      return false;
    }
    clearOutputIssue();
    singleOutputEntry = null;
    dualAudioModeEnabled = !!enabled;
    try { localStorage.setItem('vk-dual-audio-mode', dualAudioModeEnabled ? '1' : '0'); } catch (e) { /* 靜默 */ }
    if (state.currentTrackIndex !== -1) {
      // 切換輸出路由時沿用既有「重新載入到目前位置」流程，讓接線立即生效。
      playTrack(state.currentTrackIndex, isPlaying, { notifyServer: false, startTime: lastPlayTimeMs / 1000 });
      return;
    }

    dualAudioActive = false;
    if (dualAudioModeEnabled) {
      // 即使目前沒有歌曲也先打開兩個實體輸出，讓第一首播放前就完成裝置 warm-up。
      wireDualRouting(true);
      ensureDualAudioReady().catch(() => { /* readiness 失敗時播放流程仍會再重試 */ });
    } else {
      wireDualRouting(false);
    }
  }
  async function setDualAudioDevices({ streamDeviceId, headphoneDeviceId } = {}) {
    if (desktopRouting && dualAudioActive && isPlaying) requestPlayback(false);
    clearOutputIssue();
    if (typeof streamDeviceId === 'string') {
      dualStreamDeviceId = streamDeviceId;
      try { localStorage.setItem('vk-dual-audio-stream-device', dualStreamDeviceId); } catch (e) { /* 靜默 */ }
    }
    if (typeof headphoneDeviceId === 'string') {
      dualHeadphoneDeviceId = headphoneDeviceId;
      try { localStorage.setItem('vk-dual-audio-headphone-device', dualHeadphoneDeviceId); } catch (e) { /* 靜默 */ }
    }
    if (dualAudioModeEnabled && !currentEntryUsesSingleOutput()) {
      // idle 時換裝置也要立刻 warm；force 會排在任何尚未完成的舊 setSinkId 後面，
      // 確保最後一次選擇最後落地。
      wireDualRouting(true);
      ensureDualAudioReady({ force: true }).catch(() => { /* 播放時仍會再重試 */ });
    }
  }
  async function setDualAudioSyncOffset(ms) {
    applyDualSyncOffset(ms);
    try { localStorage.setItem('vk-dual-audio-sync-offset-ms', String(dualSyncOffsetMs)); } catch (e) { /* 靜默 */ }
  }
  /** 本地監聽音量（耳機路）；疊加在主音量之上，不影響對外那路。 */
  function setDualAudioHeadphoneVolume(vol) {
    endChristmasVolume();
    dualHeadphoneVolume = Math.max(0, Math.min(3.0, Number(vol) || 0));
    if (dualHeadphoneGain) { try { dualHeadphoneGain.gain.value = dualHeadphoneVolume; } catch (e) { /* 靜默 */ } }
    try { localStorage.setItem('vk-dual-audio-headphone-volume', String(dualHeadphoneVolume)); } catch (e) { /* 靜默 */ }
  }
  /** 對外音量（OBS 擷取那路）；疊加在主音量之上，不影響本地監聽那路。 */
  function setDualAudioStreamVolume(vol) {
    endChristmasVolume();
    dualStreamVolume = Math.max(0, Math.min(3.0, Number(vol) || 0));
    if (dualStreamGain) { try { dualStreamGain.gain.value = dualStreamVolume; } catch (e) { /* 靜默 */ } }
    try { localStorage.setItem('vk-dual-audio-stream-volume', String(dualStreamVolume)); } catch (e) { /* 靜默 */ }
  }
  function getDualAudioState() {
    return {
      enabled: dualAudioModeEnabled, active: dualAudioActive,
      streamDeviceId: dualStreamDeviceId, headphoneDeviceId: dualHeadphoneDeviceId,
      syncOffsetMs: dualSyncOffsetMs,
      headphoneVolume: dualHeadphoneVolume, streamVolume: dualStreamVolume,
    };
  }
  /** 供問題回報附上的音訊與雙路狀態快照：只輸出數值、布林與封閉狀態，絕不包含裝置名稱或硬體 ID。 */
  function getAudioDiagnosticsSnapshot(enumeratedDevices = null) {
    const physical = (id) => Boolean(id && id !== 'default' && id !== 'communications');
    const outputs = Array.isArray(enumeratedDevices)
      ? enumeratedDevices.filter((d) => d && d.kind === 'audiooutput')
      : null;
    const sinkState = (target, expectedId) => {
      if (!target) return 'uninitialized';
      const currentId = typeof target.sinkId === 'string' ? target.sinkId : '';
      if (!currentId) return 'empty';
      return expectedId && currentId === expectedId ? 'matched' : 'mismatch';
    };
    const activeIssue = outputFault || routeFailure || null;
    const sinkError = lastDualSinkError ? { ...lastDualSinkError } : null;
    const masterVol = dom.volumeSlider ? Number(dom.volumeSlider.value) : null;
    const monitorSinkSupported = Boolean(
      (stCtx && typeof stCtx.setSinkId === 'function')
      || (typeof window !== 'undefined' && window.AudioContext && typeof window.AudioContext.prototype?.setSinkId === 'function'),
    );
    const programSinkSupported = Boolean(
      (dualStreamAudioEl && typeof dualStreamAudioEl.setSinkId === 'function')
      || (typeof window !== 'undefined' && window.HTMLMediaElement && typeof window.HTMLMediaElement.prototype?.setSinkId === 'function'),
    );
    const setSinkSupported = monitorSinkSupported && programSinkSupported;
    return {
      audio: {
        masterVolumePct: Number.isFinite(masterVol) ? Math.round(masterVol) : null,
        muted: Boolean(audioPlayer.muted || masterVol === 0),
        stCtxState: stCtx ? String(stCtx.state || 'unknown') : 'uninitialized',
        stCtxSampleRate: stCtx ? (Number(stCtx.sampleRate) || 0) : 0,
      },
      dualAudio: {
        enabled: !!dualAudioModeEnabled,
        active: !!dualAudioActive,
        singleOutputFallback: currentEntryUsesSingleOutput(),
        hasHeadphoneId: physical(dualHeadphoneDeviceId),
        hasStreamId: physical(dualStreamDeviceId),
        sameDeviceId: physical(dualHeadphoneDeviceId) && dualHeadphoneDeviceId === dualStreamDeviceId,
        headphoneSavedMatchesList: outputs
          ? (physical(dualHeadphoneDeviceId) ? outputs.some((d) => d.deviceId === dualHeadphoneDeviceId) : false)
          : null,
        streamSavedMatchesList: outputs
          ? (physical(dualStreamDeviceId) ? outputs.some((d) => d.deviceId === dualStreamDeviceId) : false)
          : null,
        setSinkIdSupported: setSinkSupported,
        monitorSinkState: sinkState(stCtx, dualHeadphoneDeviceId),
        programSinkState: sinkState(dualStreamAudioEl, dualStreamDeviceId),
        programOutputState: !dualStreamAudioEl ? 'uninitialized' : (dualStreamAudioEl.paused ? 'paused' : 'playing'),
        headphoneVolumePct: Math.round((dualHeadphoneVolume ?? 1) * 100),
        streamVolumePct: Math.round((dualStreamVolume ?? 1) * 100),
        syncOffsetMs: Math.round(dualSyncOffsetMs || 0),
        outputFault: activeIssue ? { code: activeIssue.code, role: activeIssue.role || '' } : null,
        lastSinkError: sinkError,
      },
    };
  }

  let currentOffsetMs = 0; // Phase 5: 當前歌曲 offset
  let lastPlayTimeMs = 0;  // 最新播放位置（ms）；timeupdate 與 SoundTouch 回呼都更新，給「對齊第一句」用
  // 只給準備區重畫：暫停時工作執行緒不再定時回報，剛下達的跳轉也可能還沒生效。
  let pausedWaveSeek = null;
  let loadedTrackEntryId = null;
  // The transport token above also falls back to a song ID for legacy rows.
  let loadedQueueEntryId = null;
  let practiceSourceEntryId = null;
  let lastRecoverySignature = null;
  const practicePlaybackSubscribers = new Set();
  const practicePlaybackBoundaries = new Set();
  let unsubscribePracticeEngine = null;

  // Correlate a desktop-only missing-file rejection with the local play intent.
  // This ID is not part of the track, playback state, or any other client's events.
  AppShared.desktopMissingAudioOwner = (() => {
    let seq = 0;
    let owner = null;
    return {
      clear() { owner = null; },
      issue(track, standby) {
        if (!track.entryId) return null;
        owner = { attempt: ++seq, entryId: track.entryId, trackId: track.id, standby, used: false };
        return owner.attempt;
      },
      take(data) {
        const current = owner;
        if (!current || current.used || current.attempt !== data.desktopMissingAudioAttempt
            || current.trackId !== data.trackId || current.entryId !== data.entryId) return null;
        current.used = true;
        // The rejected standby's pause can publish an empty server cursor before
        // the newest response. Use the local load plus live row membership.
        if (loadedTrackEntryId !== current.entryId || AppShared.rendererRecoveryPending || window.PlayerMode?.isActive()
            || !state.playlist.some(row => row?.entryId === current.entryId && row.id === current.trackId)) return null;
        return { standby: current.standby, isPlaybackOwner: () => owner === current };
      },
    };
  })();
  SocketClient.on('connection-change', (connected) => {
    if (!connected) AppShared.desktopMissingAudioOwner.clear();
  });

  function getPracticePlaybackSnapshot() {
    const engine = typeof SoundTouchEngine !== 'undefined' ? SoundTouchEngine : null;
    const applied = engine && engine.getPlaybackSnapshot ? engine.getPlaybackSnapshot() : null;
    const track = loadedTrackEntryId ? (state.playlist[state.currentTrackIndex] || null) : null;
    const valid = !!(track && practiceSourceEntryId === loadedTrackEntryId && stReady && applied && applied.valid);
    const outputLatency = stCtx ? Math.max(0, Number(stCtx.baseLatency) || 0) + Math.max(0, Number(stCtx.outputLatency) || 0) : 0;
    const headphoneDelay = dualRoutingWired && dualHeadphoneDelay ? Math.max(0, dualHeadphoneDelay.delayTime.value || 0) : 0;
    const sinkId = stCtx?.sinkId;
    return {
      track, valid, audioContext: stCtx,
      // The playlist may temporarily point at a duplicate row while the
      // audio source still belongs to the previous one.
      confirmedEntryId: valid && typeof track.entryId === 'string' && track.entryId === loadedTrackEntryId ? track.entryId : null,
      sourceTime: valid ? applied.sourceTime : 0,
      contextTime: valid ? applied.contextTime : null,
      effectiveContextTime: valid ? applied.effectiveContextTime : null,
      contextSampleRate: stCtx ? stCtx.sampleRate : null,
      durationSeconds: valid && engine.getDuration ? engine.getDuration() : 0,
      playing: !!(valid && applied.playing),
      pitchShift: valid ? applied.pitchShift : null,
      playbackRate: valid ? applied.playbackRate : null,
      generation: applied ? applied.generation : 0,
      outputLatencySeconds: outputLatency,
      outputSignature: JSON.stringify([
        typeof sinkId === 'string' ? sinkId : sinkId?.type === 'none' ? null : '',
        dualAudioModeEnabled, dualHeadphoneDeviceId, dualStreamDeviceId, headphoneDelay,
      ]),
      // WSOLA prefetch is already removed by the worklet output cursor. Only
      // downstream compressor/routing latency remains for acoustic calibration.
      dspLatencySeconds: separationCompLatencySec + headphoneDelay,
      reason: applied ? applied.reason : 'unavailable',
    };
  }
  function notifyPracticePlayback() {
    if (!practicePlaybackSubscribers.size) return;
    const snapshot = getPracticePlaybackSnapshot();
    for (const callback of practicePlaybackSubscribers) { try { callback(snapshot); } catch (e) {} }
  }
  function subscribePracticePlayback(callback) {
    if (typeof callback !== 'function') return () => {};
    practicePlaybackSubscribers.add(callback);
    if (!unsubscribePracticeEngine && typeof SoundTouchEngine !== 'undefined' && SoundTouchEngine.subscribePlayback) {
      unsubscribePracticeEngine = SoundTouchEngine.subscribePlayback(notifyPracticePlayback);
    }
    try { callback(getPracticePlaybackSnapshot()); } catch (e) {}
    return () => {
      practicePlaybackSubscribers.delete(callback);
      if (!practicePlaybackSubscribers.size && unsubscribePracticeEngine) {
        unsubscribePracticeEngine(); unsubscribePracticeEngine = null;
      }
    };
  }
  function subscribePracticePlaybackBoundary(callback) {
    if (typeof callback !== 'function') return () => {};
    practicePlaybackBoundaries.add(callback);
    return () => practicePlaybackBoundaries.delete(callback);
  }

  // Original song seconds, with no lyric-offset conversion and no played-history
  // mutation. Both stems receive the same scheduled frame, including EOF replay.
  function seekPracticeTo(seconds, options = {}) {
    const snapshot = getPracticePlaybackSnapshot();
    if (!snapshot.valid || !Number.isFinite(seconds) || seconds < 0 || seconds >= snapshot.durationSeconds) return false;
    const resume = options.resume === true;
    if (resume && !snapshot.playing && !isPlaying) return false;
    const frame = separationActive && vocalsSTEngine ? sepSharedFrame(.05) : undefined;
    seekLoadedTrack(seconds, { atFrame: frame });
    if (resume) {
      SoundTouchEngine.play(undefined, frame);
      if (separationActive && vocalsSTEngine) vocalsSTEngine.play(undefined, frame);
    }
    if (options.manual === true) AppShared.onPracticeManualSeek?.(seconds);
    return true;
  }

  function markLocalTrackPlayed(track) {
    if (!track || !track.entryId) return;
    if (!(state.playedEntryIds instanceof Set)) state.playedEntryIds = new Set();
    state.playedEntryIds.add(track.entryId);
    state.lastPlayedEntryId = track.entryId;
  }

  // 載入中的定位只屬於當次選曲。同一個 <audio> 會重用，不能讓舊回呼定位下一首。
  function cancelPendingAudioMetadataSeek() {
    if (!pendingAudioMetadataSeek) return;
    audioPlayer.removeEventListener('loadedmetadata', pendingAudioMetadataSeek);
    pendingAudioMetadataSeek = null;
  }

  function seekLoadedTrack(seconds, options = {}) {
    const target = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
    stDesiredStartTime = target;
    lastPlayTimeMs = target * 1000;
    setCurrentTime(target);
    if (stReady && typeof SoundTouchEngine !== 'undefined') {
      const wf = Number.isFinite(options.atFrame) ? options.atFrame : (separationActive && vocalsSTEngine) ? sepSharedFrame(0.05) : undefined;
      SoundTouchEngine.seek(target, wf);
      if (separationActive && vocalsSTEngine) vocalsSTEngine.seek(target, wf);
    }
    const applyAudioSeek = () => {
      if (!Number.isFinite(audioPlayer.duration) || audioPlayer.duration <= 0) return;
      audioPlayer.currentTime = Math.max(0, Math.min(audioPlayer.duration, target));
      setTotalTime(formatTime(audioPlayer.duration));
      setProgressFill((audioPlayer.currentTime / audioPlayer.duration) * 100);
    };
    cancelPendingAudioMetadataSeek();
    if (audioPlayer.readyState >= 1) applyAudioSeek();
    else {
      pendingAudioMetadataSeek = () => {
        pendingAudioMetadataSeek = null;
        applyAudioSeek();
      };
      audioPlayer.addEventListener('loadedmetadata', pendingAudioMetadataSeek, { once: true });
    }
  }

  // 這幾個只有播放相關程式碼會動（原本背後變數在 app.js，現在搬到這裡當本體）。
  Object.defineProperty(state, 'currentOffsetMs', {
    get: () => currentOffsetMs, set: (v) => { currentOffsetMs = v; },
  });
  Object.defineProperty(state, 'lastPlayTimeMs', {
    get: () => lastPlayTimeMs, set: (v) => { lastPlayTimeMs = v; },
  });
  Object.defineProperty(state, 'currentPitchShift', {
    get: () => currentPitchShift, set: (v) => { currentPitchShift = v; },
  });
  Object.defineProperty(state, 'currentPlaybackRate', {
    get: () => currentPlaybackRate, set: (v) => { currentPlaybackRate = v; },
  });

  function stInitChain() {
    if (stCtx) return true;
    if (typeof SoundTouchEngine === 'undefined') return false;
    try {
      stCtx = new (window.AudioContext || window.webkitAudioContext)();
      stGain = stCtx.createGain();
      stGain.gain.value = (typeof AudioProcessor !== 'undefined' && AudioProcessor.getVolume) ? AudioProcessor.getVolume() : 0.7;
      // 統一音量鏈：worklet → stTrackGain（每首響度校正）→ stLimiter（防爆音保險）→ stGain（音量）→ 輸出。
      // limiter 門檻 -1.5dB、硬拐點：只有增益提升後的峰值才會觸發，平常完全透明。
      stTrackGain = stCtx.createGain();
      stLimiter = stCtx.createDynamicsCompressor();
      stLimiter.threshold.value = -1.5;
      stLimiter.knee.value = 0;
      stLimiter.ratio.value = 20;
      stLimiter.attack.value = 0.001;
      stLimiter.release.value = 0.1;
      stTrackGain.connect(stLimiter);
      stLimiter.connect(stGain);
      stGain.connect(stCtx.destination);
      SoundTouchEngine.attach(stCtx, stTrackGain);
      SoundTouchEngine.onTime((t) => stOnTime(t));
      // 與下方 <audio> 的 'ended' 處理邏輯一致：連續播放才自動播下一首，
      // 否則只載入待命（先前這裡忽略了 continuousPlay，導致開啟 SoundTouch 高品質變調時
      // 「連續播放」開關完全失效，一律表現成單曲播完就停）。
      SoundTouchEngine.onEnded(() => handlePlaybackEnded());
      return true;
    } catch (e) { console.warn('[SoundTouch] 初始化失敗，降級:', e.message); return false; }
  }
  function stActive() { return useSoundTouch && stReady; }
  let stLoadToken = 0; // 防止快速切歌時，較舊的載入結果覆蓋較新的 stReady
  let stPendingLoad = null, stPendingFilename = null, stPendingToken = null;
  let loadedMasterFilename = null;
  let instrumentalReady = null;
  let stDesiredStartTime = 0;
  let stStandbySeekToken = null;
  // 回傳 'stale' 代表這次載入已被更新的載入取代——呼叫端必須直接放棄，什麼都不做。
  // 少了這個回報，舊的 .then() 會拿「當下的 stReady」（還在 decode 新歌時是 false）誤判成
  // 「SoundTouch 解碼失敗」而降級去 audioPlayer.play()，於是 <audio> 與 SoundTouch 兩條鏈
  // 同時出聲、進度各走各的（實測：連點下一首會聽到兩個不同進度的音訊，且暫停後進度條照跑）。
  async function stLoadCurrent(filename, myToken, { localPlay = false } = {}) {
    if (stPendingLoad && stPendingFilename === filename && stPendingToken === stLoadToken
      && (myToken === undefined || myToken === stPendingToken)) {
      // 首次開頁還原待命曲，瀏覽器可能讓上一個 resume 一直等到手勢。
      // 播放按下時只重喚同一個 context；仍沿用原本載入，不重解碼或自行起播。
      if (localPlay && stCtx?.state === 'suspended' && globalThis.navigator?.userActivation?.isActive) {
        const failed = error => console.warn('[SoundTouch] 使用者播放時無法恢復音訊', error?.name);
        try { stCtx.resume().catch(failed); } catch (error) { failed(error); }
      }
      return stPendingLoad;
    }
    if (myToken === undefined) myToken = ++stLoadToken;
    stPendingFilename = filename; stPendingToken = myToken;
    const pending = stLoadFresh(filename, myToken); stPendingLoad = pending;
    try { return await pending; } finally { if (stPendingLoad === pending) stPendingLoad = null; }
  }
  async function stLoadFresh(filename, myToken) {
    stReady = false;
    if (!useSoundTouch || !filename) return 'skip';
    const gainReady = instrumentalReady;
    if (!stInitChain()) {
      if (gainReady) await gainReady;
      return myToken === stLoadToken ? 'skip' : 'stale';
    }
    applyStLoudnessGain(); // 首次載歌才建鏈：建好後補套當前歌曲的響度校正
    try { if (stCtx.state === 'suspended') await stCtx.resume(); } catch (e) { /* 靜默 */ }
    if (myToken !== stLoadToken) return 'stale';
    const ok = await SoundTouchEngine.load('/audio/' + encodeURIComponent(filename));
    if (gainReady) await gainReady; // 與解碼並行，只查快取，不等 ffmpeg
    if (myToken !== stLoadToken) return 'stale'; // 已有更新的載入發生 → 丟棄這次結果
    if (ok && stDesiredStartTime > 0) SoundTouchEngine.seek(stDesiredStartTime);
    stReady = ok;
    practiceSourceEntryId = ok ? loadedTrackEntryId : null;
    notifyPracticePlayback();
    return 'ok';
  }
  // 快速切歌時，拖曳/timeupdate 殘留的舊訊息可能晚到；帶上 trackId 讓伺服器可以擋掉對不上目前歌曲的舊值
  // （見 play:seek、lyrics:sync 的伺服器端過濾，同一套道理已用在播放時補羅馬化的推播判斷上）。
  function currentTrackId() {
    const track = state.playlist[state.currentTrackIndex];
    return track ? track.id : null;
  }

  // A4：分離播放時，把「一個共用的排程 frame」同時發給伴奏／人聲兩個引擎，讓它們的
  // play/seek/pitch/tempo 在同一個 render quantum 生效。非分離（單引擎）時回 undefined，
  // 各引擎維持「立即套用」的既有行為，完全不變。lookaheadSec 要大於主執行緒→worklet 的
  // 訊息延遲（含 OBS 編碼把音訊執行緒餓到時的尖峰），取 50–80ms。
  function sepSharedFrame(lookaheadSec, command, sharedFrame) {
    if (typeof SoundTouchEngine === 'undefined' || !SoundTouchEngine.scheduleFrame) return undefined;
    const f = Number.isFinite(sharedFrame) ? sharedFrame
      : SoundTouchEngine.scheduleFrame(lookaheadSec == null ? 0.06 : lookaheadSec);
    if (!Number.isFinite(f)) return undefined;
    // 起播留 90ms（晚補人聲 60ms），跳轉只留 50ms。兩軌已排了 play 時，
    // 後送的 seek 不能搶在它前面，否則較舊的 play 會把剛選的位置蓋回去。
    // 同一個 frame 依送出順序套用；暫停、停止或換曲後不沿用這個下限。
    if (command === 'play') scheduledStemStart = { token: stLoadToken, frame: f };
    else if (command === 'seek' && scheduledStemStart?.frame > f && scheduledStemStart.token === stLoadToken
      && SoundTouchEngine.isPlaying?.() && vocalsSTEngine?.isPlaying?.()) return scheduledStemStart.frame;
    return f;
  }
  let scheduledStemStart = null;

  /** 送給 OBS 歌詞頁的播放位置，附上觀眾那一路目前被延後多少（毫秒）。 */
  function syncPosition(currentTime, duration, extra) {
    const held = Math.round(AppShared.getStreamDelayMs?.() || 0);
    const entryId = state.playlist[state.currentTrackIndex]?.entryId;
    return { currentTime, duration, trackId: currentTrackId(), ...(entryId ? { entryId } : {}), ...extra, ...(held > 0 ? { streamDelayMs: held } : {}) };
  }

  // SoundTouch 播放時的時間回呼：更新進度條 + 廣播 lyrics:sync（取代 audioPlayer 的 timeupdate）
  function stOnTime(t) {
    const dur = SoundTouchEngine.getDuration() || 0;
    if (!dur) return;
    setTotalTime(formatTime(dur));
    if (!isSeeking) {
      setProgressFill((t / dur) * 100);
      setCurrentTime(t);
    }
    lastPlayTimeMs = (t || 0) * 1000; // SoundTouch 播放位置（給「對齊第一句」用）
    renderHomeLyricNow();
    const now = Date.now();
    if (now - lastSyncTime >= SYNC_INTERVAL) {
      lastSyncTime = now;
      SocketClient.send('lyrics:sync', syncPosition(t, dur));
    }
  }

  /**
   * Phase 7: 初始化 AudioProcessor（首次播放時）
   */
  function initAudioProcessorOnce() {
    if (audioProcessorReady) return;
    if (typeof AudioProcessor === 'undefined') {
      console.warn('[App] AudioProcessor 模組未載入');
      return;
    }
    const success = AudioProcessor.init(audioPlayer);
    audioProcessorReady = success;
  }

  /**
   * Phase 7: 套用變調與變速到本地播放器
   */
  function applyPitchAndSpeed() {
    // 設定 playbackRate
    audioPlayer.playbackRate = currentPlaybackRate;

    // 設定 AudioProcessor
    if (audioProcessorReady && typeof AudioProcessor !== 'undefined') {
      AudioProcessor.setPitch(currentPitchShift);
      AudioProcessor.setRate(currentPlaybackRate);
    }
    // 變調與變速同步到兩軌，使用同一個輸出 frame。
    // A2/A4：分離播放時伴奏與人聲兩個引擎用「同一個排程 frame」一起套用，兩軌才會在同一個
    // render quantum 生效、不因訊息時機差而走鐘。人聲引擎只要存在就無條件跟著套——不再用
    // separationActive 當條件（狀態轉換的縫隙曾讓兩邊 pitch/tempo 快取分岔，造成兩軌長期
    // 用不同 rate、隨時間愈拉愈開；對已停的殘留引擎多送一次無害）。
    if (useSoundTouch && typeof SoundTouchEngine !== 'undefined') {
      const wf = (separationActive && vocalsSTEngine && SoundTouchEngine.scheduleFrame)
        ? SoundTouchEngine.scheduleFrame(0.05) : undefined;
      SoundTouchEngine.setPitch(currentPitchShift, wf);
      SoundTouchEngine.setTempo(currentPlaybackRate, wf);
      if (vocalsSTEngine) {
        vocalsSTEngine.setPitch(currentPitchShift, wf);
        vocalsSTEngine.setTempo(currentPlaybackRate, wf);
      }
    }
  }

  /**
   * 套用某首歌記憶的變調/變速（從伺服器 enrich 的 track.pitchShift / track.playbackRate）。
   * 沒有記錄就回預設（0 / 1.0），讓每首獨立、切歌自動還原。同步更新滑桿/數字顯示。
   */
  function applyTrackPitchSpeed(track) {
    const p = (track && typeof track.pitchShift === 'number') ? track.pitchShift : 0;
    const r = (track && typeof track.playbackRate === 'number') ? track.playbackRate : 1.0;
    currentPitchShift = Math.max(-12, Math.min(12, p));
    currentPlaybackRate = Math.max(0.5, Math.min(1.5, r));
    if (dom.pitchSlider) dom.pitchSlider.value = currentPitchShift;
    if (dom.pitchValue) dom.pitchValue.textContent = (currentPitchShift >= 0 ? '+' : '') + currentPitchShift;
    if (dom.pitchReset) dom.pitchReset.hidden = currentPitchShift === 0;
    if (dom.speedSlider) dom.speedSlider.value = currentPlaybackRate;
    if (dom.speedValue) dom.speedValue.textContent = currentPlaybackRate.toFixed(2) + 'x';
    applyPitchAndSpeed();
  }

  // 統一音量：當前歌曲的實測響度（LUFS）。存在模組層，因為 SoundTouch 鏈是
  // 首次載歌才建立的——建鏈完成後要能補套（見 stLoadCurrent）。
  let currentTrackLufs = null;

  /** 把當前歌曲的響度校正套到 SoundTouch 主鏈（鏈還沒建立時安全跳過，建鏈後補套）。 */
  function applyStLoudnessGain() {
    if (!stTrackGain || typeof LoudnessGain === 'undefined') return;
    const enabled = (typeof AudioProcessor === 'undefined' || !AudioProcessor.isNormalizationEnabled)
      ? true : AudioProcessor.isNormalizationEnabled();
    const db = enabled ? LoudnessGain.computeTrackGainDb(currentTrackLufs) : 0;
    stTrackGain.gain.value = LoudnessGain.dbToLinear(db);
  }

  // 只在載歌時決定本次主音軌與響度。備援單裝置雖然不播導唱，仍然播放伴奏。
  function applyTrackLoudness(track) {
    const hasStems = trackSupportsSeparation(track);
    const masterFilename = hasStems ? track.instrumentalFile : track.filename;
    loadedMasterFilename = masterFilename;
    currentTrackLufs = !hasStems && Number.isFinite(track.loudnessLufs) ? track.loudnessLufs : null;
    reapplyTrackLoudness();
    instrumentalReady = null;
    if (hasStems) {
      const token = stLoadToken;
      instrumentalReady = new Promise((resolve) => {
        SocketClient.sendWithCallback('play:instrumental-loudness', track.id, (result) => {
          if (token === stLoadToken && result?.file === masterFilename && Number.isFinite(result.lufs)) {
            currentTrackLufs = result.lufs;
            reapplyTrackLoudness();
          }
          resolve();
        }, { timeoutMs: 150, reportTransportError: false, notifyIfDisconnectedAfterSend: true });
      });
    }
    return { hasStems, masterFilename };
  }

  // 單裝置備援不經 stLoadFresh。待命後立刻按播放或快速暫停／續播，
  // 同一次載入共用尚未起播的請求；等快取時換歌或暫停就不可再出聲。
  let nativeStart = null;
  function playNativeAfterGain() {
    if (!instrumentalReady) return audioPlayer.play();
    const token = stLoadToken;
    if (nativeStart === token) return null; // 已有起播者，不能再發一次 play:toggle
    nativeStart = token;
    return instrumentalReady.then(() => {
      if (nativeStart === token) nativeStart = null;
      if (token === stLoadToken && isPlaying) return audioPlayer.play();
    });
  }

  // 開關只重套已載入的快照，不用後來同步的另一份音檔資料改掉直播中的音量。
  function reapplyTrackLoudness() {
    if (typeof AudioProcessor !== 'undefined' && AudioProcessor.setTrackLoudness) {
      AudioProcessor.setTrackLoudness(currentTrackLufs);
    }
    applyStLoudnessGain();
    // 對外入口同時回傳 SoundTouch 實際節點值，供開關切換後的診斷確認。
    return stTrackGain ? stTrackGain.gain.value : null;
  }

  // ═══════════════════════════════════════════
  // 播放控制
  // ═══════════════════════════════════════════

  // autoplay：是否載入後立即播放。匯入新歌、自動換下一首時為 false（載入待命，由使用者按播放），
  // 使用者主動點歌 / 按上下首時為 true。
  function playTrack(index, autoplay = true, options = {}) {
    if (AppShared.rendererRecoveryPending && autoplay) return false;
    // 播放模式（player-mode.js）開著時，直播的目前歌曲一律不換（快捷鍵、遙控、自動接歌都一樣）。
    if (window.PlayerMode?.isActive()) return false;
    const playlist = state.playlist;
    if (index < 0 || index >= playlist.length) return;
    cancelOutroPauseFinish();
    setAudioErrorSkipIntent(false);

    const notifyServer = options.notifyServer !== false;
    if (notifyServer) AppShared.desktopMissingAudioOwner?.clear();
    const startTime = Number.isFinite(Number(options.startTime)) ? Math.max(0, Number(options.startTime)) : 0;

    const track = playlist[index];
    // 音檔遺失：YouTube 來源自動重新下載（補好再播）、直播中自動接歌先跳過、本機檔提示重新匯入。
    // options.auto＝自動接歌／錯誤跳下一首（不是使用者自己選的），見 missing-audio-recovery.js。
    if (track.audioMissing && window.MissingAudio) return window.MissingAudio.onPlayMissing(index, autoplay, options);
    if (track.audioMissing) {
      AppShared.showToast(track.url
        ? `找不到「${track.title}」的音檔，請重新下載後再播放。`
        : `找不到「${track.title}」的音檔，且沒有可重新下載的來源。`, 'error');
      AppShared.renderPlaylist();
      return false;
    }

    christmasVolume?.cancel();
    const loadToken = ++stLoadToken;
    isSeeking = null;
    setAudioErrorSkipIntent(autoplay);
    loadedQueueEntryId = null;
    stDesiredStartTime = startTime;
    lastPlayTimeMs = startTime * 1000;
    state.currentTrackIndex = index;
    loadedTrackEntryId = track.entryId || track.id || null;
    AppShared.updatePlaylistElapsed?.(loadedTrackEntryId, startTime);
    cancelPendingAudioMetadataSeek();
    if (window.MissingAudio) window.MissingAudio.onTrackLoaded(track);
    if (options.singleOutput && outputFault && outputFault.code !== 'decode') singleOutputEntry = loadedTrackEntryId;
    else if (!currentEntryUsesSingleOutput()) singleOutputEntry = null;
    const playSingle = currentEntryUsesSingleOutput();
    clearOutputIssue();
    practiceSourceEntryId = null;
    notifyPracticePlayback();
    const guardedAutoplay = desktopRouting && (dualAudioModeEnabled || playSingle) && autoplay;
    const notifyPlay = notifyServer || options.resumeAfterIssue === true;
    if (autoplay && !guardedAutoplay && !outputFault) markLocalTrackPlayed(track);

    // 只有空白播放器使用語系佔位字；切換語言時不可把已載入的歌名和跑馬燈換掉。
    dom.trackTitle?.removeAttribute('data-i18n');
    dom.miniPlayerTitle?.removeAttribute('data-i18n');
    AppShared.setMarqueeText(dom.trackTitle, track.title);
    AppShared.setMarqueeText(dom.trackArtist, track.artist || '');
    updateMiniPlayerInfo(track.title, track.artist || '', track.cover);

    // 封面：np-art 是 div，用 background-image（先前誤設 .src 無效）
    const coverUrl = safeHttpUrl(track.cover);
    if (coverUrl) {
      dom.albumArt.style.backgroundImage = `url(${JSON.stringify(coverUrl)})`;
      dom.albumArt.style.backgroundSize = 'cover';
      dom.albumArt.style.backgroundPosition = 'center';
      dom.albumArt.classList.remove('empty');
    } else {
      dom.albumArt.style.backgroundImage = '';
      dom.albumArt.classList.add('empty');
    }

    // Phase 5: 重置 offset
    currentOffsetMs = track.offset ?? track.lrcOffset ?? 0;
    updateOffsetDisplay();

    // 每首記憶的變調/變速：載入此歌時還原（沒記錄＝回預設 0 / 1.0，每首獨立）。
    // 必須在下方啟動 SoundTouch 播放「之前」設好，否則會用到上一首的 key。
    applyTrackPitchSpeed(track);
    // 統一音量：同樣要在啟動播放前套好這首的響度校正
    const { hasStems, masterFilename } = applyTrackLoudness(track);
    // 每首記憶的音量：調過的歌回到上次的音量，沒調過的回預設音量
    applyTrackVolume(track);
    // 每首記憶的歌詞模板等其他「切歌時要跟著換」的功能，聽這個事件（quick-templates.js）
    window.dispatchEvent(new CustomEvent('track:loaded', { detail: { track } }));

    // 已完成分離且兩個 stem 都存在時，自動使用伴奏＋人聲雙軌；其餘歌曲維持原始音軌。
    // 雙路路由（兩個裝置＋各自音量）是獨立功能：開關只決定輸出路由，不決定要不要用 stem。
    const wantDualAudio = dualAudioModeEnabled && !playSingle;
    const wantSeparation = hasStems && !playSingle;
    separationActive = wantSeparation;
    dualAudioActive = wantDualAudio;
    // 只有真的要播（不是載入待命）才算用了雙路輸出
    if (wantDualAudio && autoplay) window.UsageFeatures?.report('dual_audio');
    if (wantSeparation) ensureVocalsChain();
    if (!playSingle) wireDualRouting(wantDualAudio);
    // sink 切換與 stem decode 平行進行，但真正 SoundTouch.play() 會等兩邊都 settled。
    const dualReadyPromise = wantDualAudio ? ensureDualAudioReady() : Promise.resolve(true);
    updateSeparationUiForTrack();
    // 分離仍在處理時先播放原始音軌；完成事件會在 metadata 準備好後自動重載成雙 stem。
    if (!wantSeparation && track.separationStatus === 'processing') {
      AppShared.showToast(`「${track.title}」的人聲分離還在處理中，先播放原始音軌`, 'info');
    }

    if (masterFilename) {
      audioErrorCount = 0;
      audioPlayer.src = `/audio/${encodeURIComponent(masterFilename)}`;
      loadedQueueEntryId = typeof track.entryId === 'string' && track.entryId ? track.entryId : null;
      audioPlayer.playbackRate = currentPlaybackRate;
      // 切歌：先停掉並銷毀上一首的 SoundTouch 節點，避免舊節點變孤兒繼續播放、停不下來。
      // 注意：load 只在下方各分支「呼叫一次」——重複 stLoadCurrent 會讓兩個 load 競態、產生孤兒節點。
      if (useSoundTouch) { try { SoundTouchEngine.stop(); } catch (e) {} }
      // 換歌要作廢仍在下載／準備的人聲，也釋放上一首的 PCM。
      if (vocalsSTEngine) { try { vocalsSTEngine.dispose(); } catch (e) {} }
      vocalsLoadPromise = null;
      if (autoplay) {
        if (useSoundTouch && !playSingle) {
          // SoundTouch 路徑：等 buffer 好再播；<audio> 靜音待命當備援
          audioPlayer.muted = true;
          audioPlayer.pause(); // 走 SoundTouch 就不該有 <audio> 在跑：靜音的 <audio> 仍會發 timeupdate 搶進度條
          // 分離雙軌：伴奏＋人聲要平行載入（不能先播伴奏、等它 ready 才去載人聲，
          // 那樣人聲會晚個幾百 ms 才進來），載入完成才一起 play()，起頭才會對齊。
          const masterLoadPromise = stLoadCurrent(masterFilename, loadToken);
          const vocalsPromise = wantSeparation ? loadVocalsFor(track, masterLoadPromise) : Promise.resolve(false);
          Promise.all([masterLoadPromise, vocalsPromise, dualReadyPromise]).then(([result, vocalsOk, outputsReady]) => {
            if (result === 'stale') return; // 已被更新的切歌取代，交給那一次處理
            if (loadToken !== stLoadToken) return; // 等較慢的人聲或輸出裝置時又切了歌
            if (desktopRouting && wantDualAudio && !stReady) return reportOutputFault({ code: 'decode' });
            if (desktopRouting && wantDualAudio && (!outputsReady || !currentSinksMatch())) return reportOutputFault();
            if (stReady) {
              // A4：伴奏與人聲用同一個排程 frame 一起起播（wf；非分離時 undefined → 立即，行為不變）
              const wf = (wantSeparation && vocalsOk) ? sepSharedFrame(0.09, 'play') : undefined;
              SoundTouchEngine.setPitch(currentPitchShift);
              SoundTouchEngine.setTempo(currentPlaybackRate);
              const startAt = stDesiredStartTime;
              SoundTouchEngine.play(startAt, wf);
              if (wantSeparation && vocalsOk) {
                vocalsSTEngine.setPitch(currentPitchShift);
                vocalsSTEngine.setTempo(currentPlaybackRate);
                vocalsSTEngine.play(startAt, wf);
              }
              isPlaying = true; updatePlayButton();
              if (guardedAutoplay) {
                markLocalTrackPlayed(track);
                if (notifyPlay) SocketClient.send('play:toggle', true);
              }
            } else {
              // decode 失敗 → 降級回 <audio>+Tone（分離的人聲這時放棄，只播伴奏原檔——
              // decode 失敗本來就是罕見的損壞檔案邊界情況，不值得為它另外設計一套
              // 「伴奏降級、人聲還撐著」的混合狀態）
              audioPlayer.muted = false;
              initAudioProcessorOnce();
              if (audioProcessorReady) applyPitchAndSpeed();
              // 重載伴奏或解碼中跳轉時，回退也要沿用這次載入最新的位置。
              if (stDesiredStartTime > 0) seekLoadedTrack(stDesiredStartTime);
              audioPlayer.play().catch((err) => handleAudioError(err));
              isPlaying = true; updatePlayButton();
            }
          });
        } else {
          if (desktopRouting && wantDualAudio) return reportOutputFault();
          if (playSingle) {
            // Only the media element plays. The original dual route and guide stay stopped.
            stReady = false;
            seekLoadedTrack(startTime);
            audioPlayer.muted = false;
            isPlaying = true;
            updatePlayButton();
          }
          // 先建管線再播放，避免「原調＋變調」雙重聲音（見播放鍵說明）
          initAudioProcessorOnce();
          if (audioProcessorReady) applyPitchAndSpeed();
          playNativeAfterGain()?.then(() => {
            if (loadToken !== stLoadToken || (playSingle && !isPlaying)) return;
            isPlaying = true;
            updatePlayButton();
            if (playSingle) {
              markLocalTrackPlayed(track);
              if (notifyPlay) SocketClient.send('play:toggle', true);
            }
          }).catch((err) => {
            if (loadToken !== stLoadToken || (playSingle && !isPlaying)) return;
            handleAudioError(err);
            isPlaying = false;
            updatePlayButton();
          });
        }
      } else {
        // 載入但不播放：暫停待命，由使用者按播放鍵開始
        if (useSoundTouch && !playSingle) {
          const masterLoadPromise = stLoadCurrent(masterFilename, loadToken);
          const vocalsPromise = wantSeparation ? loadVocalsFor(track, masterLoadPromise) : Promise.resolve(false);
          if (wantSeparation) stStandbySeekToken = loadToken;
          Promise.all([masterLoadPromise, vocalsPromise, dualReadyPromise]).then(([result]) => {
            if (result === 'stale' || loadToken !== stLoadToken) return;
            if (wantSeparation && stStandbySeekToken !== loadToken) return;
            stStandbySeekToken = null;
            seekLoadedTrack(stDesiredStartTime);
          });
        }
        audioPlayer.load();
        seekLoadedTrack(startTime);
        isPlaying = false;
        updatePlayButton();
      }
    }

    AppShared.renderLyricsPreview(track.lyrics);

    // 帶上 autoplay：伺服器據此決定 isPlaying 與「是否記入已唱歌單」（待命載入不記錄）
    // 雙路／輸出異常仍要回報待命，不可提前把尚未就緒的輸出視為起播。
    const alreadyAccepted = options.acceptedRelay && !guardedAutoplay && !outputFault;
    if (notifyServer && !alreadyAccepted) {
      const attempt = AppShared.desktopMissingAudioOwner?.issue(track, !autoplay && options.restoreInStandby === true);
      if (SocketClient.send('play:track', {
        ...track, autoplay: autoplay && !guardedAutoplay && !outputFault,
        ...(attempt ? { desktopMissingAudioAttempt: attempt } : {}),
      }) === false) AppShared.desktopMissingAudioOwner?.clear();
    }
    // 載入待命時明確告知顯示端「暫停」，否則顯示端會以為在播放而讓歌詞自走
    if (notifyServer && !autoplay) SocketClient.send('play:toggle', false);
    AppShared.renderPlaylist();
  }

  function stopPlayback() {
    AppShared.desktopMissingAudioOwner?.clear();
    setAudioErrorSkipIntent(false);
    christmasVolume?.cancel();
    cancelOutroPauseFinish();
    ++stLoadToken;
    audioPlayer.pause();
    isSeeking = null;
    cancelPendingAudioMetadataSeek();
    audioPlayer.src = '';
    loadedTrackEntryId = null;
    loadedMasterFilename = null;
    instrumentalReady = null;
    loadedQueueEntryId = null;
    singleOutputEntry = null;
    clearOutputIssue();
    practiceSourceEntryId = null;
    lastRecoverySignature = null;
    // 使用者完整停止/清空播放時，不需要保留 SoundTouch 的整首 PCM buffer 供續播。
    // 暫停仍只走 pause，維持立即續播；這裡才真正釋放記憶體。
    if (useSoundTouch) {
      try { SoundTouchEngine.dispose(); } catch (e) {}
      stReady = false;
    }
    retireVocalsChain();
    stopDualAudioClickTest();
    // 歌曲結束只釋放歌曲 buffer；雙路模式仍開著時保留 routing/sink，避免下一首重新 cold-start。
    if (!dualAudioModeEnabled) wireDualRouting(false);
    dualAudioActive = false;
    separationActive = false;
    updateSeparationUiForTrack();
    isPlaying = false;
    updatePlayButton();
    dom.trackTitle?.setAttribute('data-i18n', 'player.noTrack');
    dom.miniPlayerTitle?.setAttribute('data-i18n', 'player.noTrack');
    AppShared.setMarqueeText(dom.trackTitle, t('player.noTrack'));
    AppShared.setMarqueeText(dom.trackArtist, '');
    updateMiniPlayerInfo(t('player.noTrack'), '', null);
    dom.albumArt.style.backgroundImage = '';
    dom.albumArt.classList.add('empty');
    AppShared.renderLyricsPreview(null);
    currentOffsetMs = 0;
    updateOffsetDisplay();
  }

  function restorePlaybackState(track, currentTime, currentTrackStarted) {
    if (!track) return;
    const key = track.entryId || track.id || null;
    const seconds = Number.isFinite(Number(currentTime)) ? Math.max(0, Number(currentTime)) : 0;
    const signature = `${key || ''}:${Math.round(seconds * 10)}:${currentTrackStarted ? 1 : 0}`;
    const index = track.entryId
      ? state.playlist.findIndex((item) => item && item.entryId === track.entryId)
      : state.playlist.findIndex((item) => item && item.id === track.id);
    if (index < 0) return;

    if (loadedTrackEntryId === key) {
      // 正常播放中的 state:sync 不可反覆 seek；只有本地已暫停／待命時才套用伺服器保存位置。
      if (!isPlaying && lastRecoverySignature !== signature) seekLoadedTrack(seconds);
      lastRecoverySignature = signature;
      return;
    }

    // 程式重開後只在本地載入並定位，不回送 play:track，否則會把伺服器剛還原的
    // currentTime 重設成 0，也會把「意外關閉前的歌曲」重複記入已唱紀錄。
    playTrack(index, false, { notifyServer: false, startTime: seconds });
    lastRecoverySignature = signature;
  }

  function updatePlayButton() {
    if (isPlaying) pausedWaveSeek = null;
    // Native play() may still be waiting for media or gain. Keep the current
    // song bound but only follow singing once this exact native load confirmed.
    const highQuality = stActive();
    if (!isPlaying || highQuality) nativeMixerIntent = null;
    const nativeStarted = nativeMixerIntent?.confirmed
      && nativeMixerIntent.token === stLoadToken && nativeMixerIntent.entry === loadedTrackEntryId
      && nativeMixerIntent.src === audioPlayer.src
      && !audioPlayer.paused && !audioPlayer.muted && !audioPlayer.ended && !audioPlayer.error;
    globalThis.VocalScenes?.syncWithPlayback(isPlaying && (highQuality || !!nativeStarted),
      loadedTrackEntryId == null ? 'end' : 'pause', currentLoadedTrack());
    // 以 SVG 切換播放/暫停圖示
    const playIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
    const pauseIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
    dom.btnPlay.innerHTML = isPlaying ? pauseIcon : playIcon;
    if (dom.miniBtnPlay) dom.miniBtnPlay.innerHTML = isPlaying ? pauseIcon : playIcon;
    // 報讀器要知道按下去會怎樣：播放中念「暫停」、停著念「播放」（原本固定念「播放或暫停」）
    const key = isPlaying ? 'player.pauseAction' : 'player.playAction';
    for (const btn of [dom.btnPlay, dom.miniBtnPlay]) {
      if (!btn) continue;
      btn.setAttribute('data-i18n-aria-label', key);
      btn.setAttribute('aria-label', window.I18n ? window.I18n.t(key) : key);
    }
    // 上一首／下一首不經過播放鍵。原生音訊要等真的出聲，避免損毀檔案也蓋掉待機音樂。
    if (!isPlaying || stActive()) window.AppBgm?.observeLivePlayback?.(isPlaying);
  }

  // 迷你播放器（切到媒體庫/設定/歌單頁時仍可切歌/播放/暫停，不必切回歌詞頁）。
  // 三顆按鈕直接代理點擊「正在播放」卡的真正按鈕，而不是重寫一份播放邏輯——
  // 這樣 SoundTouch/錯誤處理/socket 廣播等既有邏輯只有一份，兩邊永遠不會走鐘。
  function updateMiniPlayerInfo(title, artist, coverUrl) {
    if (dom.miniPlayerTitle) AppShared.setMarqueeText(dom.miniPlayerTitle, title);
    if (dom.miniPlayerArtist) AppShared.setMarqueeText(dom.miniPlayerArtist, artist || '');
    if (dom.miniPlayerArt) {
      const safeCoverUrl = safeHttpUrl(coverUrl);
      if (safeCoverUrl) {
        dom.miniPlayerArt.style.backgroundImage = `url(${JSON.stringify(safeCoverUrl)})`;
        dom.miniPlayerArt.classList.remove('empty');
      } else {
        dom.miniPlayerArt.style.backgroundImage = '';
        dom.miniPlayerArt.classList.add('empty');
      }
    }
  }
  if (dom.miniBtnPrev) dom.miniBtnPrev.addEventListener('click', () => dom.btnPrev.click());
  if (dom.miniBtnPlay) dom.miniBtnPlay.addEventListener('click', clickPlayFromControl);
  if (dom.miniBtnNext) dom.miniBtnNext.addEventListener('click', () => dom.btnNext.click());
  // 只在非歌詞頁顯示（歌詞頁本身就有大張的「正在播放」卡，兩個一起顯示是重複視覺）
  if (dom.miniPlayer) {
    // 共用首頁的音量列，分離狀態、靜音、每首音量與快捷鍵都沿用同一組控制項。
    const volumeGroup = dom.volumeRow?.closest('.np-volume-group');
    const home = volumeGroup?.parentElement;
    const next = volumeGroup?.nextSibling;
    const mini = document.getElementById('mini-volume-slot');
    document.addEventListener('view:change', (e) => {
      dom.miniPlayer.hidden = !e.detail || e.detail.view === 'karaoke';
      if (!volumeGroup || !home || !mini) return;
      const target = dom.miniPlayer.hidden ? home : mini;
      if (volumeGroup.parentElement !== target) {
        target.insertBefore(volumeGroup, target === home ? next : null);
      }
    });
  }

  // 面板是唯一擁有音訊的客戶端：播放/暫停/上一首/下一首一律經過這裡才會真的動到 <audio>。
  // 不管指令來自面板自己的按鍵、手機遙控器、還是 Stream Deck，最終都走同一條路徑——
  // 修正舊版「面板只送指令、從不聽指令」的漏洞（遙控器按了 cmd 有記錄，面板卻沒反應/沒聲音）。
  function requestPlayback(shouldPlay, { localPlay = false } = {}) {
    if (shouldPlay && AppShared.rendererRecoveryPending) return;
    // 播放模式開著時直播不出聲；暫停永遠可以（切到播放模式時就是靠這個停下直播）。
    if (shouldPlay && window.PlayerMode?.isActive()) return;
    if (state.currentTrackIndex === -1) return;
    if (shouldPlay && desktopRouting && outputFault) return renderOutputIssue();
    AppShared.desktopMissingAudioOwner?.clear();
    if (!shouldPlay || shouldPlay !== isPlaying) setAudioErrorSkipIntent(shouldPlay);
    if (shouldPlay === isPlaying) return; // 已經是這個狀態了（多半是自己剛送出指令的回音），不重複觸發
    // 立刻同步鎖定狀態，不要等 SoundTouch 非同步 decode 完才設——否則 decode 那幾百毫秒的空窗期，
    // 若又收到一次回音/重複指令，上面的提早 return 擋不住（isPlaying 當下還是舊值），
    // 會讓 SoundTouch 被啟動兩次、雪崩式狂送 play:toggle（實測會看到播放/暫停瞬間狂跳）。
    if (!shouldPlay) christmasVolume?.cancel();
    isPlaying = shouldPlay;
    cancelOutroPauseFinish();
    if (window.AppBgm) window.AppBgm.syncWithPlayback(shouldPlay, 'pause');
    // Mixer changes follow the high-quality transport or confirmed native playback.
    // The request alone can still be waiting for decoding or an output device.
    if (shouldPlay && !(desktopRouting && dualAudioModeEnabled)) markLocalTrackPlayed(state.playlist[state.currentTrackIndex]);
    if (!shouldPlay) {
      // 兩條鏈都停。只停「當前那條」的話，另一條若因載入競態還在跑，
      // 暫停後 <audio> 的 timeupdate 會讓進度條繼續走、還繼續送 lyrics:sync。
      if (useSoundTouch) { try { SoundTouchEngine.pause(); } catch (e) { /* 靜默 */ } }
      if (separationActive && vocalsSTEngine) { try { vocalsSTEngine.pause(); } catch (e) { /* 靜默 */ } }
      audioPlayer.pause();
      updatePlayButton();
      SocketClient.send('play:toggle', isPlaying);
      scheduleOutroPauseFinish();
      return;
    }
    const playSingle = currentEntryUsesSingleOutput();
    if (useSoundTouch && !playSingle) {
      // 高品質變調路徑：buffer 沒好就先 decode 再播
      audioPlayer.muted = true;
      audioPlayer.pause();
      // 人聲跟伴奏是平行解碼，誰先好誰不一定：點清單載入待命、幾秒內就按播放，常會撞上
      // 伴奏已經 ready、人聲還在飛的窗口。原本這裡只在「當下」isReady() 才播人聲，錯過
      // 這個瞬間就直接放棄，變成整首歌都聽不到人聲、要重新切一次歌才會恢復（使用者實測
      // 抓到：3 秒內按播放會觸發，3 秒後按或連續播放自動接歌都不會——後者走 playTrack()
      // 自己的 Promise.all，本來就會等兩邊一起好）。改成人聲沒好就等 loadVocalsFor() 記下
      // 的 promise，好了才補播，並用伴奏「當下」位置對齊，不是從頭開始。
      const startVocalsWhenReady = (sharedWf, sharedPos) => {
        if (!separationActive || !vocalsSTEngine) return;
        const loadToken = stLoadToken;
        const startVocals = () => {
          if (!isPlaying || loadToken !== stLoadToken || !vocalsSTEngine?.isReady()) return;
          vocalsSTEngine.setPitch(currentPitchShift);
          vocalsSTEngine.setTempo(currentPlaybackRate);
          // A3/A4：人聲跟伴奏幾乎同時 ready → 沿用 startST 排的同一組 frame/位置，兩軌對齊起播。
          // 人聲晚解碼、那個 frame 已過 → 用「伴奏當下推算位置 + 一個新的近未來 frame」補播，
          // 起點才不會落在伴奏後面（舊碼用原始 getTime() 會落後約 20–40ms）。
          const now = SoundTouchEngine.frameNow ? SoundTouchEngine.frameNow() : NaN;
          const canReuse = Number.isFinite(sharedWf) && Number.isFinite(now) && sharedWf > now + 128;
          const wf = sepSharedFrame(0.06, 'play', canReuse ? sharedWf : undefined);
          const pos = canReuse
            ? sharedPos
            : (SoundTouchEngine.projectedTimeAt ? SoundTouchEngine.projectedTimeAt(0.06) : SoundTouchEngine.getTime());
          vocalsSTEngine.play(pos, wf);
        };
        if (vocalsSTEngine.isReady()) { startVocals(); return; }
        if (vocalsLoadPromise) vocalsLoadPromise.then(startVocals);
      };
      const startST = () => {
        const requestedEntryId = loadedTrackEntryId;
        const startSTAfterOutputsReady = (outputsReady = true) => {
          // sink readiness 等待期間可能被暫停或切歌；舊的等待結果不可把新狀態重新啟播。
          if (!isPlaying || loadedTrackEntryId !== requestedEntryId) return;
          if (desktopRouting && dualAudioModeEnabled && (!outputsReady || !currentSinksMatch())) {
            reportOutputFault();
            return;
          }
          const sep = separationActive && !!vocalsSTEngine;
          // 續播時主引擎是暫停狀態，getProjectedTime() 回凍結的位置；分離時把「同一個位置 +
          // 同一個排程 frame」給伴奏/人聲兩軌，起點才 sample 對齊。非分離時 pos/wf 皆 undefined
          // → 等同舊的 SoundTouchEngine.play()（從自己凍結位置立即續播），行為不變。
          const wf = sep ? sepSharedFrame(0.09) : undefined;
          // 伴奏先就緒時，起播在這裡用掉這次待命定位；人聲晚到只補播，不再拉回伴奏。
          const fromStandby = sep && stStandbySeekToken === stLoadToken;
          const pos = fromStandby ? stDesiredStartTime
            : (sep && SoundTouchEngine.getProjectedTime) ? SoundTouchEngine.getProjectedTime() : undefined;
          if (fromStandby) stStandbySeekToken = null;
          SoundTouchEngine.setPitch(currentPitchShift);
          SoundTouchEngine.setTempo(currentPlaybackRate);
          SoundTouchEngine.play(pos, wf);
          if (desktopRouting && dualAudioModeEnabled) markLocalTrackPlayed(state.playlist[state.currentTrackIndex]);
          startVocalsWhenReady(wf, pos);
          updatePlayButton(); SocketClient.send('play:toggle', true);
        };
        if (dualAudioModeEnabled) ensureDualAudioReady().then(startSTAfterOutputsReady);
        else startSTAfterOutputsReady();
      };
      if (stReady) startST();
      else {
        // 同一列可能已經同步新分離結果。續播沿用本次載入的主檔，不能換掉音源卻套用舊增益。
        stLoadCurrent(loadedMasterFilename, undefined, { localPlay }).then((result) => {
          if (result === 'stale') return; // 已被更新的載入取代（多半是又切了歌），放棄這次播放
          if (!isPlaying) return; // decode 完成前又被暫停了（本地或遠端），放棄這次播放
          if (stReady) startST();
          else if (desktopRouting && dualAudioModeEnabled) reportOutputFault({ code: 'decode' });
          else { audioPlayer.muted = false; initAudioProcessorOnce(); if (audioProcessorReady) applyPitchAndSpeed(); audioPlayer.play().catch((e) => handleAudioError(e)); updatePlayButton(); SocketClient.send('play:toggle', true); }
        });
      }
      return;
    }
    if (desktopRouting && dualAudioModeEnabled && !playSingle) return reportOutputFault();
    // 關鍵：先建立 Web Audio 管線（createMediaElementSource）再 play()。
    // 否則元素會先以「預設輸出」播放(原調)，之後才被接進圖→變調，
    // 形成「原調＋變調」雙重聲音。先建管線可確保只有一條輸出。
    initAudioProcessorOnce();
    if (audioProcessorReady) applyPitchAndSpeed();
    if (playSingle && instrumentalReady) {
      const token = stLoadToken;
      playNativeAfterGain()?.then(() => {
        if (token !== stLoadToken || !isPlaying) return;
        markLocalTrackPlayed(state.playlist[state.currentTrackIndex]);
        SocketClient.send('play:toggle', true);
      }).catch((err) => { if (token === stLoadToken && isPlaying) handleAudioError(err); });
      updatePlayButton();
      return;
    }
    audioPlayer.play().catch((err) => { handleAudioError(err); });
    updatePlayButton();
    SocketClient.send('play:toggle', isPlaying);
  }

  // 迷你播放器和面板快捷鍵仍透過主按鈕通知其他模組；只在同步轉送時保留手勢。
  let forwardedPlayGesture = false;
  function clickPlayFromControl(event) {
    forwardedPlayGesture = event?.isTrusted === true;
    try { dom.btnPlay.click(); } finally { forwardedPlayGesture = false; }
  }

  dom.btnPlay.addEventListener('click', (event) => {
    const localPlay = event.isTrusted || forwardedPlayGesture;
    forwardedPlayGesture = false;
    requestPlayback(!isPlaying, { localPlay });
  });
  AppShared.clickPlayFromControl = clickPlayFromControl;

  // 遙控器/Stream Deck 送來的播放/暫停：伺服器 io.emit 會連寄件者自己也收到一份回音，
  // 靠上面「已經是這個狀態」的提早 return 擋掉重複動作，兩種來源共用同一段真正執行播放的邏輯。
  // 同 play:track 的道理：忽略「另一個面板分頁」的廣播，否則兩個面板本地播放狀態
  // 一旦不同步（例如清單被清空重建），會無窮迴圈互送 play:toggle（實測會看到播放/暫停瞬間狂跳）。
  SocketClient.on('play:toggle', (payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (payload._originSocketId === SocketClient.getId()) return;
    if (payload._originClientType === 'controller') return;
    if (typeof payload.playing === 'boolean') requestPlayback(payload.playing);
  });

  // 上一首/下一首是「相對移動」指令，不像播放/暫停有絕對值可以拿來擋回音，
  // 所以按鍵本身只送出指令、不在本地直接換歌——一律等伺服器廣播回來才真正換歌，
  // 這樣不管指令來自面板自己、遙控器、或 Stream Deck，永遠只換一次，不會連跳兩首。
  function advanceTrack(delta) {
    const playlist = state.playlist;
    if (playlist.length === 0) return false;
    const cursorIndex = state.lastPlayedEntryId
      ? playlist.findIndex((track) => track && track.entryId === state.lastPlayedEntryId)
      : -1;
    // 單曲模式自然播畢後目前歌曲已清空：下一首從剛播完的位置往後，
    // 上一首則重播剛播完的歌曲；找不到游標時退回清單首／尾。
    const newIndex = PlaybackSequence.manualAdvance(
      state.currentTrackIndex,
      playlist.length,
      cursorIndex,
      delta,
    );
    const track = playlist[newIndex];
    const selected = playTrack(newIndex);
    if (selected === false && track?.audioMissing) {
      const recovery = window.MissingAudioCore?.recoveryKind?.(track);
      // 明確無法補檔時，不能回報聊天室已略過；仍保留可補檔歌曲原本的非同步接續。
      if (recovery === 'reimport' || recovery === 'no-source') return false;
    }
    return true;
  }

  dom.btnPrev.addEventListener('click', () => SocketClient.send('play:prev'));
  dom.btnNext.addEventListener('click', () => SocketClient.send('play:next'));

  SocketClient.on('play:prev', () => advanceTrack(-1));
  SocketClient.on('play:next', () => advanceTrack(1));

  // 遙控器選一首自己清單裡的歌（play:track）：伺服器會標記來源。
  // 是自己剛送出的回音就跳過（playTrack() 已經在本地處理過一次，不要重播/跳回 0 秒）；
  // 是「另一個面板分頁」送的也跳過——不然使用者不小心開兩個面板分頁時，
  // 兩邊會互相把對方的廣播當成外部指令執行、又各自送出新廣播，形成無窮迴圈換歌。
  // 只有真正「非面板」來源（手機遙控器）才代表這是外部指令，面板才需要真的落地執行。
  SocketClient.on('play:track', (track) => {
    if (!track) return;
    if (track._originSocketId === SocketClient.getId()) return;
    if (track._originClientType === 'controller') return;
    // 優先用 entryId 定位，避免同一首歌在清單裡出現不只一次時，換到後面那個重複的
    // 反而找到第一個相符的位置去播（那樣清單高亮跟實際播放的位置就對不上）。
    const idx = track.entryId != null
      ? state.playlist.findIndex((t) => t.entryId === track.entryId)
      : state.playlist.findIndex((t) => t.id === track.id);
    if (idx === -1) return;
    // 手機／跟唱視圖的選歌已由伺服器受理。普通起播不再把同一列送回去，
    // 否則會多記一次播放、把剛核准的點歌明信片當作上一首收掉。
    const acceptedRelay = track._originClientType === 'remote' || track._originClientType === 'prompter';
    playTrack(idx, track.autoplay !== false, { acceptedRelay });
  });

  // 另一個已連線的面板分頁播完清單最後一首：本地也要跟著清空，不能只有原分頁自己知道。
  SocketClient.on('play:stop', (payload) => {
    if (payload && Array.isArray(payload.playedEntryIds)) {
      state.playedEntryIds = new Set(payload.playedEntryIds.filter((entryId) => typeof entryId === 'string' && entryId));
    }
    if (payload && (typeof payload.lastPlayedEntryId === 'string' || payload.lastPlayedEntryId === null)) {
      state.lastPlayedEntryId = payload.lastPlayedEntryId;
    }
    stopPlayback();
    if (payload?.reason === 'marked-unplayed') {
      window.AppBgm?.syncWithPlayback(false, 'end');
      globalThis.VocalScenes?.syncWithPlayback(false, 'end');
    }
    state.currentTrackIndex = -1;
    window.dispatchEvent(new CustomEvent('track:unloaded', { detail: { reason: payload?.reason } }));
    AppShared.renderPlaylist();
  });

  audioPlayer.addEventListener('timeupdate', () => {
    // SoundTouch 生效時，時間一律以 stOnTime 為準。<audio> 在切歌/載入時仍可能吐幾次
    // timeupdate，讓兩個時間源同時寫進度條與 lyrics:sync，OBS 端就會看到歌詞來回跳。
    if (stActive()) return;
    lastPlayTimeMs = (audioPlayer.currentTime || 0) * 1000; // 給「對齊第一句」用（非 SoundTouch 路徑）
    renderHomeLyricNow();
    if (!audioPlayer.duration) return;
    setTotalTime(formatTime(audioPlayer.duration));
    if (isSeeking) return; // 拖曳中由拖曳邏輯控制進度條，避免互相打架
    const progress = (audioPlayer.currentTime / audioPlayer.duration) * 100;
    setProgressFill(progress);
    setCurrentTime(audioPlayer.currentTime);

    const now = Date.now();
    if (now - lastSyncTime >= SYNC_INTERVAL) {
      lastSyncTime = now;
      SocketClient.send('lyrics:sync', syncPosition(audioPlayer.currentTime, audioPlayer.duration || 0));
    }
  });

  // 來自遙控器的拖曳跳轉（秒）→ 套用到本地播放器（面板才是音訊來源）
  SocketClient.on('play:seek', (time) => {
    if (isSeeking || typeof time !== 'number' || !isFinite(time)) return;
    if (stActive()) {
      const dur = SoundTouchEngine.getDuration();
      if (dur) {
        const target = Math.max(0, Math.min(dur, time));
        stDesiredStartTime = target;
        const wf = (separationActive && vocalsSTEngine) ? sepSharedFrame(0.05, 'seek') : undefined;
        SoundTouchEngine.seek(target, wf);
        if (separationActive && vocalsSTEngine) vocalsSTEngine.seek(target, wf);
        AppShared.onPracticeManualSeek?.(target);
        // 暫停時 SoundTouch 沒有定期的時間回報。讓遙控跳轉也能立即對詞、續播。
        if (!isPlaying) {
          lastPlayTimeMs = target * 1000;
          renderHomeLyricNow(true);
          if (pausedWaveSeek?.token === stLoadToken && pausedWaveSeek.seconds === target) return;
          setCurrentTime(target);
          setProgressFill(target / dur * 100);
          pausedWaveSeek = { token: stLoadToken, seconds: target };
          window.LivePrep?.refreshPausedSeek?.(currentLoadedTrack());
        }
      }
      return;
    }
    if (!audioPlayer.duration) {
      if (currentLoadedTrack()) seekLoadedTrack(time);
      return;
    }
    // 播放中過濾自己的跳轉回音，暫停對時則要保留不到 0.4 秒的微調。
    if (isPlaying && Math.abs(audioPlayer.currentTime - time) < 0.4) return;
    stDesiredStartTime = Math.max(0, Math.min(audioPlayer.duration, time));
    if (audioPlayer.currentTime !== stDesiredStartTime) audioPlayer.currentTime = stDesiredStartTime;
  });

  // 歌曲「唱完」的邊界先給練唱：它可能要結算分數或接手（回傳 true＝練唱接手，不收尾）。
  function practiceTakesOverEnd(wasPlaying) {
    if (!practicePlaybackBoundaries.size) return false;
    const snapshot = { ...getPracticePlaybackSnapshot(), boundary: 'ended', wasPlaying };
    for (const callback of practicePlaybackBoundaries) {
      try { if (callback(snapshot) === true) return true; } catch (e) {}
    }
    return false;
  }

  function handlePlaybackEnded() {
    nativeMixerIntent = null;
    christmasVolume?.cancel();
    if (practiceTakesOverEnd(isPlaying)) return;
    const playlist = state.playlist;
    const endedTrack = playlist[state.currentTrackIndex] || null;
    const next = PlaybackSequence.nextAfterEnded(
      state.currentTrackIndex,
      playlist.length,
      continuousPlay,
    );
    if (next) {
      // 輪到的歌音檔遺失時 playTrack 會先跳到後面可播的（回傳 false＝後面都不能播，照播完收尾）。
      if (playTrack(next.index, next.autoplay, { auto: true }) !== false) return;
    }
    // 單曲模式不論後面還有沒有歌，都要清空「正在播放」與歌詞，等待使用者主動按下一首。
    // 連續模式只有播到最後一首時會走到這裡。SoundTouch 與原生 audio 共用同一段，
    // 避免高品質變調路徑播完後漏送 play:stop，讓最後一句歌詞留在畫面上。
    finishCurrentTrack('ended');
  }

  // 收掉目前這首：記為已唱、清空「正在播放」與 OBS 歌詞。自然播完與「尾奏中暫停」共用。
  function finishCurrentTrack(reason) {
    cancelOutroPauseFinish();
    const endedTrack = state.playlist[state.currentTrackIndex] || null;
    markLocalTrackPlayed(endedTrack);
    stopPlayback();
    if (window.AppBgm) window.AppBgm.syncWithPlayback(false, 'end');
    globalThis.VocalScenes?.syncWithPlayback(false, 'end');
    state.currentTrackIndex = -1;
    window.dispatchEvent(new CustomEvent('track:unloaded'));
    AppShared.renderPlaylist();
    SocketClient.send('play:stop', {
      reason,
      endedTrackId: endedTrack?.id || null,
      endedEntryId: endedTrack?.entryId || null,
    });
    return endedTrack;
  }

  // ── 尾奏中暫停＝唱完（規則見 playback-sequence.js isPastLyrics）──
  // 最後一句唱完後按暫停、停滿幾秒沒續播，就照自然播完收尾；中途暫停聊天不受影響。
  let outroPauseTimer = null;
  // 秒數由伺服器保存（state:sync／playback:outro-finish 帶下來）；0＝關閉
  let outroPauseFinishSec = PlaybackSequence.OUTRO_PAUSE_FINISH_SEC_DEFAULT;
  function cancelOutroPauseFinish() {
    if (!outroPauseTimer) return;
    clearTimeout(outroPauseTimer.id);
    outroPauseTimer.unsubscribe?.();
    outroPauseTimer = null;
  }
  function loadedDurationMs() {
    const seconds = stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration;
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  }
  function pausedPastLyrics(track, positionMs = lastPlayTimeMs) {
    return PlaybackSequence.isPastLyrics({
      lines: track && track.parsedLyrics,
      positionMs,
      offsetMs: currentOffsetMs,
      durationMs: loadedDurationMs(),
    });
  }
  function scheduleOutroPauseFinish() {
    cancelOutroPauseFinish();
    if (!outroPauseFinishSec) return; // 主播關掉了
    const track = state.playlist[state.currentTrackIndex];
    if (!track || !pausedPastLyrics(track)) return;
    const entryId = track.entryId, trackId = track.id, load = stLoadToken;
    const pending = {};
    outroPauseTimer = pending;
    // 暫停後不再輪詢進度。只在這次倒數記住主軌已生效的定位（隨後升降 Key 會改變 reason）。
    if (entryId && stActive() && currentLoadedTrack() === track) {
      const before = SoundTouchEngine.getPlaybackSnapshot?.();
      if (before?.valid) pending.unsubscribe = SoundTouchEngine.subscribePlayback?.(clock => {
        if (clock?.valid && clock.playing === false && clock.reason === 'seek' && clock.generation > before.generation
          && Number.isFinite(clock.sourceTime) && clock.sourceTime >= 0) {
          pending.seek = { generation: clock.generation, sourceTime: clock.sourceTime };
        }
      });
    }
    pending.id = setTimeout(() => {
      if (outroPauseTimer !== pending) return;
      cancelOutroPauseFinish();
      const current = state.playlist[state.currentTrackIndex];
      // 期間續播、切歌、或拖回歌詞段都不收尾
      if (isPlaying || !current || current.entryId !== entryId || current.id !== trackId
        || load !== stLoadToken || !pausedPastLyrics(current)) return;
      if (pending.seek && stActive() && currentLoadedTrack() === current) {
        const clock = SoundTouchEngine.getPlaybackSnapshot();
        if (clock?.valid && clock.playing === false && clock.generation === pending.seek.generation
          && clock.sourceTime === pending.seek.sourceTime
          && !pausedPastLyrics(current, clock.sourceTime * 1000)) return;
      }
      if (practiceTakesOverEnd(false)) return; // 跟自然播完一樣先讓練唱結算／接手
      finishCurrentTrack('outro-paused');
      AppShared.showToast(t('playback.outroPauseFinished', { title: current.title || '' }), 'info');
    }, outroPauseFinishSec * 1000);
  }

  audioPlayer.addEventListener('ended', handlePlaybackEnded);
  // Practice playback snapshots cover SoundTouch only. Match the native play intent
  // to the current file/load and consume it once; a buffering 'playing' has no new intent.
  let nativeCardIntent = null;
  audioPlayer.addEventListener('play', () => {
    nativeCardIntent = loadedTrackEntryId && !audioPlayer.muted && !stActive()
      ? { token: stLoadToken, entry: loadedTrackEntryId, src: audioPlayer.src } : null;
  });
  audioPlayer.addEventListener('playing', () => {
    const owner = nativeCardIntent;
    nativeCardIntent = null;
    if (!audioPlayer.paused && !audioPlayer.muted && !stActive()) {
      window.AppBgm?.observeLivePlayback?.(true);
      if (owner && owner.token === stLoadToken && owner.entry === loadedTrackEntryId && currentLoadedTrack()
          && !audioPlayer.ended && !audioPlayer.error && audioPlayer.readyState >= 2
          && owner.src && owner.src === audioPlayer.src && owner.src === audioPlayer.currentSrc)
        window.PracticeCards?.nativePlaybackStarted?.();
    }
  });

  // Unlike a card drop, mixer confirmation can wait through a temporarily
  // unready 'playing' event. A new play/load or real pause/error ends ownership.
  audioPlayer.addEventListener('play', () => {
    nativeMixerIntent = loadedTrackEntryId && audioPlayer.src && !stActive()
      && !audioPlayer.paused && !audioPlayer.muted && !audioPlayer.ended && !audioPlayer.error
      ? { token: stLoadToken, entry: loadedTrackEntryId, src: audioPlayer.src, confirmed: false } : null;
    if (nativeMixerIntent) globalThis.VocalScenes?.syncWithPlayback(false, 'pause', currentLoadedTrack());
  });
  audioPlayer.addEventListener('pause', () => {
    if (audioPlayer.paused) nativeMixerIntent = null;
  });
  audioPlayer.addEventListener('playing', () => {
    const owner = nativeMixerIntent;
    if (!owner) return;
    if (owner.token !== stLoadToken || owner.entry !== loadedTrackEntryId
        || owner.src !== audioPlayer.src || stActive() || audioPlayer.paused || audioPlayer.muted
        || audioPlayer.ended || audioPlayer.error) {
      nativeMixerIntent = null;
      return;
    }
    const track = currentLoadedTrack();
    if (!track || audioPlayer.readyState < 2 || owner.src !== audioPlayer.currentSrc) return;
    owner.confirmed = true;
    globalThis.VocalScenes?.syncWithPlayback(true, 'pause', track);
  });

  // Phase 5: 音訊錯誤處理
  audioPlayer.addEventListener('error', () => {
    // 停播清空 src 可能觸發 error；不吞掉下一首真的讀取失敗。
    const source = audioPlayer.getAttribute('src');
    const error = audioPlayer.error;
    if (!source || !error) return;
    // SoundTouch 與備援元素分開載入音檔。只在目前曲的主軌已確認正常起播，
    // 且元素確實靜音、暫停待命時，將備援讀取錯誤記為診斷（不可誤停雙路／人聲）。
    if (audioPlayer.muted && audioPlayer.paused && isPlaying && stActive()
        && currentLoadedTrack() && !currentEntryUsesSingleOutput() && loadedMasterFilename
        && source === `/audio/${encodeURIComponent(loadedMasterFilename)}`
        && SoundTouchEngine.isPlaying()) {
      const clock = SoundTouchEngine.getPlaybackSnapshot?.();
      // Worklet 約每 23ms 回報一次；超過 1 秒或 context 已停就不能當作主軌仍正常。
      if (clock?.valid && clock.playing && clock.audioContext?.state === 'running'
          && Number.isFinite(clock.contextTime) && Number.isFinite(clock.effectiveContextTime)
          && Math.abs(clock.contextTime - clock.effectiveContextTime) <= 1) {
        console.warn('[Playback] Inactive fallback audio error:', error.code);
        return;
      }
    }
    handleAudioError(error, 'media');
  });

  function setAudioErrorSkipIntent(allowed) {
    audioErrorSkipAllowed = allowed;
    if (audioErrorSkipTimer !== null) clearTimeout(audioErrorSkipTimer);
    audioErrorSkipTimer = null;
  }

  function handleAudioError(error, source = 'play') {
    // A late rejection from an older play() must not discard a new, healthy
    // media intent. Real media errors and failed/stopped native playback do.
    if (nativeMixerIntent && (source === 'media' || audioPlayer.paused || audioPlayer.ended || audioPlayer.error))
      nativeMixerIntent = null;
    globalThis.VocalScenes?.syncWithPlayback(false, 'pause', currentLoadedTrack());
    endChristmasVolume();
    if (desktopRouting && dualAudioModeEnabled) reportOutputFault({ code: 'decode' });
    if (desktopRouting && window.ExclusiveMusic?.active) window.ExclusiveMusic.playbackFailed();
    if (separationActive && vocalsSTEngine) { try { vocalsSTEngine.pause(); } catch (e) { /* 靜默 */ } } // 伴奏出錯下線時，避免人聲引擎孤兒繼續播放
    audioErrorCount++;
    const msg = SharedUtils.getAudioErrorMessage(error, source);
    AppShared.showToast(msg, 'error');

    // 同一次播放嘗試只保留一個倒數；暫停或離開直播時撤銷。
    if (audioErrorSkipAllowed && !outputFault && audioErrorCount >= 3
        && audioErrorSkipTimer === null && state.playlist.length > 1 && currentLoadedTrack()) {
      AppShared.showToast('音訊播放多次失敗，將自動跳到下一首', 'error');
      const errorLoadToken = stLoadToken;
      audioErrorSkipTimer = setTimeout(() => {
        audioErrorSkipTimer = null;
        if (!audioErrorSkipAllowed || outputFault || errorLoadToken !== stLoadToken
            || !currentLoadedTrack() || state.playlist.length < 2) return;
        // 倒數期間可能重排，依原播放項的最新位置決定下一首。
        playTrack((state.currentTrackIndex + 1) % state.playlist.length, true, { auto: true });
      }, 1500);
    }

    SocketClient.send('audio:error', {
      trackId: state.playlist[state.currentTrackIndex] ? state.playlist[state.currentTrackIndex].id : null,
      message: msg,
    });
  }

  // ─── 進度 UI 更新：主播放器與迷你播放器兩條進度條/時間一起更新 ───
  function setProgressFill(pct) {
    if (dom.progressFill) dom.progressFill.style.width = `${pct}%`;
    if (dom.progressThumb) dom.progressThumb.style.left = `${pct}%`;
    if (dom.miniProgressFill) dom.miniProgressFill.style.width = `${pct}%`;
    if (dom.miniProgressThumb) dom.miniProgressThumb.style.left = `${pct}%`;
  }
  function setCurrentTime(seconds) {
    const text = formatTime(seconds);
    AppShared.updatePlaylistElapsed?.(loadedTrackEntryId, seconds);
    pausedWaveSeek = null; // 實際進度、切歌／復原定位或下一次拖曳已接手。
    if (dom.timeCurrent) dom.timeCurrent.textContent = text;
    if (dom.miniTimeCurrent) dom.miniTimeCurrent.textContent = text;
  }
  function setTotalTime(text) {
    if (dom.timeTotal) dom.timeTotal.textContent = text;
    if (dom.miniTimeTotal) dom.miniTimeTotal.textContent = text;
  }

  // ─── 進度條：拖曳跳轉（跟手 + 即時推播給 OBS/遙控，暫停時也即時更新）───
  // 主播放器與迷你播放器兩條進度條共用同一套邏輯：更新時兩條一起動、拖曳時任一條都能 seek。
  function seekRatioFromEvent(e, trackEl) {
    const rect = (trackEl || dom.progressTrack).getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  }
  function previewSeekUI(ratio) {
    setProgressFill(ratio * 100);
    const dur = stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration;
    if (dur) setCurrentTime(ratio * dur);
  }
  let lastSeekBroadcast = 0;
  function applySeek(ratio, finalize) {
    const dur = stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration;
    if (!dur) return;
    const t = ratio * dur;
    stDesiredStartTime = t;
    if (stActive()) {
      const wf = (separationActive && vocalsSTEngine) ? sepSharedFrame(0.05, 'seek') : undefined;
      SoundTouchEngine.seek(t, wf);
      if (separationActive && vocalsSTEngine) vocalsSTEngine.seek(t, wf);
      AppShared.onPracticeManualSeek?.(t);
    } else {
      audioPlayer.currentTime = t;
    }
    const now = Date.now();
    if (finalize || now - lastSeekBroadcast >= 60) {
      lastSeekBroadcast = now;
      const position = syncPosition(t, dur || 0, { seeking: !finalize });
      SocketClient.send('play:seek', { time: t, trackId: position.trackId, entryId: position.entryId });
      // 同步推播位置：讓 OBS 顯示端即時跟著移動（暫停時也是）
      SocketClient.send('lyrics:sync', position);
    }
    if (finalize && !isPlaying && window.LivePrep?.refreshPausedSeek) {
      pausedWaveSeek = { token: stLoadToken, seconds: t };
      window.LivePrep.refreshPausedSeek(currentLoadedTrack());
    }
  }
  // 把一條 track 綁上拖曳跳轉（主/迷你共用；isSeeking 是共享旗標，同時只會有一條在拖）
  function bindSeekTrack(trackEl) {
    if (!trackEl) return;
    const ownsDrag = (e) => {
      if (isSeeking?.trackEl !== trackEl || isSeeking.pointerId !== e.pointerId) return false;
      if (isSeeking.token === stLoadToken) return true;
      isSeeking = null;
      return false;
    };
    trackEl.addEventListener('pointerdown', (e) => {
      if (isSeeking || !(stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration)) return;
      const r = seekRatioFromEvent(e, trackEl);
      isSeeking = { trackEl, pointerId: e.pointerId, token: stLoadToken, ratio: r };
      try { trackEl.setPointerCapture(e.pointerId); } catch (_) { /* 靜默 */ }
      previewSeekUI(r); applySeek(r, false);
    });
    trackEl.addEventListener('pointermove', (e) => {
      if (!ownsDrag(e)) return;
      const r = seekRatioFromEvent(e, trackEl);
      isSeeking.ratio = r;
      previewSeekUI(r); applySeek(r, false);
    });
    const endSeek = (e, cancelled) => {
      if (!ownsDrag(e)) return;
      // pointercancel 的座標可能歸零，拖曳期間已經跳轉，沿用最後的預覽位置。
      const r = cancelled ? isSeeking.ratio : seekRatioFromEvent(e, trackEl);
      isSeeking = null;
      try { trackEl.releasePointerCapture(e.pointerId); } catch (_) { /* 靜默 */ }
      previewSeekUI(r); applySeek(r, true);
    };
    trackEl.addEventListener('pointerup', (e) => endSeek(e, false));
    trackEl.addEventListener('pointercancel', (e) => endSeek(e, true));
    trackEl.addEventListener('lostpointercapture', (e) => endSeek(e, true));
  }
  bindSeekTrack(dom.progressTrack);
  bindSeekTrack(dom.miniProgressTrack);
  // 直播頁準備區的波形也當成一條進度條用（live-prep.js）：同一套拖曳跳轉、播放中接著播、同步 OBS
  AppShared.bindSeekTrack = bindSeekTrack;
  AppShared.getPausedWaveSeconds = () => {
    if (!pausedWaveSeek || isPlaying || pausedWaveSeek.token !== stLoadToken || !currentLoadedTrack()) return null;
    return pausedWaveSeek.seconds;
  };

  // 快捷鍵用的相對跳轉：走跟拖進度條同一條路（applySeek），OBS/遙控會一起跟上。
  function seekBy(deltaSeconds) {
    const dur = stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration;
    if (!dur || !Number.isFinite(dur)) return false;
    const now = stActive() ? SoundTouchEngine.getTime() : audioPlayer.currentTime;
    const target = Math.max(0, Math.min(dur, (Number(now) || 0) + deltaSeconds));
    previewSeekUI(target / dur);
    applySeek(target / dur, true);
    return true;
  }

  // ═══════════════════════════════════════════
  // Phase 5: 時間偏移控制
  // ═══════════════════════════════════════════

  // 直播頁「準備區」可以選一首不是目前播放的歌（live-prep.js）：微調／歸零作用在那首，
  // 顯示也跟著那首；對齊第一句、倒數對齊需要實際播放，仍只作用在目前這首。
  function prepTargetIndex() {
    const idx = typeof AppShared.prepTargetIndex === 'function' ? AppShared.prepTargetIndex() : -1;
    return idx >= 0 && state.playlist[idx] ? idx : state.currentTrackIndex;
  }

  function updateOffsetDisplay() {
    if (dom.offsetDisplay) {
      const targetIdx = prepTargetIndex();
      const shown = targetIdx === state.currentTrackIndex
        ? currentOffsetMs
        : ((state.playlist[targetIdx] && state.playlist[targetIdx].offset) || 0);
      const sign = shown >= 0 ? '+' : '';
      dom.offsetDisplay.textContent = `${sign}${(shown / 1000).toFixed(1)}s`;
    }
    if (typeof renderHomeLyricNow === 'function') renderHomeLyricNow(true);
  }

  if (dom.offsetPlus05) {
    dom.offsetPlus05.addEventListener('click', () => {
      adjustOffset(500);
    });
  }

  if (dom.offsetMinus05) {
    dom.offsetMinus05.addEventListener('click', () => {
      adjustOffset(-500);
    });
  }

  if (dom.offsetPlus01) {
    dom.offsetPlus01.addEventListener('click', () => {
      adjustOffset(100);
    });
  }

  if (dom.offsetMinus01) {
    dom.offsetMinus01.addEventListener('click', () => {
      adjustOffset(-100);
    });
  }

  if (dom.offsetReset) {
    dom.offsetReset.addEventListener('click', () => {
      const targetIdx = prepTargetIndex();
      const trackId = state.playlist[targetIdx] ? state.playlist[targetIdx].id : null;
      if (!trackId || !SocketClient.send('offset:reset', trackId)) return;
      if (targetIdx !== state.currentTrackIndex) state.playlist[targetIdx].offset = 0;
      else currentOffsetMs = 0;
      updateOffsetDisplay();
    });
  }

  function adjustOffset(deltaMs) {
    const targetIdx = prepTargetIndex();
    const trackId = state.playlist[targetIdx] ? state.playlist[targetIdx].id : null;
    // Only preview after SocketClient accepts the send. offset:update still supplies the authoritative value.
    if (!trackId || !SocketClient.send('offset:adjust', { trackId, delta: deltaMs })) return;
    if (targetIdx !== state.currentTrackIndex) {
      const tr = state.playlist[targetIdx];
      tr.offset = (tr.offset || 0) + deltaMs;
    } else currentOffsetMs += deltaMs;
    updateOffsetDisplay();
  }

  // 取「第一句歌詞」的原始時間戳（ms）：優先用已解析的 parsedLyrics；原始 LRC 改取顯示端會畫出的第一句
  function firstLineTimeMs() {
    const tr = state.playlist[state.currentTrackIndex];
    if (!tr) return null;
    if (Array.isArray(tr.parsedLyrics) && tr.parsedLyrics.length) {
      const l = tr.parsedLyrics.find((x) => x && typeof x.time === 'number');
      if (l) return l.time;
    }
    if (typeof tr.lyrics === 'string' && (!tr.lyricsType || tr.lyricsType === 'lrc')) {
      return SharedUtils.parseLrcLyrics(tr.lyrics)[0]?.time ?? null;
    }
    if (typeof tr.lyrics === 'string') {
      const m = tr.lyrics.match(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/);
      if (m) return (Number(m[1]) * 60 + Number(m[2])) * 1000 + (m[3] ? Number((m[3] + '00').slice(0, 3)) : 0);
    }
    return null;
  }

  // 對齊第一句：在「第一句該唱的瞬間」按下 → 設定 offset 讓第一句此刻出現。
  // 顯示端判斷式 adjustedTime = audioTime + offset，第一句在 audioTime = tFirst − offset 出現，
  // 要它在「現在」出現 → offset = tFirst − tNow。
  function alignFirstLine() {
    const trackId = state.playlist[state.currentTrackIndex] ? state.playlist[state.currentTrackIndex].id : null;
    if (!trackId) { AppShared.showToast('沒有正在播放的歌曲'); return; }
    if (!isPlaying) { AppShared.showToast('請先播放，到第一句該唱的瞬間再按', 'error'); return; }
    const tFirst = firstLineTimeMs();
    if (tFirst == null) { AppShared.showToast('這首歌詞沒有時間軸，無法對齊', 'error'); return; }
    const desired = Math.round(tFirst - lastPlayTimeMs);
    const delta = desired - currentOffsetMs;
    if (!SocketClient.send('offset:adjust', { trackId, delta })) return;
    currentOffsetMs = desired;
    updateOffsetDisplay();
    AppShared.showToast(t('playback.offsetAlignmentSent'), 'info');
  }
  if (dom.offsetAlign) dom.offsetAlign.addEventListener('click', alignFirstLine);

  // Live Bar「目前歌詞」對時視圖：顯示端判斷式 adjustedTime = audioTime + offset，
  // 某行在 adjustedTime >= line.time 時出現 → 目前句 = 最後一個 time <= lastPlayTimeMs + currentOffsetMs 的行。
  let lastLyricNowPaint = 0;
  let s2tKicked = false;
  function renderHomeLyricNow(force) {
    if (!dom.lyricNowLine) return;
    // 簡轉繁字典懶載：第一次要顯示歌詞時載入，載好重繪一次（之後同步轉換）。
    if (!s2tKicked && AppShared.lyricS2T && AppShared.lyricS2T.enabled()) {
      s2tKicked = true;
      AppShared.lyricS2T.ensure().then(() => renderHomeLyricNow(true));
    }
    const now = Date.now();
    if (!force && now - lastLyricNowPaint < 150) return;
    lastLyricNowPaint = now;
    const tr = state.playlist[state.currentTrackIndex];
    const lines = ChristmasCardLyrics.timedLines(tr);
    if (!lines.length) {
      dom.lyricNowLine.textContent = t(tr ? 'home.lyricNow.noTimeline' : 'home.lyricNow.empty');
      dom.lyricNowLine.classList.remove('has-word-marks');
      if (dom.lyricNextLine) dom.lyricNextLine.textContent = '';
      nowLineKey = '';
      nowLineRenderedText = '';
      nowLineSourceText = '';
      nowLineWordTexts = [];
      nowLineWordEls = [];
      nowLineSeek = null;
      return;
    }
    const adjusted = lastPlayTimeMs + currentOffsetMs;
    const idx = ChristmasCardLyrics.lineIndex(lines, adjusted);
    const line = idx >= 0 ? lines[idx] : lines[0];
    renderNowLineWithMarks(tr, line, idx >= 0 ? idx : 0, adjusted, idx >= 0 ? '' : '♪ ');
    if (dom.lyricNextLine) {
      dom.lyricNextLine.textContent = lines[idx + 1] ? AppShared.lyricS2T.convert(lines[idx + 1].text, null, tr.parsedLyrics) : '';
    }
  }
  AppShared.renderHomeLyricNow = renderHomeLyricNow;

  // 逐字對時：目前這行「每個字下面」放一個對時點，只有真的帶時間戳的字（word 的起點字）
  // 才有點，其餘的字底下留空位對齊——照實反映歌詞的逐字顆粒度：
  //   真逐字 → 每個字都有點；以詞為單位 → 只有每個詞的第一個字有點；沒有逐字 → 純文字沒有點。
  // word.start 是相對行首的毫秒（見 karaoke.js updateWords）。整行重建只在換行時做，不是每 tick。
  let nowLineKey = '';
  let nowLineRenderedText = '';
  let nowLineSourceText = '';
  let nowLineWordTexts = [];
  let nowLineWordEls = []; // wi -> 該詞第一個字底下的點元素
  let nowLineSeek = null; // 實際畫出的行/詞；150ms 節流期間播放指標可能已跨到下一行

  // 把 words 依序對到 line.text 的字元位置，回傳長度 = text.length 的陣列，
  // anchors[i] = 對應的 word index（該字是某個 word 的起點），沒有則 -1。
  function buildCharAnchors(text, words) {
    const anchors = new Array(text.length).fill(-1);
    let cursor = 0;
    for (let wi = 0; wi < words.length; wi++) {
      const wt = String(words[wi].text || '');
      if (!wt) continue;
      let p = text.indexOf(wt, cursor);
      if (p < 0) { // 文字對不上（KRC 偶有），退而求其次錨在游標處、跳過前導空白
        p = cursor;
        while (p < text.length && /\s/.test(text[p])) p += 1;
      }
      if (p >= 0 && p < text.length && anchors[p] === -1) anchors[p] = wi;
      cursor = Math.min(text.length, Math.max(cursor, (p < 0 ? cursor : p) + wt.length));
    }
    return anchors;
  }

  function* renderLyricCells(text, anchors) {
    const glyphs = typeof LyricWordTiming !== 'undefined' ? LyricWordTiming.graphemes(text) : Array.from(text);
    let pos = 0;
    for (const glyph of glyphs) {
      // 文字比對的索引是 UTF-16；版面以完整字素為一格。來源若明確在字素中間標時，仍保留原有字點。
      const hasInnerMark = glyph.length > 1 && anchors.slice(pos + 1, pos + glyph.length).some((wi) => wi >= 0);
      for (const part of hasInnerMark ? Array.from(glyph) : [glyph]) {
        yield [part, anchors[pos]];
        pos += part.length;
      }
    }
  }

  function renderNowLineWithMarks(tr, line, lineIndex, adjusted, prefix) {
    const host = dom.lyricNowLine;
    if (!host) return;
    // 簡轉繁只轉顯示；opencc cn→tw 逐字 1:1、不改長度，所以逐字對時點的位置不受影響。
    const songLines = tr && tr.parsedLyrics;
    const sourceText = String(line.text || '');
    const text = AppShared.lyricS2T.convert(sourceText, null, songLines);
    const s2tTag = AppShared.lyricS2T.ready() && AppShared.lyricS2T.enabled() ? 't' : 's';
    const rawWords = (tr && tr.lyricsType === 'krc' && Array.isArray(line.words))
      ? line.words.filter((w) => w && typeof w.start === 'number' && String(w.text || '').trim())
      : [];
    const words = rawWords.map((w) => ({ ...w, text: AppShared.lyricS2T.convert(String(w.text || ''), line.text, songLines) }));
    if (!words.length || !text) {
      host.classList.remove('has-word-marks');
      host.textContent = prefix + text;
      nowLineKey = '';
      nowLineRenderedText = '';
      nowLineSourceText = '';
      nowLineWordTexts = [];
      nowLineWordEls = [];
      nowLineSeek = null;
      return;
    }
    const key = `${currentTrackId() || ''}|${lineIndex}|${text.length}|${words.length}|${prefix}|${s2tTag}`;
    // Equal lengths do not guarantee the same characters or word boundaries.
    // Compare what forms the marks; timing-only changes must keep their nodes.
    if (key !== nowLineKey || nowLineSeek?.entryId !== tr?.entryId
        || text !== nowLineRenderedText || sourceText !== nowLineSourceText
        || rawWords.some((word, i) => String(word.text || '') !== nowLineWordTexts[i])) {
      nowLineKey = key;
      nowLineRenderedText = text;
      nowLineSourceText = sourceText;
      nowLineWordTexts = rawWords.map(word => String(word.text || ''));
      nowLineWordEls = new Array(words.length).fill(null);
      const anchors = buildCharAnchors(text, words);
      const frag = document.createDocumentFragment();
      if (prefix) {
        const pre = document.createElement('span');
        pre.className = 'lb-ch is-prefix';
        pre.textContent = prefix;
        frag.appendChild(pre);
      }
      for (const [glyph, wi] of renderLyricCells(text, anchors)) {
        const cell = document.createElement('span');
        cell.className = 'lb-ch';
        const t = document.createElement('span');
        t.className = 'lb-ch-t';
        t.textContent = glyph;
        const d = document.createElement('span');
        d.className = 'lb-ch-d';
        if (wi >= 0) {
          d.classList.add('is-anchor');
          d.dataset.wi = String(wi);
          d.setAttribute('role', 'button');
          d.title = `跳到「${String(words[wi].text).trim()}」`;
          nowLineWordEls[wi] = d;
        }
        cell.appendChild(t);
        cell.appendChild(d);
        frag.appendChild(cell);
      }
      host.textContent = '';
      host.appendChild(frag);
      host.classList.add('has-word-marks');
    }
    const base = line.time;
    nowLineSeek = { track: tr?.entryId == null ? tr : null, entryId: tr?.entryId, time: base, words: rawWords };
    let activeIdx = -1;
    for (let i = 0; i < words.length; i++) { if (adjusted >= base + words[i].start) activeIdx = i; else break; }
    for (let wi = 0; wi < nowLineWordEls.length; wi++) {
      const el = nowLineWordEls[wi];
      if (!el) continue;
      el.classList.toggle('is-sung', wi < activeIdx);
      el.classList.toggle('is-active', wi === activeIdx);
    }
  }

  // 點某個字底下的點 → seek 到那個字該出現的音訊位置（顯示端：word 出現於 audioTime + offset
  // >= line.time + word.start，所以 audioTime = line.time + word.start - offset），方便逐字細調。
  if (dom.lyricNowLine) {
    dom.lyricNowLine.addEventListener('click', (event) => {
      const dot = event.target.closest?.('.lb-ch-d.is-anchor');
      const painted = nowLineSeek;
      if (!dot || !painted) return;
      const wi = Number(dot.dataset.wi);
      if (nowLineWordEls[wi] !== dot) return;
      const tr = state.playlist[state.currentTrackIndex];
      if (!tr || (painted.entryId != null ? tr.entryId !== painted.entryId : tr !== painted.track)) return;
      const w = painted.words[wi];
      if (!w) return;
      seekLoadedTrack(Math.max(0, (painted.time + w.start - currentOffsetMs) / 1000));
      renderHomeLyricNow(true);
    });
  }

  // 倒數對齊：從第一句前約 5 秒開始播放並倒數，把「聽到第一個字」這一刻交回給使用者手動按
  // 「對齊第一句」——不自動改 offset，因為解析出來的時間軸常常本來就是歪的。
  const COUNTDOWN_LEAD_S = 10;
  let countdownTimer = null;
  let countdownResetTimer = null;
  let countdownCueTimer = null;
  function resetCountdownBox() {
    if (!dom.countdownAlignBox) return;
    dom.countdownAlignBox.classList.remove('is-running');
    if (dom.countdownNumber) dom.countdownNumber.textContent = String(COUNTDOWN_LEAD_S);
  }
  function stopCountdown() {
    if (countdownTimer !== null) clearInterval(countdownTimer);
    if (countdownResetTimer !== null) clearTimeout(countdownResetTimer);
    if (countdownCueTimer !== null) clearTimeout(countdownCueTimer);
    countdownTimer = countdownResetTimer = countdownCueTimer = null;
    resetCountdownBox();
    if (dom.offsetAlign) dom.offsetAlign.classList.remove('is-cue');
  }
  function countdownAlign() {
    const tr = state.playlist[state.currentTrackIndex];
    if (!tr) { AppShared.showToast('沒有正在播放的歌曲'); return; }
    const tFirstRaw = firstLineTimeMs();
    if (tFirstRaw == null) { AppShared.showToast('這首歌詞沒有時間軸，無法倒數對齊', 'error'); return; }
    // 用「已套用偏移後」的實際出現時間當基準：顯示端 adjustedTime = audioTime + offset，
    // 第一句在 audioTime = tFirst − offset 出現。若用原始 tFirst，對已校準過的歌，倒數 0
    // 就整整差一個 offset，複查偏移毫無意義。
    const tFirst = tFirstRaw - currentOffsetMs;
    const keyFor = track => track && (track.entryId || track.id || track);
    const countdownTrack = keyFor(tr);
    const stillCurrent = () => keyFor(state.playlist[state.currentTrackIndex]) === countdownTrack;
    stopCountdown();
    seekLoadedTrack(Math.max(0, tFirst / 1000 - COUNTDOWN_LEAD_S));
    if (!isPlaying) requestPlayback(true);
    if (dom.countdownAlignBox) dom.countdownAlignBox.classList.add('is-running');
    if (dom.countdownNumber) dom.countdownNumber.textContent = String(COUNTDOWN_LEAD_S);
    countdownTimer = setInterval(() => {
      if (!stillCurrent()) { stopCountdown(); return; }
      const remain = (tFirst - lastPlayTimeMs) / 1000;
      if (remain > 0.05) {
        if (dom.countdownNumber) dom.countdownNumber.textContent = String(Math.min(COUNTDOWN_LEAD_S, Math.ceil(remain)));
      } else {
        clearInterval(countdownTimer); countdownTimer = null;
        if (dom.countdownNumber) dom.countdownNumber.textContent = '▶';
        if (dom.offsetAlign) dom.offsetAlign.classList.add('is-cue');
        countdownResetTimer = setTimeout(() => {
          countdownResetTimer = null;
          if (!stillCurrent()) { stopCountdown(); return; }
          resetCountdownBox();
        }, 800);
        countdownCueTimer = setTimeout(() => {
          countdownCueTimer = null;
          if (dom.offsetAlign) dom.offsetAlign.classList.remove('is-cue');
        }, 6000);
      }
    }, 100);
  }
  if (dom.countdownAlignBox) dom.countdownAlignBox.addEventListener('click', countdownAlign);
  if (dom.offsetAlign) dom.offsetAlign.addEventListener('click', stopCountdown);

  // ═══════════════════════════════════════════
  // Phase 7: 變調控制
  // ═══════════════════════════════════════════

  function createTrackScopedTransform(event) {
    let revision = 0;
    const dispatch = (command) => {
      const track = state.playlist[state.currentTrackIndex];
      if (command.revision !== revision || command.loadToken !== stLoadToken
        || command.trackId !== (track?.id || null)
        || command.entryId !== (track?.entryId || null)) return;
      SocketClient.send(event, {
        value: command.value, trackId: command.trackId, entryId: command.entryId,
      });
    };
    const delayed = typeof ErrorHandler !== 'undefined'
      ? ErrorHandler.debounce(dispatch, 50) : dispatch;
    return (value, immediate = false) => {
      const track = state.playlist[state.currentTrackIndex];
      const command = { value, trackId: track?.id || null, entryId: track?.entryId || null,
        loadToken: stLoadToken, revision: ++revision };
      (immediate ? dispatch : delayed)(command);
    };
  }
  const sendPitchChange = createTrackScopedTransform('pitch:change');
  const sendSpeedChange = createTrackScopedTransform('speed:change');

  if (dom.pitchSlider) {
    dom.pitchSlider.addEventListener('input', () => {
      currentPitchShift = parseInt(dom.pitchSlider.value, 10);
      if (dom.pitchValue) {
        const sign = currentPitchShift >= 0 ? '+' : '';
        dom.pitchValue.textContent = sign + currentPitchShift;
      }
      if (dom.pitchReset) dom.pitchReset.hidden = currentPitchShift === 0;
      applyPitchAndSpeed();
      sendPitchChange(currentPitchShift);
    });
  }

  if (dom.pitchReset) {
    dom.pitchReset.hidden = currentPitchShift === 0;
    dom.pitchReset.addEventListener('click', () => {
      currentPitchShift = 0;
      if (dom.pitchSlider) dom.pitchSlider.value = 0;
      if (dom.pitchValue) dom.pitchValue.textContent = '0';
      dom.pitchReset.hidden = true;
      applyPitchAndSpeed();
      sendPitchChange(0, true);
      AppShared.showToast('變調已重置', 'info');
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
      applyPitchAndSpeed();
      sendSpeedChange(currentPlaybackRate);
    });
  }

  if (dom.speedReset) {
    dom.speedReset.addEventListener('click', () => {
      currentPlaybackRate = 1.0;
      if (dom.speedSlider) dom.speedSlider.value = 1;
      if (dom.speedValue) dom.speedValue.textContent = '1.00x';
      applyPitchAndSpeed();
      sendSpeedChange(1.0, true);
      AppShared.showToast('變速已重置', 'info');
    });
  }

  // ═══════════════════════════════════════════
  // 變調/變速 上下按鈕（stepper）
  // 調整隱藏 slider 的值並觸發其 input 事件，
  // 重用既有的 send/apply 邏輯，行為完全一致
  // ═══════════════════════════════════════════

  function stepControl(slider, delta) {
    if (!slider) return;
    const step = parseFloat(slider.step) || 1;
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    let v = parseFloat(slider.value) + delta * step;
    // 修正浮點誤差（變速 0.05 步進）
    v = Math.round(v / step) * step;
    v = Math.max(min, Math.min(max, v));
    slider.value = v;
    slider.dispatchEvent(new Event('input'));
  }

  if (dom.pitchUp) dom.pitchUp.addEventListener('click', () => stepControl(dom.pitchSlider, +1));
  if (dom.pitchDown) dom.pitchDown.addEventListener('click', () => stepControl(dom.pitchSlider, -1));
  if (dom.speedUp) dom.speedUp.addEventListener('click', () => stepControl(dom.speedSlider, +1));
  if (dom.speedDown) dom.speedDown.addEventListener('click', () => stepControl(dom.speedSlider, -1));

  // ═══════════════════════════════════════════
  // 音量控制（透過 AudioProcessor 的 GainNode；
  // 走 Web Audio 後 audio.volume 失效，必須用 GainNode）
  // ═══════════════════════════════════════════

  // 滑桿本身的填色軌道（--range-fill，CSS 見 panel.css）＋伴奏音量圖示的音波狀態
  // （靜音/低/高，像 Windows 音量混音器）：使用者實測回報純色軌道「看不出音量高低，
  // 只能看數字」，圖示原本又只有喇叭外殼、沒有音波，永遠看起來像沒聲音。
  function updateRangeFill(el) {
    if (!el) return;
    const min = parseFloat(el.min) || 0;
    const max = parseFloat(el.max) || 100;
    const pct = max > min ? ((parseFloat(el.value) - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct))}%`);
  }
  function updateVolumeIconLevel(pct) {
    if (!dom.volumeRow) return;
    dom.volumeRow.dataset.level = pct <= 0 ? 'muted' : pct < 50 ? 'low' : 'high';
  }

  // ─── 每首記憶的音量 ───
  // 統一音量已經把各首拉到同一響度，但混音、編曲還是會讓有些歌聽起來偏大或偏小。
  // 開啟時：在某首歌調音量＝記住這首（存伺服器 state），下次播這首自動回到那個音量；
  // 沒調過的歌用「預設音量」。關閉時維持舊行為：滑桿就是全域音量。
  const PER_SONG_VOLUME_KEY = 'vk-per-song-volume';
  let perSongVolume = true;
  try { perSongVolume = localStorage.getItem(PER_SONG_VOLUME_KEY) !== '0'; } catch (e) { /* 預設開啟 */ }
  // 程式自己改滑桿（換歌套用、靜音）時為 true：只套用音量，不寫記憶也不改預設音量
  let transientVolumeChange = false;
  const pendingTrackVolumeSaves = new Map();
  const trackVolumeReset = document.getElementById('track-volume-reset');
  const perSongVolumeToggle = document.getElementById('per-song-volume-toggle');
  const defaultVolumeField = document.getElementById('default-volume-field');
  const defaultVolumeSlider = document.getElementById('default-volume-slider');
  const defaultVolumeVal = document.getElementById('default-volume-val');

  function currentLoadedTrack() {
    // 面板剛載入時 state:sync 還沒到，playlist 可能還不存在
    const track = Array.isArray(state.playlist) ? state.playlist[state.currentTrackIndex] : null;
    return track && (track.entryId || track.id) === loadedTrackEntryId ? track : null;
  }
  function defaultVolumePercent() {
    const v = (typeof AudioProcessor !== 'undefined' && AudioProcessor.getDefaultVolume) ? AudioProcessor.getDefaultVolume() : 0.7;
    return Math.round(v * 100);
  }
  function setVolumeTransient(pct) {
    transientVolumeChange = true;
    try { return setVolumePercent(pct); } finally { transientVolumeChange = false; }
  }
  function renderTrackVolumeMemory() {
    const track = currentLoadedTrack();
    const remembered = perSongVolume && track && typeof track.volume === 'number';
    if (trackVolumeReset) {
      // 只切換可見度、不收掉位置：標記在拖滑桿途中出現時若擠動版面，滑桿會跑到游標下方，
      // 音量瞬間跳到別的值（2026-11-09 使用者實測回報）。
      trackVolumeReset.classList.toggle('is-off', !remembered);
      trackVolumeReset.tabIndex = remembered ? 0 : -1;
      trackVolumeReset.setAttribute('aria-hidden', remembered ? 'false' : 'true');
    }
    if (defaultVolumeField) defaultVolumeField.hidden = !perSongVolume;
    if (defaultVolumeSlider) {
      defaultVolumeSlider.value = String(defaultVolumePercent());
      updateRangeFill(defaultVolumeSlider);
    }
    if (defaultVolumeVal) defaultVolumeVal.textContent = defaultVolumePercent() + '%';
  }
  function applyTrackVolume(track) {
    if (perSongVolume && dom.volumeSlider) {
      // Another song's state snapshot can arrive before this song's debounced save.
      // A local, not-yet-sent edit still owns that song's volume on this panel.
      const pendingVolume = pendingTrackVolumeSaves.get(track?.id)?.volume;
      const target = pendingVolume ?? (track && typeof track.volume === 'number' ? track.volume : defaultVolumePercent());
      // 靜音中換歌：維持靜音，只換掉取消靜音後要回到的音量
      if (volumeBeforeMute !== null && parseInt(dom.volumeSlider.value, 10) === 0) volumeBeforeMute = target;
      else setVolumeTransient(target);
    }
    renderTrackVolumeMemory();
  }
  function setTrackVolumeMemory(trackId, volume) {
    (Array.isArray(state.playlist) ? state.playlist : []).forEach((entry) => { if (entry && entry.id === trackId) entry.volume = volume; });
    renderTrackVolumeMemory();
  }
  function cancelTrackVolumeSave(trackId) {
    const pending = pendingTrackVolumeSaves.get(trackId);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingTrackVolumeSaves.delete(trackId);
  }
  function rememberTrackVolume(pct) {
    const track = currentLoadedTrack();
    if (!track || !track.id) return false;
    setTrackVolumeMemory(track.id, pct);
    const trackId = track.id;
    cancelTrackVolumeSave(trackId);
    // 同一首拖滑桿停手後只存一次；切去另一首不會取消這首尚待儲存的音量。
    pendingTrackVolumeSaves.set(trackId, { volume: pct, timer: setTimeout(() => {
      pendingTrackVolumeSaves.delete(trackId);
      SocketClient.sendWithCallback('track-volume:set', { trackId, volume: pct }, () => {});
    }, 400) });
    return true;
  }

  function applyChristmasVolume(volume) {
    if (typeof AudioProcessor !== 'undefined' && AudioProcessor.setVolume) {
      AudioProcessor.setVolume(volume, { remember: false });
    }
    if (!audioProcessorReady) audioPlayer.volume = volume;
    if (stGain) stGain.gain.value = volume;
  }

  const christmasVolume = window.ChristmasVolume?.createVolumeEffect({
    read: () => Number(dom.volumeSlider.value) / 100,
    apply: applyChristmasVolume,
  });
  function endChristmasVolume({ restore = true } = {}) {
    const id = christmasVolume?.id;
    if (christmasVolume?.cancel({ restore })) SocketClient.send('christmas:candle:cancel', { id });
  }
  SocketClient.on('christmas:candle', (effect) => {
    if (!effect || (isPlaying && dom.volumeSlider)) christmasVolume?.sync(effect);
  });
  SocketClient.on('connection-change', (connected) => {
    if (!connected) christmasVolume?.cancel();
  });

  if (dom.volumeSlider) {
    // 初始化：讀取 AudioProcessor 記住的音量（預設 70%）
    let initVol = 0.7;
    if (typeof AudioProcessor !== 'undefined' && AudioProcessor.getVolume) {
      initVol = AudioProcessor.getVolume();
    }
    dom.volumeSlider.value = Math.round(initVol * 100);
    if (dom.volumeVal) dom.volumeVal.textContent = Math.round(initVol * 100) + '%';
    updateRangeFill(dom.volumeSlider);
    updateVolumeIconLevel(Math.round(initVol * 100));
    // 套用初始音量到 audio 元素（AudioProcessor 尚未初始化前的後備）
    audioPlayer.volume = initVol;

    dom.volumeSlider.addEventListener('input', () => {
      const pct = parseInt(dom.volumeSlider.value, 10);
      const vol = pct / 100;
      if (dom.volumeVal) dom.volumeVal.textContent = dom.volumeSlider.value + '%';
      updateRangeFill(dom.volumeSlider);
      updateVolumeIconLevel(pct);
      // 每首記憶開啟且有載入歌曲時，這次調整只記給這首歌，不改預設音量
      const perSong = !transientVolumeChange && perSongVolume && rememberTrackVolume(pct);
      endChristmasVolume({ restore: false });
      // 不論降級鏈是否已初始化，都交給 AudioProcessor 記住音量；SoundTouch 常在
      // 它之前就可播放，若只在 ready 後呼叫會造成「這次聽得到、重開又回 70%」。
      if (typeof AudioProcessor !== 'undefined' && AudioProcessor.setVolume) {
        AudioProcessor.setVolume(vol, { remember: !transientVolumeChange && !perSong });
      }
      // AudioProcessor 尚未接管 audio 元素時，保留原生音量作為立即可用的後備。
      if (!audioProcessorReady) {
        audioPlayer.volume = vol;
      }
      // 高品質變調的獨立輸出鏈也要跟著調音量
      if (stGain) { try { stGain.gain.value = vol; } catch (e) { /* 靜默 */ } }
      // 手動拖拉桿＝自己在調伴奏，不再是靜音狀態（拉到 0 是「關伴奏、留人聲」，不是靜音）
      if (!transientVolumeChange) volumeBeforeMute = null;
      if (!transientVolumeChange) writeIntentionalMute();
      // 人聲大小只看「人聲」拉桿；這條拉桿只決定靜音時人聲要不要一起關
      if (vocalsMasterGain) { try { vocalsMasterGain.gain.value = isVolumeMuted() ? 0 : 1; } catch (e) { /* 靜默 */ } }
    });
  }

  // 快捷鍵用的音量調整：改滑桿再觸發 input，跟手動拖滑桿完全同一條路（含記住音量）。
  const INTENTIONAL_MUTE_KEY = 'vk-intentional-main-mute';
  let volumeBeforeMute = null;
  if (desktopRouting) {
    try {
      const saved = localStorage.getItem(INTENTIONAL_MUTE_KEY);
      const stored = Number(saved);
      if (saved?.trim() && stored >= 0 && stored <= 100) volumeBeforeMute = stored;
    } catch (_) {}
  }
  function writeIntentionalMute() {
    if (!desktopRouting) return;
    try {
      if (volumeBeforeMute === null) localStorage.removeItem(INTENTIONAL_MUTE_KEY);
      else localStorage.setItem(INTENTIONAL_MUTE_KEY, String(volumeBeforeMute));
    } catch (_) { /* 既有的滑桿狀態仍維持靜音。 */ }
  }
  if (volumeBeforeMute !== null) setVolumeTransient(0);
  // 靜音＝按了靜音（記著靜音前的音量）且拉桿在 0。換歌還原音量時也維持靜音（見 1909 行附近）。
  function isVolumeMuted() {
    return volumeBeforeMute !== null && !!dom.volumeSlider && parseInt(dom.volumeSlider.value, 10) === 0;
  }
  function setVolumePercent(pct) {
    if (!dom.volumeSlider) return null;
    const value = Math.max(0, Math.min(100, Math.round(pct)));
    dom.volumeSlider.value = String(value);
    dom.volumeSlider.dispatchEvent(new Event('input', { bubbles: true }));
    return value;
  }
  function adjustVolume(deltaPercent) {
    if (!dom.volumeSlider) return null;
    volumeBeforeMute = null;
    return setVolumePercent(parseInt(dom.volumeSlider.value, 10) + deltaPercent);
  }
  function toggleMute() {
    if (!dom.volumeSlider) return null;
    const current = parseInt(dom.volumeSlider.value, 10);
    // 靜音／取消靜音不算「調這首歌的音量」，不寫記憶
    if (!isVolumeMuted()) {
      volumeBeforeMute = current;
      writeIntentionalMute();
      return setVolumeTransient(0);
    }
    // 換到記憶 0% 的歌時，解除靜音也只恢復人聲。先清旗標，讓同步 input 正確更新人聲增益。
    const restored = volumeBeforeMute;
    volumeBeforeMute = null;
    writeIntentionalMute();
    return setVolumeTransient(restored);
  }

  if (dom.normalizationToggle) {
    if (typeof AudioProcessor !== 'undefined' && AudioProcessor.isNormalizationEnabled) {
      dom.normalizationToggle.checked = AudioProcessor.isNormalizationEnabled();
    }
    dom.normalizationToggle.addEventListener('change', () => {
      if (typeof AudioProcessor !== 'undefined' && AudioProcessor.setNormalization) {
        AudioProcessor.setNormalization(dom.normalizationToggle.checked);
      }
      reapplyTrackLoudness();
    });
  }

  // 尾奏暫停後自動收尾的秒數（直播頁清單下方）
  // 拉桿 0～30：0＝關閉，1～2 吸到 3（最短 3 秒），拖曳中只更新數字，放開才存
  const outroFinishSlider = document.getElementById('outro-finish-slider');
  const outroFinishVal = document.getElementById('outro-finish-val');
  function renderOutroFinishSlider() {
    if (outroFinishSlider) outroFinishSlider.value = String(outroPauseFinishSec);
    if (outroFinishVal) {
      outroFinishVal.textContent = outroPauseFinishSec
        ? t('playlist.outroFinishSeconds', { n: outroPauseFinishSec })
        : t('playlist.outroFinishOff');
    }
  }
  function applyOutroFinishSec(value) {
    outroPauseFinishSec = PlaybackSequence.normalizeOutroPauseFinishSec(value);
    if (!outroPauseFinishSec) cancelOutroPauseFinish();
    renderOutroFinishSlider();
  }
  if (outroFinishSlider) {
    renderOutroFinishSlider();
    window.addEventListener('i18n:change', renderOutroFinishSlider);
    outroFinishSlider.addEventListener('input', () => applyOutroFinishSec(outroFinishSlider.value));
    outroFinishSlider.addEventListener('change', () => {
      applyOutroFinishSec(outroFinishSlider.value);
      SocketClient.send('playback:outro-finish', outroPauseFinishSec);
    });
  }
  SocketClient.on('playback:outro-finish', applyOutroFinishSec);
  SocketClient.on('state:sync', (s) => { if (s && s.outroPauseFinishSec !== undefined) applyOutroFinishSec(s.outroPauseFinishSec); });

  // 連續播放開關（player 模式）
  const continuousToggle = document.getElementById('continuous-toggle');
  if (continuousToggle) {
    continuousToggle.checked = continuousPlay;
    continuousToggle.addEventListener('change', () => {
      continuousPlay = continuousToggle.checked;
      try { localStorage.setItem('vk-continuous', continuousPlay ? '1' : '0'); } catch (e) { /* 靜默 */ }
      AppShared.showToast(continuousPlay ? '已開啟連續播放' : '已切換為單曲（播完即停）');
    });
  }

  if (dom.metronomeToggle) {
    dom.metronomeToggle.addEventListener('change', () => {
      const enabled = dom.metronomeToggle.checked;
      SocketClient.send('metronome:toggle', enabled);
    });
  }

  // Phase 7: 接收遠端 pitch/speed 變更
  // 另一個面板分頁改了某首歌的記憶音量：只更新記憶，不搶這邊正在聽的音量
  SocketClient.on('track-volume:update', (data) => {
    if (!data || typeof data.trackId !== 'string') return;
    setTrackVolumeMemory(data.trackId, typeof data.volume === 'number' ? data.volume : null);
  });

  if (trackVolumeReset) {
    trackVolumeReset.addEventListener('click', () => {
      const track = currentLoadedTrack();
      if (!track || !track.id) return;
      cancelTrackVolumeSave(track.id);
      setTrackVolumeMemory(track.id, null);
      SocketClient.sendWithCallback('track-volume:set', { trackId: track.id, volume: null }, () => {});
      // Forgetting the per-song setting is not an explicit unmute.
      if (!isVolumeMuted()) setVolumeTransient(defaultVolumePercent());
      renderTrackVolumeMemory();
    });
  }
  if (perSongVolumeToggle) {
    perSongVolumeToggle.checked = perSongVolume;
    perSongVolumeToggle.addEventListener('change', () => {
      perSongVolume = perSongVolumeToggle.checked;
      try { localStorage.setItem(PER_SONG_VOLUME_KEY, perSongVolume ? '1' : '0'); } catch (e) { /* 只在這次有效 */ }
      // 切換記憶規則不能解除明確靜音；有聲時關閉才立刻回到預設音量。
      if (perSongVolume) applyTrackVolume(currentLoadedTrack());
      else if (!isVolumeMuted()) setVolumeTransient(defaultVolumePercent());
      renderTrackVolumeMemory();
    });
  }
  if (defaultVolumeSlider) {
    defaultVolumeSlider.addEventListener('input', () => {
      endChristmasVolume();
      const pct = Math.max(0, Math.min(100, parseInt(defaultVolumeSlider.value, 10) || 0));
      if (typeof AudioProcessor !== 'undefined' && AudioProcessor.setDefaultVolume) AudioProcessor.setDefaultVolume(pct / 100);
      // 改預設值不等於解除靜音，保留目前這首的靜音與復原音量。
      const track = currentLoadedTrack();
      if (!isVolumeMuted() && !(track && typeof track.volume === 'number')) setVolumeTransient(pct);
      renderTrackVolumeMemory();
    });
  }
  renderTrackVolumeMemory();

  SocketClient.on('pitch:update', (semitones) => {
    if (typeof semitones !== 'number') return;
    currentPitchShift = semitones;
    if (dom.pitchSlider) dom.pitchSlider.value = semitones;
    if (dom.pitchValue) {
      const sign = semitones >= 0 ? '+' : '';
      dom.pitchValue.textContent = sign + semitones;
    }
    if (dom.pitchReset) dom.pitchReset.hidden = semitones === 0;
    applyPitchAndSpeed();
  });

  SocketClient.on('speed:update', (rate) => {
    if (typeof rate !== 'number') return;
    currentPlaybackRate = rate;
    if (dom.speedSlider) dom.speedSlider.value = rate;
    if (dom.speedValue) dom.speedValue.textContent = rate.toFixed(2) + 'x';
    applyPitchAndSpeed();
  });

  SocketClient.on('metronome:update', (enabled) => {
    if (dom.metronomeToggle) {
      dom.metronomeToggle.checked = !!enabled;
    }
  });

  // 只在 Windows 桌面版的獨佔監聽啟用期間使用。兩種播放方式沿用原本的
  // 時鐘與處理鏈，AudioContext 改送無聲裝置，讓 native 能獨佔實體耳機。
  function createExclusiveMusic() {
    const modules = new WeakMap();
    let session = null;

    async function tap(s, outputs, soundTouch) {
      const ctx = outputs[0]?.context;
      if (!ctx?.setSinkId || !ctx.audioWorklet || ctx.state === 'closed')
        throw Error(vx('analysis.unsupported', '目前的播放器不支援獨佔監聽，請使用一般監聽。'));

      let target = ctx;
      let sources = outputs;
      if (ctx.sampleRate !== 48000) {
        // 不改歌曲解碼、移調或歌詞時鐘。讓 Chromium 在 MediaStream 邊界轉換取樣率。
        if (!s.converter) {
          s.converter = new AudioContext({sampleRate:48000, sinkId:{type:'none'}});
          if (s.converter.sampleRate !== 48000 || s.converter.sinkId?.type !== 'none')
            throw Error(vx('analysis.conversion', '無法將聲嶼的音樂轉成 48 kHz，請使用一般監聽。'));
        }
        target = s.converter;
        const dest = ctx.createMediaStreamDestination();
        s.cleanup.push(() => {
          for (const output of outputs) { try { output.disconnect(dest); } catch (_) {} }
          for (const track of dest.stream.getTracks()) track.stop();
        });
        for (const output of outputs) output.connect(dest);
        sources = [target.createMediaStreamSource(dest.stream)];
      }

      if (!modules.has(target)) {
        const loaded = target.audioWorklet.addModule('/js/exclusive-music-worklet.js');
        modules.set(target, loaded);
        loaded.catch(() => modules.delete(target));
      }
      await modules.get(target);
      const node = new AudioWorkletNode(target, 'exclusive-music', {
        numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[2],
        channelCount:2, channelCountMode:'explicit',
      });
      s.cleanup.push(() => {
        node.port.onmessage = node.onprocessorerror = null;
        node.port.postMessage('stop');
        node.port.close();
        for (const src of sources) { try { src.disconnect(node); } catch (_) {} }
        node.disconnect();
      });
      const route = {ctx, last:0};
      s.routes.push(route);
      node.onprocessorerror = () => s.fault(vx('analysis.processor', '音樂處理中斷，請重新開啟監聽。'));
      node.port.onmessage = ({data}) => {
        route.last = performance.now();
        if (!s.live || !isPlaying || stActive() !== soundTouch) return;
        try { s.send(data); }
        catch (_) { s.fault(vx('analysis.send', '音樂無法送至監聽引擎，請重新開啟監聽。')); }
      };
      for (const src of sources) src.connect(node);
      node.connect(target.destination); // worklet 的輸出固定為零
    }

    function notifyPracticeSinkChange(ctx, wasNone) {
      if (ctx === stCtx && wasNone !== (ctx.sinkId?.type === 'none')) notifyPracticePlayback();
    }

    async function restore(s) {
      clearInterval(s.timer);
      s.live = false;
      for (const cleanup of s.cleanup.reverse()) { try { cleanup(); } catch (_) {} }
      if (s.converter) await s.converter.close().catch(() => {});
      let failed = false;
      for (const [ctx, previous] of s.sinks) {
        const wasNone = ctx.sinkId?.type === 'none';
        let restored = false;
        try { await ctx.setSinkId(previous); restored = true; }
        catch (_) {
          failed = true;
          try { await ctx.setSinkId(''); restored = true; } catch (_) {}
        }
        if (restored) notifyPracticeSinkChange(ctx, wasNone);
      }
      session = null;
      if (failed) throw Error(vx('analysis.restore', '無法恢復原本的音訊輸出，請確認裝置連線。'));
    }

    async function connect(s) {
      // 等待上一次雙路裝置切換結束，避免晚到的 setSinkId 覆蓋無聲裝置。
      const monitorWrite = stCtx && dualMonitorWrites.get(stCtx);
      if (monitorWrite) await waitForMonitorWrite(Promise.all([dualSinkApplyChain, monitorWrite.catch(() => {})]));
      else await dualSinkApplyChain;
      if (dualAudioModeEnabled || dualRoutingWired) throw Error(vx('analysis.disableDual', '請先關閉雙路輸出，再開啟獨佔監聽。'));
      if (!stInitChain()) throw Error(vx('analysis.output', '無法建立聲嶼音樂輸出，請使用一般監聽。'));
      initAudioProcessorOnce();
      await tap(s, [stGain], true);
      await tap(s, AudioProcessor.getMusicOutputs(), false);
      for (const {ctx} of s.routes) {
        if (s.sinks.has(ctx)) continue;
        const wasNone = ctx.sinkId?.type === 'none';
        s.sinks.set(ctx, ctx.sinkId || '');
        await ctx.setSinkId({type:'none'});
        if (ctx.sinkId?.type !== 'none') throw Error(vx('analysis.release', '播放器無法釋放耳機，請使用一般監聽。'));
        // Paused worklets need not publish a new playback position on a sink change.
        notifyPracticeSinkChange(ctx, wasNone);
        if (ctx.state === 'suspended') await ctx.resume();
      }
      if (s.converter?.state === 'suspended') await s.converter.resume();
      // 先確認兩條鏈都在產生資料，才允許原生引擎取得耳機。
      const deadline = performance.now() + 1500;
      while (s.routes.some(r => !r.last)) {
        if (s.cancelled || s.error || performance.now() >= deadline)
          throw Error(s.error || vx('analysis.start', '播放器無法啟動獨佔監聽，請使用一般監聽。'));
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      if (s.cancelled || s.error) throw Error(s.error || vx('analysis.cancel', '已取消獨佔監聽。'));
      s.live = true;
      s.timer = setInterval(() => {
        if (s.routes.some(({ctx,last}) => ctx.sinkId?.type !== 'none' ||
            ctx.state !== 'running' || performance.now() - last > 1500))
          s.fault(vx('analysis.lost', '音樂輸出中斷，請檢查裝置後重新開啟監聽。'));
      }, 500);
    }

    return {
      get active() { return !!session; },
      playbackFailed() { session?.fault(vx('analysis.playback', '聲嶼音樂播放失敗，請確認歌曲後重新開啟監聽。')); },
      async start(send, onFault) {
        if (session) throw Error(vx('analysis.active', '獨佔監聽已啟動或正在切換。'));
        const s = session = {
          send, routes:[], sinks:new Map(), cleanup:[],
          fault(message) {
            if (s.error || s.cancelled) return;
            s.error = message;
            if (s.live) {
              s.live = false;
              onFault(message);
            }
          },
        };
        s.opening = connect(s).catch(async err => {
          await restore(s);
          if (err.name === 'Error') throw err;
          throw Error(vx('analysis.switch', '播放器無法切換至獨佔監聽，請使用一般監聽。'));
        });
        await s.opening;
      },
      async stop() {
        const s = session;
        if (!s) return;
        s.cancelled = true;
        s.live = false;
        try { await s.opening; } catch (_) { return; } // 啟動失敗已回復
        if (!s.closing) s.closing = restore(s);
        await s.closing;
      },
    };
  }

  function vx(key, tw) {
    return window.I18n?.vocal?.(key, tw) ?? tw;
  }

  if (window.electronVocal) window.ExclusiveMusic = createExclusiveMusic();

  // 供其他模組（app.js 的 state:sync 等跨模組 dispatch）呼叫
  AppShared.playTrack = playTrack;
  AppShared.stopPlayback = stopPlayback;
  AppShared.updatePlayButton = updatePlayButton;
  AppShared.updateMiniPlayerInfo = updateMiniPlayerInfo;
  AppShared.updateOffsetDisplay = updateOffsetDisplay;
  AppShared.isPlaying = () => isPlaying;
  // 混音面板只量播放器送出的音樂，不額外接入原唱引導或重新綁定 <audio>。
  AppShared.readVocalBacking = () => {
    if (!isPlaying || !stActive() || isSeeking || isDualAudioClickTestRunning() ||
        stCtx?.state !== 'running' || !window.VocalAnalysis) return null;
    if (dualRoutingWired && (!dualStreamAudioEl || dualStreamAudioEl.paused || dualStreamAudioEl.muted)) return null;
    const peakDb = window.VocalAnalysis.readPeak(dualRoutingWired ? dualStreamGain : stGain);
    return { peakDb, separated: separationActive, track: loadedTrackEntryId };
  };
  AppShared.isLiveEntryPlaying = (entryId) => {
    // The queue cursor or the logical play flag alone may be ahead of the actual transport.
    if (typeof entryId !== 'string' || !entryId || entryId !== loadedQueueEntryId || !isPlaying
        || stPendingLoad || outputFault || AppShared.rendererRecoveryPending || window.PlayerMode?.isActive?.()) return false;
    if (stActive()) {
      const applied = SoundTouchEngine.getPlaybackSnapshot?.();
      return SoundTouchEngine.isPlaying?.() === true && applied?.valid === true && applied.playing === true
        && applied.audioContext?.state === 'running';
    }
    return audioPlayer.paused === false && !audioPlayer.ended && !audioPlayer.seeking && !audioPlayer.error
      && audioPlayer.readyState >= 3; // HAVE_FUTURE_DATA
  };
  AppShared.christmasCardPlayback = () => ({
    track: (state.playlist || [])[state.currentTrackIndex] || null, playing: isPlaying, adjustedMs: lastPlayTimeMs + currentOffsetMs,
  });
  AppShared.getPracticePlaybackSnapshot = getPracticePlaybackSnapshot;
  AppShared.subscribePracticePlayback = subscribePracticePlayback;
  AppShared.seekPracticeTo = seekPracticeTo;
  AppShared.subscribePracticePlaybackBoundary = subscribePracticePlaybackBoundary;
  AppShared.connectPracticeVocalTap = connectPracticeVocalTap;
  // 練唱分頁的 Key／變速：走直播頁同一條滑桿與存檔路徑，不另開第二套
  AppShared.stepPitch = (delta) => stepControl(dom.pitchSlider, delta);
  AppShared.stepSpeed = (delta) => stepControl(dom.speedSlider, delta);
  AppShared.getPitchShift = () => currentPitchShift;
  AppShared.getPlaybackRate = () => currentPlaybackRate;
  AppShared.isPracticeVocalAvailable = () => !!(separationActive && vocalsTap);
  AppShared.applyPitchAndSpeed = applyPitchAndSpeed;
  AppShared.reapplyTrackLoudness = reapplyTrackLoudness;
  AppShared.advanceTrack = advanceTrack;
  AppShared.seekBy = seekBy;
  // 歌詞時間軸編輯器的「邊聽邊敲」要讀按鍵當下的真實播放位置：state.lastPlayTimeMs 是 timeupdate（約 250ms）
  // 或 SoundTouch 回呼（60ms）才更新一次，不夠準。這裡直接讀播放器：SoundTouch 走 worklet 回報位置＋
  // AudioContext 時鐘推算（毫秒級），一般 <audio> 讀 currentTime。單位：原曲毫秒（未加歌詞偏移）。
  // 觀眾那一路目前實際延後多少（毫秒）。只有雙路真的接上，且同步偏移為負值或正在對齊修音時才大於 0；
  // 讀節點的實際值，不讀設定；單路、退回單路，或改用不經過這些節點的一般播放器時都是 0。
  AppShared.getStreamDelayMs = () =>
    (stActive() && dualRoutingWired && dualStreamDelay ? Math.max(0, dualStreamDelay.delayTime.value + dualBackingMix.seconds) * 1000 : 0);
  AppShared.getPlaybackPositionMs = () => {
    const sec = stActive()
      ? (SoundTouchEngine.getProjectedTime ? SoundTouchEngine.getProjectedTime() : SoundTouchEngine.getTime())
      : audioPlayer.currentTime;
    return (Number(sec) || 0) * 1000;
  };
  // 跳到原曲的某一秒（跟拖進度條同一條路：OBS／遙控一起跟上）。還沒載入完成時先記住位置。
  AppShared.getLoadedDurationMs = loadedDurationMs;
  AppShared.seekToSeconds = (seconds) => {
    const target = Math.max(0, Number(seconds) || 0);
    const dur = stActive() ? SoundTouchEngine.getDuration() : audioPlayer.duration;
    if (!dur || !Number.isFinite(dur)) { seekLoadedTrack(target); return false; }
    const ratio = Math.min(1, target / dur);
    previewSeekUI(ratio);
    applySeek(ratio, true);
    lastPlayTimeMs = ratio * dur * 1000;
    return true;
  };
  AppShared.requestPlayback = requestPlayback;
  AppShared.cancelOutroPauseFinish = cancelOutroPauseFinish;
  AppShared.cancelAudioErrorSkip = () => {
    AppShared.desktopMissingAudioOwner.clear();
    setAudioErrorSkipIntent(false);
  };
  AppShared.adjustVolume = adjustVolume;
  AppShared.toggleMute = toggleMute;
  AppShared.restorePlaybackState = restorePlaybackState;
  AppShared.setDualAudioMode = setDualAudioMode;
  AppShared.setDualAudioDevices = setDualAudioDevices;
  AppShared.rememberAudioOutputLabels = rememberAudioOutputLabels;
  AppShared.setDualAudioSyncOffset = setDualAudioSyncOffset;
  AppShared.setAudienceBackingDelay = setAudienceBackingDelay;
  AppShared.setAudienceVocalFocus = setAudienceVocalFocus;
  AppShared.setDualAudioHeadphoneVolume = setDualAudioHeadphoneVolume;
  AppShared.setDualAudioStreamVolume = setDualAudioStreamVolume;
  AppShared.getDualAudioState = getDualAudioState;
  AppShared.getAudioDiagnosticsSnapshot = getAudioDiagnosticsSnapshot;
  AppShared.startDualAudioClickTest = () => {
    // A wired graph doesn't prove both selected desktop outputs accepted it.
    // Only gate a new request; preparing devices must never auto-start calibration.
    if (desktopRouting && !isDualAudioClickTestRunning()
      && (!dualAudioModeEnabled || dualSinkReadyPromise || routeFailure
        || dualSinkAppliedKey !== dualSinkKey() || !currentSinksMatch() || dualStreamAudioEl?.paused !== false)) return false;
    return startDualAudioClickTest();
  };
  AppShared.stopDualAudioClickTest = stopDualAudioClickTest;
  AppShared.isDualAudioClickTestRunning = isDualAudioClickTestRunning;
})();
