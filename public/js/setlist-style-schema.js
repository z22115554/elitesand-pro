/**
 * 歌單外觀設定（setlistStyle）— 單一事實來源 schema
 *
 * 目的：這份設定過去分散在 4 個地方，每加一個欄位都要記得同步全部：
 *   1. server/routes/socket-handler.js — 預設值 + 驗證邊界（numBounds/strKeys/enumKeys）
 *   2. public/js/app.js               — DOM id 對應 + 數值/格式化（F/NUM/VF）+ DEFAULT_STYLE
 *   3. public/js/setlist.js           — CSS 變數套用（applyStyle）
 *   4. public/index.html              — 實際的滑桿/選單/色票控制項
 * 漏接任何一處都會產生「設定改了沒反應」類的 bug（例如 2026-06-30 的 cnSpread/timeFormat
 * 即時預覽問題，根因就是欄位資訊分散導致某一環忘記處理）。
 *
 * 這份 schema 把「型別 / 預設值 / 合法範圍 / DOM 對應 / CSS 變數套用規則」集中定義，
 * server 用它產生預設值物件與驗證器，client 用它產生 collect/adopt 的通用迴圈與
 * applyStyle 的通用 CSS 套用。第 4 項（HTML 控制項本體）仍需手動加，這是純 UI 呈現，
 * 無法從資料定義自動產生，但只要照現有欄位的 domId 命名規則加一個 <input>/<select> 即可。
 *
 * 【下次要加新欄位時】：
 *   1. 在 SETLIST_STYLE_FIELDS 加一筆定義（決定 type/default/bounds/domId/apply）。
 *   2. 在 index.html 加對應的控制項（id 要跟 schema 的 domId 一致）。
 *   3. 若欄位需要「多欄位合成一個 CSS 變數」（如 accent 衍生出 4 個變數）或「特殊 UI
 *      控件（如一個下拉對應兩個布林欄位）」，才需要另外在 app.js / setlist.js 補一段
 *      特例程式碼——大多數新欄位（純數值滑桿/單一顏色/單一選單）完全不需要碰這兩個檔案。
 *
 * 這個檔案同時給 Node（server require）與瀏覽器（<script> 標籤）使用，故用 UMD 包裝。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SetlistStyleSchema = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── 格式化器：CSS 輸出轉換 + 面板上的數值標籤顯示 ──
  // toCss(v): 寫進 CSS 變數的字串；toLabel(v): 滑桿旁邊 <span class="val"> 顯示的文字
  const FORMATS = {
    px: { toCss: (v) => `${v}px`, toLabel: (v) => `${v}px` },
    percent: { toCss: (v) => `${v}%`, toLabel: (v) => `${v}%` },
    // 面板是 0~100 的百分比滑桿，但 CSS 變數要吃 0~1 的小數（用在 opacity 類變數）
    opacityFraction: { toCss: (v) => String(v / 100), toLabel: (v) => `${v}%` },
    // 面板是小數倍率（0.5~2），CSS 直接吃原始數字，標籤顯示成百分比較好懂
    multiplierPercent: { toCss: (v) => String(v), toLabel: (v) => `${Math.round(v * 100)}%` },
    // 面板是小數（如行高 1.4），CSS 與標籤都用原始數字（標籤固定 2 位小數）
    rawDecimal: { toCss: (v) => String(v), toLabel: (v) => Number(v).toFixed(2) },
    degree: { toCss: (v) => `${v}deg`, toLabel: (v) => `${v}°` },
    // diagonal 斜度：面板是「傾角」正值，CSS rotate 要反向（沿用既有視覺方向）
    degreeNeg: { toCss: (v) => `${-v}deg`, toLabel: (v) => `${v}°` },
    // 陰影/發光/描邊強度：0 時顯示「關」，CSS 由呼叫端(composite)自行處理，這裡僅供標籤用
    offPx: { toCss: (v) => `${v}px`, toLabel: (v) => (Number(v) ? `${v}px` : '關') },
    raw: { toCss: (v) => String(v), toLabel: (v) => String(v) },
    seconds: { toCss: (v) => String(v), toLabel: (v) => `${v}s` },
    pxPerSec: { toCss: (v) => String(v), toLabel: (v) => `${v}px/s` },
  };

  // ── 字體別名（同一款字型的 OpenType name 表可能有一個以上「家族名稱」——nameID 1
  // 相容家族／16 印刷家族，作業系統實際拿去比對已安裝字型用的是哪一個因字型而異；只套用
  // 使用者選的那一個名稱，對不上系統註冊名稱時 CSS 會靜默 fallback 回備援字體，使用者
  // 看起來就像「選了字體卻沒套用」，2026-08-24 使用者在跟唱視圖/歌詞設定實測踩到過。
  // setlist.js（真正跑在 OBS/預覽 iframe 裡）在啟動時抓 /api/fonts 的 aliases 呼叫
  // setFontAliases() 灌進來；這裡只是存一份給下面三個字體欄位的 cssTransform 查表用，
  // 不在這個共用 schema 檔案裡碰 DOM/fetch（這個檔案同時給 Node 用，見檔頭 UMD 註解）。──
  let fontAliasMap = {};
  function setFontAliases(map) { fontAliasMap = (map && typeof map === 'object') ? map : {}; }
  function fontFamilyCss(name, fallback) {
    const candidates = (Array.isArray(fontAliasMap[name]) && fontAliasMap[name].length) ? fontAliasMap[name] : [name];
    const quoted = candidates
      .map((n) => `'${String(n).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`)
      .join(', ');
    return `${quoted}, ${fallback}`;
  }

  // ── 欄位定義 ──
  // type: 'color' | 'number' | 'percent' | 'string' | 'boolean' | 'enum'
  // domId: 對應 HTML 控制項 id；null = 沒有直接的單一控制項（由 app.js 特例處理，
  //        例如 classicShowUpcoming/Done 是由同一個三態下拉衍生的兩個欄位）
  // cssVar: 若設定，applyStyle 會通用套用（配合 format 轉換單位）；composite 欄位
  //        （多欄位合成一個變數，如 accent 衍生 4 個變數）不設 cssVar，由 setlist.js
  //        另外寫的 composite 區塊處理，schema 只提供預設值/驗證。
  // 歌單面板框的基準畫布與最小尺寸（見下方 panelX/Y/W/H 與 resolvePanel）。
  const PANEL_BASE_W = 1920;
  const PANEL_BASE_H = 1080;
  const PANEL_MIN_W = 160;
  const PANEL_MIN_H = 90;

  const SETLIST_STYLE_FIELDS = [
    // 顯示模式：完整清單（預設）或單曲（保留模板外觀，只顯示當前歌名、可選歌手與辨識元素，並附切歌轉場）。
    // 不直接掛 dataAttr：未演唱自動切回閒聊歌單時，該模板即使平常設為單曲也必須以完整清單呈現，由 setlist.js 統一決定有效模式。
    { key: 'displayMode', type: 'enum', default: 'full', values: ['full', 'single'], domId: 'sls-display-mode', needsRerender: true },
    // ── 舊欄位（classic 效果，向後相容）──
    { key: 'scale', type: 'number', default: 1.0, min: 0.6, max: 1.8, domId: 'sls-scale', format: 'multiplierPercent', cssVar: '--sl-scale' },
    // 預設保留文字與卡片的安全對比；關閉才回到完全透明的演出效果。
    // invert=true：預設沒有 data-sl-readable-off 屬性就是保護開啟，舊版儲存設定也安全升級。
    { key: 'readabilityGuard', type: 'boolean', default: true, domId: 'sls-readability-guard', dataAttr: 'data-sl-readable-off', invert: true },
    { key: 'bgColor', type: 'color', default: '#000000', domId: 'sls-bg-color', composite: 'bgScrim' },
    { key: 'bgOpacity', type: 'number', default: 0, min: 0, max: 100, domId: 'sls-bg-opacity', format: 'percent', composite: 'bgScrim' },
    { key: 'textColor', type: 'color', default: '', domId: null, composite: 'textColorOverride', special: 'textColor' },
    { key: 'shadowStrength', type: 'number', default: 0, min: 0, max: 40, domId: 'sls-shadow', format: 'offPx', composite: 'userTextShadow' },
    { key: 'shadowColor', type: 'color', default: '#000000', domId: 'sls-shadow-color', composite: 'userTextShadow' },
    { key: 'glowStrength', type: 'number', default: 0, min: 0, max: 40, domId: 'sls-glow-strength', format: 'offPx', composite: 'userTextShadow' },
    { key: 'glowColor', type: 'color', default: '#ffd6a5', domId: 'sls-glow-color', composite: 'userTextShadow' },
    { key: 'strokeWidth', type: 'number', default: 0, min: 0, max: 8, domId: 'sls-stroke', format: 'offPx', composite: 'stroke' },
    { key: 'strokeColor', type: 'color', default: '#000000', domId: 'sls-stroke-color', composite: 'stroke' },

    // ── 色彩 ──
    { key: 'accent', type: 'color', default: '#d9a25c', domId: 'sls-accent', composite: 'accent' },
    { key: 'accentBright', type: 'color', default: '#f0c587', domId: 'sls-accent-b', cssVar: '--sl-acc-b' },
    { key: 'textPrimary', type: 'color', default: '#f0ead8', domId: 'sls-text-primary', composite: 'textShades' },
    { key: 'textSec', type: 'number', default: 70, min: 0, max: 100, domId: 'sls-text-sec', format: 'percent', composite: 'textShades' },
    { key: 'textDone', type: 'number', default: 52, min: 0, max: 100, domId: 'sls-text-done', format: 'percent', composite: 'textShades' },
    { key: 'textMeta', type: 'number', default: 62, min: 0, max: 100, domId: 'sls-text-meta', format: 'percent', composite: 'textShades' },
    { key: 'cardColor', type: 'color', default: '#0b0907', domId: 'sls-card-color', composite: 'cardBg' },
    { key: 'cardOpacity', type: 'number', default: 93, min: 0, max: 100, domId: 'sls-card-opacity', format: 'percent', composite: 'cardBg' },
    { key: 'borderColor', type: 'color', default: '#f0ead8', domId: 'sls-border-color', composite: 'borderColor' },
    { key: 'borderOpacity', type: 'number', default: 9, min: 0, max: 100, domId: 'sls-border-opacity', format: 'percent', composite: 'borderColor' },
    { key: 'borderWidth', type: 'number', default: 1, min: 0, max: 5, domId: 'sls-border-width', format: 'px', cssVar: '--sl-bw' },

    // ── 字體 ──
    // special: 'font' — 面板用「預設下拉 + 自訂／系統字體」UI 手動處理（見 app-setlist-panel.js
    // initFontPicker），不走通用 domId 綁定；欄位值本身仍是單一字體名稱，cssTransform 照樣通用套用。
    { key: 'fontDisplay', type: 'string', default: 'Fraunces', domId: 'sls-font-display', special: 'font', cssVar: '--sl-fd', cssTransform: (v) => fontFamilyCss(v, "'Noto Serif TC', Georgia, serif") },
    { key: 'fontBody', type: 'string', default: 'Manrope', domId: 'sls-font-body', special: 'font', cssVar: '--sl-fb', cssTransform: (v) => fontFamilyCss(v, "'Noto Sans TC', sans-serif") },
    { key: 'fontMono', type: 'string', default: 'JetBrains Mono', domId: 'sls-font-mono', special: 'font', cssVar: '--sl-fm', cssTransform: (v) => fontFamilyCss(v, 'ui-monospace, monospace') },

    // ── 字級 / 字重 ──
    // fitScale：清單型模板是「來源即畫布」——OBS Browser Source 的實際寬高就是版面框，
    // 這些 px 值會乘上 setlist.js 量到的 --sl-fit 再寫進 CSS（來源在 720×560 時 fit=1，
    // 也就是這裡的數字＝實際像素）。場景版不套用，維持原本的絕對像素語意。
    { key: 'sizeNow', type: 'number', default: 16, min: 10, max: 60, domId: 'sls-size-now', format: 'px', cssVar: '--sl-sz-n', fitScale: true },
    { key: 'sizeList', type: 'number', default: 13, min: 8, max: 24, domId: 'sls-size-list', format: 'px', cssVar: '--sl-sz-l', fitScale: true },
    { key: 'sizeArtist', type: 'number', default: 11, min: 7, max: 18, domId: 'sls-size-artist', format: 'px', cssVar: '--sl-sz-a', fitScale: true },
    { key: 'sizeMeta', type: 'number', default: 10, min: 7, max: 14, domId: 'sls-size-meta', format: 'px', cssVar: '--sl-sz-m', fitScale: true },
    { key: 'fwActive', type: 'string', default: '700', domId: 'sls-fw-active', cssVar: '--sl-fw-n' },
    { key: 'fwList', type: 'string', default: '400', domId: 'sls-fw-list', cssVar: '--sl-fw-l' },

    // ── 外觀幾何 ──
    // cardWidth：只有場景版以外的「舊固定像素小元件」需要；清單型模板改為填滿 OBS 來源後
    // 已不再決定版面，但欄位保留——舊 state.json 讀得回來，也不改變 server 驗證邊界。
    { key: 'cardWidth', type: 'number', default: 340, min: 160, max: 600, domId: 'sls-card-width', format: 'px', cssVar: '--sl-w' },
    { key: 'borderRadius', type: 'number', default: 12, min: 0, max: 32, domId: 'sls-radius', format: 'px', cssVar: '--sl-r-new', fitScale: true },
    { key: 'paddingV', type: 'number', default: 10, min: 0, max: 28, domId: 'sls-padding-v', format: 'px', cssVar: '--sl-pv', fitScale: true },
    { key: 'paddingH', type: 'number', default: 14, min: 0, max: 40, domId: 'sls-padding-h', format: 'px', cssVar: '--sl-ph', fitScale: true },
    { key: 'itemGap', type: 'number', default: 2, min: 0, max: 20, domId: 'sls-item-gap', format: 'px', cssVar: '--sl-gap-new', fitScale: true },
    { key: 'blurAmount', type: 'number', default: 12, min: 0, max: 48, domId: 'sls-blur', format: 'px', cssVar: '--sl-blur-new' },
    // 外框陰影（用強調色，開關 + 兩個數值）
    { key: 'shadowEnabled', type: 'boolean', default: false, domId: 'sls-shadow-enabled', composite: 'boxShadow' },
    { key: 'shadowBlur', type: 'number', default: 20, min: 0, max: 60, domId: 'sls-shadow-blur', format: 'px', composite: 'boxShadow' },
    { key: 'shadowOpacity', type: 'number', default: 0, min: 0, max: 100, domId: 'sls-shadow-opacity', format: 'percent', composite: 'boxShadow' },

    // ── 透明度 ──
    // needsRerender：場景版（timeline/diagonal/constellation）的淡化在 JS render 內計算
    // （以預設值為基準的相對係數，見 setlist.js sceneFadeFactors），改動需重繪；
    // 經典/清單版仍走 cssVar 即時生效。
    { key: 'doneOpacity', type: 'number', default: 54, min: 0, max: 100, domId: 'sls-done-opacity', format: 'percent', cssVar: '--sl-op-d', cssFormat: 'opacityFraction', needsRerender: true },
    { key: 'waitOpacity', type: 'number', default: 72, min: 0, max: 100, domId: 'sls-wait-opacity', format: 'percent', cssVar: '--sl-op-w', cssFormat: 'opacityFraction', needsRerender: true },

    // ── 顯示開關（布林 → data-attr，invert：欄位 true 時「不加」data-attr）──
    { key: 'showArtist', type: 'boolean', default: true, domId: 'sls-show-artist', dataAttr: 'data-hide-artist', invert: true },
    // 調性：接在「正在播放」那首的歌手名字後面（伺服器的 setlist payload current.songKey）。預設關，不改變既有直播畫面。
    { key: 'showKey', type: 'boolean', default: false, domId: 'sls-show-key' },
    { key: 'showNumber', type: 'boolean', default: true, domId: 'sls-show-number', dataAttr: 'data-hide-num', invert: true },
    { key: 'strikethrough', type: 'boolean', default: false, domId: 'sls-strikethrough', dataAttr: 'data-strike', invert: false },
    // 圓角氣泡：背景的莓果球體與薄荷圓環純裝飾，預設關閉（不影響資訊本身，先讓畫面乾淨）
    { key: 'roundShowDecor', type: 'boolean', default: false, domId: 'sls-round-decor', dataAttr: 'data-round-decor', invert: false },

    // ── 文字標籤（非 CSS 變數，套到 JS 標籤物件 + DOM textContent）──
    { key: 'labelNowPlaying', type: 'string', default: '▶ Now Playing', domId: 'sls-label-now', composite: 'label' },
    { key: 'labelDone', type: 'string', default: '已唱', domId: 'sls-label-done', composite: 'label' },
    { key: 'labelWait', type: 'string', default: '未唱', domId: 'sls-label-wait', composite: 'label' },
    // 夜間霓虹：左上角的看板文字，純裝飾但可能想換成自己的品牌名
    { key: 'glowHeaderText', type: 'string', default: 'Elitesand Pro // LIVE SETLIST', domId: 'sls-glow-header', cssVar: '--glow-header-text', cssTransform: (v) => JSON.stringify(String(v)) },

    // ── 場景版專屬：內容位置/縮放（避開角色站位）──
    { key: 'sceneOffsetX', type: 'number', default: 0, min: -50, max: 50, domId: 'sls-scene-x', format: 'percent', cssVar: '--sl-stage-x' },
    { key: 'sceneOffsetY', type: 'number', default: 0, min: -50, max: 50, domId: 'sls-scene-y', format: 'percent', cssVar: '--sl-stage-y' },
    { key: 'sceneScale', type: 'number', default: 1, min: 0.5, max: 2, domId: 'sls-scene-scale', format: 'multiplierPercent', cssVar: '--sl-scene-scale' },

    // ── 清單型模板：已唱／未唱區塊是否顯示（可各自開關；兩個都關＝只留「正在播放」）──
    // key 名稱的 classic 前綴是歷史包袱（原本只有經典版型有這兩塊），實際適用五個清單型模板
    // （classic / cards / terminal / billboard / index）。**不要改名**：既有 state.json 與
    // server 驗證都用這兩個 key，改名等於強迫所有人重設。
    // 經典版靠 data-attr 隱藏整欄；其餘四個在 renderer 依旗標過濾，裁列數才會跟著正確。
    { key: 'classicShowUpcoming', type: 'boolean', default: true, domId: 'sls-show-upcoming', dataAttr: 'data-cl-hide-up', invert: true },
    { key: 'classicShowDone', type: 'boolean', default: true, domId: 'sls-show-done', dataAttr: 'data-cl-hide-done', invert: true },

    // ── 場景版各自版面（timeline 軸線/歌名、diagonal 斜度、constellation 間距）──
    { key: 'tlAxisPos', type: 'number', default: 38, min: 20, max: 70, domId: 'sls-tl-axis', format: 'percent', cssVar: '--tl-axis-top' },
    { key: 'tlNameGap', type: 'number', default: 22, min: 6, max: 60, domId: 'sls-tl-name-gap', format: 'px', cssVar: '--tl-name-gap' },
    { key: 'tlNamePos', type: 'enum', default: 'below', values: ['below', 'on', 'above'], domId: 'sls-tl-name-pos', dataAttr: 'data-tl-name' },
    { key: 'dgAngle', type: 'number', default: 32, min: 0, max: 60, domId: 'sls-dg-angle', format: 'degree', cssVar: '--dg-angle', cssFormat: 'degreeNeg' },
    // cnSpread 沒有 CSS 變數（在 constellation.render() 當下讀取來算星位），改動需觸發重繪
    { key: 'cnSpread', type: 'number', default: 1, min: 0.6, max: 1.5, domId: 'sls-cn-spread', format: 'multiplierPercent', needsRerender: true },

    // ── Timeline 專屬（軸線外觀 / 節點 / 歌名字級 / 間距 / Now 區位置）──
    { key: 'tlAxisWidth', type: 'number', default: 1, min: 1, max: 6, domId: 'sls-tl-axis-width', format: 'px', cssVar: '--tl-axis-h' },
    { key: 'tlAxisColor', type: 'color', default: '#d9a25c', domId: 'sls-tl-axis-color', composite: 'tlAxis' },
    { key: 'tlDotColor', type: 'color', default: '#d9a25c', domId: 'sls-tl-dot-color', composite: 'tlDot' },
    { key: 'tlDotSize', type: 'number', default: 14, min: 8, max: 28, domId: 'sls-tl-dot-size', format: 'px', cssVar: '--tl-dot-size' },
    { key: 'tlNameSize', type: 'number', default: 11, min: 8, max: 80, domId: 'sls-tl-name-size', format: 'px', cssVar: '--tl-name-size' },
    // 項目間距在 timeline.render() 算絕對定位時讀取，沒有 CSS 變數，改動需重繪
    { key: 'tlItemGap', type: 'number', default: 128, min: 70, max: 260, domId: 'sls-tl-item-gap', format: 'px', needsRerender: true },
    { key: 'tlNowPos', type: 'number', default: 52, min: 30, max: 85, domId: 'sls-tl-now-pos', format: 'percent', cssVar: '--tl-now-top' },

    // ── Diagonal 專屬（分隔線外觀 / 位置）──
    { key: 'dgLineWidth', type: 'number', default: 1, min: 1, max: 6, domId: 'sls-dg-line-width', format: 'px', cssVar: '--dg-line-w' },
    { key: 'dgLineColor', type: 'color', default: '#f0ead8', domId: 'sls-dg-line-color', composite: 'dgLine' },
    { key: 'dgLinePos', type: 'number', default: 33, min: 15, max: 70, domId: 'sls-dg-line-pos', format: 'percent', cssVar: '--dg-line-x' },
    // 「正在播放」與未唱歌曲清單的垂直距離：未唱清單第一項的起始位置（%），後面兩項固定往下遞增 9%。
    { key: 'dgWaitTop', type: 'number', default: 68, min: 40, max: 90, domId: 'sls-dg-wait-top', format: 'percent', needsRerender: true },

    // ── Constellation 專屬（節點顏色 / 星塵開關）──
    { key: 'cnDotColor', type: 'color', default: '#ffffff', domId: 'sls-cn-dot-color', composite: 'cnDot' },
    { key: 'cnGlowColor', type: 'color', default: '#d9a25c', domId: 'sls-cn-glow-color', composite: 'cnDot' },
    { key: 'cnShowDust', type: 'boolean', default: true, domId: 'sls-cn-dust', dataAttr: 'data-cn-hide-dust', invert: true },

    // ── 場景版基礎字級（未唱/已唱歌名、「正在播放」的歌手名）：Timeline 已有專屬 tlNameSize，
    // 這裡補 Diagonal／Constellation 的對應項，讓三個場景版都有「未唱歌曲字體大小」可調。
    // max 開到 80px：場景版是全畫布舞台設計，使用者可能想把清單文字放到接近標題等級的大小。──
    { key: 'dgWaitSize', type: 'number', default: 11, min: 7, max: 80, domId: 'sls-dg-wait-size', format: 'px', cssVar: '--dg-wait-size' },
    { key: 'cnWaitSize', type: 'number', default: 11, min: 7, max: 80, domId: 'sls-cn-wait-size', format: 'px', cssVar: '--cn-wait-size' },
    { key: 'sceneArtistSize', type: 'number', default: 11, min: 7, max: 80, domId: 'sls-scene-artist-size', format: 'px', cssVar: '--sl-scene-artist-size' },

    // ── KHelper 深度：行高 / 外邊距 / 進出場動畫 / 時間格式 ──
    { key: 'lineHeight', type: 'number', default: 1.4, min: 1, max: 2.4, domId: 'sls-line-height', format: 'rawDecimal', cssVar: '--sl-lh' },
    { key: 'marginV', type: 'number', default: 0, min: 0, max: 80, domId: 'sls-margin-v', format: 'px', cssVar: '--sl-mv', fitScale: true },
    { key: 'marginH', type: 'number', default: 0, min: 0, max: 80, domId: 'sls-margin-h', format: 'px', cssVar: '--sl-mh', fitScale: true },
    { key: 'rowAnim', type: 'enum', default: 'fade', values: ['fade', 'none', 'slide-up', 'slide-side'], domId: 'sls-row-anim', dataAttr: 'data-row-anim' },
    // timeFormat 沒有 CSS 變數（在 fmtOffset() 當下讀取），改動需觸發重繪
    { key: 'timeFormat', type: 'enum', default: 'mmss', values: ['mmss', 'hmmss', 'none'], domId: 'sls-time-format', needsRerender: true },

    // ── 已唱／未唱清單自動捲動（classic 與四款皮膚：清單放不下才會觸發捲動）──
    // 兩者都沒有 CSS 變數：捲動的每輪停留秒數／速度要換算成每個清單各自的動態 @keyframes
    // 百分比（見 setlist.js applyQueueScrolls），只能在 render 當下讀 curStyle 計算，
    // 故標 needsRerender，改動時才會立刻重算生效，不必等下一次換歌。
    { key: 'queueScrollDelay', type: 'number', default: 2.5, min: 0, max: 8, domId: 'sls-queue-scroll-delay', format: 'seconds', needsRerender: true },
    { key: 'queueScrollSpeed', type: 'number', default: 24, min: 6, max: 80, domId: 'sls-queue-scroll-speed', format: 'pxPerSec', needsRerender: true },
    // 發車看板（flap）路線條一次顯示幾個站點。原本寫死 15，實機看起來過擠——
    // 站點等距排在一條橫帶上，數量越多每格越窄、歌名越容易被擠掉。同樣沒有 CSS 變數，
    // 由 setlist.js 的 flap.render() 在當下讀 curStyle 決定切幾個，故標 needsRerender。
    { key: 'flapStops', type: 'number', default: 6, min: 4, max: 12, domId: 'sls-flap-stops', format: 'raw', needsRerender: true },
    // 手帳頁（note）三個狀態的字色。這份模板是「米色紙上的深色墨」，整套配色原本寫死在
    // CSS，面板那組通用顏色對它幾乎沒有作用——唯一會漏進來的是「主要文字色」，它透過
    // .setlist-title 套到未唱那行，預設值又是給深色疊層用的米白，等於在米色紙上寫米色字
    // （只靠可讀性陰影勉強看得見，使用者回報「顏色設定很怪、改了沒反應」）。
    // 改成三顆語意明確的顏色，預設值就是原本設計的三個色，通用顏色欄位則對 note 隱藏。
    { key: 'noteWaitColor', type: 'color', default: '#26303a', domId: 'sls-note-wait-color', cssVar: '--sl-note-wait' },
    { key: 'noteNowColor', type: 'color', default: '#c24d3a', domId: 'sls-note-now-color', cssVar: '--sl-note-now' },
    { key: 'noteDoneColor', type: 'color', default: '#9aa6b0', domId: 'sls-note-done-color', cssVar: '--sl-note-done' },
    // 極簡歌單（minimal-board）：同一份排版、三款外觀；背景一律透明，不蓋住角色或直播場景。
    // 跑馬燈速度在 render 當下換算成動畫秒數，所以標 needsRerender。
    { key: 'minimalSkin', type: 'enum', default: 'editorial', values: ['editorial', 'framed', 'dreamy', 'vinyl'], domId: 'sls-minimal-skin', dataAttr: 'data-mb-skin' },
    { key: 'minimalTickerSpeed', type: 'number', default: 24, min: 8, max: 60, domId: 'sls-minimal-ticker-speed', format: 'pxPerSec', needsRerender: true },
    { key: 'minimalShowNumber', type: 'boolean', default: false, domId: 'sls-minimal-number', dataAttr: 'data-mb-num', invert: false },
    // 單曲看板（now-playing）：畫面上只有「現在這首」，沒有已唱／未唱清單。
    // 十款外觀換的是整個造型（名牌／霓虹招牌／紙膠帶／字幕條／票根／卡帶／電子看板／迷你播放器／
    // 復古視窗／貼紙），不只是配色；背景一律透明。nowAlign 'auto' 交給外觀決定（霓虹、貼紙置中，其餘靠左）。
    { key: 'nowSkin', type: 'enum', default: 'plate', values: ['plate', 'neon', 'tape', 'bar', 'ticket', 'cassette', 'led', 'player', 'window', 'sticker'], domId: 'sls-now-skin', dataAttr: 'data-np-skin' },
    { key: 'nowAlign', type: 'enum', default: 'auto', values: ['auto', 'left', 'center', 'right'], domId: 'sls-now-align', dataAttr: 'data-np-align' },
    // 沒在播歌時的待機文字：留空＝依顯示語言帶預設字樣（在 render 當下解析，切語言會跟著換）。
    // 關掉 nowIdleShow＝沒歌時整個畫面完全清空。兩者都在 render 讀取，所以標 needsRerender。
    { key: 'nowIdleText', type: 'string', default: '', maxLength: 40, domId: 'sls-now-idle-text', needsRerender: true },
    { key: 'nowIdleShow', type: 'boolean', default: true, domId: 'sls-now-idle-show', needsRerender: true },
    // 其他版型沒在播歌時，「正在播放」那格改顯示待機文字（文字共用上面的 nowIdleText）。
    // 預設關：舊設定沒有這個欄位，更新後畫面照舊（沒歌就藏起來或顯示下一首）。
    { key: 'idleSlotShow', type: 'boolean', default: false, domId: 'sls-idle-slot-show', needsRerender: true },

    // ── 歌單面板框（面板「排版模式」在預覽裡拖出來的位置與大小）──
    // 以 1920×1080 為基準的像素；實際來源不是這個尺寸時由 resolvePanel() 依比例換算。
    // 寬或高為 0＝沒設定＝填滿整個來源（預設，也是舊設定沒有這幾個欄位時的行為），
    // 畫面跟加入這個功能之前完全一樣。沒有面板控制項（domId: null），只由排版模式寫入。
    { key: 'panelX', type: 'number', default: 0, min: -PANEL_BASE_W, max: PANEL_BASE_W, domId: null },
    { key: 'panelY', type: 'number', default: 0, min: -PANEL_BASE_H, max: PANEL_BASE_H, domId: null },
    { key: 'panelW', type: 'number', default: 0, min: 0, max: PANEL_BASE_W, domId: null },
    { key: 'panelH', type: 'number', default: 0, min: 0, max: PANEL_BASE_H, domId: null },

    // ── 區塊位移（排版模式第二階段：「正在唱」與「清單」各自拖）──
    // 相對於版型原本位置的位移，1920×1080 基準像素（實際來源依比例換算，同面板框）。
    // 只對 BLOCK_LAYOUTS 列出的版型有效；其他版型就算存了值也不套用。全部為 0＝跟原本完全一樣。
    { key: 'blockNowX', type: 'number', default: 0, min: -PANEL_BASE_W, max: PANEL_BASE_W, domId: null },
    { key: 'blockNowY', type: 'number', default: 0, min: -PANEL_BASE_H, max: PANEL_BASE_H, domId: null },
    { key: 'blockListX', type: 'number', default: 0, min: -PANEL_BASE_W, max: PANEL_BASE_W, domId: null },
    { key: 'blockListY', type: 'number', default: 0, min: -PANEL_BASE_H, max: PANEL_BASE_H, domId: null },
    // 兩塊是否連動：'auto' 依版型預設（BLOCK_LAYOUTS 的 link），'linked'／'free' 是使用者選的。
    // 用三態而不是布林，是因為預設值依版型不同，而 schema 的預設值是所有版型共用的一份。
    { key: 'blockLink', type: 'enum', default: 'auto', values: ['auto', 'linked', 'free'], domId: null },
  ];

  /**
   * 可以把「正在唱」與「清單」分開擺的版型。now／list 是版型裡那兩塊的容器選擇器（從各版型實際
   * 的 DOM 結構挑的：兩個兄弟容器，一個只有正在唱、一個是接下來＋已唱）。link：原本兩塊是同一張
   * 底板上緊貼的一體（預設連動）；或原本就是各自獨立的卡片（預設不連動）。
   * 沒列在這裡的版型（整條時間軸、單張紙、跑馬燈、正在唱夾在清單中間等）不開放區塊拖動。
   */
  const BLOCK_LAYOUTS = Object.freeze({
    classic: Object.freeze({ now: '.classic-now', list: '.cl-cols', link: true }),
    glow: Object.freeze({ now: '.sk-now', list: '.sk-cols', link: true }),
    haunt: Object.freeze({ now: '.sk-now', list: '.sk-cols', link: true }),
    pager: Object.freeze({ now: '.sk-now', list: '.sk-stack', link: true }),
    signal: Object.freeze({ now: '.signal-now', list: '.signal-next', link: true }),
    flap: Object.freeze({ now: '.flap-now', list: '.flap-strip', link: true }),
    label: Object.freeze({ now: '.sk-now', list: '.sk-cols', link: false }),
    round: Object.freeze({ now: '.sk-now', list: '.sk-cols', link: false }),
  });

  /** 這個版型目前的區塊設定；不開放的版型回傳 null。位移是 1920×1080 基準像素。 */
  function resolveBlocks(style, layout) {
    const def = BLOCK_LAYOUTS[layout];
    if (!def) return null;
    const s = style || {};
    const num = (k) => (Number.isFinite(Number(s[k])) ? Number(s[k]) : 0);
    const link = s.blockLink === 'linked' ? true : s.blockLink === 'free' ? false : def.link;
    return {
      now: { x: num('blockNowX'), y: num('blockNowY') },
      list: { x: num('blockListX'), y: num('blockListY') },
      link,
      selectors: { now: def.now, list: def.list },
    };
  }

  /**
   * 歌單面板框 → 這個來源上的實際矩形（CSS 像素）。沒設定（寬或高為 0）回傳 null＝填滿來源。
   * 位置與大小各軸依「來源尺寸 / 1920×1080」換算：OBS 來源設成 1920×1080 時就是 1:1，
   * 其他尺寸則框住來源上相對應的同一塊區域。過小的框夾到最小尺寸，避免版型擠壞。
   */
  function resolvePanel(style, viewW, viewH) {
    const s = style || {};
    const w = Number(s.panelW);
    const h = Number(s.panelH);
    if (!(w > 0) || !(h > 0)) return null;
    const vw = Number(viewW) > 0 ? Number(viewW) : PANEL_BASE_W;
    const vh = Number(viewH) > 0 ? Number(viewH) : PANEL_BASE_H;
    const sx = vw / PANEL_BASE_W;
    const sy = vh / PANEL_BASE_H;
    const bw = Math.min(PANEL_BASE_W, Math.max(PANEL_MIN_W, w));
    const bh = Math.min(PANEL_BASE_H, Math.max(PANEL_MIN_H, h));
    const x = Number.isFinite(Number(s.panelX)) ? Number(s.panelX) : 0;
    const y = Number.isFinite(Number(s.panelY)) ? Number(s.panelY) : 0;
    const round = (v) => Math.round(v * 100) / 100;
    return { left: round(x * sx), top: round(y * sy), width: round(bw * sx), height: round(bh * sy) };
  }

  const FIELD_BY_KEY = {};
  SETLIST_STYLE_FIELDS.forEach((f) => { FIELD_BY_KEY[f.key] = f; });

  /** 產生出廠預設值物件（server 開機預設 / client 重置按鈕共用同一份定義）。 */
  function getDefaultStyle() {
    const out = {};
    SETLIST_STYLE_FIELDS.forEach((f) => { out[f.key] = f.default; });
    return out;
  }

  /**
   * 驗證＋套用單一欄位改動（server 端用）。把 `incoming[key]` 依照 schema 型別/邊界
   * 寫入 `target[key]`；不合法（型別錯、超出 enum）的欄位會被忽略，不影響其他欄位。
   * @param {object} incoming 使用者送來的 style（可能只含部分欄位）
   * @param {object} target 要寫入的目前設定物件（會被就地修改）
   * @returns {object} target（方便鏈式使用）
   */
  function validateAndApply(incoming, target) {
    if (!incoming || typeof incoming !== 'object' || !target) return target;
    SETLIST_STYLE_FIELDS.forEach((f) => {
      const v = incoming[f.key];
      if (v == null) return;
      switch (f.type) {
        case 'number': {
          if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return;
          const n = Number(v);
          if (!Number.isFinite(n)) return;
          target[f.key] = Math.min(f.max, Math.max(f.min, n));
          break;
        }
        case 'boolean':
          target[f.key] = Boolean(v);
          break;
        case 'enum':
          if (typeof v === 'string' && f.values.includes(v)) target[f.key] = v;
          break;
        case 'color':
        case 'string':
          // maxLength：使用者可自由輸入的文字（如待機字樣）限制長度，避免塞爆 state.json／畫面
          if (typeof v === 'string') target[f.key] = f.maxLength ? v.slice(0, f.maxLength) : v;
          break;
        default:
          break;
      }
    });
    return target;
  }

  return {
    FIELDS: SETLIST_STYLE_FIELDS,
    FIELD_BY_KEY,
    FORMATS,
    getDefaultStyle,
    validateAndApply,
    resolvePanel,
    resolveBlocks,
    BLOCK_LAYOUTS,
    PANEL: Object.freeze({ BASE_W: PANEL_BASE_W, BASE_H: PANEL_BASE_H, MIN_W: PANEL_MIN_W, MIN_H: PANEL_MIN_H }),
    setFontAliases,
  };
}));
