// SPDX-License-Identifier: MPL-2.0
'use strict';

// 人聲設定檔（Profile）的檔案格式、驗證與舊版轉換。
//
// 一個 Profile = 整條效果鏈的結構與所有參數＋輸入增益＋（可選）監聽混音，存成人看得懂的 JSON：
//   {
//     "format": "elitesand-vocal-profile", "version": 2,
//     "id": "p-…", "name": "…", "description": "…",
//     "createdAt": "ISO 時間", "updatedAt": "ISO 時間",
//     "inputGainDb": 0,
//     "monitorMix": null 或 {"dry": 0–2, "processed": 0–2, "wet": 0–2},
//     "chain": [ { "type": "highpass", "enabled": true, ... }, ... ]   ← 與引擎預設組的 chain 相同
//   }
// 舊版：version 1 = L2 的預設組檔（"format": "elitesand-vocal-chain"），讀進來時轉成 version 2。
// 驗證規則與引擎的預設組載入相同（dsp/preset.cpp）：語法、型別、不認得的效果或欄位 → 拒絕；
// 數值超出範圍 → 夾到範圍內並回報警告。引擎在套用時會再驗證一次（兩道防線）。
// 這個模組只做純資料處理，不碰檔案系統。

const PROFILE_FORMAT = 'elitesand-vocal-profile';
const PROFILE_VERSION = 2;
const CHAIN_FORMAT = 'elitesand-vocal-chain';
const MAX_BYTES = 256 * 1024;
const MAX_NAME = 60;
const MAX_DESCRIPTION = 500;

const MONITOR_KEYS = ['dry', 'processed', 'wet'];
const { MAX_CHAIN, FIELDS, ProfileError, isObj, cleanText, checkNumber, validateChain } =
  require('../../../../public/js/vocal-fields');

function validateMonitorMix(m, warnings) {
  if (m === null || m === undefined) return null;
  if (!isObj(m)) throw new ProfileError('bad_type', 'monitorMix：必須是物件或 null');
  const out = {};
  for (const [k, v] of Object.entries(m)) {
    if (!MONITOR_KEYS.includes(k)) throw new ProfileError('unknown_field', `monitorMix.${k}：不認得的欄位`);
    out[k] = checkNumber(`monitorMix.${k}`, v, 0, 2, warnings);
  }
  for (const k of MONITOR_KEYS) if (!(k in out)) out[k] = 0;
  return out;
}

