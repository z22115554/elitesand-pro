/**
 * 控制面板（index.html）共用的 DOM 查詢物件。
 *
 * 這裡的 dom 只在載入時查一次、之後不重新賦值整個物件，只會改它底下元素的屬性
 * （例如 dom.trackTitle.textContent = ...），所以其他模組拿到同一個參照就能安全共用，
 * 不需要額外的同步機制。之後從 app.js 拆出去的模組（app-playback.js/app-playlist.js/...）
 * 都透過 window.AppShared.dom 存取，不要各自重新查一次 DOM。
 *
 * 必須在 app.js 與其他 app-*.js 模組「之前」載入。
 */
window.AppShared = (function () {
  const dom = {
    connectionStatus: document.getElementById('connection-status'),
    connectionText: document.getElementById('connection-text'),
    dropZone: document.getElementById('drop-zone'),
    fileInput: document.getElementById('file-input'),
    browseBtn: document.getElementById('browse-btn'),
    ytUrl: document.getElementById('yt-url'),
    ytFetchBtn: document.getElementById('yt-fetch-btn'),
    ytProgress: document.getElementById('yt-progress'),
    youtubeModeLink: document.getElementById('youtube-mode-link'),
    youtubeModeSearch: document.getElementById('youtube-mode-search'),
    youtubeLinkPanel: document.getElementById('youtube-link-panel'),
    youtubeSearchPanel: document.getElementById('youtube-search-panel'),
    youtubeSearchQuery: document.getElementById('youtube-search-query'),
    youtubeSearchSubmit: document.getElementById('youtube-search-submit'),
    youtubeSearchStatus: document.getElementById('youtube-search-status'),
    youtubeSearchClear: document.getElementById('youtube-search-clear'),
    youtubeSearchResults: document.getElementById('youtube-search-results'),
    youtubeSearchMore: document.getElementById('youtube-search-more'),
    youtubeAutoSeparate: document.getElementById('youtube-auto-separate'),
    playlist: document.getElementById('playlist'),
    playlistRowMenu: document.getElementById('playlist-row-menu'),
    playlistCount: document.getElementById('playlist-count'),
    playlistFilter: document.getElementById('playlist-filter'),
    playlistFilterMode: document.getElementById('playlist-filter-mode'),
    btnPlaylistFilterClear: document.getElementById('btn-playlist-filter-clear'),
    playlistFilterResult: document.getElementById('playlist-filter-result'),
    playlistFilterEmpty: document.getElementById('playlist-filter-empty'),
    btnPlaylistSelect: document.getElementById('btn-playlist-select'),
    playlistSelectionToolbar: document.getElementById('playlist-selection-toolbar'),
    playlistSelectionCount: document.getElementById('playlist-selection-count'),
    btnPlaylistSelectVisible: document.getElementById('btn-playlist-select-visible'),
    btnPlaylistSelectionCancel: document.getElementById('btn-playlist-selection-cancel'),
    btnPlaylistSelectionRemove: document.getElementById('btn-playlist-selection-remove'),
    albumArt: document.getElementById('album-art'),
    trackTitle: document.getElementById('track-title'),
    trackArtist: document.getElementById('track-artist'),
    timeCurrent: document.getElementById('time-current'),
    timeTotal: document.getElementById('time-total'),
    progressTrack: document.getElementById('progress-track'),
    progressFill: document.querySelector('#progress-track .progress-fill'),
    progressThumb: document.getElementById('progress-thumb'),
    btnPrev: document.getElementById('btn-prev'),
    btnPlay: document.getElementById('btn-play'),
    btnNext: document.getElementById('btn-next'),
    // 迷你播放器（切到媒體庫/設定/歌單頁時仍可切歌/播放/暫停，見下方「迷你播放器」區塊）
    miniPlayer: document.getElementById('mini-player'),
    miniPlayerArt: document.getElementById('mini-player-art'),
    miniPlayerTitle: document.getElementById('mini-player-title'),
    miniPlayerArtist: document.getElementById('mini-player-artist'),
    miniBtnPrev: document.getElementById('mini-btn-prev'),
    miniBtnPlay: document.getElementById('mini-btn-play'),
    miniBtnNext: document.getElementById('mini-btn-next'),
    miniProgressTrack: document.getElementById('mini-progress-track'),
    miniProgressFill: document.querySelector('#mini-progress-track .progress-fill'),
    miniProgressThumb: document.getElementById('mini-progress-thumb'),
    miniTimeCurrent: document.getElementById('mini-time-current'),
    miniTimeTotal: document.getElementById('mini-time-total'),
    btnStyle: document.getElementById('btn-style'),
    btnRomanization: document.getElementById('btn-romanization'),
    btnEmergency: document.getElementById('btn-emergency'),
    lyricsPreview: document.getElementById('lyrics-preview'),
    romanizationMode: document.getElementById('romanization-mode'),
    btnOpenPrompter: document.getElementById('btn-open-prompter'),
    copyObsUrl: document.getElementById('copy-obs-url'),
    copyObsUrlTop: document.getElementById('copy-obs-url-top'),
    copyObsUrlSettingsPreview: document.getElementById('copy-obs-url-settings-preview'),
    obsUrl: document.getElementById('obs-url'),
    settingsPreviewObsUrl: document.getElementById('settings-preview-obs-url'),
    lanInfoLoading: document.getElementById('lan-info-loading'),
    lanInfoBody: document.getElementById('lan-info-body'),
    lanInfoError: document.getElementById('lan-info-error'),
    lanInfoQr: document.getElementById('lan-info-qr'),
    lanInfoUrl: document.getElementById('lan-info-url'),
    copyLanUrl: document.getElementById('copy-lan-url'),
    ytdlpVersion: document.getElementById('ytdlp-version'),
    ytdlpCheckBtn: document.getElementById('ytdlp-check-btn'),
    ytdlpUpdateRow: document.getElementById('ytdlp-update-row'),
    ytdlpUpdateLabel: document.getElementById('ytdlp-update-label'),
    ytdlpLatest: document.getElementById('ytdlp-latest'),
    ytdlpUpdateBtn: document.getElementById('ytdlp-update-btn'),
    ytdlpMsg: document.getElementById('ytdlp-msg'),
    ytdlpCompatibilityStatus: document.getElementById('ytdlp-compatibility-status'),
    ytdlpCompatibilityBtn: document.getElementById('ytdlp-compatibility-btn'),
    diagnosticExportBtn: document.getElementById('diagnostic-export-btn'),
    reliabilityEvidenceSummary: document.getElementById('reliability-evidence-summary'),
    reliabilityResetBtn: document.getElementById('reliability-reset-btn'),
    displaySourceStatus: document.getElementById('display-source-status'),
    setlistSourceStatus: document.getElementById('setlist-source-status'),
    // Phase 5: 時間偏移
    offsetDisplay: document.getElementById('offset-display'),
    offsetPlus05: document.getElementById('offset-plus05'),
    offsetMinus05: document.getElementById('offset-minus05'),
    offsetPlus01: document.getElementById('offset-plus01'),
    offsetMinus01: document.getElementById('offset-minus01'),
    offsetReset: document.getElementById('offset-reset'),
    offsetAlign: document.getElementById('offset-align'),
    countdownAlignBox: document.getElementById('countdown-align-box'),
    countdownNumber: document.getElementById('countdown-number'),
    lyricNowLine: document.getElementById('lyric-now-line'),
    lyricNextLine: document.getElementById('lyric-next-line'),
    // 逐行時間軸編輯器
    btnLyricsTimeline: document.getElementById('btn-lyrics-timeline'),
    ltModal: document.getElementById('lyrics-timeline-modal'),
    ltTrackTitle: document.getElementById('lt-track-title'),
    ltRows: document.getElementById('lt-rows'),
    ltEmpty: document.getElementById('lt-empty'),
    ltCancel: document.getElementById('lt-cancel'),
    ltApply: document.getElementById('lt-apply'),
    ltClose: document.getElementById('lt-close'),
    // Phase 5: 手動歌詞
    lyricsDropZone: document.getElementById('lyrics-drop-zone'),
    lyricsFileInput: document.getElementById('lyrics-file-input'),
    btnPasteLyrics: document.getElementById('btn-paste-lyrics'),
    lyricsPasteModal: document.getElementById('lyrics-paste-modal'),
    lyricsPasteTextarea: document.getElementById('lyrics-paste-textarea'),
    lyricsPasteConfirm: document.getElementById('lyrics-paste-confirm'),
    lyricsPasteCancel: document.getElementById('lyrics-paste-cancel'),
    // 播放清單匯出匯入（App 內取名/選清單，不跳系統檔案總管）
    btnPlaylistExport: document.getElementById('btn-playlist-export'),
    btnPlaylistImport: document.getElementById('btn-playlist-import'),
    btnPlaylistClear: document.getElementById('btn-playlist-clear'),
    playlistExportModal: document.getElementById('playlist-export-modal'),
    playlistExportName: document.getElementById('playlist-export-name'),
    playlistExportError: document.getElementById('playlist-export-error'),
    playlistExportConfirm: document.getElementById('playlist-export-confirm'),
    playlistExportCancel: document.getElementById('playlist-export-cancel'),
    playlistImportModal: document.getElementById('playlist-import-modal'),
    playlistImportList: document.getElementById('playlist-import-list'),
    playlistImportEmpty: document.getElementById('playlist-import-empty'),
    playlistImportCancel: document.getElementById('playlist-import-cancel'),
    // Phase 5: 音訊錯誤
    audioErrorToast: document.getElementById('audio-error-toast'),
    audioErrorMsg: document.getElementById('audio-error-msg'),
    audioErrorClose: document.getElementById('audio-error-close'),
    // Phase 7: 變調與變速
    pitchSlider: document.getElementById('pitch-slider'),
    pitchValue: document.getElementById('pitch-value'),
    pitchReset: document.getElementById('pitch-reset'),
    pitchUp: document.getElementById('pitch-up'),
    pitchDown: document.getElementById('pitch-down'),
    speedSlider: document.getElementById('speed-slider'),
    speedValue: document.getElementById('speed-value'),
    speedReset: document.getElementById('speed-reset'),
    speedUp: document.getElementById('speed-up'),
    speedDown: document.getElementById('speed-down'),
    volumeSlider: document.getElementById('volume-slider'),
    volumeVal: document.getElementById('volume-val'),
    volumeRow: document.getElementById('volume-row'),
    normalizationToggle: document.getElementById('normalization-toggle'),
    metronomeToggle: document.getElementById('metronome-toggle'),
    // AI 分離雙軌：有完整 stems 的歌曲自動顯示人聲音量控制
    separationVocalsRow: document.getElementById('separation-vocals-row'),
    separationVocalsVolume: document.getElementById('separation-vocals-volume'),
    separationVocalsVolumeVal: document.getElementById('separation-vocals-volume-val'),
    // Setlist / Session
    sessionReset: document.getElementById('session-reset'),
    sessionStatus: document.getElementById('session-status'),
    setlistCount: document.getElementById('setlist-count'),
    setlistPanel: document.getElementById('setlist-panel'),
    btnCopyChapters: document.getElementById('btn-copy-chapters'),
    setlistObsUrl: document.getElementById('setlist-obs-url'),
    copySetlistUrl: document.getElementById('copy-setlist-url'),
    copySetlistUrlTop: document.getElementById('copy-setlist-url-top'),
    setlistTheme: document.getElementById('setlist-theme'),
  };

  // 跨模組共用的核心可變狀態（播放清單/目前曲目索引/offset/最新播放位置）。
  // 這裡只是一個空殼物件，實際的 getter/setter 由 app.js 在載入時用
  // Object.defineProperty 掛上去，代理到 app.js 內部原本就有的區域變數——
  // 這樣 app.js 現有的 150+ 個呼叫點完全不用改，其他之後拆出去的模組
  // 讀寫 AppShared.state.playlist 時，實際上讀寫的就是 app.js 那個變數本體。
  const state = {};

  // ─── 簡轉繁（面板側，跟 OBS 顯示端同一個 opencc cn→tw converter）───
  // opencc-cn2t.js 有 1MB，index.html 不預載；第一個需要它的地方（對時視圖）才動態載入。
  // convert() 在字典載好前回傳原文，呼叫端載好後自行重繪一次。開關讀 lyricSettings.convertTraditional（預設開）。
  const KANA_RE = /[぀-ゟ゠-ヿㇰ-ㇿｦ-ﾟ]/;
  const japaneseMemo = new WeakMap(); // 同一份歌詞陣列只算一次（每幀都會問）
  function isJapaneseSong(lines) {
    if (!Array.isArray(lines)) return false;
    if (japaneseMemo.has(lines)) return japaneseMemo.get(lines);
    let total = 0;
    let kana = 0;
    for (const l of lines) {
      const text = l && typeof l.text === 'string' ? l.text : '';
      const hasKana = KANA_RE.test(text);
      if (!hasKana && !/[぀-ヿ㐀-鿿]/.test(text)) continue;
      total += 1;
      if (hasKana) kana += 1;
    }
    const result = kana > 0 && kana * 3 >= total;
    japaneseMemo.set(lines, result);
    return result;
  }

  const lyricS2T = (() => {
    let conv = null;
    let promise = null;
    const build = () => {
      try {
        if (typeof OpenCC !== 'undefined' && OpenCC.Converter) conv = OpenCC.Converter({ from: 'cn', to: 'tw' });
      } catch (_) { conv = null; }
      return conv;
    };
    return {
      ready: () => !!conv,
      enabled: () => {
        const s = state && state.lyricSettings;
        return !s || s.convertTraditional !== false;
      },
      ensure() {
        if (conv) return Promise.resolve(conv);
        if (promise) return promise;
        promise = new Promise((resolve) => {
          if (typeof OpenCC !== 'undefined' && OpenCC.Converter) { resolve(build()); return; }
          const sc = document.createElement('script');
          sc.src = '/vendor/opencc-cn2t.js';
          sc.onload = () => resolve(build());
          sc.onerror = () => resolve(null);
          document.head.appendChild(sc);
        });
        return promise;
      },
      // lineText：str 是句中的一個字塊時傳整句。日文（有假名的句子）不轉：opencc 會把日文漢字換成
      // 中文繁體字形（会→會、学校→學校、恋愛→戀愛），跟 OBS 顯示端（karaoke.js）同一條規則。
      /** 搜尋比對用：不看「簡轉繁」開關（兩邊都轉，只拿來比，不顯示）。字典還沒載好就原樣回傳。 */
      fold(str) {
        if (!str || !conv) return str;
        try { return conv(str); } catch (_) { return str; }
      },
      // songLines\uFF1A\u6574\u9996\u7684\u6B4C\u8A5E\u9663\u5217\u3002\u65E5\u6587\u6B4C\uFF08\u6709\u5047\u540D\u7684\u53E5\u5B50\u4F54\u4E09\u5206\u4E4B\u4E00\u4EE5\u4E0A\uFF09\u9023\u5168\u6F22\u5B57\u7684\u53E5\u5B50\u4E5F\u4E0D\u8F49\uFF0C
      // \u8DDF OBS \u986F\u793A\u7AEF\uFF08karaoke.js isJapaneseSong\uFF09\u4E00\u81F4\uFF1B\u53EA\u770B\u55AE\u53E5\u6703\u628A\u65E5\u6587\u6B4C\u88E1\u7684\u300C\u6C38\u9060\u300D\u300C\u685C\u300D\u63DB\u6210\u7E41\u9AD4\u5B57\u5F62\u3002
      convert(str, lineText, songLines) {
        if (!str || !conv || !this.enabled()) return str;
        if (KANA_RE.test(String(lineText || str))) return str;
        if (songLines && isJapaneseSong(songLines)) return str;
        try { return conv(str); } catch (_) { return str; }
      },
    };
  })();

  function getAudioUploadLimitHint(data) {
    if (!Number.isInteger(data?.limit) || data.limit <= 0) return '';
    const key = data.code === 'LOCAL_AUDIO_UPLOAD_TOO_MANY' ? 'import.audioUploadTooMany'
      : data.code === 'LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE' ? 'import.audioUploadTooLarge' : '';
    if (!key) return '';
    const hint = window.I18n?.t(key, { limit: data.limit });
    return hint && hint !== key ? hint : '';
  }

  function getAudioUploadFailure(data) {
    if (data?.code === 'MEDIA_MIGRATION_RESTART_REQUIRED') {
      const key = 'library.storage.finishRestart';
      const hint = window.I18n?.t(key);
      return hint && hint !== key ? hint : '';
    }
    if (!Array.isArray(data?.failedFiles) || !data.failedFiles.length) return getAudioUploadLimitHint(data);

    const { failedFiles, fileFailures } = data;
    const generic = (files) => window.I18n?.t('import.failedAudioFiles', { files })
      || `無法匯入這些音訊檔案：${files}`;
    if (!Array.isArray(fileFailures) || fileFailures.length !== failedFiles.length
      || !failedFiles.every((name, i) => typeof name === 'string' && fileFailures[i]?.name === name)) {
      return generic(failedFiles.join(', '));
    }
    const known = new Set(['LOCAL_AUDIO_READ_FAILED', 'LOCAL_AUDIO_PROCESS_FAILED', 'LOCAL_AUDIO_LIBRARY_ADD_FAILED']);
    const groups = new Map();
    for (const { name, code } of fileFailures) {
      const key = known.has(code) ? code : '';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(name);
    }
    return Array.from(groups, ([code, names]) => {
      const files = names.join(', ');
      if (!code) return generic(files);
      const key = 'import.audioFailure.' + code;
      const message = window.I18n?.t(key, { files });
      return (message && message !== key ? message : generic(files)) + ' (' + code + ')';
    }).join(' / ');
  }

  function confirmBroadcast(summary, action = 'alertShow.obsTest') {
    const title = window.I18n.t(action);
    return window.PanelConfirm?.request({
      title, summary, impact: window.I18n.t('alertShow.confirmBroadcast'),
      confirmLabel: title, focusCancel: true,
    }) ?? Promise.resolve(false);
  }

  return { dom, state, lyricS2T, getAudioUploadFailure, confirmBroadcast };
})();
