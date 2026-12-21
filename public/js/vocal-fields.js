// SPDX-License-Identifier: MPL-2.0
// Shared by the native lab profile store and the desktop editor.
(function(root) {
'use strict';
const MAX_CHAIN = 12;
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
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProfileError('bad_type', `${path}：必須是有限的數字`);
  if (v < lo || v > hi) {
    const c = Math.min(hi, Math.max(lo, v));
    warnings.push(`${path} = ${fmt(v)} 超出範圍 ${fmt(lo)}–${fmt(hi)}，已夾成 ${fmt(c)}`);
    return c;
  }
  return v;
}

function validateEffect(e, path, warnings) {
  if (!isObj(e)) throw new ProfileError('bad_type', `${path}：必須是物件`);
  const type = e.type;
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(FIELDS, type)) {
    throw new ProfileError('unknown_effect', `${path}.type：必須是 ${Object.keys(FIELDS).join('、')} 之一`);
  }
  const spec = FIELDS[type];
  const out = { type };
  for (const [k, v] of Object.entries(e)) {
    if (k === 'type') continue;
    const f = spec[k];
    if (!Object.hasOwn(spec,k)) throw new ProfileError('unknown_field', `${path}.${k}：不認得的欄位`);
    const p = `${path}.${k}`;
    if (f[0] === 'b') {
      if (typeof v !== 'boolean') throw new ProfileError('bad_type', `${p}：必須是 true 或 false`);
      out[k] = v;
    } else if (f[0] === 'n') {
      out[k] = checkNumber(p, v, f[1], f[2], warnings);
    } else if (f[0] === 'slope') {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProfileError('bad_type', `${p}：必須是數字`);
      const allowed = [6, 12, 18, 24];
      let best = 12;
      for (const a of allowed) if (Math.abs(v - a) < Math.abs(v - best)) best = a;
      if (best !== v) warnings.push(`${p} = ${fmt(v)} 不是 6／12／18／24，已改成 ${best}`);
      out[k] = best;
    } else if (f[0] === 'bands') {
      if (!Array.isArray(v)) throw new ProfileError('bad_type', `${p}：必須是陣列`);
      if (v.length > 8) throw new ProfileError('too_many', `${p}：最多 8 段`);
      out[k] = v.map((b, i) => {
        const bp = `${p}[${i}]`;
        if (!isObj(b)) throw new ProfileError('bad_type', `${bp}：必須是物件`);
        const ob = {};
        for (const [bk, bv] of Object.entries(b)) {
          const bf = BAND_FIELDS[bk];
          if (!Object.hasOwn(BAND_FIELDS,bk)) throw new ProfileError('unknown_field', `${bp}.${bk}：不認得的欄位`);
          if (bf[0] === 'b') {
            if (typeof bv !== 'boolean') throw new ProfileError('bad_type', `${bp}.${bk}：必須是 true 或 false`);
            ob[bk] = bv;
          } else if (bf[0] === 'bandType') {
            if (!BAND_TYPES.has(bv)) throw new ProfileError('bad_value', `${bp}.${bk}：必須是 lowShelf、bell、highShelf、lowpass 或 highpass`);
            ob[bk] = bv;
          } else if (bf[0] === 'cutSlope') {
            if (bv !== 12 && bv !== 24) throw new ProfileError('bad_value', `${bp}.${bk}：必須是 12 或 24`);
            ob[bk] = bv;
          } else {
            ob[bk] = checkNumber(`${bp}.${bk}`, bv, bf[1], bf[2], warnings);
          }
        }
        return ob;
      });
    }
  }
  return out;
}

function validateChain(chain, warnings) {
  if (!Array.isArray(chain)) throw new ProfileError('bad_type', 'chain：必須是陣列');
  if (chain.length === 0 || chain.length > MAX_CHAIN) throw new ProfileError('bad_length', `chain：必須有 1–${MAX_CHAIN} 個效果`);
  return chain.map((e, i) => validateEffect(e, `chain[${i}]`, warnings));
}


const api = { MAX_CHAIN, FIELDS, BAND_FIELDS, BAND_TYPES, ProfileError, isObj, cleanText, checkNumber, validateChain };
if (typeof module === 'object') module.exports = api;
else root.VocalFields = api;
})(globalThis);
