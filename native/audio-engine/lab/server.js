#!/usr/bin/env node
// SPDX-License-Identifier: MPL-2.0
'use strict';

// Elitesand Audio Lab：人聲引擎的本機試用介面。
//   node native/audio-engine/lab/server.js [--engine PATH] [--port 3917] [--sim] [--settings PATH] [--profiles DIR] [--open]
// 只在 127.0.0.1 上聽、只接受本機連線；網頁的每個請求都要帶這次啟動產生的通行碼。
// 這是 Lab 工具：不接進聲嶼主程式、面板或安裝包。

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { VocalEngineClient } = require('../client/vocal-engine-client');
const { ProfileStore, ProfileManager, AutomationEngine, ProfileError } = require('../client/profiles');

const LAB_VERSION = '0.3.0-lab';

function parseArgs(argv) {
  const o = { port: 3917, engine: process.env.ES_VOCAL_ENGINE || '', sim: false, settings: '', profiles: '', open: false, simArgs: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${a}`);
      i += 1;
      return argv[i];
    };
    if (a === '--engine') o.engine = next();
    else if (a === '--port') o.port = Number(next());
    else if (a === '--sim') o.sim = true;
    else if (a === '--sim-arg') o.simArgs.push(next());
    else if (a === '--settings') o.settings = next();
    else if (a === '--profiles') o.profiles = next();
    else if (a === '--open') o.open = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`unknown option ${a}`);
  }
  if (!Number.isInteger(o.port) || o.port < 1024 || o.port > 65535) throw new Error('port must be 1024-65535');
  return o;
}

function defaultEnginePath() {
  const exe = process.platform === 'win32' ? 'elitesand-vocal-engine.exe' : 'elitesand-vocal-engine';
  return path.join(__dirname, '..', 'bin', exe);
}

// 允許從網頁送出的指令（其餘一律拒絕）
const ALLOWED = new Set([
  'list_devices', 'select_devices', 'start', 'stop', 'confirm_unmute', 'mute', 'status', 'health', 'meters',
  'list_presets', 'apply_preset', 'get_fx', 'set_effect', 'set_effect_enabled', 'set_bypass', 'set_input_gain',
  'select_monitor', 'start_monitor', 'stop_monitor', 'set_monitor_mix', 'set_ui_state', 'save_settings', 'get_settings',
]);

class Lab {
  constructor(opts) {
    this.opts = opts;
    this.token = crypto.randomBytes(18).toString('hex');
    this.enginePath = opts.engine || defaultEnginePath();
    this.engineState = 'starting';  // starting | ready | restarting | down | missing
    this.engineDetail = '';
    this.hello = null;
    this.restarts = 0;
    this.events = [];      // 最近的事件（給介面與報告）
    this.engineLog = [];   // 引擎 stderr 最後幾行
    this.clients = new Set();  // SSE
    this.lastMeters = null;
    this.lastHealth = null;
    this.client = null;
    // 設定檔：目錄預設在使用者資料夾底下（見 client/profiles/PROFILES.txt），--profiles 可以指定
    this.profiles = new ProfileStore(opts.profiles ? { dir: opts.profiles } : {});
    this.manager = null;
    this.automation = null;
    this.lastProfileResult = null;
  }

  setupProfiles(client) {
    if (this.automation) this.automation.dispose();
    const mgr = new ProfileManager({ store: this.profiles, client });
    this.manager = mgr;
    mgr.on('applied', (e) => { this.lastProfileResult = { ok: true, ...e }; this.addEvent('profile', { reason: 'applied', detail: `${e.name}（${e.reason}）` }); });
    mgr.on('rollback', (e) => { this.addEvent('profile', { reason: 'rollback', detail: `${e.failed}：${e.detail}` }); });
    mgr.on('recovered', (e) => { this.lastProfileResult = { ok: false, recoveredTo: e.id, name: e.name }; this.addEvent('profile', { reason: 'recovered', detail: `已回到「${e.name}」` }); });
    mgr.on('rollback_failed', (e) => { this.lastProfileResult = { ok: false, recoveredTo: null }; this.addEvent('fault', { source: 'profiles', reason: 'rollback_failed', detail: e.detail }); });
    mgr.on('override', (e) => this.broadcast('automation', { override: e }));
    this.automation = new AutomationEngine({ sink: mgr, config: this.profiles.readAutomation() || undefined });
    this.automation.on('decision', (d) => this.broadcast('automation', { decision: d }));
  }

  addEvent(kind, data) {
    const e = { t: new Date().toISOString(), kind, ...data };
    this.events.push(e);
    if (this.events.length > 300) this.events.splice(0, this.events.length - 300);
    this.broadcast('event', e);
  }

  broadcast(type, data) {
    const line = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) {
      try { res.write(line); } catch (_) { /* closed */ }
    }
  }

  setEngineState(state, detail) {
    this.engineState = state;
    this.engineDetail = detail || '';
    this.broadcast('engine', { state, detail: this.engineDetail, restarts: this.restarts });
  }

  engineArgs() {
    const args = [];
    if (this.opts.sim) {
      args.push('--backend', 'sim', '--sim-source', 'voice', '--sim-in-ppm', '35', '--sim-out-ppm', '-60', '--sim-jitter-ms', '1');
      for (const a of this.opts.simArgs) args.push(a);
    }
    if (this.opts.settings) args.push('--settings', this.opts.settings);
    return args;
  }

  async startEngine() {
    if (!fs.existsSync(this.enginePath)) {
      this.setEngineState('missing', this.enginePath);
      return;
    }
    if (this.client) {
      try { await this.client.close(1000); } catch (_) { /* ignore */ }
    }
    const client = new VocalEngineClient({
      enginePath: this.enginePath,
      args: this.engineArgs(),
      heartbeatMs: 1000,
      engineHeartbeatTimeoutMs: 5000,
      maxMissedHeartbeats: 3,
    });
    this.client = client;
    this.setupProfiles(client);
    client.on('log', (line) => {
      this.engineLog.push(line);
      if (this.engineLog.length > 200) this.engineLog.shift();
    });
    client.on('ready', async (hello) => {
      this.hello = hello;
      this.setEngineState('ready');
      try {
        await client.subscribe({ metersHz: 15, healthHz: 2 });
        const st = await client.status();
        if (!st.fx || !st.fx.preset) {
          // 第一次啟動：套用上次使用中的設定檔（預設出廠講話）；失敗就退回內建預設組
          const active = this.profiles.readState().active;
          try {
            await this.manager.apply(active, { reason: 'startup' });
          } catch (err) {
            this.addEvent('lab', { reason: 'profile_startup_failed', detail: err.message });
            if (!this.manager.active) await client.applyPreset('speech');
          }
        }
      } catch (err) {
        this.addEvent('lab', { reason: 'subscribe_failed', detail: err.message });
      }
    });
    client.on('meters', (m) => { this.lastMeters = m; this.broadcast('meters', m); });
    client.on('health', (h) => { this.lastHealth = h; this.broadcast('health', h); });
    client.on('event', (ev) => {
      if (ev.event === 'meters' || ev.event === 'health' || ev.event === 'hello') return;
      this.addEvent('engine', ev);
    });
    client.on('fault', (f) => {
      this.addEvent('fault', f);
      if (f.source === 'client') {
        if (f.reason === 'restart_limit') this.setEngineState('down', '引擎一直當掉，已停止自動重啟 / engine kept failing');
        else this.setEngineState('restarting', f.reason);
      }
    });
    client.on('restarted', (r) => {
      this.restarts += 1;
      if (this.manager) this.manager.reapply().catch((err) => this.addEvent('lab', { reason: 'profile_reapply_failed', detail: err.message }));
      this.addEvent('lab', { reason: 'engine_restarted', detail: `generation ${r.generation}; output stays muted until you confirm` });
    });
    client.on('exit', (e) => {
      if (this.engineState !== 'down') this.setEngineState('down', `engine exited (code ${e.code})`);
    });
    try {
      await client.start();
    } catch (err) {
      this.setEngineState('down', `引擎無法啟動 / engine failed to start: ${err.message}`);
    }
  }

  async snapshot() {
    const snap = {
      lab: { version: LAB_VERSION, platform: process.platform, enginePath: this.enginePath, sim: this.opts.sim },
      engine: { state: this.engineState, detail: this.engineDetail, restarts: this.restarts, hello: this.hello },
      events: this.events.slice(-60),
    };
    if (this.engineState === 'ready' && this.client) {
      try {
        snap.status = await this.client.status();
        snap.fx = await this.client.getFx();
        snap.presets = await this.client.listPresets();
        snap.settings = await this.client.getSettings();
      } catch (err) {
        snap.error = err.message;
      }
    }
    return snap;
  }

  async command(cmd, args) {
    // sim_fault 只在模擬後端可用（給端對端測試注入故障）
    if (!ALLOWED.has(cmd) && !(cmd === 'sim_fault' && this.opts.sim)) {
      const e = new Error(`command not allowed: ${cmd}`);
      e.code = 'not_allowed';
      throw e;
    }
    if (this.engineState !== 'ready' || !this.client) {
      const e = new Error('engine is not ready');
      e.code = 'engine_not_ready';
      throw e;
    }
    const safeArgs = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    // 讓客戶端記住「想要」的狀態（引擎重啟後恢復裝置，但仍維持靜音）
    if (cmd === 'select_devices') return this.client.selectDevices(safeArgs);
    if (cmd === 'start') return this.client.startAudio();
    if (cmd === 'stop') return this.client.stopAudio();
    if (cmd === 'mute') return this.client.mute(!!safeArgs.muted);
    if (cmd === 'confirm_unmute') {
      if (typeof safeArgs.generation !== 'number') {
        const e = new Error('generation (the one shown on screen) is required');
        e.code = 'bad_request';
        throw e;
      }
      return this.client.confirmUnmute(safeArgs.generation);
    }
    const r = await this.client.request(cmd, safeArgs);
    if (cmd === 'apply_preset' || cmd === 'set_effect' || cmd === 'set_effect_enabled' || cmd === 'set_bypass') {
      this.addEvent('lab', { reason: cmd, detail: JSON.stringify(safeArgs).slice(0, 200) });
    }
    return r;
  }

  profileSnapshot() {
    const st = this.profiles.readState();
    return {
      list: this.profiles.list(),
      active: this.manager && this.manager.active ? this.manager.active.id : null,
      lastGood: st.lastGood,
      lastGoodAt: st.lastGoodAt,
      dir: this.profiles.dir,
      problems: this.profiles.problems.slice(-10),
      deleted: this.profiles.deleted().map((d) => ({ id: d.id, versions: d.versions.slice(0, 5) })),
      last: this.lastProfileResult,
      overrides: this.manager ? this.manager.activeOverrides().map((o) => o.key) : [],
    };
  }

  async profileAction(body) {
    const op = String(body.op || '');
    const store = this.profiles;
    const needEngine = () => {
      if (this.engineState !== 'ready' || !this.manager) {
        throw new ProfileError('engine_not_ready', '引擎還沒準備好');
      }
    };
    switch (op) {
      case 'get': return store.get(String(body.id));
      case 'apply': needEngine(); return this.manager.apply(String(body.id), { reason: 'manual' }).then((r) => ({ id: r.profile.id }));
      case 'create': return store.create({ name: body.name, from: body.from || 'factory-speech' });
      case 'duplicate': return store.duplicate(String(body.id), body.name);
      case 'rename': return store.rename(String(body.id), body.name);
      case 'remove': return store.remove(String(body.id));
      case 'history': return store.history(String(body.id));
      case 'restore': return store.restore(String(body.id), String(body.version));
      case 'export': return { filename: `${String(body.id)}.json`, text: store.exportText(String(body.id)) };
      case 'import': return store.importText(String(body.text || ''), { name: body.name });
      case 'resetFactory': {
        const r = store.resetFactory({ deleteUserProfiles: !!body.deleteUserProfiles });
        if (this.engineState === 'ready' && this.manager) await this.manager.apply('factory-speech', { reason: 'factory_reset' });
        return r;
      }
      case 'saveFromEngine': {
        // 把引擎目前的效果鏈（含在介面上調過的參數）與輸入增益存進一個使用者設定檔
        needEngine();
        const fx = await this.client.getFx();
        const st = await this.client.status();
        const chain = (fx.effects || []).filter((e) => e.role !== 'unused_limiter').map((e) => e.params);
        const content = { chain, inputGainDb: (st.fx && typeof st.fx.inputGainDb === 'number') ? st.fx.inputGainDb : 0 };
        if (body.id) return store.update(String(body.id), content);
        const created = store.create({ name: body.name, from: this.manager.active || 'factory-speech' });
        return store.update(created.id, content);
      }
      case 'applyBroken': {
        // 只在模擬後端：示範「引擎拒絕 → 自動回到上一個」（內容繞過 JS 驗證直接送給引擎）
        if (!this.opts.sim) throw new ProfileError('not_allowed', '只有模擬後端可以用');
        needEngine();
        const base = this.manager.active || store.get('factory-speech');
        const broken = { ...base, id: 'p-broken-demo', name: '故意壞掉的設定檔', chain: [{ type: 'gate', thresholdDb: 'loud' }] };
        try {
          await this.manager.apply(broken, { reason: 'demo' });
          return { rolledBack: false };
        } catch (err) {
          return { rolledBack: true, message: err.message, rollback: err.rollback };
        }
      }
      default: throw new ProfileError('bad_request', `不認得的操作 ${op}`);
    }
  }

  automationAction(body) {
    if (!this.automation) throw new ProfileError('engine_not_ready', '引擎還沒準備好');
    const op = String(body.op || '');
    if (op === 'event') {
      const ev = body.event && typeof body.event === 'object' ? body.event : {};
      this.automation.handle({ type: String(ev.type || ''), songId: ev.songId, profileId: ev.profileId, name: ev.name, active: ev.active });
    } else if (op === 'config') {
      const cfg = this.automation.setConfig({ ...this.automation.config, ...(body.config || {}) });
      this.profiles.writeAutomation(cfg);
    } else if (op === 'songProfile') {
      this.automation.setSongProfile(String(body.songId || ''), body.profileId || null);
      this.profiles.writeAutomation(this.automation.config);
    } else if (op !== 'snapshot') {
      throw new ProfileError('bad_request', `不認得的操作 ${op}`);
    }
    return this.automation.snapshot();
  }

  async report(extra) {
    const snap = await this.snapshot();
    let devices = null, health = null;
    try {
      if (this.engineState === 'ready') {
        devices = await this.client.listDevices();
        health = await this.client.health();
      }
    } catch (_) { /* ignore */ }
    const st = snap.status || {};
    const gate = st.gate || {};
    const lines = [];
    const now = new Date();
    lines.push('Elitesand Vocal Lab 試用報告 / test report');
    lines.push(`時間 / time: ${now.toISOString()}  Lab ${LAB_VERSION}  engine ${(snap.engine.hello && snap.engine.hello.version) || '?'}`);
    lines.push(`系統 / OS: ${os.type()} ${os.release()} ${os.arch()}  Node ${process.version}${this.opts.sim ? '  (模擬後端 simulated backend)' : ''}`);
    lines.push('本報告只含裝置名稱、設定與量測數字；不含錄音、不含個人資料。 Contains device names, settings and measurements only.');
    lines.push('');
    lines.push('== 摘要 / Summary ==');
    lines.push(`引擎 / engine: ${snap.engine.state}${snap.engine.detail ? ` (${snap.engine.detail})` : ''}, 自動重啟次數 / restarts: ${snap.engine.restarts}`);
    lines.push(`狀態 / state: ${st.state || '-'}  generation ${st.generation || '-'}  等待確認 awaitingConfirm=${!!gate.awaitingConfirm} 使用者靜音 userMuted=${!!gate.userMuted} 輸出靜音 outputSilent=${!!gate.outputSilent}`);
    if (st.lastFault) lines.push(`最後一次故障 / last fault: ${st.lastFault.reason} — ${st.lastFault.detail}`);
    if (health) {
      const x = health.xruns || {};
      const lat = health.latency || {};
      const pl = health.programLatency || {};
      lines.push(`斷音 / dropouts: underrun ${x.underruns} overflow ${x.overflows} resync ${x.resyncDrops} late callbacks ${x.lateCallbacks}`);
      lines.push(`Program 延遲 / latency: 引擎內部 engine ${lat.processingMs} ms（量到 measured）+ 裝置 device ${lat.deviceEstimateMs} ms（推論 inferred）= ${pl.totalEstimateMs} ms`);
      lines.push(`  OBS 桌面音訊「同步位移」建議值 / suggested sync offset for desktop audio: ${pl.totalEstimateMs} ms（推論，請用拍手測試確認）`);
      const d = health.drift || {};
      lines.push(`漂移補償 / drift: estimate ${d.estimatePpm} ppm, correction ${d.correctionPpm} ppm, in ${d.inputRate} Hz -> out ${d.outputRate} Hz`);
      if (health.monitor && health.monitor.available) {
        const m = health.monitor;
        lines.push(`監聽 / monitor: ${m.state}, mix dry ${m.mix.dry} processed ${m.mix.processed} wet ${m.mix.wet}, 延遲 latency ${m.latency.totalEstimateMs} ms (engine ${m.latency.bufferMs} + device ${m.latency.deviceEstimateMs}), direct ${m.directMode}, xruns ${JSON.stringify(m.xruns)}`);
        if (m.outputStream) lines.push(`  監聽輸出串流 / monitor output stream: ${JSON.stringify(m.outputStream)}`);
        if (m.inputStream) lines.push(`  監聽輸入串流 / monitor input stream: ${JSON.stringify(m.inputStream)}`);
        if (m.lastFault) lines.push(`  監聽最後故障 / last monitor fault: ${m.lastFault.reason} — ${m.lastFault.detail}`);
      }
    }
    if (snap.fx) {
      lines.push(`效果 / fx: preset ${snap.fx.preset}${snap.fx.modified ? ' (已修改 modified)' : ''}, 整鏈旁通 chain bypass ${snap.fx.chainBypass}`);
      for (const e of snap.fx.effects || []) lines.push(`  [${e.index}] ${e.type} ${e.enabled ? 'on' : 'off'}${e.bypassable ? '' : ' (final safety limiter)'}`);
    }
    if (snap.settings && snap.settings.ui) lines.push(`設備情境 / scenario: ${snap.settings.ui.scenario || '(未選 not chosen)'}`);
    if (extra && typeof extra.note === 'string' && extra.note.trim()) {
      lines.push('');
      lines.push('== 使用者備註 / Notes ==');
      lines.push(extra.note.slice(0, 4000));
    }
    lines.push('');
    lines.push('== 裝置 / Devices ==');
    if (devices) {
      for (const d of devices.inputs || []) lines.push(`  輸入 in : ${d.name}${d.isDefault ? ' (default)' : ''}  ${d.sharedSampleRate} Hz ${d.sharedChannels} ch`);
      for (const d of devices.outputs || []) lines.push(`  輸出 out: ${d.name}${d.isDefault ? ' (default)' : ''}  ${d.sharedSampleRate} Hz ${d.sharedChannels} ch`);
    }
    lines.push('');
    lines.push('== 狀態（原始）/ Status (raw) ==');
    lines.push(JSON.stringify(st, null, 2));
    lines.push('');
    lines.push('== 健康資訊（原始）/ Health (raw) ==');
    lines.push(JSON.stringify(health, null, 2));
    lines.push('');
    lines.push('== 最近事件 / Recent events ==');
    for (const e of this.events.slice(-120)) lines.push(`  ${e.t} ${e.kind} ${JSON.stringify(e)}`);
    lines.push('');
    lines.push('== 引擎日誌（最後 80 行）/ Engine log ==');
    for (const l of this.engineLog.slice(-80)) lines.push(`  ${l}`);
    return lines.join('\r\n') + '\r\n';
  }
}

// ---------------- HTTP ----------------
const PUBLIC_DIR = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

function isLoopback(addr) {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 65536) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createServer(lab, port) {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  return http.createServer(async (req, res) => {
    try {
      if (!isLoopback(req.socket.remoteAddress)) return send(res, 403, { error: 'local connections only' });
      if (!allowedHosts.has(String(req.headers.host || '').toLowerCase())) return send(res, 403, { error: 'bad host' });
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      if (url.pathname.startsWith('/api/')) {
        const origin = req.headers.origin;
        if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, '').toLowerCase())) return send(res, 403, { error: 'bad origin' });
        const token = req.headers['x-lab-token'] || url.searchParams.get('token');
        if (token !== lab.token) return send(res, 403, { error: 'bad token' });
        return handleApi(lab, req, res, url);
      }
      if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
      let rel = url.pathname === '/' ? '/index.html' : url.pathname;
      rel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      const file = path.join(PUBLIC_DIR, rel);
      if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, 'not found', 'text/plain');
      fs.readFile(file, (err, data) => {
        if (err) return send(res, 404, 'not found', 'text/plain; charset=utf-8');
        const ext = path.extname(file);
        if (ext === '.html') data = Buffer.from(data.toString('utf8').replace('__LAB_TOKEN__', lab.token));
        send(res, 200, data, TYPES[ext] || 'application/octet-stream');
      });
    } catch (err) {
      send(res, 500, { error: err.message });
    }
  });
}

async function handleApi(lab, req, res, url) {
  const p = url.pathname;
  if (p === '/api/events' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: engine\ndata: ${JSON.stringify({ state: lab.engineState, detail: lab.engineDetail, restarts: lab.restarts })}\n\n`);
    lab.clients.add(res);
    const ka = setInterval(() => { try { res.write(': keepalive\n\n'); } catch (_) { /* ignore */ } }, 15000);
    req.on('close', () => { clearInterval(ka); lab.clients.delete(res); });
    return undefined;
  }
  if (p === '/api/snapshot' && req.method === 'GET') return send(res, 200, await lab.snapshot());
  if (p === '/api/report' && (req.method === 'GET' || req.method === 'POST')) {
    let extra = {};
    if (req.method === 'POST') {
      try { extra = JSON.parse(await readBody(req) || '{}'); } catch (_) { extra = {}; }
    }
    return send(res, 200, await lab.report(extra), 'text/plain; charset=utf-8');
  }
  if (p === '/api/engine/restart' && req.method === 'POST') {
    lab.setEngineState('starting');
    lab.startEngine();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/profiles' && req.method === 'GET') return send(res, 200, lab.profileSnapshot());
  if ((p === '/api/profiles/action' || p === '/api/automation') && req.method === 'POST') {
    let body;
    try {
      body = JSON.parse(await readBody(req, 300 * 1024));
    } catch (_) {
      return send(res, 400, { ok: false, error: { code: 'bad_json', message: 'bad JSON or too large' } });
    }
    try {
      const result = p === '/api/automation' ? lab.automationAction(body || {}) : await lab.profileAction(body || {});
      return send(res, 200, { ok: true, result });
    } catch (err) {
      return send(res, 200, { ok: false, error: { code: err.code || 'error', message: err.message, rollback: err.rollback } });
    }
  }
  if (p === '/api/cmd' && req.method === 'POST') {
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (_) {
      return send(res, 400, { ok: false, error: { code: 'bad_json', message: 'bad JSON' } });
    }
    try {
      const result = await lab.command(String(body.cmd || ''), body.args);
      return send(res, 200, { ok: true, result });
    } catch (err) {
      return send(res, 200, { ok: false, error: { code: err.code || 'error', message: err.message } });
    }
  }
  return send(res, 404, { error: 'not found' });
}

