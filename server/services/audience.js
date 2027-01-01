'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { dataDir } = require('../utils/app-paths');
const { atomicWriteRaw } = require('./atomic-store-file');
const { createAudienceLedger } = require('./audience-ledger');
const { classicChannels } = require('./audience-classic');
const { createAudienceArt } = require('./audience-art');
const { createYouTubeSources } = require('./youtube-sources');
const { formatAmount, toTwd, TWD_RATE, toDonationEvent } = require('./donation-tiers');
const E = require('../../public/js/alert-events');
const R = require('../../public/js/alert-routing');
const Activities = require('../../public/js/alert-activities');

const invalid = (code = 'INVALID_ROUTING', status = 400) => {
  throw Object.assign(new Error(code), { status, code });
};

function revision(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}
function compare(expected, value) {
  if (expected !== undefined && expected !== revision(value)) invalid('STALE_CONFIG',409);
}

// Only the provider indicators shown on the panel can invalidate its data.
// The socket carries an invalidation only. The authenticated panel reads the
// current indicators using the same projection on its next request.
function twitchIndicators(status) {
  return { twitch:status.audience, follow:{
    ready:status.followSubscriptionReady, authorized:status.followAuthorized,
  }};
}

// Only the host configures data sources. Published art, persistent accounting
// and replaceable, in-memory activity snapshots have independent lifetimes.
function createAudience({ directory = dataDir, show, designs, emit = () => {}, changed = () => {},
    sync = () => {}, getLocale, now = Date.now, timers = globalThis, examples, youtubeOptions } = {}) {
  const file = path.join(directory, 'audience-settings.json');
  const ledger = createAudienceLedger({ directory, now, types:E.inputs });
  const activities = Activities.create({ now });
  const art = createAudienceArt({ designs, getLocale, examples });
  const classic = classicChannels({show, designs, art, compare, invalid, getLocale});
  const activeIDs = new Map();
  const previewIDs = new WeakMap();
  let published = [];
  const cooldowns = new Map();
  const clocks = new Map();
  const cache = new Map();
  const owners = new Set();
  const seen = new Set();
  let settings = R.settings(), broken = false, faultCode = '', stopped = false;
  let boardTimer, dirtyTimer, activityTimer, previousOutput;
  try {
    if (fs.existsSync(file)) settings = R.settings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    broken = true;
    faultCode = 'STORE_UNAVAILABLE';
  }
  const youtube = createYouTubeSources({ ...youtubeOptions, directory, now, timers, getLocale,
    onEvent: (event, {test,provider}) => {
      // Only the adapter can identify a rehearsal. Raw events and public
      // preview requests cannot opt into support accounting.
      const raw = provider === 'onecomme' ? {...event, transientName:true} : event;
      if (!test) return ingest(raw);
      if (show.status().hidden) return;
      return dispatch({...raw,eventId:'sim-'+randomUUID()},true);
    }, onStatus:notify });

  function notify() {
    if (stopped || dirtyTimer != null) return;
    dirtyTimer = timers.setTimeout(() => { dirtyTimer = null; changed(); }, 200);
    dirtyTimer?.unref?.();
  }
  function fault(error) {
    const code = error?.code === 'LIMIT_EXCEEDED' ? error.code : 'STORE_UNAVAILABLE';
    if (code !== faultCode) { faultCode = code; notify(); }
  }
  function reloadGoals() {
    const goals = ledger.list();
    owners.clear();
    cache.clear();
    for (const goal of goals) {
      cache.set(goal.id, goal);
      if (goal.enabled) for (const input of goal.inputs) owners.add(input.type);
    }
  }
  function needs(type) { return !!settings.channels[type]?.enabled || owners.has(type); }
  function linked() {
    return [
      ...Object.values(settings.channels).flatMap(R.refs),
      ...Array.from(cache.values()).flatMap(g => [g.designId,g.celebrationId,g.creditsId,...(g.displays||[]).map(d=>d.designId)]),
    ].filter(id => id && !id.includes(':'));
  }
  function persist(raw) {
    if (broken) invalid('STORE_UNAVAILABLE', 503);
    const config = R.settings(raw);
    try {
      fs.mkdirSync(directory, {recursive:true});
      atomicWriteRaw(file, JSON.stringify(config));
    } catch (err) { fault(err); invalid('STORE_UNAVAILABLE', 503); }
    settings = config;
  }
  function saveChannel(type, value, expected) {
    if (E.native.includes(type)) return classic.save(type, value, expected);
    const spec = R.channel(type, value);
    compare(expected,settings.channels[type]);
    art.check(R.refs(spec));
    const old = settings.channels[type];
    persist({...settings, channels:{...settings.channels, [type]:spec}});
    if (!spec.enabled || old.key !== spec.key) activities.clear(type);
    cooldowns.delete(type);
    sync(spec.enabled && old.key !== spec.key ? type : undefined);
    refresh();
    return spec;
  }
  function saveLayout({ separate, expectedRevision } = {}) {
    compare(expectedRevision,settings.separate);
    if (typeof separate !== 'boolean') invalid();
    persist({...settings, separate});
    refresh();
    return {separate,revision:revision(separate)};
  }
  function shortcuts(value, expected) {
    compare(expected,settings.shortcuts);
    if (!Array.isArray(value)) invalid();
    persist({...settings, shortcuts:value});
    changed({shortcuts:settings.shortcuts});
    return settings.shortcuts;
  }
  let previousIndicators;
  function twitchChanged(status) {
    if (stopped) return;
    const next = JSON.stringify(twitchIndicators(status));
    if (previousIndicators === next) return;
    previousIndicators = next;
    notify();
  }
  function control(twitchStatus) {
    const library = art.library();
    const channels = {...classic.all(library), ...settings.channels};
    return {
      settings:{...settings,channels}, goals:[...cache.values()], activities:activities.snapshot(),
      revisions:{
        channels:Object.fromEntries(Object.entries(channels).map(([type,channel])=>[type,revision(channel)])),
        goals:Object.fromEntries(Array.from(cache,([id,g])=>[id,revision(R.goalSettings(g))])),
        shortcuts:revision(settings.shortcuts), layout:revision(settings.separate),
        scene:revision(published.map(row=>[row.id,row.token,row.placement])),
      },
      library, fault:faultCode, youtube:youtube.status(), serverNow:now(),
      ...(twitchStatus ? twitchIndicators(twitchStatus) : {}),
    };
  }
  function trigger(input) {
    const event = R.shortcuts([input])[0];
    return ingest({...event, type:'custom', source:'manual', at:now(), eventId:randomUUID()});
  }

  function goal(action, id, data = {}) {
    let result;
    if (data?.expectedRevision !== undefined) {
      compare(data.expectedRevision,R.goalSettings(cache.get(id || data.id)));
    }
    switch (action) {
      case 'save':
        art.check([data?.designId,data?.celebrationId,data?.creditsId,...(Array.isArray(data?.displays)?data.displays:[]).map(d=>d?.designId)]);
        result = ledger.save(data);
        break;
      case 'adjust': {
        const old = ledger.read(id);
        result = ledger.adjust(id, data.delta, {name:data.name,anonymous:data.anonymous});
        if (result.enabled && data.celebrate === true && result.celebrationId) {
          const crossed = [...result.milestones,result.target].filter(m => m > old.peak && m <= result.current);
          if (crossed.length) celebrate(result, Math.max(...crossed));
        }
        break;
      }
      case 'reset': result = ledger.reset(id); break;
      case 'undo': result = ledger.undo(id); break;
      case 'removeEntry': result = ledger.removeEntry(id, data.entryId); break;
      case 'remove': result = ledger.remove(id); break;
      default: invalid();
    }
    if (id) clocks.delete(id);
    const owner = result?.id || id;
    const before = cache.get(owner);
    const withdraw = ['remove','reset','undo','removeEntry'].includes(action) ||
      (before && action === 'save' && (!result.enabled || (before.showNames && !result.showNames)));
    if (withdraw || (before && before.creditsId !== result?.creditsId)) show.cancelAudience?.('credits:'+owner);
    if (withdraw) show.cancelAudience?.('goal:'+owner);
    reloadGoals();
    if (['save','remove'].includes(action)) sync();
    refresh();
    return result;
  }

  function normalize(raw) {
    const e = {...raw};
    if (e.type === 'bits') e.bits = e.bits ?? e.count ?? e.amount;
    if (e.type === 'reward') e.points = e.points ?? e.amount;
    if (['superchat','donation'].includes(e.type)) {
      const currency = String(e.currency || '').trim().toUpperCase();
      e.amountTwd = Object.hasOwn(TWD_RATE, currency) ? toTwd(e.amount,currency) : 0;
      e.amountText = formatAmount(e.amount,currency);
    }
    return e;
  }
  function celebrate(g, milestone) {
    const row = ledger.snapshot(g.id);
    if (!row) return;
    const design = art.resolve(g.celebrationId, 'milestone');
    if (design) show.handleAudience({
      type:'milestone', source:'goal', eventId:randomUUID(), anonymous:true,
      live:{ ...E.live(row), phase:'milestone', milestone, clockOrigin:now() },
    }, {design, fixed:true, owner:'goal:'+g.id});
  }
  function creditsPage({row,list,size}, page, time) {
    const pages = Math.max(1, Math.ceil(list.length/size));
    const start = (page-1)*size;
    return E.live({...R.values(row,row), phase:'credits', source:'goal', page, pages,
      people:list.length, entries:list.slice(start,start+size), clockOrigin:time});
  }
  function credits(id, stop = false, expected) {
    const owner = 'credits:'+id;
    if (stop) {
      show.cancelAudience(owner);
      return {ok:true};
    }
    const project = cache.get(id);
    compare(expected,R.goalSettings(project));
    if (!project?.enabled || !project.creditsId) invalid('INVALID_GOAL');
    const snapshot = ledger.credits(id);
    const design = art.resolve(project.creditsId, 'credits');
    if (!design) invalid('NOT_FOUND',404);
    let page = 1;
    const live = creditsPage(snapshot,page,now());
    // Freeze this run so a new contribution never shifts the page boundary.
    const sequence = { next:() => ++page <= live.pages ? creditsPage(snapshot,page,now()) : null };
    return show.handleAudience({
      type:'credits', source:'goal', eventId:randomUUID(), anonymous:true, live,
    }, {design, fixed:true, owner, sequence});
  }
  function observe(input, options) {
    if (!owners.has(input.type) || String(input.eventId || '').startsWith('sim-')) return false;
    // Local comment integrations contribute totals without retaining the
    // viewer's identity in the persistent goal ledger.
    const entry = input.transientName ? {...input,name:'',anonymous:true} : input;
    const result = ledger.ingest(normalize(entry), {recovery:input.recovery === true || options?.recovery === true});
    if (!result.changed) return false;
    for (const row of result.goals) {
      clocks.set(row.id, row.current - (cache.get(row.id)?.current || 0));
      cache.set(row.id,row);
    }
    schedule();
    for (const cue of result.celebrations) celebrate(cache.get(cue.id),cue.milestone);
    return true;
  }
  function recoverDonation(input) {
    if (String(input.eventId || '').startsWith('sim-')) return false;
    return observe({...toDonationEvent(input), type:'donation', at:input.at, currency:input.currency ?? 'TWD'}, {recovery:true});
  }
  function cooled(id, spec) {
    const last = cooldowns.get(id);
    return last != null && now() - last < spec.cooldownSec * 1000;
  }
  function notice(event, spec, match) {
    const anonymous = event.anonymous || !spec.showNames;
    const named = !anonymous && event.name;
    const title = event.title || art.title(event.type);
    return {
      ...event, title, anonymous:!!event.anonymous, name:named || '',
      message:spec.showMessage && !event.anonymous ? event.message : '',
      live:R.values({...event, title, key:event.key || ''}, spec),
    };
  }
  function duplicate(raw) {
    const id = [raw.type,raw.source,raw.eventId].join(':');
    if (seen.has(id)) return true;
    seen.add(id);
    if (seen.size > 4096) seen.delete(seen.values().next().value);
    return false;
  }
  function ingest(raw) {
    return dispatch(raw,false);
  }
  function dispatch(raw, rehearsal) {
    try {
      if (!raw || !needs(raw.type) && raw.type !== 'gift') return {ok:false,reason:'disabled'};
      if (E.activities.includes(raw.type)) return activity(raw);
      if (!raw.eventId || (String(raw.eventId).startsWith('sim-') && !rehearsal)) return {ok:false,reason:'invalid'};
      if (raw.type === 'gift' && raw.source === 'youtube') {
        if (duplicate(raw)) return {ok:false,reason:'duplicate'};
        if (raw.recovery) return {ok:false,reason:'recovery',credited:observe(raw,{recovery:true})};
        return show.handleSupport(raw);
      }
      if (!R.notices.includes(raw.type)) return {ok:false,reason:'invalid'};
      const event = normalize(raw);
      const credited = !rehearsal && observe(event);
      const id = rehearsal ? raw.eventId : [raw.type,raw.source,raw.eventId].join(':');
      if (duplicate(raw)) return {ok:false,reason:'duplicate'};
      const spec = settings.channels[event.type];
      const match = R.route(spec,event);
      if (!match || (!rehearsal && cooled(raw.type, spec)) || raw.recovery) return {ok:credited, credited, reason:!match?'unmatched':'cooldown'};
      const design = art.resolve(match.designId,event.type);
      const res = show.handleAudience({...notice(event,spec,match), eventId:id}, {design, fixed:!!match.designId});
      if (res.ok && !rehearsal) cooldowns.set(raw.type, now());
      return {...res, credited};
    } catch (err) { fault(err); return {ok:false,reason:'unavailable'}; }
  }
  function runCues({row, cues, removed}) {
    if (!row || removed || !cues?.length) return;
    const spec = settings.channels[row.type];
    for (const phase of cues) {
      const id = spec.cues[phase];
      if (!id || phase === 'progress' && cooled(row.type,spec)) continue;
      const design = art.resolve(id,row.type);
      if (!design) continue;
      const res = show.handleAudience({
        type:row.type, source:row.source, eventId:randomUUID(), anonymous:true,
        live:{...R.values(row,spec), phase},
      }, {design, fixed:true});
      if (res.ok && phase === 'progress') cooldowns.set(row.type,now());
    }
  }
  function tick() {
    const results = activities.tick();
    if (results.length) schedule();
    for (const result of results) runCues(result);
    if (!activities.snapshot().length && activityTimer != null) {
      timers.clearInterval(activityTimer);
      activityTimer = null;
    }
  }
  function activity(event) {
    const spec = settings.channels[event.type];
    if (!spec.enabled || !R.matches(event.type,spec.key,event)) return {ok:false, reason:'unmatched'};
    const result = activities.ingest(event);
    if (result.changed) {
      runCues(result);
      schedule();
      if (activityTimer == null) {
        activityTimer = timers.setInterval(() => { try { tick(); } catch (err) { fault(err); } }, 500);
        activityTimer?.unref?.();
      }
    }
    return {ok:!!result.changed};
  }

  const output = () => settings.separate ? 'standalone' : show.getSettings().output;
  function board(row, spec, id, type, time, draft = false) {
    const goal = type === 'goal';
    const live = R.values(row,spec);
    const last = live.entries.at(-1);
    if (!live.title) live.title = art.title(type);
    if (row.visualPhase) live.phase = row.visualPhase;
    if (goal) {
      live.phase = row.reached ? 'complete' : 'progress';
      live.source = 'goal';
      live.delta = row.delta || 0;
    }
    live.clockOrigin = time;
    const name = (last || live.leaders[0])?.name || '';
    return {
      id, kind:goal?'goals':'activities', placement:spec.placement,
      design:art.resolve(spec.designId,type,draft),
      expiresAt:row.expiresAt || 0, startedAt:row.startedAt || 0,
      payload:{eventType:type, name, anonymous:!name, n:row.total, live},
    };
  }
  function snapshot(destination = output()) {
    const time = now();
    if (destination !== output()) return {rows:[],serverNow:time};
    const rows = [];
    const used = new Set();
    const build = (row, spec, key, type) => {
      used.add(key);
      if (!activeIDs.has(key)) activeIDs.set(key,randomUUID());
      const view = board(row, spec, activeIDs.get(key), type, time);
      if (view.design) rows.push(view);
    };
    if (!show.status().hidden && !stopped) {
      try {
        if (cache.size) for (const row of ledger.snapshot()) {
          const data={...row,delta:clocks.get(row.id)};
          if (row.visible !== false) build(data,row,'goal:'+row.id,'goal');
          for (const [index,display] of (row.displays || []).entries()) {
            if (display.visible) build(data,{...display,showNames:row.showNames},'goal:'+row.id+':'+index,'goal');
          }
        }
      } catch (err) { fault(err); }
      try {
        for (const row of activities.snapshot()) {
          const spec = settings.channels[row.type];
          if (spec?.enabled) build(row,spec,row.type+':'+row.activityId,row.type);
        }
      } catch (err) { fault(err); }
    }
    for (const key of activeIDs.keys()) if (!used.has(key)) activeIDs.delete(key);
    published = art.publish(rows);
    return {rows:published, serverNow:time};
  }
  function refresh() {
    if (stopped) return;
    if (boardTimer != null) timers.clearTimeout(boardTimer);
    boardTimer = null;
    const destination = output();
    if (previousOutput && previousOutput !== destination) emit(previousOutput,{rows:[],serverNow:now()});
    const view = snapshot(destination);
    if (view.rows.length || previousOutput === destination) emit(destination,view);
    previousOutput = view.rows.length ? destination : null;
    notify();
  }
  function schedule() {
    if (stopped || boardTimer != null) return;
    boardTimer = timers.setTimeout(refresh, 100);
    boardTimer?.unref?.();
  }

  // Deliberately return a project to the authenticated panel, never register a
  // preview in the public scene registry, queue, ledger or service timers.
  // The arrangement preview borrows the last published references. It must
  // never allocate live IDs, change the queue or clear a scene token.
  function preview(input) {
    const view = rehearse(input);
    // Routes can change artwork solely from test values. Identify the resolved
    // project, not the settings that selected it. Preview keys never grant
    // access to a published scene, and unchanged meters keep their animation.
    for (const row of [view.row,...(view.companions || [])]) {
      if (!row.design) continue;
      if (!previewIDs.has(row.design)) previewIDs.set(row.design, randomUUID());
      row.artKey = previewIDs.get(row.design);
    }
    if (!input?.context || input.celebrate || input.credits || input.library ||
        (input.type !== 'goal' && !E.activities.includes(input.type))) return view;
    const ids = new Set();
    if (input.type === 'goal' && input.config?.id) {
      const key = 'goal:' + input.config.id;
      for (const [owner,id] of activeIDs) if (owner===key || owner.startsWith(key+':')) ids.add(id);
    }
    let order = published.length;
    view.references = [];
    for (const [i,row] of published.entries()) {
      if (ids.has(row.id) || input.type !== 'goal' && row.payload.eventType===input.type) {
        order = Math.min(order,i);
      } else {
        view.references.push({...row,order:i});
        if (input.type==='goal' && row.kind==='activities') order=Math.min(order,i);
      }
    }
    for (const row of [view.row,...(view.companions||[])]) {
      row.order = order - 1 + ((row.order || 0) + 1) / 10;
    }
    return view;
  }
  function rehearse(input) {
    const { type, config, phase, events } = input || {};
    const time = now();
    if (input?.library && E.events.includes(type)) {
      const id = input.library;
      art.check([id]);
      const sample = {...E.sample(),title:art.title(type),unit:'',message:'Hello!'};
      return {row:{id:'preview',kind:'alerts',placement:R.placement(),
        payload:E.message(type,sample),design:art.resolve(id,type,true)},serverNow:time};
    }
    if (type === 'goal') {
      const row = ledger.preview({...config, enabled:true},events || [],input.credits === true);
      art.check([row.designId,row.celebrationId,row.creditsId,...(row.displays || []).map(d=>d.designId)]);
      const selected = row.displays?.[input.display];
      const view = board(row,selected ? {...selected,showNames:row.showNames}:row,'preview',type,time,true);
      if (input.credits === true && row.creditsId) {
        const list = row.supporters;
        const size = row.creditsSize;
        const pages = Math.max(1,Math.ceil(list.length/size));
        const page = Math.min(pages,Math.max(1,Math.floor(E.number(input.page))));
        const live = creditsPage({row,list,size},page,time);
        view.payload = {eventType:'credits',anonymous:true,name:'',live};
        view.design = art.resolve(row.creditsId,'credits',true);
        view.placement = R.placement();
      } else if (input.celebrate && row.celebrationId) {
        const reached = [...row.milestones,row.target].filter(m => m <= row.current);
        view.payload.live.milestone = reached.length ? Math.max(...reached) : row.target;
        view.payload.live.phase = 'milestone';
        view.payload.eventType = 'milestone';
        view.design = art.resolve(row.celebrationId,'milestone',true);
        view.placement = R.placement();
      }
      const companions = [];
      if (input.assemble && !input.celebrate && !input.credits) {
        for (const [i,spec] of [row,...(row.displays || [])].entries()) {
          if (spec === (selected || row) || spec.visible === false) continue;
          const other = board(row,{...spec,showNames:row.showNames},'companion-'+i,type,time,true);
          if (other.design) companions.push({...other,order:i,viewIndex:i});
        }
        view.order = view.viewIndex = selected ? Number(input.display) + 1 : 0;
      }
      return {row:view, companions, serverNow:time};
    }
    if (E.native.includes(type)) {
      const sample = normalize({...E.sample(),message:'Hello!',amount:500,currency:'TWD',...input.sample,type});
      return {row:{id:'preview',kind:'alerts',placement:R.placement(),...classic.preview(type,config,sample)},serverNow:time};
    }
    const spec = R.channel(type,config);
    art.check(R.refs(spec));
    if (E.activities.includes(type)) {
      const sample = Activities.sample(type,phase,{at:time});
      const result = Activities.create({now:()=>time}).ingest(sample);
      if (!result.row) invalid();
      const view = board(result.row,spec,'preview',type,time,true);
      if (R.phases.includes(phase)) view.payload.live.phase=phase;
      if (input.celebrate && spec.cues[phase]) {
        view.design = art.resolve(spec.cues[phase],type,true);
        view.payload.live.phase = phase;
        view.placement = R.placement();
      }
      return {row:view, serverNow:time};
    }
    const test = E.sample();
    const sample = normalize({...test, title:art.title(type), message:'Hello!', amount:500,currency:'TWD', ...input.sample, type});
    const match = R.route({...spec,enabled:true},sample);
    const value = notice(sample,spec,match);
    return {row:{id:'preview',kind:'alerts',placement:R.placement(),
      payload:{...E.message(type,{...value,amount:value.amountText}), anonymous:value.anonymous, live:value.live},
      design:art.resolve(match?.designId || spec.designId,type,true)}, matched:!!match,serverNow:time};
  }
  function close() {
    stopped = true;
    if (dirtyTimer != null) timers.clearTimeout(dirtyTimer);
    if (boardTimer != null) timers.clearTimeout(boardTimer);
    if (activityTimer != null) timers.clearInterval(activityTimer);
    youtube.close();
    activities.clear();
    published = art.publish([]);
  }
  try { reloadGoals(); } catch (err) { fault(err); }
  const api = { control, twitchChanged, getShortcuts:()=>settings.shortcuts, needs, goal, credits, saveChannel, saveLayout, shortcuts, trigger, preview, youtube,
    observe, recoverDonation, ingest, snapshot, scene:art.scene, fault, refresh, visibilityChanged:refresh, close, tick };
  show.attachAudience(api);
  designs.bindAudience({linked, changed:refresh});
  if (cache.size) refresh();
  return api;
}

module.exports = { createAudience };
