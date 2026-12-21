// SPDX-License-Identifier: MPL-2.0
'use strict';
// 人聲 Lab 試用介面。所有指令經本機 Lab 伺服器轉給引擎；這個頁面自己不碰音訊。

(function () {
  const TOKEN = document.querySelector('meta[name="lab-token"]').content;
  const $ = (id) => document.getElementById(id);
  const state = { snap: null, status: null, fx: null, devices: null, health: null, engine: 'starting', armedUntil: 0, sliderTimers: {}, clipUntil: 0, lastClip: 0 };

  // ---------------- 共用 ----------------
  async function api(cmd, args) {
    const r = await fetch('/api/cmd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lab-Token': TOKEN },
      body: JSON.stringify({ cmd, args: args || {} }),
    });
    const j = await r.json();
    if (!j.ok) {
      const e = new Error((j.error && j.error.message) || 'error');
      e.code = j.error && j.error.code;
      throw e;
    }
    return j.result;
  }
  async function run(cmd, args, okText) {
    try {
      const r = await api(cmd, args);
      if (okText) toast(okText);
      return r;
    } catch (err) {
      toast(`${cmd}：${err.message}`, true);
      throw err;
    }
  }
  let toastTimer = null;
  function toast(text, isErr) {
    const t = $('toast');
    t.textContent = text;
    t.className = isErr ? 'toast err' : 'toast';
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 6000 : 2500);
  }
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  const fmtDb = (v) => (v == null || !isFinite(v) || v <= -120 ? '-inf' : `${v.toFixed(1)}`);
  // 監聽音量滑桿：0 = 關；1–100 對應 -40 dB 到 0 dB
  const sliderToGain = (s) => (s <= 0 ? 0 : Math.pow(10, (-40 + 0.4 * s) / 20));
  const gainToSlider = (g) => (g <= 0 ? 0 : Math.max(1, Math.min(100, Math.round((20 * Math.log10(g) + 40) / 0.4))));
  const gainLabel = (g) => (g <= 0 ? '關 off' : `${(20 * Math.log10(g)).toFixed(1)} dB`);

  // ---------------- 設備情境 ----------------
  const SCENARIOS = [
    {
      id: 'interface', title: '錄音介面，用它的硬體直通監聽', en: 'Audio interface with direct (hardware) monitoring',
      advice: [
        '耳機插在錄音介面上，乾聲由介面直接送到耳機，沒有延遲。',
        'Program 輸出：選錄音介面的第二組輸出（例如 3/4），或任何你耳朵聽不到的播放端點。',
        '想在耳機裡聽到殘響：只開「只送殘響」，乾聲與處理後人聲維持 0。',
      ],
      warn: '已經有硬體直通時，再開軟體的「乾聲」或「處理後人聲」，會和直通的聲音疊在一起，產生梳狀濾波（聲音變空、像在管子裡）和回音感。',
      monitorHint: 'wet',
    },
    {
      id: 'usb_mic_jack', title: 'USB 麥克風本身有耳機孔（直接監聽）', en: 'USB microphone with a headphone jack',
      advice: [
        '耳機插在麥克風上，乾聲由麥克風直接送到耳機，沒有延遲。',
        '注意：Windows 裡的「耳機」播放裝置通常就是這支麥克風的耳機孔，麥克風與耳機是同一個 USB 裝置的輸入與輸出。',
        'Program 輸出：不要選這個耳機端點，選另一個播放端點（例如螢幕的 HDMI）。',
        '想在耳機裡聽到殘響：監聽輸出選這支麥克風的耳機端點，只開「只送殘響」。乾聲走硬體直通，引擎延遲只像殘響的預延遲；可以把殘響的預延遲調短一點。',
      ],
      warn: '已經有硬體直通時，再開軟體的「乾聲」或「處理後人聲」，會和直通的聲音疊在一起，產生梳狀濾波和回音感。',
      monitorHint: 'wet',
    },
    {
      id: 'no_hw_monitor', title: '沒有任何硬體監聽（一般耳機麥克風或沒有耳機孔的 USB 麥克風）', en: 'No hardware monitoring',
      advice: [
        '只能靠軟體監聽：監聽輸出選你的耳機，打開「處理後人聲」，聽到的就是加了效果的自己。',
        '監聽不經過前瞻限幅與降噪，盡量走最短路徑；畫面下方會顯示目前估計的延遲。',
        '延遲大約超過 20 ms 時，唱歌可能會覺得「慢半拍」；可以試著勾「嘗試低延遲」，或改用有直通監聽的設備。',
      ],
      warn: '',
      monitorHint: 'processed',
      suggest: { dry: 0, processed: 0.5, wet: 0 },
    },
    {
      id: 'single_output', title: '只有一個播放裝置', en: 'Only one playback device',
      advice: [
        '目前的做法需要一個「你聽不到、只給 OBS 擷取」的播放端點；只有一個播放裝置時沒有地方可以送 Program。',
        '這一輪沒有評估替代做法。常見的替代是：OBS 的「應用程式音訊擷取」（只抓指定程式的聲音）或第三方虛擬音效線；兩者都還沒在這個 Lab 驗證過，這裡不會替你安裝任何東西。',
        '在這之前，請照原本的方式讓 OBS 直接使用麥克風（OBS 自己的濾鏡）。',
      ],
      warn: '不要把 Program 送到你正在聽的同一個裝置：你會聽到延遲過的自己，OBS 的桌面音訊也會重複擷取。',
      monitorHint: '',
    },
    {
      id: 'multi_output', title: '有多個播放裝置（HDMI、主機板另一個輸出、介面的第二組輸出）', en: 'Several playback devices',
      advice: [
        'Program 輸出選一個「沒人在聽」的端點，OBS 加「音訊輸出擷取」選同一個端點。',
        '你平常聽的耳機維持 Windows 預設輸出，伴奏照舊從那裡走、由 OBS 的桌面音訊擷取。',
        '那個端點如果接著喇叭（例如螢幕喇叭），請用螢幕或喇叭本身的按鈕把它關成無聲，不要用 Windows 的靜音（有些驅動會讓擷取也變成無聲，請用測試工具實測）。',
      ],
      warn: '端點的喇叭如果有聲音，麥克風會收到自己被放出來的聲音，造成回授。',
      monitorHint: '',
    },
  ];

  function renderScenarios() {
    const box = $('scenarios');
    box.textContent = '';
    const cur = currentScenario();
    for (const s of SCENARIOS) {
      const b = el('button', { class: `scenario${cur && cur.id === s.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(!!cur && cur.id === s.id), 'data-scenario': s.id,
        onclick: () => chooseScenario(s.id) }, s.title, el('span', { class: 'en', text: s.en }));
      box.append(b);
    }
    renderAdvice();
  }
  function currentScenario() {
    const ui = state.snap && state.snap.settings && state.snap.settings.ui;
    return ui && SCENARIOS.find((s) => s.id === ui.scenario);
  }
  async function chooseScenario(id) {
    const ui = Object.assign({}, (state.snap && state.snap.settings && state.snap.settings.ui) || {}, { scenario: id });
    await run('set_ui_state', { ui });
    if (state.snap && state.snap.settings) state.snap.settings.ui = ui;
    renderScenarios();
    renderMonitor();
  }
  function renderAdvice() {
    const s = currentScenario();
    const box = $('scenarioAdvice');
    box.textContent = '';
    if (!s) { box.hidden = true; return; }
    box.hidden = false;
    box.append(el('ul', null, ...s.advice.map((a) => el('li', { text: a }))));
    if (s.warn) box.append(el('div', { class: 'warn', text: `注意：${s.warn}` }));
    if (s.suggest) {
      box.append(el('button', { class: 'btn', onclick: () => applySuggest(s.suggest) }, '套用建議監聽音量（仍要你自己按「開始監聽」）'));
    }
  }
  async function applySuggest(m) {
    await run('set_monitor_mix', m, '已套用建議的監聽音量');
    await refresh();
  }

  // ---------------- 狀態橫幅 ----------------
  function renderGate() {
    const st = state.status;
    const gate = $('gate');
    const title = $('gateTitle');
    const sub = $('gateSub');
    const bc = $('btnConfirm'), bm = $('btnMute'), bu = $('btnUnmuteUser');
    bc.hidden = bm.hidden = bu.hidden = true;
    let g = 'stopped';
    if (state.engine !== 'ready') {
      g = 'fault';
      title.textContent = '引擎不在線上 — 沒有聲音送出';
      sub.textContent = '重新連上後仍會靜音，要你再確認一次。';
    } else if (!st) {
      title.textContent = '連線中…';
      sub.textContent = '';
    } else if (st.state === 'fault') {
      g = 'fault';
      const f = st.lastFault || {};
      title.textContent = `故障：已淡出到靜音（${faultText(f.reason)}）`;
      sub.textContent = `${f.detail || ''}。排除原因後按「啟動」，會再次從靜音開始。`;
    } else if (st.state === 'running') {
      if (st.gate.awaitingConfirm) {
        g = 'safety';
        title.textContent = '安全靜音中 — 目前沒有任何聲音送出';
        sub.textContent = '先把 OBS 與耳機音量調小，再按「確認解除靜音」。引擎每次啟動或重啟都會回到這裡。';
        bc.hidden = false;
        const armed = Date.now() < state.armedUntil;
        bc.classList.toggle('armed', armed);
        bc.firstChild.textContent = armed ? '再按一次：現在開始送出聲音' : '確認解除靜音';
      } else if (st.gate.userMuted) {
        g = 'muted';
        title.textContent = '已靜音（你按的）';
        sub.textContent = '沒有聲音送出。';
        bu.hidden = false;
      } else if (st.gate.controlLost) {
        g = 'safety';
        title.textContent = '控制連線中斷 — 已靜音';
        sub.textContent = '';
      } else {
        g = 'live';
        title.textContent = '送出中 — 處理後的人聲正送到 Program 輸出';
        sub.textContent = `${deviceName(st.devices.output, false)}${state.fx && state.fx.chainBypass ? '｜整鏈旁通中（送出的是未處理的聲音）' : ''}`;
        bm.hidden = false;
      }
    } else if (st.state === 'stopping') {
      title.textContent = '停止中…';
      sub.textContent = '';
    } else {
      title.textContent = '已停止 — 沒有聲音送出';
      sub.textContent = '選好裝置後按「啟動」。啟動後會先保持靜音，要你確認才出聲。';
    }
    gate.dataset.gate = g;
  }
  function faultText(r) {
    const map = {
      output_device_lost: 'Program 輸出端點消失（螢幕關機或睡眠？）',
      input_device_lost: '麥克風消失或被拔掉',
      output_stalled: '輸出停擺', input_stalled: '輸入停擺',
      xrun_burst: '短時間內斷音太多次',
    };
    return map[r] || r || '未知';
  }

  // ---------------- 裝置 ----------------
  function deviceName(id, capture) {
    const d = state.devices;
    if (!d || !id) return id || '-';
    const list = capture ? d.inputs : d.outputs;
    const f = (list || []).find((x) => x.id === id);
    return f ? f.name : id;
  }
  function fillSelect(sel, list, value, emptyLabel) {
    const sig = JSON.stringify([(list || []).map((d) => d.id + d.name), value, emptyLabel]);
    if (document.activeElement === sel || sel.dataset.sig === sig) return;  // 使用者正在選：不要重畫
    sel.dataset.sig = sig;
    sel.textContent = '';
    if (emptyLabel) sel.append(el('option', { value: '', text: emptyLabel }));
    for (const d of list || []) sel.append(el('option', { value: d.id, text: `${d.name}${d.isDefault ? '（Windows 預設 default）' : ''}` }));
    sel.value = value || '';
    if (sel.value !== (value || '')) sel.value = '';
  }
  function renderDevices() {
    const st = state.status;
    const d = state.devices || { inputs: [], outputs: [] };
    const running = st && (st.state === 'running' || st.state === 'stopping');
    fillSelect($('selInput'), d.inputs, st && st.devices.input, '（請選擇 choose）');
    fillSelect($('selOutput'), d.outputs, st && st.devices.output, '（請選擇 choose）');
    if (st) $('selChannel').value = String(st.devices.inputChannel);
    for (const id of ['selInput', 'selOutput', 'selChannel']) $(id).disabled = !!running;
    $('btnStart').disabled = !!running || state.engine !== 'ready';
    $('btnStop').disabled = !running;
    const outSel = d.outputs.find((x) => st && x.id === st.devices.output);
    const hint = $('sameDeviceHint');
    const warns = [];
    if (outSel && outSel.isDefault) warns.push('你選的 Program 輸出是 Windows 預設輸出：伴奏也從這裡出來，OBS 的桌面音訊會重複抓到人聲，你也會聽到延遲過的自己。');
    const mon = st && st.monitor && st.monitor.output;
    if (mon && st.devices.output && mon === st.devices.output) warns.push('監聽輸出與 Program 輸出是同一個端點：監聽的聲音會進直播。');
    hint.textContent = warns.join(' ');
    hint.hidden = warns.length === 0;
  }
  async function loadDevices() {
    try {
      state.devices = await api('list_devices');
    } catch (_) { /* 引擎未就緒 */ }
  }
  async function selectDevices() {
    const input = $('selInput').value, output = $('selOutput').value;
    if (!input || !output) return;
    await run('select_devices', { input, output, inputChannel: Number($('selChannel').value) });
    await refresh();
  }

  // ---------------- 音量表 ----------------
  function setMeter(barId, valId, db, grMode) {
    const bar = $(barId);
    let pct;
    if (grMode) pct = Math.min(100, (db / 24) * 100);
    else pct = db <= -60 ? 0 : Math.min(100, ((db + 60) / 60) * 100);
    bar.style.width = `${Math.max(0, pct)}%`;
    if (!grMode) {
      bar.classList.toggle('hot', db > -12 && db <= -3);
      bar.classList.toggle('over', db > -3);
    }
    $(valId).textContent = grMode ? db.toFixed(1) : fmtDb(db);
  }
  function onMeters(m) {
    setMeter('mIn', 'vIn', m.inputPeakDb);
    setMeter('mOut', 'vOut', m.outputPeakDb);
    setMeter('mMon', 'vMon', m.monitorOutputPeakDb == null ? -120 : m.monitorOutputPeakDb);
    setMeter('mLim', 'vLim', m.limiterGainReductionDb || 0, true);
    if (m.inputClipSamples > state.lastClip || m.inputPeakDb > -0.3) state.clipUntil = Date.now() + 2500;
    state.lastClip = m.inputClipSamples;
    $('clipIn').classList.toggle('on', Date.now() < state.clipUntil);
    for (const fx of m.fx || []) {
      const bar = document.querySelector(`[data-gr="${fx.index}"]`);
      if (bar) {
        bar.style.width = `${Math.min(100, (fx.grDb / 24) * 100)}%`;
        const v = document.querySelector(`[data-grv="${fx.index}"]`);
        if (v) v.textContent = `${fx.grDb.toFixed(1)} dB`;
      }
    }
  }

  // ---------------- 效果 ----------------
  const FX_UI = {
    highpass: { name: '高通濾波', en: 'High-pass', params: [['frequencyHz', '頻率 Hz', 20, 300, 1]] },
    denoise: { name: '降噪（實驗）', en: 'Noise reduction', note: '開啟會增加 10.7 ms 延遲；切換時聲音會淡出淡入約 20 ms。長音可能被當成噪音壓掉，唱歌不建議。', params: [['reductionDb', '降噪量 dB', 0, 30, 1]] },
    gate: { name: '噪音門', en: 'Gate / expander', gr: true, params: [['thresholdDb', '門檻 dB', -90, 0, 1], ['rangeDb', '最多壓 dB', -90, 0, 1]] },
    compressor: { name: '壓縮', en: 'Compressor', gr: true, params: [['thresholdDb', '門檻 dB', -60, 0, 0.5], ['ratio', '比例', 1, 20, 0.1], ['makeupDb', '補償 dB', -12, 24, 0.5]] },
    deesser: { name: '齒音抑制', en: 'De-esser', gr: true, params: [['thresholdDb', '門檻 dB', -60, 0, 0.5], ['frequencyHz', '頻率 Hz', 2000, 12000, 50]] },
    eq: { name: '等化', en: 'EQ', params: [['outputGainDb', '輸出 dB', -18, 18, 0.5]], bands: true },
    reverb: { name: '殘響', en: 'Reverb', params: [['mix', '濕度', 0, 1, 0.01], ['decaySec', '長度 秒', 0.2, 10, 0.1], ['preDelayMs', '預延遲 ms', 0, 250, 1], ['sizeMs', '房間大小 ms', 10, 200, 1], ['modulation', '調變', 0, 50, 0.5]] },
    doubler: { name: '加倍', en: 'Doubler', params: [['mix', '濕度', 0, 1, 0.01], ['depthMs', '範圍 ms', 2, 50, 0.5], ['detuneCents', '音高偏移 cents', 1, 50, 0.5]] },
    saturation: { name: '飽和', en: 'Saturation', note: '固定增加 32 個樣本（約 0.7 ms）延遲；開關時聲音會淡出淡入約 20 ms。監聽路徑不含它。', params: [['driveDb', '推動 dB', -12, 40, 0.5], ['mix', '濕度', 0, 1, 0.01], ['toneHz', '亮度 Hz', 100, 20000, 50]] },
    echo: { name: '延遲回音', en: 'Echo', params: [['timeMs', '間隔 ms', 70, 1800, 5], ['feedback', '回授', 0, 0.95, 0.01], ['mix', '回音量', 0, 1, 0.01], ['toneHz', '音色 Hz', 300, 8000, 50]] },
    limiter: { name: '安全限幅（最後一級）', en: 'Final safety limiter', gr: true, locked: true, note: '永遠開啟、不可旁通；整鏈旁通也不會關掉它。上限最高 -0.5 dB。', params: [['ceilingDb', '上限 dB', -24, -0.5, 0.1], ['releaseMs', '釋放 ms', 1, 1000, 1]] },
  };
  let fxSig = '';
  function renderFx() {
    const fx = state.fx;
    // 拖動滑桿時不重畫（否則會被打斷）；內容沒變也不重畫
    if (state.dragging) return;
    const sig = JSON.stringify([fx, state.snap && state.snap.presets, currentScenario() && currentScenario().id]);
    if (sig === fxSig) return;
    fxSig = sig;
    const presets = (state.snap && state.snap.presets && state.snap.presets.presets) || [];
    const pb = $('presetButtons');
    pb.textContent = '';
    for (const p of presets) {
      const on = fx && (fx.preset === p.id || fx.preset === `factory-${p.id.replace(/_/g, '-')}`);
      pb.append(el('button', { class: `btn${on ? ' on' : ''}`, 'data-preset': p.id, title: p.description,
        onclick: () => run('apply_preset', { preset: p.id }, `已切換：${p.name}`).then(refresh) }, p.name));
    }
    if (fx && fx.modified) pb.append(el('span', { class: 'dim', text: '（已修改，會自動存檔 modified, autosaved）' }));
    $('chainBypass').checked = !!(fx && fx.chainBypass);
    if (fx && fx.programLatency) $('fxLatency').textContent = `效果鏈＋限幅延遲 ${fx.programLatency.totalMs} ms`;
    const box = $('effects');
    box.textContent = '';
    if (!fx) return;
    for (const e of fx.effects) {
      if (e.role === 'unused_limiter') continue;
      const ui = FX_UI[e.type] || { name: e.type, params: [] };
      const card = el('div', { class: `fx${e.enabled ? '' : ' off'}`, 'data-fx': e.type });
      const head = el('div', { class: 'fx-head' }, el('span', { class: 'fx-name' }, ui.name, el('span', { class: 'en', text: ui.en || '' })));
      if (ui.locked || !e.bypassable) head.append(el('span', { class: 'lock', text: '不可旁通 always on' }));
      else {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = e.enabled;
        cb.addEventListener('change', () => run('set_effect_enabled', { index: e.index, enabled: cb.checked }).then(refresh));
        head.append(el('label', { class: 'toggle' }, cb, '開 on'));
      }
      card.append(head);
      if (ui.note) card.append(el('div', { class: 'fx-note', text: ui.note }));
      if (e.type === 'reverb' && currentScenario() && currentScenario().monitorHint === 'wet')
        card.append(el('div', { class: 'fx-note', text: '你選的設備有硬體直通：只送殘響到耳機時，建議把預延遲調短（例如 0–10 ms），因為引擎的延遲已經像一段預延遲。' }));
      for (const [key, label, min, max, step] of ui.params) card.append(paramSlider(e, key, label, min, max, step));
      if (ui.bands && Array.isArray(e.params.bands)) {
        e.params.bands.forEach((b, i) => {
          if (!b.enabled) return;
          card.append(slider(`${Math.round(b.frequencyHz)} Hz`, -18, 18, 0.5, b.gainDb, (v) => {
            const bands = e.params.bands.map((x, j) => (j === i ? Object.assign({}, x, { gainDb: v }) : x));
            e.params.bands = bands;
            return { bands };
          }, e.index, `band${i}`, ' dB'));
        });
      }
      if (ui.gr) {
        card.append(el('div', { class: 'meter-row' }, el('span', { class: 'mlabel', text: '衰減 GR' }),
          el('div', { class: 'meter gr' }, el('div', { class: 'bar', 'data-gr': String(e.index) })),
          el('span', { class: 'mval', 'data-grv': String(e.index), text: '0.0 dB' })));
      }
      box.append(card);
    }
  }
  function paramSlider(e, key, label, min, max, step) {
    const v = e.params[key];
    return slider(label, min, max, step, typeof v === 'number' ? v : min, (val) => ({ [key]: val }), e.index, key, '');
  }
  function slider(label, min, max, step, value, toParams, index, key, unit) {
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'data-param': `${index}:${key}` });
    input.value = String(value);
    const out = el('span', { class: 'mval', text: `${Number(value).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0)}${unit}` });
    const send = () => {
      const val = Number(input.value);
      api('set_effect', { index, params: toParams(val) }).catch((err) => toast(err.message, true));
    };
    input.addEventListener('input', () => {
      out.textContent = `${Number(input.value).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0)}${unit}`;
      const k = `${index}:${key}`;
      if (!state.sliderTimers[k]) state.sliderTimers[k] = setTimeout(() => { state.sliderTimers[k] = null; send(); }, 80);
    });
    input.addEventListener('change', send);
    return el('label', { class: 'field inline' }, label, input, out);
  }

  // ---------------- 監聽 ----------------
  function renderMonitor() {
    const st = state.status;
    const m = st && st.monitor;
    const d = state.devices || { outputs: [] };
    const avail = m && m.available;
    $('panelMonitor').hidden = false;
    fillSelect($('selMonitor'), d.outputs, m && m.output, '（不使用 none）');
    const monRunning = m && (m.state === 'running' || m.state === 'stopping');
    $('selMonitor').disabled = !avail || !!monRunning;
    $('monLowLatency').checked = !!(m && m.lowLatencyRequested);
    $('monLowLatency').disabled = !avail || !!monRunning;
    $('btnMonStart').disabled = !avail || !!monRunning || !(st && st.state === 'running') || !(m && m.output);
    $('btnMonStop').disabled = !monRunning;
    const stateText = { running: m && m.silent ? '執行中（目前靜音：跟著 Program）' : '執行中', stopped: '未開啟', fault: '故障（只影響監聽，Program 照常）', stopping: '停止中' };
    $('monState').textContent = !avail ? '這個引擎沒有監聽功能' : (stateText[m.state] || m.state);
    if (m && m.mix && !document.activeElement.matches('#monMix input')) {
      $('mixDry').value = gainToSlider(m.mix.dry); $('vMixDry').textContent = gainLabel(m.mix.dry);
      $('mixProc').value = gainToSlider(m.mix.processed); $('vMixProc').textContent = gainLabel(m.mix.processed);
      $('mixWet').value = gainToSlider(m.mix.wet); $('vMixWet').textContent = gainLabel(m.mix.wet);
    }
    // 依設備情境給警告
    const s = currentScenario();
    const warns = [];
    const hw = s && (s.id === 'interface' || s.id === 'usb_mic_jack');
    if (hw && m && (m.mix.dry > 0 || m.mix.processed > 0)) warns.push('你的設備有硬體直通：同時開軟體的乾聲／處理後人聲會和直通疊在一起，產生梳狀濾波與回音感。通常只開「只送殘響」。');
    if (m && m.output && st && m.output === st.devices.output) warns.push('監聽輸出與 Program 輸出是同一個端點，監聽的聲音會進直播。');
    const fx = state.fx;
    const rv = fx && fx.effects.find((e) => e.type === 'reverb');
    if (m && m.mix.wet > 0 && rv && !rv.enabled) warns.push('目前的效果鏈殘響是關的，「只送殘響」不會有聲音。');
    $('monWarn').textContent = warns.join(' ');
    const intro = hw ? '你的設備有硬體直通，建議只用「只送殘響」。三個音量預設都是 0。' :
      (s && s.id === 'no_hw_monitor' ? '你沒有硬體監聽：開「處理後人聲」就能聽到加了效果的自己，注意下面的延遲。三個音量預設都是 0。' : '三個音量預設都是 0（關閉）。只在你需要時才打開。');
    $('monitorIntro').textContent = intro;
    // 延遲
    const box = $('monLatency');
    box.textContent = '';
    if (m && m.state === 'running') {
      const l = m.latency;
      const kv = [
        ['估計延遲（耳機）', `${l.totalEstimateMs} ms`],
        ['  引擎內部（量到）', `${l.bufferMs} ms`],
        ['  裝置緩衝（推論）', `${l.deviceEstimateMs} ms`],
        ['週期 in / out', `${m.inputStream ? m.inputStream.periodMs : '-'} / ${m.outputStream ? m.outputStream.periodMs : '-'} ms`],
        ['低延遲', m.outputStream ? (m.outputStream.lowLatencyActive ? '已生效' : (m.outputStream.lowLatencyRequested ? '驅動沒有給小週期（照實顯示）' : '未要求')) : '-'],
        ['模式', m.directMode ? '直接模式（同一個時鐘）' : '重採樣（不同時鐘，已補償）'],
        ['斷音', `${m.xruns.underruns + m.xruns.overflows}`],
      ];
      for (const [k, v] of kv) box.append(el('span', { class: 'k', text: k }), el('span', { class: 'v', text: v }));
      box.append(el('span', { class: 'k', text: '說明' }), el('span', { class: 'v', text: '不含耳機本身與驅動內部看不到的緩衝；只送殘響時，這段延遲等同殘響的預延遲。' }));
    }
  }
  function sendMix() {
    const mix = { dry: sliderToGain(Number($('mixDry').value)), processed: sliderToGain(Number($('mixProc').value)), wet: sliderToGain(Number($('mixWet').value)) };
    $('vMixDry').textContent = gainLabel(mix.dry);
    $('vMixProc').textContent = gainLabel(mix.processed);
    $('vMixWet').textContent = gainLabel(mix.wet);
    api('set_monitor_mix', mix).then(() => renderMonitorLater()).catch((err) => toast(err.message, true));
  }
  let monTimer = null;
  function renderMonitorLater() { clearTimeout(monTimer); monTimer = setTimeout(refresh, 300); }

  // ---------------- 健康 ----------------
  function renderHealth() {
    const h = state.health;
    const st = state.status;
    const box = $('healthKv');
    box.textContent = '';
    const rows = [];
    rows.push(['引擎', `${state.engine}${state.snap && state.snap.engine.restarts ? `（自動重啟 ${state.snap.engine.restarts} 次）` : ''}`, state.engine === 'ready' ? 'good' : 'bad']);
    if (st) {
      rows.push(['狀態', `${st.state}  generation ${st.generation}`]);
      if (st.lastFault) rows.push(['最後一次故障', `${faultText(st.lastFault.reason)} — ${st.lastFault.detail}`, 'bad']);
      if (st.devices.inputStream) rows.push(['麥克風串流', `${st.devices.inputStream.sampleRate} Hz ${st.devices.inputStream.channels} ch，週期 ${st.devices.inputStream.periodMs} ms`]);
      if (st.devices.outputStream) rows.push(['Program 串流', `${st.devices.outputStream.sampleRate} Hz ${st.devices.outputStream.channels} ch，週期 ${st.devices.outputStream.periodMs} ms`]);
    }
    if (h) {
      const x = h.xruns;
      rows.push(['斷音次數', `${x.total}（underrun ${x.underruns}、overflow ${x.overflows}、resync ${x.resyncDrops}）`, x.total ? 'bad' : 'good']);
      rows.push(['Program 延遲', `${h.programLatency.totalEstimateMs} ms（引擎 ${h.latency.processingMs} 量到＋裝置 ${h.latency.deviceEstimateMs} 推論）`]);
      rows.push(['OBS 伴奏同步位移建議', `${Math.round(h.programLatency.totalEstimateMs)} ms（推論，用拍手測試確認）`]);
      rows.push(['漂移補償', `${h.drift.estimatePpm} ppm${h.drift.saturated ? '（已到上限）' : ''}，${h.drift.inputRate} → ${h.drift.outputRate} Hz`]);
      const cb = h.callbacks.playback;
      rows.push(['輸出回呼耗時', `p99 ${cb.p99Us} µs / 週期 ${cb.periodUs} µs`]);
    }
    for (const [k, v, cls] of rows) box.append(el('span', { class: 'k', text: k }), el('span', { class: `v ${cls || ''}`, text: v }));
    const s = state.snap && state.snap.status && state.snap.status.settings;
    $('settingsInfo').textContent = s ? `設定檔：${s.path}${s.unsaved ? '（有未存的變更，1 秒後自動存）' : ''}${s.lastError ? `｜存檔失敗：${s.lastError}` : ''}` : '';
  }

  function renderLog() {
    const evs = (state.snap && state.snap.events) || [];
    const ol = $('eventLog');
    ol.textContent = '';
    for (const e of evs.slice(-40).reverse()) {
      const txt = `${e.t.slice(11, 19)}  ${e.kind}  ${e.event || ''} ${e.reason || ''} ${e.detail || ''}`;
      ol.append(el('li', { class: e.kind === 'fault' || e.event === 'fault' || e.event === 'monitor_fault' ? 'fault' : '', text: txt }));
    }
  }

  function renderEngine() {
    const pill = $('enginePill');
    pill.dataset.state = state.engine;
    const names = { starting: '引擎啟動中', ready: '引擎正常', restarting: '引擎重新啟動中', down: '引擎已停止', missing: '找不到引擎' };
    pill.textContent = names[state.engine] || state.engine;
    const down = $('engineDown');
    down.hidden = state.engine === 'ready' || state.engine === 'starting';
    $('engineDownTitle').textContent = state.engine === 'missing' ? '找不到引擎執行檔' : state.engine === 'restarting' ? '引擎沒有回應或當掉了，正在重新啟動' : '引擎已停止';
    $('engineDownDetail').textContent = state.engine === 'missing'
      ? `請把 elitesand-vocal-engine.exe 放到 native/audio-engine/bin/，或用 --engine 指定路徑。（${(state.snap && state.snap.engine.detail) || ''}）`
      : ((state.snap && state.snap.engine.detail) || '');
    $('btnEngineRestart').hidden = !(state.engine === 'down');
  }

  function renderAll() {
    renderEngine();
    renderGate();
    renderDevices();
    renderFx();
    renderMonitor();
    renderHealth();
    renderLog();
    renderScenarios();
    $('inGain').value = String((state.status && state.status.fx && state.status.fx.inputGainDb) || 0);
    $('vInGain').textContent = `${Number($('inGain').value).toFixed(1)} dB`;
  }

  async function refresh() {
    try {
      const r = await fetch('/api/snapshot', { headers: { 'X-Lab-Token': TOKEN } });
      const snap = await r.json();
      state.snap = snap;
      state.engine = snap.engine.state;
      state.status = snap.status || null;
      state.fx = snap.fx || null;
      if (state.engine === 'ready' && !state.devices) await loadDevices();
      renderAll();
    } catch (_) {
      state.engine = 'down';
      renderEngine();
    }
  }
  let refreshTimer = null;
  function refreshSoon() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 150); }
  let profTimer = null, autoTimer = null;
  function loadProfilesSoon() { clearTimeout(profTimer); profTimer = setTimeout(() => loadProfiles(), 200); }
  function loadAutomationSoon() { clearTimeout(autoTimer); autoTimer = setTimeout(() => loadAutomation(), 120); }


  // ---------------- 設定檔 ----------------
  const prof = { snap: null, selected: null, history: [] };
  async function profApi(body) {
    const r = await fetch('/api/profiles/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': TOKEN }, body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!j.ok) {
      const e = new Error((j.error && j.error.message) || 'error');
      e.code = j.error && j.error.code;
      throw e;
    }
    return j.result;
  }
  async function profRun(body, okText) {
    try {
      const r = await profApi(body);
      if (okText) toast(okText);
      await loadProfiles();
      return r;
    } catch (err) {
      toast(err.message, true);
      await loadProfiles();
      throw err;
    }
  }
  async function loadProfiles() {
    try {
      const r = await fetch('/api/profiles', { headers: { 'X-Lab-Token': TOKEN } });
      prof.snap = await r.json();
    } catch (_) { return; }
    if (!prof.selected || !prof.snap.list.some((p) => p.id === prof.selected)) prof.selected = prof.snap.active || 'factory-speech';
    renderProfiles();
    await loadHistory();
  }
  async function loadHistory() {
    const sel = $('selProfHistory');
    sel.textContent = '';
    const p = prof.snap && prof.snap.list.find((x) => x.id === prof.selected);
    if (!p || p.readOnly) { sel.append(el('option', { value: '', text: '（出廠設定檔沒有歷史）' })); return; }
    try { prof.history = await profApi({ op: 'history', id: p.id }); } catch (_) { prof.history = []; }
    if (!prof.history.length) sel.append(el('option', { value: '', text: '（還沒有修改過）' }));
    for (const h of prof.history) sel.append(el('option', { value: h.version, text: `${h.savedAt.replace('T', ' ').slice(0, 19)}${h.deleted ? '（刪除前）' : ''}` }));
  }
  function renderProfiles() {
    const s = prof.snap;
    if (!s) return;
    const box = $('profileList');
    box.textContent = '';
    for (const p of s.list) {
      const b = el('button', {
        class: `profile${p.id === prof.selected ? ' selected' : ''}${p.id === s.active ? ' active' : ''}`,
        role: 'listitem', 'data-profile': p.id, title: p.description || '',
        onclick: () => { prof.selected = p.id; renderProfiles(); loadHistory(); },
      }, p.name, p.readOnly ? el('span', { class: 'tag', text: '出廠' }) : null, p.id === s.active ? el('span', { class: 'tag', text: '使用中' }) : null);
      box.append(b);
    }
    const sel = s.list.find((p) => p.id === prof.selected);
    const ro = !sel || sel.readOnly;
    for (const id of ['btnProfSave', 'btnProfRename', 'btnProfDelete', 'btnProfRestore']) $(id).disabled = ro;
    $('btnProfBroken').hidden = !(state.snap && state.snap.lab && state.snap.lab.sim);
    const lines = [];
    lines.push(`使用中 / active：${(s.list.find((p) => p.id === s.active) || { name: '（無）' }).name}`);
    if (s.lastGood) lines.push(`最後良好 / last good：${(s.list.find((p) => p.id === s.lastGood) || { name: s.lastGood }).name}（${(s.lastGoodAt || '').replace('T', ' ').slice(0, 19)}）`);
    if (s.last && s.last.ok === false) lines.push(s.last.recoveredTo ? `上一次套用失敗，已自動回到「${s.last.name}」` : '上一次套用失敗，而且回退也失敗：請檢查引擎');
    if (s.overrides && s.overrides.length) lines.push(`自動化臨時變化：${s.overrides.join('、')}`);
    if (s.problems && s.problems.length) lines.push(`讀檔時發現 ${s.problems.length} 個壞檔，已隔離保留（*.corrupt-*）`);
    lines.push(`存放位置 / folder：${s.dir}`);
    $('profStatus').textContent = lines.join('　');
    // 自動切換的下拉選單也用同一份清單
    for (const id of ['autoSongProfile', 'autoManual']) {
      const dd = $(id);
      const cur = dd.value;
      dd.textContent = '';
      dd.append(el('option', { value: '', text: id === 'autoManual' ? '（選一個）' : '（用預設的唱歌設定檔）' }));
      for (const p of s.list) dd.append(el('option', { value: p.id, text: p.name }));
      dd.value = cur;
    }
  }
  function nameInput() { return $('profName').value.trim(); }
  $('btnProfApply').addEventListener('click', () => profRun({ op: 'apply', id: prof.selected }, '已套用').then(refresh).catch(() => refresh()));
  $('btnProfDup').addEventListener('click', async () => {
    const r = await profRun({ op: 'duplicate', id: prof.selected, name: nameInput() || undefined }, '已複製');
    prof.selected = r.id;
    $('profName').value = '';
    renderProfiles();
    loadHistory();
  });
  $('btnProfRename').addEventListener('click', () => {
    if (!nameInput()) { toast('先在「新名稱」輸入名字', true); return; }
    profRun({ op: 'rename', id: prof.selected, name: nameInput() }, '已改名').then(() => { $('profName').value = ''; });
  });
  $('btnProfDelete').addEventListener('click', () => profRun({ op: 'remove', id: prof.selected }, '已刪除（歷史裡還留著一份，可以還原）'));
  $('btnProfSave').addEventListener('click', () => profRun({ op: 'saveFromEngine', id: prof.selected }, '目前的調整已存進這個設定檔（舊版留在歷史）'));
  $('btnProfSaveNew').addEventListener('click', async () => {
    const r = await profRun({ op: 'saveFromEngine', name: nameInput() || undefined }, '已存成新的設定檔');
    prof.selected = r.profile.id;
    $('profName').value = '';
    renderProfiles();
  });
  $('btnProfExport').addEventListener('click', async () => {
    const r = await profApi({ op: 'export', id: prof.selected });
    const blob = new Blob([r.text], { type: 'application/json;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: r.filename });
    document.body.append(a);
    a.click();
    a.remove();
    toast('已匯出');
  });
  $('profImportFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 256 * 1024) { toast('檔案太大（上限 256 KiB）', true); return; }
    const text = await f.text();
    const r = await profRun({ op: 'import', text }, '已匯入成新的設定檔');
    prof.selected = r.profile.id;
    if (r.warnings && r.warnings.length) toast(`已匯入，但有 ${r.warnings.length} 個數值被夾到範圍內：${r.warnings[0]}`);
    renderProfiles();
  });
  $('btnProfRestore').addEventListener('click', () => {
    const v = $('selProfHistory').value;
    if (!v) { toast('沒有可以還原的版本', true); return; }
    profRun({ op: 'restore', id: prof.selected, version: v }, '已還原這個版本（目前的內容留在歷史）');
  });
  $('btnProfFactory').addEventListener('click', () => {
    if (!window.confirm('還原出廠設定：使用中的設定檔改回出廠「講話」。你自己的設定檔不會被刪除。要繼續嗎？')) return;
    profRun({ op: 'resetFactory' }, '已還原出廠設定').then(refresh);
  });
  $('btnProfBroken').addEventListener('click', async () => {
    const r = await profRun({ op: 'applyBroken' });
    toast(r.rolledBack ? `示範：引擎拒絕了壞掉的設定檔，已自動回到上一個（${r.rollback && r.rollback.to}）` : '沒有回退？', !r.rolledBack);
    refresh();
  });

  // ---------------- 自動切換（模擬事件） ----------------
  const RULE_NAMES = {
    'song-profile': '歌曲開始套用歌曲的設定檔', 'song-end-talk': '歌曲結束等殘響收尾再切回講話',
    'chorus-reverb': '副歌殘響加一點', 'phrase-tail': '句尾保留殘響尾巴', 'idle-gate': '不唱時收緊噪音門',
  };
  async function autoApi(body) {
    const r = await fetch('/api/automation', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-Token': TOKEN }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.ok) throw new Error((j.error && j.error.message) || 'error');
    renderAutomation(j.result);
    return j.result;
  }
  let autoSig = '';
  function renderAutomation(a) {
    if (!a) return;
    const sig = JSON.stringify(a.config);
    if (sig !== autoSig) {
      autoSig = sig;
      $('autoEnabled').checked = !!a.config.enabled;
      const box = $('autoRules');
      box.textContent = '';
      for (const [id, r] of Object.entries(a.config.rules)) {
        const cb = el('input', { type: 'checkbox', 'data-rule': id });
        cb.checked = !!r.enabled;
        cb.addEventListener('change', () => autoApi({ op: 'config', config: { rules: { ...a.config.rules, [id]: { ...a.config.rules[id], enabled: cb.checked } } } }).catch((e) => toast(e.message, true)));
        box.append(el('label', { class: 'toggle' }, cb, RULE_NAMES[id] || id));
      }
      const song = $('autoSong').value.trim();
      $('autoSongProfile').value = a.config.songProfiles[song] || '';
    }
    const st = a.state;
    const pname = (id) => { const p = prof.snap && prof.snap.list.find((x) => x.id === id); return p ? p.name : (id || '—'); };
    $('autoState').textContent = `歌曲 ${st.song || '—'}　段落 ${st.section || '—'}　${st.singing ? '正在唱' : '沒在唱'}　設定檔 ${pname(st.profile)}　${st.manual ? `手動：${pname(st.manual)}` : '自動'}　臨時變化 ${st.overrides.length ? st.overrides.join('、') : '無'}`;
    const log = $('autoLog');
    log.textContent = '';
    for (const e of a.log.slice(-40).reverse()) {
      if (e.kind === 'event') continue;
      const when = e.t > 1e11 ? new Date(e.t).toLocaleTimeString() : `${(e.t / 1000).toFixed(1)} s`;
      log.append(el('li', { 'data-kind': e.kind }, `${when}  ${e.detail}`));
    }
  }
  function sendEvent(ev) { return autoApi({ op: 'event', event: ev }).catch((e) => toast(e.message, true)); }
  for (const b of document.querySelectorAll('#panelAutomation [data-ev]')) {
    b.addEventListener('click', () => {
      const t = b.getAttribute('data-ev');
      if (t === 'song_start') return sendEvent({ type: 'song_start', songId: $('autoSong').value.trim() || 'demo-song-1' });
      if (t === 'section') return sendEvent({ type: 'section', name: b.getAttribute('data-name') });
      if (t === 'singing') return sendEvent({ type: 'singing', active: b.getAttribute('data-active') === 'true' });
      if (t === 'manual-off') return sendEvent({ type: 'manual', profileId: null });
      return sendEvent({ type: t });
    });
  }
  $('autoManual').addEventListener('change', () => { if ($('autoManual').value) sendEvent({ type: 'manual', profileId: $('autoManual').value }); });
  $('autoEnabled').addEventListener('change', () => autoApi({ op: 'config', config: { enabled: $('autoEnabled').checked } }));
  $('autoSongProfile').addEventListener('change', () => autoApi({ op: 'songProfile', songId: $('autoSong').value.trim() || 'demo-song-1', profileId: $('autoSongProfile').value || null }).then(() => toast('這首歌的設定檔已記住')));
  $('btnAutoDemo').addEventListener('click', async () => {
    // 一首歌：開始 → 主歌（唱）→ 換氣 → 副歌 → 停一下 → 結束
    const song = $('autoSong').value.trim() || 'demo-song-1';
    const steps = [
      [0, { type: 'song_start', songId: song }], [300, { type: 'section', name: 'verse' }], [200, { type: 'singing', active: true }],
      [2500, { type: 'singing', active: false }], [600, { type: 'singing', active: true }], [1500, { type: 'section', name: 'chorus' }],
      [3000, { type: 'singing', active: false }], [2500, { type: 'singing', active: true }], [1500, { type: 'section', name: 'outro' }],
      [1500, { type: 'singing', active: false }], [800, { type: 'song_end' }],
    ];
    toast('示範序列開始（約 15 秒）');
    for (const [wait, ev] of steps) {
      await new Promise((r) => setTimeout(r, wait));
      await sendEvent(ev);
    }
  });
  async function loadAutomation() { try { await autoApi({ op: 'snapshot' }); } catch (_) { /* 引擎還沒好 */ } }

  // ---------------- 事件 ----------------
  function connectEvents() {
    const es = new EventSource(`/api/events?token=${encodeURIComponent(TOKEN)}`);
    es.addEventListener('meters', (e) => onMeters(JSON.parse(e.data)));
    es.addEventListener('health', (e) => { state.health = JSON.parse(e.data); renderHealth(); });
    es.addEventListener('engine', (e) => {
      const d = JSON.parse(e.data);
      state.engine = d.state;
      if (d.state === 'ready') state.devices = null;
      renderEngine();
      renderGate();
      refreshSoon();
    });
    es.addEventListener('event', () => { refreshSoon(); loadProfilesSoon(); });
    es.addEventListener('automation', () => loadAutomationSoon());
    es.onerror = () => {
      state.engine = 'down';
      renderEngine();
      renderGate();
    };
  }

  // ---------------- 按鈕 ----------------
  $('btnRefresh').addEventListener('click', async () => { await loadDevices(); renderDevices(); renderMonitor(); toast('已重新整理裝置清單'); });
  $('selInput').addEventListener('change', selectDevices);
  $('selOutput').addEventListener('change', selectDevices);
  $('selChannel').addEventListener('change', selectDevices);
  $('btnStart').addEventListener('click', async () => {
    if (!$('selInput').value || !$('selOutput').value) { toast('請先選麥克風與 Program 輸出', true); return; }
    await selectDevices();
    await run('start', {}, '已啟動（安全靜音中）');
    await refresh();
  });
  $('btnStop').addEventListener('click', async () => { await run('stop', {}, '已停止'); setTimeout(refresh, 400); });
  $('btnConfirm').addEventListener('click', async () => {
    if (Date.now() >= state.armedUntil) {
      state.armedUntil = Date.now() + 4000;
      renderGate();
      setTimeout(renderGate, 4100);
      return;
    }
    state.armedUntil = 0;
    // 帶畫面上看到的 generation：如果引擎剛重啟過，舊的確認會被拒絕
    await run('confirm_unmute', { generation: state.status.generation }, '已解除靜音，聲音開始送出');
    await refresh();
  });
  $('btnMute').addEventListener('click', async () => { await run('mute', { muted: true }); await refresh(); });
  $('btnUnmuteUser').addEventListener('click', async () => { await run('mute', { muted: false }); await refresh(); });
  $('chainBypass').addEventListener('change', async (e) => { await run('set_bypass', { target: 'chain', bypass: e.target.checked }); await refresh(); });
  let gainTimer = null;
  $('inGain').addEventListener('input', () => {
    $('vInGain').textContent = `${Number($('inGain').value).toFixed(1)} dB`;
    clearTimeout(gainTimer);
    gainTimer = setTimeout(() => api('set_input_gain', { db: Number($('inGain').value) }).catch((err) => toast(err.message, true)), 60);
  });
  $('selMonitor').addEventListener('change', async () => { await run('select_monitor', { output: $('selMonitor').value, lowLatency: $('monLowLatency').checked }); await refresh(); });
  $('monLowLatency').addEventListener('change', async () => { await run('select_monitor', { output: $('selMonitor').value, lowLatency: $('monLowLatency').checked }); await refresh(); });
  $('btnMonStart').addEventListener('click', async () => { await run('start_monitor', {}, '監聽已開始（音量為 0 時不會有聲音）'); await refresh(); });
  $('btnMonStop').addEventListener('click', async () => { await run('stop_monitor', {}, '監聽已停止'); setTimeout(refresh, 300); });
  for (const id of ['mixDry', 'mixProc', 'mixWet']) {
    let t = null;
    $(id).addEventListener('input', () => { clearTimeout(t); t = setTimeout(sendMix, 60); });
  }
  $('clipIn').addEventListener('click', () => { state.clipUntil = 0; $('clipIn').classList.remove('on'); });
  $('btnReport').addEventListener('click', async () => {
    const r = await fetch('/api/report', { method: 'POST', headers: { 'X-Lab-Token': TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ note: $('reportNote').value }) });
    const text = await r.text();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `vocal-lab-report-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    toast('報告已下載');
  });
  $('btnSave').addEventListener('click', () => run('save_settings', {}, '設定已存檔').then(refresh));
  $('btnEngineRestart').addEventListener('click', async () => {
    await fetch('/api/engine/restart', { method: 'POST', headers: { 'X-Lab-Token': TOKEN } });
    toast('正在重新啟動引擎（會維持靜音）');
  });

  document.addEventListener('pointerdown', (e) => { if (e.target.matches && e.target.matches('#effects input[type="range"]')) state.dragging = true; });
  document.addEventListener('pointerup', () => { if (state.dragging) setTimeout(() => { state.dragging = false; }, 600); });

  connectEvents();
  refresh().then(() => { loadProfiles(); loadAutomation(); });
  setInterval(refresh, 2500);
})();
