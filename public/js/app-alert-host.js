/* Desktop and browser host. The editing surface never needs a second player,
 * socket or panel. Only saved template IDs can go to the live test endpoint. */
(function () {
  'use strict';
  const standalone = document.body.hasAttribute('data-alert-editor');
  const root = '/api/alert-designs';
  let child = null, listening=false;
  const backlog=[];
  function sendProjects(){
    if(!listening || !child || child.closed)return;
    while(backlog.length)child.postMessage({type:'open-alert-project',params:backlog.shift()},location.origin);
  }
  const selections = new Map();
  let serial = 0;
  let incoming = standalone ? Object.fromEntries(new URLSearchParams(location.search)) : null;
  const routes = ['event','item','template','preset','blank','media','pick'];
  function launch(params = {}, onSelect) {
    if (typeof onSelect === 'function') {
      const pick=Date.now().toString(36)+'-'+(++serial);
      selections.set(pick,onSelect);
      if(selections.size>32)selections.delete(selections.keys().next().value);
      params={...params,pick};
    }
    const url = new URL('/alert-editor', location.origin);
    for (const key of routes) if (params[key]) url.searchParams.set(key, String(params[key]).slice(0,120));
    if (child && !child.closed) {
      child.focus();
      if (url.search) {
        backlog.push(Object.fromEntries(url.searchParams));
        sendProjects();
      }
      return;
    }
    listening=false;
    backlog.length=0;
    // A locale pinned in the panel URL may differ from the saved preference.
    const language = window.I18n?.current?.();
    if (language) url.searchParams.set('lang', language);
    child = window.open(url.href, 'elitesand-alert-editor', 'popup,width=1520,height=940,resizable=yes,scrollbars=yes');
    if (!child) {
      incoming = { ...params, fallback:true };
      document.getElementById('alert-design-open')?.click();
    }
  }
  function accept({pick,id}) {
    if(typeof pick!=='string' || typeof id!=='string')return;
    const fn=selections.get(pick);
    if(fn)fn(id);
  }
  function returnProject(pick,id) {
    if(!standalone){accept({pick,id});return true;}
    if(!window.opener || window.opener.closed)return false;
    window.opener.postMessage({type:'alert-project-selection',pick,id},location.origin);
    return true;
  }
  async function request(url, method = 'GET', body, binary = false) {
    const opts = { method, cache:'no-store', headers:{} };
    if (body instanceof FormData) opts.body = body;
    else if (body) {
      opts.body = JSON.stringify(body);
      opts.headers['Content-Type'] = 'application/json';
    }
    await AccessAuth.ready();
    const result = await PinAuth.fetchWithPin(url, opts);
    if (result.ok && binary) return result.blob();
    const data = await result.json();
    if (!result.ok) throw new Error(result.status === 401 ? 'AUTH' : data.code || 'ERROR');
    return data;
  }
  const changed = () => {
    window.dispatchEvent(new Event('alert-library-change'));
    if (standalone && window.opener && !window.opener.closed)
      window.opener.postMessage({type:'alert-library-change'}, location.origin);
  };
  window.AlertEditorHost = {
    standalone, launch, returnProject,
    bindings({active,staged,linked}) {
      const detail={active,staged,linked};
      if(child && !child.closed)child.postMessage({type:'alert-bindings',detail},location.origin);
      window.dispatchEvent(new CustomEvent('alert-bindings',{detail}));
    },
    async request(path, method, body, binary) {
      const result = await request(root + path, method, body, binary);
      if (method && method !== 'GET') changed();
      return result;
    },
    settings(done) {
      if (standalone) request('/api/audience/editor').then(done).catch(() => {});
      else SocketClient.sendWithCallback('overlay-show:settings:get', {}, done);
    },
    trial({ id, sample }, done) {
      const options = { kind:'alert', designId:id, ...sample, count:sample.n };
      if (standalone) request('/api/audience/trial', 'POST', options).then(done).catch(() => done(null));
      else SocketClient.sendWithCallback('overlay-show:test', options, done);
    },
    media: asset => '/alert-show/media/' + asset,
    initial() { const params = incoming; incoming = null; return params || {}; },
  };
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.source) return;
    if (standalone && e.source === window.opener && e.data?.type === 'alert-bindings')
      window.dispatchEvent(new CustomEvent('alert-bindings',{detail:e.data.detail}));
    if (standalone && e.source === window.opener && e.data?.type === 'open-alert-project')
      window.dispatchEvent(new CustomEvent('alert-open-project', { detail:e.data.params }));
    if (!standalone && e.source === child && e.data?.type === 'alert-editor-ready') {
      listening=true;
      sendProjects();
    }
    if (!standalone && e.source === child && e.data?.type === 'alert-library-change') changed();
    if (!standalone && e.source === child && e.data?.type === 'alert-project-selection') accept(e.data);
  });
  if (standalone) {
    document.addEventListener('DOMContentLoaded', () => {
      document.title = I18n.t('alertDesign.studioWindow.title') + ' · Elitesand Pro';
      document.getElementById('alert-design-open').click();
      if(window.opener && !window.opener.closed)window.opener.postMessage({type:'alert-editor-ready'},location.origin);
    });
  } else {
    document.getElementById('audience-studio-open')?.addEventListener('click', () => launch());
  }
})();
