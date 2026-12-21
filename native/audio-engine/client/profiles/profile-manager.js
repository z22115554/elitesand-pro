// SPDX-License-Identifier: MPL-2.0
'use strict';

// 把 Profile 套用到人聲引擎，並保證「改壞回得來」。
//
// 套用流程（apply）：
//   1. 從 store 讀出並驗證 Profile（JS 端第一道驗證）。
//   2. apply_preset（引擎第二道驗證；結構不同時引擎在區塊邊界暖機＋交叉淡化交換，不爆音）。
//   3. set_input_gain；Profile 有 monitorMix 時 set_monitor_mix。
//   4. 等 settleMs 後做健康檢查：引擎狀態不是 fault、故障次數沒有增加、get_fx 的效果順序與 Profile 相符、
//      目前的 preset id 是這個 Profile、最近的音量表數值有限。
//   5. 通過：store.markGood（寫「最後良好」完整內容與 state），發出 'applied'。
//      失敗（任何一步）：發出 'rollback'，改回上一個 Profile（它的完整內容在記憶體裡，不依賴檔案）；
//      上一個也失敗就用「最後良好」，再失敗用出廠講話；都失敗發出 'rollback_failed'。
// 自動化用的臨時變化（override）：在 Profile 的參數上疊加 { type, set:{…}, add:{…}, enabled }，
// 以 rampMs 分段送 set_effect（每段約 40 ms；引擎本身另有約 20 ms 的參數平滑），結束時以同樣方式回到 Profile 的值。
// 同一時間只有一個套用在進行；排隊的請求只保留最後一個。

const { EventEmitter } = require('events');
const { ProfileError, toEnginePreset } = require('./profile-schema');

const sleep = (ms, timers) => new Promise((r) => timers.setTimeout(r, ms));

class ProfileManager extends EventEmitter {
  /**
   * @param {object} opts
   * @param {import('./profile-store').ProfileStore} opts.store
   * @param {object} opts.client VocalEngineClient（或測試用的替身：request(cmd,args)、status()、getFx()、health()）
   * @param {number} [opts.settleMs=300]
   * @param {number} [opts.rampStepMs=40]
   * @param {{setTimeout:Function, clearTimeout:Function}} [opts.timers]
   */
  constructor(opts) {
    super();
    this.store = opts.store;
    this.client = opts.client;
    this.settleMs = opts.settleMs !== undefined ? opts.settleMs : 300;
    this.rampStepMs = opts.rampStepMs || 40;
    this.timers = opts.timers || { setTimeout, clearTimeout };
    this.active = null;       // 目前套用中的 Profile（完整內容）
    this.overrides = new Map();  // key → { changes, factor(0..1) }
    this.busy = Promise.resolve();
    this.lastMeters = null;
    this.fxIndex = new Map(); // effect type → index（來自 get_fx）
    this.rampTimer = null;
    if (this.client && typeof this.client.on === 'function') {
      this.client.on('meters', (m) => { this.lastMeters = m; });
    }
  }

  _queue(fn) {
    const run = this.busy.then(fn, fn);
    this.busy = run.catch(() => {});
    return run;
  }

  /** 套用 Profile（id 或完整內容）。成功回傳 { ok:true, profile }；失敗會先回退再丟出錯誤（帶 rollback 資訊）。 */
  apply(idOrProfile, { reason = 'manual' } = {}) {
    return this._queue(() => this._apply(idOrProfile, reason));
  }

  async _apply(idOrProfile, reason) {
    const profile = typeof idOrProfile === 'string' ? this.store.get(idOrProfile) : idOrProfile;
    const prev = this.active;
    try {
      const baseline = await this._faultCount();
      await this._send(profile);
      await this._check(profile, baseline);
    } catch (err) {
      const info = { failed: profile.id, reason: err.code || 'error', detail: err.message, to: null };
      this.emit('rollback', info);
      info.to = await this._recover(prev);
      const e = new ProfileError('apply_failed', `套用「${profile.name}」失敗（${err.message}），已回到「${info.to ? info.to.name : '（無）'}」`);
      e.rollback = { ...info, to: info.to ? info.to.id : null };
      throw e;
    }
    this.active = profile;
    this.overrides.clear();
    this.store.markGood(profile);
    this.emit('applied', { id: profile.id, name: profile.name, reason });
    return { ok: true, profile };
  }

  async _recover(prev) {
    const candidates = [];
    if (prev) candidates.push(prev);
    const lg = this.store.lastGood();
    const same = (a, b) => JSON.stringify({ ...a, readOnly: undefined }) === JSON.stringify({ ...b, readOnly: undefined });
    if (lg && (!prev || !same(lg, prev))) candidates.push(lg);
    try { candidates.push(this.store.get('factory-speech')); } catch (_) { /* ignore */ }
    for (const c of candidates) {
      try {
        const baseline = await this._faultCount();
        await this._send(c);
        await this._check(c, baseline);
        this.active = c;
        this.overrides.clear();
        this.emit('recovered', { id: c.id, name: c.name });
        return c;
      } catch (err) {
        this.emit('rollback_attempt_failed', { id: c.id, detail: err.message });
      }
    }
    this.active = null;
    this.emit('rollback_failed', { detail: '上一個、最後良好與出廠設定都套用失敗' });
    return null;
  }

  async _send(profile) {
    const r = await this.client.request('apply_preset', { preset: toEnginePreset(profile), presetId: profile.id });
    this._indexFx(r);
    await this.client.request('set_input_gain', { db: profile.inputGainDb || 0 });
    if (profile.monitorMix) await this.client.request('set_monitor_mix', profile.monitorMix);
    return r;
  }