function validateName(n, field = 'name') {
  if (typeof n !== 'string') throw new ProfileError('bad_type', `${field}：必須是字串`);
  const c = cleanText(n);
  if (!c) throw new ProfileError('bad_value', `${field}：不可為空`);
  if ([...c].length > MAX_NAME) throw new ProfileError('bad_value', `${field}：最多 ${MAX_NAME} 個字`);
  return c;
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

// 舊版 → 新版。每個函式把版本 n 轉成 n+1。
const MIGRATIONS = {
  // v1：L2 預設組檔（format elitesand-vocal-chain、version 1）
  1: (o) => ({
    format: PROFILE_FORMAT,
    version: 2,
    name: o.name,
    description: typeof o.description === 'string' ? o.description : '',
    inputGainDb: 0,
    monitorMix: null,
    chain: o.chain,
  }),
};

function detectVersion(o) {
  if (o.format === CHAIN_FORMAT && o.version === 1) return 1;
  if (o.format === PROFILE_FORMAT && Number.isInteger(o.version)) return o.version;
  return null;
}

/**
 * 驗證並正規化一個 Profile 物件（可以是舊版）。
 * @returns {{ profile: object, warnings: string[], migratedFrom: number|null }}
 */
function normalizeProfile(input, { requireId = false } = {}) {
  if (!isObj(input)) throw new ProfileError('bad_type', '最外層必須是物件');
  let o = input;
  let v = detectVersion(o);
  if (v === null) throw new ProfileError('bad_format', `format 必須是 "${PROFILE_FORMAT}"（或舊版的 "${CHAIN_FORMAT}"）`);
  if (v > PROFILE_VERSION) throw new ProfileError('too_new', `這個檔案是第 ${v} 版，比這個程式能讀的第 ${PROFILE_VERSION} 版新；請更新程式`);
  const migratedFrom = v < PROFILE_VERSION ? v : null;
  while (v < PROFILE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new ProfileError('bad_format', `無法從第 ${v} 版轉換`);
    if (v === 1) {
      const allowed = new Set(['format', 'version', 'name', 'description', 'chain']);
      for (const k of Object.keys(o)) if (!allowed.has(k)) throw new ProfileError('unknown_field', `${k}：不認得的欄位`);
    }
    o = m(o);
    v += 1;
  }
  const allowed = new Set(['format', 'version', 'id', 'name', 'description', 'createdAt', 'updatedAt', 'inputGainDb',
    'monitorMix', 'chain', 'exportedAt']);
  for (const k of Object.keys(o)) if (!allowed.has(k)) throw new ProfileError('unknown_field', `${k}：不認得的欄位`);
  const warnings = [];
  const out = { format: PROFILE_FORMAT, version: PROFILE_VERSION };
  if (o.id !== undefined) {
    if (typeof o.id !== 'string' || !ID_RE.test(o.id)) throw new ProfileError('bad_value', 'id：只能是小寫英數與減號（最多 64 字）');
    out.id = o.id;
  } else if (requireId) {
    throw new ProfileError('bad_value', 'id：必須提供');
  }
  out.name = validateName(o.name);
  if (o.description !== undefined) {
    if (typeof o.description !== 'string') throw new ProfileError('bad_type', 'description：必須是字串');
    out.description = String(o.description).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, MAX_DESCRIPTION);
  } else {
    out.description = '';
  }
  for (const k of ['createdAt', 'updatedAt']) {
    if (o[k] !== undefined) {
      if (typeof o[k] !== 'string' || Number.isNaN(Date.parse(o[k]))) throw new ProfileError('bad_value', `${k}：必須是 ISO 時間字串`);
      out[k] = new Date(o[k]).toISOString();
    }
  }
  out.inputGainDb = o.inputGainDb === undefined ? 0 : checkNumber('inputGainDb', o.inputGainDb, -60, 24, warnings);
  out.monitorMix = validateMonitorMix(o.monitorMix, warnings);
  out.chain = validateChain(o.chain, warnings);
  return { profile: out, warnings, migratedFrom };
}

/** 從文字解析（含大小上限）。 */
function parseProfileText(text, opts) {
  if (typeof text !== 'string') throw new ProfileError('bad_type', '內容必須是文字');
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new ProfileError('too_large', `檔案超過 ${MAX_BYTES / 1024} KiB`);
  let obj;
  try {
    obj = JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    throw new ProfileError('bad_json', `JSON 語法錯誤：${err.message}`);
  }
  return normalizeProfile(obj, opts);
}

/** 轉成引擎 apply_preset 用的預設組物件。 */
function toEnginePreset(profile) {
  return {
    format: CHAIN_FORMAT,
    version: 1,
    name: profile.name,
    description: profile.description || '',
    chain: profile.chain,
  };
}

function serializeProfile(profile) {
  const ordered = {
    format: PROFILE_FORMAT,
    version: PROFILE_VERSION,
    id: profile.id,
    name: profile.name,
    description: profile.description || '',
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    inputGainDb: profile.inputGainDb,
    monitorMix: profile.monitorMix,
    chain: profile.chain,
  };
  if (profile.exportedAt) ordered.exportedAt = profile.exportedAt;
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

module.exports = {
  PROFILE_FORMAT, PROFILE_VERSION, CHAIN_FORMAT, MAX_BYTES, MAX_CHAIN, FIELDS,
  ProfileError, normalizeProfile, parseProfileText, toEnginePreset, serializeProfile, validateName, cleanText, ID_RE,
};
