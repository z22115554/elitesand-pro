/**
 * 歌詞補救工具 —— 逐行時間軸編輯器 + 手動歌詞上傳/貼上。
 *
 * 對外暴露 AppShared.applyManualLyrics，供 window.VKState.applyManualLyrics（app.js，
 * lyric-extras.js 的歌詞選擇器透過它套用候選歌詞）與這裡自己的上傳/貼上流程共用。
 */
(function () {
  'use strict';

  const { escapeHtml } = SharedUtils;
  const { dom } = AppShared;
  const state = AppShared.state;
  const tr = (value) => window.I18n ? window.I18n.translate(value) : value;

  // ═══════════════════════════════════════════
  // 歌詞時間軸編輯器（逐行時間＋逐字時間＋改字＋整行新增／刪除）
  // 「對齊第一句」只能整首一起平移；這裡讓使用者針對目前播放中歌曲的每一行個別調整時間戳、
  // 展開一行調每個字的時間（主要是「邊聽邊敲」），也可以直接改字（原本的逐字時間會搬到新字上）、
  // 加一行或刪一行。改完整批送回 applyManualLyrics。純計算都在 lyric-word-timing.js（Node 測試共用）。
  // 每一列有固定 id（data-idx），不靠陣列位置：加行、刪行不會讓展開中的列、選中的字對錯行。
  // ═══════════════════════════════════════════
  let ltRowsData = null;     // [{ id, line, orig, deleted, isNew }]，順序＝畫面順序；套用時才依時間排序
  let ltNextId = 0;
  let ltTrackId = null;
  let ltLyricPayload = null;
  let ltOpenId = -1;         // 展開逐字的那一列
  let ltSelWord = 0;         // 展開那一列裡選中的字
  const ltDrafts = new Map(); // 列 id → 逐字草稿（絕對毫秒）
  const ltStale = new Set();  // 改字改到幾乎整句重寫：「時間待重對」
  let ltTap = null;          // { id, entryId, state }
  let ltFrame = 0;
  let ltMenu = null;         // 「更多」選單（整個編輯器共用一個）

  const LWT = () => (typeof LyricWordTiming !== 'undefined' ? LyricWordTiming : null);
  const T = (key, vars) => (typeof window !== 'undefined' && window.I18n && window.I18n.t ? window.I18n.t(key, vars) : key);
  const hasWords = (line) => !!(line && Array.isArray(line.words) && line.words.length);
  const deepLine = (l) => ({ ...l, ...(Array.isArray(l.words) ? { words: l.words.map((w) => ({ ...w })) } : {}) });
  const rowById = (id) => (ltRowsData ? ltRowsData.find((r) => r.id === id) : null);
  const lineOf = (id) => rowById(id)?.line;
  const setLine = (id, line) => { const r = rowById(id); if (r) r.line = line; };
  const allLines = () => (ltRowsData ? ltRowsData.map((r) => r.line) : null);

  function rowEl(id) { return dom.ltRows.querySelector(`.lt-row[data-idx="${id}"]`); }

  function updateTimelineText() {
    if (dom.ltModal.hidden || !ltRowsData) return;
    dom.ltRows.querySelectorAll('.lt-row').forEach((row) => {
      const line = lineOf(Number(row.dataset.idx));
      const el = row.querySelector('.lt-line-text');
      if (el && line) el.textContent = s2tText(line.text) || tr('（空行）');
    });
    // 切換簡繁時，只改逐字標籤，保留正在操作的按鈕、選取和敲擊進度。
    if (ltOpenId < 0) return;
    const area = dom.ltRows.querySelector(`.lt-words[data-words-for="${ltOpenId}"]`);
    const line = lineOf(ltOpenId);
    if (!area || !line) return;
    const { units } = ltTap ? ltTap.state.draft : draftFor(ltOpenId);
    area.querySelectorAll('.lt-chip-t').forEach((label, k) => {
      if (units[k]) label.textContent = s2tWord(units[k].text, line.text);
    });
    const selected = area.querySelector('.lt-wsel b');
    if (selected) selected.textContent = area.querySelector('.lt-chip.is-sel .lt-chip-t')?.textContent.trim() || '';
  }

  AppShared.refreshTimelineText = updateTimelineText;

  function updateTimelineTime(id) {
    const input = dom.ltRows.querySelector(`.lt-row[data-idx="${id}"] .lt-time`);
    const line = lineOf(id);
    if (input && line) input.value = msToClock(line.time);
  }

  function msToClock(ms) {
    ms = Math.max(0, Math.round(ms));
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }
  // 解析 "分:秒.百分秒" 或單純數字（秒）輸入，格式錯誤回傳 null（不套用、不砍使用者輸入）
  function clockToMs(str) {
    str = String(str || '').trim();
    let m = str.match(/^(\d+):(\d{1,2})(?:\.(\d{1,3}))?$/);
    if (m) {
      const cs = m[3] ? Number((m[3] + '00').slice(0, 3)) : 0;
      return Number(m[1]) * 60000 + Number(m[2]) * 1000 + cs;
    }
    m = str.match(/^(\d+(?:\.\d+)?)$/);
    if (m) return Math.round(Number(m[1]) * 1000);
    return null;
  }

  // 簡轉繁只影響對時編輯器的顯示，不動原文。共用 AppShared.lyricS2T（懶載 opencc）。
  const ensureS2T = () => AppShared.lyricS2T.ensure();
  const s2tText = (str) => AppShared.lyricS2T.convert(str, null, allLines());
  const s2tWord = (str, lineText) => AppShared.lyricS2T.convert(str, lineText, allLines());

  const DOTS = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="3" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="13" cy="8" r="1.4" fill="currentColor"/></svg>';

  function kindTags(row) {
    if (row.deleted) return `<span class="lt-kind stale">${escapeHtml(T('lyricsTimeline.kindDeleted'))}</span>`;
    const kind = hasWords(row.line)
      ? `<span class="lt-kind has">${escapeHtml(T('lyricsTimeline.words'))}</span>`
      : `<span class="lt-kind">${escapeHtml(T('lyricsTimeline.kindLine'))}</span>`;
    const stale = ltStale.has(row.id) ? `<span class="lt-kind stale">${escapeHtml(T('lyricsTimeline.kindStale'))}</span>` : '';
    return kind + stale;
  }

  function rowHtml(row) {
    const l = row.line;
    const i = row.id;
    const open = i === ltOpenId;
    const off = row.deleted ? ' disabled' : '';
    const tail = row.deleted
      ? `<button class="btn btn-sm btn-ghost lt-undel" data-lt-undel="${i}" type="button">${escapeHtml(T('lyricsTimeline.undoDelete'))}</button>`
      : `<button class="btn btn-sm btn-ghost lt-wtoggle" data-lt-words="${i}" type="button" aria-expanded="${open}" title="${escapeHtml(T('lyricsTimeline.wordsToggleTitle'))}"><span class="lt-wt-open">${escapeHtml(T('lyricsTimeline.expand'))}</span><span class="lt-wt-close">${escapeHtml(T('lyricsTimeline.collapse'))}</span></button>
         <button class="btn btn-sm btn-ghost lt-more" data-lt-more="${i}" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="${escapeHtml(T('lyricsTimeline.more'))}" title="${escapeHtml(T('lyricsTimeline.more'))}">${DOTS}</button>`;
    return `
      <div class="lt-row${open ? ' is-open' : ''}${row.deleted ? ' is-deleted' : ''}" data-idx="${i}">
        <input class="lt-time input" type="text" value="${msToClock(l.time)}" inputmode="decimal"${off}>
        <div class="lt-btns">
          <button class="btn btn-sm" data-lt-nudge="-100" data-idx="${i}" type="button" title="${escapeHtml(tr('往前 0.1 秒'))}"${off}>−0.1s</button>
          <button class="btn btn-sm" data-lt-nudge="100" data-idx="${i}" type="button" title="${escapeHtml(tr('往後 0.1 秒'))}"${off}>+0.1s</button>
          <button class="btn btn-sm btn-primary" data-lt-tap="${i}" type="button" title="${escapeHtml(tr('用目前播放位置設定這一行'))}"${off}>${escapeHtml(tr('設為目前時間'))}</button>
        </div>
        <div class="lt-text"><button class="lt-line-text" type="button" data-lt-edit="${i}" data-i18n-skip title="${escapeHtml(T('lyricsTimeline.editText'))}"${off}>${escapeHtml(s2tText(l.text) || tr('（空行）'))}</button><span class="lt-kinds">${kindTags(row)}</span></div>
        <div class="lt-tail">${tail}</div>
      </div>`;
  }

  function renderLyricsTimelineRows() {
    dom.ltRows.innerHTML = ltRowsData.map(rowHtml).join('');
    if (ltOpenId >= 0) renderWordArea();
  }

  // 整列重畫（刪除／復原、加行後）：保留其他列的 DOM 與輸入中的值
  function replaceRow(id) {
    const row = rowById(id);
    const el = rowEl(id);
    if (!row || !el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = rowHtml(row).trim();
    el.replaceWith(tmp.firstElementChild);
  }

  function refreshRow(id) {
    const el = rowEl(id);
    const row = rowById(id);
    if (!el || !row) return;
    const text = el.querySelector('.lt-line-text');
    if (text) text.textContent = s2tText(row.line.text) || tr('（空行）');
    const kinds = el.querySelector('.lt-kinds');
    if (kinds) kinds.innerHTML = kindTags(row);
    updateTimelineTime(id);
  }

  // ─── 逐字草稿 ───
  function nextLineTime(id) {
    const own = lineOf(id).time;
    let best = null;
    ltRowsData.forEach((r) => { if (r.id !== id && !r.deleted && r.line.time > own && (best == null || r.line.time < best)) best = r.line.time; });
    return best;
  }
  function nextLineOf(id) {
    const t = nextLineTime(id);
    return t == null ? null : { time: t };
  }
  function draftFor(id) {
    if (!ltDrafts.has(id)) ltDrafts.set(id, LWT().makeDraft(lineOf(id)));
    return ltDrafts.get(id);
  }
  // 草稿寫回這一列（每個字都有時間才算逐字；沒有就維持逐句）
  function commitDraftToLine(id, draft) {
    ltDrafts.set(id, draft);
    setLine(id, LWT().commitDraft(lineOf(id), draft, nextLineTime(id)));
    refreshRow(id);
  }
  function moveTapTo(tap, ms) {
    const delta = ms - tap.draft.lineTime;
    if (!delta) return;
    tap.draft = LWT().shiftDraft(tap.draft, delta);
    if (tap.last != null) tap.last += delta;
  }
  // 行首時間改了：逐字是相對行首的，草稿（絕對時間）要跟著平移
  function setLineTime(id, ms) {
    const line = lineOf(id);
    const delta = ms - line.time;
    line.time = ms;
    const tap = ltTap?.id === id ? ltTap.state : null;
    if (delta && tap) moveTapTo(tap, ms);
    // 第一個敲點之後只移動敲擊中的草稿，保留全部復原時要用的原稿。
    if (delta && !tap?.next && ltDrafts.has(id)) ltDrafts.set(id, LWT().shiftDraft(ltDrafts.get(id), delta));
    updateTimelineTime(id);
    if (id === ltOpenId) renderWordArea();
    else syncOpenWordScale();
  }

  // ─── 播放器 ───
  function isEditingCurrentTrack() {
    return state.playlist[state.currentTrackIndex]?.id === ltTrackId;
  }
  function requireCurrentTrack() {
    if (isEditingCurrentTrack()) return true;
    const editingTrack = state.playlist.find((item) => item.id === ltTrackId);
    AppShared.showToast(`${tr('請先選一首歌')}：${editingTrack?.title || ''}`);
    return false;
  }
  // 播放位置換算成歌詞時間（同「設為目前時間」：歌詞時間＝音訊時間＋目前偏移）
  function audioNowMs() {
    return typeof AppShared.getPlaybackPositionMs === 'function' ? AppShared.getPlaybackPositionMs() : state.lastPlayTimeMs;
  }
  const lyricNowMs = () => audioNowMs() + (state.currentOffsetMs || 0);
  function playFromLyricMs(lyricMs) {
    const sec = Math.max(0, (lyricMs - (state.currentOffsetMs || 0)) / 1000);
    if (typeof AppShared.seekToSeconds === 'function') AppShared.seekToSeconds(sec);
    if (typeof AppShared.isPlaying === 'function' && !AppShared.isPlaying() && typeof AppShared.requestPlayback === 'function') AppShared.requestPlayback(true);
  }

  // ─── 逐字區 ───
  function closeWordArea() {
    if (ltTap) exitTap(false);
    dom.ltRows.querySelectorAll('.lt-words').forEach((el) => el.remove());
    dom.ltRows.querySelectorAll('.lt-row.is-open').forEach((row) => {
      row.classList.remove('is-open');
      row.querySelector('.lt-wtoggle')?.setAttribute('aria-expanded', 'false');
    });
    ltOpenId = -1;
  }
  function openWordArea(id) {
    if (!LWT()) return;
    closeWordArea();
    ltOpenId = id;
    ltSelWord = 0;
    const row = rowEl(id);
    if (!row) return;
    row.classList.add('is-open');
    row.querySelector('.lt-wtoggle')?.setAttribute('aria-expanded', 'true');
    renderWordArea();
  }

  function displayEnd(id, draft) {
    if (Number.isFinite(draft.end)) return draft.end;
    const span = LWT().lineSpan(lineOf(id), nextLineOf(id));
    const starts = draft.units.map((u) => u.start).filter(Number.isFinite);
    return Math.max(span.end, starts.length ? Math.max(...starts) + 300 : span.end);
  }

  function renderWordArea() {
    const id = ltOpenId;
    const row = rowEl(id);
    const data = rowById(id);
    if (id < 0 || !row || !data || !LWT()) return;
    if (data.deleted) { closeWordArea(); return; }
    // 逐字區一定緊接在它那一列下面（加行後列可能換了位置）
    dom.ltRows.querySelectorAll('.lt-words').forEach((el) => { if (el.previousElementSibling !== row) el.remove(); });
    let area = row.nextElementSibling && row.nextElementSibling.classList.contains('lt-words') ? row.nextElementSibling : null;
    if (!area) {
      area = document.createElement('div');
      area.className = 'lt-words';
      row.after(area);
    }
    area.dataset.wordsFor = String(id);
    const line = data.line;
    const draft = ltTap ? ltTap.state.draft : draftFor(id);
    const units = draft.units;
    if (ltSelWord >= units.length) ltSelWord = Math.max(0, units.length - 1);
    const start = draft.lineTime;
    const end = displayEnd(id, draft);
    const tapNext = ltTap ? ltTap.state.next : -1;

    const chips = units.map((u, k) => {
      const cls = ['lt-chip'];
      if (ltTap) cls.push(k < tapNext ? 'is-done' : k === tapNext ? 'is-next' : 'is-wait');
      else {
        if (!Number.isFinite(u.start)) cls.push('is-wait');
        if (k === ltSelWord) cls.push('is-sel');
      }
      const rel = Number.isFinite(u.start) ? `+${((u.start - start) / 1000).toFixed(2)}` : '';
      return `<button class="${cls.join(' ')}" type="button" data-lt-chip="${k}"><span class="lt-chip-t" data-i18n-skip>${escapeHtml(s2tWord(u.text, line.text))}</span><span class="lt-chip-s">${rel}</span></button>`;
    }).join('');

    let tools;
    if (ltTap) {
      const marker = '\u0007';
      const hint = escapeHtml(T('lyricsTimeline.tapHint', { key: marker })).split(marker).join(`<kbd>${escapeHtml(T('lyricsTimeline.keySpace'))}</kbd>`);
      tools = `<div class="lt-tapbar" role="status" tabindex="-1">
          <span class="dot" aria-hidden="true"></span><span class="lt-tap-msg">${hint}</span><span class="grow"></span>
          <button class="btn btn-sm btn-primary lt-tap-btn" type="button" data-lt-act="stamp">${escapeHtml(T('lyricsTimeline.tapButton'))}</button>
          <span class="lt-tap-key"><kbd>Backspace</kbd> ${escapeHtml(T('lyricsTimeline.tapUndo'))}</span>
          <span class="lt-tap-key"><kbd>Esc</kbd> ${escapeHtml(T('lyricsTimeline.tapEnd'))}</span>
        </div>`;
    } else {
      const sel = units[ltSelWord];
      const canSplit = LWT().canSplitUnit(draft, ltSelWord);
      const canMerge = LWT().canMergeUnit(draft, ltSelWord);
      // 新加的列沒有「原本的樣子」可以還原
      const restore = data.orig ? `<button class="btn btn-sm btn-ghost" type="button" data-lt-act="restore">${escapeHtml(T('lyricsTimeline.restore'))}</button>` : '';
      tools = `<div class="lt-wtools">
          <button class="btn btn-sm" type="button" data-lt-act="play">${escapeHtml(T('lyricsTimeline.playLine'))}</button>
          <button class="btn btn-sm btn-primary" type="button" data-lt-act="tap" data-new-feature="lyrics-word-timing">${escapeHtml(T('lyricsTimeline.tap'))}</button>
          <button class="btn btn-sm btn-ghost" type="button" data-lt-act="even">${escapeHtml(T('lyricsTimeline.even'))}</button>
          ${restore}
          <span class="sep"></span>
          <span class="lt-wsel">${escapeHtml(T('lyricsTimeline.selected'))} <b data-i18n-skip>${escapeHtml(sel ? s2tWord(sel.text, line.text).trim() : '')}</b>
            <button class="btn btn-sm btn-ghost" type="button" data-lt-act="wsplit"${canSplit ? '' : ' disabled'} title="${escapeHtml(T(canSplit ? 'lyricsTimeline.splitTitle' : 'lyricsTimeline.splitDisabled'))}">${escapeHtml(T('lyricsTimeline.split'))}</button>
            <button class="btn btn-sm btn-ghost" type="button" data-lt-act="wmerge"${canMerge ? '' : ' disabled'} title="${escapeHtml(T(canMerge ? 'lyricsTimeline.mergeTitle' : 'lyricsTimeline.mergeDisabled'))}">${escapeHtml(T('lyricsTimeline.merge'))}</button>
            <button class="btn btn-sm" type="button" data-lt-act="wminus" title="${escapeHtml(T('lyricsTimeline.wordEarlier'))}">−0.05s</button>
            <button class="btn btn-sm" type="button" data-lt-act="wplus" title="${escapeHtml(T('lyricsTimeline.wordLater'))}">+0.05s</button>
            <button class="btn btn-sm" type="button" data-lt-act="wnow">${escapeHtml(T('lyricsTimeline.setNow'))}</button>
          </span>
        </div>`;
    }
    area.innerHTML = `
      <div class="lt-wbar" aria-hidden="true"></div>
      <div class="lt-wscale"><span>${escapeHtml(T('lyricsTimeline.scaleStart'))}</span><span></span></div>
      <div class="lt-chips">${chips}</div>
      ${tools}`;

    renderWordScale(area, draft, end);
    if (typeof window !== 'undefined' && window.NewBadges && typeof window.NewBadges.scan === 'function') window.NewBadges.scan(area);
    tickWordArea();
  }

  function syncOpenWordScale() {
    if (ltOpenId < 0 || !rowById(ltOpenId)) return;
    const area = dom.ltRows.querySelector('.lt-words');
    if (!area) return;
    const draft = ltTap ? ltTap.state.draft : draftFor(ltOpenId);
    const end = displayEnd(ltOpenId, draft);
    if (Number(area.dataset.scaleEnd) === end) return;
    // An adjacent row changed the inferred end. Keep the word tools and chips
    // intact so a click following text-input blur still reaches its button.
    renderWordScale(area, draft, end);
    tickWordArea();
  }

  // 比例條：寬度用 JS 設（面板 HTML 不寫 inline style）
  function renderWordScale(area, draft, end) {
    area.dataset.scaleEnd = String(end);
    const start = draft.lineTime;
    const units = draft.units;
    const tapNext = ltTap ? ltTap.state.next : -1;
    area.querySelector('.lt-wscale span:last-child').textContent = T('lyricsTimeline.seconds', { s: ((end - start) / 1000).toFixed(2) });
    const bar = area.querySelector('.lt-wbar');
    const segments = document.createDocumentFragment();
    const span = Math.max(1, end - start);
    const segClass = (k) => (ltTap ? (k < tapNext ? 'is-done' : '') : (k === ltSelWord ? 'is-sel' : ''));
    const addSeg = (from, to, cls) => {
      const seg = document.createElement('div');
      seg.className = `lt-wseg ${cls || ''}`.trim();
      seg.style.width = `${Math.max(0, (to - from) / span * 100)}%`;
      segments.appendChild(seg);
    };
    let lastSet = -1;
    units.forEach((u, k) => { if (Number.isFinite(u.start)) lastSet = k; });
    const firstStart = units.length && Number.isFinite(units[0].start) ? units[0].start : null;
    if (firstStart != null && firstStart > start) addSeg(start, firstStart, 'is-lead');
    if (lastSet < 0) addSeg(start, end, 'is-gap');
    else {
      for (let k = 0; k < lastSet; k++) {
        if (!Number.isFinite(units[k].start)) continue;
        let n = k + 1; while (n <= lastSet && !Number.isFinite(units[n].start)) n++;
        addSeg(units[k].start, units[n].start, segClass(k));
      }
      const rest = units.length - lastSet;
      const tailEnd = Math.max(end, units[lastSet].start);
      const step = (tailEnd - units[lastSet].start) / rest;
      addSeg(units[lastSet].start, units[lastSet].start + step, segClass(lastSet));
      for (let k = lastSet + 1; k < units.length; k++) addSeg(0, step, 'is-gap');
    }
    const head = bar.querySelector('.lt-whead') || document.createElement('div');
    head.className = 'lt-whead';
    head.hidden = true;
    bar.replaceChildren(segments, head);
  }

  // 重畫之後把焦點放回選中的字（拆開／合併會整塊重畫，按鈕本身已經不在了）
  function focusSelectedChip() {
    const chip = dom.ltRows.querySelector('.lt-chip.is-sel');
    if (chip && typeof chip.focus === 'function') chip.focus({ preventScroll: true });
  }

  // 播放中：逐字卡片照「編輯中的時間」像卡拉 OK 一樣填色，比例條上有播放位置
  function tickWordArea() {
    const id = ltOpenId;
    if (id < 0 || !ltRowsData || !dom.ltModal || dom.ltModal.hidden || !LWT() || !rowById(id)) return;
    const area = dom.ltRows.querySelector('.lt-words');
    if (!area) return;
    const draft = ltTap ? ltTap.state.draft : draftFor(id);
    const start = draft.lineTime;
    const end = displayEnd(id, draft);
    const current = isEditingCurrentTrack();
    const now = current ? lyricNowMs() : -Infinity;
    const head = area.querySelector('.lt-whead');
    const inside = current && now >= start && now <= end;
    if (head) {
      head.hidden = !inside;
      if (inside) head.style.left = `${(now - start) / Math.max(1, end - start) * 100}%`;
    }
    if (ltTap) return; // 敲的時候卡片顯示的是「敲到哪」
    const units = draft.units;
    area.querySelectorAll('.lt-chip').forEach((chip, k) => {
      const u = units[k];
      let p = 0;
      if (u && Number.isFinite(u.start)) {
        let e = end;
        for (let n = k + 1; n < units.length; n++) if (Number.isFinite(units[n].start)) { e = units[n].start; break; }
        p = now <= u.start ? 0 : now >= e ? 1 : (now - u.start) / Math.max(1, e - u.start);
      }
      chip.style.setProperty('--p', `${Math.round(p * 1000) / 10}%`);
    });
  }
  function frameLoop() {
    ltFrame = 0;
    if (!ltRowsData || dom.ltModal.hidden) return;
    interruptTapOnTrackChange();
    tickWordArea();
    ltFrame = requestAnimationFrame(frameLoop);
  }
  function startFrameLoop() {
    if (typeof requestAnimationFrame !== 'function' || ltFrame) return;
    ltFrame = requestAnimationFrame(frameLoop);
  }

  // ─── 邊聽邊敲 ───
  function startTap() {
    const id = ltOpenId;
    if (id < 0 || !requireCurrentTrack()) return;
    closeRowMenu(false);
    ltTap = {
      id,
      entryId: state.playlist[state.currentTrackIndex]?.entryId || null,
      state: LWT().createTap(draftFor(id)),
    };
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    renderWordArea();
    dom.ltRows.querySelector('.lt-tapbar')?.focus({ preventScroll: true });
    playFromLyricMs(lineOf(id).time - 2000);
  }
  // 敲擊時間：按鍵事件發生的那一刻（扣掉事件排隊到現在的延遲），換算成歌詞時間
  function stampTime(event) {
    let lag = 0;
    if (event && typeof event.timeStamp === 'number' && typeof performance !== 'undefined' && performance.now) {
      lag = Math.max(0, Math.min(200, performance.now() - event.timeStamp));
    }
    const rate = typeof AppShared.getPlaybackRate === 'function' ? (Number(AppShared.getPlaybackRate()) || 1) : 1;
    return Math.round(lyricNowMs() - lag * rate);
  }
  function doStamp(event) {
    if (!ltTap || interruptTapOnTrackChange()) return;
    const id = ltTap.id;
    const res = LWT().tapStamp(ltTap.state, stampTime(event));
    if (!res.accepted) return;
    if (res.first) {
      // Show the first tap without shifting the pre-tap draft. If all taps
      // are undone, that draft must still be usable when tap-along exits.
      lineOf(id).time = Math.max(0, Math.round(ltTap.state.draft.lineTime));
      updateTimelineTime(id);
    }
    if (res.finished) { exitTap(true); return; }
    renderWordArea();
  }
  function undoStamp() {
    if (!ltTap || interruptTapOnTrackChange()) return;
    const tap = ltTap.state;
    const { last: undone, draft } = tap;
    if (!LWT().tapUndo(tap)) return;
    // 還有敲點就沿用調整過的行首，復原時才平移該份草稿。
    if (tap.next) moveTapTo(tap, draft.lineTime);
    const id = ltTap.id;
    const line = lineOf(id);
    if (Math.round(ltTap.state.draft.lineTime) !== line.time) {
      line.time = Math.max(0, Math.round(ltTap.state.draft.lineTime));
      updateTimelineTime(id);
    }
    renderWordArea();
    if (undone != null) playFromLyricMs(undone - 1500);
  }
  function exitTap(finished, trackChanged = false) {
    if (!ltTap) return;
    const { id, state: tapState } = ltTap;
    ltTap = null;
    if (tapState.history.length > 0 && rowById(id)) {
      const draft = LWT().tapResult(tapState);
      commitDraftToLine(id, draft);
      if (LWT().draftComplete(draft)) ltStale.delete(id);
      refreshRow(id);
      if (finished) AppShared.showToast(T('lyricsTimeline.tapDone'), 'success');
      else if (!trackChanged && !LWT().draftComplete(draft)) AppShared.showToast(T('lyricsTimeline.tapPartial'));
    }
    if (id === ltOpenId) renderWordArea();
  }

  // 播放器可能自己接歌，也可能從遙控端切歌。先收好原曲草稿，不再用新曲的時鐘或跳轉。
  function interruptTapOnTrackChange() {
    if (!ltTap) return false;
    const track = state.playlist[state.currentTrackIndex];
    if (track?.id === ltTrackId
      && (!ltTap.entryId || !track.entryId || track.entryId === ltTap.entryId)) return false;
    exitTap(false, true);
    AppShared.showToast(T('lyricsTimeline.tapTrackChanged'), 'warning');
    return true;
  }

  // 敲的時候：空白鍵、Backspace、Esc 只給這裡用（不觸發面板快捷鍵、不捲動清單、不按到焦點上的按鈕）
  if (typeof window !== 'undefined') {
    window.addEventListener('track:loaded', interruptTapOnTrackChange);
    window.addEventListener('track:unloaded', interruptTapOnTrackChange);
    const isSpace = (e) => e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
    window.addEventListener('keydown', (e) => {
      if (!ltTap || !dom.ltModal || dom.ltModal.hidden || e.isComposing) return;
      if (isSpace(e)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) doStamp(e); return; }
      if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) undoStamp(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); exitTap(false); }
    }, true);
    window.addEventListener('keyup', (e) => {
      if (!ltTap || !dom.ltModal || dom.ltModal.hidden) return;
      if (isSpace(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }

  // ─── 改字 ───
  function startTextEdit(id) {
    const row = rowEl(id);
    const holder = row && row.querySelector('.lt-line-text');
    const data = rowById(id);
    if (!holder || !data || data.deleted || !LWT()) return;
    if (ltTap) exitTap(false);
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'input lt-text-input';
    input.value = data.line.text;
    input.setAttribute('aria-label', T('lyricsTimeline.editTextLabel'));
    input.dataset.i18nSkip = '';
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      const current = rowById(id);
      // 新加的一行沒打字就離開（或按 Esc）：整列拿掉
      if (current && current.isNew && (!commit || !input.value.trim()) && !current.line.text.trim()) {
        removeNewRow(id);
        return;
      }
      if (commit) commitTextEdit(id, input.value);
      const button = document.createElement('button');
      button.className = 'lt-line-text';
      button.type = 'button';
      button.dataset.ltEdit = String(id);
      button.dataset.i18nSkip = '';
      button.title = T('lyricsTimeline.editText');
      button.textContent = s2tText(lineOf(id).text) || tr('（空行）');
      if (input.isConnected) input.replaceWith(button);
      if (!commit || document.activeElement === document.body) button.focus({ preventScroll: true });
    };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    holder.replaceWith(input);
    input.focus();
    input.select();
  }
  function commitTextEdit(id, value) {
    const lib = LWT();
    const line = lineOf(id);
    const res = lib.applyTextEdit(line, value);
    if (!res.ok) { AppShared.showToast(T('lyricsTimeline.emptyText'), 'error'); return; }
    if (res.unchanged) return;

    // An incomplete line's manual starts exist only in the editor draft, not in line.words.
    // Carry over starts only when the existing splitter keeps all timed units at the same indices.
    const partial = ltDrafts.get(id);
    let nextDraft = null;
    if (partial && !partial.hadWords && !hasWords(line) && !lib.draftComplete(partial)
        && partial.units.some((unit) => Number.isFinite(unit.start))) {
      const fresh = lib.makeDraft(res.line);
      if (fresh.units.length === partial.units.length && partial.units.every((unit, i) =>
        !Number.isFinite(unit.start) || unit.text === fresh.units[i].text)) {
        fresh.units = fresh.units.map((unit, i) => {
          const existing = partial.units[i];
          return Number.isFinite(existing.start) ? { ...unit, start: existing.start } : unit;
        });
        nextDraft = fresh;
      }
    }
    setLine(id, res.line);
    if (nextDraft) ltDrafts.set(id, nextDraft);
    else ltDrafts.delete(id);
    if (res.rewritten) { ltStale.add(id); AppShared.showToast(T('lyricsTimeline.rewritten')); }
    refreshRow(id);
    if (id === ltOpenId) renderWordArea();
  }

  // ─── 整行新增／刪除（「更多」選單）───
  function ensureRowMenu() {
    if (ltMenu) return ltMenu;
    const menu = document.createElement('div');
    menu.className = 'lt-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    menu.innerHTML = ['above', 'below', 'delete'].map((act) => `<button class="lt-menu-item${act === 'delete' ? ' is-danger' : ''}" type="button" role="menuitem" tabindex="-1" data-lt-menu="${act}"></button>`).join('');
    // 放在 .modal 這一層（position: fixed）：不會被會捲動的列表裁掉，也還在 modal 的焦點範圍內
    dom.ltModal.appendChild(menu);
    menu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-lt-menu]');
      if (!item) return;
      const id = Number(menu.dataset.forId);
      closeRowMenu(false);
      onRowMenu(item.dataset.ltMenu, id);
    });
    menu.addEventListener('keydown', (e) => {
      const items = [...menu.querySelectorAll('[data-lt-menu]')];
      const at = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRowMenu(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus(); }
    });
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('[data-lt-more]')) closeRowMenu(false);
    }, true);
    dom.ltRows.addEventListener('scroll', () => closeRowMenu(false), { passive: true });
    ltMenu = menu;
    return menu;
  }
  function openRowMenu(button) {
    const menu = ensureRowMenu();
    const id = Number(button.dataset.ltMore);
    if (!menu.hidden && Number(menu.dataset.forId) === id) { closeRowMenu(true); return; }
    closeRowMenu(false);
    if (ltTap) exitTap(false);
    menu.dataset.forId = String(id);
    const labels = { above: 'lyricsTimeline.insertAbove', below: 'lyricsTimeline.insertBelow', delete: 'lyricsTimeline.deleteLine' };
    menu.querySelectorAll('[data-lt-menu]').forEach((item) => { item.textContent = T(labels[item.dataset.ltMenu]); });
    menu.hidden = false;
    // 貼著按鈕右下角開；下面放不下就往上開
    const r = button.getBoundingClientRect();
    const mw = menu.offsetWidth; const mh = menu.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw));
    const below = r.bottom + 4 + mh <= window.innerHeight - 8;
    menu.style.left = `${left}px`;
    menu.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - 4 - mh)}px`;
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-lt-menu]').focus();
  }
  function closeRowMenu(returnFocus) {
    if (!ltMenu || ltMenu.hidden) return;
    const id = ltMenu.dataset.forId;
    ltMenu.hidden = true;
    const button = dom.ltRows.querySelector(`[data-lt-more="${id}"]`);
    if (button) {
      button.setAttribute('aria-expanded', 'false');
      if (returnFocus) button.focus();
    }
  }
  function onRowMenu(action, id) {
    if (!ltRowsData || !rowById(id)) return;
    if (ltTap) exitTap(false);
    if (action === 'delete') {
      if (id === ltOpenId) closeWordArea();
      ltRowsData = LWT().deleteRow(ltRowsData, id);
      if (rowById(id)) {
        replaceRow(id);
        rowEl(id)?.querySelector('[data-lt-undel]')?.focus();
      } else rowEl(id)?.remove();
      syncOpenWordScale();
      return;
    }
    const { rows, row } = LWT().insertRow(ltRowsData, id, action === 'above' ? 'above' : 'below', ltNextId++);
    if (!row) return;
    ltRowsData = rows;
    const tmp = document.createElement('div');
    tmp.innerHTML = rowHtml(row).trim();
    const el = tmp.firstElementChild;
    const ref = rowEl(id);
    if (action === 'above') ref.before(el);
    else {
      const after = ref.nextElementSibling && ref.nextElementSibling.classList.contains('lt-words') ? ref.nextElementSibling : ref;
      after.after(el);
    }
    syncOpenWordScale();
    el.scrollIntoView({ block: 'nearest' });
    startTextEdit(row.id);
  }
  function removeNewRow(id) {
    if (id === ltOpenId) closeWordArea();
    ltRowsData = LWT().removeRow(ltRowsData, id);
    ltDrafts.delete(id);
    ltStale.delete(id);
    rowEl(id)?.remove();
    syncOpenWordScale();
  }
  function undoDelete(id) {
    ltRowsData = LWT().restoreRow(ltRowsData, id);
    replaceRow(id);
    syncOpenWordScale();
    rowEl(id)?.querySelector('[data-lt-more]')?.focus();
  }

  // ─── 開關 ───
  function resetEditorState() {
    ltDrafts.clear(); ltStale.clear();
    ltOpenId = -1; ltSelWord = 0; ltTap = null;
    closeRowMenu(false);
  }

  function openLyricsTimeline() {
    const track = state.playlist[state.currentTrackIndex];
    if (!track) { AppShared.showToast(tr('請先選一首歌')); return; }
    ltTrackId = track.id;
    // Non-current tracks become summaries after state:sync. Keep the source
    // lyrics alongside the draft instead of rereading that summary on apply.
    ltLyricPayload = { lyrics: track.lyrics, lyricsType: track.lyricsType, lyricsSource: track.lyricsSource };
    ltRowsData = null;
    resetEditorState();
    if (!Array.isArray(track.parsedLyrics) || track.parsedLyrics.length === 0) {
      dom.ltEmpty.hidden = false;
      dom.ltRows.innerHTML = '';
      dom.ltApply.hidden = true;
    } else {
      dom.ltEmpty.hidden = true;
      dom.ltApply.hidden = false;
      // 深拷貝（連 words 一起）：取消時不影響目前正在播放的歌詞
      const lines = track.parsedLyrics.map(deepLine);
      ltRowsData = LWT() ? LWT().createRows(lines)
        : lines.map((line, i) => ({ id: i, line, orig: deepLine(line), deleted: false, isNew: false }));
      ltNextId = ltRowsData.length;
      renderLyricsTimelineRows();
      // 字典載好後只更新文字，不重建使用者正在輸入的時間欄位。
      ensureS2T().then(updateTimelineText);
    }
    dom.ltTrackTitle.textContent = `· ${track.title}`;
    dom.ltModal.hidden = false;
    startFrameLoop();
  }
  function closeLyricsTimeline() {
    ltTap = null;
    resetEditorState();
    dom.ltModal.hidden = true; ltRowsData = null; ltTrackId = null; ltLyricPayload = null;
    if (ltFrame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(ltFrame);
    ltFrame = 0;
  }

  // 對時工具開著時切換簡轉繁設定，字表同步跟著重繪。
  if (typeof SocketClient !== 'undefined' && SocketClient.on) {
    SocketClient.on('lyric-settings:update', () => {
      if (dom.ltModal && !dom.ltModal.hidden && ltRowsData) {
        ensureS2T().then(updateTimelineText);
      }
    });
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('i18n:change', () => {
      if (dom.ltModal && !dom.ltModal.hidden && ltRowsData && !ltTap) { closeRowMenu(false); renderLyricsTimelineRows(); }
    });
  }

  if (dom.btnLyricsTimeline) dom.btnLyricsTimeline.addEventListener('click', openLyricsTimeline);
  if (dom.ltCancel) dom.ltCancel.addEventListener('click', closeLyricsTimeline);
  if (dom.ltClose) dom.ltClose.addEventListener('click', closeLyricsTimeline);
  function hasUncommittedTimelineInput() {
    const input = document.activeElement;
    if (!input || !dom.ltRows?.contains(input)) return false;
    const row = input.closest('.lt-row');
    const line = row && lineOf(Number(row.dataset.idx));
    if (!line) return false;
    if (input.classList.contains('lt-text-input')) return input.value !== line.text;
    return input.classList.contains('lt-time')
      && input.value !== msToClock(line.time) && clockToMs(input.value) !== line.time;
  }

  function hasTimelineDraft() {
    if (!ltRowsData) return false;
    if (hasUncommittedTimelineInput() || ltTap?.state.history.length) return true;
    const lib = LWT();
    if (!lib) return ltRowsData.some((row) => row.line.time !== row.orig?.time);
    if (lib.rowsChanged(ltRowsData)) return true;
    // An incomplete word draft may not yet have changed the serialized line.
    for (const [id, draft] of ltDrafts) {
      const line = lineOf(id);
      if (line && !lib.draftComplete(draft)
          && JSON.stringify(draft) !== JSON.stringify(lib.makeDraft(line))) return true;
    }
    return false;
  }

  if (dom.ltModal) {
    dom.ltModal.addEventListener('pointerdown', (e) => {
      // Preserve an in-progress edit before the backdrop can blur the field.
      if (e.target === dom.ltModal && hasUncommittedTimelineInput()) e.preventDefault();
    });
    dom.ltModal.addEventListener('click', (e) => {
      if (e.target === dom.ltModal && !hasTimelineDraft()) closeLyricsTimeline();
    });
  }

  if (dom.ltRows) {
    // 事件委派：手動輸入時間、±0.1s 微調、「設為目前時間」（用目前播放位置，扣掉目前 offset 換算回原始時間軸）
    dom.ltRows.addEventListener('change', (e) => {
      const input = e.target.closest('.lt-time');
      if (!input || !ltRowsData) return;
      const id = Number(input.closest('.lt-row').dataset.idx);
      const line = lineOf(id);
      if (!line) return;
      const ms = clockToMs(input.value);
      if (ms == null) { input.value = msToClock(line.time); AppShared.showToast(tr('時間格式錯誤，請用 分:秒.百分秒（例如 1:23.45）'), 'error'); return; }
      setLineTime(id, ms);
    });
    // 敲擊按鈕用 pointerdown：比 click 少一段延遲，也不會把焦點搶走
    dom.ltRows.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('[data-lt-act="stamp"]');
      if (!btn || !ltTap) return;
      e.preventDefault();
      doStamp(e);
    });
    dom.ltRows.addEventListener('click', (e) => {
      if (!ltRowsData) return;
      const nudgeBtn = e.target.closest('[data-lt-nudge]');
      if (nudgeBtn) {
        const id = Number(nudgeBtn.dataset.idx);
        setLineTime(id, Math.max(0, lineOf(id).time + Number(nudgeBtn.dataset.ltNudge)));
        return;
      }
      const tapBtn = e.target.closest('[data-lt-tap]');
      if (tapBtn) {
        if (!requireCurrentTrack()) return;
        // 播放器目前位置換算回歌詞原始時間軸要加上目前 offset
        // （顯示端判斷式是 adjustedTime = audioTime + offset，此處反推 audioTime + offset = 原始時間）
        setLineTime(Number(tapBtn.dataset.ltTap), Math.max(0, Math.round(lyricNowMs())));
        return;
      }
      const more = e.target.closest('[data-lt-more]');
      if (more) { openRowMenu(more); return; }
      const undel = e.target.closest('[data-lt-undel]');
      if (undel) { undoDelete(Number(undel.dataset.ltUndel)); return; }
      const editBtn = e.target.closest('[data-lt-edit]');
      if (editBtn) { startTextEdit(Number(editBtn.dataset.ltEdit)); return; }
      const toggle = e.target.closest('[data-lt-words]');
      if (toggle) {
        const id = Number(toggle.dataset.ltWords);
        if (id === ltOpenId) closeWordArea(); else openWordArea(id);
        return;
      }
      const chip = e.target.closest('[data-lt-chip]');
      if (chip && !ltTap) {
        ltSelWord = Number(chip.dataset.ltChip);
        renderWordArea();
        return;
      }
      const act = e.target.closest('[data-lt-act]');
      if (act && ltOpenId >= 0) onWordAction(act.dataset.ltAct);
    });
  }

  function onWordAction(action) {
    const id = ltOpenId;
    const lib = LWT();
    const row = rowById(id);
    if (!row) return;
    if (action === 'play') { if (requireCurrentTrack()) playFromLyricMs(row.line.time - 1500); return; }
    if (action === 'tap') { startTap(); return; }
    if (action === 'stamp') return; // pointerdown 已處理
    if (action === 'even') {
      const span = lib.lineSpan(row.line, nextLineOf(id));
      commitDraftToLine(id, lib.distributeEvenly(draftFor(id), span.start, span.end));
      ltStale.delete(id);
      refreshRow(id);
      renderWordArea();
      return;
    }
    if (action === 'restore') {
      if (!row.orig) return;
      row.line = deepLine(row.orig);
      ltDrafts.delete(id);
      ltStale.delete(id);
      refreshRow(id);
      renderWordArea();
      return;
    }
    const draft = draftFor(id);
    const unit = draft.units[ltSelWord];
    if (!unit) return;
    if (action === 'wsplit' || action === 'wmerge') {
      if (ltTap) return; // 邊聽邊敲時不動字的分法
      const res = action === 'wsplit'
        ? lib.splitDraftUnit(draft, ltSelWord, { line: row.line, nextLineTime: nextLineTime(id) })
        : lib.mergeDraftUnits(draft, ltSelWord);
      if (!res.ok) return;
      ltSelWord = res.select;
      // 草稿（含還沒有時間的字）一直留在這裡，不會被 line.text 重新切；每個字都有時間時才寫成逐字
      commitDraftToLine(id, res.draft);
      renderWordArea();
      focusSelectedChip();
      return;
    }
    let result = null;
    if (action === 'wminus' || action === 'wplus') {
      if (!Number.isFinite(unit.start)) { AppShared.showToast(T('lyricsTimeline.wordUnset')); return; }
      result = lib.nudgeWord(draft, ltSelWord, action === 'wplus' ? 50 : -50);
    } else if (action === 'wnow') {
      if (!requireCurrentTrack()) return;
      result = lib.setWordStart(draft, ltSelWord, lyricNowMs());
    }
    if (!result || result.value == null) return;
    if (result.clamped) AppShared.showToast(T('lyricsTimeline.clamped'));
    commitDraftToLine(id, result.draft);
    renderWordArea();
  }

  if (dom.ltApply) {
    dom.ltApply.addEventListener('click', () => {
      const track = state.playlist.find((item) => item.id === ltTrackId);
      if (!track || !ltRowsData) { closeLyricsTimeline(); return; }
      if (ltTap) exitTap(false);
      const lib = LWT();
      // 依時間排序：使用者可能把某行調到比前一行晚，顯示端逐行比對「下一句時間」判斷換行，
      // 順序錯亂會导致跳字/卡住，套用前排序保險。逐字也整理成遞增、不重疊；刪掉的列與沒打字的新列拿掉。
      let sorted;
      if (lib) {
        const out = lib.rowsForApply(ltRowsData);
        if (!out.ok) { AppShared.showToast(T('lyricsTimeline.allDeleted'), 'error'); return; }
        // 送出的是複本：送不出去時編輯器的列仍是使用者自己的，不跟本地歌單的歌詞共用物件。
        sorted = out.lines.map(deepLine);
      } else sorted = ltRowsData.map((r) => deepLine(r.line)).sort((a, b) => a.time - b.time);
      let lyrics = ltLyricPayload.lyrics;
      let lyricsType = ltLyricPayload.lyricsType;
      // 有任何改動＝手動對時過的歌（伺服器記下來，自動對時、啟動重洗都不碰）。
      // 改過字、逐字或整行加刪：原始文字照編輯結果重新產生（面板預覽、重新解析都要看到）。
      const edited = !!lib && lib.rowsChanged(ltRowsData);
      if (lib && lib.rowsNeedRawRebuild(ltRowsData)) {
        const raw = lib.buildRawLyrics(sorted, { originalRaw: ltLyricPayload.lyrics || '', originalType: ltLyricPayload.lyricsType });
        if (raw.lyrics) { lyrics = raw.lyrics; lyricsType = raw.lyricsType; }
      }
      // 時間軸編輯只是改同一份歌詞，來源不變，不觸發偏移切換；歌詞檔自帶的 [offset:] 也不動。
      // 沒確定送出（斷線、橋接還沒準備好）：不關視窗、不清編輯（改字、逐字、加刪的列與復原都留著），等使用者再按套用。
      const sent = window.VKState?.applyManualLyrics?.(
        track.id, lyrics, lyricsType, sorted, undefined, ltLyricPayload.lyricsSource, { keepOffset: true, edited, applyOnlyAfterSend: true },
      );
      if (sent !== true) {
        console.warn('[Lyrics] LYRICS_TIMELINE_SEND_UNCONFIRMED');
        AppShared.showToast(window.I18n ? window.I18n.t('lyrics.timelineNotSent')
          : '未能送出歌詞時間軸的修改。已保留編輯，請確認連線後再按套用。', 'warning');
        return;
      }
      AppShared.showToast(T('lyricsTimeline.applied'));
      closeLyricsTimeline();
    });
  }

  // ═══════════════════════════════════════════
  // Phase 5: 手動歌詞補救
  // ═══════════════════════════════════════════

  // 歌詞檔案拖曳上傳
  if (dom.lyricsDropZone) {
    dom.lyricsDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.lyricsDropZone.classList.add('dragover');
    });

    dom.lyricsDropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.lyricsDropZone.classList.remove('dragover');
    });

    dom.lyricsDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.lyricsDropZone.classList.remove('dragover');

      const formats = (dom.lyricsFileInput?.accept || '.lrc,.srt,.vtt,.txt,.krc')
        .toLowerCase().split(',').map((format) => format.trim()).filter(Boolean);
      const extension = (file) => (file?.name?.match(/\.[a-z0-9]{1,10}$/i)?.[0] || '').toLowerCase();
      const files = Array.from(e.dataTransfer?.files || []);
      const file = files.find((candidate) => formats.includes(extension(candidate)));
      if (file) {
        uploadLyricsFile(file);
      } else if (files.length) {
        const ext = extension(files[0]) || '—';
        const supported = formats.join(', ');
        AppShared.showToast(window.I18n?.t('validation.unsupportedFormat', { ext, formats: supported })
          || `不支援的格式 ${ext}，僅支援：${supported}`, 'error');
      } else {
        AppShared.showToast(window.I18n?.t('validation.lyricsFileMissing') || '未選擇歌詞檔案', 'error');
      }
    });

    dom.lyricsDropZone.addEventListener('click', () => {
      if (dom.lyricsFileInput) dom.lyricsFileInput.click();
    });
  }

  if (dom.lyricsFileInput) {
    // 選檔期間其他面板可能換歌。歌詞屬於歌曲而非歌單列；重排或同首安可不算換歌。
    let pickerTrackId;
    dom.lyricsFileInput.addEventListener('click', () => { pickerTrackId = prepTargetTrackId(); });
    dom.lyricsFileInput.addEventListener('cancel', () => { pickerTrackId = undefined; });
    dom.lyricsFileInput.addEventListener('change', () => {
      const file = dom.lyricsFileInput.files[0];
      const target = pickerTrackId;
      pickerTrackId = undefined;
      dom.lyricsFileInput.value = '';
      if (!file) return;
      if (target !== undefined && target !== prepTargetTrackId()) {
        console.warn('[Lyrics] FILE_PICKER_TARGET_CHANGED');
        AppShared.showToast(T('validation.lyricsTargetChanged'), 'warning');
        return;
      }
      uploadLyricsFile(file);
    });
  }

  // 直播頁「準備區」選中的那首（live-prep.js）；沒有準備區時就是目前播放的歌
  function prepTargetTrackId() {
    const idx = typeof AppShared.prepTargetIndex === 'function' ? AppShared.prepTargetIndex() : -1;
    const tr = state.playlist[idx >= 0 ? idx : state.currentTrackIndex];
    return tr ? tr.id : null;
  }
  let pasteTargetId = null;

  // 歌詞檔案解析可重疊；同一首只接受最後選定的檔案，其他歌曲各自處理。
  const pendingLyricUploads = new Map();

  async function uploadLyricsFile(file) {
    const trackId = prepTargetTrackId();
    if (!trackId) {
      AppShared.showToast(tr('請先選擇一首歌曲'), 'error');
      return;
    }

    const formData = new FormData();
    formData.append('lyrics', file);
    formData.append('locale', window.I18n?.current?.() || '');

    const attempt = {};
    pendingLyricUploads.set(trackId, attempt);
    const isLatest = () => pendingLyricUploads.get(trackId) === attempt;

    try {
      const res = await PinAuth.fetchWithPin('/api/lyrics/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!isLatest()) return;

      if (data.success) {
        applyManualLyrics(trackId, data.lyrics, data.lyricsType, data.parsedLyrics, data.offset);
        AppShared.showToast(tr(`歌詞已載入 (${data.lineCount} 行)`), 'success');
      } else {
        AppShared.showToast(data.error || tr('歌詞解析失敗'), 'error');
      }
    } catch (err) {
        if (isLatest()) AppShared.showToast(`${tr('歌詞上傳失敗:')} ${err.message}`, 'error');
    } finally {
      if (isLatest()) pendingLyricUploads.delete(trackId);
    }
  }

  // 貼上歌詞按鈕
  let pasteRequest = null;
  // 等解析期間仍能修改。即使後來改回相同文字，也要等使用者再按套用。
  dom.lyricsPasteTextarea?.addEventListener('input', () => { pasteRequest = null; });
  function closeLyricsPasteModal() {
    pasteRequest = null;
    if (!dom.lyricsPasteModal) return;
    dom.lyricsPasteModal.classList.remove('active');
    dom.lyricsPasteModal.hidden = true;
  }

  if (dom.btnPasteLyrics) {
    dom.btnPasteLyrics.addEventListener('click', () => {
      const trackId = prepTargetTrackId();
      pasteRequest = null;
      pasteTargetId = trackId;
      if (!trackId) {
        AppShared.showToast(tr('請先選擇一首歌曲'), 'error');
        return;
      }
      if (dom.lyricsPasteModal) {
        dom.lyricsPasteModal.hidden = false;
        dom.lyricsPasteModal.classList.add('active');
        dom.lyricsPasteTextarea.value = '';
        dom.lyricsPasteTextarea.focus();
      }
    });
  }

  if (dom.lyricsPasteConfirm) {
    dom.lyricsPasteConfirm.addEventListener('click', async () => {
      const content = dom.lyricsPasteTextarea ? dom.lyricsPasteTextarea.value.trim() : '';
      if (!content) {
        AppShared.showToast(tr('請輸入歌詞內容'), 'error');
        return;
      }

      // 用開啟對話框當下的目標，避免貼到一半切歌或換選取後套到別首
      const trackId = pasteTargetId || prepTargetTrackId();
      if (!trackId) return;
      // 解析還沒改到歌詞；取消、重開或重新提交時，舊回覆不能再套用。
      const request = {};
      pasteRequest = request;
      const isCurrent = () => pasteRequest === request && !dom.lyricsPasteModal?.hidden;

      try {
        const res = await PinAuth.fetchWithPin('/api/lyrics/paste', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content }),
        });
        const data = await res.json();
        if (!isCurrent()) return;

        if (data.success) {
          applyManualLyrics(trackId, data.lyrics, data.lyricsType, data.parsedLyrics, data.offset);
          AppShared.showToast(tr(`歌詞已載入 (${data.lineCount} 行)`), 'success');
        } else {
          AppShared.showToast(data.error || tr('歌詞解析失敗'), 'error');
        }
      } catch (err) {
        if (!isCurrent()) return;
        AppShared.showToast(`${tr('歌詞解析失敗:')} ${err.message}`, 'error');
      }
      closeLyricsPasteModal();
    });
  }

  if (dom.lyricsPasteCancel) {
    dom.lyricsPasteCancel.addEventListener('click', () => {
      closeLyricsPasteModal();
    });
  }

  // options.keepOffset：同一份歌詞重新整理過（時間軸編輯器），不要走「換新歌詞」的偏移邏輯。
  // options.edited：使用者親手改過字或逐字時間（伺服器記下來，啟動時的歌詞重洗不會碰）。
  function applyManualLyrics(trackId, lyrics, lyricsType, parsedLyrics, lrcOffset, source, options = {}) {
    const currentTarget = () => state.playlist.find(t => t.id === trackId);
    const track = currentTarget();
    // 通知後端暫存（帶上歌詞來源，讓伺服器切換各來源記住的時間偏移）
    const sendLyrics = () => SocketClient.send('lyrics:manual', {
      trackId,
      lyrics,
      lyricsType,
      parsedLyrics,
      lrcOffset: Number(lrcOffset) || 0,
      source: source || 'manual',
      ...(options && options.keepOffset ? { keepOffset: true } : {}),
      ...(options && options.edited ? { edited: true } : {}),
    });

    // An unapplied timeline draft must never become the panel's lyrics. Other
    // entry points still allow a local preview even while disconnected.
    if (options?.applyOnlyAfterSend) {
      const sent = sendLyrics();
      if (sent !== true || currentTarget() !== track) return sent;
    }

    // 更新本地 playlist
    if (track) {
      track.lyrics = lyrics;
      track.lyricsType = lyricsType;
      track.parsedLyrics = parsedLyrics;
      track.manualLyrics = true;
      // 跟伺服器一樣：沒指定來源（貼上、上傳）就是手動歌詞，不能留著上一份的來源（面板據此顯示出處）。
      track.lyricsSource = source || 'manual';
      if (lrcOffset) {
        track.lrcOffset = lrcOffset;
        if (state.playlist[state.currentTrackIndex] && state.playlist[state.currentTrackIndex].id === trackId) {
          state.currentOffsetMs = lrcOffset;
          AppShared.updateOffsetDisplay();
        }
      }
    }

    // 如果是當前歌曲，更新歌詞預覽
    if (state.playlist[state.currentTrackIndex] && state.playlist[state.currentTrackIndex].id === trackId) {
      AppShared.renderLyricsPreview(lyrics);
    }

    const sent = options?.applyOnlyAfterSend ? true : sendLyrics();

    AppShared.renderPlaylist();
    return sent;
  }

  // 供 window.VKState.applyManualLyrics（app.js）與這個檔案自己的上傳/貼上流程呼叫
  AppShared.applyManualLyrics = applyManualLyrics;
})();
