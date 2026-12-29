/**
 * 播放控制 socket 事件
 *
 * 涵蓋：播放/暫停/seek/上下首、歌詞同步管線（line/word/sync/romanized 純轉播）、
 * 動畫風格與微調、顯示模式（拼音/諧音）、緊急隱藏、變調變速、前奏倒數、音訊錯誤轉播。
 */

const { createLogger } = require('../../utils/logger');
const { emitToAccessRooms, emitToControlClients } = require('../../utils/socket-broadcast');
const libraryStore = require('../../services/library-store');
const { addRomanization, needsRomanization, needsFurigana } = require('../../services/romanizer');
const { sanitizeTrack, sanitizeJsonObject, lrcDefaultOffset } = require('../../utils/track-schema');
const usageTelemetry = require('../../services/usage-telemetry');
const { setEmergencyHide } = require('../emergency-hide');
// 每首記憶與外觀設定共用伺服器當下可選的模板，包含啟動後安裝的客製模板。
const { TEMPLATE_IDS: LYRIC_TEMPLATES } = require('../../../public/js/lyric-template-defaults');
// 文字PV「換一組演出」的變化號上限（跟 server/state/app-state.js 的 JIZURA_SALT_MAX 一致；測試會比對）
const JIZURA_SALT_MAX = 999;
const PlaybackSequence = require('../../../public/js/playback-sequence');

const log = createLogger('Socket');

// 自然唱完和撤銷誤播共用卸載流程。已唱進度由呼叫端先處理，最後再一併同步、保存。
function stopLiveTrack(io, ctx, reason) {
  const { playState } = ctx;
  ctx.onChristmasPlaybackChange?.();
  playState.currentTrack = null;
  playState.currentTrackStarted = false;
  playState.isPlaying = false;
  playState.currentTime = 0;
  log.info(reason === 'marked-unplayed' ? '標記為未唱，清空目前歌曲' : '播放清單播畢，清空目前歌曲');
  ctx.overlayShow?.onTrackChanged();
  ctx.overlayShow?.setSongState?.(false, 'end');
  io.emit('play:stop', {
    reason,
    lastPlayedEntryId: playState.lastPlayedEntryId || null,
    playedEntryIds: playState.playedEntryIds instanceof Set ? [...playState.playedEntryIds] : [],
  });
}

/**
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 * @param {ReturnType<import('../../state/app-state').createAppState>} ctx
 */
