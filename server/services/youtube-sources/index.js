'use strict';

const { createYouTubeAudience } = require('../audience-youtube');
const { createOneComme } = require('./onecomme');
const { options, preferences } = require('./settings');

const factories = {
  manual:createYouTubeAudience, onecomme:createOneComme,
  streamerbot:deps=>require('./streamerbot').createStreamerBot(deps),
  streamelements:deps=>require('./streamelements').createStreamElements(deps),
};
const connected = new Set(['live','connecting','waiting','retrying']);
const fail = (code,status) => { throw Object.assign(new Error(code),{code,status}); };

function createYouTubeSources(deps) {
  const {onEvent,onStatus,now=Date.now,providers=factories} = deps;
  const saved = preferences(deps);
  const installer = providers.onecomme(deps);
  const idle = {state:'idle',code:'',videoId:'',nextAt:0,lastAt:0,lastTest:false};
  let view = {...idle,source:'onecomme',port:11180};
  let generation=0, current, closed=false, remembered=saved.exists(), persistent=false;
  const seen=new Set();
  function status() {
    let plugin;
    try { plugin = installer.installed(); } catch { plugin = 'conflict'; }
    return {...view,plugin,remembered,persistent};
  }
  function update(patch) {
    view={...view,...patch};
    onStatus?.();
  }
  function detach() {
    generation++;
    const previous=current;
    current=null;
    previous?.stop();
  }
  function forget() {
    if (!saved.forget()) {
      update({state:'error',code:'storage'});
      fail('STORE_UNAVAILABLE',503);
    }
    remembered=false;
  }
  function stop() {
    detach();
    forget();
    update(idle);
    return status();
  }
  function install() {
    if (connected.has(view.state) || remembered) fail('YOUTUBE_BUSY',409);
    try {
      installer.install();
      update({...idle,source:'onecomme',port:11180});
    } catch (err) {
      const code=['missingApp','conflict','unsupported'].includes(err?.code)?err.code:'installFailed';
      update({...idle,source:'onecomme',state:'error',code});
    }
    return status();
  }
  function run(config,restoring=false) {
    detach();
    const {source,port} = config;
    const ticket=generation;
    const active=()=>!closed && ticket===generation;
    let saveStarted=restoring, saveFailed=false;
    update({...idle,source,port:port||0,state:'connecting'});
    function indicate({state,code='',nextAt=0,videoId=''}) {
      if (!active()) return;
      update({state,code:code || (saveFailed?'storage':''),nextAt,videoId});
      if (state==='live' && config.remember && !saveStarted) {
        saveStarted=true;
        saved.save(config,active).catch(()=>false).then(ok=>{
          if (!active()) return;
          remembered=ok;
          saveFailed=!ok;
          if (!ok) saved.forget();
          update(ok?{}:{code:'storage'});
        });
      }
    }
    function receive(event,{test=false}={}) {
      if (!active() || event?.source!=='youtube' || !event.eventId ||
          !['membership','gift','superchat'].includes(event.type)) return;
      const key=JSON.stringify([!!test,event.type,event.eventId]);
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size>10000) seen.delete(seen.values().next().value);
      if (!test && !event.recovery && !String(event.eventId).startsWith('sim-')) {
        try { require('../usage-telemetry').recordFeature('youtube_alert'); } catch (_) { /* optional */ }
      }
      update({lastAt:now(),lastTest:!!test});
      onEvent(event,{test:!!test,provider:source});
    }
    try {
      current=providers[source]({...deps,onEvent:receive,onStatus:indicate});
      current.start(config);
    }
    catch {
      detach();
      update({state:'error',code:'invalid'});
    }
    return status();
  }
  function start(body) {
    const config=options(body);
    if (closed || remembered || connected.has(view.state)) fail('YOUTUBE_BUSY',409);
    if (config.remember && (config.token||config.password) && !persistent) fail('STORE_UNAVAILABLE',503);
    forget();
    return run(config);
  }
  function command(body) {
    if (body?.action==='stop' || (!body?.action && body?.stop===true)) return stop();
    if (body?.action==='install' && body.source==='onecomme') return install();
    if (body?.action==='connect') return start(body);
    if (!body?.action && body?.videoId) return start({...body,source:'manual'});
    fail('INVALID_YOUTUBE',400);
  }
  function close() {
    closed=true;
    detach();
    seen.clear();
  }
  const ready = (async()=>{
    const before=generation;
    const available=await saved.available().catch(()=>false);
    if (closed) return;
    if (available!==persistent) {persistent=available;update({});}
    if (!remembered || before!==generation) return;
    try {
      const config=await saved.read();
      if (!closed && before===generation) run(config,true);
    } catch {
      if (!closed && before===generation) update({state:'error',code:'storage'});
    }
  })();
  return {status,command,close,ready};
}

module.exports = { createYouTubeSources };
