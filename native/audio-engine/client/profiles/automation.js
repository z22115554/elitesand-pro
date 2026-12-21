// SPDX-License-Identifier: MPL-2.0
'use strict';

// 自動切換的規則引擎（Node 端；Lab 用，不接進產品）。
//
// 輸入是事件：
//   { type: 'song_start', songId, profileId? }      歌曲開始（profileId：這首歌自己指定的；沒有就查 songProfiles，再沒有用 singProfile）
//   { type: 'song_end', songId? }                    歌曲結束
//   { type: 'section', name }                        段落變化（verse／prechorus／chorus／bridge／interlude／intro／outro…）
//   { type: 'singing', active: true|false }          此刻是否正在唱
//   { type: 'manual', profileId | null }             手動指定（null = 回到自動）
// 輸出是對 sink 的呼叫（通常是 ProfileManager）：
//   sink.apply(profileId, { reason })                       切換整個 Profile
//   sink.setOverride(key, changes, { rampMs })              疊加臨時變化（例如副歌殘響加一點）
//   sink.clearOverride(key, { rampMs })                     移除臨時變化（平滑回到 Profile 的值）
//
// 規則（每條可開關，參數可調）：
//   song-profile    歌曲開始 → 套用這首歌的 Profile
//   song-end-talk   歌曲結束 → 等 tailMs（讓殘響尾巴自然收掉）後套用講話 Profile
//   chorus-reverb   進入副歌 → 殘響 mix 加 addMix、decay 加 addDecaySec；離開副歌 → 平滑收回
//   phrase-tail     由唱轉為不唱 → 殘響短暫加長（保留句尾尾巴），holdMs 後收回
//   idle-gate       不唱持續 holdMs 以上 → 打開並收緊噪音門；一開始唱立刻放開
// 平滑：Profile 切換由引擎在區塊邊界暖機＋交叉淡化；臨時變化以 rampMs 分段送出；引擎參數另有平滑。
// 去抖動：段落事件 debounceMs 內只取最後一個；singing 由「持續多久」決定；Profile 切換至少間隔 minSwitchMs，
// 太密的請求合併成最後一個。手動指定時暫停所有自動化（並收回臨時變化），直到 manual null。
// 時鐘可注入（測試用模擬時鐘，見 SimClock）。

const { EventEmitter } = require('events');

const DEFAULT_CONFIG = {
  enabled: true,
  talkProfile: 'factory-speech',
  singProfile: 'factory-singing',
  songProfiles: {},           // songId → profileId
  debounceMs: 300,
  minSwitchMs: 1500,
  rules: {
    'song-profile': { enabled: true },
    'song-end-talk': { enabled: true, tailMs: 2500 },
    'chorus-reverb': { enabled: true, addMix: 0.06, addDecaySec: 0.4, rampMs: 800, sections: ['chorus'] },
    'phrase-tail': { enabled: true, addDecaySec: 0.8, addMix: 0.03, holdMs: 1200, rampInMs: 120, rampOutMs: 900 },
    'idle-gate': { enabled: true, holdMs: 1500, thresholdDb: -50, rangeDb: -18, rampMs: 300 },
  },
};

const RULE_IDS = Object.keys(DEFAULT_CONFIG.rules);
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SONG_ID_RE = /^[\w.:-]{1,128}$/;

function clampNum(v, lo, hi, dflt) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
}

/** 驗證並補齊設定（壞的欄位改用預設值，不會丟例外）。 */
function normalizeConfig(cfg) {
  const d = DEFAULT_CONFIG;
  const c = cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? cfg : {};
  const out = {
    enabled: typeof c.enabled === 'boolean' ? c.enabled : d.enabled,
    talkProfile: typeof c.talkProfile === 'string' && ID_RE.test(c.talkProfile) ? c.talkProfile : d.talkProfile,
    singProfile: typeof c.singProfile === 'string' && ID_RE.test(c.singProfile) ? c.singProfile : d.singProfile,
    songProfiles: {},
    debounceMs: clampNum(c.debounceMs, 0, 5000, d.debounceMs),
    minSwitchMs: clampNum(c.minSwitchMs, 0, 30000, d.minSwitchMs),
    rules: {},
  };
  if (c.songProfiles && typeof c.songProfiles === 'object') {
    let n = 0;
    for (const [song, pid] of Object.entries(c.songProfiles)) {
      if (n >= 5000) break;
      if (SONG_ID_RE.test(song) && typeof pid === 'string' && ID_RE.test(pid)) {
        out.songProfiles[song] = pid;
        n += 1;
      }
    }
  }
  const lim = {
    tailMs: [0, 10000], addMix: [-1, 1], addDecaySec: [-5, 5], rampMs: [0, 5000], holdMs: [0, 10000],
    rampInMs: [0, 5000], rampOutMs: [0, 5000], thresholdDb: [-90, 0], rangeDb: [-90, 0],
  };
  for (const id of RULE_IDS) {
    const src = c.rules && typeof c.rules[id] === 'object' && c.rules[id] ? c.rules[id] : {};
    const r = { ...d.rules[id] };
    if (typeof src.enabled === 'boolean') r.enabled = src.enabled;
    for (const k of Object.keys(r)) {
      if (lim[k]) r[k] = clampNum(src[k], lim[k][0], lim[k][1], r[k]);
    }
    if (id === 'chorus-reverb' && Array.isArray(src.sections)) {
      r.sections = src.sections.filter((s) => typeof s === 'string' && /^[\w-]{1,32}$/.test(s)).slice(0, 16);
    }
    out.rules[id] = r;
  }
  return out;
}

