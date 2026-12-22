// SPDX-License-Identifier: MPL-2.0
// Shared by the native lab profile store and the desktop editor.
(function(root) {
'use strict';
const MAX_CHAIN = 12;
const vx = (key, tw, vars) => globalThis.I18n?.vocal?.(key, tw, vars) ?? tw.replace(/\{(\w+)\}/g, (token,k)=>vars?.[k] ?? token);
// 每種效果的欄位與範圍（與 dsp/preset.cpp 的 visitSpec 一致）。
// [kind, lo, hi]；kind：'n' 數字、'b' 布林、'slope' 6/12/18/24、'bands' EQ 段落陣列
const FIELDS = {
  highpass: { enabled: ['b'], frequencyHz: ['n', 20, 1000], slopeDbPerOct: ['slope'] },
  gate: {
    enabled: ['b'], thresholdDb: ['n', -90, 0], hysteresisDb: ['n', 0, 24], rangeDb: ['n', -90, 0], ratio: ['n', 1, 50],
    attackMs: ['n', 0.05, 50], holdMs: ['n', 0, 2000], releaseMs: ['n', 5, 3000],
  },
  compressor: {
    enabled: ['b'], thresholdDb: ['n', -60, 0], ratio: ['n', 1, 20], kneeDb: ['n', 0, 24], attackMs: ['n', 0.1, 200],
    releaseMs: ['n', 5, 2000], makeupDb: ['n', -12, 24],
  },
  deesser: {
    enabled: ['b'], frequencyHz: ['n', 2000, 12000], thresholdDb: ['n', -60, 0], ratio: ['n', 1, 20],
    maxReductionDb: ['n', 0, 24], attackMs: ['n', 0.05, 20], releaseMs: ['n', 5, 500],
  },
  eq: { enabled: ['b'], outputGainDb: ['n', -18, 18], bands: ['bands'] },
  reverb: {
    enabled: ['b'], preDelayMs: ['n', 0, 250], decaySec: ['n', 0.2, 10], hfDecayRatio: ['n', 0.1, 1], lowCutHz: ['n', 20, 1000],
    highCutHz: ['n', 1000, 20000], mix: ['n', 0, 1], width: ['n', 0, 1], wetOnly: ['b'], sizeMs: ['n', 10, 200],
    early: ['n', 0, 2.5], modulation: ['n', 0, 50], diffusion: ['n', 0, 1],
  },
  limiter: {
    enabled: ['b'], ceilingDb: ['n', -24, 0], releaseMs: ['n', 1, 1000], inputGainDb: ['n', -12, 24],
    lookaheadMs: ['n', 0.1, 10], truePeak: ['b'], preLookaheadMs: ['n', 0, 10],
  },
  denoise: { enabled: ['b'], reductionDb: ['n', 0, 30], noiseWindowSec: ['n', 1, 10], freezeProfile: ['b'] },
  doubler: { enabled: ['b'], mix: ['n', 0, 1], depthMs: ['n', 2, 50], detuneCents: ['n', 1, 50], stereo: ['n', 0, 1.5] },
  saturation: {
    enabled: ['b'], driveDb: ['n', -12, 40], toneHz: ['n', 100, 20000], cutHz: ['n', 20, 500], mix: ['n', 0, 1],
    outputDb: ['n', -12, 12],
  },
  echo: { enabled: ['b'], timeMs: ['n', 70, 1800], feedback: ['n', 0, 0.95], toneHz: ['n', 300, 8000], flutter: ['n', 0, 1], mix: ['n', 0, 1], pingPong: ['b'] },
};
const BAND_FIELDS = { enabled: ['b'], type: ['bandType'], frequencyHz: ['n', 20, 20000], gainDb: ['n', -18, 18], q: ['n', 0.1, 10], slopeDbPerOct: ['cutSlope'] };
const BAND_TYPES = new Set(['lowShelf', 'bell', 'highShelf', 'lowpass', 'highpass']);

class ProfileError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ProfileError';
    this.code = code;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fmt = (v) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6))));

function cleanText(s) {
  // 去掉控制字元（換行、tab 也去掉），前後空白
  return String(s).replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

function checkNumber(path, v, lo, hi, warnings) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProfileError('bad_type', vx('studio.field.finite', '{path}：必須是有限的數字', {path}));
  if (v < lo || v > hi) {
    const c = Math.min(hi, Math.max(lo, v));
    warnings.push(vx('studio.field.clamp', '{path} = {value} 超出範圍 {min}–{max}，已夾成 {result}', {path, value:fmt(v), min:fmt(lo), max:fmt(hi), result:fmt(c)}));
    return c;
  }
  return v;
}

