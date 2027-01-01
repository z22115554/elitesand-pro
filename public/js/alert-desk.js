/* Window layout and suspended documents. The canvas, timeline, commands and
 * undo operations are always owned by a single instance of the editor. */
(function () {
  'use strict';
  const storageKey = 'es-alert-studio-layout-v1';
  const key = id => 'alertDesign.studioWindow.' + id;
  const tr = id => I18n.t(key(id));
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  function preferences() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
    const prefs = { fps:[24,25,30,50,60].includes(saved.fps) ? saved.fps : 30 };
    for (const k of ['left','right','bottom']) {
      prefs[k] = saved[k] !== false;
      const n = saved[k+'Size'];
      if (Number.isFinite(n)) prefs[k+'Size'] = clamp(n,50,700);
    }
    for (const k of ['grid','center','safe']) prefs[k] = saved[k] === true;
    return prefs;
  }
  function create(api) {
    const { dialog, el, text, button, read, load, ask, seek, allowed, status } = api;
    const editor = el('editor'), grid = editor.querySelector('.ad-grid');
    const center = editor.querySelector('.ad-center');
    const stage = text(center,'div','','ad-stage-fit');
    el('viewport').before(stage);
    stage.append(el('viewport'));
    const guides = text(el('surface'),'div','','ad-guides');
    guides.setAttribute('aria-hidden','true');
    for (const k of ['grid','center','safe']) text(guides,'i','','ad-guide-'+k);
    let prefs = preferences(), focus = false, loop = false, clean = false;
    const popup = text(el('actions'),'details','','ad-window-options');
    el('actions').prepend(popup);
    const summary = text(popup,'summary',tr('view'),'btn btn-sm btn-ghost');
    summary.id = 'ad-view';
    const pane = text(popup,'div','','ad-window-menu');
    const checks = {};
    const fullscreen = button(pane,key('fullscreen'),async () => {
      popup.open = false;
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        dialog.classList.toggle('ad-maximized');
      }
    });
    fullscreen.id = 'ad-fullscreen';
    const syncFullscreen = () => {
      const full = !!document.fullscreenElement;
      dialog.classList.toggle('ad-full',full);
      fullscreen.textContent = tr(full ? 'exit':'fullscreen');
    };
    if (document.fullscreenEnabled === false) fullscreen.hidden = true;
    document.addEventListener('fullscreenchange',syncFullscreen);
    syncFullscreen();
    for (const id of ['focus','clean','left','right','bottom','grid','center','safe']) {
      const row = text(pane,'label','','ad-window-choice');
      const field = text(row,'input');
      field.type = 'checkbox';
      field.id = 'ad-view-'+id;
      checks[id] = field;
      text(row,'span',tr(id));
      field.onchange = () => {
        if (id === 'focus') focus = field.checked;
        else if (id === 'clean') clean = field.checked;
        else { prefs[id] = field.checked; if (['left','right','bottom'].includes(id)) focus = false; }
        update();
      };
    }
    const rate = text(pane,'label','','ad-window-choice');
    text(rate,'span',tr('fps'));
    const fps = text(rate,'select','','input');
    fps.id = 'ad-fps';
    for (const n of [24,25,30,50,60]) fps.add(new Option(n+' fps',n));
    fps.onchange = () => { prefs.fps = Number(fps.value); update(); };
    button(pane,key('reset'),() => {
      prefs = { fps:30, left:true, right:true, bottom:true };
      focus = false;
      update();
    });
    function shortcuts(){
      popup.open=false;
      summary.focus();
      bindings.show();
    }
    const bindings=window.AlertShortcuts.create(api,hints);
    function hints(){
      for(const id of ['clean','focus']){
        const keys=bindings.hint(id);
        checks[id].nextElementSibling.textContent=tr(id)+(keys?' ('+keys+')':'');
      }
      for(const [id,cmd] of Object.entries({play:'play',clone:'clone',remove:'remove',shortcuts:'shortcuts'})){
        if(el(id))el(id).title=bindings.hint(cmd);
      }
    }
    button(pane,key('shortcuts'),shortcuts).id='ad-shortcuts';
    function outside(e) { if (!popup.contains(e.target)) popup.open = false; }
    editor.addEventListener('pointerdown',outside);
    editor.addEventListener('focusin',outside);
    function update(persist = true) {
      fps.value = String(prefs.fps);
      checks.focus.checked = focus;
      checks.clean.checked = clean;
      editor.classList.toggle('ad-clean',clean);
      for (const id of ['left','right','bottom']) {
        const visible = !focus && prefs[id];
        const size = prefs[id+'Size'];
        checks[id].checked = visible;
        editor.classList.toggle('ad-no-'+id,!visible);
        if (size) editor.style.setProperty('--desk-'+id, size+'px');
        else editor.style.removeProperty('--desk-'+id);
      }
      for (const id of ['grid','center','safe']) {
        checks[id].checked = !!prefs[id];
        guides.classList.toggle(id, !!prefs[id]);
      }
      if (persist) try { localStorage.setItem(storageKey,JSON.stringify(prefs)); } catch {}
    }
    // Show editing handles before the next canvas gesture. Viewing a clean
    // frame never changes selection, guides or the saved window layout.
    el('surface').addEventListener('pointerdown',()=>{
      if(clean){clean=false;update(false);}
    },true);
    const resizers = [];
    for (const id of ['left','right','bottom']) {
      const bottom = id === 'bottom';
      const panel = bottom ? el('tracks') : id === 'left' ? el('left') : editor.querySelector('.ad-right');
      const handle = text(bottom ? center:grid,'div','','ad-divider ad-divider-'+id);
      if (bottom) el('timebar').before(handle);
      else if (id === 'left') panel.after(handle);
      else panel.before(handle);
      handle.tabIndex = 0;
      handle.setAttribute('role','separator');
      handle.setAttribute('aria-orientation',bottom?'horizontal':'vertical');
      handle.setAttribute('aria-label',tr(id));
      handle.title = tr('resize');
      const direction = id === 'left' ? 1 : -1;
      const size = () => bottom ? panel.offsetHeight : panel.offsetWidth;
      const resize = (n,save) => {
        const max = bottom ? center.clientHeight*.5 : grid.clientWidth*.38;
        prefs[id+'Size'] = Math.round(clamp(n, bottom ? 44 : id === 'left' ? 207 : 278,max));
        update(save);
      };
      handle.onpointerdown = e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const field = bottom ? 'clientY':'clientX', start = e[field], n = size();
        handle.setPointerCapture(e.pointerId);
        handle.onpointermove = event => resize(n+(event[field]-start)*direction,false);
        handle.onlostpointercapture = () => { handle.onpointermove = null; update(); };
      };
      handle.onkeydown = e => {
        if (!(bottom ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight']).includes(e.key)) return;
        e.stopPropagation(); e.preventDefault();
        resize(size()+direction*(e.key === 'ArrowUp'||e.key === 'ArrowLeft'?-10:10),true);
      };
      handle.ondblclick = () => { delete prefs[id+'Size']; update(); };
      resizers.push(handle);
    }
    update(false);
    function step(direction) {
      const at = read().playhead;
      const frame = direction > 0 ? Math.floor(at*prefs.fps+1e-6)+direction : Math.ceil(at*prefs.fps-1e-6)+direction;
      seek(frame/prefs.fps);
    }
    for (const [id,icon,fn] of [
      ['previous','M5 4v16M19 4 8 12l11 8Z',() => step(-1)],
      ['next','M19 4v16M5 4l11 8-11 8Z',() => step(1)],
      ['loop','M19 8H8a5 5 0 0 0-5 5v2m3 2h10a5 5 0 0 0 5-5v-2M15 4l4 4-4 4M9 13l-4 4 4 4',() => {
        loop = !loop; el('loop').setAttribute('aria-pressed',String(loop));
      }]
    ]) {
      const b = button(el('player'),key(id),fn);
      b.title = tr(id); b.setAttribute('aria-label',tr(id));
      b.id = 'ad-'+id;
      b.classList.add('ad-frame-command');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icon+'"/></svg>';
      el('seek').before(b);
    }
    el('loop').setAttribute('aria-pressed','false');
    const bar = text(editor,'div','','ad-projects');
    grid.before(bar);
    bar.setAttribute('aria-label',tr('projects'));
    const list = text(bar,'div','','ad-project-list');
    const tabs = [null];
    let current = 0;
    function suspend() {
      tabs[current] = api.capture();
    }
    function switchTo(index) {
      if (current === index || !allowed()) return;
      suspend();
      current = index;
      api.resume(tabs[current]);
      tabs[current] = null;
      render();
    }
    function add(params) {
      if (!allowed()) return;
      // A conversion is a new document even when the source project is open.
      if (params?.item && !params.pick) {
        const same=doc=>doc?.itemId===params.item && (!params.event || doc.event===params.event);
        if (same(read())) return;
        const index = tabs.findIndex(same);
        if (index >= 0) return switchTo(index);
      }
      if (tabs.length >= 12) return status(tr('limit'),true);
      suspend();
      current = tabs.length;
      tabs.push(null);
      load(params || {event:read().event,blank:true});
      render();
    }
    async function remove(index) {
      if (!allowed() || tabs.length === 1) return;
      if ((index === current ? read().dirty:tabs[index].dirty) && !await ask('discard')) return;
      tabs.splice(index,1);
      if (index === current) {
        current = Math.min(current,tabs.length-1);
        api.resume(tabs[current]);
        tabs[current] = null;
      } else if (index < current) current--;
      render();
    }
    function render() {
      const live = read();
      bar.hidden = !!live.editing;
      list.replaceChildren();
      tabs.forEach((state,i) => {
        const doc = i === current ? live : state;
        const tab = text(list,'div','','ad-project-tab');
        tab.classList.toggle('current',i === current);
        const b = text(tab,'button',(doc.dirty?'• ':'')+(doc.name||tr('projects')));
        b.type = 'button'; b.title = doc.name;
        b.setAttribute('aria-current',String(i === current));
        b.onclick = () => switchTo(i);
        if (tabs.length > 1) {
          const close = text(tab,'button','×');
          close.type = 'button'; close.title = tr('close');
          close.setAttribute('aria-label',tr('close')+' · '+doc.name);
          close.onclick = () => remove(i);
        }
      });
      const selected = list.querySelector('.current');
      if (selected.offsetLeft < list.scrollLeft || selected.offsetLeft+selected.offsetWidth > list.clientWidth+list.scrollLeft)
        list.scrollLeft = selected.offsetLeft;
    }
    const plus = button(bar,key('add'), () => add());
    plus.id = 'ad-new-tab'; plus.title = tr('add'); plus.setAttribute('aria-label',tr('add'));
    plus.textContent = '+';
    const pending = () => tabs.some(state => state?.dirty);
    hints();
    function shortcut(cmd) {
      if(cmd==='escape' && popup.open){popup.open=false;summary.focus();return true;}
      const direction={previous:-1,next:1,previousTen:-10,nextTen:10}[cmd];
      if(direction){step(direction);return true;}
      switch(cmd){
        case 'add':add();break;
        case 'shortcuts':shortcuts();break;
        case 'home':seek(0);break;
        case 'end':seek(read().duration);break;
        case 'focus':focus=!focus;update();break;
        case 'clean':clean=!clean;update(false);break;
        default:return false;
      }
      return true;
    }
    function destroy() {
      bindings.destroy();
      document.removeEventListener('fullscreenchange',syncFullscreen);
      if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    }
    return { render, add, pending, shortcut, lookup:bindings.lookup, destroy, looping:()=>loop,
      inspector(){focus=false;prefs.right=true;update(false);} };
  }
  function scrub(field, reset, css = 'ad-scrub') {
    field.classList.add(css);
    field.title = I18n.t('alertDesign.scrub');
    field.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || field.disabled) return;
      const start = Number(field.value), x = e.clientX;
      let moved = false;
      const move = event => {
        if (event.pointerId !== e.pointerId || !field.isConnected) return;
        const dx = event.clientX - x;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          field.focus({ preventScroll: true });
          field.classList.add('dragging');
          field.setPointerCapture(event.pointerId);
          reset?.();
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
          reset?.();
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

  window.AlertDesk = { create, scrub };
})();