/** 模擬時鐘：advance(ms) 依時間順序觸發計時器。 */
class SimClock {
  constructor() {
    this.t = 0;
    this.timers = [];
    this.seq = 0;
  }
  now() { return this.t; }
  setTimeout(fn, ms) {
    const id = ++this.seq;
    this.timers.push({ id, at: this.t + Math.max(0, ms), fn });
    return id;
  }
  clearTimeout(id) { this.timers = this.timers.filter((x) => x.id !== id); }
  async advance(ms) {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.t = next.at;
      next.fn();
      // 讓 promise 鏈有機會跑完（sink 可能是 async）
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    }
    this.t = end;
  }
}

const realClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

class AutomationEngine extends EventEmitter {
  /**
   * @param {object} opts
   * @param {object} opts.sink { apply(id,{reason}), setOverride(key,changes,{rampMs}), clearOverride(key,{rampMs}) }
   * @param {object} [opts.config]
   * @param {object} [opts.clock] { now, setTimeout, clearTimeout }
   */
  constructor({ sink, config, clock } = {}) {
    super();
    this.sink = sink;
    this.clock = clock || realClock;
    this.config = normalizeConfig(config);
    this.log = [];
    this.state = { song: null, section: null, singing: false, manual: null, profile: null };
    this.timers = {};
    this.pendingProfile = null;
    this.lastSwitchAt = -Infinity;
    this.activeOverrides = new Set();
  }

  setConfig(cfg) {
    this.config = normalizeConfig(cfg);
    this._note('config', '設定已更新');
    return this.config;
  }

  setSongProfile(songId, profileId) {
    if (!SONG_ID_RE.test(String(songId))) throw new Error('songId 格式不對');
    const sp = { ...this.config.songProfiles };
    if (profileId === null || profileId === undefined || profileId === '') delete sp[songId];
    else if (ID_RE.test(profileId)) sp[songId] = profileId;
    else throw new Error('profileId 格式不對');
    this.config = normalizeConfig({ ...this.config, songProfiles: sp });
    return this.config.songProfiles;
  }

  _note(kind, detail, extra = {}) {
    const e = { t: this.clock.now(), kind, detail, ...extra };
    this.log.push(e);
    if (this.log.length > 500) this.log.splice(0, this.log.length - 500);
    this.emit('decision', e);
  }

  _rule(id) { return this.config.enabled && this.config.rules[id] && this.config.rules[id].enabled; }

  _timer(name, ms, fn) {
    if (this.timers[name]) this.clock.clearTimeout(this.timers[name]);
    this.timers[name] = this.clock.setTimeout(() => {
      delete this.timers[name];
      fn();
    }, ms);
  }

  _cancel(name) {
    if (this.timers[name]) {
      this.clock.clearTimeout(this.timers[name]);
      delete this.timers[name];
    }
  }

