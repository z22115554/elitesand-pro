// The main player owns playback. This panel only observes the stage and opens or closes its window.
(() => {
  'use strict';

  const app = window.LiveStageApp;
  const mac = window.ElitesandShell?.platform === 'darwin';
  const el = id => document.getElementById('live-stage-' + id);
  const t = key => window.I18n.t('stage.' + key);
  const entry = el('entry');
  const guide = el('guide');
  const stop = el('stop');
  const help = document.getElementById('help-modal');
  const page = document.getElementById('view-live-stage');
  const at = id => document.getElementById('stage-' + id);
  const intro = at('intro');
  const scenes = ['celestia', 'noel', 'tidal', 'shore', 'abyss', 'foundry', 'nocturne', 'studio', 'kagura',
    'aurora', 'philharmonic', 'pocket', 'glacier', 'vermilion', 'lumen'];
  const sceneImage = id => '/img/live-stage/' + id + '.jpg';
  const preview = at('preview');
  let selected = 0;
  let visible = false;
  let galleryLocale = '';
  const chapters = mac ? ['input', 'position', 'show', 'obs', 'audio'] :
    ['input', 'quality', 'position', 'show', 'obs', 'scenes', 'audio', 'restore'];
  if (mac) {
    at('obs').closest('button').hidden = true;
    at('output').closest('button').dataset.chapter = 'obs';
  }
  const memoryKey = 'elitesand.liveStage.guide';
  let state = { supported: false };
  let pending = '';
  let step = 0;
  let helpOrigin = null;

  function write(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  // Samples are local stage stills. Browsing them must never send a scene change.
  function buildGallery() {
    const locale = window.I18n.current();
    if (locale === galleryLocale) return;
    galleryLocale = locale;
    at('gallery').replaceChildren(...scenes.map((id, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.src = sceneImage(id);
      const label = document.createElement('span');
      label.textContent = t('scene.' + id);
      button.title = label.textContent;
      button.append(image, label);
      button.addEventListener('click', () => selectScene(i));
      return button;
    }));
  }

  function selectScene(index) {
    selected = (index + scenes.length) % scenes.length;
    renderMonitor();
    const rail = at('gallery');
    const current = rail.children[selected];
    if (current) rail.scrollLeft = current.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2;
  }

  function signal(id, value, yes, no) {
    const node = at(id);
    const known = state.active && typeof value === 'boolean';
    const flag = !known ? 'unknown' : value ? 'on' : 'off';
    if (node.dataset.signal !== flag) node.dataset.signal = flag;
    write(node, known ? (value ? yes : no) : t(state.active ? 'unknown' : 'inactive'));
  }

  function renderMonitor() {
    if (!visible) return;
    const info = state.active && state.preview || {};
    const scene = scenes.includes(info.scene) ? info.scene : '';
    const frame = typeof info.image === 'string' && info.image.startsWith('data:image/jpeg;base64,') ? info.image : '';
    const browsing = !frame && !scene;
    const name = browsing ? scenes[selected] : scene;
    const title = name ? t('scene.' + name) : info.name || 'Live Stage';
    const source = frame || sceneImage(name);
    write(at('monitor-mode'), t(frame ? 'program' : browsing ? 'gallery' : 'sample'));
    write(at('scene-name'), title);
    write(at('preview-note'), t(frame ? 'liveNote' : 'galleryNote'));
    for (const id of ['gallery', 'monitor-count', 'previous', 'following']) {
      if (at(id).hidden === browsing) at(id).hidden = !browsing;
    }
    if (browsing) {
      buildGallery();
      write(at('monitor-count'), String(selected + 1).padStart(2, '0') + ' / ' + scenes.length);
      Array.from(at('gallery').children).forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === selected));
      });
    }
    if (preview.alt !== title) preview.alt = title;
    if (preview.getAttribute('src') !== source) {
      preview.hidden = false;
      at('wait').hidden = true;
      preview.src = source;
    }
    const resolution = info.width > 0 && info.height > 0 ? info.width + ' × ' + info.height : t('inputOk');
    signal('vts', info.vts, resolution, t('noInput'));
    signal('character', info.character, t('inputOk'), t('noInput'));
    signal('obs', info.obs, t('ready'), t('noSignal'));
    signal('output', info.output, t('sent'), t('notSent'));
  }

  // Never ask for an extra program render. Only request thumbnails while this page is in front.
  function syncVisibility() {
    const next = page.classList.contains('is-active') && !document.hidden &&
      !document.body.classList.contains('is-player-mode');
    if (next === visible) return;
    visible = next;
    app?.setPreviewVisible?.(visible);
    if (visible) {
      renderMonitor();
    } else {
      preview.removeAttribute('src');
    }
  }

  function render() {
    const { supported, active, title, message } = state;
    const phase = pending || state.phase || 'idle';
    const busy = phase === 'starting' || phase === 'stopping';
    const label = t(busy ? phase : phase === 'error' ? 'retry' : active ? 'focus' : 'open');
    const loading = phase === 'waiting' && title;
    let status;
    if (!supported) status = t(app ? 'windows' : 'unavailable');
    else if (!busy && message && phase !== 'waiting') status = window.I18n.translate(message);
    else if (phase === 'error') status = t('failed');
    else {
      status = t(loading ? 'loading' : phase);
      if (title && (phase === 'syncing' || loading)) status += ' · ' + title;
    }

    if (entry.dataset.phase !== phase) entry.dataset.phase = phase;
    if (entry.dataset.active !== String(!!active)) entry.dataset.active = String(!!active);
    if (entry.hidden) entry.hidden = false;
    write(el('open').querySelector('span'), label);
    write(el('guide-open'), label);
    write(at('page-open').querySelector('span'), busy || phase === 'error' ? label : t(active ? 'recall' : 'launch'));
    for (const button of [el('open'), el('guide-open'), at('page-open')]) {
      if (button.hidden !== !supported) button.hidden = !supported;
      if (button.disabled !== busy) button.disabled = busy;
    }
    const hideClose = !supported || !active || busy;
    for (const button of [el('close'), at('page-close')]) {
      if (button.hidden !== hideClose) button.hidden = hideClose;
    }
    if (hideClose && !stop.hidden) stop.hidden = true;
    for (const node of [el('status'), el('guide-status'), at('page-status')]) {
      write(node, status);
      if (node.dataset.phase !== phase) node.dataset.phase = phase;
      if (node.title !== status) node.title = status;
    }
    renderMonitor();
  }

  function receive(next) {
    if (!next) return;
    state = next;
    render();
  }

  async function act(method) {
    if (!state.supported || pending || (method === 'close' && !state.active)) return;
    pending = method === 'open' ? 'starting' : 'stopping';
    render();
    try {
      const next = await app[method]();
      state = app.getState?.() || next || state;
    } catch (error) {
      state = { ...state, phase: 'error', message: error?.message || '' };
    } finally {
      pending = '';
      render();
    }
  }

  const items = chapters.map((key, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.number = String(index + 1).padStart(2, '0');
    button.addEventListener('click', () => showStep(index));
    el('chapters').append(button);
    return button;
  });

  // Keep the original UI text sharp. Each frame clips a screenshot to the
  // relevant controls, measured in source pixels before responsive scaling.
  const crops = {
    //             original width, left, top, width, height
    'vts-spout': [578, 14, 204, 542, 144],
    'vts-api': [574, 22, 81, 536, 116],
    'obs-source': [1053, 13, 40, 229, 74],
    'obs-tools': [178, 2, 2, 174, 231],
    'obs-server': [678, 12, 42, 380, 206],
  };
  function guideShot(name) {
    const [sourceWidth, x, y, width, height] = crops[name];
    const frame = document.createElement('span');
    frame.className = 'stage-guide-shot';
    frame.style.aspectRatio = width + ' / ' + height;
    const image = document.createElement('img');
    image.alt = ''; // The localized instruction already names the controls.
    image.draggable = false;
    image.style.width = sourceWidth / width * 100 + '%';
    image.style.left = -x / width * 100 + '%';
    image.style.top = -y / height * 100 + '%';
    image.src = '/img/live-stage/guide/' + name + '.png';
    frame.append(image);
    return frame;
  }

  function spoutDownloads() {
    const row = document.createElement('div');
    row.className = 'stage-guide-downloads';
    const links = document.createElement('div');
    for (const [key, release] of [['obs.latest', 'latest'], ['obs.legacy', 'tag/1.13.0']]) {
      const link = document.createElement('a');
      link.href = 'https://github.com/Off-World-Live/obs-spout2-plugin/releases/' + release;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = t(key);
      links.append(link);
    }
    row.append(guideShot('obs-source'), links);
    return row;
  }

  function showStep(index, focus = true) {
    step = index;
    const key = chapters[step];
    items.forEach((button, i) => {
      button.textContent = t(chapters[i] + '.nav');
      if (i === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    el('progress').textContent = items[step].dataset.number + ' / ' + String(chapters.length).padStart(2, '0');
    el('topic').textContent = t(key + '.title');
    el('steps').replaceChildren(...[1, 2, 3].map(i => {
      const line = document.createElement('li');
      line.textContent = t(key + '.' + i);
      if (mac) return line;
      if (key === 'input' && i === 1) line.append(guideShot('vts-spout'));
      if (key === 'quality' && i === 1) line.append(guideShot('vts-api'));
      if (key === 'obs' && i === 1) line.append(spoutDownloads());
      if (key === 'obs' && i === 2) {
        const settings = document.createElement('div');
        settings.className = 'stage-guide-settings';
        settings.append(guideShot('obs-tools'), guideShot('obs-server'));
        line.append(settings);
      }
      return line;
    }));
    el('tip').textContent = t(key + '.tip');
    el('prev').disabled = step === 0;
    el('next').textContent = t(step === chapters.length - 1 ? 'finish' : 'next');
    if (focus) el('topic').focus({ preventScroll: true });
    guide.querySelector('.stage-guide-layout').scrollTop = 0;
    guide.querySelector('.stage-guide-content').scrollTop = 0;
    items[step].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function openGuide(event) {
    // Suspend the parent dialog so modal-focus.js only traps Tab in the tutorial.
    helpOrigin = help.contains(event.currentTarget) ? event.currentTarget : null;
    if (helpOrigin) help.hidden = true;
    let saved;
    try { saved = localStorage.getItem(memoryKey); } catch (_) { /* optional local bookmark */ }
    guide.hidden = false;
    showStep(Math.max(0, chapters.indexOf(event.currentTarget.dataset.chapter || saved)));
  }

  function dismissGuide(finished = false) {
    try {
      if (finished) localStorage.removeItem(memoryKey);
      else localStorage.setItem(memoryKey, chapters[step]);
    } catch (_) { /* private browsing */ }
    guide.hidden = true;
    if (helpOrigin) {
      help.hidden = false;
      helpOrigin.focus({ preventScroll: true });
      helpOrigin = null;
    }
  }

  for (const button of [el('help'), el('faq'), document.getElementById('guide-start-stage'),
    at('page-help'), ...page.querySelectorAll('[data-chapter]')]) {
    button.addEventListener('click', openGuide);
  }
  at('previous').addEventListener('click', () => selectScene(selected - 1));
  at('following').addEventListener('click', () => selectScene(selected + 1));
  at('go-live').addEventListener('click', () => document.querySelector('.nav-item[data-nav="karaoke"]').click());
  at('page-open').addEventListener('click', () => act('open'));
  at('page-close').addEventListener('click', () => { stop.hidden = false; });
  at('page-intro').addEventListener('click', () => { intro.hidden = false; });
  at('intro-close').addEventListener('click', () => { intro.hidden = true; });
  intro.querySelector('.stage-feature-copy button').addEventListener('click', event => {
    intro.hidden = true;
    openGuide(event);
  });
  preview.addEventListener('error', () => {
    preview.hidden = true;
    at('wait').hidden = false;
  });
  document.addEventListener('view:change', syncVisibility);
  document.addEventListener('visibilitychange', syncVisibility);
  new MutationObserver(syncVisibility).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('pageshow', syncVisibility);
  window.addEventListener('pagehide', () => {
    if (visible) app?.setPreviewVisible?.(false);
    visible = false;
    preview.removeAttribute('src');
  });
  el('prev').addEventListener('click', () => showStep(step - 1));
  el('next').addEventListener('click', () => {
    if (step === chapters.length - 1) dismissGuide(true);
    else showStep(step + 1);
  });
  el('guide-close').addEventListener('click', () => dismissGuide());
  el('open').addEventListener('click', () => act('open'));
  el('guide-open').addEventListener('click', () => act('open'));
  el('close').addEventListener('click', () => { stop.hidden = false; });
  el('cancel').addEventListener('click', () => { stop.hidden = true; });
  el('confirm').addEventListener('click', () => {
    stop.hidden = true;
    act('close');
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || (guide.hidden && stop.hidden && intro.hidden)) return;
    event.preventDefault();
    if (!intro.hidden) intro.hidden = true;
    else if (!stop.hidden) stop.hidden = true;
    else dismissGuide();
  });
  window.addEventListener('i18n:change', () => {
    render();
    if (!guide.hidden) showStep(step, false);
  });

  if (app?.subscribe) app.subscribe(receive);
  else receive(app?.getState?.() || state);
  syncVisibility();
})();
