'use strict';
// The ordinary desktop app is the only transport owner. The stage is a
// separate GPU process for independent DPI, scheduling and failure isolation.
const path = require('node:path');
const { spawn } = require('node:child_process');
const stageLog = require('../server/utils/live-stage-log');
const channel = 'elitesand:live-stage';
const clockChannel = channel + '-clock';
const statusChannel = channel + '-status';
const limit = 6 * 1024 * 1024;

function validSections(sections, maxDuration = 86400) {
  if (!Array.isArray(sections) || sections.length > 500) return false;
  for (const s of sections) {
    if (!s || typeof s !== 'object' || !Number.isFinite(s.start) || !Number.isFinite(s.end) ||
        s.start < 0 || s.end <= s.start || s.end > maxDuration + 5 ||
        typeof s.label !== 'string' || !s.label.trim() || s.label.length > 40) return false;
  }
  return true;
}

function validPacket(packet) {
  if (!packet || typeof packet !== 'object') return false;
  if (packet.type === 'transport-result') return Number.isSafeInteger(packet.request) && packet.request > 0
    && ['select', 'play', 'pause', 'seek', 'download-sections', 'analyze-sections'].includes(packet.action) && typeof packet.ok === 'boolean'
    && typeof packet.error === 'string' && packet.error.length <= 160;
  if (packet.type === 'sections-status') return typeof packet.available === 'boolean'
    && typeof packet.downloading === 'boolean'
    && Number.isFinite(packet.percent) && packet.percent >= 0 && packet.percent <= 100
    && typeof packet.stage === 'string' && packet.stage.length <= 40
    && typeof packet.message === 'string' && packet.message.length <= 160
    && typeof packet.trackAnalyzed === 'boolean' && typeof packet.trackProcessing === 'boolean'
    && (packet.sectionCount === undefined || (Number.isInteger(packet.sectionCount) && packet.sectionCount >= 0 && packet.sectionCount <= 500));
  if (packet.type === 'preview') return typeof packet.visible === 'boolean' &&
    (packet.locale === undefined || ['zh-TW','en','ja','ko','zh-CN'].includes(packet.locale));
  if (packet.type === 'wait') return typeof packet.idle === 'boolean';
  if (typeof packet.version !== 'string' || packet.version.length > 64) return false;
  if (packet.type === 'ended') return true;
  if (packet.type === 'sections-update') return validSections(packet.sections) && packet.sections.length > 0;
  if (packet.type === 'clock') return Number.isFinite(packet.time) && packet.time >= 0
    && Number.isFinite(packet.sentAt) && Number.isFinite(packet.rate) && packet.rate > 0 && packet.rate <= 16 && typeof packet.playing === 'boolean';
  if (packet.type !== 'track') return false;
  const { meta, lyrics, beatmap, sections } = packet.source || {};
  if (!meta || !Number.isFinite(beatmap?.duration) || beatmap.duration < 2 || beatmap.duration > 86400 ||
      !Array.isArray(lyrics) || !Array.isArray(beatmap.beats) || !Array.isArray(beatmap.energy) ||
      !beatmap.energy.length || beatmap.energy.length > 1500000 || lyrics.length > 50000) return false;
  if (sections !== undefined && !validSections(sections, beatmap.duration)) return false;
  try { return Buffer.byteLength(JSON.stringify(packet)) <= limit; } catch { return false; }
}

// Keep credentials and scene lists in the stage. Only this small public
// summary may cross from the GPU child to the panel.
function readPreview(data, visible) {
  if (!data || typeof data !== 'object') return null;
  const dimension = n => Number.isInteger(n) && n > 0 && n <= 16384 ? n : 0;
  const image = visible && typeof data.image === 'string' && data.image.length <= 131072 &&
    /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(data.image) ? data.image : '';
  return {
    scene: typeof data.scene === 'string' && /^[a-z0-9_-]{1,48}$/i.test(data.scene) ? data.scene : '',
    name: typeof data.name === 'string' ? data.name.slice(0, 70) : '',
    vts: data.vts === true, obs: data.obs === true, character: data.character === true,
    output: data.output === true, receiving: data.receiving === true,
    width: dimension(data.width), height: dimension(data.height), image,
  };
}

