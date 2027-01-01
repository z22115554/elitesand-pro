'use strict';

// These are hand-curated review paths, never pass/fail assertions. A key is
// linked to live source locations only when the scanner finds it in that node.
const js = name => 'public/js/' + name + '.js';
const handler = name => 'server/routes/handlers/' + name + '.js';
const service = name => 'server/services/' + name + '.js';
const desktop = name => 'electron/' + name + '.js';
const spout = name => 'live-stage/integrations/spout/' + name;
const host = name => 'live-stage/integrations/host/' + name + '.cjs';
const state = 'server/state/app-state.js';
const socket = 'server/routes/socket-handler.js';
const api = 'server/routes/api.js';
const node = (column, name, caption, files, ...keys) => ({ column, name, caption, files, keys });
const input = (...args) => node(0, ...args);
const hub = (...args) => node(1, ...args);
const output = (...args) => node(2, ...args);

module.exports = [
  {
    id: 'playlist', name: '播放清單與已唱紀錄', short: '歌單與已唱', tag: 'SETLIST',
    note: '同一首歌可以排兩次。從操作的那一列追到已唱紀錄，再看各畫面如何判斷是否已開唱。',
    review: ['同曲排兩次，還原其中一列時，另一列的紀錄如何顯示？', '預載未播、播放後暫停、重新連線時，OBS 歌單與控台各顯示什麼？'],
    tests: /live-queue-recovery|historical-setlist|setlist-decor-frame|historical-panel-accessibility|setlist-constellation-exit|playlist-single-row/,
    nodes: [
      input('桌面播放清單', '還原未唱 · entryId', [js('app-playlist'), js('playlist-state')], 'playlist:mark-unplayed', 'playedEntryIds', 'entryId'),
      input('手機遙控', '點播與切歌', [js('controller')], 'play:track', 'play:toggle', 'playlist:update'),
      input('播放控制', '預載、播放與暫停', [handler('playback'), js('app-playback')], 'currentTrackStarted', 'play:track', 'play:toggle', 'playedEntryIds'),
      hub('歌單狀態', '已唱紀錄與播放進度', [handler('setlist'), state, handler('playlist')], 'playlist:mark-unplayed', 'playedEntryIds', 'playlistEntryId', 'currentTrackStarted', 'emitSetlist', 'setlist:update', 'persistState', 'playlist:update'),
      output('OBS 歌單', '/setlist', [js('setlist'), 'public/setlist.html'], 'setlist:update', 'currentTrackStarted', 'playlistEntryId'),
      output('控台歌單預覽', '即時清單與樣式', [js('app-setlist-panel'), js('preview-layout-setlist')], 'setlist:update'),
      output('練唱卡片', '判斷演唱空檔', ['server/routes/practice-cards.js', js('app-practice-cards')], 'currentTrackStarted', 'isPlaying'),
    ],
  },
  {
    id: 'spout', name: 'Spout 歌詞前景與後景', short: 'Spout 歌詞', tag: 'SPOUT',
    note: '歌詞視窗有前景和後景，OBS 瀏覽器來源也共用顯示程式。從輸出設定追到各自的角色與影格。',
    review: ['單開前景、再加後景、關閉後景，兩個來源的就緒狀態是否分開？', '在 OBS 實際看透明度、歌詞分層和持續更新。發送端有名稱時，接收端有沒有畫面？'],
    tests: /\/spout-.*\.test\.js|display-emergency-layer/,
    nodes: [
      input('輸出設定', '來源名稱與圖層', [js('app-spout-output'), desktop('spout-settings')]),
      input('桌面通訊', '啟動與停止', [desktop('preload'), desktop('shell')], 'elitesand:spout-start', 'elitesand:spout-stop', 'elitesand:spout-status'),
      input('顯示卡偏好', '裝置與診斷', [desktop('gpu-preference'), desktop('spout-issue-diagnostics')]),
      hub('歌詞輸出視窗', '/display?output=spout', [desktop('spout-display-output'), desktop('spout-output-controller'), js('display')], 'display-spout', 'display-spout-back', 'back-layer:ready', 'back-layer:status', 'lyric-settings:update'),
      output('角色與就緒回報', '前景、後景分流', [socket, handler('overlay-show')], 'display-spout', 'display-spout-back', 'display-back', 'back-layer:ready', 'back-layer:status'),
      output('原生影格輸出', 'Spout → OBS', ['native/spout-output/src/addon.cpp', 'native/spout-output/src/sender-impl.inc', 'tools/build-spout-native.ps1']),
      output('OBS 瀏覽器來源', '/display · 共用顯示程式', ['public/display.html', js('display')], 'display', 'display-back', 'state:sync'),
    ],
  },
  {
    id: 'lyrics', name: '歌詞編輯與同步', short: '歌詞與顯示', tag: 'LYRICS',
    note: '編輯歌詞、修改樣式與整份狀態同步會走不同事件。沿著同一個事件查看接收它的畫面。',
    review: ['換歌與重連後，歌詞版本、時間軸和歌單快照是否一致？', '只改樣式時，已在播的歌詞有沒有重新進場？'],
    tests: /deep-lyrics-update|playlist-lyric-state|display-passive|lyrics-paste-response|lyrics-timeline-disconnected|controller-lyrics/,
    nodes: [
      input('歌詞時間軸', '手動調整與貼上', [js('app-lyrics-timeline')], 'lyrics:manual', 'lyric-settings:update'),
      input('手機遙控', '貼上與調整偏移', [js('controller')], 'lyrics:manual', 'offset:adjust', 'lyric-settings:update'),
      input('歌詞設定', '樣式與動效', [js('lyric-extras'), js('style-tuner'), js('styles')], 'lyric-settings:update'),
      hub('歌詞與設定同步', '單首更新與狀態快照', [handler('lyrics'), state, js('socket-client')], 'lyrics:manual', 'lyric-settings:update', 'lyrics:updated', 'state:sync', 'socket.onAny'),
      output('OBS 歌詞', '/display', [js('display'), js('karaoke'), js('lyric-word-stage')], 'state:sync', 'lyric-settings:update', 'lyrics:updated'),
      output('跟唱視圖', '/prompter', [js('prompter')], 'lyric-settings:update', 'state:sync', 'lyrics:sync', 'lyrics:romanized'),
      output('Live Stage', '舞台歌詞與隱藏', [js('app-live-stage'), 'live-stage/engine/lyrics.js'], 'lyric-settings:update', 'lyrics:updated', 'emergency:hide'),
    ],
  },
  {
    id: 'stage', name: 'Live Stage 舞台影像', short: 'Live Stage', tag: 'STAGE',
    note: '沿角色來源追到定位、合成和 OBS。舞台與 Spout 歌詞共用顯示卡設定，但接收人物和發送歌詞是兩條路。',
    review: ['切歌、換景、失訊和解除黑幕時，人物、反射和側螢幕是否一致？', '多顯示卡下檢查影格順序、透明度和特寫清晰度。', '切換來源時，手動定位和 VTS 專用控制是否跟著正確的角色？'],
    tests: /live-stage-(spout-|view-cameras|gpu-match|host|diagnostics|quality|package|emergency-hide|input|output|framing|desk-camera|side-screens|centre-screens)/,
    nodes: [
      input('角色來源', 'Spout 輸入與畫質', [spout('receiver.cpp'), spout('paths.cjs'), spout('quality.cjs'), spout('window-preview.cpp'), 'live-stage/live-settings.js', 'live-stage/basic-ui.js']),
      input('人物定位', '輪廓、腳底與 VTS 控制', ['live-stage/performer.js', host('role-stability'), 'live-stage/integrations/host/stage-controls.js']),
      input('顯示卡選擇', '共用材質的裝置', [desktop('gpu-preference'), spout('adapter.h')]),
      input('舞台控制', '桌面與舞台視窗', [js('app-live-stage'), desktop('preload'), host('control-main')], 'elitesand:live-stage', 'elitesand:live-stage-status'),
      hub('舞台影像處理', '顯示卡與影格交換', [host('stage-gpu'), host('gpu-preload'), spout('gpu.cpp'), spout('gpu-source-id.cjs'), host('view-camera')], 'stage-gpu-senders', 'stage-view-enable', 'stage-view-pace', 'stage-gpu-enable', 'stage-playback', 'stage-role-view', 'stage-track-reload-black', 'stage-port', 'stage-capture-port'),
      output('換歌與預覽', '導播台與視窗', ['live-stage/integrations/host/client.js', 'live-stage/desk.js', host('monitor-windows')]),
      output('舞台合成', '攝影機、反射和側螢幕', ['live-stage/engine/theatre.js', 'live-stage/engine/crowd.js', 'live-stage/view-cameras.js', 'live-stage/engine/stages/lighting.js', 'live-stage/wall.js', 'live-stage/mixer.js']),
      output('節目輸出', 'PGM → OBS', ['live-stage/obs-sync.js', 'live-stage/integrations/obs/pgm.js', spout('pgm-output.h')]),
      output('原生模組打包', '確認使用同一版模組', [spout('build-native.cmd'), 'tools/package-live-stage.js']),
    ],
  },
  {
    id: 'import', name: '搜尋、匯入與歌詞配對', short: '搜尋與匯入', tag: 'IMPORT',
    note: '從歌曲候選、版本選擇和下載佇列追到歌詞配對。注意不同入口如何共用同一份歌曲資料。',
    review: ['一般影片較早回來時，使用者最先看到的版本是哪個？', '換版本、取消或重選後，歌詞、音檔與加入清單的歌曲是否仍一致？'],
    tests: /youtube-search|youtube-duplicate|youtube-playlist-batch|import-lyrics-pipeline|lyrics-picker-progressive|core-12-youtube/,
    nodes: [
      input('歌曲搜尋', 'Music 與一般影片', [js('app-youtube-import'), service('youtube-public-search')], 'POST /api/youtube/search'),
      input('直播點歌', 'Twitch 與公開點歌', [js('app-twitch'), js('app-public-requests'), handler('twitch'), handler('public-request')], 'queueYouTubeImport'),
      input('匯入佇列', '取消、重試與批次', [js('app-youtube-import'), js('app')], 'POST /api/library/:id/separate', 'POST /api/youtube', 'queueYouTubeImport', 'POST /api/youtube/cancel'),
      hub('音檔匯入', '搜尋與下載服務', [api, service('audio-processor'), service('youtube-prepared-audio')], 'POST /api/youtube/search', 'POST /api/youtube', 'POST /api/lyrics/search'),
      output('歌詞配對', '版本、長度與歌名', [service('lyrics-engine'), service('lyric-query-variants'), js('audio-processor')]),
      output('媒體庫', '儲存與歌曲更新', [js('media-library'), handler('library')], 'library:lyrics-updated', 'playlist:update'),
      output('播放清單', '加入歌曲', [handler('playlist'), js('app-playlist')], 'playlist:add', 'playlist:update'),
    ],
  },
  {
    id: 'audience', name: '觀眾演出與通知編輯器', short: '觀眾演出', tag: 'AUDIENCE',
    note: '沿著同一筆事件核對短通知、累計和活動，從可編輯專案比對預覽與 OBS 實際輸出。',
    review: ['官方作品能否從空白畫布製作，匯出重開並轉成另一種通知？', '變更草稿、試播、重連及補收舊事件，有沒有影響正式畫面或重複計入？', '隱藏姓名、取消授權或緊急隱藏後，分離與合併來源還看得到什麼？'],
    tests: /alert-|audience-|youtube-sources-|twitch-(?:follow|auth-retry)|nekolive-|overlay-show|shell-entry/,
    nodes: [
      input('控制面板', '總覽、通知、目標與活動', [js('nav'), js('app-audience'), js('audience-fields'), js('audience-goals'), js('audience-channels'), js('audience-hub'), 'public/css/audience-panel.css', 'public/css/audience-hub.css'], 'audience:changed', 'GET /api/audience/overview'),
      input('作品編輯', '獨立視窗與網頁共用', [js('app-alert-host'), js('app-alert-designer'), js('alert-desk'), js('alert-recovery'), 'public/alert-editor.html', 'public/css/alert-designer.css', 'tools/alert-demo/editor-host.js', desktop('shell')], 'overlay-show:test'),
      input('事件來源', '授權、重送與中斷復原', [js('app-twitch'), js('app-donation-show'), service('twitch-service'), service('twitch-service/audience'), service('twitch-service/audience-events'), service('twitch-service/eventsub'), service('nekolive-service'), service('audience-youtube')]),
      hub('路由與累計', '預演與正式記錄分離', ['server/routes/api/audience.js', service('audience'), service('audience-ledger'), service('audience-classic'), js('alert-routing'), js('alert-activities')], 'POST /api/audience/preview', 'POST /api/audience/channel'),
      hub('作品版本', '儲存、套用與匯出', ['server/routes/api/alert-designs.js', service('alert-designs'), service('audience-art'), js('alert-publication')], 'POST /api/alert-designs', 'GET /api/alert-designs/:id/export'),
      hub('事件與圖層', '共用變數、條件和畫筆', [js('alert-events'), js('alert-convert'), js('alert-design'), js('alert-brush'), js('alert-brush-ink'), js('alert-brush-data'), js('alert-conditions'), js('alert-rules')]),
      hub('排程與重連', '通知佇列和常駐畫面', [handler('overlay-show'), service('overlay-show'), 'server/routes/api/audience.js'], 'audience:boards', 'overlay-show:test', 'overlay-show:status', 'POST /api/audience/stop-all'),
      output('直播畫面', '合併或分開輸出', [js('overlay-show'), js('audience-canvas'), 'public/display.html', 'public/audience-overlay.html'], 'overlay-show:play', 'audience:boards'),
      output('共用舞台', '逐格、連續與常駐播放', ['public/alert-show/stage.html', 'public/alert-show/stage-boot.js', 'public/alert-show/stage.js', 'public/alert-show/design-stage.js', 'public/alert-show/design-live.js', 'public/alert-show/design-draw.js']),
      output('官方作品', '公開圖層與網頁試用', ['tools/register-alert-template.js', 'public/alert-show/official.json', 'tools/alert-demo/build.js']),
    ],
  },
  {
    id: 'separation', name: 'AI 人聲分離', short: 'AI 人聲分離', tag: 'SEPARATION',
    note: '從各入口追到分離任務、推論與進度更新。Python 與 GPU 這一段保留人工核對路徑。',
    review: ['直播中同時有 OBS 和 VTS 時，排程、顯存與掉幀情況如何？', '取消、失敗和完成後，媒體庫、播放清單與練唱頁是否都反映最新狀態？'],
    tests: /ai-separation-|library-separation|home-separation|practice-separation|separation-worker/,
    nodes: [
      input('首頁與媒體庫', '單首與批次分離', [js('home-ai-separation-panel'), js('media-library')], 'POST /api/library/:id/separate', 'playlist', 'AiSeparation.subscribe'),
      input('練唱準備', '取得伴奏', [js('app-practice')], 'POST /api/library/:id/separate', 'AiSeparation.subscribe'),
      input('直播狀態', '歌單與連線變化', [js('ai-separation-client')], 'setlist:update', 'state:sync'),
      hub('分離任務', '啟動、取消與排程', ['server/routes/api/separation.js', service('ai-separation-jobs')], 'POST /api/library/:id/separate', 'POST /api/library/:id/separate/cancel', 'separation:progress'),
      output('原版模型', 'Python 與 GPU', [service('ai-separation'), 'ai/supervisor.py', 'ai/worker.py', 'ai/kim_cuda.py', 'ai/kim_stream.py']),
      output('進度與結果', '回報至操作面板', [js('ai-separation-client'), service('separation-timing')], 'separation:progress', 'AiSeparation.subscribe', 'POST /api/library/:id/separate/cancel'),
      output('自動對時', '人聲與時間軸', [service('auto-sync'), handler('lyrics'), js('auto-sync')], 'POST /api/library/:id/separate', 'offset:auto', 'offset:auto-progress'),
    ],
  },
  {
    id: 'practice', name: '練唱與直播疊加', short: '練唱與疊加', tag: 'PRACTICE',
    note: '練唱畫面、評分和 OBS 疊加來源共用一段演唱進度，也會受暫停與緊急隱藏影響。',
    review: ['OBS 中途加入或重連時，歌曲、分數和時間是否一致？', '暫停、結算、緊急隱藏與重新顯示如何互相影響？'],
    tests: /practice-(overlay|playback|server|showcase|tail-score|card-drops)/,
    nodes: [
      input('音高與評分', '練唱引擎', [js('practice/practice-engine'), js('practice/practice-scoring')]),
      input('練唱面板', '演唱進度與結算', [js('app-practice'), js('practice-clock')], 'practice:overlay', 'practice:scored', 'practice:verdict'),
      hub('練唱訊息', '轉送與重連快照', [socket, service('practice-overlay')], 'practice:overlay', 'practice:scored', 'practice:verdict'),
      output('OBS 練唱', '/practice-overlay', [js('practice-overlay'), 'public/practice-overlay.html'], 'practice:overlay', 'emergency:hide'),
      output('練唱卡片', '結算與收集', ['server/routes/practice-cards.js', service('practice-card-drops'), js('app-practice-cards')], 'currentTrackStarted'),
    ],
  },
];