  _call(fn, what) {
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch((err) => this._note('error', `${what} 失敗：${err.message}`));
    } catch (err) {
      this._note('error', `${what} 失敗：${err.message}`);
    }
  }

  _requestProfile(id, reason) {
    if (!id) return;
    this.pendingProfile = { id, reason };
    const wait = this.lastSwitchAt + this.config.minSwitchMs - this.clock.now();
    if (wait > 0) {
      this._note('defer', `切換到 ${id} 延後 ${Math.round(wait)} ms（避免太頻繁）`);
      this._timer('switch', wait, () => this._flushProfile());
    } else {
      this._flushProfile();
    }
  }

  _flushProfile() {
    const p = this.pendingProfile;
    this.pendingProfile = null;
    if (!p) return;
    if (this.state.manual && p.reason !== 'manual') return;
    if (p.id === this.state.profile) return;
    this.lastSwitchAt = this.clock.now();
    this.state.profile = p.id;
    this.activeOverrides.clear();  // 換 Profile 時 manager 會清掉臨時變化
    this._note('profile', `套用 ${p.id}（${p.reason}）`, { profileId: p.id });
    this._call(() => this.sink.apply(p.id, { reason: `auto:${p.reason}` }), `套用 ${p.id}`);
  }

  _override(key, changes, rampMs) {
    this.activeOverrides.add(key);
    this._note('override', `開始 ${key}`, { key });
    this._call(() => this.sink.setOverride(key, changes, { rampMs }), `臨時變化 ${key}`);
  }

  _clear(key, rampMs) {
    if (!this.activeOverrides.has(key)) return;
    this.activeOverrides.delete(key);
    this._note('override_end', `結束 ${key}`, { key });
    this._call(() => this.sink.clearOverride(key, { rampMs }), `收回 ${key}`);
  }

  /** 處理一個事件。不合法的事件會被記錄並忽略（不丟例外）。 */
  handle(ev) {
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string') {
      this._note('ignored', '事件格式不對');
      return;
    }
    this._note('event', ev.type, { event: ev });
    switch (ev.type) {
      case 'manual': return this._manual(ev);
      case 'song_start': return this._songStart(ev);
      case 'song_end': return this._songEnd(ev);
      case 'section': return this._section(ev);
      case 'singing': return this._singing(ev);
      default: this._note('ignored', `不認得的事件 ${ev.type}`);
    }
    return undefined;
  }

  _manual(ev) {
    if (ev.profileId === null || ev.profileId === undefined || ev.profileId === '') {
      this.state.manual = null;
      this._note('manual', '回到自動');
      // 依目前狀態重新決定
      if (this.state.song) this._requestProfile(this._songProfile(this.state.song, null), 'resume');
      else this._requestProfile(this.config.talkProfile, 'resume');
      return;
    }
    if (typeof ev.profileId !== 'string' || !ID_RE.test(ev.profileId)) {
      this._note('ignored', 'manual.profileId 格式不對');
      return;
    }
    this.state.manual = ev.profileId;
    for (const k of [...this.activeOverrides]) this._clear(k, 200);
    for (const n of Object.keys(this.timers)) this._cancel(n);
    this.pendingProfile = { id: ev.profileId, reason: 'manual' };
    this._flushProfile();
  }

  _songProfile(songId, explicit) {
    if (explicit && ID_RE.test(explicit)) return explicit;
    if (songId && this.config.songProfiles[songId]) return this.config.songProfiles[songId];
    return this.config.singProfile;
  }

  _songStart(ev) {
    this.state.song = typeof ev.songId === 'string' ? ev.songId : 'unknown';
    this.state.section = null;
    this._cancel('songEnd');
    if (this.state.manual || !this._rule('song-profile')) return;
    this._requestProfile(this._songProfile(this.state.song, ev.profileId), 'song_start');
  }

  _songEnd() {
    this.state.song = null;
    this.state.section = null;
    this._cancel('section');
    if (this.state.manual) return;
    this._clear('chorus-reverb', 600);
    if (!this._rule('song-end-talk')) return;
    const r = this.config.rules['song-end-talk'];
    this._note('wait', `等 ${r.tailMs} ms 讓殘響收尾再切回講話`);
    this._timer('songEnd', r.tailMs, () => this._requestProfile(this.config.talkProfile, 'song_end'));
  }

  _section(ev) {
    const name = typeof ev.name === 'string' ? ev.name.slice(0, 32) : '';
    this._timer('section', this.config.debounceMs, () => {
      if (this.state.section === name) return;
      this.state.section = name;
      this._note('section', `段落 ${name}`);
      if (this.state.manual || !this._rule('chorus-reverb')) return;
      const r = this.config.rules['chorus-reverb'];
      if (r.sections.includes(name)) {
        this._override('chorus-reverb', [{ type: 'reverb', add: { mix: r.addMix, decaySec: r.addDecaySec } }], r.rampMs);
      } else {
        this._clear('chorus-reverb', r.rampMs);
      }
    });
  }

  _singing(ev) {
    const active = !!ev.active;
    if (active === this.state.singing) return;
    this.state.singing = active;
    if (this.state.manual) return;
    const tail = this.config.rules['phrase-tail'];
    const gate = this.config.rules['idle-gate'];
    if (active) {
      this._cancel('idle');
      this._cancel('tail');
      this._clear('idle-gate', 30);    // 一開口就放開（不能切到第一個字）
      this._clear('phrase-tail', tail.rampOutMs);
      return;
    }
    if (this._rule('phrase-tail') && this.state.song) {
      this._override('phrase-tail', [{ type: 'reverb', add: { decaySec: tail.addDecaySec, mix: tail.addMix } }], tail.rampInMs);
      this._timer('tail', tail.holdMs, () => this._clear('phrase-tail', tail.rampOutMs));
    }
    if (this._rule('idle-gate')) {
      this._timer('idle', gate.holdMs, () => {
        if (this.state.singing || this.state.manual) return;
        this._override('idle-gate', [{ type: 'gate', enabled: true, set: { thresholdDb: gate.thresholdDb, rangeDb: gate.rangeDb } }], gate.rampMs);
      });
    }
  }

  snapshot() {
    return {
      config: this.config,
      state: { ...this.state, overrides: [...this.activeOverrides] },
      log: this.log.slice(-100),
    };
  }

  dispose() {
    for (const n of Object.keys(this.timers)) this._cancel(n);
  }
}

module.exports = { AutomationEngine, SimClock, normalizeConfig, DEFAULT_CONFIG, RULE_IDS };
