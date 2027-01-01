'use strict';
// VTube Studio 公開 API 的唯讀連線：只送認證與「讀參數」兩類請求，不注入數值、不動模型。
const { WebSocket } = require('ws');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');

const identity = Object.freeze({ pluginName: '聲嶼 歌手監看器', pluginDeveloper: 'Elitesand Pro' });
const READ_ONLY = new Set(['AuthenticationTokenRequest', 'AuthenticationRequest', 'FaceFoundRequest', 'InputParameterListRequest']);
const round = (v) => Math.round(v * 1e4) / 1e4;

class VtsReader extends EventEmitter {
  constructor({ url = 'ws://127.0.0.1:8001', tokenFile, intervalMs = 100, retryMs = 3000 }) {
    super();
    Object.assign(this, { url, tokenFile, intervalMs, retryMs });
    this.pending = new Map(); this.serial = 0; this.state = 'offline'; this.closed = false; this.found = false; this.eyes = false; this.rtt = 0;
    try { this.token = JSON.parse(fs.readFileSync(tokenFile, 'utf8')).token || null; } catch { this.token = null; }
  }
  set(state) { if (state !== this.state) { this.state = state; this.emit('state', state); } }
  start() { this.closed = false; this.open(); }
  open() {
    if (this.closed) return;
    clearTimeout(this.retry); clearInterval(this.timer);
    const ws = this.ws = new WebSocket(this.url, { handshakeTimeout: 2200, maxPayload: 512 * 1024, perMessageDeflate: false, followRedirects: false });
    ws.on('open', () => this.login(ws));
    ws.on('error', () => {});
    ws.on('close', () => {
      if (ws !== this.ws) return;
      clearInterval(this.timer);
      for (const p of this.pending.values()) p.reject(new Error('offline'));
      if (this.state !== 'denied') this.set('offline');
      // 拒絕授權後不自動重連，否則 VTube Studio 會一直跳詢問視窗
      if (!this.closed && this.state !== 'denied') this.retry = setTimeout(() => this.open(), this.retryMs);
    });
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const p = this.pending.get(m?.requestID);
      if (!p) return;
      if (m.messageType === p.expected) p.resolve(m.data || {});
      else p.reject(Object.assign(new Error('api'), { code: m.data?.errorID }));
    });
  }
  ask(messageType, data = {}) {
    if (!READ_ONLY.has(messageType)) return Promise.reject(new Error('read-only'));
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('offline'));
    const requestID = `sense${++this.serial}`;
    return new Promise((resolve, reject) => {
      const done = (fn) => (v) => { clearTimeout(timer); this.pending.delete(requestID); fn(v); };
      const timer = setTimeout(() => this.pending.get(requestID)?.reject(new Error('timeout')), messageType === 'AuthenticationTokenRequest' ? 100000 : 1800);
      this.pending.set(requestID, { expected: messageType.replace(/Request$/, 'Response'), resolve: done(resolve), reject: done(reject) });
      ws.send(JSON.stringify({ apiName: 'VTubeStudioPublicAPI', apiVersion: '1.0', messageType, requestID, data }));
    });
  }
  async login(ws) {
    try {
      const verify = async () => (await this.ask('AuthenticationRequest', { ...identity, authenticationToken: this.token })).authenticated === true;
      this.set('connecting');
      if (!this.token || !await verify()) {
        this.set('authorize');
        this.token = (await this.ask('AuthenticationTokenRequest', { ...identity })).authenticationToken;
        if (!await verify()) throw Object.assign(new Error('denied'), { code: 50 });
        fs.writeFileSync(this.tokenFile, JSON.stringify({ token: this.token }), { mode: 0o600 });
      }
      if (ws !== this.ws) return;
      this.set('ready');
      this.timer = setInterval(() => this.poll(), this.intervalMs);
    } catch (e) {
      if (ws !== this.ws) return;
      if (e.code === 50 || (this.state === 'authorize' && e.message === 'timeout')) { this.token = null; this.set('denied'); }
      ws.close();
    }
  }
  allowAgain() { this.set('offline'); this.open(); }
  async poll() {
    if (this.busy) return;   // 上一次還沒回就跳過，不堆請求
    this.busy = true;
    const sent = Date.now();
    try {
      const [face, list] = await Promise.all([this.ask('FaceFoundRequest'), this.ask('InputParameterListRequest')]);
      const now = Date.now();
      this.found = face.found === true; this.rtt = now - sent;
      const p = {};
      // 只留內建參數。其他外掛自訂的參數跟這次要驗證的事無關，不記
      for (const x of list.defaultParameters || []) if (typeof x.name === 'string' && Number.isFinite(x.value)) p[x.name] = round(x.value);
      this.eyes = Number.isFinite(p.EyeOpenLeft) && Number.isFinite(p.EyeOpenRight);
      this.emit('face', { t: Math.round((sent + now) / 2), found: this.found, rtt: this.rtt, p });
    } catch { /* 斷線由 close 處理，單次逾時就少一筆 */ }
    finally { this.busy = false; }
  }
  stop() { this.closed = true; clearTimeout(this.retry); clearInterval(this.timer); this.ws?.terminate(); }
}
module.exports = { VtsReader, identity };
