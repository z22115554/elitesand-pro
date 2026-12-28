// SPDX-License-Identifier: MPL-2.0
'use strict';

// Elitesand Audio Lab：人聲引擎的 Node 薄客戶端（L1，整合後也包含 L2 效果鏈與軟體監聽的指令）。
// 啟動引擎子程序、說逐行 JSON 協定 v1、送心跳、在引擎當掉或卡住時重啟。
// 安全規則：重啟後一律維持靜音，這個模組永遠不會自己送 confirm_unmute；
// 只有呼叫端明確呼叫 confirmUnmute() 才會解除，而且帶的是「目前」引擎回報的 generation。
// 這一輪不接進 Electron 主程式、面板或安裝包。

const { spawn: defaultSpawn } = require('child_process');
const { EventEmitter } = require('events');

const PROTOCOL_VERSION = 1;

class EngineError extends Error {
  constructor(code, message, deviceReason) {
    super(message || code);
    this.name = 'EngineError';
    this.code = code;
    if (code === 'device_error' && typeof deviceReason === 'string') this.deviceReason = deviceReason;
  }
}

class VocalEngineClient extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.enginePath 引擎執行檔路徑
   * @param {string[]} [options.args] 額外參數（例如模擬後端）
   * @param {number} [options.heartbeatMs=1000] 送 ping 的間隔
   * @param {number} [options.engineHeartbeatTimeoutMs=4000] 引擎端：多久沒收到父程序訊息就靜音
   * @param {number} [options.responseTimeoutMs=3000] 單一請求逾時
   * @param {number} [options.maxMissedHeartbeats=3] 連續幾次 ping 沒回應就判定卡住
   * @param {number[]} [options.restartBackoffMs] 重啟退避
   * @param {number} [options.maxRestarts=5] restartWindowMs 內最多重啟幾次
   * @param {number} [options.restartWindowMs=60000]
   * @param {Function} [options.spawn] 測試用
   */
  constructor(options) {
    super();
    if (!options || typeof options.enginePath !== 'string') throw new TypeError('enginePath is required');
    this.options = {
      args: [],
      heartbeatMs: 1000,
      engineHeartbeatTimeoutMs: 4000,
      responseTimeoutMs: 3000,
      maxMissedHeartbeats: 3,
      restartBackoffMs: [500, 1000, 2000, 4000, 8000],
      maxRestarts: 5,
      restartWindowMs: 60000,
      helloTimeoutMs: 5000,
      spawn: defaultSpawn,
      ...options,
    };
    this.child = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.heartbeatTimer = null;
    this.missedHeartbeats = 0;
    this.restartTimes = [];
    this.restartTimer = null;
    this.closing = false;
    this.ready = false;
    this.everReady = false;
    // 呼叫端「想要」的狀態：重啟後依此恢復裝置與執行，但不恢復出聲
    this.desired = { devices: null, running: false, params: new Map(), bypass: new Map(), userMuted: null };
    this.lastStatus = null;
  }

  /** 啟動引擎並完成握手。 */
  async start() {
    this.closing = false;
    await this._spawn();
  }

  async _spawn() {
    const child = this.options.spawn(this.options.enginePath, this.options.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    this.ready = false;
    this.buffer = '';
    this.missedHeartbeats = 0;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this._onData(child, chunk));
    child.stderr.on('data', (chunk) => {
      for (const line of chunk.split(/\r?\n/)) if (line) this.emit('log', line);
    });
    child.stdin.on('error', () => {});  // 引擎已結束時寫入會 EPIPE，由 exit 處理
    const hello = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new EngineError('hello_timeout', 'engine did not say hello')), this.options.helloTimeoutMs);
      this._helloWaiter = (ev) => {
        clearTimeout(timer);
        if (ev.protocol !== PROTOCOL_VERSION) reject(new EngineError('protocol_mismatch', `engine protocol ${ev.protocol}`));
        else resolve(ev);
      };
      child.once('exit', () => {
        clearTimeout(timer);
        reject(new EngineError('engine_exited', 'engine exited during startup'));
      });
    });
    child.on('exit', (code, signal) => this._onExit(child, code, signal));
    child.on('error', (err) => this.emit('log', `spawn error: ${err.message}`));
    const helloEvent = await hello;
    await this.request('hello', { protocol: PROTOCOL_VERSION, heartbeatTimeoutMs: this.options.engineHeartbeatTimeoutMs });
    this.ready = true;
    this.everReady = true;
    this._startHeartbeat();
    this.emit('ready', helloEvent);
    return helloEvent;
  }

  _onData(child, chunk) {
    if (child !== this.child) return;
    this.buffer += chunk;
    if (this.buffer.length > 4 * 1024 * 1024) {  // 引擎輸出異常：丟棄
      this.buffer = '';
      this.emit('protocolError', new EngineError('output_too_long'));
      return;
    }
    let idx;
    while ((idx = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (err) {
        this.emit('protocolError', new EngineError('bad_json', line.slice(0, 200)));
        continue;
      }
      if (!msg || msg.v !== PROTOCOL_VERSION) {
        this.emit('protocolError', new EngineError('bad_version', line.slice(0, 200)));
        continue;
      }
      if (msg.type === 'response') this._onResponse(msg);
      else if (msg.type === 'event') this._onEvent(msg);
    }
  }

  _onResponse(msg) {
    const entry = this.pending.get(msg.id);
    if (!entry) return;
    this.pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (msg.ok) {
      if (msg.result && typeof msg.result.state === 'string' && msg.result.gate) this.lastStatus = msg.result;
      entry.resolve(msg.result);
    } else {
      const e = msg.error || {};
      entry.reject(new EngineError(e.code || 'error', e.message, e.deviceReason));
    }
  }

  _onEvent(msg) {
    if (msg.event === 'hello' && this._helloWaiter) {
      const w = this._helloWaiter;
      this._helloWaiter = null;
      w(msg);
    }
    this.emit('event', msg);
    if (msg.event === 'fault') this.emit('fault', { source: 'engine', reason: msg.reason, detail: msg.detail, generation: msg.generation });
    else if (msg.event === 'state') this.emit('state', msg);
    else if (msg.event === 'meters') this.emit('meters', msg);
    else if (msg.event === 'health') this.emit('health', msg);
    else if (msg.event === 'control_lost' || msg.event === 'control_restored') this.emit(msg.event, msg);
  }

  /** 送一個請求，回傳 result；錯誤時 reject EngineError（含 code）。 */
  request(cmd, args = {}) {
    const child = this.child;
    if (!child || !child.stdin.writable) return Promise.reject(new EngineError('not_running', 'engine is not running'));
    const id = this.nextId++;
    const line = JSON.stringify({ v: PROTOCOL_VERSION, id, cmd, ...args }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new EngineError('timeout', `${cmd} timed out`));
      }, this.options.responseTimeoutMs);
      this.pending.set(id, { resolve, reject, timer, cmd });
      child.stdin.write(line);
    });
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      const child = this.child;
      this.request('ping').then(
        () => { if (child === this.child) this.missedHeartbeats = 0; },
        () => {
          if (child !== this.child) return;
          this.missedHeartbeats += 1;
          if (this.missedHeartbeats >= this.options.maxMissedHeartbeats) {
            this.emit('fault', { source: 'client', reason: 'engine_unresponsive', detail: `${this.missedHeartbeats} heartbeats missed` });
            this._kill(child);  // exit 處理會排程重啟
          }
        },
      );
    }, this.options.heartbeatMs);
  }

  _stopHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  _kill(child) {
    try {
      child.kill('SIGKILL');
    } catch (_) { /* already gone */ }
  }

  _failPending(code) {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new EngineError(code, 'engine exited'));
    }
    this.pending.clear();
  }

  _onExit(child, code, signal) {
    if (child !== this.child) return;
    this._stopHeartbeat();
    this._failPending('engine_exited');
    this.child = null;
    this.ready = false;
    if (this.closing || !this.everReady) {
      // 正常關閉，或第一次啟動就失敗（交給 start() 的呼叫端處理，不自動重試）
      this.emit('exit', { code, signal });
      return;
    }
    this.emit('fault', { source: 'client', reason: 'engine_exited', detail: `code ${code} signal ${signal}` });
    this._scheduleRestart();
  }

  _scheduleRestart() {
    const now = Date.now();
    this.restartTimes = this.restartTimes.filter((t) => now - t < this.options.restartWindowMs);
    if (this.restartTimes.length >= this.options.maxRestarts) {
      this.emit('fault', { source: 'client', reason: 'restart_limit', detail: 'engine keeps failing; staying stopped' });
      return;
    }
    const backoff = this.options.restartBackoffMs;
    const delay = backoff[Math.min(this.restartTimes.length, backoff.length - 1)];
    this.restartTimes.push(now);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this._restore().catch((err) => {
        this.emit('fault', { source: 'client', reason: 'restart_failed', detail: err.message });
        if (this.child) this._kill(this.child);
        else this._scheduleRestart();
      });
    }, delay);
  }

  async _restore() {
    if (this.closing) return;
    await this._spawn();
    const d = this.desired;
    for (const [key, value] of d.params) {
      const [slot, param] = key.split('\u0000');
      await this.request('set_param', { slot, param, value });
    }
    for (const [target, bypass] of d.bypass) await this.request('set_bypass', { target, bypass });
    if (d.userMuted !== null) await this.request('mute', { muted: d.userMuted });
    let status = await this.request('status');
    if (d.devices) {
      await this.request('select_devices', d.devices);
      if (d.running) status = await this.request('start');
    }
    // 重啟後：一律維持靜音，等呼叫端（使用者）確認
    this.emit('restarted', {
      state: status.state,
      generation: status.generation,
      awaitingConfirm: status.gate ? status.gate.awaitingConfirm : true,
    });
  }

  // ---------- 便利方法 ----------
  listDevices() { return this.request('list_devices'); }

  async selectDevices({ input, output, inputChannel = 0 }) {
    const args = { input, output, inputChannel };
    const r = await this.request('select_devices', args);
    this.desired.devices = args;
    return r;
  }

  async startAudio() {
    const r = await this.request('start');
    this.desired.running = true;
    return r;
  }

  async stopAudio() {
    this.desired.running = false;
    return this.request('stop');
  }

  /** 明確確認解除安全靜音。generation 省略時先查目前狀態（絕不使用快取的舊值）。 */
  async confirmUnmute(generation) {
    let g = generation;
    if (g === undefined) {
      const s = await this.request('status');
      g = s.generation;
    }
    return this.request('confirm_unmute', { generation: g });
  }

  async mute(muted) {
    const r = await this.request('mute', { muted: !!muted });
    this.desired.userMuted = !!muted;
    return r;
  }

  async setParam(slot, param, value) {
    const r = await this.request('set_param', { slot, param, value });
    this.desired.params.set(`${slot}\u0000${param}`, r.value);
    return r;
  }

  async setBypass(target, bypass) {
    const r = await this.request('set_bypass', { target, bypass: !!bypass });
    this.desired.bypass.set(target, !!bypass);
    return r;
  }

  // ---------- 效果鏈、監聽、設定（協定 v1 的整合指令）----------
  listPresets() { return this.request('list_presets'); }
  applyPreset(preset) { return this.request('apply_preset', { preset }); }
  getFx() { return this.request('get_fx'); }
  setEffect(index, params) { return this.request('set_effect', { index, params }); }
  setEffectEnabled(index, enabled) { return this.request('set_effect_enabled', { index, enabled: !!enabled }); }
  setInputGain(db) { return this.request('set_input_gain', { db }); }
  selectMonitor(output, lowLatency) {
    const args = { output: output || '' };
    if (lowLatency !== undefined) args.lowLatency = !!lowLatency;
    return this.request('select_monitor', args);
  }
  startMonitor() { return this.request('start_monitor'); }
  stopMonitor() { return this.request('stop_monitor'); }
  setMonitorMix({ dry, processed, wet }) { return this.request('set_monitor_mix', { dry, processed, wet }); }
  getSettings() { return this.request('get_settings'); }
  saveSettings() { return this.request('save_settings'); }
  setUiState(ui) { return this.request('set_ui_state', { ui }); }

  status() { return this.request('status'); }
  meters() { return this.request('meters'); }
  health() { return this.request('health'); }
  subscribe({ metersHz = 0, healthHz = 0 } = {}) { return this.request('subscribe', { metersHz, healthHz }); }

  /** 乾淨關閉：請引擎淡出結束；逾時就強制結束。 */
  async close(timeoutMs = 2000) {
    this.closing = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this._stopHeartbeat();
    const child = this.child;
    if (!child) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    this.request('shutdown').catch(() => {});
    try { child.stdin.end(); } catch (_) { /* ignore */ }
    const timer = setTimeout(() => this._kill(child), timeoutMs);
    await exited;
    clearTimeout(timer);
  }
}

module.exports = { VocalEngineClient, EngineError, PROTOCOL_VERSION };