function registerPlaybackHandlers(io, socket, ctx) {
  const {
    playState, trackOffsets, trackPitch, trackSpeed, trackVolume = new Map(), trackTemplate = new Map(), trackJizuraSalt = new Map(), manualLyricsCache,
    persistState, emitSetlist, recordSessionSong, broadcastState, getEffectiveLyrics,
    markTrackPlayed, redactTrackForReadOnly = (track) => track,
  } = ctx;

  // 直播暫停和背景補拼音可能晚於切換播放模式。此時 OBS 只跟播放器走。
  function emitLiveEvent(event, data) {
    if (ctx.isReadOnlyProjected?.()) emitToControlClients(io, event, data);
    else io.emit(event, data);
  }

  // 同一首可能點過好幾次。新面板帶列 id，舊版仍可只帶歌曲 id 或數字。
  function targetsCurrentTrack(data) {
    const current = playState.currentTrack;
    return (!data?.trackId || data.trackId === current?.id)
      && (!data?.entryId || data.entryId === current?.entryId);
  }

  socket.on('play:track', (track) => {
    if (playState.rendererRecoveryPending) return;
    // 驗證 track 必須有 id 和 title
    if (!track || typeof track !== 'object') {
      log.warn(`play:track 收到無效的 track 物件: ${socket.id}`);
      return;
    }
    if (!track.id || typeof track.id !== 'string') {
      log.warn(`play:track 缺少有效的 track.id: ${socket.id}`);
      return;
    }
    if (!track.title || typeof track.title !== 'string') {
      log.warn(`play:track 缺少有效的 track.title: ${socket.id}`);
      return;
    }

    const attempt = socket.clientType === 'controller' && Number.isSafeInteger(track.desktopMissingAudioAttempt)
      && track.desktopMissingAudioAttempt > 0 ? track.desktopMissingAudioAttempt : null;
    const requestedTrack = sanitizeTrack(track);
    if (!requestedTrack) {
      log.warn(`play:track schema 驗證失敗: ${socket.id}`);
      return;
    }
    // 控制端只持有非目前歌曲的清單摘要。以伺服器的清單原件作為播放來源，
    // 才不會在選歌時把 lyrics／parsedLyrics 從 OBS 播放流程中遺失。
    // 優先用 entryId 找：同一首歌在清單裡出現兩次以上時，只用歌曲 id 找會永遠命中
    // 第一個相符的那一列，播到後面重複的那首時畫面卻顯示成在播第一首。
    const storedTrack = requestedTrack.entryId
      ? playState?.playlist?.find((item) => item && item.entryId === requestedTrack.entryId)
      : playState?.playlist?.find((item) => item && item.id === requestedTrack.id);
    track = storedTrack ? { ...storedTrack, autoplay: requestedTrack.autoplay } : requestedTrack;
    const trackId = track.id;
    // autoplay：面板「真的要播」=true；「載入待命/自動切歌待命」=false。
    // 待命時只載入歌曲（讓顯示端載歌詞），不算開始唱、也不記入已唱歌單。
    const autoplay = track.autoplay !== false;

    // 在改動目前歌曲／播放狀態前先確認檔案仍存在。這可攔住清理、搬移 Portable
    // 或匯入舊清單後留下的失效路徑，避免 UI/OBS 先切歌才在 <audio> 端報 404。
    if (!track.filename || !libraryStore.audioExists(track.filename)) {
      const canDownloadAgain = !!track.url;
      usageTelemetry.recordIncident('media_missing');
      socket.emit('audio:error', {
        code: 'AUDIO_FILE_MISSING',
        trackId,
        ...(attempt && track.entryId ? { desktopMissingAudioAttempt: attempt, entryId: track.entryId } : {}),
        title: track.title,
        retryable: canDownloadAgain,
        url: canDownloadAgain ? track.url : null,
        message: canDownloadAgain
          ? `找不到「${track.title}」的音檔，請重新下載後再播放。`
          : `找不到「${track.title}」的音檔，且沒有可重新下載的來源。`,
      });
      // 手機遙控器／跟唱視圖點到遺失的歌：它們沒有匯入佇列，請桌面面板接手補回（鐵則 12：下載只走面板）。
      if (socket.clientType === 'remote' || socket.clientType === 'prompter') {
        emitToControlClients(io, 'audio:recovery-requested', { trackId, entryId: track.entryId || null, autoplay });
      }
      return;
    }

    // 載入手動歌詞（如果有）
    const manualLyrics = getEffectiveLyrics(trackId);
    if (manualLyrics) {
      track.lyrics = manualLyrics.lyrics;
      track.lyricsType = manualLyrics.lyricsType;
      track.parsedLyrics = manualLyrics.parsedLyrics;
    } else if (storedTrack) {
      const recovered = ctx.recoverUnreadableRestoredLyrics?.(storedTrack);
      if (recovered) {
        Object.assign(storedTrack, recovered);
        Object.assign(track, recovered);
      }
    }

    // 套用該首記憶的 offset / 變調 / 變速（每首獨立，切歌自動回該首的設定）
    if (!trackOffsets.has(trackId) && lrcDefaultOffset(track)) trackOffsets.set(trackId, lrcDefaultOffset(track));
    const offset = trackOffsets.get(trackId) || 0;
    const savedPitch = trackPitch.has(trackId) ? trackPitch.get(trackId) : 0;
    const savedSpeed = trackSpeed.has(trackId) ? trackSpeed.get(trackId) : 1.0;
    const savedVolume = trackVolume.has(trackId) ? trackVolume.get(trackId) : null;
    const savedTemplate = trackTemplate.has(trackId) ? trackTemplate.get(trackId) : null;
    track.pitchShift = savedPitch;
    track.volume = savedVolume;
    track.lyricTemplate = savedTemplate;
    track.jizuraSalt = trackJizuraSalt.get(trackId) || 0;
    track.playbackRate = savedSpeed;
    ctx.onChristmasPlaybackChange?.();
    playState.currentTrack = track;
    playState.isPlaying = autoplay;
    playState.currentTrackStarted = autoplay;
    playState.currentTime = 0;
    playState.currentOffset = offset;
    playState.pitchShift = savedPitch;
    playState.playbackRate = savedSpeed;
    const wasHidden = playState.emergencyHide;
    playState.emergencyHide = false;
    playState.lastStateUpdateTimestamp = Date.now();
    if (autoplay && typeof markTrackPlayed === 'function') markTrackPlayed(track);
    // 收掉舊明信片會立刻接續下一場；先把新歌應暫緩的演出退回等待，再換卡。
    ctx.overlayShow?.setSongState?.(autoplay, 'end'); // 換到待命（沒自動播）當作唱完
    ctx.overlayShow?.onTrackChanged();
    if (autoplay) ctx.overlayShow?.onTrackPlaying(track);

    log.info(`播放歌曲: ${track.title} (id: ${trackId}, offset: ${offset}ms, pitch: ${savedPitch}, speed: ${savedSpeed}x)`);

    // 媒體庫：記錄一次播放 + 累加播放次數（連同歌詞/檔名/變調一起存）
    try { libraryStore.recordPlay(track); } catch (e) { /* 不影響播放 */ }

    // 調性在背景分析：載入就排，僅仍在直播準備／播放的歌曲可優先，切走不取消舊分析。
    ctx.onTrackPlayback?.(trackId, () => !ctx.playerMode?.isActive?.() && playState.currentTrack?.id === trackId);

    const playTrackPayload = {
      ...track,
      offset,
      pitchShift: savedPitch,
      playbackRate: savedSpeed,
      volume: savedVolume,
      lyricTemplate: savedTemplate,
      jizuraSalt: track.jizuraSalt,
      manualLyrics: !!manualLyricsCache.has(trackId),
      // 面板據此判斷這是不是自己剛送出的回音（io.emit 會連寄件者自己也收到一份），
      // 不落地進 playState，純粹給面板的 play:track 監聽器做來源判斷用。
      _originSocketId: socket.id,
      // 面板只該聽從「非面板」來源（遙控器）的指令；万一使用者不小心開了兩個面板分頁，
      // 兩邊都是 clientType='controller'，若面板也對其他面板的廣播做出反應，
      // 會形成互相驅動對方換歌→再廣播→對方又反應的無窮迴圈。
      _originClientType: socket.clientType,
    };
    emitToAccessRooms(io, 'play:track', playTrackPayload, redactTrackForReadOnly(playTrackPayload));
    // 廣播該首記憶的變調/變速，讓面板與顯示端套用（每首切換時自動還原）
    io.emit('pitch:update', savedPitch);
    io.emit('speed:update', savedSpeed);
    // 載入新歌會解除緊急隱藏：等新歌送出後才通知，畫面不會閃出上一首。
    if (wasHidden) setEmergencyHide(ctx, io, false);
    broadcastState();

    // 切歌只發一次完整歌單：先記入已唱，再一起同步「現在／未唱」。待命時先不記。
    if (autoplay) recordSessionSong({ deferSync: true });
    emitSetlist();
    persistState();

    // ─── 嚴重 bug 修正：播放時補做羅馬化 ───
    // 面板握有的 track.parsedLyrics 可能是「羅馬化完成前」的副本（匯入當下非同步羅馬化
    // 還沒跑完／或那時這首不是當前歌），於是顯示端拿到沒有 phonetic/xieyin 的歌詞 →
    // 逐句歌詞的拼音/諧音「不顯示」。這裡在每次播放時，若歌詞缺羅馬化就即時補做並廣播，
    // 確保拼音/諧音一定會出現（逐字 KRC 也以整句羅馬化）。
    try {
      const pl = track.parsedLyrics;
      if (Array.isArray(pl) && pl.length > 0 && needsRomanization(pl)) {
        const missingRomanization = !pl.some(l => l && (l.phonetic || l.xieyin));
        if (missingRomanization || needsFurigana(pl)) {
          // 羅馬化期間使用者可能換了歌詞（歌詞選擇器／手動貼上／歌曲庫逐字升級）。
          // 那時這份 pl 已經不是這首的歌詞：不可推播給顯示端，更不可把舊歌詞寫回歌曲庫
          // （會蓋掉剛選好的新歌詞）。用「歌詞的擁有者是否仍握著同一份 pl」判斷。
          const manualAtStart = getEffectiveLyrics(trackId);
          const lyricsOwner = manualAtStart || storedTrack || null;
          const isStale = () => getEffectiveLyrics(trackId) !== manualAtStart
            || (lyricsOwner && lyricsOwner.parsedLyrics !== pl);
          addRomanization(pl).then((romanized) => {
            if (isStale()) {
              log.info(`播放時補羅馬化結果已過期（期間換了歌詞），略過: ${track.title}`);
              return;
            }
            for (let i = 0; i < pl.length; i++) {
              if (!romanized[i]) continue;
              pl[i].phonetic = romanized[i].phonetic;
              // 補振假名期間可能有人在提詞器改了這行；手動清空也算，不能被舊結果蓋回。
              if (pl[i].xieyinManual !== true) pl[i].xieyin = romanized[i].xieyin;
              pl[i].furigana = romanized[i].furigana;
              if (pl[i].words && romanized[i].words) {
                for (let j = 0; j < pl[i].words.length && j < romanized[i].words.length; j++) {
                  if (romanized[i].words[j]) {
                    pl[i].words[j].phonetic = romanized[i].words[j].phonetic;
                    pl[i].words[j].xieyin = romanized[i].words[j].xieyin;
                  }
                }
              }
            }
            // 只在仍是當前歌時推播，避免快速切歌時把舊歌詞蓋上去
            if (playState.currentTrack && playState.currentTrack.id === trackId) {
              emitLiveEvent('lyrics:romanized', { parsedLyrics: pl, type: track.lyricsType || 'lrc', query: track.title });
              log.info(`播放時補羅馬化完成並推播: ${track.title}`);
            }
            // 把已羅馬化的歌詞存回媒體庫，之後拉回來即時還原、不必再羅馬化
            try { libraryStore.updateMeta(trackId, { lyrics: track.lyrics, lyricsType: track.lyricsType || 'lrc', parsedLyrics: pl }); } catch (e) { /* 靜默 */ }
          }).catch((e) => log.warn(`播放時補羅馬化失敗: ${e.message}`));
        }
      }
    } catch (e) { /* 不影響播放 */ }
  });

  socket.on('play:toggle', (val) => {
    if (playState.rendererRecoveryPending && val !== false) return;
    // 有給明確布林值就採用（用於「載入待命=暫停」同步），否則切換
    playState.isPlaying = (typeof val === 'boolean') ? val : !playState.isPlaying;
    if (playState.isPlaying && playState.currentTrack) {
      playState.currentTrackStarted = true;
      ctx.onTrackPlayback?.(playState.currentTrack.id);
      if (typeof markTrackPlayed === 'function') markTrackPlayed(playState.currentTrack);
    }
    playState.lastStateUpdateTimestamp = Date.now();
    log.info(`播放切換: ${playState.isPlaying ? '播放' : '暫停'}`);
    // 標來源同 play:track：面板不該對「另一個面板分頁」的廣播有反應，
    // 否則兩個面板本地播放狀態一旦不同步，會無窮迴圈互送 play:toggle。
    emitLiveEvent('play:toggle', {
      playing: playState.isPlaying,
      _originSocketId: socket.id,
      _originClientType: socket.clientType,
    });
    // 從待命「開始播放」這一刻才算唱這首 → 記入已唱歌單（去重避免暫停/續播重覆記錄）。
    if (playState.isPlaying) recordSessionSong({ deferSync: true });
    if (playState.isPlaying && playState.currentTrack) ctx.overlayShow?.onTrackPlaying(playState.currentTrack);
    ctx.overlayShow?.setSongState?.(playState.isPlaying && !!playState.currentTrack, 'pause');
    emitSetlist(); // 現在/未唱狀態（playing 旗標）同步
    broadcastState();
    // 只在歌曲狀態真的改變時保存「目前是哪一首／是否已開始」，不保存播放秒數。
    persistState();
  });

  socket.on('play:seek', (payload) => {
    // 面板送物件帶 trackId；deck-commands 等舊來源可能仍送純數字，兩者都接受。
    const time = (payload && typeof payload === 'object') ? payload.time : payload;
    if (typeof time !== 'number' || !Number.isFinite(time)) {
      log.warn(`play:seek 收到無效時間: ${time}`);
      return;
    }
    // 快速切歌時，拖曳中殘留的舊 seek 訊息可能晚到；trackId 對不上目前歌曲就丟棄，
    // 避免把舊歌的秒數蓋到新歌的 playState.currentTime 上（同「播放時補羅馬化」用的判斷）。
    if (!targetsCurrentTrack(payload)) return;
    const duration = Number(playState.currentTrack?.duration);
    const clampedTime = Math.max(0, Number.isFinite(duration) && duration > 0 ? Math.min(time, duration) : time);
    playState.currentTime = clampedTime;
    playState.lastStateUpdateTimestamp = Date.now();
    io.emit('play:seek', clampedTime);
  });

  socket.on('play:prev', () => {
    if (playState.rendererRecoveryPending) return;
    io.emit('play:prev');
  });

  socket.on('play:next', () => {
    if (playState.rendererRecoveryPending) return;
    io.emit('play:next');
  });

  // 播放清單播完最後一首、沒有下一首可接時，面板會送這個事件。playState.currentTrack
  // 過去沒有任何地方會被設回 null——OBS 顯示端／跟唱視圖只有在「換到下一首」時才更新畫面，
  // 播完最後一首後沒有下一首可換，歌詞就永遠卡在最後一句，直到有人手動點別首歌才會消失。
  socket.on('play:stop', (payload = {}) => {
    const ending = payload && typeof payload === 'object' ? payload : {};
    const reason = typeof ending.reason === 'string' ? ending.reason : 'stopped';
    const current = playState.currentTrack;
    const isAutoFinish = reason === 'ended' || reason === 'outro-paused';
    // 遙控端可能已切歌，才收到面板上一首的自動收尾。舊收尾不可清掉新歌或新的一次點唱。
    if (isAutoFinish && (
      (ending.endedTrackId && ending.endedTrackId !== current?.id)
      || (ending.endedEntryId && current?.entryId && ending.endedEntryId !== current.entryId)
    )) return;
    if (ending.endedEntryId && ending.endedEntryId === current?.entryId && typeof markTrackPlayed === 'function') {
      markTrackPlayed(current);
    }
    stopLiveTrack(io, ctx, reason);
    emitSetlist();
    broadcastState();
    persistState();
  });

  // ─── 歌詞同步管線（純轉播）───

  socket.on('lyrics:sync', (data) => {
    if (playState.rendererRecoveryPending) return;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || typeof data.currentTime !== 'number' || !Number.isFinite(data.currentTime)) {
      log.warn('lyrics:sync 收到無效 payload');
      return;
    }
    // 同 play:seek：trackId 對不上目前歌曲的舊訊息（快速切歌時殘留）整包丟棄，不落地也不轉播，
    // 否則顯示端會跟著跳到不屬於目前這首歌的秒數。
    if (!targetsCurrentTrack(data)) return;
    const currentTime = Math.max(0, data.currentTime);
    playState.currentTime = currentTime;
    playState.lastStateUpdateTimestamp = Date.now();
    io.emit('lyrics:sync', currentTime === data.currentTime ? data : { ...data, currentTime });
  });

  // 羅馬化歌詞即時更新（來自 LyricsEngine 後台處理）
  socket.on('lyrics:romanized', (data) => {
    emitLiveEvent('lyrics:romanized', data);
  });

  // ─── 動畫風格 ───

  socket.on('style:change', (style) => {
    // 防呆：曾有前端 bug 誤發 undefined（socket 序列化成 null）把 state 汙染成 null，
    // 之後每次轉播都讓顯示端刷「未知風格」警告。非字串一律不落地。
    if (typeof style !== 'string' || !style) return;
    playState.style = style;
    // 切換 preset 時清掉舊微調，避免上一個風格的覆蓋值殘留到新風格
    playState.styleOverrides = {};
    log.info(`風格切換: ${style}`);
    io.emit('style:change', style);
    io.emit('style:override', playState.styleOverrides);
    // style:* 已是顯示端的即時契約；不要在滑桿／切換時再送整份 state:sync。
    persistState();
  });

  // 動畫風格微調（覆蓋當前 preset 的動畫參數）
  socket.on('style:override', (overrides) => {
    const clean = sanitizeJsonObject(overrides);
    playState.styleOverrides = (clean && typeof clean === 'object' && !Array.isArray(clean)) ? clean : {};
    io.emit('style:override', playState.styleOverrides);
    persistState();
  });

  // ─── 顯示模式（拼音/諧音）───

  socket.on('romanization:mode', (mode) => {
    const VALID_MODES = ['original', 'romanized', 'both', 'xieyin', 'full'];
    if (!VALID_MODES.includes(mode)) {
      log.warn(`忽略無效的顯示模式: ${mode}`);
      return;
    }
    playState.romanizationMode = mode;
    log.info(`顯示模式: ${mode}`);
    io.emit('romanization:mode', mode);
    persistState();
  });

  // ─── 緊急隱藏（最高優先權，即時回應）───

  socket.on('emergency:hide', () => {
    log.info('緊急隱藏: 啟用');
    setEmergencyHide(ctx, io, true);
  });

  socket.on('emergency:show', () => {
    log.info('緊急隱藏: 停用');
    setEmergencyHide(ctx, io, false);
  });

  // ─── 音訊錯誤通知（轉播給所有端）───

  socket.on('audio:error', (data) => {
    log.error(`音訊錯誤: ${data.trackId} - ${data.message}`);
    // 這裡收到的一定是面板 <audio> 或 OBS 畫面端回報的真實播放/解碼失敗——
    // 「找不到檔案」那個 code:'AUDIO_FILE_MISSING' 是伺服器單獨 emit 給請求端的
    // 另一條訊息，不會回流到這個 handler，不必在這裡排除。
    usageTelemetry.recordIncident('player_error');
    io.emit('audio:error', data);
  });

  socket.on('audio:skip', (data) => {
    log.info(`自動跳過: ${data.trackId}`);
    // 目前唯一會送 audio:skip 的來源是 OBS 畫面端解碼連續失敗、放棄這首歌
    // （見 display.js 的 reason: 'audio_decode_failed'）；只有這個原因才算事故。
    if (data && data.reason === 'audio_decode_failed') usageTelemetry.recordIncident('playback_aborted');
    io.emit('audio:skip', data);
  });

  // ─── 變調與變速 ───

  function transformValue(command) {
    // Older cached controllers send a number. New clients bind the command to
    // both the song and its playlist occurrence, so a late packet cannot edit
    // whichever song happened to become current in the meantime.
    if (typeof command === 'number') return command;
    if (!command || Array.isArray(command) || typeof command !== 'object'
      || command.trackId !== (playState.currentTrack?.id || null)
      || command.entryId !== (playState.currentTrack?.entryId || null)) return null;
    return command.value;
  }

  socket.on('pitch:change', (command) => {
    let semitones = transformValue(command);
    // undefined 表示既有的曲目與列身分檢查已通過，但未送絕對值。
    if (semitones === undefined && socket.clientType === 'remote'
      && playState.currentTrack?.id && playState.currentTrack.entryId
      && (command.step === 1 || command.step === -1) && Number.isFinite(playState.pitchShift)) {
      semitones = Math.max(-12, Math.min(12, playState.pitchShift + command.step));
    }
    // 驗證 semitones 為數字且在 -12 到 12 之間
    if (typeof semitones !== 'number' || !isFinite(semitones)) {
      log.warn(`pitch:change 收到無效的 semitones: ${semitones}`);
      return;
    }
    if (semitones < -12 || semitones > 12) {
      log.warn(`pitch:change semitones 超出範圍: ${semitones} (允許 -12 ~ 12)`);
      return;
    }
    const trackId = playState.currentTrack?.id;
    const previousKeyLabel = ctx.getSetlistSongKey?.(trackId, playState.pitchShift)?.label;
    playState.pitchShift = Math.max(-12, Math.min(12, semitones));
    playState.lastStateUpdateTimestamp = Date.now();
    log.info(`變調: ${playState.pitchShift} 半音`);
    // 記住「這首歌」的變調（0＝清除記憶，回預設）
    if (playState.currentTrack) {
      const id = playState.currentTrack.id;
      if (playState.pitchShift === 0) trackPitch.delete(id); else trackPitch.set(id, playState.pitchShift);
      try { libraryStore.updateMeta(id, { pitchShift: playState.pitchShift }); } catch (e) { /* 靜默 */ }
    }
    io.emit('pitch:update', playState.pitchShift);
    const keyLabel = ctx.getSetlistSongKey?.(trackId, playState.pitchShift)?.label;
    if (keyLabel !== previousKeyLabel) ctx.emitLiveSetlistOnly();
    persistState();
  });

  // 每首記憶的音量：面板在某首歌調過音量就記下來，下次播這首自動回到那個音量。
  // volume=null 表示清除記憶（回到預設音量）。音量本身只在面板播放，不影響 OBS。
  socket.on('track-volume:set', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const trackId = data && typeof data.trackId === 'string' ? data.trackId.slice(0, 200) : '';
    if (!trackId) return reply({ ok: false, error: 'INVALID_TRACK' });
    const raw = data.volume;
    if (raw === null) {
      trackVolume.delete(trackId);
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      trackVolume.set(trackId, Math.max(0, Math.min(100, Math.round(raw))));
    } else {
      return reply({ ok: false, error: 'INVALID_VOLUME' });
    }
    const volume = trackVolume.has(trackId) ? trackVolume.get(trackId) : null;
    if (playState.currentTrack && playState.currentTrack.id === trackId) playState.currentTrack.volume = volume;
    // 鐵則 17：播放清單裡的同一首也要回寫，避免之後用舊快照覆蓋
    for (const entry of playState.playlist || []) {
      if (entry && entry.id === trackId) entry.volume = volume;
    }
    emitToControlClients(io, 'track-volume:update', { trackId, volume });
    persistState();
    reply({ ok: true, trackId, volume });
  });

  // 每首記憶的歌詞模板：只記模板 ID，外觀仍以各模板自己的設定為準（不複製字型、顏色）。
  // template=null 表示清除記憶。換模板本身仍走 lyric-settings:update，這裡不動 OBS。
  socket.on('track-template:set', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const trackId = data && typeof data.trackId === 'string' ? data.trackId.slice(0, 200) : '';
    if (!trackId) return reply({ ok: false, error: 'INVALID_TRACK' });
    const raw = data.template;
    if (raw === null) {
      trackTemplate.delete(trackId);
    } else if (typeof raw === 'string' && LYRIC_TEMPLATES.includes(raw)) {
      trackTemplate.set(trackId, raw);
    } else {
      return reply({ ok: false, error: 'INVALID_TEMPLATE' });
    }
    const lyricTemplate = trackTemplate.has(trackId) ? trackTemplate.get(trackId) : null;
    if (playState.currentTrack && playState.currentTrack.id === trackId) playState.currentTrack.lyricTemplate = lyricTemplate;
    // 鐵則 17：播放清單裡的同一首也要回寫
    for (const entry of playState.playlist || []) {
      if (entry && entry.id === trackId) entry.lyricTemplate = lyricTemplate;
    }
    emitToControlClients(io, 'track-template:update', { trackId, template: lyricTemplate });
    persistState();
    reply({ ok: true, trackId, template: lyricTemplate });
  });

  // 文字PV「換一組演出」：每首記一個變化號，混進規劃的 seed（0／null＝原本那一組）。
  // OBS 前景頁與後景頁都要拿到同一個號碼，所以廣播給所有頁面（不只控制端）；號碼本身不敏感。
  socket.on('track-jizura-salt:set', (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const trackId = data && typeof data.trackId === 'string' ? data.trackId.slice(0, 200) : '';
    if (!trackId) return reply({ ok: false, error: 'INVALID_TRACK' });
    const raw = data.salt;
    if (raw === null || raw === 0) {
      trackJizuraSalt.delete(trackId);
    } else if (Number.isInteger(raw) && raw >= 1 && raw <= JIZURA_SALT_MAX) {
      trackJizuraSalt.set(trackId, raw);
    } else {
      return reply({ ok: false, error: 'INVALID_SALT' });
    }
    const salt = trackJizuraSalt.get(trackId) || 0;
    if (playState.currentTrack && playState.currentTrack.id === trackId) playState.currentTrack.jizuraSalt = salt;
    // 鐵則 17：播放清單裡的同一首也要回寫
    for (const entry of playState.playlist || []) {
      if (entry && entry.id === trackId) entry.jizuraSalt = salt;
    }
    io.emit('track-jizura-salt:update', { trackId, salt });
    persistState();
    reply({ ok: true, trackId, salt });
  });

  socket.on('speed:change', (command) => {
    let rate = transformValue(command);
    // 無 value 且身份已通過才是手機 ± 步進；沿用 0.05x 刻度和 0.5–1.5x 範圍。
    if (rate === undefined && socket.clientType === 'remote'
      && playState.currentTrack?.id && playState.currentTrack.entryId
      && (command.step === 1 || command.step === -1) && Number.isFinite(playState.playbackRate)) {
      const tick = Math.round(playState.playbackRate * 20) + command.step;
      rate = Math.max(10, Math.min(30, tick)) / 20;
    }
    // 驗證 rate 為數字且在 0.5 到 1.5 之間
    if (typeof rate !== 'number' || !isFinite(rate)) {
      log.warn(`speed:change 收到無效的 rate: ${rate}`);
      return;
    }
    if (rate < 0.5 || rate > 1.5) {
      log.warn(`speed:change rate 超出範圍: ${rate} (允許 0.5 ~ 1.5)`);
      return;
    }
    playState.playbackRate = Math.max(0.5, Math.min(1.5, rate));
    playState.lastStateUpdateTimestamp = Date.now();
    log.info(`變速: ${playState.playbackRate}x`);
    // 記住「這首歌」的變速（1.0＝清除記憶，回預設）
    if (playState.currentTrack) {
      const id = playState.currentTrack.id;
      if (playState.playbackRate === 1.0) trackSpeed.delete(id); else trackSpeed.set(id, playState.playbackRate);
      try { libraryStore.updateMeta(id, { playbackRate: playState.playbackRate }); } catch (e) { /* 靜默 */ }
    }
    io.emit('speed:update', playState.playbackRate);
    persistState();
  });

  // 尾奏暫停後自動收尾的秒數（0＝關閉）：面板設定，存伺服器讓重開、換電腦都保留
  socket.on('playback:outro-finish', (seconds) => {
    playState.outroPauseFinishSec = PlaybackSequence.normalizeOutroPauseFinishSec(seconds);
    log.info(`尾奏暫停自動收尾: ${playState.outroPauseFinishSec ? `${playState.outroPauseFinishSec} 秒` : '關閉'}`);
    io.emit('playback:outro-finish', playState.outroPauseFinishSec);
    persistState();
  });

  // 前奏倒數提示開關
  socket.on('metronome:toggle', (enabled) => {
    playState.metronomeEnabled = typeof enabled === 'boolean' ? enabled : !playState.metronomeEnabled;
    log.info(`前奏倒數: ${playState.metronomeEnabled ? '啟用' : '停用'}`);
    io.emit('metronome:update', playState.metronomeEnabled);
    persistState();
  });
}

module.exports = registerPlaybackHandlers;
module.exports.stopLiveTrack = stopLiveTrack;
