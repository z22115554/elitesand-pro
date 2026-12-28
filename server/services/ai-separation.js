'use strict';

/**
 * AI 人聲分離 sidecar 生命週期（docs/AI-SEPARATION-PLAN.md A1）。
 *
 * 管的是 supervisor 這一個常駐 process；每個 job 由 supervisor 自己再 spawn 一個
 * worker（見 ai/supervisor.py）。這裡只做：啟動/關閉 supervisor、NDJSON request/response
 * 配對、把 progress 事件轉成 EventEmitter。不含真正的模型（A3）、不含 runtime 下載（A2）。
 *
 * 鐵則 #3：spawn 一律帶 PYTHONUTF8，避免中文路徑/歌名在管線裡變亂碼。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { createLogger } = require('../utils/logger');
const { projectRoot } = require('../utils/app-paths');
const { withFfmpegOnPath } = require('./ffmpeg-provider');

const log = createLogger('AISeparation');

/**
 * sidecar 腳本（supervisor.py／worker.py）的所在目錄。
 *
 * 打包版由 Electron shell 傳 `ELITESAND_AI_SCRIPT_DIR`，指向 resources/tools/ai。
 * 這兩支 .py **不可以**只存在於 app.asar 裡：asar 是 Electron 的虛擬檔案系統，只有被
 * patch 過的 Node fs 讀得到，外部的 python.exe 讀不到。2026-08-30 實機日誌：
 * `python.exe: can't open file '.../resources/app.asar/ai/supervisor.py': [Errno 2]`
 * → supervisor exit 2 → probe 失敗 → CUDA 被判為不可用 → CPU 備援用同一個 supervisor
 * 一起垮，打包版的 AI 分離 100% 不能用（開發環境從 repo 跑永遠重現不出來）。
 * 開發／Node 版沒有這個變數，走 app 根目錄下的 ai/。
 */