function createLiveStage({ app, platform = process.platform, start = spawn, notify, recover, focusPanel, logsDir, timeout = 25000 }) {
  const sink = logsDir && stageLog.writer(logsDir);
  let instance = null, phase = 'idle', message = '';
  const state = () => ({ supported: platform === 'win32', active: !!instance, phase, message });
  function publish(next, text = '') {
    phase = next;
    message = text;
    notify(state());
    return state();
  }
  function send(session, packet) {
    if (!session?.child.connected) return;
    try {
      session.child.send(packet, err => {
        if (err && instance === session && !session.closing) void close('舞台連線中斷，請重新開啟。');
      });
    } catch {
      if (!session.closing) void close('舞台連線中斷，請重新開啟。');
    }
  }
  // 給面板記匿名統計用的一次性訊息：只有成敗與固定代碼，不帶歌曲或角色資訊。
  function usage(data) { notify({ type: 'usage', ...data }); }
  function incident(session, name) {
    if (session.reported?.has(name)) return;
    (session.reported ||= new Set()).add(name);
    usage({ incident: name });
  }
  function close(reason = '', failure = '') {
    const session = instance;
    if (!session) return Promise.resolve(state());
    if (!session.closing) {
      session.closing = true;
      session.failure = failure || (reason ? 'crashed' : '');
      session.trace?.record('close',{ok:!reason});
      session.reason = reason;
      clearTimeout(session.timer);
      publish('stopping');
      send(session, { type: 'close' });
      session.timer = setTimeout(() => {
        if (instance === session) {
          session.trace?.record('timeout',{target:'gpu'});
          session.child.kill();
        }
      // A preset worker has a 40 s deadline and the placement helper
      // up to 12 s for recovery. Let both finish before forcing an exit.
      }, 55000);
      session.timer.unref?.();
    }
    return session.done;
  }
  function open() {
    if (platform !== 'win32') return publish('error', 'Live Stage 目前僅支援 Windows 桌面版。');
    if (instance) {
      if (!instance.closing) send(instance, { type: 'focus' });
      return state();
    }
    let child;
    const trace = sink && stageLog.session(sink);
    trace?.record('open');
    try {
      const args = app.isPackaged ? [] : [path.join(__dirname, 'main.js')];
      child = start(process.execPath, [...args, '--elitesand-live-stage'], {
        windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
    } catch { trace?.record('failed',{reason:'startup'}); usage({ ok: false, code: 'startup' }); return publish('error', '無法啟動 Live Stage。'); }
    const session = instance = { child, trace };
    session.done = new Promise(resolve => { session.resolve = resolve; });
    session.timer = setTimeout(() => {
      if (instance === session) { trace?.record('timeout',{target:'host'}); void close('導播台啟動逾時，請重新開啟。', 'timeout'); }
    }, timeout);
    session.timer.unref?.();
    async function finish(code) {
      if (instance !== session || session.finishing) return;
      session.finishing = true;
      clearTimeout(session.timer);
      // If the GPU child crashed, its close handler could never run.
      if (session.ready && recover && session.ownsPlacement) {
        try { await recover(trace); }
        catch { trace?.record('restore-error',{target:'host'}); incident(session, 'stage_restore_failed'); session.reason = 'VTS 設定尚未還原，請保持 VTS 開啟，重新開台後按「還原上次設定」。'; }
      }
      instance = null;
      const error = session.reason || (!session.closing && (code !== 0 || !session.ready) ? 'Live Stage 已意外關閉，請再試一次。' : '');
      trace?.record('exit',{code,ok:!error && code===0});
      const crashed = session.closing ? session.failure === 'crashed' : code !== 0 || !session.ready;
      if (!session.ready) {
        // 使用者在準備好之前自己關掉不算失敗
        const failure = session.failure || (crashed ? child.pid ? 'crashed' : 'startup' : '');
        if (failure) usage({ ok: false, code: failure });
      } else if (crashed) incident(session, 'stage_crashed');
      session.resolve(publish(error ? 'error' : 'idle', error));
    }
    child.once('exit', finish);
    child.on('error', () => {
      trace?.record('child-error');
      if (!child.pid) finish(1);
      else if (instance === session && !session.closing) void close('導播台連線失敗。');
    });
    child.on('message', msg => {
      if (instance !== session) return;
      if (msg?.type === 'stage-placement-owned') {
        session.ownsPlacement = true;
        return;
      }
      if (msg?.type === 'stage-log') {
        trace?.check();
        trace?.record(msg.event,msg.data);
        if (!session.closing && msg.event === 'gpu-error') incident(session, 'stage_gpu_error');
        if (!session.closing && msg.event === 'renderer-gone' && msg.data?.reason !== 'clean-exit') incident(session, 'stage_crashed');
        return;
      }
      if (msg?.type === 'restoreFailed') {
        trace?.record('restore-error',{target:'gpu'});
        incident(session, 'stage_restore_failed');
        session.reason = 'VTS 設定尚未還原，請保持 VTS 開啟，重新開台後按「還原上次設定」。';
        return;
      }
      if (session.closing) return;
      if (msg?.type === 'transport' && session.ready && Number.isSafeInteger(msg.request)
        && msg.request > (session.lastRequest || 0) && ['select', 'play', 'pause', 'seek', 'download-sections', 'analyze-sections'].includes(msg.action)) {
        const seek = msg.action === 'seek';
        if (seek && (!session.track || msg.version !== session.track.version ||
            !Number.isFinite(msg.seconds) || msg.seconds < 0 || msg.seconds > session.track.duration)) {
          trace?.record('input-error',{target:'host',action:'seek',reason:'invalid'});
          send(session,{type:'transport-result',request:msg.request,action:'seek',ok:false,error:'主控台尚未就緒。'});
          return;
        }
        session.lastRequest = session.transport = msg.request;
        notify({ type: 'transport', request: msg.request, action: msg.action,
          ...(seek ? { seconds:msg.seconds,version:msg.version } : {}) });
        return;
      }
      if (msg?.type === 'preview' && session.ready) {
        const preview = readPreview(msg.preview, session.visible);
        if (preview) notify({ type: 'preview', preview });
        return;
      }
      if (msg?.type === 'ready' && !session.ready) {
        trace?.record('ready');
        clearTimeout(session.timer);
        session.ready = true;
        usage({ ok: true });
        publish('waiting');
      } else if (msg?.type === 'failed') {
        trace?.record('failed',{reason:msg.code});
        void close(msg.code === 'busy' ? '請先關閉已開啟的獨立 GPU 導播台。' : '導播台啟動失敗，請檢查安裝檔與顯示卡。', msg.code === 'busy' ? 'busy' : 'startup');
      }
    });
    return publish('starting');
  }
  function forward(packet) {
    if (!instance?.ready || instance.closing) return;
    if (!validPacket(packet)) { instance.trace?.record('input-error',{target:'host',reason:'invalid'}); return; }
    instance.trace?.playback(packet);
    if (packet.type === 'track') instance.track = { version:packet.version,duration:packet.source.beatmap.duration };
    if (packet.type === 'ended' || packet.type === 'wait') instance.track = null;
    if (packet.type === 'transport-result') {
      if (packet.request !== instance.transport) return;
      instance.transport = null;
      const { request, action, ok, error } = packet;
      if (ok && action === 'select') focusPanel?.();
      return send(instance, { type: 'transport-result', request, action, ok, error });
    }
    if (packet.type === 'preview') {
      instance.visible = packet.visible;
      return send(instance, { type: 'preview', visible: packet.visible, ...(packet.locale ? { locale: packet.locale } : {}) });
    }
    send(instance, packet);
  }
  return { open, close, state, forward };
}

function registerLiveStage({ app, window, ipcMain, trusted, platform, logsDir }) {
  const desk = createLiveStage({ app, platform, logsDir, recover(trace) {
    // The GPU profile owns its own safeStorage key. A crashed GPU cannot
    // decrypt its journal for us. Reopen only that profile, without a desk.
    const pending = path.join(app.getPath('appData'), 'Elitesand Live Stage', 'desktop', 'window', 'placement-v1.enc');
    if (!require('node:fs').existsSync(pending)) return;
    trace?.record('restore-start',{target:'host'});
    return new Promise((resolve, reject) => {
      const args = app.isPackaged ? [] : [path.join(__dirname, 'main.js')];
      const helper = spawn(process.execPath, [...args, '--elitesand-stage-restore'], {
        windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      const timer = setTimeout(() => helper.kill(), 27000);
      helper.once('error', err => { clearTimeout(timer); reject(err); });
      helper.once('exit', code => {
        clearTimeout(timer);
        if (code === 0 && !require('node:fs').existsSync(pending)) { trace?.record('restore-ready',{target:'host'}); resolve(); }
        else reject(Error('VTS recovery pending'));
      });
    });
  }, focusPanel() {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }, notify(state) {
    if (!window.isDestroyed?.() && !window.webContents.isDestroyed?.()) window.webContents.send?.(statusChannel, state);
  } });
  const forward = (event, msg) => { if (trusted(event)) desk.forward(msg); };
  ipcMain.on?.(clockChannel, forward);
  ipcMain.handle(channel, (event, action) => {
    if (!trusted(event)) return null;
    if (action === 'open') return desk.open();
    if (action === 'close') return desk.close();
    if (action === 'state') return desk.state();
    return null;
  });
  window.once('closed', () => {
    ipcMain.removeListener?.(clockChannel, forward);
    ipcMain.removeHandler?.(channel);
    void desk.close();
  });
  return desk;
}
module.exports = { createLiveStage, registerLiveStage, validPacket };
