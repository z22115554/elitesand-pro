// Keep calibration off the render loop and out of the program canvas.
(() => {
  'use strict';
  const full = document.querySelector('.monitor.program .strip #full');
  if (!full || document.body.dataset.obs === '1') return;

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'calibrateSpout';
  button.className = 'stripBtn';
  button.hidden = true;
  button.textContent = '角色校準';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'spoutCalibration');
  full.before(button);

  const panel = document.createElement('dialog');
  panel.id = 'spoutCalibration';
  panel.setAttribute('aria-labelledby', 'calibrationTitle');
  panel.innerHTML = `
    <div class="heading"><h2 id="calibrationTitle">角色校準</h2>
      <button class="link" data-reset>恢復自動</button><button data-done>完成</button>
    </div>
    <div class="calSource"><span>${window.StageLocale?.isMac ? 'Syphon' : 'Spout2'}</span><span data-status></span></div>
    <label class="calAnchor">對齊基準
      <select aria-label="對齊基準">
        <option value="auto">自動判斷</option>
        <option value="head">頭部中心（半身）</option>
        <option value="feet">腳底中心（全身）</option>
      </select>
    </label>
    <button data-lock></button>
    <div class="calSliders"></div>
    <button id="calibrateEyes" aria-haspopup="dialog" aria-controls="eyePanel">導播雙眼定位</button>
    <p data-hint></p>
    <p class="calNote">以來源左上角為起點，頭腳間距至少 16%。切換來源或尺寸會重設。</p>
    <p role="alert" hidden></p>`;
  document.body.append(panel);

  const find = selector => panel.querySelector(selector);
  const anchor = find('select'), lock = find('[data-lock]'), error = find('[role=alert]');
  const sliders = {};
  for (const [field, name] of [['topV','頭頂'], ['footV','腳底'], ['centerU','中線']]) {
    const row = document.createElement('label');
    row.textContent = name;
    const input = document.createElement('input'), output = document.createElement('output');
    input.type = 'range';
    input.name = field;
    input.setAttribute('aria-label', name);
    input.min = 0;
    input.max = 1000;
    input.step = 1;
    sliders[field] = {input, output};
    row.append(input, output);
    find('.calSliders').append(row);
    input.oninput = () => {
      const value = input.valueAsNumber / 1000;
      update(c => {
        if (!c.locked) return;
        const {topV, footV, centerU} = c;
        return {locked: true, topV, footV, centerU, [field]: value};
      });
    };
  }

  let lastSnapshot;
  function render(c) {
    lastSnapshot = JSON.stringify(c);
    const status = c.locked ? '已鎖定' : c.usingHead ? '依頭部對齊' : '依腳底對齊';
    find('[data-status]').textContent = status;
    anchor.value = c.anchor;
    anchor.disabled = c.locked;
    const hint = find('[data-hint]');
    const details = [];
    if (c.uncertain && !c.locked) details.push('定位不穩，可鎖定後微調。');
    if (c.ignoredCorners) details.push('定位已略過角落圖案，畫面仍保留。');
    hint.hidden = !details.length;
    hint.textContent = details.join('');
    lock.textContent = c.locked ? '解除鎖定' : '鎖定位置並微調';
    lock.setAttribute('aria-pressed', String(c.locked));
    sliders.topV.input.max = Math.max(0, Math.floor(c.footV * 1000 + 1e-6) - 160);
    sliders.footV.input.min = Math.min(1000, Math.ceil(c.topV * 1000 - 1e-6) + 160);
    for (const [field, {input, output}] of Object.entries(sliders)) {
      input.disabled = !c.locked;
      input.value = Math.round(c[field] * 1000);
      output.textContent = (input.valueAsNumber / 10).toFixed(1) + '%';
      input.setAttribute('aria-valuetext', output.textContent);
    }
  }

  let sourceId;
  function read(state = window.PerformerSource?.getState?.()) {
    const api = window.PerformerSource;
    const available = state?.mode === 'spout' && !!state.ready && !!state.calibration &&
      typeof api.setSpoutCalibration === 'function';
    if (button.hidden === available) button.hidden = !available;
    const id = available && [state.sender, state.sourceWidth, state.srcW, state.srcH].join('/');
    if (panel.open && (!available || sourceId !== id)) panel.close();
    sourceId = id;
    return available ? state.calibration : null;
  }

  function update(action) {
    const current = read();
    if (!current || !panel.open) return;
    const options = action(current);
    error.hidden = true;
    try {
      render(options === undefined ? current : window.PerformerSource.setSpoutCalibration(options));
    } catch (err) {
      render(current);
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  button.onclick = () => {
    const c = read();
    if (!c) return;
    error.hidden = true;
    render(c);
    panel.showModal();
  };
  anchor.onchange = () => update(() => ({anchor: anchor.value}));
  lock.onclick = () => update(c => ({locked: !c.locked}));
  find('[data-reset]').onclick = () => update(() => null);
  find('[data-done]').onclick = () => panel.close();

  function refresh() {
    if (document.hidden) return;
    const state = window.PerformerSource?.getState?.();
    const c = read(state);
    window.StagePoints?.prime?.(state);
    if (c && panel.open && JSON.stringify(c) !== lastSnapshot) render(c);
  }
  refresh();
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 500);
})();
