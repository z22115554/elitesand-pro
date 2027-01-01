/**
 * 新功能的 NEW 標記（2026-10-28 使用者要求：新功能都要標 NEW，讓使用者知道更新了什麼）
 *
 * 範圍（2026-12-24）：跟上一個正式版比。整個功能還沒發布過就只標總入口，裡面的項目不另外標。
 * 用法：在元素加 data-new-feature="<功能代號>"，並在下面 FEATURES 登記上線日期。
 * - 標記是紅色小圓點（2026-12-07 擁有者：NEW 一律改成圓點，而且不能把旁邊的東西擠開）。
 *   一律放進元素最後面：按鈕、分頁這類方塊疊在右上角、不佔版面（panel.css），文字標籤則緊跟在字後面。
 *   元素內有 [data-new-badge-slot] 時放進那裡（整張卡片標 NEW、標記放在標題旁）。
 *   只有放不進去的（輸入框、選單）和停用中的按鈕（點不到裡面的圓點）才放在元素後面。
 *   文字會被整段改寫的元素（i18n 換語言、程式改按鈕字）圓點被洗掉時，會自己補回去；
 *   舊的 data-new-placement="after" 不再需要，留著也沒關係。
 * - 使用者點過任一個同代號的元素、在裡面改了設定，或用了它所屬 <label> 對應的控制項（例如下拉選單）後，
 *   該功能的 NEW 全部消失；每台裝置各自記在 localStorage（純介面提示，
 *   不是歌詞／歌單設定，鐵則 4 不適用）。
 * - 上線超過 SHOW_DAYS 天自動不再顯示，沒人點的功能也不會一直掛著 NEW。
 * - 動態產生的元素（例如 import-prefs.js 建的開關）在這支之前載入即可；之後才出現的可呼叫 NewBadges.scan()。
 */
