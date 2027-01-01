'use strict';

(function () {
  const QUICK_TWEAKS = [
    ['steady', '鏡頭穩一點'],
    ['moreSinger', '多拍人'],
    ['lessFx', '少一點特效']
  ];

  const TEMPO_OPTIONS = [
    ['0.5', '慢 0.5×', 0.5],
    ['auto', '自動', null],
    ['1', '原 1×', 1],
    ['2', '快 2×', 2]
  ];

  const localState = {
    initialized: false,
    rescueBust: false,
    tweaks: {
      steady: false,
      moreSinger: false,
      lessFx: false
    },
    bpmMultiplier: null
  };

  let refs = null;
  let autoHooked = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function makeEl(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function setText(node, value) {
    if (node && window.StageLocale) return window.StageLocale.write(node, value);
    if (node && node.textContent !== value) {
      node.textContent = value;
    }
  }

  function setPressed(node, active) {
    const next = active ? 'true' : 'false';
    if (node && node.getAttribute('aria-pressed') !== next) {
      node.setAttribute('aria-pressed', next);
    }
  }

  function setAttr(node, name, value) {
    const next = String(value);
    if (node && node.getAttribute(name) !== next) {
      node.setAttribute(name, next);
    }
  }

  function getApi() {
    return window.LiveStageAPI || null;
  }

  function readApiState() {
    const api = getApi();
    if (!api) return null;
    if (typeof api.getState === 'function') {
      try {
        return api.getState() || null;
      } catch {}
    }
    return null;
  }

  function getRescueState() {
    const api = getApi();
    const apiState = readApiState();
    if (apiState && typeof apiState.rescueBust === 'boolean') {
      localState.rescueBust = apiState.rescueBust;
    } else if (api && typeof api.isRescueBust === 'function') {
      try {
        localState.rescueBust = Boolean(api.isRescueBust());
      } catch {}
    }
    return localState.rescueBust;
  }

  function getTweakState(key) {
    const api = getApi();
    const apiState = readApiState();
    if (apiState && apiState.tweaks && typeof apiState.tweaks[key] === 'boolean') {
      localState.tweaks[key] = apiState.tweaks[key];
    } else if (api && typeof api.getQuickTweak === 'function') {
      try {
        localState.tweaks[key] = Boolean(api.getQuickTweak(key));
      } catch {}
    }
    return Boolean(localState.tweaks[key]);
  }

  function getMultiplierState() {
    const api = getApi();
    const apiState = readApiState();
    if (apiState && Object.prototype.hasOwnProperty.call(apiState, 'bpmMultiplier')) {
      localState.bpmMultiplier = apiState.bpmMultiplier ?? null;
    } else if (api && typeof api.getBpmMultiplier === 'function') {
      try {
        localState.bpmMultiplier = api.getBpmMultiplier() ?? null;
      } catch {}
    }
    return localState.bpmMultiplier;
  }

  function resolveStageName() {
    if (typeof track !== 'undefined' && track && track.stageName) {
      return track.stageName;
    }
    const stageText = byId('stageText')?.textContent?.trim();
    if (stageText) return stageText;
    if (typeof places !== 'undefined' && typeof opts !== 'undefined' && opts && places[opts.place]) {
      return places[opts.place];
    }
    return '自動舞台';
  }

  function resolveRawBpm() {
    if (typeof track !== 'undefined' && track && track.audio && Number(track.audio.bpm) > 0) {
      return Number(track.audio.bpm);
    }
    const parsed = parseInt(byId('bpm')?.textContent || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function resolveTempoTag(rawBpm, mult) {
    const api = getApi();
    if (api && typeof api.getPaceLabel === 'function') {
      try {
        const label = api.getPaceLabel();
        if (label) return label;
      } catch {}
    }
    if (rawBpm > 0) {
      const effBpm = rawBpm * (typeof mult === 'number' && mult > 0 ? mult : 1);
      if (effBpm < 95) return '慢節奏';
      if (effBpm <= 124) return '中節奏';
      return '快節奏';
    }
    if (typeof opts !== 'undefined' && opts && typeof opts.pace === 'number') {
      if (opts.pace <= 0.72) return '慢節奏';
      if (opts.pace >= 1.2) return '快節奏';
    }
    return '中節奏';
  }

  function resolvePrimaryState() {
    const isPlaying = typeof audio !== 'undefined' && audio ? !audio.paused : false;
    if (typeof deskHasSong === 'function' && !deskHasSong()) return { playing: false, label: '前往選歌' };
    const isAuto = typeof bus !== 'undefined' && bus ? bus.mode === 'auto' && !bus.locked : true;
    if (isAuto) {
      return {
        playing: isPlaying,
        label: isPlaying ? '暫停演出' : '開始自動演出'
      };
    }
    const resumeText = byId('resume')?.textContent?.trim();
    return {
      playing: isPlaying,
      label: resumeText || (isPlaying ? '暫停演出' : '開始自動演出')
    };
  }

  function setupStageMenus() {
    let pending;
    for (const menu of [byId('pref-place'), byId('ldStage')]) {
      if (!menu?.onchange) continue;
      // Customizable selects keep native keyboard handling and option values.
      if (window.CSS?.supports('appearance', 'base-select')) {
        menu.classList.add('stagePicker');
        for (const option of menu.options) {
          if (option.value === 'tour' || !/^[a-z]+$/.test(option.value)) continue;
          const image = new Image(72, 40);
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          image.onerror = () => image.remove();
          image.src = '../public/img/live-stage/' + option.value + '.jpg';
          option.prepend(image);
        }
      }
      const change = menu.onchange;
      menu.onchange = event => {
        if (pending) pending.menu.removeAttribute('aria-busy');
        pending = null;
        if (event?.type !== 'change') return change.call(menu, event);
        const key = menu.value, previous = opts.place;
        const request = pending = { menu };
        const message = '正在切換舞台…';
        notice(message);
        menu.setAttribute('aria-busy', 'true');
        // Let the browser present feedback before synchronous scene creation.
        requestAnimationFrame(() => setTimeout(() => {
          if (pending !== request) return;
          try {
            if (menu.disabled || opts.place !== previous || (typeof session !== 'undefined' && session.play)) {
              menu.value = opts.place;
              return;
            }
            menu.value = key;
            change.call(menu, event);
          } finally {
            if (pending === request) {
              pending = null;
              const status = byId('msg');
              if (status?.textContent === (window.StageLocale?.t(message) || message)) status.hidden = true;
              menu.removeAttribute('aria-busy');
            }
          }
        }, 0));
      };
    }
  }

  function buildUI() {
    const settings = byId('settings');
    const basics = byId('basics');
    const more = byId('more');
    if (!settings || !basics || !more) return false;

    const heading = settings.querySelector('.heading');

    // 1. Top Ready Card
    const readyCard = makeEl('section', undefined);
    readyCard.id = 'basicReadyCard';
    readyCard.setAttribute('aria-label', '演出就緒狀態');

    const readyMeta = makeEl('div', undefined, 'basicReadyMeta');
    const readyDot = makeEl('span', undefined, 'basicReadyDot');
    readyDot.setAttribute('aria-hidden', 'true');
    const readyBadge = makeEl('span');
    readyBadge.id = 'basicReadyBadge';
    const readyStage = makeEl('span'), readyTempo = makeEl('span'), readyStyle = makeEl('span');
    readyBadge.append(readyStage, readyTempo, readyStyle);
    readyMeta.append(readyDot, readyBadge);

    const primaryPlay = makeEl('button', '開始自動演出', 'primary wide');
    primaryPlay.id = 'basicPrimaryPlay';
    primaryPlay.type = 'button';
    primaryPlay.onclick = () => {
      const resumeBtn = byId('resume');
      if (resumeBtn) resumeBtn.click();
      syncBasicOneClick();
    };

    readyCard.append(readyMeta, primaryPlay);

    // 2. Always-accessible Live Rescue Button
    const rescueBtn = makeEl('button', '固定半身（救場）');
    rescueBtn.id = 'rescueBustBtn';
    rescueBtn.type = 'button';
    rescueBtn.setAttribute('aria-pressed', 'false');
    rescueBtn.onclick = () => {
      const api = getApi();
      let nextState;
      if (api && typeof api.toggleRescueBust === 'function') {
        nextState = api.toggleRescueBust();
      }
      if (typeof nextState === 'boolean') {
        localState.rescueBust = nextState;
      } else {
        localState.rescueBust = !localState.rescueBust;
      }
      syncBasicOneClick();
    };

    // 3. Quick Conversational Tweaks (collapsed by default)
    const quickTweaks = makeEl('details');
    quickTweaks.id = 'quickTweaks';
    const quickSummary = makeEl('summary', '演出微調（選用）');
    const tweaksBody = makeEl('div', undefined, 'basicTweaksBody');

    // Director style selector (defaults to Auto, shows resolved style)
    const styleField = makeEl('div', undefined, 'basicStyleField');
    const styleLabel = makeEl('label', '導播風格', 'basicTempoLabel');
    styleLabel.htmlFor = 'basicStyleSelect';
    const styleSelect = makeEl('select');
    styleSelect.id = 'basicStyleSelect';
    styleSelect.setAttribute('aria-label', '導播風格');
    const apiForList = getApi();
    const styleItems = (apiForList && typeof apiForList.getStyleList === 'function')
      ? apiForList.getStyleList()
      : (typeof styles !== 'undefined' ? Object.entries(styles).map(([k, v]) => [k, v.title]) : [['auto', '自動（依歌曲）']]);
    for (const [k, label] of styleItems) {
      styleSelect.add(new Option(label, k));
    }
    styleSelect.onchange = () => {
      const api = getApi();
      if (api && typeof api.setStyle === 'function') {
        api.setStyle(styleSelect.value);
      } else if (typeof pref === 'function') {
        pref('style', styleSelect.value);
      }
      syncBasicOneClick();
    };
    styleField.append(styleLabel, styleSelect);

    const tweakGroup = makeEl('div', undefined, 'basicTweakGroup');
    const tweakButtons = {};
    for (const [key, label] of QUICK_TWEAKS) {
      const btn = makeEl('button', label, 'basicTweakBtn');
      btn.type = 'button';
      btn.dataset.tweak = key;
      btn.setAttribute('aria-pressed', 'false');
      btn.onclick = () => {
        const next = !getTweakState(key);
        localState.tweaks[key] = next;
        const api = getApi();
        if (api && typeof api.setQuickTweak === 'function') {
          api.setQuickTweak(key, next);
        }
        syncBasicOneClick();
      };
      tweakButtons[key] = btn;
      tweakGroup.append(btn);
    }

    // Single-song tempo override segmented control
    const tempoField = makeEl('div', undefined, 'basicTempoField');
    const tempoLabel = makeEl('span', '拍速感覺', 'basicTempoLabel');
    tempoLabel.id = 'basicTempoLabel';
    const tempoSeg = makeEl('div', undefined, 'seg basicTempoSeg');
    tempoSeg.setAttribute('role', 'group');
    tempoSeg.setAttribute('aria-label', '拍速感覺');
    tempoSeg.setAttribute('aria-labelledby', tempoLabel.id);

    const tempoButtons = {};
    for (const [id, label, mult] of TEMPO_OPTIONS) {
      const btn = makeEl('button', label);
      btn.type = 'button';
      btn.dataset.mult = id;
      btn.setAttribute('aria-pressed', mult === null ? 'true' : 'false');
      btn.onclick = () => {
        localState.bpmMultiplier = mult;
        const api = getApi();
        if (api && typeof api.setBpmMultiplier === 'function') {
          api.setBpmMultiplier(mult);
        }
        syncBasicOneClick();
      };
      tempoButtons[id] = btn;
      tempoSeg.append(btn);
    }
    tempoField.append(tempoLabel, tempoSeg);

    // Compact secondary row for 換一版演出 & 試看雙重曝光
    const secondaryRow = makeEl('div', undefined, 'basicSecondaryRow');
    const rerollBtn = byId('reroll');
    const tryKeyBtn = byId('tryKey');
    if (rerollBtn) secondaryRow.append(rerollBtn);
    if (tryKeyBtn) secondaryRow.append(tryKeyBtn);

    // Compact live stage output & performer source row (OBS Browser Source + Spout2 / transparent file)
    const liveIoRow = makeEl('div', undefined, 'basicSecondaryRow');
    const obsBtn = makeEl('button', 'OBS 輸出頁');
    obsBtn.type = 'button';
    obsBtn.title = '開啟純 16:9 PGM 輸出頁（可直接貼進 OBS 瀏覽器來源）';
    obsBtn.onclick = () => {
      const id = (typeof track !== 'undefined' && track?.meta?.id) ? track.meta.id : 'Yjo_NQUyBa8';
      const lang = window.StageLocale?.current?.() || 'zh-TW';
      window.open('obs.html?id=' + encodeURIComponent(id) + '&stats=1&lang=' + encodeURIComponent(lang), '_blank');
    };
    const performerFileInput = document.createElement('input');
    performerFileInput.type = 'file';
    performerFileInput.accept = 'image/png,image/webp,video/webm,video/mp4';
    performerFileInput.hidden = true;
    performerFileInput.onchange = async () => {
      const f = performerFileInput.files?.[0];
      performerFileInput.value = '';
      if (!f || !window.PerformerSource) return;
      try {
        await window.PerformerSource.useFile(f, result => {
          if (!result.applied) return;
          if(window.StageHost?.active){window.clearStageInput?.();obsBtn.textContent=window.PerformerSource.prefersExternalSpout?'連接來源':'連接 VTS'}
          if (typeof notice === 'function') notice('已套用動態／透明人物並自動對齊腳底與頭頂');
        });
      } catch (e) {
        if (typeof notice === 'function') notice('人物載入失敗：' + e.message);
      }
    };
    const spoutBtn = makeEl('button', '連接 Spout2');
    spoutBtn.type = 'button';
    spoutBtn.title = '連接本機 VTube Studio Spout2 橋接（Shift+點選可載入透明 PNG/WebM）';
    spoutBtn.onclick = (e) => {
      if (!window.PerformerSource) return;
      if (e.shiftKey) {
        performerFileInput.click();
        return;
      }
      const st = window.PerformerSource.getState();
      if (st.mode === 'spout') {
        if(window.StageSafety)window.StageSafety.disconnect();
        else window.PerformerSource.disconnect();
      } else {
        if (location.protocol === 'file:') {
          notice('請從 Elitesand Pro 開啟 Live Stage，再連接 Spout2。');
          return;
        }
        if(window.StageSafety)window.StageSafety.reconnect();
        else window.PerformerSource.connectSpout('ws://127.0.0.1:17420');
        notice('正在連接 Spout2，請確認 Live Stage 已啟動。');
      }
      syncBasicOneClick();
    };
    if (window.StageHost?.active) {
      obsBtn.id = 'stageQuickVts';
      obsBtn.textContent = window.PerformerSource?.prefersExternalSpout?'連接來源':'連接 VTS';
      obsBtn.title = '切回 VTube Studio 的 Spout2 輸入，查看連線狀態';
      obsBtn.onclick = () => {
        if (window.PerformerSource?.getState().mode !== 'spout') window.connectTrialInput?.();
        byId('liveSettings').click();
      };
      spoutBtn.textContent = '載入角色檔案';
      spoutBtn.title = '使用透明 PNG、WebP 或影片取代 VTS 畫面';
      spoutBtn.onclick = () => performerFileInput.click();
    }
    liveIoRow.append(obsBtn, spoutBtn, performerFileInput);

    tweaksBody.append(styleField, tweakGroup, tempoField);
    if (secondaryRow.children.length > 0) {
      tweaksBody.append(secondaryRow);
    }
    tweaksBody.append(liveIoRow);
    quickTweaks.append(quickSummary, tweaksBody);

    // 4. Preserve Full Settings in Collapsible Drawer
    const fullDetails = makeEl('details');
    fullDetails.id = 'fullBasicDetails';
    const fullSummary = makeEl('summary', '完整自動參數');
    const fullBody = makeEl('div', undefined, 'basicFullBody');
    fullBody.append(basics, more);
    fullDetails.append(fullSummary, fullBody);

    const anchor = heading ? heading.nextSibling : settings.firstChild;
    const frag = document.createDocumentFragment();
    frag.append(readyCard, rescueBtn, quickTweaks, fullDetails);
    settings.insertBefore(frag, anchor);

    const resetBtn = byId('reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        localState.rescueBust = false;
        localState.tweaks.steady = false;
        localState.tweaks.moreSinger = false;
        localState.tweaks.lessFx = false;
        localState.bpmMultiplier = null;
        queueMicrotask(syncBasicOneClick);
      });
    }

    const audioEl = byId('audio');
    if (audioEl) {
      audioEl.addEventListener('play', syncBasicOneClick);
      audioEl.addEventListener('pause', syncBasicOneClick);
    }

    refs = {
      readyCard,
      readyStage,
      readyTempo,
      readyStyle,
      primaryPlay,
      rescueBtn,
      styleSelect,
      tweakButtons,
      tempoLabel,
      tempoButtons
    };

    return true;
  }

  function syncBasicOneClick() {
    if (!refs) return;

    const mult = getMultiplierState();
    const rawBpm = resolveRawBpm();
    const stageName = resolveStageName();
    const bpmText = rawBpm > 0 ? Math.round(rawBpm) + ' BPM' : '-- BPM';
    const tempoTag = resolveTempoTag(rawBpm, mult);
    const apiState = readApiState();
    const styleTitle = apiState?.resolvedStyleTitle || '';
    const idle = typeof deskHasSong === 'function' && !deskHasSong();
    setText(refs.readyStage, (idle ? '待機 · ' : '就緒 · ') + stageName);
    setText(refs.readyTempo, idle ? '' : bpmText + ' · ' + tempoTag);
    setText(refs.readyStyle, idle ? '' : styleTitle);

    if (refs.styleSelect) {
      const curStyle = apiState?.style || (typeof opts !== 'undefined' ? opts.style : 'auto') || 'auto';
      if (refs.styleSelect.value !== curStyle) refs.styleSelect.value = curStyle;
      const autoOpt = refs.styleSelect.querySelector('option[value="auto"]');
      if (autoOpt) {
        const autoText = styleTitle ? '自動（' + styleTitle + '）' : '自動（依歌曲）';
        setText(autoOpt, autoText);
      }
    }

    const primary = resolvePrimaryState();
    setAttr(refs.readyCard, 'data-playing', primary.playing ? 'true' : 'false');
    setAttr(refs.primaryPlay, 'data-playing', primary.playing ? 'true' : 'false');
    setText(refs.primaryPlay, primary.label);

    const rescueActive = getRescueState();
    setPressed(refs.rescueBtn, rescueActive);
    setText(
      refs.rescueBtn,
      rescueActive ? '已固定半身（點此恢復導播）' : '固定半身（救場）'
    );

    for (const [key] of QUICK_TWEAKS) {
      setPressed(refs.tweakButtons[key], getTweakState(key));
    }

    window.LiveHall?.sync();
    // Manual BPM is a separate single-song mode, not the automatic preset.
    // Keep getBpmMultiplier()'s existing null fallback for other callers.
    const manualTempo = typeof track !== 'undefined' && track?.audio?.pulse?.mode === 'manual';
    const manualBpm = manualTempo && Number.isFinite(track.audio.bpm) ? track.audio.bpm : null;
    setText(refs.tempoLabel, manualTempo
      ? '手動 BPM' + (manualBpm === null ? '' : ' · ' + manualBpm)
      : '拍速感覺');
    const activeMultKey = manualTempo ? null : mult === null || mult === undefined ? 'auto' : String(mult);
    for (const [id] of TEMPO_OPTIONS) {
      setPressed(refs.tempoButtons[id], id === activeMultKey);
    }
  }

  function initBasicOneClick() {
    if (localState.initialized) {
      syncBasicOneClick();
      return;
    }
    if (!buildUI()) return;
    setupStageMenus();
    localState.initialized = true;
    syncBasicOneClick();
  }

  function scheduleAutoInit() {
    if (autoHooked || localState.initialized) return;
    autoHooked = true;

    let attempts = 0;
    const maxAttempts = 600;
    const tryInit = () => {
      if (localState.initialized || window.err) return;
      const basics = byId('basics');
      if (window.ready || (basics && basics.children.length > 0)) {
        initBasicOneClick();
        return;
      }
      attempts += 1;
      if (attempts < maxAttempts) {
        requestAnimationFrame(tryInit);
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', tryInit, { once: true });
    } else {
      tryInit();
    }
  }

  window.initBasicOneClick = initBasicOneClick;
  window.syncBasicOneClick = syncBasicOneClick;

  scheduleAutoInit();
})();