function resolveAiScriptDir() {
  const override = process.env.ELITESAND_AI_SCRIPT_DIR;
  if (override && fs.existsSync(path.join(override, 'supervisor.py'))) return override;
  return path.join(projectRoot, 'ai');
}
// 每次 start() 才算，不是模組載入時算死：ffmpeg 可能是使用者在同一次執行中途才按下載的，
// 而 withFfmpegOnPath 是依當下解析結果補 PATH（見 ffmpeg-provider.js 的說明）。
// 已啟動的 supervisor 不會更新環境；新 worker 使用 separate 請求當下的 PATH。
function supervisorEnv() {
  return withFfmpegOnPath({ ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' });
}
const REQUEST_TIMEOUT_MS = 15000; // hello/probe/cancel 這類短命令的逾時；separate 不套用（有自己的 progress 心跳）

class SupervisorClosedError extends Error {
  constructor(started) {
    super('AI separation supervisor closed before replying');
    this.code = started ? 'ENGINE_INTERRUPTED' : 'ENGINE_UNAVAILABLE';
  }
}

class AISeparationSupervisor {
  constructor(pythonExecutable = process.env.ELITESAND_AI_PYTHON || 'python') {
    this.pythonExecutable = pythonExecutable;
    this.proc = null;
    this.emitter = new EventEmitter();
    this.pendingRequests = new Map(); // id -> { proc, resolve, reject, timeoutHandle }
  }

  isRunning() {
    return this.proc !== null && this.proc.exitCode === null && !this.proc.killed;
  }

  start() {
    if (this.isRunning()) return;

    const supervisorPath = path.join(resolveAiScriptDir(), 'supervisor.py');
    // python.exe 對著不存在的腳本只會回一行 stderr 然後 exit 2，呼叫端只看得到
    // 「supervisor exited before responding」。這裡先講清楚缺的是什麼。
    if (!fs.existsSync(supervisorPath)) {
      throw Object.assign(new Error(`AI 分離的 Python sidecar 不存在：${supervisorPath}`), { code: 'ENGINE_UNAVAILABLE' });
    }

    const proc = spawn(this.pythonExecutable, [supervisorPath], {
      env: supervisorEnv(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.proc = proc;
    const channel = { proc, stdoutBuffer: '' };
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => this._onStdoutData(channel, chunk));
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      log.warn('supervisor stderr', chunk.trim());
    });

    proc.on('error', (err) => log.error('failed to spawn supervisor', err));
    // close 發生在 stdout 排空之後：正常退出前送的最後一筆完整結果仍優先。
    proc.once('close', (code, signal) => {
      log.info('supervisor closed (code=' + code + ', signal=' + signal + ')');
      if (this.proc === proc) this.proc = null;
      this._rejectAllPending(new SupervisorClosedError(proc.pid !== undefined), proc);
    });

    log.info('supervisor started (pid=' + proc.pid + ')');
  }

  // 只收 logger 自身資源的收尾模式一致：這裡只管把子行程關掉，
  // 不在這支模組裡掛 process-level exit handler（那是 index.js/electron 的責任）。
  async stop() {
    if (!this.isRunning()) return;
    const proc = this.proc;
    this.proc = null;
    proc.stdin.end();
    await new Promise((resolve) => {
      const t = setTimeout(() => {
        try { proc.kill(); } catch (err) { /* already gone */ }
        resolve();
      }, 3000);
      proc.once('exit', () => { clearTimeout(t); resolve(); });
    });
  }

  _onStdoutData(channel, chunk) {
    channel.stdoutBuffer += chunk;
    let newlineIndex;
    // eslint-disable-next-line no-cond-assign
    while ((newlineIndex = channel.stdoutBuffer.indexOf('\n')) !== -1) {
      const line = channel.stdoutBuffer.slice(0, newlineIndex).trim();
      channel.stdoutBuffer = channel.stdoutBuffer.slice(newlineIndex + 1);
      if (!line) continue;
      this._onLine(channel.proc, line);
    }
  }

  _onLine(proc, line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch (err) {
      log.warn('non-JSON line from supervisor, ignoring', line);
      return;
    }

    const pending = this.pendingRequests.get(msg.id);
    if (pending && pending.proc !== proc) return;
    if (msg.event === 'progress') {
      this.emitter.emit('progress', msg);
      return;
    }

    if ('result' in msg) {
      if (pending) {
        clearTimeout(pending.timeoutHandle);
        this.pendingRequests.delete(msg.id);
        pending.resolve(msg.result);
      }
      this.emitter.emit('result', msg);
      return;
    }

    if ('error' in msg) {
      if (pending) {
        clearTimeout(pending.timeoutHandle);
        this.pendingRequests.delete(msg.id);
        pending.reject(Object.assign(new Error(msg.error.message || msg.error.code), { code: msg.error.code, retryable: !!msg.error.retryable }));
      } else {
        // 沒有對應的 pending request——例如 supervisor 回報「這行請求我讀不懂」（id 不明）。
        // 這種訊息本來會靜靜消失，只留下呼叫端一個沒頭沒尾的逾時。
        log.warn(`supervisor error without a matching request: ${msg.error?.code || 'UNKNOWN'} ${msg.error?.message || ''}`.trim());
      }
      this.emitter.emit('error', msg);
      return;
    }
  }

  _rejectAllPending(err, proc) {
    for (const [id, pending] of this.pendingRequests) {
      if (pending.proc !== proc) continue;
      this.pendingRequests.delete(id);
      clearTimeout(pending.timeoutHandle);
      pending.reject(err);
    }
  }

  _send(method, params, { id, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    if (!this.isRunning()) this.start();
    const proc = this.proc;
    const requestId = id || `${method}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const request = { id: requestId, method, params };
    if (method === 'separate' || method === 'prepare' || (method === 'probe' && (params.forJob || params.forImport))) {
      // This is internal spawn metadata, not a separation option supplied by callers.
      const env = supervisorEnv();
      const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH');
      request.workerPath = pathKey ? env[pathKey] : null;
    }

    return new Promise((resolve, reject) => {
      const timeoutHandle = timeoutMs
        ? setTimeout(() => {
          this.pendingRequests.delete(requestId);
          reject(Object.assign(new Error('supervisor request timed out'), { code: 'TIMEOUT', retryable: true }));
        }, timeoutMs)
        : null;
      this.pendingRequests.set(requestId, { proc, resolve, reject, timeoutHandle });
      proc.stdin.write(JSON.stringify(request) + '\n');
    });
  }

  hello() {
    return this._send('hello', {});
  }

  async prepare(afterJob, release = false) {
    return this._send('prepare', afterJob ? { afterJob, release } : {});
  }

  probe({ forJob = false, forImport = false } = {}) {
    // A status check alone must not leave an idle worker.
    const hint = forJob ? { forJob: true } : (forImport ? { forImport: true } : {});
    return this._send('probe', process.platform === 'win32' ? hint : {});
  }

  // separate() 不設逾時——真正跑分離時間長，靠 'progress' 事件證明活著；
  // 呼叫端要自己訂閱 supervisor.emitter 的 'progress'/'result'/'error' 事件，
  // 用回傳的 jobId 篩出屬於自己這個 job 的訊息。
  separate(params) {
    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this._send('separate', params, { id: jobId, timeoutMs: null }).catch((error) => {
      // 協定內的錯誤已由 _onLine 發事件；行程提前關閉時才需要補發終態。
      if (error instanceof SupervisorClosedError && this.emitter.listenerCount('error')) {
        this.emitter.emit('error', { id: jobId, error: { code: error.code } });
      }
    });
    return jobId;
  }

  cancel(jobId) {
    return this._send('cancel', { jobId });
  }

  // A4 降級鏈：GPU_OOM 就整個 job 換一個全新 worker、強制 CPU 重跑一次
  // （CUDA_VISIBLE_DEVICES 只有在 torch 建立 CUDA context「之前」設定才有效，
  // 同一個 process 裡沒辦法半路把 GPU 拔掉，所以是全新 process 重試，不是同一個
  // worker 內部降級）。不縮小 chunk 換取低顯存——§7-3 已經盲聽證實那樣會傷音質，
  // 這裡只有「GPU（預設設定）→ CPU（預設設定）」兩級，沒有中間檔位。
  // 呼叫端只看得到一個 publicJobId，重試對它是透明的；'progress' 事件會多一個
  // stage:'fallback-cpu' 讓 UI 可以告訴使用者「正在切換到 CPU，這首歌會比較久」。
  separateWithFallback(params) {
    const publicJobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this._attemptSeparate(publicJobId, params, { allowCpuFallback: true });
    return publicJobId;
  }

  _attemptSeparate(publicJobId, params, { allowCpuFallback }) {
    const attemptId = this.separate(params);

    const onProgress = (msg) => {
      if (msg.id !== attemptId) return;
      this.emitter.emit('progress', { ...msg, id: publicJobId });
    };
    const onResult = (msg) => {
      if (msg.id !== attemptId) return;
      cleanup();
      this.emitter.emit('result', { ...msg, id: publicJobId });
    };
    const onError = (msg) => {
      if (msg.id !== attemptId) return;
      cleanup();
      if (allowCpuFallback && msg.error?.code === 'GPU_OOM') {
        log.warn(`job ${publicJobId} hit GPU_OOM, retrying on CPU (forceCpu)`);
        this.emitter.emit('progress', { id: publicJobId, event: 'progress', stage: 'fallback-cpu', progress: 0 });
        this._attemptSeparate(publicJobId, { ...params, forceCpu: true }, { allowCpuFallback: false });
        return;
      }
      this.emitter.emit('error', { ...msg, id: publicJobId });
    };
    const cleanup = () => {
      this.emitter.off('progress', onProgress);
      this.emitter.off('result', onResult);
      this.emitter.off('error', onError);
    };

    this.emitter.on('progress', onProgress);
    this.emitter.on('result', onResult);
    this.emitter.on('error', onError);
  }
}

// 整個 app 共用一個 supervisor（跟 ffmpegProvider/systemCheck 同樣是 singleton 模組）：
// API 路由觸發分離、`ai-separation-jobs.js` 監聽事件寫回 playState，兩邊要看到同一個
// instance 的 emitter，不能各自 new 一份。
//
// ⚠️ 2026-08-22 真機踩到的 bug：建構子預設值是 `process.env.ELITESAND_AI_PYTHON ||
// 'python'`——若沒有明確傳入，會去吃系統 PATH 上的 python，不是 A2
// （ai-runtime-provider.js）下載安裝好的那個 embeddable runtime。實測結果是
// runtime 明明下載成功、audio_separator 也真的裝進
// data/ai-runtime/python/Lib/site-packages/，worker 卻拋
// `No module named 'audio_separator'`——因為 spawn 出去的根本是另一個 python。
// 必須明確指到 aiRuntimeProvider.PYTHON_EXE，不能依賴建構子預設值。
const aiRuntimeProvider = require('./ai-runtime-provider');
const supervisor = new AISeparationSupervisor(aiRuntimeProvider.PYTHON_EXE);

// 面板端要在「開啟 AI 分離功能」的當下就知道這台有沒有 CUDA，才能決定要不要預熱
// WebGPU 備援（見 ai-separation-jobs.js 開頭的引擎選擇註解）。這裡快取一次結果：
// 硬體在同一次執行中不會變，重複探測只會白白多打幾次 supervisor 的 NDJSON 往返。
// 真正 dispatch 一個 job 時仍然呼叫 supervisor.probe() 拿新鮮結果，不用這個快取
// ——那邊要的是「這一刻」的真相，這裡要的只是「大概要不要預熱」的粗略提示。
let cudaAvailabilityProbe = null;
function getCachedCudaAvailable({ forImport = false } = {}) {
  if (!cudaAvailabilityProbe) {
    cudaAvailabilityProbe = supervisor.probe({ forImport }).then(
      // Mac 的 MPS 也算「Python GPU 可用」：可用時面板就不會去預熱 WebGPU 備援
      (probe) => probe?.cudaAvailable === true || probe?.mpsAvailable === true,
      () => false,
    );
  }
  return cudaAvailabilityProbe;
}

// 已確認的自動製作伴奏才提前載入套件。沒有引擎或記憶體餘裕時維持原本流程。
async function prepareForImport() {
  if (process.platform !== 'win32') return false;
  const bundle = require('./ai-separation-bundle');
  const status = bundle.getStatus();
  if (!status.available || status.active || require('./ai-separation-jobs').getActiveJobs().length
      || !(await getCachedCudaAvailable({ forImport: true }))) return false;
  const current = bundle.getStatus();
  if (!supervisor.isRunning() || !current.available || current.active
      || require('./ai-separation-jobs').getActiveJobs().length) return false;
  const result = await supervisor.prepare();
  return result?.prepared === true;
}

module.exports = { AISeparationSupervisor, supervisor, resolveAiScriptDir, getCachedCudaAvailable, prepareForImport };
