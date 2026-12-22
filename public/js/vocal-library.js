// Local profiles never contain audio, device IDs, monitor mixes or OBS state.
(function (root) {
  'use strict';
  const presets = typeof module === 'object' ? require('./vocal-presets') : root.VocalPresets;
  const schema = typeof module === 'object' ? require('./vocal-fields') : root.VocalFields;
  const vx = (key, tw, vars) => globalThis.I18n?.vocal?.(key, tw, vars) ?? tw.replace(/\{(\w+)\}/g, (token,k)=>vars?.[k] ?? token);
  const fields = { tone: 6, body: 6, compression: 10, space: 40, echo: 30, trim: 6 };
  function number(value, min, max) {
    if (!Number.isFinite(value) || value < min || value > max) throw Error(vx('studio.error.range', '設定值超出範圍'));
    return value;
  }
  function clean(raw) {
    const base = presets.list.find(p => p.id === raw?.id);
    if (!base || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 32 ||
        /[\u0000-\u001f\u007f]/.test(raw.name) || !raw.knobs || typeof raw.knobs !== 'object' || Array.isArray(raw.knobs))
      throw Error(vx('studio.error.format', '人聲預設格式錯誤'));
    const knobs = {};
    for (const [key, max] of Object.entries(fields)) knobs[key] = number(raw.knobs[key] ?? 0, -max, max);
    const g = raw.gate;
    if (g && typeof g.enabled !== 'boolean') throw Error(vx('studio.error.gate', '噪音門設定錯誤'));
    const gate = g ? { enabled: g.enabled, thresholdDb: number(g.thresholdDb,-90,0), rangeDb: number(g.rangeDb,-90,0) } : null;
    const profile = { name: raw.name.trim(), id: base.id, knobs, gate, gain: number(raw.gain ?? 0,-24,12) };
    if (raw.studio !== undefined) profile.studio=cleanStudio(base.id,raw.studio);
    if (raw.detail !== undefined) {
      if (!profile.studio || !raw.detail || typeof raw.detail !== 'object') throw Error(vx('studio.error.detail', '音色微調格式錯誤'));
      profile.detail = {};
      for (const [k,v] of Object.entries(raw.detail)) {
        if (!Object.hasOwn(detailFields,k)) throw Error(vx('studio.error.unknownDetail', '未知音色微調'));
        const [,,lo,hi]=detailFields[k];
        profile.detail[k]=number(v,lo-hi,hi-lo);
      }
    }
    return profile;
  }
  function decode(text) {
    if (typeof text !== 'string' || text.length > 16384) throw Error(vx('studio.error.size', '檔案過大'));
    let doc;
    try { doc = JSON.parse(text); } catch { throw Error(vx('studio.error.read', '無法讀取預設檔')); }
    if (doc?.format !== 'elitesand-vocal-profile' || ![1,3].includes(doc.version) || (doc.version===3) !== !!doc.profile?.studio) throw Error(vx('studio.error.unsupported', '不支援的預設檔'));
    return clean(doc.profile);
  }
  function encode(profile) {
    return JSON.stringify({ format: 'elitesand-vocal-profile', version: profile.studio ? 3 : 1, profile: clean(profile) }, null, 2);
  }
  function create(id, gain = 0) {
    return clean({ id, gain, name: presets.list.find(p => p.id === id)?.name, knobs: {} });
  }
  // Keep factory names stable in saved profiles and native DSP messages.
  function toneName(profile) {
    const base = presets.list.find(p => p.id === profile.id);
    if (!base || profile.name !== base.name) return profile.name;
    return vx('studio.tone.'+base.id, base.name);
  }
  function toneDescription(profile) {
    const base = presets.list.find(p => p.id === profile.id);
    return base ? vx('studio.description.'+base.id, base.description) : '';
  }
  const detailFields = {
    clarity:['eq','gainDb',-18,18,0.5], size:['reverb','sizeMs',10,200,1],
    deess:['deesser','maxReductionDb',0,24,0.5], noise:['denoise','reductionDb',0,30,1],
  };
  const defaults = {
    denoise:{enabled:false,reductionDb:12,noiseWindowSec:2,freezeProfile:false},
    saturation:{enabled:false,driveDb:3,cutHz:100,toneHz:8000,mix:0.2,outputDb:0},
    echo:{pingPong:false}, reverb:{sizeMs:80,early:1.5,modulation:2,diffusion:0},
    limiter:{preLookaheadMs:0},
  };
  const find = (chain,type) => chain.find(e=>e.type===type);
  function studioChain(id, effects) {
    const list = presets.build(id).chain;
    list.splice(1,0,{type:'denoise'});
    list.splice(list.findIndex(e=>e.type==='doubler'),0,{type:'saturation'});
    const warnings = [];
    const nodes = effects === undefined ? list : schema.validateChain(effects,warnings);
    if (warnings.length || new Set(nodes.map(e=>e.type)).size !== list.length ||
        nodes.length !== list.length || nodes.at(-1).type !== 'limiter') throw Error(vx('studio.error.effects', '效果器設定不完整或超出範圍'));
    return nodes.map(node=>{
      const type = node.type;
      const e = {...defaults[type],...find(list,type),...node};
      if (type==='limiter' && (!e.enabled || !e.truePeak || e.lookaheadMs!==1.5 || e.ceilingDb>-.5))
        throw Error(vx('studio.error.limiter', '請保留安全限幅'));
      if (type === 'eq') {
        const extra = [80,750,4500,12000].map(frequencyHz =>
          ({type:'bell',enabled:false,frequencyHz,gainDb:0,q:1}));
        const bands = [...find(list,'eq').bands,...extra];
        e.bands = bands.map((b,i)=>({slopeDbPerOct:12,...b,...e.bands[i]}));
      }
      return e;
    });
  }
  function cleanStudio(id,raw) {
    if (!raw || !Array.isArray(raw.chain)) throw Error(vx('studio.error.pro', '無法讀取專業音色'));
    const tempo = number(raw.tempo ?? 120,40,260);
    const beats = raw.beats ?? 0;
    if (![0,.25,.5,.75,1,1.5,2,3,4].includes(beats)) throw Error(vx('studio.error.beat', '拍值錯誤'));
    return {chain:studioChain(id,raw.chain),tempo,beats};
  }
  function studio(raw) {
    const p = clean(raw);
    p.studio ??= {chain:studioChain(p.id),tempo:120,beats:0};
    if (p.gate) { Object.assign(find(p.studio.chain,'gate'),p.gate); p.gate = null; }
    return p;
  }
  function detailTarget(list,key) {
    const e = find(list,detailFields[key][0]);
    return key==='clarity' ? e.bands[2] : e;
  }
  function details(profile) {
    const p = studio(profile);
    const result = {};
    for (const [key,[,,min,max,step]] of Object.entries(detailFields)) {
      const e = detailTarget(p.studio.chain,key);
      const base = (key==='noise' || key==='deess') && !e.enabled ? 0 : e[detailFields[key][1]];
      const value = Math.max(min,Math.min(max,precise(base+(p.detail?.[key]||0))));
      result[key]={min,max,step,value,base};
    }
    return result;
  }
  function withDetail(profile,key,n) {
    if (!Object.hasOwn(detailFields,key)) throw Error(vx('studio.error.param', '未知音色參數'));
    const p = studio(profile);
    const {min,max,base} = details(p)[key];
    p.detail = {...p.detail,[key]:precise(number(n,min,max)-base)};
    return p;
  }
  function chain(profile) {
    const p = clean(profile);
    const {id,knobs,gate} = p;
    if (!p.studio) {
      const preset = presets.build(id,knobs);
      if (gate) Object.assign(find(preset.chain,'gate'),gate);
      return preset;
    }
    const list = p.studio.chain;
    const get = type=>find(list,type);
    if (gate) Object.assign(get('gate'),gate);
    const r = ranges(p);
    const bands = get('eq').bands;
    bands[0].gainDb=r.body.value;
    bands[3].gainDb=r.tone.value;
    get('compressor').thresholdDb=r.compression.value;
    get('limiter').inputGainDb=r.trim.value;
    for (const [type,k] of [['reverb','space'],['echo','echo']]) {
      const e = get(type);
      e.mix=r[k].value/100;
      if (knobs[k]) e.enabled=e.mix>0;
    }
    if (p.studio.beats) get('echo').timeMs=beatTime(p.studio.tempo,p.studio.beats);
    if (p.detail) {
      const d = details(p);
      for (const k of Object.keys(detailFields)) if (p.detail[k]) {
        const e = detailTarget(list,k);
        e[detailFields[k][1]]=d[k].value;
        if (k==='deess'||k==='noise') e.enabled = d[k].value>0;
      }
    }
    return {...presets.build(id),chain:list};
  }
  function beatTime(tempo,beats) { return Math.max(70,Math.min(1800,Math.round(60000*beats/tempo))); }
  function flatten(profile) {
    const p = studio(profile);
    p.studio.chain = chain(p).chain;
    delete p.detail;
    Object.keys(fields).forEach(k=>{p.knobs[k]=0;});
    return p;
  }
  // v1 只儲存相對差值。畫面以效果器的實際單位顯示，基值直接讀內建音色。
  const steps = { tone: 0.5, body: 0.5, compression: 1, space: 1, echo: 1, trim: 0.05 };
  function baseValues(id,studio) {
    const effects = studio?.chain || presets.list.find(p => p.id === id).chain;
    const effect = type => effects.find(e => e.type === type);
    const bands = effect('eq').bands;
    return {
      tone: bands[3].gainDb,
      body: bands[0].gainDb,
      compression: effect('compressor').thresholdDb,
      space: effect('reverb').mix * 100,
      echo: effect('echo').mix * 100,
      trim: effect('limiter').inputGainDb
    };
  }
  // 百分比與小數 dB 換算時去掉二進位浮點尾差，避免極值存回 v1 時越界。
  const precise = value => Number(value.toFixed(10)) || 0;
  // 增加壓縮量會降低閾值。舊版允許濕聲差值超過基值，DSP 在 0% 截斷。
  const direction = key => key === 'compression' ? -1 : 1;
  function rangeFor(key, base, delta) {
    const mix = key === 'space' || key === 'echo';
    const [lo,hi] = mix ? [0,100] : key==='compression' ? [-60,0] : key==='trim' ? [-12,24] : [-18,18];
    const min = precise(Math.max(lo, base - fields[key]));
    const max = precise(Math.min(hi, base + fields[key]));
    const value = precise(Math.max(min, Math.min(max, base + direction(key) * delta)));
    return { value, min, max, step: steps[key] };
  }
  function ranges(profile) {
    const { id, knobs, studio } = clean(profile);
    const base = baseValues(id,studio);
    return Object.fromEntries(Object.keys(fields).map(key => [key, rangeFor(key, base[key], knobs[key])]));
  }
  function withValue(profile, key, value) {
    if (typeof key !== 'string' || !Object.hasOwn(fields, key)) throw Error(vx('studio.error.voice', '未知人聲參數'));
    const next = clean(profile);
    const base = baseValues(next.id,next.studio)[key];
    const { min, max } = rangeFor(key, base, next.knobs[key]);
    next.knobs[key] = precise(direction(key) * (number(value, min, max) - base));
    return next;
  }
  const api = { toneName, toneDescription, studio, flatten, details, withDetail, beatTime, fields, clean, create, encode, decode, chain, ranges, withValue };
  if (typeof module === 'object') module.exports = api;
  else root.VocalLibrary = api;
})(globalThis);