function validateEffect(e, path, warnings) {
  if (!isObj(e)) throw new ProfileError('bad_type', vx('studio.field.object', '{path}：必須是物件', {path}));
  const type = e.type;
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(FIELDS, type)) {
    const separator = ['en','ko'].includes(root.I18n?.current?.()) ? ', ' : '、';
    throw new ProfileError('unknown_effect', vx('studio.field.choice', '{path}：必須是 {types} 之一', {
      path:path+'.type', types:Object.keys(FIELDS).join(separator)
    }));
  }
  const spec = FIELDS[type];
  const out = { type };
  for (const [k, v] of Object.entries(e)) {
    if (k === 'type') continue;
    const f = spec[k];
    if (!Object.hasOwn(spec,k)) throw new ProfileError('unknown_field', vx('studio.field.unknown', '{path}：不認得的欄位', {path:path+'.'+k}));
    const p = `${path}.${k}`;
    if (f[0] === 'b') {
      if (typeof v !== 'boolean') throw new ProfileError('bad_type', vx('studio.field.boolean', '{path}：必須是 true 或 false', {path:p}));
      out[k] = v;
    } else if (f[0] === 'n') {
      out[k] = checkNumber(p, v, f[1], f[2], warnings);
    } else if (f[0] === 'slope') {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProfileError('bad_type', vx('studio.field.number', '{path}：必須是數字', {path:p}));
      const allowed = [6, 12, 18, 24];
      let best = 12;
      for (const a of allowed) if (Math.abs(v - a) < Math.abs(v - best)) best = a;
      if (best !== v) warnings.push(vx('studio.field.slope', '{path} = {value} 不是 6／12／18／24，已改成 {result}', {path:p, value:fmt(v), result:best}));
      out[k] = best;
    } else if (f[0] === 'bands') {
      if (!Array.isArray(v)) throw new ProfileError('bad_type', vx('studio.field.array', '{path}：必須是陣列', {path:p}));
      if (v.length > 8) throw new ProfileError('too_many', vx('studio.field.bands', '{path}：最多 8 段', {path:p}));
      out[k] = v.map((b, i) => {
        const bp = `${p}[${i}]`;
        if (!isObj(b)) throw new ProfileError('bad_type', vx('studio.field.object', '{path}：必須是物件', {path:bp}));
        const ob = {};
        for (const [bk, bv] of Object.entries(b)) {
          const bf = BAND_FIELDS[bk], field = bp+'.'+bk;
          if (!Object.hasOwn(BAND_FIELDS,bk)) throw new ProfileError('unknown_field', vx('studio.field.unknown', '{path}：不認得的欄位', {path:field}));
          if (bf[0] === 'b') {
            if (typeof bv !== 'boolean') throw new ProfileError('bad_type', vx('studio.field.boolean', '{path}：必須是 true 或 false', {path:field}));
            ob[bk] = bv;
          } else if (bf[0] === 'bandType') {
            if (!BAND_TYPES.has(bv)) throw new ProfileError('bad_value', vx('studio.field.filter', '{path}：必須是 lowShelf、bell、highShelf、lowpass 或 highpass', {path:field}));
            ob[bk] = bv;
          } else if (bf[0] === 'cutSlope') {
            if (bv !== 12 && bv !== 24) throw new ProfileError('bad_value', vx('studio.field.cut', '{path}：必須是 12 或 24', {path:field}));
            ob[bk] = bv;
          } else {
            ob[bk] = checkNumber(field, bv, bf[1], bf[2], warnings);
          }
        }
        return ob;
      });
    }
  }
  return out;
}

function validateChain(chain, warnings) {
  if (!Array.isArray(chain)) throw new ProfileError('bad_type', vx('studio.field.array', '{path}：必須是陣列', {path:'chain'}));
  if (chain.length === 0 || chain.length > MAX_CHAIN) throw new ProfileError('bad_length', vx('studio.field.chain', 'chain：必須有 1–{max} 個效果', {max:MAX_CHAIN}));
  return chain.map((e, i) => validateEffect(e, `chain[${i}]`, warnings));
}


const api = { MAX_CHAIN, FIELDS, BAND_FIELDS, BAND_TYPES, ProfileError, isObj, cleanText, checkNumber, validateChain };
if (typeof module === 'object') module.exports = api;
else root.VocalFields = api;
})(globalThis);
