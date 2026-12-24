'use strict';
// Only the locally opened desktop panel owns audio, PIN and track lookup.
(() => {
  const shell = window.ElitesandShell;
  const supported = !!(shell?.liveStageSupported && shell.liveStage);
  let wantPreview = false;
  let state = { supported, preview: null, phase: 'idle', active: false, title: '', message: '' };
  const listeners = new Set();
  const getState = () => ({ ...state, preview: state.preview && { ...state.preview } });
  function update(changes) {
    state = { ...state, ...changes };
    for (const fn of listeners) {
      try { fn(getState()); } catch (e) { console.warn('Live Stage', e.message); }
    }
    return getState();
  }
  let running = false, tick, sectionPoll, pending, query, unsubscribe, version, ended;
  let key, offset, lastS2T = null, revision = 0, seq = 0;
  const id = track => track && JSON.stringify([track.id, track.entryId]);
  const current = () => window.VKState?.getCurrentTrack?.() || null;
  const sanitizeSections = (raw) => (Array.isArray(raw)
    ? raw
      .map(s => ({ start: Number(s?.start), end: Number(s?.end), label: String(s?.label || '').trim() }))
      .filter(s => Number.isFinite(s.start) && Number.isFinite(s.end) && s.start >= 0 && s.end > s.start && s.label)
      .slice(0, 500)
    : []);
  const send = packet => { if (running) shell.sendStageClock(packet); };
  function syncPreview() {
    const visible = wantPreview && !document.hidden;
    const locale = window.I18n?.current?.();
    send({ type: 'preview', visible, ...(locale ? { locale } : {}) });
    if (!visible && state.preview?.image) update({ preview: { ...state.preview, image: '' } });
  }
  function setPreviewVisible(on) {
    if (wantPreview === (on === true)) return;
    wantPreview = on === true;
    syncPreview();
  }
  function stopClock() {
    running = false;
    revision++;
    unsubscribe?.();
    unsubscribe = undefined;
    clearInterval(tick);
    clearInterval(sectionPoll);
    clearTimeout(pending);
    query?.abort();
    sectionPoll = query = version = key = ended = pending = null;
  }
  let sectionDownloadError = '';
  const getPinAuth = () => (typeof PinAuth !== 'undefined' ? PinAuth : window.PinAuth);
  function stopSectionPoll() {
    if (sectionPoll) { clearInterval(sectionPoll); sectionPoll = null; }
  }
  async function syncSectionsStatus(override = null) {
    const auth = getPinAuth();
    if (!running || typeof auth?.fetchWithPin !== 'function') return;
    try {
      const res = await auth.fetchWithPin('/api/section-analysis/runtime-status', { cache: 'no-store' });
      if (!res.ok || !running) return;
      const data = await res.json();
      const track = current();
      const downloading = !!data.active;
      const available = !!data.available;
      if (available || downloading) sectionDownloadError = '';
      const percent = Number.isFinite(Number(data.overallPercent)) ? Math.max(0, Math.min(100, Math.round(Number(data.overallPercent)))) : 0;
      const stage = String(data.stage || '').slice(0, 40);
      const message = String(override?.message ?? (data.error || sectionDownloadError || '')).slice(0, 160);
      const sectionCount = Number.isInteger(override?.sectionCount)
        ? override.sectionCount
        : (Array.isArray(track?.sections) && track.sections.length ? track.sections.length : (Number(track?.sectionCount) || 0));
      const trackAnalyzed = typeof override?.trackAnalyzed === 'boolean'
        ? override.trackAnalyzed
        : (track?.sectionsStatus === 'done' || sectionCount > 0);
      const trackProcessing = typeof override?.trackProcessing === 'boolean'
        ? override.trackProcessing
        : track?.sectionsStatus === 'processing';
      send({ type: 'sections-status', available, downloading, percent, stage, message, trackAnalyzed, trackProcessing, sectionCount });
      if (downloading && !sectionPoll) sectionPoll = setInterval(syncSectionsStatus, 1500);
      else if (!downloading) stopSectionPoll();
    } catch {}
  }
  function progress() {
    if (!running || pending) return;
    const track = current();
    if (key !== id(track)) return schedule();
    if (!track || !version || !window.AppShared?.getPlaybackPositionMs) return;
    if (offset !== AppShared.state.currentOffsetMs) return schedule();
    send({ type: 'clock', version, playing: !!AppShared.isPlaying(), sentAt: Date.now(),
      time: Math.max(0, AppShared.getPlaybackPositionMs() / 1000), rate: AppShared.getPlaybackRate() || 1 });
  }
  async function load() {
    if (!running) return;
    pending = null;
    const n = ++revision;
    query?.abort();
    const track = current();
    key = id(track);
    version = null;
    offset = window.AppShared?.state?.currentOffsetMs;
    const title = String(track?.title || '');
    update({ phase: 'waiting', title, message: track ? '讀取歌曲節拍中' : '等待選歌' });
    send({ type: 'wait', idle: !track });
    if (!track) return;
    query = new AbortController();
    try {
      const res = await PinAuth.fetchWithPin('/beatmap/' + encodeURIComponent(track.id), { signal: query.signal });
      if (!res.ok) throw Error('beatmap');
      const data = await res.json();
      if (!running || n !== revision || key !== id(current())) return;
      const { bpm, beats, energy, energyRate } = data;
      if (!data.ok || !energy?.length || !energyRate) throw Error('beatmap');
      const duration = Number(track.duration) || energy.length / energyRate;
      if (duration < 2 || duration > 86400 || energy.length > 1500000) throw Error('duration');
      const lines = track.parsedLyrics?.length ? track.parsedLyrics : SharedUtils.parseLrcLyrics(track.lyrics || '');
      const s2t = window.AppShared?.lyricS2T;
      const useS2T = !!s2t?.enabled?.();
      lastS2T = useS2T;
      if (useS2T) {
        try { await s2t.ensure(); } catch {}
        if (!running || n !== revision || key !== id(current())) return;
      }
      const toDisplay = (str, lineText) => (useS2T && s2t?.convert ? s2t.convert(str, lineText, lines) : str);
      const displayTitle = toDisplay(title, null);
      const shift = Number(offset) || 0;
      const lyrics = lines.map(line => {
        const rawText = String(line.text || '');
        return {
          time: Number(line.time ?? line.ms) - shift,
          duration: line.duration || line.d || 0,
          text: toDisplay(rawText, null),
          words: (line.words || []).map(({ text, start, duration }) => ({
            text: toDisplay(String(text || ''), rawText), start, duration,
          })),
        };
      }).filter(l => l.text && l.time < duration * 1000 - 150);
      // The planner keeps the first usable zero-time cue. A real start at zero
      // takes precedence over expired rows that only become zero when clipped.
      if (shift > 0 && lyrics.some(l => l.time < 0) && lyrics.some(l => l.time === 0)) {
        const openings = lyrics.filter(l => l.time <= 0);
        openings.sort((a, b) => Number(b.time === 0) - Number(a.time === 0));
        let next = 0;
        for (let i = 0; i < lyrics.length; i++) if (lyrics[i].time <= 0) lyrics[i] = openings[next++];
      }
      for (const line of lyrics) line.time = Math.max(0, line.time);
      const sections = sanitizeSections(track.sections);
      version = Date.now() + '-' + n;
      send({ type: 'track', version, explicitEnded: true, source: {
        meta: { id: track.id, title: displayTitle, artist: String(track.artist || ''), duration },
        beatmap: { duration, bpm, beats, energy, energyRate }, lyrics,
        ...(sections.length ? { sections } : {}),
      } });
      progress();
      void syncSectionsStatus();
      update({ phase: 'syncing', title, message: '' });
    } catch (err) {
      if (!running || err.name === 'AbortError' || n !== revision) return;
      version = null;
      send({ type: 'wait', idle: true, failed: true });
      update({ phase: 'error', message: '無法讀取節拍，請確認音檔或切換歌曲。主控台仍可播放。' });
    }
  }
  function schedule() {
    if (!running) return;
    revision++;
    query?.abort();
    clearTimeout(pending);
    pending = setTimeout(load, 120);
  }
  function sync(next) {
    if (!next) return getState();
    if (next.phase === 'waiting') {
      if (!running) {
        running = true;
        syncPreview();
        update({ active: true, phase: 'waiting', message: '' });
        unsubscribe = window.AppShared?.subscribePracticePlaybackBoundary?.(snapshot => {
          if (version && snapshot.boundary === 'ended' && snapshot.wasPlaying) {
            ended = version;
            queueMicrotask(() => { ended = null; });
          }
        });
        tick = setInterval(progress, 33);
        void syncSectionsStatus();
        load();
      } else if (state.phase === 'error') load();
      return getState();
    }
    stopClock();
    return update({ ...next, title: '', preview: null });
  }
  async function invoke(action) {
    if (!supported) return getState();
    const request = ++seq;
    try {
      const data = await shell.liveStage(action);
      if (seq !== request) return getState();
      if (!data) return update({ message: '請直接點選導播台按鈕。' });
      return sync(data);
    } catch {
      if (seq === request) update({ message: '無法連線至桌面程式。', phase: 'error' });
      return getState();
    }
  }
  window.LiveStageApp = Object.freeze({
    getState, setPreviewVisible, open: () => invoke('open'), close: () => invoke('close'),
    subscribe(fn) { listeners.add(fn); fn(getState()); return () => listeners.delete(fn); },
  });
  if (!supported) return;
  // The desk can request an action, but only the existing local player
  // changes state. The clock travels back along the normal playback path.
  function transport({ request, action, seconds, version: requestedVersion }) {
    const reply = (ok, error = '') => send({ type: 'transport-result', request, action, ok, error });
    try {
      if (action === 'download-sections') {
        const auth = getPinAuth();
        if (typeof auth?.fetchWithPin !== 'function') return reply(false, '主控台尚未就緒。');
        (async () => {
          try {
            const pre = await auth.fetchWithPin('/api/ai-storage/preflight?component=section', { cache: 'no-store' });
            if (pre.ok) {
              const info = await pre.json().catch(() => null);
              if (info?.low) return reply(false, 'AI 元件存放位置的磁碟空間不足，請先調整位置或清理空間。');
              if (info?.mode === 'unsafe-configured') return reply(false, 'AI 元件存放位置目前無法寫入，請到主程式「設定」檢查。');
            }
          } catch {}
          sectionDownloadError = '';
          // The server holds /runtime/download open until the full 2.7 GB install finishes.
          // Reply immediately so the 4s transport timeout never trips, and stream progress via runtime-status polling.
          reply(true);
          if (!sectionPoll) sectionPoll = setInterval(syncSectionsStatus, 1200);
          void syncSectionsStatus();
          auth.fetchWithPin('/api/section-analysis/runtime/download', { method: 'POST' })
            .then(async res => {
              const data = await res.json().catch(() => ({}));
              if (!res.ok && res.status !== 409) {
                sectionDownloadError = String(data.reason || data.error || '下載段落分析元件失敗。').slice(0, 160);
              }
            })
            .catch(() => { sectionDownloadError = '無法連線主控台下載段落分析元件。'; })
            .finally(() => { void syncSectionsStatus(); });
        })();
        return;
      }
      if (action === 'analyze-sections') {
        const track = current();
        const auth = getPinAuth();
        if (!track?.id || typeof auth?.fetchWithPin !== 'function') return reply(false, '請先在主控台選擇一首歌曲。');
        auth.fetchWithPin('/api/library/' + encodeURIComponent(track.id) + '/analyze-sections', { method: 'POST' })
          .then(async res => {
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
              reply(true);
              void syncSectionsStatus({ trackProcessing: true });
            } else {
              reply(false, String(data.error || '無法開始分析這首歌的段落。').slice(0, 160));
            }
          })
          .catch(() => reply(false, '無法連線主控台執行段落分析。'));
        return;
      }
      if (action === 'select' || (action === 'play' && !current())) {
        action = 'select';
        const library = document.querySelector('.nav-item[data-nav="library"]');
        if (!library || library.hidden || library.disabled) return reply(false, '無法開啟歌曲庫，請回主控台選歌。');
        library.click();
        return reply(true);
      }
      if (action === 'seek') {
        if (!version || version !== requestedVersion || pending || !current() || key !== id(current()) ||
            ended === version || !Number.isFinite(seconds) || seconds < 0 || seconds > 86400 ||
            !window.AppShared?.seekToSeconds) return reply(false, '主控台尚未就緒。');
        if (window.PlayerMode?.isActive?.()) return reply(false, '請先回到直播模式。');
        const duration = AppShared.getLoadedDurationMs() / 1000;
        if (!Number.isFinite(duration) || duration <= 0) return reply(false, '主控台尚未就緒。');
        // Avoid the physical end event when releasing on the right edge.
        const target = Math.min(seconds, Math.max(0,duration-.25));
        if (!AppShared.seekToSeconds(target)) return reply(false, '主控台尚未就緒。');
        progress();
        return reply(true);
      }
      if (!['play', 'pause'].includes(action) || !window.AppShared?.requestPlayback)
        return reply(false, '主控台尚未就緒。');
      if (action === 'play' && window.PlayerMode?.isActive?.()) return reply(false, '請先回到直播模式。');
      const play = action === 'play';
      if (AppShared.isPlaying() !== play) AppShared.requestPlayback(play, { localPlay: true });
      if (AppShared.isPlaying() !== play) return reply(false, '主控台無法播放，請檢查歌曲及音訊設定。');
      progress();
      reply(true);
    } catch { reply(false, '請回主控台確認播放狀態。'); }
  }
  // 匿名統計（EULA §7.9(a)(b)(d)(m)）：桌面程式只給成敗、固定代碼與舞台代號
  function recordUsage({ ok, code, incident }) {
    const usage = window.UsageFeatures;
    if (incident) return usage?.incident(incident);
    if (ok) usage?.report('live_stage');
    usage?.outcome('stage', ok === true, code);
  }
  function recordStageShown({ scene, output }) {
    if (!version || !window.AppShared?.isPlaying?.()) return;
    if (scene) window.UsageFeatures?.scene(scene);
    if (output) window.UsageFeatures?.report('live_stage_output');
  }
  const off = shell.onLiveStageStatus(next => {
    if (next?.type === 'usage') return recordUsage(next);
    if (next?.type === 'transport') {
      if (running) transport(next);
      return;
    }
    if (next?.type === 'preview') {
      if (running && next.preview) recordStageShown(next.preview);
      if (running && next.preview) update({ preview: { ...next.preview, image: wantPreview && !document.hidden ? next.preview.image : '' } });
      return;
    }
    seq++;
    sync(next);
  });
  document.addEventListener?.('visibilitychange', syncPreview);
  window.addEventListener?.('i18n:change', syncPreview);
  window.addEventListener('pagehide', () => { setPreviewVisible(false); stopClock(); off(); }, { once: true });
  window.addEventListener('track:loaded', schedule);
  window.addEventListener('track:unloaded', () => {
    if (version && ended === version) send({ type: 'ended', version });
    ended = null;
    schedule();
  });
  const socketClient = typeof SocketClient !== 'undefined' ? SocketClient : window.SocketClient;
  socketClient?.on('lyrics:updated', msg => {
    if (running && msg?.trackId === current()?.id) schedule();
  });
  socketClient?.on('lyric-settings:update', settings => {
    if (!running || typeof settings?.convertTraditional !== 'boolean') return;
    if (lastS2T !== settings.convertTraditional && current()) schedule();
  });
  socketClient?.on('sections:progress', msg => {
    if (!running || msg?.trackId !== current()?.id) return;
    if (msg.stage === 'done') {
      const sections = sanitizeSections(msg.sections || current()?.sections);
      const count = sections.length || undefined;
      void syncSectionsStatus({ trackProcessing: false, trackAnalyzed: true, sectionCount: count, message: '' });
      if (version && sections.length) {
        send({ type: 'sections-update', version, sections });
      } else if (!version) {
        schedule();
      }
    } else if (msg.stage === 'error') {
      void syncSectionsStatus({ trackProcessing: false, message: msg.errorMessage || '段落分析失敗。' });
    } else if (msg.stage === 'cancelled') {
      void syncSectionsStatus({ trackProcessing: false, message: '' });
    } else {
      void syncSectionsStatus({ trackProcessing: true, message: '' });
    }
  });
  if (document.readyState === 'complete') invoke('state');
  else window.addEventListener('load', () => invoke('state'), { once: true });
})();