function openBrowser(url) {
  const { spawn } = require('child_process');
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch (_) { /* ignore */ }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  if (opts.help) {
    console.log('usage: node native/audio-engine/lab/server.js [--engine PATH] [--port 3917] [--settings PATH] [--profiles DIR] [--open] [--sim]');
    console.log('  profiles default: the per-user folder described in client/profiles/PROFILES.txt');
    console.log('  engine default: native/audio-engine/bin/elitesand-vocal-engine(.exe) or $ES_VOCAL_ENGINE');
    return;
  }
  const lab = new Lab(opts);
  const server = createServer(lab, opts.port);
  server.on('error', (err) => {
    console.error(`無法在 127.0.0.1:${opts.port} 開網頁 / cannot listen: ${err.message}（換一個 --port 試試）`);
    process.exit(1);
  });
  server.listen(opts.port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${opts.port}/`;
    console.log(`Elitesand Vocal Lab ${LAB_VERSION}`);
    console.log(`  介面 / UI: ${url}`);
    console.log(`  引擎 / engine: ${lab.enginePath}${opts.sim ? ' (sim backend)' : ''}`);
    console.log(`  設定檔 / profiles: ${lab.profiles.dir}`);
    console.log('  按 Ctrl+C 結束（引擎會淡出後關閉）/ Ctrl+C to quit');
    if (opts.open) openBrowser(url);
  });
  await lab.startEngine();
  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    try { if (lab.client) await lab.client.close(2000); } catch (_) { /* ignore */ }
    for (const r of lab.clients) { try { r.end(); } catch (_) { /* ignore */ } }
    server.close();
    process.exit(0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}

if (require.main === module) main();

module.exports = { Lab, createServer, parseArgs, ALLOWED };