  _indexFx(fx) {
    this.fxIndex.clear();
    if (fx && Array.isArray(fx.effects)) {
      for (const e of fx.effects) if (!this.fxIndex.has(e.type)) this.fxIndex.set(e.type, e.index);
    }
  }

  async _faultCount() {
    try {
      const h = await this.client.request('health', {});
      return typeof h.faults === 'number' ? h.faults : null;
    } catch (_) {
      return null;
    }
  }

  async _check(profile, before) {
    if (this.settleMs > 0) await sleep(this.settleMs, this.timers);
    const st = await this.client.request('status', {});
    if (st.state === 'fault') throw new ProfileError('health_fault', `引擎進入故障狀態${st.lastFault ? `：${st.lastFault.reason}` : ''}`);
    const h = await this.client.request('health', {});
    if (typeof h.faults === 'number' && typeof before === 'number' && h.faults > before) {
      throw new ProfileError('health_fault', `套用後引擎故障次數增加（${before} → ${h.faults}）`);
    }
    const fx = await this.client.request('get_fx', {});
    if (fx.preset !== profile.id) throw new ProfileError('health_mismatch', `引擎目前的設定是 ${fx.preset}，不是 ${profile.id}`);
    // Profile 的效果順序必須是引擎效果清單的子序列（引擎可能補上關閉的降噪或預設限幅器）
    const types = (fx.effects || []).map((e) => e.type);
    let j = 0;
    for (const t of types) if (j < profile.chain.length && profile.chain[j].type === t) j += 1;
    if (j !== profile.chain.length) throw new ProfileError('health_mismatch', '引擎的效果鏈與設定檔不符');
    this._indexFx(fx);
    const m = this.lastMeters;
    if (m && m.output) {
      for (const k of ['peak', 'rms', 'peakDb', 'rmsDb']) {
        if (k in m.output && m.output[k] !== null && typeof m.output[k] === 'number' && !Number.isFinite(m.output[k]) && m.output[k] !== -Infinity) {
          throw new ProfileError('health_meter', '輸出音量表出現非有限值');
        }
      }
    }
  }

  /** 引擎重啟後重新套用目前的 Profile（不解除靜音；那是 client 的安全規則）。 */
  reapply() {
    if (!this.active) return Promise.resolve(null);
    const p = this.active;
    return this._queue(async () => {
      await this._send(p);
      return p;
    });
  }

  // ---------- 臨時變化（自動化） ----------
  _effective(type) {
    const base = this.active && this.active.chain.find((e) => e.type === type);
    if (!base) return null;
    const eff = { ...base };
    for (const ov of this.overrides.values()) {
      for (const ch of ov.changes) {
        if (ch.type !== type) continue;
        for (const [k, v] of Object.entries(ch.set || {})) {
          if (typeof v === 'number' && typeof base[k] === 'number') eff[k] = eff[k] + (v - eff[k]) * ov.factor;
          else if (ov.factor >= 1) eff[k] = v;
        }
        for (const [k, v] of Object.entries(ch.add || {})) if (typeof eff[k] === 'number') eff[k] += v * ov.factor;
        if (typeof ch.enabled === 'boolean' && ov.factor > 0) eff.enabled = ch.enabled;
      }
    }
    return eff;
  }

  async _push(types) {
    for (const type of types) {
      const idx = this.fxIndex.get(type);
      const eff = this._effective(type);
      if (idx === undefined || !eff) continue;
      const params = { ...eff };
      delete params.type;
      const enabled = params.enabled;
      delete params.enabled;
      delete params.bands;
      await this.client.request('set_effect', { index: idx, params });
      if (typeof enabled === 'boolean') await this.client.request('set_effect_enabled', { index: idx, enabled });
    }
  }

  /**
   * 開始或更新一個臨時變化。changes：[{ type:'reverb', add:{mix:0.06}, set:{…}, enabled:true }]
   * 數值會被夾在引擎範圍內（引擎再夾一次）。
   */
  setOverride(key, changes, { rampMs = 400 } = {}) {
    return this._queue(() => this._ramp(key, changes, 1, rampMs));
  }

  clearOverride(key, { rampMs = 400 } = {}) {
    if (!this.overrides.has(key)) return Promise.resolve();
    return this._queue(() => this._ramp(key, this.overrides.get(key).changes, 0, rampMs));
  }

  async _ramp(key, changes, target, rampMs) {
    if (!this.active) return;
    let ov = this.overrides.get(key);
    if (!ov) {
      ov = { changes, factor: 0 };
      this.overrides.set(key, ov);
    } else if (target > 0) {
      ov.changes = changes;
    }
    const types = [...new Set(changes.map((c) => c.type))];
    const steps = Math.max(1, Math.round(rampMs / this.rampStepMs));
    const start = ov.factor;
    for (let i = 1; i <= steps; i += 1) {
      ov.factor = start + (target - start) * (i / steps);
      await this._push(types);
      if (i < steps) await sleep(this.rampStepMs, this.timers);
    }
    if (target === 0) {
      this.overrides.delete(key);
      await this._push(types);
    }
    this.emit('override', { key, active: target > 0 });
  }

  activeOverrides() {
    return [...this.overrides.entries()].map(([key, v]) => ({ key, factor: v.factor, changes: v.changes }));
  }
}

module.exports = { ProfileManager };