(function () {
  'use strict';

  const FEATURES = {
    'stage-spout-source': '2026-12-30',
    'playlist-mark-unplayed': '2026-12-29',
    'alert-designer': '2026-12-31',
    'follow-show': '2026-12-31', // 觀眾演出 › Twitch 新追隨
    'feedback-attachments': '2026-12-31',
    'vocal-tune': '2026-12-26', // 人聲混音的即時修音（關閉／輕修／重修）
    'vocal-harmony': '2026-12-30', // 修音的和聲與伴奏讓位
    'live-stage': '2026-12-22',
    'template-dewdrop': '2026-12-24', // 歌詞模板「露珠匯流」
    'template-beatblocks': '2026-12-24', // 歌詞模板「撞拍積木」
    'mini-player-volume': '2026-12-17',
    'practice-cards': '2026-12-16',
    'vocal-desk': '2026-12-16',
    'youtube-account-backup': '2026-12-10', // 直播匯入單次帳號備援
    'setlist-previews': '2026-12-12', // 歌單版型選擇器的靜態預覽縮圖與「預覽縮圖」開關
    'setlist-single-mode': '2026-12-12', // 歌單畫面所有一般模板的「顯示模式：完整清單／單曲」與切歌轉場
    'machine-backup': '2026-12-12', // 設定 › 元件與更新的「換機備份與還原」卡片（本機匯出 .zip 與啟動前安全還原）
    'song-key-presets': '2026-12-08', // 變調旁的男調／女調
    'song-key-personal': '2026-12-08', // 變調旁的適合我的調
    'audio-viz': '2026-12-05',  // 音波背景（歌詞後景來源畫的頻譜圖形：圓環／底部波浪／鏡射長條，所有模板都能用）
    'player-mode': '2026-12-04', // 頂部「直播｜播放」切換：播放模式（播放器＋歌詞輸出）
    'lyrics-word-timing': '2026-12-04', // 歌詞時間軸編輯：改字（逐字時間跟著搬）、逐字時間（邊聽邊敲、微調、平均分配）
    'ai-storage': '2026-11-28', // 設定 › 元件與更新的「AI 元件存放位置」卡片（Windows 桌面版：位置、空間、搬移、移除）
    'custom-templates': '2026-11-26', // 匯入客製歌詞模板（模板選擇器下方「匯入客製模板…」）
    'template-previews': '2026-11-26', // 歌詞模板選擇器：每個模板都有動態預覽
    'template-preview-toggle': '2026-11-28', // 歌詞模板選擇器標題列的「動態預覽」開關（關掉＝只有文字的小卡）
    'setlist-layout-panel': '2026-11-25', // 歌單頁預覽的「排版模式」：拖歌單面板框的位置與大小
    'preview-layout-drag': '2026-11-25', // 畫面頁預覽的「排版模式」：直接拖歌詞位置
    'donation-show': '2026-12-10',     // 觀眾演出卡片「斗內時演出」開關
    'donation-show-tab': '2026-12-10', // 演出與門檻視窗的「斗內」分頁（分級、試播、手動斗內、NekoLive）
    'outro-pause-finish': '2026-11-23', // 直播頁清單下方「尾奏暫停後自動收尾」秒數
    'precise-sync': '2026-11-12',  // 精準對時元件（設定 › 下載工具卡，中文歌逐句校正）
    'auto-sync': '2026-10-28',     // 自動對時（對齊第一句旁、匯入後自動對時）
    'import-prefs': '2026-10-28',  // 加歌框下方「匯入後：…」設定
    'setlist-minimal': '2026-11-10',  // OBS 極簡歌單版型
    'setlist-now-playing': '2026-11-22',  // OBS 單曲看板版型（只顯示正在唱＋待機文字）
    'setlist-idle-slot': '2026-12-01',     // 各歌單版型沒播歌時「正在播放」那格顯示待機文字
    'prompter-translation': '2026-11-11', // 跟唱視圖顯示雙語歌詞的譯文
    'library-word-upgrade': '2026-11-11', // 歌曲庫「逐句歌詞」篩選與批次升級成逐字
    'library-edit-meta': '2026-11-11',    // 歌曲庫直接改歌名／歌手
    'song-notes': '2026-11-12',           // 跟唱視圖的歌曲筆記（整首＋逐句，主播私用）
    'live-preview': '2026-11-10',     // 直播頁可收合的歌詞預覽
    'jizura-horror-level': '2026-11-26', // 文字PV 恐怖濃度（點綴／濃厚）與恐怖配色
    'jizura-interlude': '2026-11-26',    // 文字PV 間奏畫面（倒數與圓環／只有圓環／不顯示／數拍格）
    'jizura-back-layer': '2026-11-26',   // 文字PV 後景層（放在角色下面的第二個 OBS 來源）
    'jizura-back-mode': '2026-12-01',    // 文字PV 後景方案：背景＋背後大字／背景＋文字PV 置中
    'jizura-back-seed': '2026-12-01',    // 文字PV 後景「置中PV」跟前景同一組或另一組演出（種子）
    'jizura-back-interlude': '2026-12-01', // 文字PV 後景「置中PV」的間奏畫面獨立選
    'jizura-placement-bottom': '2026-12-01', // 文字PV 版位「下半」（頭臉框以下）
    'jizura-layer-size': '2026-12-01',   // 排版模式：文字PV 前景／後景整層大小與頭臉框
    'jizura-original': '2026-11-26',     // 文字PV 聲嶼原創部件
    'jizura-flashy': '2026-11-26',       // 文字PV 閃爍類效果（預設關）
    'jizura-flair': '2026-11-26',        // 文字PV 華麗度（內斂／華麗／全開）＋節拍與音量
    'jizura-optin': '2026-11-11',     // 文字PV 自選部件（高耗能、大面積、恐怖風）
    'jizura-parts': '2026-11-10',     // 文字PV 部件範圍（標準／擴充）
    'quick-templates': '2026-11-10',
    'template-memory': '2026-11-10',  // 記住每首歌的歌詞模板  // 快捷歌詞模板（直播頁「歌詞模板」區＋快捷鍵）
    'per-song-volume': '2026-11-09',  // 記住每首歌的音量
    'overlay-show': '2026-11-09',     // 觀眾演出卡片（點歌明信片、揪團感謝，含各自外觀與位置）
    'overlay-show-nav': '2026-11-09', // 公開點歌頁分頁入口（裡面多了觀眾演出）
    'alert-show': '2026-11-12',       // 訂閱與贈訂演出（含揪團全畫面演出、門檻與演出勾選）
    'alert-show-nav': '2026-11-12',   // 公開點歌頁分頁入口（裡面多了訂閱與贈訂演出）
    'spout-gpu': '2026-11-09',        // Spout 輸出用的顯示卡
    'spout-back': '2026-12-01',       // Spout 同時輸出文字PV 的後景（第二個 Sender）
    'practice-score-mode': '2026-11-07', // 練唱評分模式（寬鬆／嚴格）
    'practice-obs-url': '2026-11-07', // 設定 › OBS 與連線的練唱畫面網址
    'practice': '2026-10-28',      // 頂層「練唱」分頁（音軌評分＋OBS 練唱疊加層）
    'practice-loop': '2026-10-31', // 練唱 A–B 循環
    'practice-echo-cancel': '2026-10-31', // 練唱回音消除（試用）
    'practice-review': '2026-10-31', // 練唱回饋（弱句、個人成績比較）
    'practice-challenge': '2026-10-31', // 練唱觀眾挑戰
    'library-batch-practice': '2026-10-31', // 歌曲庫批次建立練唱音軌
    'practice-mic-gain': '2026-10-30', // 練唱麥克風增益
    'import-practice': '2026-10-29', // 匯入後「練唱音高」
  };
  const SHOW_DAYS = 60;
  const KEY = 'elitesand.newFeaturesSeen';

  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { seen = {}; }

  function active(id) {
    const since = FEATURES[id];
    if (!since || seen[id]) return false;
    return Date.now() - Date.parse(`${since}T00:00:00`) < SHOW_DAYS * 86400000;
  }

  function markSeen(id) {
    if (seen[id]) return;
    seen[id] = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch (_) { /* 只在這次有效 */ }
    document.querySelectorAll(`.new-badge[data-feature="${id}"]`).forEach((badge) => badge.remove());
  }

  const badgeSelector = (id) => `.new-badge[data-feature="${id}"]`;
  function hasBadge(el, id) {
    return !!(el.querySelector(badgeSelector(id)) || el.nextElementSibling?.matches(badgeSelector(id)));
  }

  function placeBadge(el, id) {
    const badge = document.createElement('span');
    badge.className = 'new-badge';
    badge.dataset.feature = id;
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', 'NEW');
    // 點圓點本身也算看過（2026-11-28 使用者：A–B 循環的 NEW 點不掉）
    badge.addEventListener('click', (event) => {
      // 關掉提示不等於使用功能：避免啟動外層按鈕或 label 對應的控制項。
      event.preventDefault();
      event.stopPropagation();
      markSeenAndRefresh(id);
    });
    const slot = el.querySelector('[data-new-badge-slot]');
    // 會被停用的按鈕（例如練唱還沒準備好時的 A–B 循環）：停用時整顆按鈕連點擊事件都收不到，
    // 圓點放在裡面就永遠點不掉，所以改放在按鈕後面；輸入框、選單本身放不進子元素
    const outside = el.matches('input, select, textarea') || (el.matches('button') && el.disabled);
    if (slot) slot.append(badge);
    else if (outside) { badge.classList.add('new-badge--after'); el.after(badge); }
    else el.append(badge);
  }

  function scan(root = document) {
    root.querySelectorAll('[data-new-feature]').forEach((el) => {
      const id = el.dataset.newFeature;
      if (!el.dataset.newBadgeBound) {
        el.dataset.newBadgeBound = '1';
        const seenNow = () => markSeen(id);
        el.addEventListener('click', seenNow);
        el.addEventListener('change', seenNow);
        // 標記掛在 label 文字上時，使用者實際操作的是 label 對應的選單／輸入框，點那個也要算看過。
        const control = el.closest('label')?.control;
        if (control && !el.contains(control)) {
          control.addEventListener('change', seenNow);
          control.addEventListener('click', seenNow);
        }
      }
      // 已經有圓點的不重複放；文字被整段改寫、圓點跟著不見的，在這裡補回去
      if (!active(id) || hasBadge(el, id)) return;
      placeBadge(el, id);
    });
  }

  // ── 往外冒泡：功能藏在收合區、選單、分頁、設定分類或另一個頁面裡時，沿路每一道「門」也標 NEW ──
  // （2026-11-23 使用者回報：「記住每首歌的音量」的 NEW 在收合的「音訊」裡，不打開根本不知道有新功能）
  // 門上插的是 .new-badge--door；有些按鈕的文字會被 i18n 整段改寫，所以換語言後重新補一次。
  function doorsFor(el) {
    const doors = [];
    // 縮圖庫只露前 6 個，其餘收在「全部 N 種」：元素本身就是被收起的卡片時，門是那顆按鈕
    if (el.classList.contains('oslim-folded')) {
      const more = el.closest('.oslim-section')?.querySelector('.oslim-more');
      if (more) doors.push(more);
    }
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.tagName === 'DIALOG') {
        const opener = openerOf(node);
        return opener ? [...doors, opener, ...doorsFor(opener)] : doors;
      }
      // 收合區塊 <details>：摘要列
      if (node.tagName === 'DETAILS') {
        const summary = node.querySelector(':scope > summary');
        if (summary && !summary.contains(el)) doors.push(summary);
      }
      // live-slim 的 ⋯ 彈出選單：觸發按鈕
      if (node.classList.contains('lslim-pop')) {
        const trigger = node.parentElement && node.parentElement.querySelector(':scope > button');
        if (trigger) doors.push(trigger);
      }
      // aria 分頁面板：對應的分頁按鈕
      if (node.id && node.getAttribute('role') === 'tabpanel') {
        document.querySelectorAll(`[aria-controls="${node.id}"]`).forEach((tab) => doors.push(tab));
      }
      // 設定工作區的分組：同一個工作區裡的分組按鈕（一張卡可同屬多組）
      if (node.dataset.settingsWorkspaceGroup) {
        const root = node.closest('.settings-workspace') || document;
        node.dataset.settingsWorkspaceGroup.split(/\s+/).forEach((group) => {
          root.querySelectorAll(`[data-settings-workspace-tab="${group}"]`).forEach((tab) => doors.push(tab));
        });
      }
      // 歌詞畫面／歌單畫面右側面板的分頁（output-slim.js：面板沒有 id／aria-controls，用 data-oslim-tab 對應 .oslim-tab）
      if (node.dataset.oslimTab && node.parentElement) {
        node.parentElement.querySelectorAll(`.oslim-tab[data-tab="${node.dataset.oslimTab}"]`).forEach((tab) => doors.push(tab));
      }
      // 系統設定的分類（settings-slim.js 標的）
      if (node.dataset.sslimCategory) {
        document.querySelectorAll(`.sslim-cat[data-sslim-cat="${node.dataset.sslimCategory}"]`).forEach((btn) => doors.push(btn));
      }
      // 整個頁面：頂部分頁，次級分頁再加上它的上層分頁
      if (node.classList.contains('view') && node.dataset.view) {
        const item = document.querySelector(`.nav-item[data-nav="${node.dataset.view}"]`);
        if (item) {
          doors.push(item);
          const parent = item.dataset.parent && document.querySelector(`.nav-item[data-nav="${item.dataset.parent}"]`);
          if (parent) doors.push(parent);
        }
      }
    }
    return doors;
  }

  // 獨立視窗（例如人聲混音）：門是用 aria-controls 指到它的那顆按鈕
  const openerOf = (dialog) => dialog.id && document.querySelector(`[aria-haspopup="dialog"][aria-controls="${dialog.id}"]`);

  const visibleBadge = (node) => [...node.querySelectorAll('.new-badge:not(.new-badge--door), .nav-new-badge')]
    .some((badge) => !badge.hidden && badge.getClientRects().length > 0);

  // ── 可達性：只有「打開門就看得到」的功能才讓門亮 NEW ──
  // （2026-12-07 使用者回報：頂部「畫面」一直亮 NEW，進去卻找不到任何 NEW。原因是門沒檢查元素本身會不會被別的原因藏起來：
  //   文字PV 的欄位依模板 hidden、Spout 卡片沒偵測到 Spout 時 hidden、標題列的預覽開關被 CSS 一律隱藏……
  //   這些不是點分頁／展開收合區就會出現的，門不該為它們亮。）
  // 做法：從元素往上走，遇到被藏起來的祖先（hidden 屬性或 display:none）時，只有它本身是「門的容器」
  // （非使用中的頁面／分頁面板、收合的 <details>、⋯ 選單、設定分組／分類、被收進「全部 N 種」的縮圖）才算可達；
  // 其他原因（依模板／平台／季節的條件隱藏）一律不可達。
  function hiddenByDoor(node) {
    const parent = node.parentElement;
    if (node.tagName === 'DIALOG') {
      const opener = openerOf(node);
      return !!opener && reachable(opener);
    }
    // 收合的 <details> 內容不會有 display:none，這裡處理的是 CSS 把內容區整塊藏起來的情況（例如 .oslim-intent-body）
    if (parent && parent.tagName === 'DETAILS' && !parent.open) return true;
    if (node.classList.contains('view')) return !!node.dataset.view && !node.hidden && !!document.querySelector(`.nav-item[data-nav="${node.dataset.view}"]`);
    if (node.id && node.getAttribute('role') === 'tabpanel') return !!document.querySelector(`[aria-controls="${node.id}"]`);
    if (node.dataset.oslimTab) return !!node.parentElement?.querySelector(`.oslim-tab[data-tab="${node.dataset.oslimTab}"]`);
    if (node.classList.contains('lslim-pop')) return true;
    // 設定分組／分類是用 class 藏的；卡片本身又掛 hidden 屬性的（例如只有 Windows 桌面版才有的 AI 元件存放位置）是平台條件，不是門
    if (node.dataset.settingsWorkspaceGroup || node.dataset.sslimCategory) return !node.hidden;
    // 縮圖庫只露前 6 個，其餘收在「全部 N 種」按鈕後面；搜尋過濾是暫時的，不算永久藏起
    if (node.classList.contains('oslim-folded') || node.classList.contains('oslim-search-off')) return true;
    return false;
  }

  function reachable(el) {
    for (let node = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (!node.hidden && getComputedStyle(node).display !== 'none') continue;
      if (!hiddenByDoor(node)) return false;
    }
    return true;
  }

  function refreshDoors() {
    document.querySelectorAll('.new-badge--door').forEach((badge) => badge.remove());
    const marked = new Set();
    document.querySelectorAll('[data-new-feature]').forEach((el) => {
      if (!active(el.dataset.newFeature)) return;
      if (!reachable(el)) return;
      doorsFor(el).forEach((door) => {
        if (marked.has(door)) return;
        // 已經展開的收合區塊：裡面的 NEW 都看得到了，摘要列不再掛（2026-11-28 使用者：展開了 NEW 還在、按不掉）
        if (door.tagName === 'SUMMARY' && door.parentElement && door.parentElement.open) return;
        // 已經選著的分頁：它的內容就攤在底下，裡面的 NEW（或更深一層的門）自己會顯示，分頁不再掛
        if (door.getAttribute('aria-selected') === 'true' || door.classList.contains('oslim-tab') && door.classList.contains('is-active')) return;
        // 門本身已經看得到自己的 NEW（例如摘要列就是另一個新功能）就不再疊一個
        // （開啟視窗的按鈕例外：自己的 NEW 看過以後，視窗裡又有新功能時仍要提示）
        const seenOpener = door.matches('[aria-haspopup="dialog"]') && !active(door.dataset.newFeature);
        if ((door.matches('[data-new-feature]') && !seenOpener) || visibleBadge(door)) return;
        marked.add(door);
        const badge = document.createElement('span');
        badge.className = 'new-badge new-badge--door';
        badge.setAttribute('aria-hidden', 'true');
        door.append(badge);
      });
    });
  }

  const markSeenAndRefresh = (id) => { markSeen(id); refreshDoors(); syncClearButton(); };

  // 「說明」視窗的「清除所有 NEW」（2026-12-07 使用者：還是要有一鍵清掉的辦法）：所有功能記成看過，畫面上的 NEW 全收掉
  const anyActive = () => Object.keys(FEATURES).some(active);
  function clearAll() {
    const now = Date.now();
    Object.keys(FEATURES).forEach((id) => { if (!seen[id]) seen[id] = now; });
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch (_) { /* 只在這次有效 */ }
    document.querySelectorAll('.new-badge').forEach((badge) => badge.remove());
    refreshDoors();
    syncClearButton();
  }
  const clearBtn = document.getElementById('help-clear-new');
  function syncClearButton() {
    if (clearBtn) clearBtn.disabled = !anyActive();
  }
  if (clearBtn) clearBtn.addEventListener('click', clearAll);
  syncClearButton();

  scan();
  // 各頁的版面整理（*-slim.js）在這支之後才把元素搬進選單／分類；等同步腳本跑完再算一次，載入完成後再補一次
  setTimeout(refreshDoors, 0);
  window.addEventListener('load', refreshDoors);
  window.addEventListener('i18n:change', () => setTimeout(() => { scan(); refreshDoors(); }, 0));
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-new-feature]')) setTimeout(refreshDoors, 0);
  });
  // 收合區塊開／關：toggle 不會冒泡，用捕獲階段接
  document.addEventListener('toggle', (event) => {
    if (event.target && event.target.tagName === 'DETAILS') refreshDoors();
  }, true);
  // 條件顯示的欄位（換模板、偵測到 Spout、季節開關）在別的程式裡用 hidden／class／style 切換，
  // 沒有事件可接；監看這幾個屬性，只在變動的節點跟某個使用中的功能元素有祖孫關係時，才合併成一次延後重算。
  let watchTimer = 0;
  let restoreTimer = 0;
  function watchVisibility() {
    if (typeof MutationObserver !== 'function' || !document.body) return;
    new MutationObserver((records) => {
      // 元素的文字被整段改寫（例如換語言、按鈕字變成「對時中…」），裡面的圓點跟著被拿掉：延後補回去
      if (!restoreTimer && records.some((r) => r.type === 'childList' && [...r.removedNodes].some((n) => n.nodeType === 1
        && n.classList.contains('new-badge') && !n.classList.contains('new-badge--door') && active(n.dataset.feature)))) {
        restoreTimer = setTimeout(() => { restoreTimer = 0; scan(); refreshDoors(); }, 60);
      }
      if (watchTimer) return;
      if (!records.some((r) => r.type === 'attributes')) return;
      const els = [...document.querySelectorAll('[data-new-feature]')].filter((el) => active(el.dataset.newFeature));
      if (!els.length) return;
      const related = records.some((r) => r.type === 'attributes' && !r.target.classList?.contains('new-badge') && els.some((el) => r.target.contains(el)));
      if (!related) return;
      watchTimer = setTimeout(() => { watchTimer = 0; refreshDoors(); }, 120);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style', 'open'] });
  }
  watchVisibility();
  window.NewBadges = Object.freeze({ scan, markSeen: markSeenAndRefresh, refreshDoors, doorsFor, reachable, clearAll });
})();
