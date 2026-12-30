/* 自訂通知。草稿只傳給自己的預覽舞台；OBS 試播只傳已儲存的模板識別碼。 */
(function () {
  'use strict';
  const open = document.getElementById('alert-design-open');
  const D = window.AlertDesign;
  if (!open || !D) return;
  const t = key => I18n.t(key.includes('.') ? key : 'alertDesign.' + key);
  const eventLabels = { sub: 'alertShow.simSub', resub: 'alertShow.simResub', gift: 'alertShow.simGift', follow: 'alertShow.simFollow', raid: 'alertShow.simRaid', donation: 'donation' };
  const parts = ['faceBox', 'titleBox', 'lineBox'];
  const words = ['titleBox','lineBox','heading','byline','message','amount','openingTitle','openingCount',
    'middleTitle','middleCount','middleName','middleLabel','reaction','cue'];
  let labels = {}, extents = {};
  const images = 'image/png,image/jpeg,image/gif,image/webp';
  const dialog = document.createElement('dialog');
  dialog.id = 'alert-designer';
  dialog.setAttribute('aria-labelledby', 'ad-title');
  dialog.setAttribute('data-i18n-skip', '');
  document.body.appendChild(dialog);
  const el = id => dialog.querySelector('#ad-' + id);
  const native = key => D.pieceKeys.includes(key);
  const finalCaption = key => key === 'accent' && design.tier === 'r4' && design.variant === 0;
  const textPart = key => words.includes(key) || finalCaption(key);
  const catalogBoxes = new Map();
  let visibleBoxes = {}, boxKey = '', defaults = {};
  const sceneKey = () => design.tier + ':' + design.variant;
  const anchors = () => catalogBoxes.get(sceneKey()) || {};
  const point = key => typeof key === 'number' ? design.layers[key] :
    native(key) ? design.pieces[key] || (defaults[key] ||= D.piece(anchors()[key] || {}, design.duration)) : design[key];
  function remember(key) {
    if (native(key) && !design.pieces[key]) design.pieces[key] = point(key);
  }
  function syncScene() {
    if (boxKey === sceneKey()) return;
    boxKey = sceneKey();
    visibleBoxes = {};
    labels = {};
    extents = {};
    defaults = {};
  }
  function discover(m) {
    if (!design || !m.boxes) return;
    const refs = anchors();
    const before = Object.keys(refs).length;
    const at = playhead / design.duration;
    const prev = Object.keys(visibleBoxes).join();
    visibleBoxes = m.boxes;
    Object.assign(labels, m.labels);
    extents = m.extents || {};
    const field = el('prop-text');
    if (field && !point(selected).type && textPart(selected) && field !== document.activeElement) {
      field.value = originalText(selected);
      syncNameOptions(field);
    }
    for (const [key, box] of Object.entries({ ...m.boxes, ...m.references })) {
      if (native(key) && !refs[key]) refs[key] = { at, ...box };
    }
    catalogBoxes.set(sceneKey(), refs);
    if (!drag && (before !== Object.keys(refs).length || prev !== Object.keys(visibleBoxes).join())) renderLayers();
    else if (!drag) bounds();
  }
  const isCard = () => design.variant === 0 && ['sub', 'g1'].includes(design.tier);
  const fleetOrder = ['openingTitle','openingCount','middleTitle','middleName','middleLabel','middleCount',
    'reaction','cue','heading','byline','amount','accent','vehicle','scopeRim','panelRim','rays','glints'];
  const snowOrder = ['heading','byline','amount','flakes','snow','globeSnow','lights','confetti','globe'];
  function entries() {
    if (!design.base.visible) return ['base'];
    const refs = anchors();
    const order = design.tier === 'r4' && design.variant < 2 ? fleetOrder :
      refs.flakes || refs.globeSnow ? snowOrder : [];
    const keys = new Set([...order, ...D.pieceKeys]);
    return [...(isCard() ? parts : []), ...[...keys].filter(k => refs[k] || design.pieces[k]), 'base'];
  }
  let data, catalog, design, itemId, selected, tab, settings;
  let dirty = false, ready = false, playing = false, busy = false, msgId = '', timer, raf;
  let playhead = 1.5, bg = 'grid', customBg = '#38535c', drag, start, warning;
  let allMotion = false;
  const undo = [], redo = [];
  let checkpoint, saved, lastField, lastEdit;
  const sample = { name: 'Mika', months: 6, count: 5, viewers: 23, amount: 'NT$ 500', message: '' };
  const root = '/api/alert-designs';
  const text = (parent, tag, value, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value != null) n.textContent = value;
    parent.appendChild(n);
    return n;
  };
  function button(parent, key, click, primary = false) {
    const b = text(parent, 'button', t(key), 'btn btn-sm' + (primary ? ' btn-primary' : ' btn-ghost'));
    b.type = 'button';
    b.dataset.action = key;
    b.addEventListener('click', click);
    return b;
  }
  function input(parent, type, value, label) {
    const n = text(parent, 'input', null, 'input');
    n.type = type;
    n.value = value;
    n.setAttribute('aria-label', label);
    return n;
  }
  function options(select, choices, value) {
    select.replaceChildren();
    for (const [id, label] of choices) select.add(new Option(label, id));
    select.value = value;
  }
  function row(parent, key) {
    const label = text(parent, 'label', '', 'ad-row');
    text(label, 'span', t(key));
    return label;
  }
  function status(s, error = false) {
    if (!el('status')) return;
    el('status').textContent = s;
    el('status').classList.toggle('ad-error', error);
  }
  function ask(key) {
    return new Promise(resolve => {
      const d = text(dialog, 'dialog', null, 'ad-confirm');
      text(d, 'h3', t(key));
      const r = text(d, 'div', '', 'ad-row');
      button(r, 'common.close', () => d.close());
      button(r, 'common.confirm', () => d.close('yes'), true);
      d.addEventListener('cancel', event => event.stopPropagation());
      d.onclose = () => { d.remove(); resolve(d.returnValue === 'yes'); };
      d.showModal();
    });
  }
  async function request(url, method = 'GET', body, binary) {
    const form = body instanceof FormData;
    const opts = { method, cache: 'no-store', headers: {} };
    if (form) opts.body = body;
    else if (body) {
      opts.body = JSON.stringify(body);
      opts.headers['Content-Type'] = 'application/json';
    }
    const r = await PinAuth.fetchWithPin(root + url, opts);
    if (r.ok && binary) return r.blob();
    const result = await r.json();
    if (!r.ok) throw new Error(result.code || 'ERROR');
    return result;
  }
  async function work(fn) {
    if (busy) return;
    busy = true;
    el('editor').inert = true;
    status(t('working'));
    try { await fn(); }
    catch (err) {
      const key = err.message === 'UPDATE_SERVER' ? 'updateServer' : err.message === 'LIMIT_EXCEEDED' ? 'full' :
        ['BAD_ASSET','BAD_PACKAGE','INVALID_DESIGN','MISSING_ASSET'].includes(err.message) ? 'fileError' : 'error';
      status(t(key), true);
    } finally {
      busy = false;
      el('editor').inert = false;
      if (!design) {
        el('editor').querySelectorAll('input, select, button:not([data-action="common.close"])').forEach(control => { control.disabled = true; });
      }
      el('foot-actions').inert = !design;
    }
  }
  function choose(accept, fn) {
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = accept;
    file.onchange = () => {
      if (!file.files[0] || !dialog.open) return;
      const body = new FormData();
      body.append('file', file.files[0]);
      work(() => fn(body));
    };
    file.click();
  }
  function upload(accept, callback) {
    choose(accept, async body => {
      const file = await request('/asset', 'POST', body);
      data = await request('');
      const ext = file.asset.split('.').pop();
      if (!accept.split(',').some(kind => kind === '.' + ext || kind.endsWith('/' + (ext === 'jpg' ? 'jpeg' : ext)))) {
        throw new Error('BAD_ASSET');
      }
      callback(file);
    });
  }
  function templateName(v) {
    const key = (v.tier[0] === 'd' ? 'donation.v.' : 'alertShow.v.') + v.tier + '.' + v.index;
    const val = t(key);
    const name = val === key ? v.name : val;
    return (['r', 'g', 'd'].includes(v.tier[0]) ? v.tier.toUpperCase() + ' · ' : '') + name;
  }
  function defaultDesign(event, template) {
    const v = template || D.choices(event, catalog)[0];
    return D.normalize({ version: 1, event, variant: v.index, tier: v.tier, duration: v.dur, layers: [] }, catalog);
  }
  function load(item, event = 'sub') {
    allMotion = false;
    itemId = item?.id || '';
    design = item ? D.normalize(item.design, catalog) : defaultDesign(event);
    boxKey = '';
    syncScene();
    playhead = Math.min(design.duration * 0.53, 3);
    selected = initialSelection();
    tab = 'style';
    dirty = false;
    el('name').value = item?.name || (t(eventLabels[design.event]) + ' · ' + templateName(D.choices(design.event, catalog)[0]));
    undo.length = redo.length = 0;
    saved = checkpoint = snapshot();
    lastField = null;
    refresh();
  }
  function loadActive(event) {
    load(data.items.find(i => i.id === data.active[event]), event);
  }
  function initialSelection() {
    if (!design.base.visible && design.layers.length) {
      const index = design.layers.findIndex(l => l.visible && l.type === 'text');
      return index < 0 ? design.layers.length - 1 : index;
    }
    return isCard() && design.lineBox.visible ? 'lineBox' : 'base';
  }
  function showState() {
    el('undo').disabled = !undo.length;
    el('redo').disabled = !redo.length;
    const current = itemId && data.active[design.event] === itemId;
    el('unbind').hidden = !data.active[design.event];
    el('trial').disabled = el('export').disabled = !itemId || dirty;
    el('trial').title = el('export').title = dirty || !itemId ? t('needsSave') : '';
    el('delete').disabled = !itemId;
    el('copy').disabled = !itemId;
    el('badge').textContent = dirty ? t('dirty') : current ? t('active') : '';
    status(t(current ? 'activeEdit' : 'applyHint'));
  }
  function save(apply, copy) {
    const name = el('name').value.trim();
    if (!name) { el('name').focus(); return; }
    if (!design.base.visible && !design.layers.some(l => l.visible) && !design.code.enabled && !design.sound.enabled) {
      status(t('blank'), true);
      return;
    }
    work(async () => {
      const id = copy ? '' : itemId;
      data = await request('', 'POST', {
        ...(id ? { id } : {}), name: copy ? name.slice(0, 73) + ' (2)' : name,
        design: D.normalize(design, catalog), apply,
      });
      itemId = data.item.id;
      design = data.item.design;
      defaults = {};
      el('name').value = data.item.name;
      dirty = false;
      saved = checkpoint = snapshot();
      lastField = null;
      refresh();
      status(t(apply ? 'active' : 'saved') + ' · ' + data.item.name);
    });
  }
  function snapshot() {
    return JSON.stringify({ name: el('name').value, design });
  }
  function stepHistory(from, to) {
    if (!from.length || drag || busy) return;
    to.push(checkpoint);
    checkpoint = from.pop();
    const state = JSON.parse(checkpoint);
    design = state.design;
    el('name').value = state.name;
    defaults = {};
    syncScene();
    if (!listKeys().includes(selected)) selected = 'base';
    playhead = Math.min(playhead, design.duration - 0.001);
    dirty = checkpoint !== saved;
    lastField = null;
    refresh();
  }
  function setDirty() {
    if (drag) { drag.moved = true; return; }
    const next = snapshot();
    if (next === checkpoint) return;
    const field = document.activeElement;
    const now = performance.now();
    if (!field?.matches('input:not([type=checkbox]),textarea') || field !== lastField || now - lastEdit > 750) {
      undo.push(checkpoint);
      if (undo.length > 60) undo.shift();
    }
    lastField = field;
    lastEdit = now;
    redo.length = 0;
    checkpoint = next;
    dirty = next !== saved;
    showState();
  }
  function post(command) {
    if (ready && dialog.open) el('frame').contentWindow.postMessage({ ...command, target: 'alert-show-stage' }, location.origin);
  }
  function testValues() {
    return {
      name: sample.name, n: design.event === 'raid' ? sample.viewers : design.event === 'gift' ? sample.count : 0,
      months: design.event === 'resub' ? sample.months : 0,
      message: ['resub', 'donation'].includes(design.event) ? sample.message : '',
      amountText: design.event === 'donation' ? sample.amount : '',
    };
  }
  function trial() {
    if (!itemId || dirty) return;
    const values = testValues();
    SocketClient.sendWithCallback('overlay-show:test', {
      kind: 'alert', designId: itemId, ...values, count: values.n,
    }, result => {
      if (!dialog.open) return;
      status(t(result?.ok ? 'alertShow.obsTestSent' : result?.code === 'OVERLAY_TEST_HIDDEN' ? 'overlayShow.testHidden' : 'overlayShow.testFailed'), !result?.ok);
    });
  }
  function cancelPreview() {
    clearTimeout(timer);
    timer = null;
    cancelAnimationFrame(raf);
    raf = 0;
    msgId = '';
    playing = false;
  }
  function preview(play = false) {
    cancelPreview();
    if (!design || !dialog.open) return;
    playing = play;
    el('play').textContent = t(play ? 'stop' : 'play');
    el('surface').classList.toggle('is-playing', play);
    if (!ready) return;
    warning = false;
    msgId = 'edit-' + performance.now();
    if (play) { playhead = 0; updateTime(); }
    const lang = I18n.current();
    post({
      type: 'play', id: msgId, lang, tier: design.tier, variant: design.variant, eventType: design.event,
      inspectParts: !play && !catalogBoxes.has(sceneKey()) && design.base.visible,
      titleOverride: design.event === 'follow' ? t('alertShow.followTitle') : '',
      design, ...testValues(), volume: (settings?.alerts?.volume ?? 70) / 100,
      ...(play ? {} : { frameAt: playhead, muted: true }),
    });
  }
  function updateTime() {
    el('seek').max = design.duration;
    el('seek').value = playhead;
    el('clock').textContent = playhead.toFixed(2) + ' / ' + design.duration.toFixed(2) + ' s';
    el('tracks').style.setProperty('--cursor', (playhead / design.duration * 100) + '%');
  }
  function tick(now) {
    if (!playing) return;
    playhead = Math.min(design.duration, Math.max(0, (now - start) / 1000));
    updateTime();
    if (playhead < design.duration) raf = requestAnimationFrame(tick);
  }
  window.addEventListener('message', e => {
    if (!dialog.open || e.origin !== location.origin || e.source !== el('frame').contentWindow || e.data?.source !== 'alert-show-stage') return;
    const m = e.data;
    if (m.type === 'ready') {
      ready = true;
      if (settings?.alerts?.character) post({ type: 'character', character: settings.alerts.character });
      preview();
      return;
    }
    if (!msgId || m.id !== msgId) return;
    if (m.type === 'frame') discover(m);
    if (m.type === 'started' && playing) { start = performance.now(); raf = requestAnimationFrame(tick); }
    if (m.type === 'ended' && playing && m.reason === 'finished') {
      playhead = Math.min(3, design.duration * 0.53);
      if (tab === 'motion') inspector();
      updateTime();
      preview();
    }
    if (m.type === 'error' || m.type === 'design-warning') {
      warning = true;
      status(t(['CSS', 'HTML', 'SCRIPT'].includes(m.error) ? 'codeError' : 'loadError'), true);
    } else if (m.type === 'frame' && !warning && el('status').classList.contains('ad-error')) showState();
  });
  function schedule() {
    if (timer) return;
    cancelPreview();
    timer = setTimeout(() => preview(), 65);
  }
  function renderSelectors() {
    el('event').value = design.event;
    options(el('library'), [['', t('new')], ...data.items.filter(i => i.design.event === design.event)
      .map(i => [i.id, (data.active[design.event] === i.id ? t('current') + ' · ' : '') + i.name])], itemId);
    const presets = D.choices(design.event, catalog);
    options(el('preset'), [['blank', t('newBlank')], ...presets.map(v => [v.tier + ':' + v.index, templateName(v)])],
      !design.base.visible ? 'blank' : design.tier + ':' + design.variant);
    el('duration').value = design.duration;
  }
  function layerLabel(key) {
    const l = point(key);
    if (finalCaption(key)) return t('alertDesign.piece.finalCaption');
    if (design.tier === 'r4' && design.variant < 2 && ['heading','amount','byline'].includes(key)) {
      return t('alertDesign.piece.final' + key);
    }
    const theme = design.variant - (design.tier[0] === 'd' ? 8 : design.tier[0] === 'r' ? 2 : 5);
    if (theme === 2 && key === 'lights') return t('alertDesign.piece.globeLights');
    if (theme === 2 && key === 'confetti') return t('alertDesign.piece.burst');
    if (theme >= 0 && key === 'snow') return t('alertDesign.piece.dots');
    if (native(key)) return t('alertDesign.piece.' + key);
    if (key === 'base') return t('base');
    if (typeof key !== 'number') return t(key);
    return l.type === 'text' ? l.text.slice(0, 32) || t('text') : t(l.type) + ' ' + (key + 1);
  }
  function select(key, jump = true) {
    selected = key;
    allMotion = false;
    if (jump && native(key) && !visibleBoxes[key] && anchors()[key]) {
      const b = design.base;
      seek(b.delay + anchors()[key].at * ((b.end > b.delay ? b.end : design.duration) - b.delay));
    }
    if (tab !== 'motion') tab = 'style';
    renderLayers();
    inspector();
    el('props').scrollTop = 0;
  }
  function listKeys() {
    const custom = [...design.layers.keys()].reverse();
    return [...custom.filter(i => !point(i).behind), ...entries(), ...custom.filter(i => point(i).behind)];
  }
  function renderLayers() {
    const list = el('layers');
    list.replaceChildren();
    for (const key of listKeys()) {
      const l = point(key);
      const r = text(list, 'div', '', 'ad-layer' + (selected === key ? ' chosen' : '') + (parts.includes(key) ? ' ad-part' : ''));
      r.dataset.layer = key;
      if (native(key)) r.classList.add('ad-piece');
      if (native(key) && !visibleBoxes[key]) {
        r.classList.add('ad-inactive');
        const at = anchors()[key]?.at;
        if (at != null) r.title = t('jumpTo') + ' ' + (at * design.duration).toFixed(2) + ' s';
      }
      const name = text(r, 'button', layerLabel(key), 'ad-layer-label');
      name.type = 'button';
      name.title = name.textContent;
      name.onclick = () => select(key);
      if (native(key) && !visibleBoxes[key] && anchors()[key]) {
        text(r, 'small', (anchors()[key].at * design.duration).toFixed(1) + ' s');
      }
      const toggle = text(r, 'button', l.visible ? '−' : '+', 'ad-icon');
      toggle.type = 'button';
      toggle.title = (l.visible ? t('hide') : t('visible')) + ' · ' + name.textContent;
      toggle.setAttribute('aria-label', toggle.title);
      toggle.onclick = () => {
        remember(key);
        l.visible = !l.visible;
        if (!design.base.visible && (parts.includes(selected) || native(selected))) selected = 'base';
        changed(true);
      };
      r.classList.toggle('off', !l.visible);
    }
    const editable = typeof selected === 'number';
    for (const id of ['front','back','clone','remove']) el(id).disabled = !editable;
    if (editable) {
      el('front').disabled = selected >= design.layers.length - 1;
      el('back').disabled = selected <= 0;
    }
    bounds();
    tracks();
  }
  function changed(full = false) {
    syncScene();
    remember(selected);
    setDirty();
    playhead = Math.min(playhead, design.duration - 0.001);
    if (full) { renderSelectors(); renderLayers(); inspector(); }
    else { bounds(); tracks(); }
    schedule();
  }
  function refresh() {
    syncScene();
    renderSelectors();
    renderLayers();
    inspector();
    showState();
    preview();
  }
  function add(l) {
    if (design.layers.length >= 20) return status(t('limit'), true);
    selected = design.layers.push(D.layer(l, design.duration)) - 1;
    tab = 'style';
    changed(true);
    el('props').scrollTop = 0;
  }
  function originalText(key) {
    const name = sample.name;
    if (key === 'lineBox' && design.caption) return design.caption;
    if (key === 'titleBox' && design.title) return design.title;
    if (['amount','middleCount','openingCount'].includes(key)) {
      if (design.event === 'donation') return '{amount}';
      if (design.event === 'raid') return '{viewers}';
      return design.event === 'resub' ? '{months}' : '{count}';
    }
    if (key === 'message') return '{message}';
    if (key === 'middleName') return '{name}';
    if (labels[key]) return name ? labels[key].replace(name, '{name}') : labels[key];
    if (['lineBox','byline'].includes(key)) return design.caption || '{name}';
    return design.title || (design.event === 'follow' ? t('alertShow.followTitle') : t(eventLabels[design.event]));
  }
  function syncNameOptions(field) {
    for (const key of ['accent','nameSize']) {
      const row = el('prop-' + key)?.closest('.ad-row');
      if (row) row.hidden = !field.value.includes('{name}');
    }
  }
  // Until a text control changes, the original painter retains all its lettering and motion.
  function textSettings(key, l) {
    if (l.type === 'text') return l;
    if (l.type || !textPart(key)) return null;
    const card = parts.includes(key);
    const value = D.layer({ type: 'text', text: originalText(key), originalText: !(key === 'lineBox' && design.caption || key === 'titleBox' && design.title),
      size: key === 'lineBox' ? 40 : key === 'titleBox' ? 84 : Math.min(160, Math.round(l.h * 0.72)),
      align: card ? 'left' : 'center', wrap: key === 'message', outline: key === 'lineBox' ? 0 : 5,
      shadow: key === 'lineBox' ? 0 : 6, accent: '#ffffff' });
    for (const prop of Object.keys(l)) delete value[prop];
    return new Proxy(value, {
      set(obj, prop, v) {
        if (!l.type && prop !== 'text') obj.text = originalText(key);
        obj[prop] = v;
        if (!l.type) Object.assign(l, obj);
        l[prop] = v;
        return true;
      },
    });
  }
  function replaceArt(key, file) {
    design.pieces[key] = D.piece({ ...point(key), type: file.kind, asset: file.asset, visible: true }, design.duration);
    tab = 'style';
    changed(true);
  }
  function move(step) {
    const a = design.layers;
    const target = selected + step;
    if (!a[target]) return;
    [a[selected], a[target]] = [a[target], a[selected]];
    selected = target;
    changed(true);
  }

  // Preview coordinates stay independent of monitor DPI and the iframe's responsive size.
  function shownBox(l) {
    const p = D.poseAt(l, playhead, design.duration);
    return p ? { ...l, x: p.x, y: p.y, angle: p.angle, w: l.w * p.scale, h: l.h * p.scale } : { ...l, visible: false };
  }
  function boxOf(key, includeOverflow = true) {
    const box = sceneBox(key);
    const l = point(key);
    const overflow = includeOverflow && l.type === 'text' && !l.autoFit && extents[key];
    if (overflow) {
      const extra = Math.max(0, overflow.w / l.w - 1) * box.w;
      const offset = (l.align === 'left' ? 1 : l.align === 'right' ? -1 : 0) * extra / 2;
      box.x += offset * Math.cos(box.angle * Math.PI / 180);
      box.y += offset * Math.sin(box.angle * Math.PI / 180);
      box.w += extra;
      box.h *= Math.max(1, overflow.h / l.h);
    }
    const group = D.poseAt(design.whole, playhead, design.duration);
    if (!group) return { ...box, visible: false };
    const a = group.angle * Math.PI / 180;
    const x = (box.x - 960) * group.scale, y = (box.y - 540) * group.scale;
    return { ...box, x: 960 + group.x + x * Math.cos(a) - y * Math.sin(a),
      y: 540 + group.y + x * Math.sin(a) + y * Math.cos(a), angle: box.angle + group.angle,
      w: box.w * group.scale, h: box.h * group.scale };
  }
  function sceneBox(key, includeMotion = true) {
    const p = includeMotion ? shownBox(point(key)) : point(key);
    if (!parts.includes(key) && !native(key)) return p;
    const b = shownBox(design.base);
    const ref = p.ref, box = visibleBoxes[key] || ref;
    const scale = !ref && design.tier === 'g1' ? 1.15 : 1;
    const def = ref || defaultDesign(design.event)[key];
    const ox = ref ? (box.x - ref.x) * p.w / ref.w : (scale - 1) * (def.x - 60);
    const oy = ref ? (box.y - ref.y) * p.h / ref.h : (scale - 1) * (def.y - 860);
    const a = p.angle * Math.PI / 180;
    const dx = (p.x + ox * Math.cos(a) - oy * Math.sin(a) - 960) * b.w / 1920;
    const dy = (p.y + oy * Math.cos(a) + ox * Math.sin(a) - 540) * b.h / 1080;
    const r = b.angle * Math.PI / 180;
    return {
      x: b.x + dx * Math.cos(r) - dy * Math.sin(r), y: b.y + dy * Math.cos(r) + dx * Math.sin(r),
      w: p.w * (ref ? box.w / ref.w : scale) * b.w / 1920, h: p.h * (ref ? box.h / ref.h : scale) * b.h / 1080, angle: p.angle + b.angle,
      visible: p.visible && b.visible,
    };
  }
  function bounds() {
    const box = boxOf(selected);
    const border = el('selection');
    border.hidden = !box.visible || (native(selected) && !visibleBoxes[selected]) || selected === 'base' && box.w === 1920 && box.h === 1080 && box.x === 960 && box.y === 540;
    Object.assign(border.style, {
      width: box.w / 19.2 + '%', height: box.h / 10.8 + '%', left: box.x / 19.2 + '%', top: box.y / 10.8 + '%',
      transform: 'translate(-50%,-50%) rotate(' + box.angle + 'deg)',
    });
  }
  function selectedFrame() {
    return tab === 'motion' && !allMotion && point(selected).frames.find(k => k.at === +playhead.toFixed(2));
  }
  function onPointer(event) {
    if (playing || event.button !== 0 || !design) return;
    const r = el('surface').getBoundingClientRect();
    const x = (event.clientX - r.left) * 1920 / r.width, y = (event.clientY - r.top) * 1080 / r.height;
    const sizing = event.target === el('resize');
    if (!sizing) {
      const hits = listKeys().filter(key => {
        if (native(key) && !visibleBoxes[key]) return false;
        const l = point(key);
        if (playhead < l.delay || (l.end > l.delay && playhead >= l.end)) return false;
        const b = boxOf(key);
        const a = -b.angle * Math.PI / 180, dx = x - b.x, dy = y - b.y;
        return b.visible && Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.w / 2 &&
          Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.h / 2;
      });
      const rank = k => typeof k === 'number' ? (point(k).behind ? 3 : 0) : k === 'base' ? 2 : 1;
      hits.sort((k, v) => rank(k) - rank(v) || (rank(k) === 1 ? boxOf(k).w * boxOf(k).h - boxOf(v).w * boxOf(v).h : 0));
      const found = event.altKey ? hits[(hits.indexOf(selected) + 1) % hits.length] :
        (hits.includes(selected) && selected !== 'base' && rank(selected) <= rank(hits[0]) && boxOf(selected).w * boxOf(selected).h <= boxOf(hits[0]).w * boxOf(hits[0]).h * 1.05 ? selected : hits[0]);
      if (found == null) return;
      select(found, false);
    }
    drag = { r, x: event.clientX, y: event.clientY, initial: { ...point(selected) }, sizing };
    const frame = selectedFrame();
    if (frame) {
      drag.frame = frame;
      drag.startFrame = { ...frame };
      const box = boxOf(selected);
      drag.radius = (u, v) => Math.hypot(u - box.x, v - box.y);
      drag.startRadius = Math.max(1, drag.radius(x, y));
    }
    el('surface').focus({ preventScroll: true });
    el('surface').setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  const bound = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)));
  function resizeBox(l, key, value, startBox = l) {
    const w = key === 'w';
    let next = bound(value, 12, w ? 3840 : 2160);
    if (l.lock) {
      const ratio = startBox.w / startBox.h;
      if (w) { next = Math.min(next, 2160 * ratio); l.h = bound(next / ratio, 12, 2160); }
      else { next = Math.min(next, 3840 / ratio); l.w = bound(next * ratio, 12, 3840); }
    }
    l[key] = Math.round(next);
  }
  function onMove(event) {
    if (!drag) return;
    remember(selected);
    const l = point(selected), v = drag.initial;
    const group = D.poseAt(design.whole, playhead, design.duration) || { scale: 1, angle: 0 };
    const angle = -group.angle * Math.PI / 180;
    const mx = (event.clientX - drag.x) * 1920 / drag.r.width / group.scale;
    const my = (event.clientY - drag.y) * 1080 / drag.r.height / group.scale;
    let dx = mx * Math.cos(angle) - my * Math.sin(angle);
    let dy = mx * Math.sin(angle) + my * Math.cos(angle);
    if (parts.includes(selected) || native(selected)) {
      const b = shownBox(design.base), a = -b.angle * Math.PI / 180;
      const x = dx * Math.cos(a) - dy * Math.sin(a);
      dy = (dx * Math.sin(a) + dy * Math.cos(a)) * 1080 / b.h;
      dx = x * 1920 / b.w;
    }
    if (drag.frame) {
      const { frame, startFrame } = drag;
      if (drag.sizing) {
        const x = (event.clientX - drag.r.left) * 1920 / drag.r.width;
        const y = (event.clientY - drag.r.top) * 1080 / drag.r.height;
        frame.zoom = bound(startFrame.zoom * drag.radius(x, y) / drag.startRadius, 1, 400);
      } else {
        frame.dx = bound(startFrame.dx + dx, -1920, 1920);
        frame.dy = bound(startFrame.dy + dy, -1080, 1080);
      }
    } else if (drag.sizing) {
      const a = -l.angle * Math.PI / 180;
      const w = dx * Math.cos(a) - dy * Math.sin(a), h = dx * Math.sin(a) + dy * Math.cos(a);
      resizeBox(l, 'w', v.w + 2 * w, v);
      if (!l.lock) resizeBox(l, 'h', v.h + 2 * h, v);
    } else {
      l.x = bound(v.x + dx, 0, 1920);
      l.y = bound(v.y + dy, 0, 1080);
      const sx = Math.abs(l.x - 960) < 14, sy = Math.abs(l.y - 540) < 14;
      if (sx) l.x = 960;
      if (sy) l.y = 540;
      el('surface').classList.toggle('snapX', sx);
      el('surface').classList.toggle('snapY', sy);
    }
    syncBoxes();
    setDirty();
    bounds();
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      if (!drag || !msgId) return;
      const { x, y, w, h } = point(selected);
      post({ type: 'layout', id: msgId, key: selected, ref: point(selected).ref,
        box: { x, y, w, h, frame: drag.frame }, frameAt: playhead });
    });
  }
  function endDrag() {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (moved) setDirty();
    el('surface').classList.remove('snapX', 'snapY');
    preview();
  }
  function syncBoxes() {
    const frame = selectedFrame();
    for (const key of frame ? ['dx','dy','zoom'] : ['x','y','w','h']) {
      const control = el('prop-' + key);
      if (control) control.value = (frame || point(selected))[key];
    }
  }
  function tracks() {
    const container = el('tracks');
    container.replaceChildren();
    const keys = allMotion || design.whole.frames.length || design.whole.enter !== 'none' || design.whole.exit !== 'none' ? ['whole','base'] : ['base'];
    if (design.base.visible) {
      keys.push(...entries().filter(key => key !== 'base' && (selected === key || point(key).delay || point(key).end ||
        point(key).frames.length || point(key).enter !== 'none' || point(key).exit !== 'none')));
    }
    keys.push(...design.layers.keys(), 'sound');
    keys.forEach(key => {
      const item = point(key);
      const r = text(container, 'div', '', 'ad-track');
      const isAudio = key === 'sound';
      const chooseTrack = () => {
        if (key === 'whole') { tab = 'motion'; allMotion = true; inspector(); tracks(); }
        else if (isAudio) { tab = 'audio'; inspector(); }
        else { tab = 'motion'; select(key); }
      };
      const label = text(r, 'button', isAudio ? t('audio') : layerLabel(key));
      label.type = 'button';
      label.onclick = chooseTrack;
      const lane = text(r, 'div', '', 'ad-lane');
      const bar = text(lane, 'button', '', 'ad-bar');
      bar.type = 'button';
      bar.setAttribute('aria-label', label.textContent);
      bar.classList.toggle('chosen', tab === 'audio' ? isAudio : (tab === 'motion' && allMotion ? key === 'whole' : selected === key));
      bar.classList.toggle('off', isAudio ? !item.enabled : item.visible === false);
      const pct = time => Math.min(100, 100 * time / design.duration) + '%';
      bar.style.left = pct(item.delay);
      bar.style.right = item.end > item.delay ? (100 - parseFloat(pct(item.end))) + '%' : '0';
      bar.title = item.delay + ' s – ' + (item.end || design.duration) + ' s';
      lane.onclick = e => {
        const rect = lane.getBoundingClientRect();
        if (e.target === bar) {
          chooseTrack();
          if (!e.detail) return;
        }
        seek((e.clientX - rect.left) / rect.width * design.duration);
      };
      for (const k of item.frames || []) {
        const dot = text(lane, 'button', '', 'ad-key');
        dot.type = 'button';
        dot.title = label.textContent + ' · ' + k.at.toFixed(2) + ' s';
        dot.setAttribute('aria-label', dot.title);
        dot.style.left = pct(k.at);
        dot.onclick = event => {
          event.stopPropagation();
          chooseTrack();
          seek(k.at);
        };
        dot.onpointerdown = e => {
          if (e.button !== 0 || !e.isPrimary) return;
          const i = item.frames.indexOf(k);
          const min = i ? item.frames[i - 1].at + 0.01 : 0;
          const max = item.frames[i + 1] ? item.frames[i + 1].at - 0.01 : design.duration;
          const width = lane.getBoundingClientRect().width;
          const origin = k.at;
          let at = origin;
          dot.setPointerCapture(e.pointerId);
          dot.onpointermove = move => {
            const dx = move.clientX - e.clientX;
            if (at === origin && Math.abs(dx) < 3) return;
            at = +Math.min(max, Math.max(min, origin + dx / width * design.duration)).toFixed(2);
            dot.style.left = pct(at);
            dot.dataset.time = at.toFixed(2);
          };
          dot.onlostpointercapture = () => {
            dot.onpointermove = null;
            delete dot.dataset.time;
            if (at === origin) return;
            k.at = playhead = at;
            tab = 'motion';
            allMotion = key === 'whole';
            if (!allMotion) selected = key;
            changed(true);
          };
          dot.onpointercancel = () => { at = origin; dot.style.left = pct(at); };
        };
      }
      bar.onpointerdown = e => {
        if (e.button !== 0) return;
        const x = e.clientX, delay = item.delay, stop = item.end;
        const rect = lane.getBoundingClientRect();
        bar.setPointerCapture(e.pointerId);
        let moved = false;
        bar.onpointermove = next => {
          if (Math.abs(next.clientX - x) < 2) return;
          moved = true;
          remember(key);
          const max = design.duration - (stop > delay ? stop - delay : 0.05);
          item.delay = +Math.max(0, Math.min(max, delay + (next.clientX - x) / rect.width * design.duration)).toFixed(2);
          bar.style.left = pct(item.delay);
          if (stop > delay) {
            item.end = +(stop - delay + item.delay).toFixed(2);
            bar.style.right = (100 - parseFloat(pct(item.end))) + '%';
          }
        };
        bar.onlostpointercapture = () => {
          bar.onpointermove = null;
          if (moved) {
            playhead = Math.min(design.duration - 0.01, item.delay + 0.5);
            changed(true);
          }
        };
      };
    });
    updateTime();
  }
  function seek(time) {
    playhead = Math.max(0, Math.min(design.duration - 0.001, time));
    if (tab === 'motion') inspector();
    updateTime();
    preview();
  }
  function scrub(field) {
    field.classList.add('ad-scrub');
    field.title = t('scrub');
    field.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || field.disabled) return;
      const start = Number(field.value), x = e.clientX;
      let moved = false;
      const move = event => {
        const dx = event.clientX - x;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          field.focus({ preventScroll: true });
          field.classList.add('dragging');
          field.setPointerCapture(event.pointerId);
          lastField = null;
        }
        event.preventDefault();
        const step = Number(field.step) || 1;
        const units = Math.round(dx * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1));
        field.value = +Math.min(+field.max, Math.max(+field.min, start + step * units)).toFixed(3);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        window.removeEventListener('blur', stop);
        if (moved) {
          lastField = null;
          field.classList.remove('dragging');
          field.blur();
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
      window.addEventListener('blur', stop);
    });
  }

  function inspector() {
    const pane = el('props');
    const l = point(selected);
    const style = textSettings(selected, l);
    const isPart = parts.includes(selected);
    pane.replaceChildren();
    el('tabs').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.action === tab);
      b.setAttribute('aria-pressed', String(b.dataset.action === tab));
    });
    function heading(key) { text(pane, 'h4', t(key)); }
    function note(key) { text(pane, 'p', t(key), 'ad-note'); }
    function check(obj, key, title = key, full = false) {
      const r = row(pane, title);
      const n = input(r, 'checkbox', '', t(title));
      n.checked = obj[key];
      n.onchange = () => { obj[key] = n.checked; changed(full); };
      return n;
    }
    function num(obj, key, min, max, step = 1, parent = pane, label = t(key), slide = true) {
      const r = text(parent, 'div', '', 'ad-row ad-number');
      const lab = text(r, 'label', label);
      const range = slide && input(r, 'range', obj[key], label);
      const n = input(r, 'number', obj[key], label);
      n.id = 'ad-prop-' + key;
      lab.htmlFor = n.id;
      if (obj !== sample) scrub(n);
      for (const field of [n, range].filter(Boolean)) {
        Object.assign(field, { min, max, step });
        field.oninput = () => {
          if (field.value === '') return;
          const v = Math.max(min, Math.min(max, +field.value));
          if (key === 'w' || key === 'h') { resizeBox(obj, key, v); }
          else obj[key] = v;
          if (field === range) n.value = v;
          else if (range) range.value = v;
          if (key === 'w' || key === 'h') el('prop-' + (key === 'w' ? 'h' : 'w')).value = obj[key === 'w' ? 'h' : 'w'];
          if (obj === sample) schedule(); else changed();
        };
        field.onchange = () => { n.value = obj[key]; };
      }
    }
    function combo(obj, key, values, labels = values.map(t)) {
      const select = text(row(pane, key), 'select', '', 'input');
      select.id = 'ad-prop-' + key;
      options(select, values.map((id, i) => [id, labels[i]]), obj[key]);
      select.onchange = () => { obj[key] = values[select.selectedIndex]; changed(); };
      return select;
    }
    function color(key, obj = l) {
      const n = input(row(pane, key), 'color', obj[key], t(key));
      n.id = 'ad-prop-' + key;
      n.oninput = () => { obj[key] = n.value; changed(); };
    }
    function colorEffects(target, key = target) {
      if (key === target && target.frames.length) {
        button(pane, 'editKeys', () => { tab = 'motion'; allMotion = false; inspector(); tracks(); pane.scrollTop = 0; });
        return;
      }
      const select = combo(key, 'colorFx', D.colorFx);
      select.onchange = () => {
        key.colorFx = select.value;
        if (target === l && style && !l.type && ['rainbow','tint'].includes(key.colorFx)) style.type = 'text';
        changed(true);
      };
      if (key.colorFx === 'tint') color('tone', key);
      if (['cycle','rainbow','pulse'].includes(key.colorFx)) num(target, 'period', 0.5, 12, 0.1);
    }
    function keyControls(target) {
      let at = +playhead.toFixed(2);
      const list = target.frames;
      let current = list.find(k => k.at === at);
      const presets = text(row(pane, 'keyPreset'), 'select', '', 'input');
      presets.id = 'ad-fx-preset';
      options(presets, ['choosePreset','fleetColors','popIn','slideThrough', ...(list.length ? ['clearKeys'] : [])].map(k => [k,t(k)]), 'choosePreset');
      presets.onchange = () => {
        if (presets.value === 'choosePreset') return;
        const nativeRange = design.tier === 'r4' && design.variant < 2 && target === l && {
          openingTitle: design.variant ? [0.55,1.73] : [0.95,2.58], openingCount: [0.8,2.58],
          middleTitle: design.variant ? [3.50,4.14] : [4.01,4.49], middleCount: [1.75,4.14],
          middleLabel: [3.25,4.48], middleName: [3.25,4.48],
          heading: [design.variant ? 4.5 : 5.12,8.6], amount: [design.variant ? 4.6 : 5.24,8.6],
          byline: [design.variant ? 4.65 : 5.4,8.6], accent: design.variant ? null : [5.62,8.6],
        }[selected];
        const scale = design.duration / (design.variant ? 9.4 : 9.6);
        const start = Math.max(target.delay, nativeRange ? nativeRange[0] * scale : 0);
        const end = Math.min(target.end > target.delay ? target.end : design.duration, nativeRange ? nativeRange[1] * scale : design.duration);
        const frame = (fraction, v) => D.keyframe({ at: start + (end - start) * fraction, curve: 'smooth', ...v }, design.duration);
        if (presets.value === 'clearKeys') target.frames = [];
        else if (presets.value === 'fleetColors') {
          if (target === l && style && !l.type) style.type = 'text';
          target.frames = ['#70dfff','#52ef90','#ff5260','#ffe458','#fff098'].map((tone, i) =>
            frame([0,0.24,0.44,0.62,0.78][i], { colorFx: i === 4 ? 'rainbow' : 'tint', tone, curve: 'hold' }));
        } else if (presets.value === 'popIn') {
          target.frames = [frame(0, { zoom: 40, alpha: 0 }), frame(0.16, { zoom: 125 }), frame(0.28, {})];
        } else {
          target.frames = [frame(0, { dx: -420, alpha: 0 }), frame(0.22, {}), frame(0.8, {}), frame(1, { dx: 420, alpha: 0 })];
        }
        if (target.frames.length) playhead = target.frames[1].at;
        changed(true);
      };
      const top = text(pane, 'div', '', 'ad-row ad-key-head');
      text(top, 'strong', t('keyframes'));
      const time = input(top, 'number', at, t('cursor'));
      Object.assign(time, { id: 'ad-at', step: 0.01, min: 0, max: design.duration });
      time.onchange = () => { if (time.value !== '') seek(+time.value); };
      const toggle = button(top, current ? 'deleteFrame' : 'addFrame', () => {
        playhead = at;
        if (current) list.splice(list.indexOf(current), 1);
        else {
          const k = D.keyframe({ ...(D.frameAt(target, at) || target), at }, design.duration);
          if (!list.length && at > 0) list.push({ ...k, at: 0, curve: 'hold' });
          list.push(k);
          list.sort((a,b) => a.at - b.at);
        }
        changed(true);
      });
      toggle.disabled = !current && list.length >= D.maxFrames;
      // A click after typing must reach this button before blur rebuilds the inspector.
      toggle.onpointerdown = e => { if (document.activeElement === time) e.preventDefault(); };
      time.oninput = () => {
        if (!time.value) return;
        at = +Math.min(design.duration, Math.max(0, +time.value)).toFixed(2);
        current = list.find(k => k.at === at);
        toggle.dataset.action = current ? 'deleteFrame' : 'addFrame';
        toggle.textContent = t(toggle.dataset.action);
        toggle.disabled = !current && list.length >= D.maxFrames;
      };
      if (list.length) {
        const keys = text(pane, 'div', '', 'ad-vars ad-key-list');
        for (const k of list) {
          const b = text(keys, 'button', k.at.toFixed(2), 'btn btn-sm btn-ghost');
          b.type = 'button';
          b.classList.toggle('ad-key-current', k === current);
          b.onclick = () => seek(k.at);
        }
      }
      if (!current) {
        note('keyHint');
        if (!list.length) colorEffects(target);
        return;
      }
      combo(current, 'curve', ['linear','smooth','hold']);
      colorEffects(target, current);
      const matrix = text(pane, 'div', '', 'ad-matrix');
      for (const [k, min, max] of [['dx',-1920,1920],['dy',-1080,1080],['zoom',1,400],['turn',-720,720]]) {
        num(current, k, min, max, 1, matrix, t(k), false);
      }
      num(current, 'alpha', 0, 100);
      num(current, 'shift', -720, 720);
    }
    function stringField(obj, key, len, label = key, multi = false, vars = false) {
      const r = text(pane, 'div', '', 'ad-field');
      const lab = text(r, 'label', t(label));
      const n = multi ? text(r, 'textarea', '', 'input') : input(r, 'text', '', t(label));
      n.id = 'ad-prop-' + key;
      n.value = obj[key];
      n.maxLength = len;
      lab.htmlFor = n.id;
      if (vars) {
        const hints = text(r, 'div', '', 'ad-vars');
        hints.setAttribute('aria-label', t('vars'));
        for (const variable of variables()) {
          const b = button(hints, variable, () => {
            const tag = '{' + variable + '}';
            if (n.value.length - n.selectionEnd + n.selectionStart + tag.length > len) return;
            n.setRangeText(tag, n.selectionStart, n.selectionEnd, 'end');
            n.focus();
            n.oninput();
          });
          b.title = '{' + variable + '}';
        }
      }
      n.oninput = () => {
        obj[key] = n.value;
        if (obj === sample) return schedule();
        if (key === 'text') {
          obj.originalText = false;
          syncNameOptions(n);
          renderLayers();
        }
        changed();
      };
      return n;
    }
    function assetControl(obj, key, title, accept, mediaKinds) {
      const r = text(pane, 'div', '', 'ad-media');
      button(r, title, () => upload(accept, file => {
        if (obj === design.sound && !obj.asset) obj.enabled = true;
        obj[key] = file.asset;
        if (key === 'asset' && obj !== design.sound) obj.type = file.kind;
        changed(true);
      }));
      const stock = data.media.filter(m => mediaKinds.includes(m.kind));
      if (stock.length) {
        const select = text(r, 'select', '', 'input');
        select.setAttribute('aria-label', t('media'));
        options(select, [...(obj === l && l.type !== 'text' ? [] : [['', t('original')]]),
          ...stock.map((m, i) => [m.asset, (i + 1) + ' · ' + m.asset.slice(-5).replace(/^.\./, '.') + ' · ' + formatSize(m.bytes)])], obj[key]);
        select.onchange = () => {
          if (obj === design.sound && !obj.asset && select.value) obj.enabled = true;
          obj[key] = select.value;
          if (key === 'asset' && obj !== design.sound) obj.type = stock.find(f => f.asset === obj[key]).kind;
          changed(true);
        };
      }
      const formats = mediaKinds.includes('image') ? 'PNG / JPG / GIF / WebP' + (mediaKinds.includes('video') ? ' / WebM' : '') : accept.replaceAll(',', ' / ');
      text(pane, 'p', formats + (mediaKinds.includes('font') ? ' · 4 MB' : ' · 12 MB'), 'ad-note');
    }
    function variables() {
      return ['name', ...({ sub: [], follow: [], resub: ['months','message'], gift: ['count'], raid: ['viewers'], donation: ['amount','message'] })[design.event]];
    }
    function layout() {
      heading('layout');
      const matrix = text(pane, 'div', '', 'ad-matrix');
      for (const [key, max, label] of [['x',1920,'X'],['y',1080,'Y'],['w',3840,t('width')],['h',2160,t('height')]]) {
        num(l, key, ['w','h'].includes(key) ? 12 : 0, max, 1, matrix, label, false);
      }
      check(l, 'lock');
      button(pane, 'center', () => { l.x = 960; l.y = 540; changed(true); });
      num(l, 'angle', -180, 180);
      num(l, 'opacity', 0, 100);
    }

    function resetPart() {
      if (native(selected)) {
        delete defaults[selected];
        delete design.pieces[selected];
        if (isCard() && (selected === 'plate' || selected === 'rim')) {
          const c = defaultDesign(design.event).card;
          const keys = selected === 'plate' ? ['top','bottom','glow','slant','radius'] : ['edge','highlight','thickness'];
          for (const key of keys) design.card[key] = c[key];
          if (['top','bottom','glow','slant','radius','edge','highlight','thickness'].every(k => design.card[k] === c[k])) {
            design.card.custom = false;
          }
        }
        if (!anchors()[selected]) selected = 'base';
        remember(selected);
      } else if (isPart) {
        design[selected] = defaultDesign(design.event)[selected];
        if (selected === 'faceBox') {
          design.portrait = '';
          Object.assign(design.card, { crop: 'circle', border: 10 });
        } else design[selected === 'titleBox' ? 'title' : 'caption'] = '';
      }
      changed(true);
    }
    function cardOptions() {
      const c = design.card;
      heading('cardStyle');
      check(c, 'custom', 'changeStyle', true);
      if (!c.custom) return;
      for (const key of ['top','bottom','edge','highlight']) color(key, c);
      num(c, 'radius', 0, 92);
      num(c, 'slant', -90, 90);
      num(c, 'thickness', 0, 24);
      num(c, 'glow', 0, 72);
    }
    function pieceOptions() {
      const key = selected;
      const bar = text(pane, 'div', '', 'ad-actions ad-swap');
      if (native(key) && (!l.type || l.type === 'text')) {
        button(bar, 'swapArt', () => upload(images + ',video/webm', f => replaceArt(key, f)));
      }
      if (!style) button(bar, 'swapText', () => {
        const credit = design.event === 'donation' ? '{amount}' : design.event === 'raid' ? '{viewers}' :
          design.event === 'resub' ? '{months}' : design.event === 'gift' ? '{count}' : '{name}';
        const value = { heading: design.title || t(eventLabels[design.event]), byline: design.caption || '{name}',
          amount: credit, message: ['donation','resub'].includes(design.event) ? '{message}' : '{name}' }[key];
        design.pieces[key] = D.piece({ ...l, visible: true, type: 'text', text: value || '{name}',
          size: Math.round(l.h * 0.73), wrap: key === 'message' }, design.duration);
        changed(true);
      });
      if (l.type || style) {
        button(bar, 'detach', () => {
          if (design.layers.length >= 20) return status(t('limit'), true);
          const copy = { ...l, ...style, ...sceneBox(key, false), originalText: false, visible: true };
          if (!l.type && style) copy.text = originalText(key);
          remember(key);
          l.visible = false;
          add(copy);
        }).title = t('detachHint');
      }
    }
    if (tab === 'motion') {
      const scope = text(pane, 'div', '', 'ad-actions ad-motion-mode');
      for (const [id, all] of [['onePart', false], ['whole', true]]) {
        button(scope, id, () => { allMotion = all; inspector(); tracks(); }, allMotion === all);
      }
      if (!allMotion && (isPart || native(selected))) note('timingNote');
      const target = allMotion ? design.whole : l;
      text(pane, 'h4', allMotion ? t('whole') : layerLabel(selected));
      keyControls(target);
      heading('motion');
      num(target, 'delay', 0, design.duration, 0.05);
      num(target, 'end', 0, design.duration, 0.05);
      note('durationHint');
      combo(target, 'enter', D.effects);
      combo(target, 'exit', D.effects);
      num(target, 'speed', 0.2, 4, 0.1);
      num(target, 'repeat', 1, 30);
      check(target, 'loop');
    } else if (tab === 'audio') {
      const a = design.sound;
      check(a, 'enabled', 'enableSound');
      assetControl(a, 'asset', 'replace', '.mp3,.ogg,.wav', ['audio']);
      num(a, 'volume', 0, 100);
      note('audioHint');
      num(a, 'delay', 0, design.duration, 0.05);
      num(a, 'fadeIn', 0, 20, 0.1);
      num(a, 'fadeOut', 0, 20, 0.1);
    } else if (tab === 'sample') {
      heading('local');
      for (const key of variables()) {
        if (['count', 'months', 'viewers'].includes(key)) num(sample, key, 1, 9999, 1, pane, t(key), false);
        else stringField(sample, key, key === 'message' ? 140 : key === 'amount' ? 24 : 40, key, key === 'message');
      }
      button(pane, 'play', () => preview(true), true);
    } else if (tab === 'code') {
      const c = design.code;
      button(pane, 'editSource', editSource);
      check(c, 'enabled', 'customCode');
      note('sandbox');
      const r = text(pane, 'div', '', 'ad-row');
      button(r, 'source', () => {
        Object.assign(c, {
          enabled: true, html: '<div class="note">{result}</div>',
          css: '.note { position:absolute; top:12%; width:100%; text-align:center; font:bold 72px sans-serif; color:#ffda82; text-shadow:0 4px 10px #101018; animation:in .45s both; }\n@keyframes in { from { opacity:0; transform:translateY(-32px); } }',
          js: 'return ' + JSON.stringify(t('sampleText').split('{name}')[0]) + ' + event.name + ' + JSON.stringify(t('sampleText').split('{name}')[1] || '') + ';',
        });
        changed(true);
      });
      button(r, 'common.reset', () => {
        design.code = itemId ? { ...data.items.find(i => i.id === itemId).design.code } : defaultDesign(design.event).code;
        changed(true);
      });
      note('syntax');
      text(pane, 'code', variables().map(key => '{' + key + '}').join(' '), 'ad-help');
      for (const key of ['html','css','js']) {
        const f = stringField(c, key, key === 'js' ? 4000 : 8000, 'code', true);
        f.previousSibling.textContent = key === 'js' ? 'JavaScript · ES5' : key.toUpperCase();
        f.classList.add('ad-source');
        f.spellcheck = false;
      }
    } else {
      if (native(selected) || isPart) {
        const info = text(pane, 'div', '', 'ad-row ad-current');
        text(info, 'strong', layerLabel(selected));
        button(info, 'resetPart', resetPart);
      }
      check(l, 'visible', 'visible', true);
      if (native(selected) && !style) pieceOptions();
      if (typeof selected === 'number') check(l, 'behind', 'behind', true);
      if (selected === 'faceBox') {
        combo(design.card, 'crop', ['circle','round','square','free'], ['circle','round','square','unframed'].map(t));
        num(design.card, 'border', 0, 20);
      }
      if (isCard() && ['plate','rim'].includes(selected)) cardOptions();
      if (selected === 'base' || selected === 'faceBox') assetControl(design, 'portrait', 'portrait', images, ['image']);
      if (selected === 'base' && design.tier !== 'sub' && !isCard()) assetControl(design, 'mascot', 'mascot', images, ['image']);
      if (selected === 'base' && !design.titleBox.type && !(design.tier === 'sub' && design.variant === 4)) {
        stringField(design, 'title', 16, 'titleBox', false, true).placeholder = t('original');
      }
      if (selected === 'base' && !design.lineBox.type && (design.tier[0] === 'g' || design.tier === 'sub')) {
        stringField(design, 'caption', 160, 'caption', false, true).placeholder = t('original');
      }
      if (style) {
        stringField(style, 'text', 500, 'text', true, true).placeholder = t('original');
        window.AlertFonts.picker(pane, style, changed, t('font'), t('fontFile'));
        num(style, 'size', 8, 320);
        combo(style, 'weight', [400,500,600,700,800,900], [400,500,600,700,800,900]);
        color('color', style);
        color('accent', style);
        num(style, 'nameSize', 25, 300);
        syncNameOptions(el('prop-text'));
        combo(style, 'align', ['left','center','right']);
        check(style, 'wrap');
        check(style, 'autoFit');
        colorEffects(l);
        layout();
        num(style, 'outline', 0, 30);
        color('stroke', style);
        num(style, 'shadow', 0, 60);
        num(style, 'spacing', -10, 60, 0.5);
        num(style, 'leading', 0.8, 2.5, 0.1);
        assetControl(style, 'fontAsset', 'fontFile', '.woff2,.ttf', ['font']);
        if (native(selected) || isPart) pieceOptions();
      } else {
        colorEffects(l);
        if (l.type) assetControl(l, 'asset', 'replace', images + ',video/webm', ['image','video']);
        layout();
      }
      if (native(selected) || typeof selected === 'number') {
        check(l, 'flipX');
        check(l, 'flipY');
        num(l, 'hue', -180, 180);
        num(l, 'saturation', 0, 250);
        num(l, 'brightness', 0, 200);
      }
      if (isCard() && selected === 'base') cardOptions();
    }
  }
  // Edits are limited to a copy of the current template. Only the same event and known local files are accepted.
  function editSource() {
    const modal = text(dialog, 'dialog', '', 'ad-confirm ad-collection');
    const header = text(modal, 'div', '', 'ad-row');
    text(header, 'h3', t('editSource'));
    button(header, 'common.close', () => modal.close());
    const raw = text(modal, 'textarea', '', 'input ad-source');
    raw.id = 'ad-json';
    raw.setAttribute('aria-label', t('editSource'));
    raw.value = JSON.stringify(design, null, 2);
    raw.maxLength = 130000;
    raw.spellcheck = false;
    const actions = text(modal, 'div', '', 'ad-row');
    button(actions, 'common.reset', () => { raw.value = JSON.stringify(design, null, 2); });
    const error = text(actions, 'span', '', 'ad-error');
    button(actions, 'useSource', () => {
      try {
        const parsed = D.normalize(JSON.parse(raw.value), catalog);
        if (parsed.event !== design.event || !D.assets(parsed).every(asset => data.media.some(f => f.asset === asset))) {
          throw new Error('INVALID_DESIGN');
        }
        design = parsed;
        selected = 'base';
        modal.close();
        changed(true);
      } catch (_) { error.textContent = t('invalidSource'); }
    }, true);
    modal.oncancel = e => e.stopPropagation();
    modal.onclose = () => modal.remove();
    modal.showModal();
    raw.focus();
  }
  function formatSize(bytes) { return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; }
  function library() {
    const modal = text(dialog, 'dialog', '', 'ad-confirm ad-collection');
    const header = text(modal, 'div', '', 'ad-row');
    text(header, 'h3', t('media'));
    button(header, 'common.close', () => modal.close());
    const body = text(modal, 'div', '', 'ad-files');
    for (const file of data.media) {
      const card = text(body, 'div', '', 'ad-file');
      if (file.kind === 'image' || file.kind === 'video') {
        const media = text(card, file.kind === 'video' ? 'video' : 'img');
        media.src = '/alert-show/media/' + file.asset;
        media.muted = true;
        media.preload = 'metadata';
      } else text(card, 'strong', file.asset.split('.').pop().toUpperCase());
      text(card, 'small', formatSize(file.bytes) + ' · ' + file.asset.slice(0, 7));
      const bar = text(card, 'div', '', 'ad-row');
      const label = file.kind === 'audio' ? 'audio' : file.kind === 'font' ? 'font' : 'add';
      const btn = button(bar, label, () => {
        modal.close();
        if (file.kind === 'audio') {
          design.sound.asset = file.asset;
          design.sound.enabled = true;
          tab = 'audio';
          changed(true);
        } else if (file.kind === 'font') {
          point(selected).fontAsset = file.asset;
          tab = 'style';
          changed(true);
        } else add({ type: file.kind, asset: file.asset, enter: 'zoom' });
      });
      btn.disabled = file.kind === 'font' && point(selected).type !== 'text';
      if (native(selected) && ['image', 'video'].includes(file.kind)) {
        button(bar, 'replace', () => { modal.close(); replaceArt(selected, file); }).title = layerLabel(selected);
      }
      if (!file.used && !D.assets(design).includes(file.asset)) {
        button(bar, 'common.delete', async () => {
          if (!await ask('removeAsset')) return;
          modal.close();
          work(async () => { data = await request('/asset/' + file.asset, 'DELETE'); inspector(); showState(); library(); });
        });
      }
    }
    button(modal, 'upload', () => {
      modal.close();
      upload(images + ',video/webm,.mp3,.ogg,.wav,.woff2,.ttf', () => { inspector(); showState(); library(); });
    });
    modal.oncancel = event => event.stopPropagation();
    modal.onclose = () => modal.remove();
    modal.showModal();
  }

  function build() {
    // Static shell only. Template names, sample data and files are inserted as text.
    dialog.innerHTML = '<div id="ad-editor">' +
      '<header class="ad-head"><h2 id="ad-title"></h2><input id="ad-name" class="input" maxlength="80"><span id="ad-badge"></span><div id="ad-actions"></div></header>' +
      '<div class="ad-grid"><aside class="ad-sidebar" id="ad-left"></aside>' +
      '<main class="ad-center"><div id="ad-previewbar" class="ad-row"></div>' +
      '<div id="ad-surface"><iframe id="ad-frame" tabindex="-1" allow="autoplay"></iframe><div id="ad-selection" hidden><i id="ad-resize"></i></div></div>' +
      '<div id="ad-player" class="ad-row"></div><div id="ad-timebar" class="ad-row"></div><div id="ad-tracks"></div></main>' +
      '<aside class="ad-sidebar ad-right"><div id="ad-tabs"></div><div id="ad-props"></div></aside></div></div>' +
      '<footer class="ad-foot"><span id="ad-status" role="status"></span><div id="ad-foot-actions"></div></footer>';
    el('title').textContent = t('title');
    el('name').setAttribute('aria-label', t('templateName'));
    el('name').oninput = setDirty;
    const act = el('actions');
    button(act, 'save', () => save(false));
    button(act, 'saveAs', () => save(false, true)).id = 'ad-copy';
    button(act, 'apply', () => save(true), true);
    button(act, 'common.close', close);
    const foot = el('foot-actions');
    foot.inert = true;
    button(foot, 'unassign', () => work(async () => {
      data = await request('/activate', 'POST', { id: '', event: design.event });
      renderSelectors();
      showState();
    })).id = 'ad-unbind';
    button(foot, 'alertShow.obsTest', trial).id = 'ad-trial';
    const left = el('left');
    function selectField(key, fn) {
      const lab = text(left, 'label', '', 'ad-field');
      text(lab, 'span', t(key));
      const select = text(lab, 'select', '', 'input');
      select.id = 'ad-' + key;
      select.onchange = fn;
      return select;
    }
    const events = selectField('event', async () => {
      const next = events.value;
      if (dirty && !await ask('discard')) { renderSelectors(); return; }
      loadActive(next);
    });
    options(events, D.events.map(e => [e, t(eventLabels[e])]), 'sub');
    selectField('library', async () => {
      const item = data.items.find(i => i.id === el('library').value);
      if (dirty && !await ask('discard')) { renderSelectors(); return; }
      load(item, design.event);
    });
    const file = text(left, 'div', '', 'ad-actions');
    button(file, 'import', async () => {
      if (dirty && !await ask('discard')) return;
      choose('.esalert', async body => {
        data = await request('/import', 'POST', body);
        load(data.item);
        status(t('imported'));
      });
    });
    button(file, 'export', () => work(async () => {
      const blob = await request('/' + itemId + '/export', 'GET', null, true);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = el('name').value.replace(/[\\/:*?"<>|]/g, '-') + '.esalert';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 15000);
      showState();
    })).id = 'ad-export';
    button(file, 'common.delete', async () => {
      if (!await ask('confirmDelete')) return;
      work(async () => { data = await request('/' + itemId, 'DELETE'); loadActive(design.event); });
    }).id = 'ad-delete';
    selectField('preset', () => {
      const which = el('preset').value;
      if (which === 'blank') {
        design.base.visible = false;
        design.sound.enabled = false;
        if (!itemId) el('name').value = t(eventLabels[design.event]) + ' · ' + t('newBlank');
        if (!design.layers.length) add({ type: 'text', text: t('sampleText'), enter: 'bounce', exit: 'fade' });
        else selected = design.layers.length - 1;
      } else {
        const variant = D.choices(design.event, catalog).find(v => v.tier + ':' + v.index === which);
        const previous = design;
        design = defaultDesign(previous.event, variant);
        Object.assign(design, { layers: previous.layers, code: previous.code, portrait: previous.portrait, mascot: previous.mascot });
        if (previous.sound.asset) design.sound = previous.sound;
        if (!itemId) el('name').value = t(eventLabels[design.event]) + ' · ' + templateName(variant);
        selected = initialSelection();
      }
      tab = 'style';
      playhead = Math.min(3, design.duration * 0.53);
      changed(true);
    }).title = t('switchBack');
    const header = text(left, 'div', '', 'ad-row ad-section');
    text(header, 'h4', t('layers'));
    button(header, 'media', library);
    const addBar = text(left, 'div', '', 'ad-actions');
    button(addBar, 'addText', () => add({ type: 'text', text: t('sampleText'), enter: 'bounce', exit: 'fade' }));
    button(addBar, 'addImage', () => upload(images + ',video/webm', f => add({ type: f.kind, asset: f.asset, enter: 'zoom', exit: 'fade' }))).title = t('format');
    text(left, 'div').id = 'ad-layers';
    const tools = text(left, 'div', '', 'ad-actions ad-tools');
    button(tools, 'front', () => move(1)).id = 'ad-front';
    button(tools, 'back', () => move(-1)).id = 'ad-back';
    button(tools, 'copy', () => {
      const l = point(selected);
      add({ ...l, x: Math.min(l.x + 32, 1920), y: Math.min(l.y + 32, 1080) });
    }).id = 'ad-clone';
    button(tools, 'common.delete', () => {
      design.layers.splice(selected, 1);
      selected = design.layers.length ? design.layers.length - 1 : 'base';
      changed(true);
    }).id = 'ad-remove';
    button(left, 'restore', async () => {
      if (!await ask('restore')) return;
      const variant = D.choices(design.event, catalog).find(v => v.tier === design.tier && v.index === design.variant);
      design = defaultDesign(design.event, variant);
      selected = 'base';
      tab = 'style';
      changed(true);
    });
    for (const key of ['style','motion','audio','sample','code']) {
      button(el('tabs'), key, () => { tab = key; inspector(); tracks(); el('props').scrollTop = 0; });
    }
    const toolbar = el('previewbar');
    text(toolbar, 'strong', t('local'));
    text(toolbar, 'span', t('selectHint'), 'ad-select-hint');
    button(toolbar, 'undo', () => stepHistory(undo, redo)).id = 'ad-undo';
    button(toolbar, 'redo', () => stepHistory(redo, undo)).id = 'ad-redo';
    el('surface').tabIndex = 0;
    el('surface').setAttribute('aria-label', t('selectHint'));
    const custom = input(toolbar, 'color', customBg, t('custom'));
    const backgrounds = text(toolbar, 'select', '', 'input');
    backgrounds.setAttribute('aria-label', t('background'));
    options(backgrounds, ['grid','dark','light','custom'].map(id => [id, t(id)]), bg);
    function setBg() {
      bg = backgrounds.value;
      custom.hidden = bg !== 'custom';
      customBg = custom.value;
      el('surface').style.backgroundColor = ({ dark: '#121212', light: '#ffffff', custom: customBg })[bg] || '';
      el('surface').classList.toggle('grid', bg === 'grid');
    }
    custom.oninput = backgrounds.onchange = setBg;
    setBg();
    const player = el('player');
    button(player, 'play', () => playing ? seek(playhead) : preview(true)).id = 'ad-play';
    const seekInput = input(player, 'range', playhead, t('position'));
    Object.assign(seekInput, { id: 'ad-seek', step: 0.01, min: 0, oninput: () => seek(+seekInput.value) });
    text(player, 'output').id = 'ad-clock';
    const timebar = el('timebar');
    text(timebar, 'h4', t('timeline'));
    text(timebar, 'small', t('timing'));
    const label = text(timebar, 'label', t('duration'));
    label.htmlFor = 'ad-duration';
    const seconds = input(timebar, 'number', 4, t('duration'));
    Object.assign(seconds, { min: 1, max: 60, step: 0.1, id: 'ad-duration' });
    seconds.onchange = () => {
      design.duration = Math.max(1, Math.min(60, +seconds.value));
      design = D.normalize(design, catalog);
      changed(true);
    };
    const surface = el('surface');
    surface.onpointerdown = onPointer;
    surface.onpointermove = onMove;
    surface.onlostpointercapture = endDrag;
    el('frame').title = t('title');
    el('frame').src = '/alert-show/stage.html?mute=1';
  }

  async function close() {
    if (busy || (dirty && !await ask('discard'))) return;
    cancelPreview();
    post({ type: 'stop' });
    ready = false;
    drag = null;
    design = null;
    dialog.close();
    dialog.replaceChildren();
    open.focus();
  }
  dialog.oncancel = e => { e.preventDefault(); close(); };
  dialog.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.isComposing || !design || busy || drag || dialog.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && key === 's') {
      e.preventDefault();
      save(false);
    } else if (mod && (key === 'z' || key === 'y') && !e.target.matches('input[type=text],textarea')) {
      e.preventDefault();
      if (key === 'y' || e.shiftKey) stepHistory(redo, undo);
      else stepHistory(undo, redo);
    } else if (!mod && !playing && key.startsWith('arrow') && !e.target.matches('input,textarea,select')) {
      e.preventDefault();
      const l = point(selected);
      const step = e.shiftKey ? 10 : 1;
      const frame = selectedFrame();
      const horizontal = key === 'arrowleft' || key === 'arrowright';
      const axis = (frame ? 'd' : '') + (horizontal ? 'x' : 'y');
      const limit = horizontal ? 1920 : 1080;
      const delta = key === 'arrowleft' || key === 'arrowup' ? -step : step;
      const target = frame || l;
      target[axis] = bound(target[axis] + delta, frame ? -limit : 0, limit);
      syncBoxes();
      changed();
    }
  });
  open.addEventListener('click', () => {
    if (dialog.open) return;
    build();
    dialog.showModal();
    SocketClient.sendWithCallback('overlay-show:settings:get', {}, result => {
      if (!dialog.open || !result?.settings) return;
      settings = result.settings;
      post({ type: 'character', character: settings.alerts.character });
    });
    work(async () => {
      [data, catalog] = await Promise.all([request(''), fetch('/alert-show/catalog.json').then(r => r.json())]);
      if (!data.keyframes) throw new Error('UPDATE_SERVER');
      loadActive('sub');
    });
  });
})();
