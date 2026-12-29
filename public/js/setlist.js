/**
 * Setlist OBS 疊加頁前端 — 多版型(layout)架構
 *
 * 同一套 socket 資料（已唱 past / 現在 current / 接下來 upcoming）驅動多種版型：
 *   清單型（classic / cards / simple / terminal / billboard / signal / index）
 *     ——「來源即畫布」：OBS Browser Source 的實際寬高就是版面框，字級與間距由 --sl-fit
 *       等比帶動、列數依高度自動增減。使用者不需要調像素寬度，拉 OBS 來源即可。
 *   場景型（timeline / diagonal / constellation）：全幅 16:9 舞台，維持絕對像素語意。
 * 版型由 ?layout= 初始、socket setlist:layout 即時切換。
 */
(function () {
  'use strict';

  const rootEl = document.getElementById('setlist-root');
  const t = (key, values) => (
    typeof window !== 'undefined' && window.I18n ? window.I18n.t(key, values) : key
  );

  // 目前資料模型（normalize 後）與版型
  let model = { active: false, startedAt: null, past: [], current: null, upcoming: [] };
  let layoutId = 'classic';
  const q = new URLSearchParams(location.search);
  const isPreviewClient = q.get('preview') === '1';
  const previewActivity = isPreviewClient ? q.get('activity') : null;

  // ─── 來源即畫布（清單型模板）───
  // OBS Browser Source 的實際寬高就是歌單的版面框：來源拉多大，歌單就排多大。
  // 沒有第二種輸出模式，也沒有 URL 參數——同一個 /setlist 網址在任何來源尺寸都成立。
  // 場景版（timeline / diagonal / constellation）不走這條，維持原本的全幅舞台行為。
  const FILL_LAYOUTS = new Set(['classic', 'cards', 'simple', 'terminal', 'billboard', 'signal', 'index', 'label', 'glow', 'round', 'pager', 'haunt', 'flap', 'note', 'now-playing', 'minimal-board']);
  // 長歌單只在有直向清單的模板循環捲動。卡片／索引／排行榜／終端機維持裁列；
  // simple 與 signal 是固定版位，只顯示現在與下一首，沒有可捲動的直向隊列。
  const AUTO_SCROLL_QUEUE_LAYOUTS = new Set(['classic', 'label', 'glow', 'round', 'pager', 'haunt']);
  // 尺度基準：來源正好是 460×320 時 fit = 1，也就是設定裡的 px 數字＝實際像素；
  // 更大的來源等比放大字級與間距（原生字級，不是把小元件 transform 放大）。
  // 基準訂在這裡是實測校準過的：直播常用的 600×1080 直式來源會得到 fit ≈ 1.3
  // （清單列約 17px、正播標題約 26px），與 karaoke-helper 同尺寸的固定 17／24px 相當。
  // 訂太大（第一版是 720×560）會讓同一個來源只剩 10.8px，實機上根本看不清楚。
  const FIT_REF_W = 460, FIT_REF_H = 320, FIT_MIN = 0.85, FIT_MAX = 3.2;
  let fitFactor = 1;

  // 清單型模板：有「已唱／未唱」兩個區塊，各自可由設定開關。
  // 單點式（signal 舞台訊號、simple 極簡兩排）版位固定、只呈現現在＋少量待播，不吃這組設定。
  const SECTIONED_LAYOUTS = new Set(['classic', 'cards', 'terminal', 'billboard', 'index', 'label', 'glow', 'round', 'pager', 'haunt']);
  // 16 款現行一般模板皆支援「單曲模式」與共用切歌轉場（單曲看板沿用自己的十款外觀；三款暫停場景模板先不啟用）。
  const SINGLE_MODE_CAPABLE = new Set([
    'classic', 'cards', 'simple', 'round', 'minimal-board',
    'signal', 'flap', 'film', 'billboard',
    'terminal', 'index', 'pager',
    'label', 'note', 'glow', 'haunt',
  ]);
  const SINGLE_ANIM_GROUP = Object.freeze({
    classic: 'fade-up', cards: 'fade-up', simple: 'fade-up', round: 'fade-up', 'minimal-board': 'fade-up',
    signal: 'slide-h', billboard: 'slide-h',
    flap: 'slide-v', film: 'slide-v',
    terminal: 'step', index: 'step', pager: 'step',
    label: 'card-glow', note: 'card-glow', glow: 'card-glow', haunt: 'card-glow',
  });
  let effectiveSingleMode = false;

  function isFillLayout() { return FILL_LAYOUTS.has(layoutId); }
  function isSectionedLayout() { return SECTIONED_LAYOUTS.has(layoutId); }
  function isSingleMode() { return effectiveSingleMode && SINGLE_MODE_CAPABLE.has(layoutId); }
  function usesAutoScrollQueues() { return !isSingleMode() && AUTO_SCROLL_QUEUE_LAYOUTS.has(layoutId); }
  // key 名稱的 classic 前綴是歷史包袱，實際適用五個清單型模板（見 schema 註解）。
  function showDone() { return !isSingleMode() && (!isSectionedLayout() || curStyle.classicShowDone !== false); }
  function showWait() { return !isSingleMode() && (!isSectionedLayout() || curStyle.classicShowUpcoming !== false); }

  function syncOutputMode() {
    document.documentElement.dataset.slFit = isFillLayout() ? 'fill' : 'scene';
  }

  // 目前來源尺寸對應的縮放係數；使用者的「整體縮放」折進來（不再用 transform 放大點陣）。
  function measuredFit() {
    if (!isFillLayout()) return 1;
    const w = rootEl.clientWidth || window.innerWidth || FIT_REF_W;
    const h = rootEl.clientHeight || window.innerHeight || FIT_REF_H;
    const raw = Math.min(w / FIT_REF_W, h / FIT_REF_H);
    const userScale = Number(curStyle.scale) > 0 ? Number(curStyle.scale) : 1;
    return Math.min(FIT_MAX, Math.max(FIT_MIN, raw)) * userScale;
  }

  // ─── 歌單面板框（排版模式在預覽裡拖出來的位置與大小）───
  // 有設定時，#setlist-root 從「填滿整個來源」改成框的位置與大小；填滿型版型的 fit 本來就量
  // rootEl 的寬高，所以版型會在框裡用同一套縮放與排版重排，不必逐一改各版型的樣式。
  // 沒設定（預設、舊設定）時完全不碰 rootEl 的 inline style，畫面跟以前一樣。
  let panelKey = '';
  const NARROW_PANEL_W = 560;
  // 筆記本（note）的紙張有最小寬度；框比紙張窄時整張等比縮到放得下（以上緣中心為基準），
  // 沒有框時不處理（維持原本行為）。
  function fitNoteSheet() {
    const sheet = layoutId === 'note' ? rootEl.querySelector('.note-sheet') : null;
    if (!sheet || typeof sheet.getBoundingClientRect !== 'function') return;
    sheet.style.removeProperty('transform');
    sheet.style.removeProperty('transform-origin');
    if (!document.documentElement.hasAttribute('data-sl-panel')) return;
    const avail = rootEl.clientWidth;
    const w = sheet.offsetWidth;
    if (avail > 0 && w > avail) {
      sheet.style.setProperty('transform', `scale(${Math.round((avail / w) * 1000) / 1000})`);
      sheet.style.setProperty('transform-origin', 'top center');
    }
  }
  function applyPanelRect() {
    const schema = window.SetlistStyleSchema;
    const rect = schema && typeof schema.resolvePanel === 'function'
      ? schema.resolvePanel(curStyle, window.innerWidth, window.innerHeight) : null;
    const key = rect ? `${rect.left},${rect.top},${rect.width},${rect.height}` : '';
    if (key === panelKey) return false;
    panelKey = key;
    const html = document.documentElement;
    // 窄版排法（signal）原本看來源寬度（@media max-width: 560px）；有框時改看框寬。
    html.toggleAttribute('data-sl-narrow', !!rect && rect.width <= NARROW_PANEL_W);
    if (!rect) {
      html.removeAttribute('data-sl-panel');
      ['inset', 'left', 'top', 'width', 'height'].forEach((p) => rootEl.style.removeProperty(p));
      html.style.removeProperty('--sl-avail-w');
      html.style.removeProperty('--sl-avail-h');
      return true;
    }
    html.setAttribute('data-sl-panel', '');
    rootEl.style.setProperty('inset', 'auto');
    rootEl.style.setProperty('left', `${rect.left}px`);
    rootEl.style.setProperty('top', `${rect.top}px`);
    rootEl.style.setProperty('width', `${rect.width}px`);
    rootEl.style.setProperty('height', `${rect.height}px`);
    // 少數版型用 100vw 限制最大寬度；有框時改成框寬（見 setlist.css 的 --sl-avail-w）。
    html.style.setProperty('--sl-avail-w', `${rect.width}px`);
    html.style.setProperty('--sl-avail-h', `${rect.height}px`);
    return true;
  }

  // ─── 區塊位移（「正在唱」與「清單」各自拖；可分開的版型見 schema 的 BLOCK_LAYOUTS）───
  // 用 CSS 的 translate 屬性（不是 transform）套在兩塊容器上：跟版型原本寫在 transform 上的
  // 旋轉、進出場動畫會疊加而不是互相覆蓋。全部為 0 時不加屬性、不寫變數，畫面跟原本一樣。
  function applyBlockOffsets() {
    const schema = window.SetlistStyleSchema;
    const b = schema && typeof schema.resolveBlocks === 'function' ? schema.resolveBlocks(curStyle, layoutId) : null;
    const html = document.documentElement;
    const moved = !!b && (b.now.x || b.now.y || b.list.x || b.list.y);
    html.toggleAttribute('data-sl-blocks', moved);
    if (!moved) {
      ['--sl-bnx', '--sl-bny', '--sl-blx', '--sl-bly'].forEach((v) => html.style.removeProperty(v));
      return;
    }
    const sx = (window.innerWidth || 1920) / 1920;
    const sy = (window.innerHeight || 1080) / 1080;
    const px = (v, k) => `${Math.round(v * k * 100) / 100}px`;
    html.style.setProperty('--sl-bnx', px(b.now.x, sx));
    html.style.setProperty('--sl-bny', px(b.now.y, sy));
    html.style.setProperty('--sl-blx', px(b.list.x, sx));
    html.style.setProperty('--sl-bly', px(b.list.y, sy));
  }

  // ─── 共用工具（去重：現在統一在 shared-utils.js） ───
  const { escapeHtml } = SharedUtils;
  // 目前套用的時間格式（由 applyStyle 更新）；'mmss' 預設 / 'hmmss' 帶小時 / 'none' 不顯示
  let curTimeFormat = 'mmss';
  let curStyle = {};
  // 由下方 Socket 區塊設定（那裡才宣告 lastRawData）；樣式比資料早到時還是 null，不重繪。
  let rerenderFromRaw = null;
  function fmtOffset(ms) {
    if (curTimeFormat === 'none') return '';
    const t = Math.floor((ms || 0) / 1000);
    const s = t % 60, m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600);
    const p = (n) => String(n).padStart(2, '0');
    if (curTimeFormat === 'hmmss') return `${h}:${p(m)}:${p(s)}`;
    return `${p(Math.floor(t / 60))}:${p(s)}`;
  }
  function hexToRgba(hex, a) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || '');
    if (!m) return 'transparent';
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function relativeLuminance(hex) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || '');
    if (!m) return 0;
    const n = parseInt(m[1], 16);
    const channel = (shift) => {
      const c = ((n >> shift) & 255) / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return channel(16) * 0.2126 + channel(8) * 0.7152 + channel(0) * 0.0722;
  }
  function keyOf(s) { return (s && (s.title || '')) + '|' + (s && (s.artist || '')); }

  // ─── 簡轉繁（opencc-js cn→tw）：與 karaoke.js 同一套轉換邏輯，套用在歌名/歌手名上。
  // 這裡是獨立頁面（歌單 OBS 來源），有自己的 opencc-cn2t.js 載入與轉換快取，不共用 karaoke.js 的實例。
  let s2tEnabled = true; // 預設開啟；實際值以伺服器同步的 lyricSettings.convertTraditional 為準
  let _s2tConv = null;
  function getS2T() {
    if (_s2tConv) return _s2tConv;
    try {
      if (typeof OpenCC !== 'undefined' && OpenCC.Converter) _s2tConv = OpenCC.Converter({ from: 'cn', to: 'tw' });
    } catch (e) { _s2tConv = null; }
    return _s2tConv;
  }
  function s2t(str) {
    if (!s2tEnabled || !str) return str;
    // 日文歌名不轉（有假名）：opencc 會把日文漢字換成中文繁體字形（会いたくて→會いたくて）。
    if (/[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/.test(str)) return str;
    const conv = getS2T();
    if (!conv) return str;
    try { return conv(str); } catch (e) { return str; }
  }

  // 伺服器依歌詞判定是日文歌（ja）就整首不轉：全漢字的日文歌名（千本桜）沒有假名可擋。
  function s2tSong(song, str) {
    return song && song.ja ? String(str || '') : s2t(str || '');
  }

  // socket 資料 → 統一模型
  function normalize(data) {
    data = data || {};
    // 預載只佔「接下來」。已開唱後暫停仍保留目前曲目，舊版未帶此旗標也沿用原判斷。
    if (data.current && data.currentTrackStarted === false) data = { ...data, current: null };
    const songs = Array.isArray(data.songs) ? data.songs : [];
    const upcoming = Array.isArray(data.upcoming) ? data.upcoming : [];
    // 清單中同一首歌可以排多次。已唱紀錄有自己的 entryId，playlistEntryId 才是當初播放的列。
    // 缺少列識別碼的舊資料沿用歌曲 id；已開始的歌曲暫停後仍保留在目前欄。
    const last = songs[songs.length - 1];
    const currentEntryId = data.current?.entryId;
    const pastEntryId = last?.playlistEntryId;
    const lastIsCurrent = last?.id != null && last.id === data.current?.id
      && (!currentEntryId || !pastEntryId || currentEntryId === pastEntryId);
    let current = null, past = songs;
    if (lastIsCurrent) { current = last; past = songs.slice(0, -1); }
    else if (data.current) { current = data.current; past = songs; }
    const pastMapped = past.map((s) => ({ title: s2tSong(s, s.title), artist: s2tSong(s, s.artist), offset: s.offset, key: keyOf(s) }));
    // 調性只跟「正在播放」那首：接在歌手名字後面，所有版型共用同一行，不必每個版型各自排版。
    // 識別用的 key 仍用原本的歌手名字，變調時不會被當成換歌而重播進場動畫。
    const songKey = curStyle.showKey === true && current && data.current && data.current.songKey
      && typeof data.current.songKey.label === 'string' ? data.current.songKey.label.slice(0, 16) : '';
    const currentArtist = current ? s2tSong(current, current.artist) : '';
    const currentTrackEntryId = (typeof data.current?.entryId === 'string' && data.current.entryId)
      || (typeof last?.playlistEntryId === 'string' && last.playlistEntryId)
      || '';
    const baseCurrentKey = current ? keyOf(current) : '';
    const currentTrackKey = current ? (currentTrackEntryId ? `${baseCurrentKey}|${currentTrackEntryId}` : baseCurrentKey) : '';
    return {
      active: !!data.active,
      startedAt: data.startedAt || null,
      showTime: pastMapped.some((s) => (s.offset || 0) > 0), // 時間全 0（未開台）就不顯示時間欄
      past: pastMapped,
      current: current ? {
        title: s2tSong(current, current.title),
        artist: songKey ? (currentArtist ? `${currentArtist} · ${songKey}` : songKey) : currentArtist,
        key: baseCurrentKey,
        trackKey: currentTrackKey,
      } : null,
      // 正在播放（不是暫停）：只給音波、唱片轉盤這類裝飾用。哪首是目前歌曲照上面的 id 判斷，
      // 絕不可拿這個旗標來分組（暫停時歌還沒唱完，見「歌單暫停時仍將目前歌曲保留在正在播放」）。
      playing: !!current && isPlayingFlag(data),
      currentStarted: data.currentTrackStarted === true,
      upcoming: upcoming.map((s) => ({ title: s2tSong(s, s.title), artist: s2tSong(s, s.artist), key: keyOf(s) })),
    };
  }

  // 沒在唱歌時「正在播放」那格的待機文字（單曲看板以外的版型用）。
  // 使用者打開「沒播歌時顯示待機文字」才有值；沒打開回空字串＝照舊（藏起來或顯示下一首）。
  // 單曲看板自己有 nowIdleShow（預設開），其他版型用 idleSlotShow（預設關，更新後畫面不變）。
  function idleSlotText() {
    if (model.current || layoutId === 'now-playing') return '';
    if (isSingleMode()) {
      if (previewActivity === 'idle' || curStyle.idleSlotShow === true) return npIdleText();
      return '';
    }
    if (curStyle.idleSlotShow !== true) return '';
    return npIdleText();
  }
  // 待機那一列：狀態當成「正在播放」放在已唱與未唱之間，但不編號、不算進曲數。
  const IDLE_KEY = '__idle__';
  function idleItem(text, state) {
    return { title: text, artist: '', key: IDLE_KEY, state, idle: true };
  }
  function numberItems(arr, base = 0) {
    let n = base;
    arr.forEach((it) => { it.n = it.idle ? '' : String((n += 1)).padStart(2, '0'); });
  }

  // 攤平成有序清單 + current 索引（給有「視窗/位移」概念的版型用）
  function flat() {
    const arr = [];
    model.past.forEach((s) => arr.push({ ...s, state: 'done' }));
    let cur = -1;
    const idle = idleSlotText();
    if (model.current) { cur = arr.length; arr.push({ ...model.current, state: 'now' }); }
    else if (idle) { cur = arr.length; arr.push(idleItem(idle, 'now')); }
    model.upcoming.forEach((s) => arr.push({ ...s, state: 'wait' }));
    numberItems(arr);
    // 沒有正在播放時，把「接下來第一首」當視覺中心（不高亮）
    const center = cur >= 0 ? cur : Math.min(model.past.length, Math.max(0, arr.length - 1));
    return { arr, cur, center };
  }

  // 場景版已唱/未唱透明度係數：以 schema 預設值（done 35% / wait 55%）為基準 1.0。
  // 場景版的淡出是 JS 依距離排程的階梯值，這裡把使用者設定當「相對倍率」乘上去——
  // 預設值＝外觀完全不變；拉高更清楚、拉低更淡（最終值 clamp 到 0~1）。
  function sceneFadeFactors() {
    // 亮色背景保護啟用時，場景版的遠端文字仍保留可辨識的最低強度；
    // 關閉保護後則完全尊重使用者原本的淡化數值。
    const guarded = curStyle.readabilityGuard !== false;
    const done = guarded ? Math.max(Number(curStyle.doneOpacity ?? 35), 52) : Number(curStyle.doneOpacity ?? 35);
    const wait = guarded ? Math.max(Number(curStyle.waitOpacity ?? 55), 70) : Number(curStyle.waitOpacity ?? 55);
    const fDone = Math.max(0, done / 35);
    const fWait = Math.max(0, wait / 55);
    return { fDone, fWait };
  }
  function sceneFade(base, state, f) {
    if (state === 'now') return base;
    return Math.min(1, base * (state === 'done' ? f.fDone : f.fWait));
  }

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // ═══════════════════════════════════════════
  // classic：毛玻璃三段（支援 theme / style）
  // ═══════════════════════════════════════════
  function applyTheme(t) { document.documentElement.dataset.theme = t || 'glass'; }

  // 完整外觀套用：把目前模板的外觀設定映射到 CSS 變數 / data-attr。
  // 通用套用：把 schema 裡「單一欄位 → 單一 CSS 變數 / data-attr」的欄位自動套用。
  // 多欄位合成一個輸出（如 accent 衍生 4 個變數、cardColor+cardOpacity 合成一個 rgba）
  // 的欄位標了 `composite`，這裡略過，改由 applyStyle 下面對應的 composite 區塊手動處理
  // ——新增一般數值/顏色/開關類欄位時，只要 schema 有寫 cssVar/dataAttr 就會自動生效，
  // 不需要再回來改這個函式。
  /**
   * 重算並寫入 --sl-fit。reapply=true 時連帶把已保存的設定重新套一次
   * （字級/間距是 px × fit，來源尺寸一變就必須重寫）。
   * @returns {boolean} fit 是否真的改變
   */
  function applyFit({ reapply = true, force = false } = {}) {
    const next = measuredFit();
    const changed = Math.abs(next - fitFactor) > 0.001;
    fitFactor = next;
    document.documentElement.style.setProperty('--sl-fit', String(Math.round(next * 1000) / 1000));
    if ((changed || force) && reapply && curStyle && Object.keys(curStyle).length) {
      applyGenericFields(curStyle, document.documentElement, document.documentElement.style);
      if (isFillLayout()) document.documentElement.style.setProperty('--sl-scale', '1');
    }
    return changed;
  }

  // OBS 使用者拉動 Browser Source 尺寸時重排：量測 → 重算 fit → 重繪（重繪才會重新算列數）。
  // 用 timer 而不是 requestAnimationFrame：版面重算不是動畫，且沒有合成畫面的分頁
  // （最小化、隱藏場景、自動化環境）rAF 會停擺，等到再次顯示前都停留在舊尺寸。
  let fitTimer = null;
  function scheduleFit() {
    if (fitTimer) return;
    fitTimer = setTimeout(() => {
      fitTimer = null;
      // 來源尺寸變了，框換算出來的實際位置也要跟著變。
      applyPanelRect();
      applyBlockOffsets();
      const changed = applyFit();
      if (changed || isFillLayout()) renderActive();
    }, 60);
  }

  function applyGenericFields(s, root, r) {
    const schema = window.SetlistStyleSchema;
    if (!schema) return;
    const fill = isFillLayout();
    schema.FIELDS.forEach((f) => {
      const v = s[f.key];
      if (v == null || f.composite) return;
      if (f.cssVar) {
        const fmt = schema.FORMATS[f.cssFormat || f.format];
        // fitScale 欄位在「來源即畫布」模式下乘上目前的 fit：設定值是 720×560 來源時的
        // 實際像素，來源變大變小就等比帶動。場景版 fill=false，完全維持絕對像素。
        if (f.fitScale && fill) r.setProperty(f.cssVar, `${Math.round(Number(v) * fitFactor * 100) / 100}px`);
        else r.setProperty(f.cssVar, f.cssTransform ? f.cssTransform(v) : fmt ? fmt.toCss(v) : String(v));
      }
      if (f.dataAttr) {
        if (f.type === 'boolean') root.toggleAttribute(f.dataAttr, f.invert ? v === false : v === true);
        else root.setAttribute(f.dataAttr, v);
      }
    });
  }

  function backdropOnlyChanged(before, next) {
    if (before.bgColor === next.bgColor && before.bgOpacity === next.bgOpacity) return false;
    const keys = Object.keys(next);
    return keys.length === Object.keys(before).length && keys.every((key) => (
      Object.hasOwn(before, key) && (key === 'bgColor' || key === 'bgOpacity' || before[key] === next[key])
    ));
  }

  function blockOnlyChanged(before, next) {
    const blockKeys = ['blockNowX', 'blockNowY', 'blockListX', 'blockListY', 'blockLink'];
    const keys = Object.keys(next);
    return keys.length === Object.keys(before).length
      && blockKeys.some(key => before[key] !== next[key])
      && keys.every(key => Object.hasOwn(before, key) && (blockKeys.includes(key) || before[key] === next[key]));
  }

  function applyStyle(s, { rerender = true, keepBackdropMotion = false, keepBlockMotion = false } = {}) {
    if (!s || typeof s !== 'object') return;
    const root = document.documentElement;
    const r = root.style;
    const has = (k) => s[k] != null;
    const num = (k, d) => (has(k) ? Number(s[k]) : d);

    // 先更新 curStyle，讓 measuredFit() 讀得到這次的「整體縮放」，再套用會被 fit 帶動的欄位。
    const showKeyChanged = (curStyle.showKey === true) !== (s.showKey === true);
    const backdropOnly = keepBackdropMotion && backdropOnlyChanged(curStyle, s);
    const blockOnly = keepBlockMotion && layoutId === 'classic' && !isSingleMode() && blockOnlyChanged(curStyle, s);
    curStyle = s;
    if (typeof s.timeFormat === 'string') curTimeFormat = s.timeFormat;
    const panelChanged = applyPanelRect();
    applyBlockOffsets();
    const fitChanged = applyFit({ reapply: false });
    applyGenericFields(s, root, r);
    // 填滿模式的縮放已折進 --sl-fit（原生字級），不再疊 transform 放大點陣。
    if (isFillLayout()) r.setProperty('--sl-scale', '1');

    // ── composite：多欄位合成的 CSS 變數（不在通用套用範圍內，schema 標了 composite）──
    // 背板/襯底：bgOpacity 0=透明（場景版看得到背後角色）；同時餵 classic 與場景
    const bgOp = num('bgOpacity', 0) / 100;
    const scrim = bgOp > 0 ? hexToRgba(s.bgColor || '#000000', bgOp) : 'transparent';
    r.setProperty('--sl-user-bg', scrim);
    r.setProperty('--sl-stage-bg', scrim);
    // 文字顏色覆蓋（空＝沿用 textPrimary）。用獨立 --sl-txt-ov，不碰主題變數。
    if (typeof s.textColor === 'string' && s.textColor) {
      r.setProperty('--sl-txt-ov', s.textColor);
      r.setProperty('--sl-title-color', s.textColor); r.setProperty('--sl-rowtitle-color', s.textColor);
    } else {
      r.removeProperty('--sl-txt-ov');
      r.removeProperty('--sl-title-color'); r.removeProperty('--sl-rowtitle-color');
    }
    const parts = [];
    const sh = num('shadowStrength', 0);
    if (sh > 0) parts.push(`0 2px ${sh}px ${s.shadowColor || '#000000'}`);
    const gl = num('glowStrength', 0);
    if (gl > 0) parts.push(`0 0 ${gl}px ${s.glowColor || '#ffd6a5'}`, `0 0 ${gl * 2}px ${s.glowColor || '#ffd6a5'}`);
    r.setProperty('--sl-user-text-shadow', parts.length ? parts.join(', ') : '0 0 0 transparent');
    const sw = num('strokeWidth', 0);
    r.setProperty('--sl-stroke-w', sw > 0 ? `${sw}px` : '0px');
    r.setProperty('--sl-stroke-c', sw > 0 ? (s.strokeColor || '#000000') : 'transparent');

    if (s.accent) {
      r.setProperty('--sl-acc', s.accent);
      r.setProperty('--sl-acc-g', hexToRgba(s.accent, 0.4));
      r.setProperty('--sl-acc-dim', hexToRgba(s.accent, 0.08));
      r.setProperty('--sl-acc-bd', hexToRgba(s.accent, 0.3));
    }
    const primary = s.textPrimary || '#f0ead8';
    const guarded = s.readabilityGuard !== false;
    if (s.textPrimary) {
      r.setProperty('--sl-txt', primary);
      r.setProperty('--sl-txt2', hexToRgba(primary, num('textSec', 70) / 100));
      r.setProperty('--sl-txt3', hexToRgba(primary, num('textDone', 52) / 100));
      r.setProperty('--sl-txt4', hexToRgba(primary, num('textMeta', 62) / 100));
    }
    const cardColor = s.cardColor || '#0b0907';
    const cardOpacity = num('cardOpacity', 93) / 100;
    if (s.cardColor) r.setProperty('--sl-bg-card', hexToRgba(cardColor, cardOpacity));

    // 可讀性保護不蓋整個 OBS 畫面，只替歌單本身建立足夠深（或淺）的襯底與文字層次。
    // 以使用者選的卡片色為主；因此開啟保護仍能看出自己的配色，而非把設定硬改成單一黑色。
    const primaryLuminance = relativeLuminance(s.textColor || primary);
    const cardLuminance = relativeLuminance(cardColor);
    // Guard 開啟時，若使用者剛好選到「亮字＋亮卡」或「暗字＋暗卡」，
    // 讓襯底自動換成另一側的安全色；關閉 Guard 才完全照原始色彩演出。
    const sameSideContrast = guarded && (
      (primaryLuminance >= 0.52 && cardLuminance >= 0.52)
      || (primaryLuminance <= 0.32 && cardLuminance <= 0.32)
    );
    const readableCardColor = sameSideContrast
      ? (primaryLuminance >= 0.52 ? '#0b0907' : '#ffffff')
      : cardColor;
    const primaryIsDark = primaryLuminance < 0.42;
    const safeOpacity = guarded ? Math.max(cardOpacity, 0.78) : cardOpacity;
    const safeSoftOpacity = guarded ? Math.max(Math.min(cardOpacity, 0.88), 0.68) : cardOpacity;
    const borderColor = s.borderColor || primary;
    r.setProperty('--sl-readable-surface', hexToRgba(readableCardColor, safeOpacity));
    r.setProperty('--sl-readable-surface-soft', hexToRgba(readableCardColor, safeSoftOpacity));
    r.setProperty('--sl-readable-border', hexToRgba(borderColor, guarded ? Math.max(num('borderOpacity', 9) / 100, 0.28) : num('borderOpacity', 9) / 100));
    r.setProperty('--sl-readable-shadow', primaryIsDark ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.62)');
    r.setProperty('--sl-readable-text-shadow', primaryIsDark ? '0 1px 10px rgba(255,255,255,0.62)' : '0 2px 12px rgba(0,0,0,0.86)');
    r.setProperty('--sl-readable-txt2', hexToRgba(primary, (guarded ? Math.max(num('textSec', 70), 68) : num('textSec', 70)) / 100));
    r.setProperty('--sl-readable-txt3', hexToRgba(primary, (guarded ? Math.max(num('textDone', 52), 52) : num('textDone', 52)) / 100));
    r.setProperty('--sl-readable-txt4', hexToRgba(primary, (guarded ? Math.max(num('textMeta', 62), 58) : num('textMeta', 62)) / 100));
    r.setProperty('--sl-readable-done-op', String(guarded ? Math.max(num('doneOpacity', 35) / 100, 0.52) : num('doneOpacity', 35) / 100));
    r.setProperty('--sl-readable-wait-op', String(guarded ? Math.max(num('waitOpacity', 55) / 100, 0.7) : num('waitOpacity', 55) / 100));
    r.setProperty('--sl-accent-ink', relativeLuminance(s.accent || '#d9a25c') > 0.42 ? '#17110a' : '#ffffff');
    if (s.borderColor) r.setProperty('--sl-bc', hexToRgba(s.borderColor, num('borderOpacity', 9) / 100));

    // ── 場景版專屬 composite：軸線/節點/分隔線/星點顏色（透明度層次由 JS 先算成 rgba）──
    const axisC = s.tlAxisColor || s.accent || '#d9a25c';
    r.setProperty('--tl-ax-soft', hexToRgba(axisC, 0.25));
    r.setProperty('--tl-ax-mid', hexToRgba(axisC, 0.55));
    r.setProperty('--tl-ax-hi', hexToRgba(axisC, 0.7));
    const dotC = s.tlDotColor || s.accent || '#d9a25c';
    r.setProperty('--tl-dot-c', dotC);
    r.setProperty('--tl-dot-g', hexToRgba(dotC, 0.7));
    r.setProperty('--tl-dot-g2', hexToRgba(dotC, 1));
    const dgC = s.dgLineColor || '#f0ead8';
    r.setProperty('--dg-line-soft', hexToRgba(dgC, 0.12));
    r.setProperty('--dg-line-mid', hexToRgba(dgC, 0.2));
    const cnC = s.cnDotColor || '#ffffff';
    r.setProperty('--cn-dot-c', cnC);
    r.setProperty('--cn-dot-wait', hexToRgba(cnC, 0.4));
    r.setProperty('--cn-dot-done', hexToRgba(cnC, 0.15));
    const cnG = s.cnGlowColor || s.accent || '#d9a25c';
    r.setProperty('--cn-glow', hexToRgba(cnG, 0.7));
    r.setProperty('--cn-glow-soft', hexToRgba(cnG, 0.5));
    // 「正在播放」字級同時影響場景版大標題：換算成相對預設 16px 的倍率（unitless，CSS 用 calc 乘上 clamp）
    if (has('sizeNow')) r.setProperty('--sl-szn-mult', String(num('sizeNow', 16) / 16));

    // 外框陰影（用強調色）
    if (s.shadowEnabled) {
      const sop = num('shadowOpacity', 0) / 100;
      const sbl = num('shadowBlur', 20);
      r.setProperty('--sl-box-shd', sop > 0
        ? `0 0 ${sbl}px ${hexToRgba(s.accent || '#d9a25c', sop)}, inset 0 0 ${sbl}px ${hexToRgba(s.accent || '#d9a25c', sop * 0.45)}`
        : '0 0 0 transparent');
    } else r.setProperty('--sl-box-shd', '0 0 0 transparent');

    // ── 文字標籤（更新已掛載的 DOM；render 也會用到最新值）──
    if (typeof s.labelNowPlaying === 'string') lastLabelSource.nowPlaying = s.labelNowPlaying;
    if (typeof s.labelDone === 'string') lastLabelSource.done = s.labelDone;
    if (typeof s.labelWait === 'string') lastLabelSource.wait = s.labelWait;
    localizeDefaultLabels();

    // cnSpread / timeFormat 沒有對應的 CSS 變數，只在 render() 當下讀取（見 schema
    // needsRerender 註記）。改動後若不重繪，畫面會停留在舊值直到下一次自然更新（換歌）
    // 才變──這裡改動時主動觸發一次重繪，避免「設定改了沒反應」。
    const schema = window.SetlistStyleSchema;
    const needsRerender = schema && schema.FIELDS.some((f) => f.needsRerender && has(f.key));
    // Classic's block positions are CSS translates, not flow/size changes.
    // Only reuse already-measured rows while their font generation and geometry
    // are still valid. Final/identical packets use the existing full render path.
    const reuseBlocks = blockOnly && !panelChanged && !fitChanged && classicRenderSize === classicSize()
      && canReuseClassicBlocks();
    if (rerender && needsRerender && (!backdropOnly || fitChanged) && !reuseBlocks) renderActive();
    // 調性開關是在 normalize() 寫進 model 的，切換時要用原始資料重新整理一次。
    if (rerender && showKeyChanged && rerenderFromRaw) rerenderFromRaw();

    applyLabels();
  }

  // 文字標籤：套到目前畫面上的對應元素（各版型 class 不同，逐一更新）
  const lastLabelSource = { nowPlaying: '▶ Now Playing', done: '已唱', wait: '未唱' };
  const lastLabels = { ...lastLabelSource };
  function localizeDefaultLabels() {
    lastLabels.nowPlaying = lastLabelSource.nowPlaying === '▶ Now Playing'
      ? `▶ ${t('setlist.nowPlaying')}` : lastLabelSource.nowPlaying;
    lastLabels.done = lastLabelSource.done === '已唱' ? t('setlist.done') : lastLabelSource.done;
    lastLabels.wait = lastLabelSource.wait === '未唱' ? t('setlist.upcoming') : lastLabelSource.wait;
  }
  localizeDefaultLabels();
  function applyLabels() {
    const nowEls = document.querySelectorAll('.ns-label, #sm-eye, #tl-eye, #dg-eye, #sg-eye, #fp-tag, #mb-eye, .ix-state');
    nowEls.forEach((e) => { if (model.current) e.textContent = lastLabels.nowPlaying; });
    document.querySelectorAll('.sm-row:first-child .sm-row-lbl').forEach((e) => { e.textContent = lastLabels.done; });
    document.querySelectorAll('.sm-row:last-child .sm-row-lbl').forEach((e) => { e.textContent = lastLabels.wait; });
    document.querySelectorAll('.cl-lbl-up').forEach((e) => { e.textContent = lastLabels.wait; });
    document.querySelectorAll('.cl-lbl-done').forEach((e) => { e.textContent = lastLabels.done; });
    document.querySelectorAll('#sg-next-label').forEach((e) => { e.textContent = lastLabels.wait; });
    document.querySelectorAll('#mb-foot-lbl').forEach((e) => { e.textContent = lastLabels.done; });
    document.querySelectorAll('.note-stamp').forEach((e) => {
      e.textContent = lastLabels.done;
      e.classList.toggle('note-stamp--wide', lastLabels.done.length > 2);
    });
    if (!model.current && model.upcoming.length && !idleSlotText()) {
      document.querySelectorAll('#mb-eye').forEach((e) => { e.textContent = lastLabels.wait; });
    }
    // 清單型模板的已唱／未唱區塊標籤（終端機沿用註解行的 "# " 前綴）
    document.querySelectorAll('[data-group-label]').forEach((e) => {
      const text = e.dataset.group === 'done' ? lastLabels.done : lastLabels.wait;
      e.textContent = e.classList.contains('term-group') ? `# ${text}` : text;
    });
  }

  // 列數上限：填滿模式先給一個寬鬆的取樣上限，實際顯示幾首由 trimToFit() 依來源高度決定
  // （高的來源多顯示幾首、扁的來源自動收斂，且不會留下被切一半的半列）。
  const PAST_LIMIT = 6, UP_LIMIT = 6;
  const FILL_PAST_LIMIT = 24, FILL_UP_LIMIT = 24;
  const pastCap = () => (isFillLayout() ? FILL_PAST_LIMIT : PAST_LIMIT);
  const upCap = () => (isFillLayout() ? FILL_UP_LIMIT : UP_LIMIT);

  const isGroupLabel = (el) => !!(el && el.hasAttribute && el.hasAttribute('data-group-label'));

  /**
   * 把放不下的列裁掉，直到內容不再溢出容器。
   * 正在播放的那一列永遠保留：離它較遠的那一端先被裁。
   * 區塊標籤（data-group-label）不當成可裁的列——先裁真正的歌曲列，
   * 最後再清掉沒有內容的孤兒標籤，避免出現「已唱」底下什麼都沒有。
   * @param {Element} box 有固定高度且 overflow:hidden 的清單容器
   * @param {'start'|'end'} keep 沒有正在播放列時要保留哪一端（end＝保留最新的已唱）
   */
  function trimToFit(box, keep) {
    const height = box?.clientHeight;
    if (!height) return;
    const list = Array.prototype.filter.call(box.children, (el) => !isGroupLabel(el));
    const active = box.querySelector('.active');
    // These layouts stack non-shrinking rows. Round down conservatively and
    // ignore labels and gaps so we only skip layout reads while overflow is certain.
    const heights = new Map();
    let minHeight = 0;
    if (list.length >= 12 && ['term-list', 'bb-list', 'cards-list'].includes(box.id) && box.scrollHeight > height) {
      for (const row of list) {
        const h = Math.max(0, row.offsetHeight - 1);
        heights.set(row, h);
        minHeight += h;
      }
    }
    let guard = 80;
    while (guard-- > 0 && list.length > 1 && (minHeight > height + 1 || box.scrollHeight - box.clientHeight > 0.5)) {
      const activeIndex = active ? list.indexOf(active) : -1;
      const dropFirst = activeIndex >= 0 ? activeIndex > (list.length - 1) / 2 : keep === 'end';
      const victim = dropFirst ? list.shift() : list.pop();
      if (!victim || victim === active) break;
      minHeight -= heights.get(victim) || 0;
      box.removeChild(victim);
      pruneOrphanLabels(box);
    }
    pruneOrphanLabels(box);
  }
  // 標籤後面若沒有跟著自己的內容列（被裁光或本來就空），就把標籤一起拿掉。
  function pruneOrphanLabels(box) {
    Array.prototype.slice.call(box.children).forEach((el) => {
      if (!isGroupLabel(el)) return;
      const next = el.nextElementSibling;
      if (!next || isGroupLabel(next)) box.removeChild(el);
    });
  }

  function makeQueueTrack(box) {
    const runway = document.createElement('div');
    runway.className = 'sl-queue-runway';
    const track = document.createElement('div');
    track.className = 'sl-queue-track';
    runway.appendChild(track);
    box.replaceChildren(runway);
    return track;
  }

  // 動態 @keyframes 容器：捲動前停留秒數／速度是使用者可調的「秒數」，但 CSS @keyframes
  // 的百分比必須是寫死的數字，沒辦法用 var()/calc() 算——所以改成每次重繪時，依當下清單的
  // 實際捲動距離換算出這份清單專屬的停留比例，用 <style> 動態產生一段獨立的 @keyframes。
  let queueKfStyleEl = null;
  function ensureQueueKfStyleEl() {
    if (!queueKfStyleEl) {
      queueKfStyleEl = document.createElement('style');
      queueKfStyleEl.id = 'sl-queue-dynamic-keyframes';
      document.head.appendChild(queueKfStyleEl);
    }
    return queueKfStyleEl;
  }

  // 只在確實放不下時複製一次內容，從第二份接回第一份形成無縫循環。
  // 動畫不改 state，也不重繪歌曲列，避免 OBS 每次循環都閃動。
  function applyQueueScrolls() {
    if (!usesAutoScrollQueues()) return;
    const speed = Math.max(1, Number(curStyle.queueScrollSpeed) || 24); // px/s
    const delaySec = Math.max(0, Number(curStyle.queueScrollDelay) || 0); // 每輪頭尾各停留這麼久
    const kfRules = [];
    let kfIndex = 0;
    rootEl.querySelectorAll('.setlist-upcoming, .setlist-past, .sk-list').forEach((box) => {
      const runway = box.querySelector(':scope > .sl-queue-runway');
      const track = runway && runway.firstElementChild;
      if (!track || !box.clientHeight || track.scrollHeight <= box.clientHeight + 1) return;
      const gap = Number.parseFloat(getComputedStyle(runway).rowGap) || 0;
      const distance = track.getBoundingClientRect().height + gap;
      const copy = track.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      runway.appendChild(copy);
      box.classList.add('sl-queue-scroll');
      box.style.setProperty('--sl-queue-shift', `${-distance}px`);
      const scrollSec = distance / speed;
      const totalSec = Math.max(0.5, scrollSec + delaySec * 2);
      // 頭尾各停留 delaySec，換算成這份清單（總時長各不相同）的百分比；最多各佔 45%，
      // 避免使用者把停留秒數調到比捲動本身還長時，動畫完全看不出在動。
      const holdPct = Math.min(45, (delaySec / totalSec) * 100);
      const kfName = `sl-queue-kf-${kfIndex++}`;
      kfRules.push(
        `@keyframes ${kfName} { 0%, ${holdPct}% { transform: translateY(0); } ${100 - holdPct}%, 100% { transform: translateY(var(--sl-queue-shift, 0)); } }`
      );
      runway.style.animation = `${kfName} ${totalSec}s linear infinite`;
    });
    ensureQueueKfStyleEl().textContent = kfRules.join('\n');
  }

  function fitRows() {
    if (usesAutoScrollQueues()) return;
    trimToFit(rootEl.querySelector('#cl-up'), 'start');
    trimToFit(rootEl.querySelector('#cl-past'), 'end');
    ['#term-list', '#bb-list', '#cards-list', '#ix-list', '#nt-list']
      .forEach((sel) => trimToFit(rootEl.querySelector(sel), 'start'));
    // 四款皮膚：未唱靠近正播（裁遠端）、已唱保留最新（裁最舊）——跟 classic 的 cl-up/cl-past 邏輯一致。
    SKIN_LAYOUT_IDS.forEach((id) => {
      trimToFit(rootEl.querySelector(`#${id}-wait`), 'start');
      trimToFit(rootEl.querySelector(`#${id}-done`), 'end');
    });
  }

  // 經典：上＝正在播放、左＝未唱、右＝已唱（可只保留其中一側）
  const classic = {
    mount(root) {
      root.innerHTML =
        '<section class="classic-shell">' +
          '<div class="now-singing classic-now" id="cl-now" hidden><div class="classic-now-meta"><span class="classic-status-dot"></span><div class="ns-label">' + escapeHtml(lastLabels.nowPlaying) + '</div><div class="classic-ordinal" id="cl-ordinal"></div></div><div class="ns-title" id="cl-t"></div><div class="ns-artist" id="cl-a"></div></div>' +
          '<div class="cl-cols">' +
            '<section class="cl-col cl-col-up"><div class="classic-section-head"><div class="setlist-section-label cl-lbl-up">未唱</div><div class="classic-section-count" id="cl-up-count"></div></div><div class="setlist-upcoming" id="cl-up"></div></section>' +
            '<section class="cl-col cl-col-done"><div class="classic-section-head"><div class="setlist-section-label cl-lbl-done">已唱</div><div class="classic-section-count" id="cl-done-count"></div></div><div class="setlist-past" id="cl-past"></div></section>' +
          '</div>' +
        '</section>';
    },
    render(root) {
      const now = root.querySelector('#cl-now');
      const idle = idleSlotText();
      const single = isSingleMode();
      now.classList.toggle('is-idle', !model.current && !!idle);
      if (model.current) {
        now.hidden = false;
        root.querySelector('#cl-t').textContent = model.current.title;
        const a = root.querySelector('#cl-a'); a.textContent = model.current.artist; a.hidden = !model.current.artist;
        const total = model.past.length + 1 + model.upcoming.length;
        root.querySelector('#cl-ordinal').textContent = single ? '' : `${String(model.past.length + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
      } else if (idle) {
        now.hidden = false;
        root.querySelector('#cl-t').textContent = idle;
        const a = root.querySelector('#cl-a'); a.textContent = ''; a.hidden = true;
        root.querySelector('#cl-ordinal').textContent = '';
      } else now.hidden = true;
      const cols = root.querySelector('.cl-cols');
      if (cols) cols.hidden = single;
      if (single) return;
      // 未唱（左）
      const upEl = root.querySelector('#cl-up');
      const up = usesAutoScrollQueues() ? model.upcoming : model.upcoming.slice(0, upCap());
      const upTrack = makeQueueTrack(upEl);
      up.forEach((s) => upTrack.appendChild(el('div', 'setlist-row setlist-upcoming-row',
        `<span class="setlist-title">${escapeHtml(s.title)}</span>${s.artist ? `<span class="setlist-artist"> — ${escapeHtml(s.artist)}</span>` : ''}`)));
      const upLabel = root.querySelector('.cl-lbl-up');
      upLabel.hidden = up.length === 0;
      // 計數用「總數」而非目前畫得下的列數：裁列是版面決定，數字不該跟著變。
      root.querySelector('#cl-up-count').textContent = model.upcoming.length ? String(model.upcoming.length).padStart(2, '0') : '';
      // 已唱（右）
      const pastEl = root.querySelector('#cl-past');
      const past = usesAutoScrollQueues() ? model.past : model.past.slice(-pastCap());
      const pastTrack = makeQueueTrack(pastEl);
      past.forEach((s) => pastTrack.appendChild(el('div', 'setlist-row',
        `${model.showTime ? `<span class="setlist-time">${escapeHtml(fmtOffset(s.offset))}</span>` : ''}<span class="setlist-title">${escapeHtml(s.title)}</span>${s.artist ? `<span class="setlist-artist"> — ${escapeHtml(s.artist)}</span>` : ''}`)));
      const doneLabel = root.querySelector('.cl-lbl-done');
      doneLabel.hidden = past.length === 0;
      root.querySelector('#cl-done-count').textContent = model.past.length ? String(model.past.length).padStart(2, '0') : '';
      // 全空時的提示
      const empty = !model.current && !idle && past.length === 0 && up.length === 0;
      if (empty && model.active) {
        pastEl.innerHTML = `<div class="setlist-empty">${escapeHtml(t('setlist.waitingFirstSong'))}</div>`;
        doneLabel.hidden = true;
      }
    },
  };

  // ═══════════════════════════════════════════
  // simple：兩排 + 居中正播
  // ═══════════════════════════════════════════
  const simple = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage sm-bg"><div class="sm-card">' +
        '<div class="sm-row"><div class="sm-row-head"><span class="sm-row-lbl">已唱</span><span class="sm-row-cnt" id="sm-dc"></span></div><div class="sm-chips" id="sm-done"></div></div>' +
        '<div class="sm-now"><div class="sm-now-inner"><div class="sm-now-eye" id="sm-eye">▶ Now Playing</div><div class="sm-now-t" id="sm-t"></div><div class="sm-now-a" id="sm-a"></div><div class="sm-bars"><span class="bar-a"></span><span class="bar-a"></span><span class="bar-a"></span></div></div></div>' +
        '<div class="sm-row"><div class="sm-row-head"><span class="sm-row-lbl">未唱</span><span class="sm-row-cnt" id="sm-wc"></span></div><div class="sm-chips" id="sm-wait"></div></div>' +
        '</div></div>';
    },
    render(root) {
      const idle = idleSlotText();
      const single = isSingleMode();
      const card = root.querySelector('.sm-card');
      const rows = root.querySelectorAll('.sm-row');
      rows.forEach((r) => { r.hidden = single; });
      if (single) {
        const hasContent = !!model.current || !!idle;
        if (card) card.hidden = !hasContent;
        root.querySelector('#sm-eye').textContent = model.current ? lastLabels.nowPlaying : '';
        root.querySelector('#sm-t').textContent = model.current ? model.current.title : idle;
        const a = root.querySelector('#sm-a');
        a.textContent = model.current ? model.current.artist : '';
        a.hidden = !model.current || !model.current.artist;
        return;
      }
      if (card) card.hidden = false;
      const now = model.current || (idle ? null : model.upcoming[0]) || null;
      root.querySelector('#sm-eye').textContent = model.current ? lastLabels.nowPlaying : idle ? '' : `· ${t('setlist.upcoming')}`;
      root.querySelector('#sm-t').textContent = now ? now.title : (idle || '—');
      const a = root.querySelector('#sm-a');
      a.textContent = now ? now.artist : '';
      a.hidden = false;
      const done = model.past, wait = model.current || idle ? model.upcoming : model.upcoming.slice(1);
      root.querySelector('#sm-dc').textContent = done.length || '';
      root.querySelector('#sm-wc').textContent = wait.length || '';
      const chip = (s, st) => `<div class="sm-chip ${st}"><span class="sm-chip-t">${escapeHtml(s.title)}</span></div>`;
      const dEl = root.querySelector('#sm-done');
      dEl.innerHTML = done.length ? done.slice(-8).map((s) => chip(s, 'done')).join('') : `<span class="sm-empty">${escapeHtml(t('setlist.noneSungYet'))}</span>`;
      const wEl = root.querySelector('#sm-wait');
      wEl.innerHTML = wait.length ? wait.slice(0, 8).map((s) => chip(s, 'wait')).join('') : `<span class="sm-empty">${escapeHtml(t('setlist.allSung'))}</span>`;
      dEl.scrollLeft = dEl.scrollWidth;
    },
  };

  // ═══════════════════════════════════════════
  // timeline：居中輪播（per-item 絕對定位，鍵控滑動）
  // ═══════════════════════════════════════════
  const timeline = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage tl-bg"><div class="tl-axis"></div><div id="tl-wrap" class="tl-wrap"></div>' +
        '<div class="tl-now"><div class="tl-now-eye" id="tl-eye">▶ Now Playing</div><div class="tl-now-t" id="tl-t"></div><div class="tl-now-a" id="tl-a"></div></div></div>';
    },
    render(root) {
      const { arr, cur, center } = flat();
      const wrap = root.querySelector('#tl-wrap');
      const seen = new Set();
      const currentKey = model.currentStarted && model.current ? model.current.key : null;
      const fade = sceneFadeFactors();
      // 項目間距：使用者可調（tlItemGap，schema needsRerender —— 改動時 applyStyle 會觸發重繪）
      const ITEM_W = Number(curStyle.tlItemGap) || 128;
      arr.forEach((it, i) => {
        // A shared dot still represents one title. Once singing has started,
        // don't let a matching history/queue row move or restyle the current dot.
        if (i !== cur && it.key === currentKey) return;
        seen.add(it.key);
        let node = wrap.querySelector(`[data-k="${CSS.escape(it.key)}"]`);
        const offset = i - center;
        const dist = Math.abs(offset);
        if (!node) {
          node = el('div', 'tl-dot-item', `<div class="tl-dot pulse-a"></div><div class="tl-item-name">${escapeHtml(it.title)}</div>`);
          node.dataset.k = it.key;
          node.style.transition = 'none';
          node.style.left = `calc(50% + ${offset * ITEM_W}px)`;
          node.style.opacity = '0';
          wrap.appendChild(node);
          requestAnimationFrame(() => { node.style.transition = ''; });
        }
        node.dataset.d = Math.min(dist, 4);
        node.classList.toggle('is-now', i === cur);
        node.querySelector('.tl-item-name').textContent = it.title;
        node.style.left = `calc(50% + ${offset * ITEM_W}px)`;
        // 距離階梯 × 使用者已唱/未唱淡化係數（正在播放不受影響）
        const ladder = [1, .6, .3, .12, .04][Math.min(dist, 4)];
        node.style.opacity = sceneFade(ladder, i === cur ? 'now' : it.state, fade);
      });
      wrap.querySelectorAll('.tl-dot-item').forEach((n) => { if (!seen.has(n.dataset.k)) n.remove(); });
      const now = model.current;
      const idle = idleSlotText();
      root.querySelector('#tl-eye').textContent = now ? '▶ Now Playing' : idle ? '' : '· Up Next';
      root.querySelector('#tl-t').textContent = now ? now.title : idle || (model.upcoming[0] ? model.upcoming[0].title : '—');
      root.querySelector('#tl-a').textContent = now ? now.artist : idle ? '' : (model.upcoming[0] ? model.upcoming[0].artist : '');
    },
  };

  // ═══════════════════════════════════════════
  // diagonal：斜線分割（左歌單；右側留空給 OBS 角色站位）
  // ═══════════════════════════════════════════
  const diagonal = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage dg-bg"><div class="dg-amb"></div>' +
        '<div class="dg-divider"></div>' +
        '<div id="dg-done"></div>' +
        '<div class="dg-now"><div class="dg-eye" id="dg-eye">▶ Now Playing</div><div class="dg-t" id="dg-t"></div><div class="dg-a" id="dg-a"></div></div>' +
        '<div id="dg-wait"></div><div class="dg-cnt" id="dg-cnt"></div></div>';
    },
    render(root) {
      const now = model.current;
      const idle = idleSlotText();
      root.querySelector('#dg-eye').textContent = now ? lastLabels.nowPlaying : idle ? '' : `· ${t('setlist.upcoming')}`;
      root.querySelector('#dg-t').textContent = now ? now.title : idle || (model.upcoming[0] ? model.upcoming[0].title : '—');
      root.querySelector('#dg-a').textContent = now ? now.artist : idle ? '' : (model.upcoming[0] ? model.upcoming[0].artist : '');
      const total = model.past.length + (model.current ? 1 : 0) + model.upcoming.length;
      const idx = model.past.length + (model.current ? 1 : 0);
      root.querySelector('#dg-cnt').innerHTML = `${idx} / ${total}<br>SETLIST`;
      const fade = sceneFadeFactors();
      const opDone = Math.min(1, fade.fDone), opWait = Math.min(1, fade.fWait);
      const tops = ['9%', '17%', '25%'];
      const done = model.past.slice(-3);
      root.querySelector('#dg-done').innerHTML = done.map((s, i) =>
        `<div class="dg-done" style="left:${3 + i}%;top:${tops[i]};opacity:${opDone}">${escapeHtml((s.title))}</div>`).join('');
      // 未唱清單起始位置可調（dgWaitTop，預設 68%），後兩項固定往下遞增 9%，夾在畫面內避免溢出
      const wtBase = Number(curStyle.dgWaitTop) || 68;
      const wt = [0, 9, 18].map((g) => `${Math.min(97, wtBase + g)}%`);
      const wait = (model.current || idle ? model.upcoming : model.upcoming.slice(1)).slice(0, 3);
      root.querySelector('#dg-wait').innerHTML = wait.map((s, i) =>
        `<div class="dg-wait" style="left:${4 + i}%;top:${wt[i]};opacity:${opWait}"><span class="dg-wn">${String(i + 1).padStart(2, '0')}</span><span>${escapeHtml(s.title)}</span></div>`).join('');
    },
  };

  // ═══════════════════════════════════════════
  // constellation：不規則星座（±3，鍵控進場）
  // ═══════════════════════════════════════════
  const CN_POS = [
    { x: 76, y: 10, side: 'r' }, { x: 63, y: 22, side: 'l' }, { x: 73, y: 35, side: 'r' },
    { x: 67, y: 48, side: 'c' }, { x: 75, y: 61, side: 'r' }, { x: 62, y: 74, side: 'l' }, { x: 71, y: 87, side: 'r' },
  ];
  const constellationExitTimers = new WeakMap();
  const constellation = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage cn-bg"><div class="cn-dust"><i class="cn-dust-dot--1"></i><i class="cn-dust-dot--2"></i><i class="cn-dust-dot--3"></i><i class="cn-dust-dot--4"></i><i class="cn-dust-dot--5"></i></div>' +
        '<div id="cn-wrap" class="cn-wrap"></div></div>';
    },
    render(root) {
      const { arr, cur, center } = flat();
      const wrap = root.querySelector('#cn-wrap');
      const seen = new Set();
      const currentKey = model.currentStarted && model.current ? model.current.key : null;
      const fade = sceneFadeFactors();
      const opac = [1, .52, .26, .1];
      arr.forEach((it, i) => {
        const offset = i - center;
        if (Math.abs(offset) > 3) return; // 視窗外不畫
        // A shared dot still represents one title. Once singing has started,
        // don't let a matching history/queue row move or restyle the current dot.
        if (i !== cur && it.key === currentKey) return;
        seen.add(it.key);
        const base = CN_POS[offset + 3];
        // cnSpread：以中心(y≈48)為基準縮放垂直間距（>1 疏、<1 密）
        const spread = Number(curStyle.cnSpread) || 1;
        const pos = { x: base.x, y: 48 + (base.y - 48) * spread, side: base.side };
        const isNow = i === cur;
        const state = isNow ? 'active' : (it.state === 'done' ? 'done' : 'wait');
        // 距離階梯 × 使用者已唱/未唱淡化係數（正在播放不受影響）
        const opacity = sceneFade(opac[Math.abs(offset)] ?? 0, isNow ? 'now' : it.state, fade);
        let node = wrap.querySelector(`[data-k="${CSS.escape(it.key)}"]`);
        const inner = `<div class="cn-dot star-a"></div><div class="cn-text"><div class="cn-num">${it.n}</div><div class="cn-title">${escapeHtml(it.title)}</div>${isNow ? `<div class="cn-artist">${escapeHtml(it.artist)}</div>` : ''}</div>`;
        if (!node) {
          node = el('div', `cn-item ${state}`, inner);
          node.dataset.k = it.key;
          node.style.left = pos.x + '%'; node.style.top = '100%'; node.style.opacity = '0'; node.style.transition = 'none';
          wrap.appendChild(node);
          requestAnimationFrame(() => { node.style.transition = ''; node.style.top = pos.y + '%'; node.style.opacity = String(opacity); });
        } else {
          const exitTimer = constellationExitTimers.get(node);
          if (exitTimer !== undefined) {
            clearTimeout(exitTimer);
            constellationExitTimers.delete(node);
          }
          node.className = `cn-item ${state}`;
          node.innerHTML = inner;
          node.style.left = pos.x + '%'; node.style.top = pos.y + '%'; node.style.opacity = String(opacity);
        }
        node.classList.remove('side-l', 'side-r');
        if (!isNow) node.classList.add(pos.side === 'l' ? 'side-l' : 'side-r');
      });
      wrap.querySelectorAll('.cn-item').forEach((n) => {
        if (seen.has(n.dataset.k) || constellationExitTimers.has(n)) return;
        n.style.opacity = '0';
        constellationExitTimers.set(n, setTimeout(() => {
          constellationExitTimers.delete(n);
          n.remove();
        }, 500));
      });
    },
  };

  // ═══════════════════════════════════════════
  // 清單型 variants：terminal / billboard / cards
  // ═══════════════════════════════════════════
  // 取「最近幾首已唱 + 現在 + 接下來幾首」的視窗。
  // 填滿模式先多取一些，實際畫幾列交給 trimToFit() 依來源高度決定。
  // 已唱／未唱兩個區塊各自可關（設定 key 沿用 classicShowDone / classicShowUpcoming），
  // 兩個都關＝只留「正在播放」。過濾後才編號，曲序才不會跳號。
  // 回傳陣列另帶 start＝視窗第一項在整份歌單中的 0-based 位置（章節索引的曲序要用）。
  function windowList() {
    const doneCap = isFillLayout() ? 16 : 5;
    const waitCap = isFillLayout() ? 20 : 6;
    const done = showDone() ? model.past.slice(-doneCap).map((s) => ({ ...s, state: 'done' })) : [];
    const idle = idleSlotText();
    const now = model.current ? [{ ...model.current, state: 'active' }] : idle ? [idleItem(idle, 'active')] : [];
    const wait = showWait()
      ? (model.current ? model.upcoming : model.upcoming.slice(0)).slice(0, waitCap).map((s) => ({ ...s, state: 'wait' }))
      : [];
    const items = [...done, ...now, ...wait];
    numberItems(items);
    items.start = showDone() ? Math.max(0, model.past.length - doneCap) : model.past.length;
    return items;
  }

  /**
   * 依 state 切成「已唱／正在播放／未唱」三段，並在有內容的區塊前插入標籤列。
   * 標籤帶 data-group-label，trimToFit() 會避免把它留成孤兒。
   * @param {Array} items windowList() 的結果
   * @param {(song:object)=>string} rowHtml 單列的 HTML
   * @param {(text:string, kind:string)=>string} labelHtml 區塊標籤的 HTML
   */
  function groupedHtml(items, rowHtml, labelHtml) {
    const out = [];
    let lastKind = null;
    items.forEach((song) => {
      const kind = song.state === 'done' ? 'done' : song.state === 'wait' ? 'wait' : 'active';
      if (kind !== lastKind && kind !== 'active') {
        out.push(labelHtml(kind === 'done' ? lastLabels.done : lastLabels.wait, kind));
      }
      lastKind = kind;
      out.push(rowHtml(song));
    });
    return out.join('');
  }

  const terminal = {
    mount(root) { root.innerHTML = '<div class="lay-stage term-stage"><div class="terminal"><div class="term-bar"><div class="term-dot r"></div><div class="term-dot y"></div><div class="term-dot g"></div><div class="term-filename">setlist.txt</div></div><div class="term-list" id="term-list"></div></div></div>'; },
    render(root) {
      const list = windowList();
      const single = isSingleMode();
      const shell = root.querySelector('.terminal');
      if (single && !list.length) {
        if (shell) shell.hidden = true;
        return;
      }
      if (shell) shell.hidden = false;
      const row = (s) => {
        const prompt = s.state === 'done' ? '#' : s.state === 'active' ? '▶' : '·';
        const pc = s.state === 'active' ? ' t-prompt-active' : '';
        const artist = single && s.artist ? `<span class="t-artist setlist-artist"> — ${escapeHtml(s.artist)}</span>` : '';
        return `<div class="term-item ${s.state === 'active' ? 'active' : s.state === 'done' ? 'done' : ''}"><span class="t-prompt${pc}">${prompt}</span><span class="t-num">${single ? '' : s.n}</span><span class="t-line">${escapeHtml(s.title)}${artist}</span></div>`;
      };
      const label = (text, kind) => `<div class="term-group" data-group-label data-group="${kind}"># ${escapeHtml(text)}</div>`;
      root.querySelector('#term-list').innerHTML = groupedHtml(list, row, label)
        || `<div class="term-reserve">— ${escapeHtml(t('setlist.noTracks'))} —</div>`;
    },
  };

  const billboard = {
    mount(root) { root.innerHTML = '<div class="lay-stage bb-stage"><div class="billboard"><div class="bb-header"><div class="bb-title">Setlist</div><div class="bb-meta" id="bb-meta"></div></div><div class="bb-list" id="bb-list"></div></div></div>'; },
    render(root) {
      const list = windowList();
      const single = isSingleMode();
      const board = root.querySelector('.billboard');
      if (single && !list.length) {
        if (board) board.hidden = true;
        return;
      }
      if (board) board.hidden = false;
      const total = model.past.length + (model.current ? 1 : 0) + model.upcoming.length;
      const idx = model.past.length + (model.current ? 1 : 0);
      root.querySelector('#bb-meta').textContent = single ? (model.current ? lastLabels.nowPlaying : '') : `Live · ${idx}/${total}`;
      const row = (s) => {
        const cls = s.state === 'active' ? 'active' : s.state === 'done' ? 'done' : '';
        const nowBlk = s.state === 'active' && !s.idle ? '<div class="bb-now"><div class="bb-bar"><span></span><span></span><span></span><span></span></div><div class="bb-now-label">NOW</div></div>' : '';
        return `<div class="bb-item ${cls}"><div class="bb-rank">${single ? '' : s.n}</div><div class="bb-vline"></div><div class="bb-info"><div class="bb-name">${escapeHtml(s.title)}</div><div class="bb-artist">${escapeHtml(s.artist)}</div></div>${nowBlk}</div>`;
      };
      const label = (text, kind) => `<div class="bb-group" data-group-label data-group="${kind}">${escapeHtml(text)}</div>`;
      root.querySelector('#bb-list').innerHTML = groupedHtml(list, row, label)
        || `<div class="bb-item"><div class="bb-info"><div class="bb-name">${escapeHtml(t('setlist.noTracks'))}</div></div></div>`;
    },
  };

  const cards = {
    mount(root) { root.innerHTML = '<div class="lay-stage cards-stage"><div class="cards" id="cards-list"></div></div>'; },
    render(root) {
      const list = windowList();
      const single = isSingleMode();
      const box = root.querySelector('#cards-list');
      if (single && !list.length) {
        box.innerHTML = '';
        return;
      }
      const row = (s) => {
        const cls = s.state === 'active' ? 'active' : s.state === 'done' ? 'done' : '';
        return `<div class="card ${cls}"><div class="card-num">${single ? '' : s.n}</div><div class="card-info"><div class="card-title">${escapeHtml(s.title)}</div><div class="card-artist">${escapeHtml(s.artist)}</div></div><div class="card-status"></div></div>`;
      };
      const label = (text, kind) => `<div class="card-group" data-group-label data-group="${kind}">${escapeHtml(text)}</div>`;
      box.innerHTML = groupedHtml(list, row, label)
        || `<div class="card"><div class="card-info"><div class="card-title">${escapeHtml(t('setlist.noTracks'))}</div></div></div>`;
    },
  };

  // 新增版型只借用「正播主角、其餘退後」的資訊層級；DOM、樣式與動態皆為 Elitesand 原創。
  const signal = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage signal-stage"><section class="signal-strip">' +
          '<div class="signal-status"><span class="signal-status-dot"></span><span class="signal-eye" id="sg-eye">' + escapeHtml(lastLabels.nowPlaying) + '</span><span class="signal-ordinal" id="sg-ordinal"></span></div>' +
          '<div class="signal-now"><div class="signal-title setlist-title" id="sg-title"></div><div class="signal-artist setlist-artist" id="sg-artist"></div></div>' +
          '<div class="signal-next"><div class="signal-next-label" id="sg-next-label">未唱</div><div class="signal-next-list" id="sg-next"></div></div>' +
        '</section></div>';
    },
    render(root) {
      const hasCurrent = !!model.current;
      const idle = idleSlotText();
      const single = isSingleMode();
      const strip = root.querySelector('.signal-strip');
      const nextBox = root.querySelector('.signal-next');
      if (nextBox) nextBox.hidden = single;
      if (single) {
        if (strip) strip.hidden = !hasCurrent && !idle;
        root.querySelector('#sg-eye').textContent = hasCurrent ? lastLabels.nowPlaying : '';
        root.querySelector('#sg-ordinal').textContent = '';
        root.querySelector('#sg-title').textContent = hasCurrent ? model.current.title : idle;
        const artist = root.querySelector('#sg-artist');
        artist.textContent = hasCurrent ? model.current.artist : '';
        artist.hidden = !hasCurrent || !model.current.artist;
        return;
      }
      if (strip) strip.hidden = false;
      const now = model.current || (idle ? null : model.upcoming[0]) || null;
      const wait = (hasCurrent || idle ? model.upcoming : model.upcoming.slice(1)).slice(0, 2);
      const total = model.past.length + (model.current ? 1 : 0) + model.upcoming.length;
      const ordinal = now ? model.past.length + 1 : 0;
      const eye = root.querySelector('#sg-eye');
      eye.textContent = hasCurrent ? lastLabels.nowPlaying : idle ? '' : t('setlist.startingSoon');
      root.querySelector('#sg-ordinal').textContent = ordinal ? `${String(ordinal).padStart(2, '0')} / ${String(total).padStart(2, '0')}` : '';
      root.querySelector('#sg-title').textContent = now ? now.title : idle || t('setlist.notStarted');
      const artist = root.querySelector('#sg-artist');
      artist.textContent = now ? now.artist : '';
      artist.hidden = !now || !now.artist;
      const nextStart = model.past.length + (now ? 2 : 1);
      root.querySelector('#sg-next').innerHTML = wait.length
        ? wait.map((song, index) => `<div class="signal-next-row"><span class="signal-next-no">${String(nextStart + index).padStart(2, '0')}</span><span class="signal-next-title setlist-title">${escapeHtml(song.title)}</span></div>`).join('')
        : `<div class="signal-next-empty">${escapeHtml(t('setlist.noUpcoming'))}</div>`;
    },
  };

  const index = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage index-stage"><section class="index-sheet">' +
          `<header class="index-head"><span class="index-kicker">${escapeHtml(t('setlist.performanceList'))}</span><span class="index-total" id="ix-total"></span></header>` +
          '<div class="index-list" id="ix-list"></div>' +
        '</section></div>';
    },
    render(root) {
      const list = windowList();
      const single = isSingleMode();
      const sheet = root.querySelector('.index-sheet');
      if (single && !list.length) {
        if (sheet) sheet.hidden = true;
        return;
      }
      if (sheet) sheet.hidden = false;
      const firstNumber = list.start + 1;
      const total = model.past.length + (model.current ? 1 : 0) + model.upcoming.length;
      const current = model.current ? model.past.length + 1 : 0;
      root.querySelector('#ix-total').textContent = single ? '' : (current ? `${String(current).padStart(2, '0')} / ${String(total).padStart(2, '0')}` : (total ? `00 / ${String(total).padStart(2, '0')}` : ''));
      let itemIndex = -1;
      const row = (song) => {
        if (!song.idle) itemIndex += 1;
        const cls = song.state === 'active' ? 'active' : song.state === 'done' ? 'done' : 'wait';
        const state = song.state === 'active' && !song.idle ? `<span class="ix-state">${escapeHtml(lastLabels.nowPlaying)}</span>` : '';
        return `<div class="index-item ${cls}${song.idle ? ' is-idle' : ''}"><span class="index-number">${single || song.idle ? '' : String(firstNumber + itemIndex).padStart(2, '0')}</span><span class="index-rail"></span><div class="index-info"><div class="index-title setlist-title">${escapeHtml(song.title)}</div>${song.artist ? `<div class="index-artist setlist-artist">${escapeHtml(song.artist)}</div>` : ''}</div>${state}</div>`;
      };
      const label = (text, kind) => `<div class="index-group" data-group-label data-group="${kind}">${escapeHtml(text)}</div>`;
      root.querySelector('#ix-list').innerHTML = list.length
        ? groupedHtml(list, row, label)
        : `<div class="index-empty">${escapeHtml(t('setlist.noAddedTracks'))}</div>`;
    },
  };

  // ═══════════════════════════════════════════
  // 四款清單型皮膚（label / glow / round / pager）
  // 結構＝獨立的「正在播放」英雄區 + 已唱／未唱分區（跟 classic 同一種資訊層級，
  // 不是 terminal/cards 那種把正在播放混進同一條清單的做法）。
  // label/glow/round 用左右兩欄（sk-cols）；其餘五款上下堆疊（sk-stack），
  // pager 再靠 CSS 把每個分區包成獨立面板——結構不必為它另外分支。
  // 裝飾（旋轉、缺角、發光、書籤耳朵、縫線…）全部在 setlist.css 用 [data-layout="xxx"] 做，
  // 這裡只負責骨架與資料，跟 classic 的 done/wait 計算邏輯保持一致。
  // ═══════════════════════════════════════════
  const SKIN_ARRANGEMENT = {
    label: 'columns', glow: 'columns', round: 'columns',
    pager: 'stack',
    haunt: 'columns',
  };

  function skinSectionHtml(id, kind) {
    return `<section class="sk-sec sk-sec--${kind}">` +
      `<div class="sk-sec-head"><span class="sk-sec-title" data-group-label data-group="${kind}"></span><span class="sk-count" id="${id}-${kind}-count"></span></div>` +
      `<div class="sk-list" id="${id}-${kind}"></div>` +
      '</section>';
  }

  function makeSkinLayout(id) {
    const arrangement = SKIN_ARRANGEMENT[id];
    return {
      mount(root) {
        // 萬聖夜：裝飾（南瓜燈、蛛網、蝙蝠）有美術素材就換圖，沒有就用 CSS 保底畫法。
        if (id === 'haunt' && window.HalloweenArt) window.HalloweenArt.load(['setlist-pumpkin', 'setlist-web', 'setlist-bat']);
        const hero =
          '<div class="sk-now">' +
            '<div class="ns-label sk-now-eye">▶ Now Playing</div>' +
            `<div class="sk-now-ordinal" id="${id}-ordinal"></div>` +
            `<div class="sk-now-title" id="${id}-now-t"></div>` +
            `<div class="sk-now-artist" id="${id}-now-a"></div>` +
          '</div>';
        const body = arrangement === 'columns'
          ? `<div class="sk-cols">${skinSectionHtml(id, 'wait')}${skinSectionHtml(id, 'done')}</div>`
          : `<div class="sk-stack">${skinSectionHtml(id, 'wait')}${skinSectionHtml(id, 'done')}</div>`;
        root.innerHTML = `<div class="lay-stage sk-stage sk-stage--${id}"><div class="sk-shell">${hero}${body}</div></div>`;
      },
      render(root) {
        const nowEl = root.querySelector('.sk-now');
        const nowT = root.querySelector(`#${id}-now-t`);
        const nowA = root.querySelector(`#${id}-now-a`);
        const idle = idleSlotText();
        const single = isSingleMode();
        const bodyEl = root.querySelector('.sk-cols, .sk-stack');
        if (bodyEl) bodyEl.hidden = single;
        nowEl.classList.toggle('is-idle', !model.current && !!idle);
        if (!model.current && idle) {
          nowEl.hidden = false;
          nowT.textContent = idle;
          nowA.textContent = ''; nowA.hidden = true;
          root.querySelector(`#${id}-ordinal`).textContent = '';
        } else if (model.current) {
          nowEl.hidden = false;
          nowT.textContent = model.current.title;
          nowA.textContent = model.current.artist || ''; nowA.hidden = !model.current.artist;
          const total = model.past.length + 1 + model.upcoming.length;
          root.querySelector(`#${id}-ordinal`).textContent = single ? '' : `${String(model.past.length + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        } else {
          nowEl.hidden = true;
        }
        const shell = root.querySelector('.sk-shell');
        if (shell) shell.hidden = single && nowEl.hidden;
        if (single) return;
        // 歌手欄一律輸出（沒有歌手就留空 span），氣泡高度才不會因為「這首有歌手、那首沒有」
        // 一行/兩行忽高忽低——使用者反應圓角氣泡忽大忽小看了不舒服，根源就是這裡的條件式渲染。
        const row = (s, kind) => `<div class="sk-row sk-row--${kind}"><span class="sk-num">${s.n || ''}</span><div class="sk-info"><span class="sk-title">${escapeHtml(s.title)}</span><span class="sk-artist">${escapeHtml(s.artist || '')}</span></div></div>`;
        const doneAll = model.past;
        const doneShown = showDone() ? (usesAutoScrollQueues() ? doneAll : doneAll.slice(-pastCap())) : [];
        const doneStart = doneAll.length - doneShown.length;
        const doneItems = doneShown.map((s, i) => ({ ...s, n: String(doneStart + i + 1).padStart(2, '0') }));
        const waitAll = model.current ? model.upcoming : model.upcoming.slice(0);
        const waitShown = showWait() ? (usesAutoScrollQueues() ? waitAll : waitAll.slice(0, upCap())) : [];
        const waitBase = model.past.length + (model.current ? 1 : 0);
        const waitItems = waitShown.map((s, i) => ({ ...s, n: String(waitBase + i + 1).padStart(2, '0') }));
        const fillSection = (kind, items, totalCount) => {
          const list = root.querySelector(`#${id}-${kind}`);
          const head = list.closest('.sk-sec').querySelector('.sk-sec-head');
          const track = makeQueueTrack(list);
          track.innerHTML = items.map((s) => row(s, kind)).join('');
          head.hidden = items.length === 0;
          root.querySelector(`#${id}-${kind}-count`).textContent = totalCount ? String(totalCount).padStart(2, '0') : '';
        };
        fillSection('done', doneItems, showDone() ? doneAll.length : 0);
        fillSection('wait', waitItems, showWait() ? waitAll.length : 0);
        if (!model.current && !idle && doneItems.length === 0 && waitItems.length === 0 && model.active) {
          const track = makeQueueTrack(root.querySelector(`#${id}-wait`));
          track.innerHTML = `<div class="sk-empty">${escapeHtml(t('setlist.startingSoon'))}</div>`;
        }
      },
    };
  }
  const SKIN_LAYOUT_IDS = ['label', 'glow', 'round', 'pager', 'haunt'];
  const skinLayouts = {};
  SKIN_LAYOUT_IDS.forEach((id) => { skinLayouts[id] = makeSkinLayout(id); });

  // ═══════════════════════════════════════════
  // flap：貼底發車標橫帶 —— 現在＋整場曲目排成一條路線（過站點）
  // ═══════════════════════════════════════════
  const flap = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage flap-stage"><div class="flap-board">' +
          '<div class="flap-top"><span class="flap-run" id="fp-run"></span><span class="flap-live">● LIVE</span></div>' +
          '<div class="flap-now"><span class="flap-tag" id="fp-tag">▶ Now Playing</span>' +
            '<span class="flap-dest setlist-title" id="fp-dest"></span>' +
            '<span class="flap-by setlist-artist" id="fp-by"></span></div>' +
          '<div class="flap-strip" id="fp-strip"></div>' +
        '</div></div>';
    },
    render(root) {
      const { arr } = flat();
      const total = arr.filter((it) => !it.idle).length;
      const hasCurrent = !!model.current;
      const idle = idleSlotText();
      const single = isSingleMode();
      const board = root.querySelector('.flap-board');
      const strip = root.querySelector('#fp-strip');
      if (strip) strip.hidden = single;
      if (single) {
        if (board) board.hidden = !hasCurrent && !idle;
        root.querySelector('#fp-run').textContent = t('setlist.performanceList');
        root.querySelector('#fp-tag').textContent = hasCurrent ? lastLabels.nowPlaying : '';
        root.querySelector('#fp-dest').textContent = hasCurrent ? model.current.title : idle;
        const by = root.querySelector('#fp-by');
        by.textContent = hasCurrent ? model.current.artist : '';
        by.hidden = !hasCurrent || !model.current.artist;
        return;
      }
      if (board) board.hidden = false;
      const now = model.current || (idle ? null : model.upcoming[0]) || null;
      const ordinal = now ? model.past.length + 1 : 0;
      root.querySelector('#fp-run').textContent = ordinal
        ? `${t('setlist.performanceList')}　${String(ordinal).padStart(2, '0')} / ${String(total).padStart(2, '0')}`
        : t('setlist.performanceList');
      root.querySelector('#fp-tag').textContent = hasCurrent ? lastLabels.nowPlaying : idle ? '' : t('setlist.startingSoon');
      root.querySelector('#fp-dest').textContent = now ? now.title : idle || t('setlist.notStarted');
      const by = root.querySelector('#fp-by');
      by.textContent = now ? now.artist : '';
      by.hidden = !now || !now.artist;
      // 路線條只顯示以「正在播放」為中心的一段視窗：歌單再長也保持等距、目前歌居中，
      // 逼近尾端時視窗停住、目前歌才逐漸移到最右。
      // 顯示幾個站點由使用者設定（預設 6；4～12）。站點是等距橫排，數量越多每格越窄、
      // 歌名越容易被擠掉，所以這個值直接決定看板擠不擠。
      const FLAP_WIN = Math.max(4, Math.min(12, Number(curStyle.flapStops) || 6));
      const centerIdx = arr.findIndex((it) => it.state === 'now');
      const anchor = centerIdx >= 0 ? centerIdx : Math.min(model.past.length, Math.max(0, total - 1));
      const start = total > FLAP_WIN
        ? Math.max(0, Math.min(total - FLAP_WIN, anchor - (FLAP_WIN >> 1)))
        : 0;
      const windowStops = arr.slice(start, start + FLAP_WIN);
      strip.innerHTML = '<div class="flap-rail"></div>' + (total
        ? windowStops.map((it) => {
          const st = it.state === 'now' ? 'here' : it.state === 'done' ? 'passed' : 'ahead';
          return `<div class="flap-stop flap-stop--${st}"><span class="flap-dot"></span><span class="flap-lb">${escapeHtml(it.title)}</span></div>`;
        }).join('')
        : `<div class="flap-stop flap-stop--ahead"><span class="flap-dot"></span><span class="flap-lb">${escapeHtml(model.active ? t('setlist.startingSoon') : t('setlist.notStarted'))}</span></div>`);
    },
  };

  // ═══════════════════════════════════════════
  // note：手帳頁 —— 橫線筆記本側欄，單一清單，已唱蓋章
  // ═══════════════════════════════════════════
  const note = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage note-stage"><aside class="note-sheet">' +
          `<h2 class="note-title">${escapeHtml(t('setlist.performanceList'))}</h2>` +
          '<div class="note-list" id="nt-list"></div>' +
          '<div class="note-foot" id="nt-foot"></div>' +
        '</aside></div>';
    },
    render(root) {
      const list = windowList();
      const single = isSingleMode();
      const sheet = root.querySelector('.note-sheet');
      const foot = root.querySelector('#nt-foot');
      if (single && !list.length) {
        if (sheet) sheet.hidden = true;
        return;
      }
      if (sheet) sheet.hidden = false;
      const done = model.past.length;
      const total = done + (model.current ? 1 : 0) + model.upcoming.length;
      foot.hidden = single;
      foot.textContent = !single && total
        ? `${String(done).padStart(2, '0')} / ${String(total).padStart(2, '0')}` : '';
      const box = root.querySelector('#nt-list');
      if (!list.length && model.active) {
        box.innerHTML = `<div class="note-empty">${escapeHtml(t('setlist.startingSoon'))}</div>`;
        return;
      }
      box.innerHTML = list.map((s) => {
        const st = s.state === 'active' ? 'now' : s.state === 'done' ? 'done' : 'wait';
        const num = single || s.idle ? '' : String(list.start + Number(s.n)).padStart(2, '0');
        // 蓋章是照著「已唱」兩個字設計的正圓形，換成英/日/韓譯文常常 3～9 字，
        // 硬塞進小圓圈裡會擠成三行、疊到邊框（實機截圖回報）。字數一長就換成
        // 護照章那種橢圓長條，繁中/簡中兩字仍走原本的圓形，不用跟著改。
        const stampWide = lastLabels.done.length > 2 ? ' note-stamp--wide' : '';
        const stamp = st === 'done' ? `<span class="note-stamp${stampWide}">${escapeHtml(lastLabels.done)}</span>` : '';
        // active：trimToFit 會保護這一列不被裁掉、並以它為中心裁遠端 —— 歌單再長、來源再小，正在演唱那首一定看得到
        return `<div class="note-it note-it--${st}${st === 'now' ? ' active' : ''}"><span class="note-nm-no">${num}</span><span class="note-bx"></span>` +
          `<span class="note-tx"><span class="note-nm setlist-title">${escapeHtml(s.title)}</span>` +
          `${s.artist ? `<span class="note-ar setlist-artist">${escapeHtml(s.artist)}</span>` : ''}</span>${stamp}</div>`;
      }).join('');
    },
  };

  // ═══════════════════════════════════════════
  // film：フィルム —— 貼邊 35mm 直條，正在播放框在 gate 裡
  // ═══════════════════════════════════════════
  const film = {
    mount(root) {
      root.innerHTML =
        '<div class="lay-stage film-stage"><div class="film-strip">' +
          '<div class="film-perf film-perf--l"></div><div class="film-perf film-perf--r"></div>' +
          '<div class="film-frames" id="fm-frames"></div>' +
          '<div class="film-gate"></div>' +
        '</div></div>';
    },
    render(root) {
      const single = isSingleMode();
      const strip = root.querySelector('.film-strip');
      const frames = root.querySelector('#fm-frames');
      if (single) {
        const idle = idleSlotText();
        const cur = model.current ? { ...model.current, state: 'now', idle: false } : (idle ? idleItem(idle, 'now') : null);
        if (strip) strip.hidden = !cur;
        if (!cur) {
          frames.innerHTML = '';
          frames.style.setProperty('--film-shift', '0');
          return;
        }
        frames.innerHTML = `<div class="film-frame film-frame--now"><div class="film-num"></div>` +
          `<div class="film-t setlist-title">${escapeHtml(cur.title)}</div>` +
          `<div class="film-a setlist-artist">${escapeHtml(cur.artist || '')}</div></div>`;
        frames.style.setProperty('--film-shift', '0.5');
        return;
      }
      if (strip) strip.hidden = false;
      const arr = flat().arr;
      if (!arr.length) {
        frames.innerHTML = `<div class="film-empty">${escapeHtml(model.active ? t('setlist.startingSoon') : t('setlist.notStarted'))}</div>`;
        frames.style.setProperty('--film-shift', '0');
        return;
      }
      const nowIdx = arr.findIndex((it) => it.state === 'now');
      const center = nowIdx >= 0 ? nowIdx : Math.min(model.past.length, Math.max(0, arr.length - 1));
      frames.innerHTML = arr.map((it) => {
        const st = it.state === 'now' ? 'now' : it.state === 'done' ? 'done' : 'up';
        return `<div class="film-frame film-frame--${st}"><div class="film-num">${it.idle ? '' : `SC-${it.n}`}</div>` +
          `<div class="film-t setlist-title">${escapeHtml(it.title)}</div>` +
          `<div class="film-a setlist-artist">${escapeHtml(it.artist || '')}</div></div>`;
      }).join('');
      // .film-frames 的 top:50% 對齊來源中線，再往上捲到正在播放那格置中（片門在同一條線上）。
      // 只送「往上捲幾格」，實際距離由 CSS 乘上格高 --film-fh——格高會跟著使用者的
      // 「整體縮放」變，乘法留在 CSS 才不會在拉倍率時停在用舊格高算出來的位置。
      frames.style.setProperty('--film-shift', String(center + 0.5));
    },
  };

  // ═══════════════════════════════════════════
  // minimal-board：極簡歌單 —— 大字正在唱，底部一行已唱歌名（放不下才跑馬燈）
  // 背景一律透明；三款外觀只換字體層級、細線／細框與少量星點（data-mb-skin）。
  // 只有歌真的換了才重播進場動畫，其他同步（暫停、設定）不重播。
  // ═══════════════════════════════════════════
  const MB_STARS = [[8, 18, 0.9], [91, 12, 0.7], [84, 72, 1.1], [14, 80, 0.6], [62, 8, 0.8]];
  let mbLastKey = null;
  const mbTickerTimers = new WeakMap();
  const minimalBoard = {
    mount(root) {
      mbLastKey = null;
      root.innerHTML =
        '<div class="lay-stage mb-stage"><div class="mb-board">' +
          MB_STARS.map(([x, y, s], i) => `<span class="mb-star" style="left:${x}%;top:${y}%;--mb-star:${s};animation-delay:${i * 1.3}s"></span>`).join('') +
          // 以下裝飾只在 mount 建一次、render 不重建，所以星點閃爍、光點游走不會因為換歌或暫停而中斷；
          // 音波與唱片只看 <html data-sl-playing>，播放就動、暫停就停。
          '<span class="mb-glint" aria-hidden="true"></span>' +
          '<div class="mb-head"><span class="mb-eye" id="mb-eye"></span><span class="mb-head-end">' +
            '<span class="mb-num" id="mb-num"></span>' +
            '<span class="mb-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></span></div>' +
          '<div class="mb-rule"></div>' +
          '<div class="mb-now" id="mb-now"><div class="mb-disc" aria-hidden="true"><span class="mb-disc-label"></span></div>' +
            '<div class="mb-text"><div class="mb-title" id="mb-t"></div><div class="mb-artist" id="mb-a"></div></div></div>' +
          '<div class="mb-foot" id="mb-foot"><span class="mb-foot-lbl" id="mb-foot-lbl"></span>' +
            '<div class="mb-ticker" id="mb-ticker"><div class="mb-track" id="mb-track"></div></div></div>' +
        '</div></div>';
    },
    render(root) {
      const cur = model.current;
      const idle = idleSlotText();
      const single = isSingleMode();
      const board = root.querySelector('.mb-board');
      const foot = root.querySelector('#mb-foot');
      if (single) {
        if (board) board.hidden = !cur && !idle;
        root.querySelector('#mb-eye').textContent = cur ? lastLabels.nowPlaying : '';
        root.querySelector('#mb-num').textContent = '';
        root.querySelector('#mb-t').textContent = cur ? cur.title : idle;
        root.querySelector('#mb-a').textContent = cur && cur.artist ? cur.artist : '';
        root.querySelector('#mb-now').classList.remove('is-next');
        if (foot) foot.hidden = true;
        return;
      }
      if (board) board.hidden = false;
      const next = !cur && !idle && model.upcoming.length ? model.upcoming[0] : null;
      const shown = cur || next;
      root.querySelector('#mb-eye').textContent = cur ? lastLabels.nowPlaying
        : idle ? '' : next ? lastLabels.wait : (model.active ? t('setlist.startingSoon') : t('setlist.notStarted'));
      root.querySelector('#mb-num').textContent = cur ? `#${model.past.length + 1}` : '';
      const titleEl = root.querySelector('#mb-t');
      titleEl.textContent = shown ? shown.title : idle;
      root.querySelector('#mb-a').textContent = shown && shown.artist ? shown.artist : '';
      root.querySelector('#mb-now').classList.toggle('is-next', !cur && !!next);
      const key = shown ? `${cur ? 'now' : 'next'}:${shown.title}:${shown.artist || ''}:${model.past.length}` : idle ? 'idle' : 'empty';
      if (key !== mbLastKey) {
        mbLastKey = key;
        board.classList.remove('is-enter');
        void board.offsetWidth; // 重新觸發進場動畫
        board.classList.add('is-enter');
      }
      // 底部已唱：只放真正唱過的歌（暫停中的這首仍算正在唱，不會跑進來）；一首都沒有就整條隱藏
      const past = model.past;
      foot.hidden = past.length === 0;
      root.querySelector('#mb-foot-lbl').textContent = lastLabels.done;
      const track = root.querySelector('#mb-track');
      const text = past.map((s) => s.title).join('　·　');
      let one = track.firstElementChild;
      if (!text || one?.textContent !== text) {
        clearTimeout(mbTickerTimers.get(track));
        mbTickerTimers.delete(track);
        track.classList.remove('is-moving');
        track.style.removeProperty('--mb-dur');
        if (!text) { track.replaceChildren(); return; }
        one = document.createElement('span');
        one.className = 'mb-seg';
        one.textContent = text;
        track.replaceChildren(one);
      }
      // 暫停、續播等快照若沒有改已唱歌曲，保留正在捲動的節點與動畫。
      // 仍重看寬度與速度設定，避免來源縮放／換字型後卡在舊的距離。
      if (mbTickerTimers.has(track)) return;
      const ticker = root.querySelector('#mb-ticker');
      let tries = 0;
      const scheduleMeasure = (delay) => mbTickerTimers.set(track, setTimeout(measure, delay));
      const measure = () => {
        mbTickerTimers.delete(track);
        if (!one.isConnected) return;
        if (ticker.clientWidth === 0) {
          // OBS 場景隱藏或剛載入，不把 0 當作有效寬度；最多再試約 10 秒。
          if (tries++ < 20) scheduleMeasure(500);
          return;
        }
        const duplicate = one.nextElementSibling;
        if (one.scrollWidth <= ticker.clientWidth + 2) {
          if (duplicate) {
            duplicate.remove();
            track.classList.remove('is-moving');
            track.style.removeProperty('--mb-dur');
          }
          return;
        }
        if (!duplicate) {
          // 兩份相同文字，捲到第二份開始時正好接回第一份。
          const copy = one.cloneNode(true);
          copy.setAttribute('aria-hidden', 'true');
          track.appendChild(copy);
        }
        const speed = Math.max(8, Number(curStyle.minimalTickerSpeed) || 24) * fitFactor;
        const duration = `${Math.max(6, one.offsetWidth / speed).toFixed(2)}s`;
        if (track.style.getPropertyValue('--mb-dur') !== duration) track.style.setProperty('--mb-dur', duration);
        if (!duplicate) track.classList.add('is-moving');
      };
      // 背景 OBS 來源的 rAF 可能暫停，排程仍用 timer。
      scheduleMeasure(30);
    },
  };

  // ═══════════════════════════════════════════
  // now-playing：單曲看板 —— 畫面上只有「現在這首」（歌名＋可選歌手），沒有已唱／未唱清單。
  // 沒歌時顯示待機文字（可自訂；留空依顯示語言帶預設）。四款外觀在 setlist.css 用
  // data-np-skin 換整個造型；舞台與 root 永遠不鋪底色。
  // 換歌（或歌↔待機）才走進出場：舊卡片標 is-leaving、計時器到期才拔掉，新卡片標 is-enter；
  // 兩張疊在同一格裡交叉淡換，版面不跳。暫停／續播、改設定、改待機文字都只就地更新文字。
  // 計時器用 setTimeout 而不是 animationend／rAF：OBS 節流背景來源時兩者都可能不觸發，
  // 減少動態效果時 animationend 也根本不會來，舊卡片會永遠留在畫面上。
  // ═══════════════════════════════════════════
  const NP_LEAVE_MS = 520;
  const NP_MARQUEE_PX_PER_SEC = 45;
  let npShownKey = null;
  let npLeaveTimers = [];
  function npIdleText() {
    const custom = typeof curStyle.nowIdleText === 'string' ? curStyle.nowIdleText.trim() : '';
    return custom || t('setlist.idleDefault');
  }
  function npBuildCard(cur) {
    const card = document.createElement('div');
    card.className = cur ? 'np-card' : 'np-card is-idle';
    if (cur) {
      const eye = document.createElement('div');
      eye.className = 'np-eye';
      const dot = document.createElement('span');
      dot.className = 'np-dot';
      dot.setAttribute('aria-hidden', 'true');
      const eyeText = document.createElement('span');
      eyeText.className = 'np-eye-text';
      eye.append(dot, eyeText);
      // np-strip 承載底色／內距（紙膠帶），裡面的 np-title 是跑馬燈的裁切框、不帶內距：
      // 跑馬燈用 clientWidth 算位移，裁切框有內距的話尾巴會被切掉一段內距寬。
      const strip = document.createElement('div');
      strip.className = 'np-strip';
      const title = document.createElement('div');
      title.className = 'np-title';
      title.textContent = cur.title;
      // 長歌名跑馬燈：通用速度 18px/s 對單曲大字太慢（實測要 70 多秒才捲完一趟、換歌前根本看不出在動），
      // 這裡指定較快的速度並跟著來源尺寸放大。
      title.dataset.mqSpeed = String(Math.round(NP_MARQUEE_PX_PER_SEC * (fitFactor || 1)));
      strip.appendChild(title);
      const artist = document.createElement('div');
      artist.className = 'np-artist';
      artist.textContent = cur.artist || '';
      artist.hidden = !cur.artist;
      // 裝飾元素（預設隱藏）：卡帶的捲軸、迷你播放器的音量條、復古視窗的按鈕都用這五個 <i>，
      // 由 setlist.css 依 data-np-skin 決定要不要顯示、顯示幾個。純裝飾，不帶任何文字。
      const deco = document.createElement('span');
      deco.className = 'np-deco';
      deco.setAttribute('aria-hidden', 'true');
      for (let k = 0; k < 5; k += 1) deco.appendChild(document.createElement('i'));
      card.append(eye, strip, artist, deco);
    } else {
      const idle = document.createElement('div');
      idle.className = 'np-idle';
      card.appendChild(idle);
    }
    return card;
  }
  const nowPlaying = {
    mount(root) {
      npLeaveTimers.forEach(clearTimeout);
      npLeaveTimers = [];
      npShownKey = null;
      root.innerHTML = '<div class="lay-stage np-stage"><div class="np-slot" id="np-slot"></div></div>';
    },
    render(root) {
      const slot = root.querySelector('#np-slot');
      if (!slot) return;
      const cur = model.current;
      const showIdle = curStyle.nowIdleShow !== false;
      const key = cur ? `song:${cur.trackKey || cur.key}` : (showIdle ? 'idle' : 'none');
      if (key !== npShownKey) {
        npShownKey = key;
        slot.querySelectorAll('.np-card:not(.is-leaving)').forEach((old) => {
          old.classList.remove('is-enter');
          old.classList.add('is-leaving');
          const timer = setTimeout(() => {
            npLeaveTimers = npLeaveTimers.filter((x) => x !== timer);
            old.remove();
          }, NP_LEAVE_MS);
          npLeaveTimers.push(timer);
        });
        if (key !== 'none') {
          const card = npBuildCard(cur);
          card.classList.add('is-enter');
          slot.appendChild(card);
        }
      }
      // 就地更新（不重播動畫）：標籤與待機文字可能因為改設定或切語言而變
      const live = slot.querySelector('.np-card:not(.is-leaving)');
      if (!live) return;
      const eyeText = live.querySelector('.np-eye-text');
      // 預設標籤自帶「▶ 」；這款前面已有狀態燈，去掉箭頭免得兩個符號疊在一起
      if (eyeText) eyeText.textContent = lastLabels.nowPlaying.replace(/^[▶►]\s*/, '');
      const idle = live.querySelector('.np-idle');
      if (idle) idle.textContent = npIdleText();
      // 同一首的歌名會因簡轉繁／日文判定而改字，沿用跑馬燈的包裝元素，不重播卡片轉場。
      if (cur) {
        const title = live.querySelector('.np-title');
        const titleText = title?.querySelector(':scope > .sl-mq') || title;
        if (titleText && titleText.textContent !== cur.title) titleText.textContent = cur.title;
      }
      // 歌手那一行可能後來才多出調性（分析完成、變調），同一首歌不重建卡片，就地換字
      const artist = live.querySelector('.np-artist');
      if (artist && cur) { artist.textContent = cur.artist || ''; artist.hidden = !cur.artist; }
    },
  };

  const LAYOUTS = { classic, simple, timeline, diagonal, constellation, terminal, billboard, cards, signal, index, flap, note, film, 'now-playing': nowPlaying, 'minimal-board': minimalBoard, ...skinLayouts };

  // ─── 單曲模式共用外層轉場（作用於外層容器，不干擾模板自身動畫與跑馬燈）───
  // 僅於開唱、切歌（含同曲不同 entryId）、收尾才播放；暫停／續播、改色、重連與調尺寸不重播。
  // 快速連切最多只留一張退場卡；計時器用 setTimeout 避免 OBS 背景節流時漏清。
  const SINGLE_LEAVE_MS = 320;
  const SINGLE_ENTER_MS = 460;
  let singleShownKey = null;
  let singleLeaveTimer = null;
  let singleEnterTimer = null;
  function clearSingleTransition() {
    if (singleLeaveTimer) { clearTimeout(singleLeaveTimer); singleLeaveTimer = null; }
    if (singleEnterTimer) { clearTimeout(singleEnterTimer); singleEnterTimer = null; }
    rootEl.querySelectorAll(':scope > .sl-single-ghost').forEach((g) => g.remove());
    rootEl.querySelectorAll(':scope > .sl-single-enter').forEach((n) => n.classList.remove('sl-single-enter'));
  }
  function stripCloneIds(node) {
    if (!node || node.nodeType !== 1) return;
    node.removeAttribute('id');
    node.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
  }
  function syncSingleModeAttrs() {
    const html = document.documentElement;
    if (isSingleMode()) {
      html.dataset.slMode = 'single';
      html.dataset.slSingleAnim = SINGLE_ANIM_GROUP[layoutId] || 'fade-up';
    } else {
      delete html.dataset.slMode;
      delete html.dataset.slSingleAnim;
    }
  }
  function currentSingleTransitionKey() {
    if (model.current) return `song:${model.current.trackKey || model.current.key}`;
    return idleSlotText() ? 'idle' : 'none';
  }
  function primaryStageEl() {
    return rootEl.querySelector(':scope > .lay-stage:not(.sl-single-ghost), :scope > .classic-shell:not(.sl-single-ghost)');
  }

  // ─── 版型掛載/切換 ───
  function setLayout(id) {
    if (!Object.hasOwn(LAYOUTS, id)) id = 'classic';
    clearSingleTransition();
    singleShownKey = null;
    layoutId = id;
    document.documentElement.dataset.layout = id;
    syncSingleModeAttrs();
    syncOutputMode();
    rootEl.innerHTML = '';
    LAYOUTS[id].mount(rootEl);
    applyBlockOffsets();
    // 切版型會改變填滿/場景語意，字級與間距的 px 基準也跟著換算方式改變。
    applyFit({ force: true });
  }
  function isPlayingFlag(data) {
    const cur = data ? data.current : null;
    return !!cur && cur.playing === true;
  }

  function renderWithSingleTransition(lay) {
    syncSingleModeAttrs();
    const single = isSingleMode();
    let shouldEnter = false;
    if (single) {
      const nextKey = currentSingleTransitionKey();
      if (singleShownKey !== null && nextKey !== singleShownKey) {
        // 先複製目前畫面當退場卡（最多保留一張），再重繪新曲。
        if (singleLeaveTimer) { clearTimeout(singleLeaveTimer); singleLeaveTimer = null; }
        rootEl.querySelectorAll(':scope > .sl-single-ghost').forEach((g) => g.remove());
        if (singleShownKey !== 'none') {
          const prevStage = primaryStageEl();
          if (prevStage && !prevStage.hidden) {
            const ghost = prevStage.cloneNode(true);
            stripCloneIds(ghost);
            ghost.classList.remove('sl-single-enter');
            ghost.classList.add('sl-single-ghost', 'is-leaving');
            ghost.setAttribute('aria-hidden', 'true');
            rootEl.appendChild(ghost);
            singleLeaveTimer = setTimeout(() => {
              singleLeaveTimer = null;
              ghost.remove();
            }, SINGLE_LEAVE_MS);
          }
        }
        shouldEnter = nextKey !== 'none';
      }
      singleShownKey = nextKey;
    } else if (singleShownKey !== null) {
      singleShownKey = null;
      clearSingleTransition();
    }
    lay.render(rootEl);
    if (shouldEnter) {
      const liveStage = primaryStageEl();
      if (liveStage && !liveStage.hidden) {
        if (singleEnterTimer) { clearTimeout(singleEnterTimer); singleEnterTimer = null; }
        liveStage.classList.remove('sl-single-enter');
        void liveStage.offsetWidth;
        liveStage.classList.add('sl-single-enter');
        singleEnterTimer = setTimeout(() => {
          singleEnterTimer = null;
          liveStage.classList.remove('sl-single-enter');
        }, SINGLE_ENTER_MS);
      }
    }
    return single;
  }

  let decorFramePending = false;
  let classicRenderSize = '';
  const classicSize = () => {
    const html = document.documentElement;
    return [html.clientWidth, html.clientHeight, rootEl.clientWidth, rootEl.clientHeight].join(':');
  };

  // A FontFaceSet has a fresh ready promise for each new loading cycle.
  // Don't trust geometry recorded before that promise has actually settled.
  let observedFontReady = null, settledFontReady = null;
  function readyFontGeneration() {
    const fonts = document.fonts;
    const ready = fonts?.ready;
    if (!ready || typeof ready.then !== 'function') return null;
    if (observedFontReady !== ready) {
      observedFontReady = ready;
      settledFontReady = null;
      ready.then(() => {
        if (observedFontReady === ready) settledFontReady = ready;
      });
    }
    return fonts.status === 'loaded' && settledFontReady === ready ? ready : null;
  }

  let classicBlockMetrics = null;
  function classicBlockGeometry() {
    const queues = ['#cl-up', '#cl-past'].map((id) => {
      const box = rootEl.querySelector(id);
      const runway = box?.querySelector(':scope > .sl-queue-runway');
      const track = runway?.firstElementChild;
      return track ? [box.clientWidth, box.clientHeight, track.scrollHeight,
        track.getBoundingClientRect().height, getComputedStyle(runway).rowGap] : null;
    });
    const title = rootEl.querySelector('#cl-t');
    const titleMetrics = title ? [title.clientWidth, title.querySelector(':scope > .sl-mq')?.scrollWidth] : null;
    return JSON.stringify([document.documentElement.dataset.theme, titleMetrics, ...queues]);
  }
  function canReuseClassicBlocks() {
    const fonts = readyFontGeneration();
    return !!classicBlockMetrics && classicBlockMetrics.fonts === fonts
      && classicBlockMetrics.geometry === classicBlockGeometry() && fonts === readyFontGeneration();
  }

  function applyPlayingFlag() {
    document.documentElement.dataset.slPlaying = model.current && model.playing ? '1' : '0';
  }

  function sameClassicContents(before, after) {
    const sameRows = (oldRows, newRows) => oldRows.length === newRows.length && oldRows.every((row, i) => {
      const next = newRows[i];
      return row.title === next.title && row.artist === next.artist && row.key === next.key && row.offset === next.offset;
    });
    return before.active === after.active && before.startedAt === after.startedAt && before.showTime === after.showTime
      && before.current && after.current && before.current.trackKey === after.current.trackKey
      && before.current.title === after.current.title && before.current.artist === after.current.artist
      && sameRows(before.past, after.past) && sameRows(before.upcoming, after.upcoming);
  }

  function renderActive() {
    classicBlockMetrics = null;
    if (layoutId === 'classic') readyFontGeneration();
    // 播放／暫停狀態掛在 <html>，任何版型的 CSS 都能直接用（音波、轉盤等跟著狀態動的裝飾）
    applyPlayingFlag();
    // 每次重繪都先對齊目前來源尺寸：resize 事件依賴瀏覽器的 rendering lifecycle，
    // 場景被隱藏、視窗最小化等情況可能延後送達；換歌時順手重算就不會停在舊尺寸。
    applyFit();
    const lay = LAYOUTS[layoutId] || classic;
    const single = typeof renderWithSingleTransition === 'function' ? renderWithSingleTransition(lay) : (lay.render(rootEl), false);
    applyLabels();
    if (isFillLayout() && !single) fitRows();
    fitNoteSheet();
    classicRenderSize = layoutId === 'classic' && !single ? classicSize() : '';
    // Multiple renders before paint all leave the same final DOM. Measuring it
    // more than once clones the same scroll track again and restarts its CSS animation.
    if (!decorFramePending) {
      decorFramePending = true;
      requestAnimationFrame(() => {
        decorFramePending = false;
        const classicFull = layoutId === 'classic' && !!classicRenderSize;
        const fonts = classicFull ? readyFontGeneration() : null;
        applyMarquees();
        applyQueueScrolls();
        if (fonts && fonts === readyFontGeneration()) {
          classicBlockMetrics = { fonts, geometry: classicBlockGeometry() };
        }
      });
    }
  }

  // ── 長歌名跑馬燈：文字超出容器時來回滾動（不超出就維持靜態，不加動畫）──
  const MARQUEE_SEL = '.ns-title, .setlist-title, .bb-name, .card-title, .t-line, .sk-title, .flap-lb, .np-title';
  function applyMarquees() {
    // 先完成整列的文字包裝與樣式重置，再集中量寬，避免每首歌都觸發一次版面重算。
    const rows = Array.from(rootEl.querySelectorAll(MARQUEE_SEL), (el) => {
      let span = el.querySelector(':scope > .sl-mq');
      if (!span) {
        span = document.createElement('span');
        span.className = 'sl-mq';
        while (el.firstChild) span.appendChild(el.firstChild);
        el.appendChild(span);
      }
      el.classList.remove('sl-marquee');
      el.style.removeProperty('--sl-mq-dist');
      return { el, span };
    });
    const widths = rows.map(({ el, span }) => span.scrollWidth - el.clientWidth);
    rows.forEach(({ el }, index) => {
      const overflow = widths[index];
      if (overflow > 4) {
        el.classList.add('sl-marquee');
        el.style.setProperty('--sl-mq-dist', `${-overflow}px`);
        // data-mq-speed（px/s）讓個別版型指定捲動速度；沒指定就維持原本的 18px/s
        const speed = Number(el.dataset.mqSpeed) > 0 ? Number(el.dataset.mqSpeed) : 18;
        el.style.setProperty('--sl-mq-dur', `${Math.max(6, Math.round(overflow / speed))}s`);
      }
    });
  }

  // 初始 layout/theme：URL 參數作為 socket 連上前的 fallback
  if (q.get('theme')) applyTheme(q.get('theme'));
  let configuredLayout = q.get('layout') || 'classic';
  setLayout(configuredLayout);
  renderActive();

  // 來源尺寸變化（OBS 直接拉 Browser Source、面板預覽切換模擬尺寸）都要重排。
  // 部分嵌入式 WebView 的 ResizeObserver 會在 observe() 當下丟錯，故包 try 並保留 resize 事件。
  try {
    if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleFit).observe(rootEl);
  } catch (e) { /* 退回下面的 resize 監聽 */ }
  window.addEventListener('resize', scheduleFit);

  const SETLIST_LAYOUTS = ['classic', 'simple', 'timeline', 'diagonal', 'constellation', 'terminal', 'billboard', 'cards', 'signal', 'index', 'label', 'glow', 'round', 'pager', 'haunt', 'flap', 'note', 'film', 'now-playing', 'minimal-board'];
  const effTarget = (l) => (SETLIST_LAYOUTS.includes(l) ? l : 'classic');
  // 取某版型生效的設定；舊 payload 仍可讀，避免 OBS 快取中的舊頁面在更新過渡時失去外觀。
  function effStyleFrom(data, layout) {
    if (!data) return null;
    if (data.styles && data.styles[layout]) return data.styles[layout];
    // 與 server/state/app-state.js、app-setlist-panel.js 的 SETLIST_SCENE 同步：
    // film 也是 position:fixed 全幅疊層，跟這三個共用同一套 sceneStyles 相容欄位。
    const SCENE = ['timeline', 'diagonal', 'constellation', 'film'];
    if (SCENE.includes(layout) && data.sceneStyles && data.sceneStyles[layout]) return data.sceneStyles[layout];
    return data.style || null;
  }

  // ─── Socket ───
  // 記住最近一次收到的原始資料，簡轉繁設定切換時要用同一份原始資料重新 normalize，
  // 不能只改旗標不重繪——normalize() 是唯一做轉換的地方，且轉換結果已經寫進 model 裡。
  let lastRawData = null;
  rerenderFromRaw = () => { if (lastRawData) renderSetlist(); };
  let setlistSnapshot = null;
  let editingLayout = null;
  let layoutDemoData = null;
  let layoutController = null;

  function renderSetlist({ refreshStyle = false, allowPlayingOnly = false } = {}) {
    let data = layoutDemoData || lastRawData || {};
    let nextLayout = editingLayout || configuredLayout;
    const configuredStyle = effStyleFrom(setlistSnapshot, configuredLayout);
    const configuredSingle = SINGLE_MODE_CAPABLE.has(configuredLayout) && configuredStyle?.displayMode === 'single';
    let nextSingle = false;

    if (configuredLayout === 'now-playing' || editingLayout === 'now-playing') {
      const rawIdle = editingLayout && editingLayout !== 'now-playing' ? editingLayout : setlistSnapshot?.idleLayout;
      const idleLayout = rawIdle === 'same' ? null : rawIdle;
      // 編輯期間固定進入時的版型，避免播放狀態改變後把位移寫到另一份版型。
      const activity = editingLayout ? (editingLayout === 'now-playing' ? 'singing' : 'idle') : previewActivity;
      const trackStarted = !!data.current && data.currentTrackStarted !== false;
      if (activity === 'singing') {
        if (!trackStarted) {
          data = { ...data, current: { id: 'preview-song', entryId: 'preview-song', title: t('settings.setlist.previewSampleSong', { n: 1 }), playing: true }, currentTrackStarted: true };
        }
      } else if (activity === 'idle' || !trackStarted) {
        // 待命的曲目已經由伺服器排進 upcoming，避免同時顯示為「正在播放」。
        data = { ...data, current: null };
        if (idleLayout && Object.hasOwn(LAYOUTS, idleLayout)) {
          nextLayout = idleLayout;
          if (activity === 'idle' && !data.songs?.length && !data.upcoming?.length) {
            data.songs = [{ id: 'preview-done', title: t('settings.setlist.previewSampleSong', { n: 1 }) }];
            data.upcoming = [{ title: t('settings.setlist.previewSampleSong', { n: 2 }) }];
          }
        }
      }
    } else if (configuredSingle) {
      const rawIdle = editingLayout && editingLayout !== configuredLayout ? editingLayout : setlistSnapshot?.idleLayout;
      const idleLayout = rawIdle === 'same' ? configuredLayout : rawIdle;
      let activity = previewActivity;
      if (editingLayout) {
        // 「閒聊中」的同模板完整清單與單曲共用版型 ID，不能只用 ID 推斷是唱歌。
        const editsIdle = editingLayout !== configuredLayout || (rawIdle === 'same' && previewActivity === 'idle');
        activity = editsIdle ? 'idle' : 'singing';
      }
      const trackStarted = !!data.current && data.currentTrackStarted !== false;
      if (activity === 'singing') {
        nextSingle = true;
        if (!trackStarted) {
          data = { ...data, current: { id: 'preview-song', entryId: 'preview-song', title: t('settings.setlist.previewSampleSong', { n: 1 }), playing: true }, currentTrackStarted: true };
        }
      } else if (activity === 'idle' || (!trackStarted && idleLayout)) {
        // 閒聊分支一律用所選模板的完整清單模式，即使那套模板平常也設定了單曲。
        data = { ...data, current: null };
        if (idleLayout && Object.hasOwn(LAYOUTS, idleLayout)) {
          nextLayout = idleLayout;
          nextSingle = false;
          if (activity === 'idle' && !data.songs?.length && !data.upcoming?.length) {
            data.songs = [{ id: 'preview-done', title: t('settings.setlist.previewSampleSong', { n: 1 }) }];
            data.upcoming = [{ title: t('settings.setlist.previewSampleSong', { n: 2 }) }];
          }
        } else {
          nextSingle = true;
        }
      } else if (!trackStarted) {
        // 預載下一首但尚未開唱：先不顯示該首的單曲卡。
        data = { ...data, current: null };
        nextSingle = true;
      } else {
        nextSingle = true;
      }
    }

    const modeChanged = nextSingle !== effectiveSingleMode;
    effectiveSingleMode = nextSingle;
    if (modeChanged) {
      clearSingleTransition();
      singleShownKey = null;
    }
    const changed = nextLayout !== layoutId;
    if (changed) setLayout(nextLayout);
    if (changed || refreshStyle) {
      const style = effStyleFrom(setlistSnapshot, layoutId);
      applyStyle(layoutController ? layoutController.filterIncoming(style) : style, { rerender: false });
    }
    // 曲目模型的調性文字依賴目前版型的 showKey，必須先套用快照中的樣式。
    const previousModel = model;
    model = normalize(data);
    // 經典歌單暫停／續播只有狀態旗標變動時，保留兩邊的捲動軌道位置。
    if (allowPlayingOnly && !refreshStyle && !editingLayout && !layoutDemoData
        && layoutId === 'classic' && !effectiveSingleMode && !changed && !modeChanged
        && previousModel.playing !== model.playing && sameClassicContents(previousModel, model)
        && classicRenderSize === classicSize() && !applyFit()) {
      applyPlayingFlag();
      return;
    }
    renderActive();
  }

  function applySetlistSnapshot(data, refreshStyle = false, checkPlaying = false) {
    if (!data) return;
    const firstSnapshot = !setlistSnapshot;
    const allowPlayingOnly = checkPlaying && !firstSnapshot
      && data.layout === setlistSnapshot.layout && data.theme === setlistSnapshot.theme
      && data.idleLayout === setlistSnapshot.idleLayout;
    setlistSnapshot = data;
    lastRawData = data;
    if (data.current || data.songs?.length || data.upcoming?.length) layoutDemoData = null;
    if (data.layout) configuredLayout = data.layout;
    if (data.theme) applyTheme(data.theme);
    renderSetlist({ refreshStyle: firstSnapshot || refreshStyle, allowPlayingOnly });
  }
  // 字體別名：同一款字型可能有一個以上「家族名稱」（見 setlist-style-schema.js 的
  // setFontAliases 註解），這裡抓一次 /api/fonts 灌進 schema，讓 fontDisplay/fontBody/
  // fontMono 這三個欄位的 cssTransform 套用時能對到候選清單，不只賭使用者選的那個名稱
  // 系統剛好認得。抓到之前若已經套用過一次樣式（curStyle），補套一次讓字體立刻生效。
  fetch('/api/fonts').then((res) => res.json()).then((data) => {
    if (data && data.success && window.SetlistStyleSchema) {
      window.SetlistStyleSchema.setFontAliases(data.aliases);
      if (curStyle) applyStyle(curStyle);
    }
  }).catch(() => { /* 靜默：拿不到別名就照舊只用單一名稱 */ });
  // 面板內嵌的預覽 iframe（?preview=1）註冊成 setlist-preview：資料照餵、不計入連線數（同 display）。
  SocketClient.init(isPreviewClient ? 'setlist-preview' : 'setlist');
  SocketClient.on('setlist:update', (data) => applySetlistSnapshot(data, false, !isPreviewClient));
  SocketClient.on('setlist:theme', ({ theme } = {}) => applyTheme(theme));
  // payload = { target, style }（向後相容：直接是 style 物件）；只套用符合目前版型的那一份
  SocketClient.on('setlist:style', (payload) => {
    const target = payload?.target || layoutId;
    const style = payload?.style || payload;
    const templateStyles = setlistSnapshot?.styles;
    const prevMode = templateStyles?.[target]?.displayMode;
    if (templateStyles) {
      if (target === 'shared') return;
      if (Object.hasOwn(templateStyles, target)) templateStyles[target] = style;
    }
    // 切換目前模板的完整清單／單曲模式時，需要透過 renderSetlist 重新評估有效版型與閒聊分支。
    if (target === effTarget(configuredLayout) && style && style.displayMode !== prevMode) {
      renderSetlist({ refreshStyle: true });
      return;
    }
    if (target !== effTarget(layoutId) && target !== 'shared') return;
    // 排版模式拖動中，伺服器回彈的是拖動途中較舊的框；以預覽本地的框為準（見 preview-layout-setlist.js）。
    // 伺服器送整份樣式。若只調整背板色或透明度，CSS 已即時套用，不必讓清單動畫回到開頭。
    applyStyle(layoutController ? layoutController.filterIncoming(style) : style, {
      keepBackdropMotion: !!templateStyles && payload?.style === style && !layoutController,
      keepBlockMotion: !!templateStyles && payload?.style === style,
    });
  });

  // ─── 排版模式（只有面板內嵌的預覽 iframe 會用到）───
  // 正式 OBS 來源沒有 preview=1、也不在面板的 iframe 裡，訊息一律不理；排版用的兩支腳本只在父視窗
  // 要求時才動態載入，OBS 不會多任何腳本、事件監聽或外框。
  let layoutQueue = null;
  function loadLayoutScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = reject;
      document.head.appendChild(el);
    });
  }
  function hasSetlistData() {
    return !!(model.current || (model.past && model.past.length) || (model.upcoming && model.upcoming.length));
  }
  function setLayoutMode(msg) {
    if (!msg.on && !layoutController && !layoutQueue) return;
    if (!layoutQueue) {
      layoutQueue = loadLayoutScript('/js/preview-layout.js')
        .then(() => loadLayoutScript('/js/preview-layout-setlist.js'))
        .then(() => {
          layoutController = window.PreviewLayoutSetlist.attach({
            root: rootEl,
            getStyle: () => curStyle,
            // 只換框的四個欄位、其他外觀沿用最新一份，在本地立刻重排（不等伺服器回彈）。
            applyPanel: (rect) => applyStyle({ ...curStyle, panelX: rect.x, panelY: rect.y, panelW: rect.w, panelH: rect.h }),
            applyStyle,
            getLayout: () => layoutId,
            // 區塊位移同理：只換那五個欄位，本地立刻套用。
            applyBlocks: (b) => applyStyle({ ...curStyle, blockNowX: b.nx, blockNowY: b.ny, blockListX: b.lx, blockListY: b.ly, blockLink: b.link }, { keepBlockMotion: true }),
            hasData: hasSetlistData,
            // 示範資料只畫在這個預覽裡，不經伺服器廣播（廣播會連真正的 OBS 歌單一起換掉）。
            showDemo: (data) => { layoutDemoData = data; renderSetlist(); },
            restoreData: () => { layoutDemoData = null; renderSetlist(); },
            post: (data) => window.parent.postMessage(data, window.location.origin),
          });
        });
    }
    // 依序套用：開了又馬上關時，關的那一次一定排在開的後面。
    layoutQueue = layoutQueue.then(() => {
      if (!layoutController) return;
      if (msg.on && Object.hasOwn(LAYOUTS, msg.layout)) {
        if (editingLayout !== msg.layout) {
          editingLayout = msg.layout;
          renderSetlist();
        }
        layoutController.set(msg);
      } else {
        layoutController.set({ ...msg, on: false });
        editingLayout = null;
        renderSetlist();
      }
    })
      .catch(() => { layoutQueue = null; });
  }
  if (isPreviewClient) {
    window.addEventListener('message', (e) => {
      if (window.parent === window || e.source !== window.parent || e.origin !== window.location.origin) return;
      const d = e.data;
      if (d && d.type === 'setlist-layout:set') setLayoutMode(d);
      else if (d && d.type === 'setlist-layout:apply' && layoutController) layoutController.applyState(d);
    });
  }
  SocketClient.on('setlist:layout', ({ layout } = {}) => {
    if (!layout || layout === configuredLayout) return;
    configuredLayout = layout;
    renderSetlist();
  });
  // 示範資料：伺服器純轉播（不落地存檔），面板內預覽 iframe 與真實 OBS 來源都會收到同一份，
  // 讓使用者不必真的開台也能看到外觀設定的效果。
  SocketClient.on('setlist:demo', (data) => { layoutDemoData = null; lastRawData = data; renderSetlist(); });
  // 簡轉繁等歌詞設定：歌單頁跟歌詞顯示頁共用同一份 lyricSettings（同一套 lyric-settings:update
  // 事件），設定改變時用剛才記住的原始資料重新 normalize+渲染，不必等下一次 setlist:update。
  SocketClient.on('lyric-settings:update', (settings) => {
    if (!settings || typeof settings.convertTraditional !== 'boolean') return;
    if (settings.convertTraditional === s2tEnabled) return;
    s2tEnabled = settings.convertTraditional;
    if (lastRawData) renderSetlist();
  });
  // 剛連線／重連時：state:sync 帶著伺服器持久化的 lyricSettings，讓 OBS 來源一載入就套用
  // 正確的簡轉繁設定，不必等某個無關操作觸發下一次 lyric-settings:update 才補上。
  SocketClient.on('state:sync', (state) => {
    if (state && state.lyricSettings && typeof state.lyricSettings.convertTraditional === 'boolean') {
      if (s2tEnabled === state.lyricSettings.convertTraditional) return;
      s2tEnabled = state.lyricSettings.convertTraditional;
      if (lastRawData) renderSetlist();
    }
  });
  // 清除示範資料：向伺服器要一次真實狀態，還原成原本畫面（開台中就是真實已唱/未唱，
  // 沒開台就是空清單，不是「回到示範資料出現之前的畫面」這種本地快取邏輯）。
  function requestSetlist() {
    SocketClient.sendWithCallback('setlist:get', null, (data) => applySetlistSnapshot(data, true));
  }
  SocketClient.on('setlist:demo-clear', requestSetlist);
  SocketClient.on('connection-change', (ok) => {
    if (ok) requestSetlist();
  });
  window.addEventListener('i18n:change', () => {
    localizeDefaultLabels();
    renderSetlist();
  });
})();
