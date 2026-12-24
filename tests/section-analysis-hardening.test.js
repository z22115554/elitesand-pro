'use strict';

/**
 * 段落分析（SongFormer）2026-09-23 code review A 區問題的回歸測試。
 * 執行：node --test tests/section-analysis-hardening.test.js（npm test 已串接）
 *
 * 真正的 Python sidecar／GPU 不在這裡跑：jobs 協調器的 supervisor 是 singleton，
 * 直接替換它的 probe/analyze/cancel/kill，再手動 emit supervisor 會發的事件。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// 必須在載入任何 server 模組前設好隔離目錄（同 run-tests.js 的規則：絕不碰正式 data）。
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), '段落分析-測試-'));
process.env.ELITESAND_DATA_DIR = path.join(ROOT, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(ROOT, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(ROOT, 'logs');

const { safeRemove } = require('../server/utils/safe-remove');
const { SectionAnalysisSupervisor, supervisor, PROBE_TIMEOUT_MS } = require('../server/services/section-analysis');
const provider = require('../server/services/section-runtime-provider');
const jobs = require('../server/services/section-analysis-jobs');
// wireFakeJobs() 會把 isAvailable 換成假的；runtime 判斷的測試要用原本那支
const realIsAvailable = provider.isAvailable;

const flush = () => new Promise((resolve) => setImmediate(resolve));

function wireFakeJobs() {
  jobs._resetForTests();
  supervisor.emitter.removeAllListeners();
  const emitted = [];
  const playState = {
    playlist: [
      { id: 't1', title: 'one', sectionsStatus: 'none' },
      { id: 't2', title: 'two', sectionsStatus: 'none' },
    ],
    currentTrack: null,
  };
  const calls = { cancel: [], analyze: [], kill: 0, libraryUpdates: [] };
  let attempt = 0;
  supervisor.probe = async () => ({ cudaAvailable: true });
  supervisor.analyze = (params) => { calls.analyze.push(params); attempt += 1; return `attempt-${attempt}`; };
  supervisor.cancel = async (id) => { calls.cancel.push(id); return { cancelled: true }; };
  supervisor.kill = () => { calls.kill += 1; };
  provider.isAvailable = () => true;
  provider.verifyWeights = async () => true;
  jobs.wireDependencies({
    io: { emit: (event, payload) => emitted.push({ event, payload }), to: () => ({ emit() {} }), sockets: { sockets: new Map() } },
    playState,
    persistState: () => {},
    broadcastState: () => {},
    updateLibraryMeta: (id, patch) => calls.libraryUpdates.push({ id, patch }),
  });
  const progress = () => emitted.filter((e) => e.event === 'sections:progress').map((e) => e.payload);
  return { playState, calls, progress };
}

test('A4：模型原始標籤 pre-chorus 寫回前正規化成 pre_chorus', async () => {
  const { playState } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'x.mp3' });
  supervisor.emitter.emit('result', {
    id: 'attempt-1',
    result: { sections: [{ start: 0, end: 10, label: 'Intro' }, { start: 10, end: 20, label: 'pre-chorus' }] },
  });
  const track = playState.playlist[0];
  assert.equal(track.sectionsStatus, 'done');
  assert.deepEqual(track.sections.map((s) => s.label), ['intro', 'pre_chorus']);
  assert.equal(jobs.isGpuBusy(), false);
});

test('初次段落分析回傳空清單不宣告成功，並繼續下一首', async () => {
  const { playState, calls, progress } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' });
  await jobs.startJobForTrack('t2', { inputPath: 'b.mp3' });

  supervisor.emitter.emit('result', { id: 'attempt-1', result: { sections: [] } });
  assert.equal(playState.playlist[0].sectionsStatus, 'failed');
  assert.equal(playState.playlist[0].sections, undefined);
  assert.equal(progress().findLast((p) => p.trackId === 't1')?.error, 'NO_OUTPUT');
  assert.equal(progress().some((p) => p.trackId === 't1' && p.stage === 'done'), false);
  await flush();
  assert.equal(calls.analyze.length, 2);
  supervisor.emitter.emit('result', {
    id: 'attempt-2', result: { sections: [{ start: 0, end: 2, label: 'verse' }] },
  });
  assert.equal(playState.playlist[1].sectionsStatus, 'done');
  assert.equal(jobs.isGpuBusy(), false);
});

test('重跑段落分析沒有有效段落時保留清單與正在播放的舊段落', async () => {
  const { playState, calls, progress } = wireFakeJobs();
  const previous = [{ start: 0, end: 2, label: 'chorus' }];
  const [track] = playState.playlist;
  Object.assign(track, { sections: previous, sectionsStatus: 'done' });
  playState.currentTrack = { ...track };
  await jobs.startJobForTrack(track.id, { inputPath: 'a.mp3' });

  supervisor.emitter.emit('result', {
    id: 'attempt-1',
    result: { sections: [
      { start: 2, end: 1, label: 'intro' },
      { start: 0, end: 1, label: '' },
      { start: -2, end: -1, label: 'verse' },
    ] },
  });
  assert.equal(track.sectionsStatus, 'failed');
  assert.equal(playState.currentTrack.sectionsStatus, 'failed');
  assert.equal(track.sections, previous);
  assert.equal(playState.currentTrack.sections, previous);
  assert.deepEqual(calls.libraryUpdates.at(-1), { id: track.id, patch: { sectionsStatus: 'failed' } });
  assert.equal(progress().at(-1)?.error, 'NO_OUTPUT');
  assert.equal(jobs.isGpuBusy(), false);
});

test('A3：取消後 UI 立刻收尾，但 GPU 等 worker 回終局事件才釋放，佇列下一首才派出', async () => {
  const { playState, calls, progress } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' });
  assert.equal(await jobs.startJobForTrack('t2', { inputPath: 'b.mp3' }), null, '第二首應排隊');

  jobs.cancelJobForTrack('t1');
  await flush();
  assert.equal(playState.playlist[0].sectionsStatus, 'none', '取消的歌要立刻回到可再點');
  assert.ok(progress().some((p) => p.trackId === 't1' && p.stage === 'cancelled'));
  assert.deepEqual(calls.cancel, ['attempt-1']);
  assert.equal(jobs.isGpuBusy(), true, 'worker 還沒停之前 GPU 仍算佔用');
  assert.equal(calls.analyze.length, 1, '下一首不可以在 worker 停下前就派出（會撞 supervisor BUSY）');
  assert.equal(jobs.getActiveJobs().some((j) => j.trackId === 't1'), false, '已取消的不該再出現在進行中清單');

  supervisor.emitter.emit('error', { id: 'attempt-1', error: { code: 'CANCELLED' } });
  await flush();
  assert.equal(calls.analyze.length, 2, 'worker 確認停下後才派下一首');
  assert.equal(playState.playlist[0].sectionsStatus, 'none', '遲到的 CANCELLED 不可把狀態改成 failed');

  // 取消後才跑完的結果也不可以寫回
  jobs.cancelJobForTrack('t2');
  supervisor.emitter.emit('result', { id: 'attempt-2', result: { sections: [{ start: 0, end: 1, label: 'verse' }] } });
  assert.equal(playState.playlist[1].sections, undefined);
  assert.equal(jobs.isGpuBusy(), false);
});

test('A2：supervisor 當掉時替還掛著的 analyze 補發 error event，jobs 收成 failed 並釋放 GPU', async () => {
  const sup = new SectionAnalysisSupervisor('python-not-used', provider);
  const errors = [];
  sup.emitter.on('error', (msg) => errors.push(msg));
  sup.pendingRequests.set('job-1', { method: 'analyze', resolve() {}, reject() {}, timeoutHandle: null });
  let probeRejected = null;
  sup.pendingRequests.set('probe-1', { method: 'probe', resolve() {}, reject(err) { probeRejected = err; }, timeoutHandle: null });
  sup._rejectAllPending(Object.assign(new Error('boom'), { code: 'ENGINE_CRASHED' }));
  assert.equal(errors.length, 1, '只有 analyze 需要補發（probe 走 promise reject）');
  assert.equal(errors[0].id, 'job-1');
  assert.equal(errors[0].error.code, 'ENGINE_CRASHED');
  assert.ok(probeRejected);

  const { playState } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' });
  supervisor.emitter.emit('error', { id: 'attempt-1', error: { code: 'ENGINE_CRASHED', message: 'exited' } });
  assert.equal(playState.playlist[0].sectionsStatus, 'failed');
  assert.equal(jobs.isGpuBusy(), false, 'supervisor 死掉＝worker 也不在了，不必等 drain');
});

test('A2：看門狗逾時收成 failed；worker 一直不停就砍 supervisor 強制釋放 GPU', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { playState, calls } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' });
  let idle = false;
  jobs.whenGpuIdle().then(() => { idle = true; });

  t.mock.timers.tick(jobs.ANALYZE_WATCHDOG_MS);
  assert.equal(playState.playlist[0].sectionsStatus, 'failed');
  assert.equal(jobs.isGpuBusy(), true);

  t.mock.timers.tick(jobs.DRAIN_TIMEOUT_MS);
  await flush();
  assert.equal(calls.kill, 1);
  assert.equal(jobs.isGpuBusy(), false);
  assert.equal(idle, true, '等 GPU 的 AI 人聲分離要被喚醒');
});

test('A5：probe 的逾時要容得下冷啟動 import torch', () => {
  assert.ok(PROBE_TIMEOUT_MS >= 60000, `probe 逾時太短：${PROBE_TIMEOUT_MS}`);
});

test('A8：AI 人聲分離撞上段落分析是等待，不是 GPU_BUSY 失敗', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server/services/ai-separation-jobs.js'), 'utf8');
  assert.ok(src.includes('whenGpuIdle()'), '分離 dispatch 要等段落分析釋放 GPU');
  assert.ok(!/code:\s*'GPU_BUSY'/.test(src), '分離端不可再把段落分析佔用收成 GPU_BUSY 失敗（會記成失敗遙測）');
});

test('A1：權重驗證不可同步整檔讀進記憶體；沒有驗證指紋時 isWeightsAvailable 只 stat 就回 false', () => {
  const src = fs.readFileSync(path.join(__dirname, '../server/services/section-runtime-provider.js'), 'utf8');
  assert.ok(!/readFileSync\(filePath\)/.test(src), 'fileMd5 不可 readFileSync 整個權重檔');
  assert.ok(src.includes('createReadStream'), 'MD5 要串流計算');
  assert.equal(provider.isWeightsAvailable(), false);
});

test('A6：重裝 SongFormer 原始碼時保留已下載的 ckpts', () => {
  const ckpts = path.join(provider.SONGFORMER_DIR, 'src', 'SongFormer', 'ckpts');
  fs.mkdirSync(path.join(ckpts, 'MusicFM'), { recursive: true });
  fs.writeFileSync(path.join(ckpts, 'MusicFM', 'pretrained_msd.pt'), 'weights');
  const kept = provider._preserveCkpts();
  assert.equal(kept, provider.CKPTS_KEEP_DIR);
  assert.equal(fs.existsSync(ckpts), false);

  // 模擬原始碼重新解壓：新的 ckpts 只有 md5sum.txt
  fs.mkdirSync(ckpts, { recursive: true });
  fs.writeFileSync(path.join(ckpts, 'md5sum.txt'), 'sums');
  provider._restoreCkpts(kept);
  assert.equal(fs.readFileSync(path.join(ckpts, 'MusicFM', 'pretrained_msd.pt'), 'utf8'), 'weights');
  assert.equal(fs.readFileSync(path.join(ckpts, 'md5sum.txt'), 'utf8'), 'sums');
  assert.equal(fs.existsSync(provider.CKPTS_KEEP_DIR), false);
});

// 2026-09-24 審查清單 A9 懷疑 junction 刪不掉；實測 Node 24 的 unlinkSync（libuv）本來就會刪 junction 本身，
// 原程式沒有這個 bug。留著這個測試防止之後改寫 safeRemove 時弄壞。
test('A9：safeRemove 刪得掉中文路徑上的目錄 junction，且不會刪到目標內容', { skip: process.platform !== 'win32' }, () => {
  const base = fs.mkdtempSync(path.join(ROOT, '連結-'));
  const target = path.join(base, '目標');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, '留著.txt'), 'keep');
  const link = path.join(base, '連結');
  fs.symlinkSync(target, link, 'junction');
  assert.equal(safeRemove(link), true);
  assert.equal(fs.existsSync(link), false);
  assert.equal(fs.readFileSync(path.join(target, '留著.txt'), 'utf8'), 'keep');
});

test('安裝進度條：整體百分比只往上走、torch 位元組內插、換階段不殘留位元組、重跑歸零', () => {
  provider._resetForTests();
  const set = provider._setDownloadStatus;
  const pct = () => provider.getDownloadStatus().overallPercent;
  set({ active: true, stage: 'disk-space-check' });
  assert.equal(pct(), 0);
  const s0 = provider.getDownloadStatus();
  assert.ok(s0.stageStartedAt > 0 && s0.serverNow >= s0.stageStartedAt, '要回報階段開始時間與伺服器時間，前端才能算經過時間');

  set({ stage: 'install-packages', step: 'pip-download', detail: 'torch', downloadedBytes: 1.25e9, totalBytes: 2.5e9 });
  const [lo, hi] = provider.STAGE_BANDS['install-packages'];
  const torchHalf = pct();
  assert.ok(torchHalf > lo && torchHalf < hi, `torch 下載一半應落在 install-packages 段內：${torchHalf}`);
  // 下一個小 wheel 的比例從 0 開始，整體進度不可倒退
  set({ step: 'pip-download', detail: 'nvidia-cudnn', downloadedBytes: 1e6, totalBytes: 1e8 });
  assert.equal(pct(), torchHalf);
  set({ step: 'pip-install', downloadedBytes: null, totalBytes: null });
  assert.ok(pct() > torchHalf && pct() < hi, 'pip 解壓時推到段尾附近');
  const stepStart = provider.getDownloadStatus().stepStartedAt;
  assert.ok(stepStart > 0);

  set({ stage: 'download-source' });
  const st = provider.getDownloadStatus();
  assert.equal(st.downloadedBytes, null, '換階段要清掉上一階段的位元組');
  assert.equal(st.step, null);
  assert.equal(pct(), provider.STAGE_BANDS['download-source'][0]);

  set({ stage: 'download-muq-backbone', downloadedBytes: 0.65e9, totalBytes: 1.3e9 });
  const [blo, bhi] = provider.STAGE_BANDS['download-muq-backbone'];
  assert.equal(pct(), (blo + bhi) / 2);
  set({ stage: 'done', active: false, percent: 100 });
  assert.equal(pct(), 100);

  set({ active: true, stage: 'disk-space-check' });
  assert.equal(pct(), 0, '重新安裝要從 0 開始');
  provider._resetForTests();
});

test('段落分析前端：下載時用進度條顯示中文步驟，不再把原始步驟代號塞進說明文字', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/js/section-analysis-client.js'), 'utf8');
  assert.ok(src.includes('renderDownload(status)'), '輪詢要畫進度條');
  assert.ok(!src.includes("' — ' + step"), '不可再顯示 pip-install 這類原始代號');
  const { catalogs } = require('../public/js/i18n');
  for (const key of ['sections.install.pipInstall', 'sections.install.downloadBackbone', 'sections.stage.inference']) {
    assert.ok(catalogs['zh-TW'][key] && catalogs.en[key], `缺少翻譯 ${key}`);
  }
});

test('2026-09-25 實機：每首都失敗（No module named msaf／x_transformers、transformers 5.x）——推論鏈套件要齊、版本要鎖', () => {
  const worker = fs.readFileSync(path.join(__dirname, '..', 'ai', 'section_worker.py'), 'utf8');
  const loader = worker.slice(worker.indexOf('def _load_songformer_functions'), worker.indexOf('def _run_real_job'));
  assert.ok(worker.includes('def _stub_msaf_eval'), 'msaf 只用在訓練評分，要放替身而不是要求安裝');
  assert.ok(loader.indexOf('_stub_msaf_eval()') > -1 && loader.indexOf('_stub_msaf_eval()') < loader.indexOf('exec('), '替身要在執行 SongFormer 程式碼之前放好');
  for (const pkg of ['x-transformers', 'loguru', 'transformers', 'torch']) assert.ok(provider.PIP_PACKAGES.includes(pkg), `缺 ${pkg}`);
  const pinned = new Map(provider.PIP_CONSTRAINTS.map((c) => c.split('==')));
  for (const pkg of provider.PIP_PACKAGES) assert.ok(pinned.has(pkg), `${pkg} 沒鎖版本（上游一出新版就可能整個壞掉）`);
  assert.equal(pinned.get('transformers'), '4.51.1', 'SongFormer 是照 transformers 4.51 寫的，5.x 會在載入模型時失敗');
});

test('舊安裝（marker 沒有套件版本號）判定為只需補裝套件，不是整包 2.7GB 重下', () => {
  fs.mkdirSync(provider.PYTHON_DIR, { recursive: true });
  fs.mkdirSync(provider.SONGFORMER_DIR, { recursive: true });
  fs.writeFileSync(provider.PYTHON_EXE, '');
  const base = { pythonEmbedVersion: '3.11.9', pipInstallDone: true, sourceReady: true };
  try {
    fs.writeFileSync(provider.MARKER_FILE, JSON.stringify(base));
    assert.equal(realIsAvailable(), false);
    assert.equal(provider.needsPackageRepair(), true);
    fs.writeFileSync(provider.MARKER_FILE, JSON.stringify({ ...base, packagesRevision: provider.PACKAGES_REVISION }));
    assert.equal(realIsAvailable(), true);
    assert.equal(provider.needsPackageRepair(), false);
  } finally {
    safeRemove(provider.RUNTIME_DIR);
  }
});

test('面板要知道結果：done 帶段落數、取消重新分析不可把已分析的歌打回未分析、清單摘要帶段落狀態', async () => {
  const { playState, progress } = wireFakeJobs();
  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' });
  supervisor.emitter.emit('result', { id: 'attempt-1', result: { sections: [{ start: 0, end: 5, label: 'intro' }, { start: 5, end: 9, label: 'verse' }] } });
  await flush();
  assert.equal(progress().find((p) => p.stage === 'done').sectionCount, 2);

  await jobs.startJobForTrack('t1', { inputPath: 'a.mp3' }); // 重新分析，然後取消
  jobs.cancelJobForTrack('t1');
  await flush();
  assert.equal(playState.playlist[0].sectionsStatus, 'done', '上一次的段落還在，狀態要維持 done');
  supervisor.emitter.emit('error', { id: 'attempt-2', error: { code: 'CANCELLED' } });
  await flush();

  const appState = fs.readFileSync(path.join(__dirname, '..', 'server', 'state', 'app-state.js'), 'utf8');
  const summary = appState.slice(appState.indexOf('function getTrackPayload'), appState.indexOf('function getPublicPlaylist'));
  assert.ok(summary.includes('sectionsStatus: track.sectionsStatus') && summary.includes('sectionCount: track.sections.length'), '播放清單摘要白名單要帶段落狀態與段落數');

  const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'section-analysis-client.js'), 'utf8');
  assert.ok(!client.includes("t('aiJob.error')"), '段落分析不可顯示「伴奏製作失敗」');
  assert.ok(client.includes('outcomes.set(trackId'), '結果要記住，不可被接著的 renderIdle() 清掉');
});

test.after(() => {
  jobs._resetForTests();
  safeRemove(ROOT);
});

test('SongFormer worker stages one model at a time, keeps JSON/cancel, and guards before loads', { timeout: 25000 }, async (t) => {
  const { spawn, spawnSync } = require('node:child_process');
  const python = process.env.ELITESAND_TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const probe = spawnSync(python, ['-I', '-c', 'import sys; assert sys.version_info >= (3, 9)'], { windowsHide: true, timeout: 3500 });
  if (probe.error?.code === 'ENOENT' || probe.status !== 0) {
    t.skip('Python 3.9 or newer required to spawn the production worker');
    return;
  }
  const fixture = path.join(ROOT, 'songformer-worker');
  const appHome = path.join(fixture, 'src', 'SongFormer');
  fs.mkdirSync(path.join(appHome, 'ckpts'), { recursive: true });
  fs.writeFileSync(path.join(appHome, 'ckpts', 'fixture.txt'), 'fixture checkpoint');
  // The real loader should skip optional UI imports, but retain the inference imports,
  // top-level configuration, checkpoint function and paths relative to model sources.
  fs.writeFileSync(path.join(fixture, 'app.py'), [
    'import json',
    'import os',
    'import gradio_module_for_fixture_only as gradio',
    'import matplotlib_module_for_fixture_only as matplotlib',
    'from msaf.eval import compute_results',
    'CONFIG = "SongFormer.yaml"',
    'raise RuntimeError("demo UI must not start")',
    'def load_checkpoint(path):',
    '    return open(path, encoding="utf-8").read()',
    'def initialize_models(name, checkpoint, config):',
    '    assert (name, checkpoint, config) == ("SongFormer", "SongFormer.safetensors", CONFIG)',
    '    assert load_checkpoint("ckpts/fixture.txt") == "fixture checkpoint"',
    '    if os.environ["ELITESAND_WORKER_CASE"] == "native":',
    '        assert compute_results(4) == 8',
    '    if os.environ["ELITESAND_WORKER_CASE"] == "missing":',
    '        try:',
    '            compute_results(4)',
    '        except RuntimeError as error:',
    '            assert "inference only" in str(error)',
    '        else:',
    '            raise AssertionError("training-only fallback did not fail explicitly")',
    '    if os.environ["ELITESAND_WORKER_CASE"] == "load-error":',
    '        raise OSError("fixture checkpoint not usable")',
    'def process_audio(input_path):',
    '    if os.environ["ELITESAND_WORKER_CASE"] == "oom":',
    '        raise RuntimeError("CUDA out of memory (fixture)")',
    '    return None, json.load(open(input_path, encoding="utf-8"))',
    'def format_as_segments(sections):',
    '    return sections',
  ].join('\n'));
  const launcher = [
    'import builtins, contextlib, os, runpy, sys, types, weakref',
    'kind = os.environ["ELITESAND_WORKER_CASE"]',
    'torch = types.ModuleType("torch")',
    "checks = 0",
    "def free_memory():",
    "    global checks",
    "    checks += 1",
    "    low = kind == \"preflight-low\" or (kind == \"later-low\" and checks == 3)",
    "    return ((1 if low else 8) * 2**30, 15 * 2**30)",
    "torch.cuda = types.SimpleNamespace(is_available=lambda: kind != \"cpu\", synchronize=lambda: None, empty_cache=lambda: None, mem_get_info=free_memory)",
    "torch.inference_mode = contextlib.nullcontext",
    'sys.modules["torch"] = torch',
    'if kind == "native":',
    '    msaf = types.ModuleType("msaf")',
    '    msaf.eval = types.ModuleType("msaf.eval")',
    '    msaf.eval.compute_results = lambda value: value * 2',
    '    sys.modules["msaf"] = msaf',
    '    sys.modules["msaf.eval"] = msaf.eval',
    'else:',
    '    original_import = builtins.__import__',
    '    def fixture_import(name, *args, **kwargs):',
    '        if name == "msaf.eval" and name not in sys.modules:',
    '            raise ModuleNotFoundError("msaf intentionally omitted from the inference fixture")',
    '        return original_import(name, *args, **kwargs)',
    '    builtins.__import__ = fixture_import',
    'worker = runpy.run_path(sys.argv[1])',
    'worker["main"].__globals__["_enable_sdpa_patch"] = lambda: None',
    "# Only the heavy weights/tensors are faked. The worker really runs each headroom",
    "# check, stage transition, release, progress callback and cancellation monitor.",
    "class Weight:",
    "    def __init__(self, name): self.name = name",
    "    def to(self, device): assert device == \"cuda\"; return self",
    "    def eval(self): return self",
    "    @property",
    "    def model(self): return self",
    "class Views:",
    "    def __init__(self, ns, path):",
    "        self.ns, self.path, self.last = ns, path, None",
    "    def weight(self, name):",
    "        assert self.last is None or self.last() is None, \"previous GPU module still retained\"",
    "        m = Weight(name); self.last = weakref.ref(m); return m",
    "    def load_muq(self):",
    "        assert kind != \"preflight-low\", \"low VRAM must stop before the first load\"",
    "        self.ns[\"initialize_models\"](\"SongFormer\", \"SongFormer.safetensors\", \"SongFormer.yaml\")",
    "        if kind == \"cancel\": assert worker[\"_cancel_requested\"].wait(2)",
    "        return self.weight(\"MuQ\")",
    "    def load_musicfm(self):",
    "        assert kind != \"later-low\", \"late low VRAM must stop before the next load\"",
    "        return self.weight(\"MusicFM25Hz\")",
    "    def load_msa(self): return self.weight(\"SongFormer\")",
    "    def features(self, model): return \"CPU:\" + model.name",
    "    def classify(self, model, muq, musicfm):",
    "        assert (model.name, muq, musicfm) == (\"SongFormer\", \"CPU:MuQ\", \"CPU:MusicFM25Hz\")",
    "        return self.ns[\"process_audio\"](self.path)[1]",
    "worker[\"main\"].__globals__[\"_SongFormerViews\"] = Views",
    "worker[\"main\"]()",
  ].join('\n');
  const file = path.join(__dirname, '../ai/section_worker.py');
  function run(kind, id, inputPath) {
    return new Promise((resolve, reject) => {
      const child = spawn(python, ['-I', '-B', '-X', 'utf8', '-c', launcher, file], {
        windowsHide: true, env: { ...process.env, ELITESAND_WORKER_CASE: kind, PYTHONUTF8: '1' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '', stderr = '';
      const expiry = setTimeout(() => { child.kill(); reject(new Error(id + ' worker timeout')); }, 7000);
      child.stdout.setEncoding('utf8').on('data', (part) => { stdout += part; });
      child.stderr.setEncoding('utf8').on('data', (part) => { stderr += part; });
      child.stdin.on('error', reject);
      child.on('error', (error) => { clearTimeout(expiry); reject(error); });
      child.on('close', (code) => {
        clearTimeout(expiry);
        if (code !== 0) { reject(new Error(id + ' worker exited ' + code + '\n' + stderr)); return; }
        try { resolve(stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line))); }
        catch (error) { reject(new Error(id + ' emitted invalid JSONL: ' + stdout, { cause: error })); }
      });
      // The worker interprets stdin EOF as supervisor cancellation. Keep the pipe
      // open until the process exits, just like section_supervisor.py does.
      child.stdin.write(JSON.stringify({ id, params: { inputPath, songformerDir: fixture } }) + '\n');
      if (kind === 'cancel') child.stdin.write(JSON.stringify({ method: 'cancel' }) + '\n');
    });
  }
  const kinds = ['native', 'missing', 'cpu', 'load-error', 'oom', 'bad-input', 'preflight-low', 'later-low', 'cancel'];
  let seed = 0x7e71fea9;
  const choose = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 0x100000000 * limit);
  };
  for (let i = 0; i < 4 * kinds.length; i += 1) {
    const kind = kinds[i % kinds.length];
    const labels = ['verse', 'chorus', 'bridge', 'outro'];
    let time = 0;
    const sections = Array.from({ length: 1 + choose(12) }, () => {
      const start = time;
      time += (1 + choose(900)) / 100;
      return { start, end: time, label: labels[choose(labels.length)] };
    });
    const id = 'segment-fixture-' + i;
    const inputPath = path.join(fixture, id + '.json');
    if (kind !== 'bad-input') fs.writeFileSync(inputPath, JSON.stringify(sections));
    const messages = await run(kind, id, inputPath);
    assert.ok(messages.every((message) => message.id === id));
    const stages = messages.filter(({ event }) => event === 'progress').map(({ stage }) => stage);
    const last = messages.at(-1);
    if (kind === 'native' || kind === 'missing') {
      assert.deepEqual(stages, ['load', 'inference'], JSON.stringify(messages));
      assert.deepEqual(last.result.sections, sections);
    } else {
      assert.deepEqual(stages, kind === 'bad-input' ? [] : ['oom', 'later-low'].includes(kind) ? ['load', 'inference'] : ['load']);
      assert.equal(last.error.code, { cpu: 'PROVIDER_UNAVAILABLE', 'load-error': 'INTERNAL', oom: 'GPU_OOM', 'bad-input': 'INPUT_UNREADABLE', 'preflight-low': 'GPU_OOM', 'later-low': 'GPU_OOM', cancel: 'CANCELLED' }[kind]);
      assert.equal(last.error.retryable, ['load-error', 'oom', 'preflight-low', 'later-low'].includes(kind));
      if (kind.endsWith('-low')) assert.match(last.error.message, kind === 'preflight-low' ? /preflight:.*2\.5 GiB/ : /MusicFM25Hz:.*2\.5 GiB/);
    }
  }
});


test('SongFormer tiled convolution preserves both seams and true padded ends on odd/even lengths', (t) => {
  const { spawnSync } = require('node:child_process');
  const python = process.env.ELITESAND_TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  // No Torch or GPU dependency: use a deterministic local receptive-field operator
  // with the same two-block geometry, and compare the worker's cropped tiles
  // against a *full* evaluation of that operator, including partial final tiles.
  const script = `
import runpy, sys, types
worker = runpy.run_path(sys.argv[1])
class Tensor:
    def __init__(self, v): self.v, self.shape = v, (1, 1, len(v))
    def __getitem__(self, idx):
        axis = idx[1] if len(idx) == 3 else idx[-1]
        return Tensor(self.v[axis])
torch = types.ModuleType("torch")
torch.cat = lambda ts, dim: Tensor([x for t in ts for x in t.v])
sys.modules["torch"] = torch
def op(s):
    return types.SimpleNamespace(kernel_size=(3,3),padding=(1,1),dilation=(1,1),stride=s)
def block(s):
    return types.SimpleNamespace(conv1=op((2,s)),conv2=op((1,1)),conv3=op((2,s)))
class Conv:
    def __init__(self, s1, s2):
        self.conv = [block(s1), block(s2)]
        self.stride, self.radius = s1*s2, 1 + 2*s1 + s1*s2
    def __call__(self, x):
        v, r = x.v, self.radius
        return Tensor([sum(v[j] * (j-i+r+1) for j in range(max(0,i-r),min(len(v),i+r+1)))
                       for i in range(0,len(v),self.stride)])
for strides in ((2,2),(2,1)):
    conv = Conv(*strides)
    for n in (1,3,4,31,32,33,63,64,65,127,128,129,507,511,512,513):
        inp = Tensor([(j * 73 + j*j) % 257 - 128 for j in range(n)])
        tiled = worker["_bounded_subsample"](conv, inp, tile=32)
        assert tiled.v == conv(inp).v, (strides,n)
worker["_cancel_requested"].set()
try: worker["_bounded_subsample"](Conv(2,2), Tensor(list(range(100))), tile=32)
except worker["_CancelledBeforeInference"]: pass
else: raise AssertionError("missing tiled cancellation")
`;
  const file = path.join(__dirname, '../ai/section_worker.py');
  const result = spawnSync(python, ['-I', '-B', '-c', script, file], { input: '', encoding: 'utf8', timeout: 4000 });
  if (result.error?.code === 'ENOENT') return t.skip('Python required for worker geometry test');
  assert.equal(result.status, 0, result.stderr || String(result.error));
});

test('a previous section runtime only repairs packages and advances the marker after successful imports', async () => {
  const { createRequire } = require('node:module');
  const { runInNewContext } = require('node:vm');
  const providerPath = require.resolve('../server/services/section-runtime-provider');
  const source = fs.readFileSync(providerPath, 'utf8');
  const actualRequire = createRequire(providerPath);
  const base = { pythonEmbedVersion: '3.11.9', pipInstallDone: true, sourceReady: true };
  const files = Object.keys(provider.WEIGHT_MD5);
  for (let trial = 0; trial < 36; trial += 1) {
    const fail = trial % 3 === 0;
    const legacy = trial % 2 === 0 ? {} : { packagesRevision: provider.PACKAGES_REVISION - 1 };
    const aiDataDir = path.join(ROOT, 'package-repair', String(trial));
    const calls = [], phases = [];
    const published = {};
    const weights = Object.fromEntries(files.map((name) => [name, { size: 50000 + trial, mtimeMs: 1730000000000 + trial }]));
    let marker = { ...base, ...legacy, weights };
    const fakeFs = {
      existsSync: (name) => name.endsWith('python.exe') || name.endsWith('SongFormer'),
      readFileSync(name) { assert.match(name, /\.installed\.json$/); return JSON.stringify(marker); },
      writeFileSync(name, text) {
        assert.match(name, /\.installed\.json$/);
        published.marker = marker = JSON.parse(text);
      },
      statSync: () => ({ size: 50000 + trial, mtimeMs: 1730000000000 + trial }),
      createReadStream: () => assert.fail('matching cached fingerprints must not reopen existing weights'),
    };
    const module = { exports: {} };
    runInNewContext(source, {
      module,
      require(name) {
        if (name === 'fs') return fakeFs;
        if (name === '../utils/app-paths') return { aiDataDir, assertAiStorageWritable() {} };
        if (name === '../utils/logger') return { createLogger: () => ({ info() {}, warn() {}, error() {} }) };
        if (name === './ai-runtime-provider') return {
          fetchToFile: () => assert.fail('legacy package repair must not fetch weights or source'),
          parseToolProgress: () => ({}),
          async runPythonStep(args, options) {
            calls.push({ args: Array.from(args), cwd: options.cwd, python: options.pythonExe });
            if (args[0] === '-c' && fail) throw new Error('injected model package import failure');
          },
        };
        return actualRequire(name);
      },
    }, { filename: providerPath });
    const runtime = module.exports;
    const repair = runtime.downloadRuntime({ onProgress: (status) => phases.push(status.stage), platform: 'win32' });
    if (fail) {
      await assert.rejects(repair, /model package import failure/);
      assert.equal(published.marker, undefined);
      assert.equal(runtime.getDownloadStatus().stage, 'error');
    } else {
      assert.equal((await repair).ok, true);
      assert.equal(published.marker.packagesRevision, provider.PACKAGES_REVISION);
      assert.deepEqual(published.marker.weights, weights);
      assert.equal(runtime.getDownloadStatus().overallPercent, 100);
    }
    assert.deepEqual(phases, ['repair-packages', 'verify-packages']);
    assert.equal(calls.length, 4);
    assert.ok(calls.slice(0, 2).every(({ args }) => args.includes('--require-hashes')));
    assert.ok(calls[2].args.includes('--no-deps'));
    assert.match(String(calls[3].args[1]), /from|import torch/);
    assert.match(calls[3].args[1], /transformers\.__version__ == "4\.51\.1"/);
    assert.ok(calls.every(({ python }) => python === runtime.PYTHON_EXE));
  }
});


// Exercise the Python protocol with actual pipes and very short fixture timing.
// The worker's job body is synthetic: no torch, models, files, or GPU.
const RESIDENT_PIPE_PROBE = String.raw`import json,os,queue,subprocess,sys,threading,time
if os.name != 'nt':
 import resource
 resource.setrlimit(resource.RLIMIT_CORE,(0,0))
worker,supervisor=json.loads(sys.stdin.readline())
w_launch="""import sys,os,time,json
g={"__name__":"sf_worker","__file__":"/synthetic/ai/section_worker.py"}
sys.argv.append("--resident")
exec(compile(json.loads(sys.stdin.readline()),"section_worker.py","exec"),g)
def synthetic(id, params, resident=False, after_heavy_import=None):
    after_heavy_import()
    g["_emit"]({"id":id,"event":"progress","stage":"load","pid":os.getpid()})
    if params.get("mode")=="terminal-less-exit":
        os._exit(17)
    if params.get("mode")=="noncooperative":
        time.sleep(5)
    g["_emit"]({"id":id,"result":{"sections":[{"start":0,"end":1,"label":"verse"}],"pid":os.getpid()}})
g["_run_real_job"]=synthetic
g["main"]()
"""
s_launch="""import json,subprocess,sys
worker,supervisor,worker_launch=json.loads(sys.stdin.readline())
g={"__name__":"sf_supervisor","__file__":"/synthetic/ai/section_supervisor.py"}
exec(compile(supervisor,"section_supervisor.py","exec"),g)
real_popen=subprocess.Popen
def substitute(args,**kw):
    assert __import__("os").path.basename(args[1])=="section_worker.py" and args[-1]=="--resident"
    proc=real_popen([sys.executable,"-I","-B","-c",worker_launch],**kw)
    proc.stdin.write(json.dumps(worker)+chr(10))
    proc.stdin.flush()
    return proc
g["subprocess"].Popen=substitute
g["CANCEL_GRACE_SECONDS"]=0.05
read_resident=g["_resident_reader_thread_fn"]
def signal_reaped(proc):
    try:
        read_resident(proc)
    finally:
        g["_emit"]({"fixture":"reaped","pid":proc.pid})
g["_resident_reader_thread_fn"]=signal_reaped
g["main"]()
# The pipe readers are daemon threads and the reap marker above writes to stdout.
# Let them finish, or interpreter shutdown can abort on the held stdout lock.
for thread in g["threading"].enumerate():
    if thread is not g["threading"].main_thread():
        thread.join(2)
"""
def run(mode):
 argv=[sys.executable,'-I','-B','-c',s_launch]
 p=subprocess.Popen(argv,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env={**os.environ,'ELITESAND_SECTION_IDLE_SEC':'0.35','PYTHONUTF8':'1'},text=True,encoding='utf8')
 p.stdin.write(json.dumps([worker,supervisor,w_launch])+chr(10))
 p.stdin.flush()
 inbox=queue.Queue(); messages=[]
 def read_lines():
  for line in p.stdout:
   inbox.put(json.loads(line))
 reader=threading.Thread(target=read_lines,daemon=True)
 reader.start()
 def send(id,method,params={}):
  p.stdin.write(json.dumps(dict(id=id,method=method,params=params))+'\n');p.stdin.flush()
 def get(pred,timeout):
  deadline=time.monotonic()+timeout
  while time.monotonic()<deadline:
   try:
    msg=inbox.get(timeout=max(0, deadline-time.monotonic()))
   except queue.Empty:
    return None
   messages.append(msg)
   if pred(msg):return msg
  return None
 try:
  send('A','analyze',{'mode':mode})
  started=get(lambda m:m.get('event')=='progress',2)
  if mode=='noncooperative':
   send('cancel-A','cancel',{'jobId':'A'})
   assert get(lambda m:m.get('id')=='cancel-A',2)['result']['cancelled']
  terminal=get(lambda m:m.get('id')=='A' and ('result' in m or 'error' in m),2)
  send('B','analyze')
  after=get(lambda m:m.get('id')=='B' and ('result' in m or 'error' in m),2)
  fresh=None
  if mode=='normal':
   assert get(lambda m:m.get('fixture')=='reaped',3) is not None, messages
   send('C','analyze')
   fresh=get(lambda m:m.get('id')=='C' and 'result' in m,3)
  p.stdin.close();p.wait(3);reader.join(1)
  while not inbox.empty():
   messages.append(inbox.get_nowait())
  return dict(started=started,terminal=terminal,next=after,fresh=fresh,stderr=p.stderr.read(),rc=p.returncode,terminals=[m.get('id') for m in messages if 'result' in m or 'error' in m])
 finally:
  if p.poll() is None:
   try:
    p.stdin.close()
    p.wait(2)
   except (OSError,subprocess.TimeoutExpired):
    p.kill();p.wait(3)
  reader.join(1)
  p.stdout.close();p.stderr.close()
print(json.dumps(run(sys.argv[1])))
`;
const RESIDENT_OWNERSHIP_PROBE = String.raw`import json,sys,types
_,src=json.loads(sys.stdin.readline())

def new():
    ns={"__name__":"sf_native","__file__":"/synthetic/ai/section_supervisor.py"}
    exec(compile(src,"section_supervisor.py","exec"),ns)
    sent=[]; ns["_emit"]=sent.append
    return ns,sent
def request(id):
    return {"id":id,"method":"analyze","params":{}}
def as_proc(on_write=lambda:None):
    messages=[]; trace=[]; check=lambda:None
    class Proc:
        def __init__(self):
            self.stdin = types.SimpleNamespace(write=self.write,flush=lambda:None)
            self.ended=False
        def poll(self):
            check()
            return -15 if self.ended else None
        def write(self,line):
            on_write()
            messages.append(json.loads(line))
        def terminate(self):
            trace.append(("terminate", [m.get("id") for m in messages]))
            self.ended=True
    proc=Proc()
    return proc,messages,trace

def cancellation_owner():
    ns,out=new()
    p,msg,trace=as_proc()
    ns["_resident_proc"]=p
    ns["handle_analyze"](request("A"))
    timers=[]
    ns["threading"]=types.SimpleNamespace(Thread=lambda target,daemon:types.SimpleNamespace(start=lambda:timers.append(target)))
    ns["time"]=types.SimpleNamespace(sleep=lambda _:None)
    ns["handle_cancel"]({"id":"ack-A","params":{"jobId":"A"}})
    real_poll=p.poll
    def crossing():
        if ns["_active_lock"].locked():
            return real_poll()
        # In production the stdout reader receives A's terminal message at this boundary,
        # then the Node controller is free to submit B to this same live worker.
        p.poll=real_poll
        with ns["_active_lock"]:
            ns["_active_job"] = None
        ns["handle_analyze"](request("B"))
        return real_poll()
    p.poll=crossing
    timers[0]()
    if ns["_active_job"]["id"] == "A":
        # Even if A's result was buffered when terminate ran, the worker must
        # be reaped before the successor can get the single GPU slot.
        p.stdout=[json.dumps({"id":"A","result":{"late":True}})]
        p.wait=lambda: None
        p.returncode=-15
        ns["_resident_reader_thread_fn"](p)
        replacement,newmsgs,_=as_proc()
        ns["_resident_proc"]=replacement
        ns["handle_analyze"](request("B"))
        return {"newOwner":ns["_active_job"]["id"],"workerAfterB":replacement.ended,"trace":trace,"acks":out,"freshWrites":[m["id"] for m in newmsgs]}
    return {"newOwner":ns["_active_job"]["id"],"workerAfterB":p.ended,"trace":trace,"acks":out}

def pipe_retry_owner():
    ns,out=new()
    def gone():
        old.ended=True
        # The identical _resident_reader_thread_fn finally branch performs this
        # while first write returns EPIPE and before the sender reacquires _active_lock.
        ns["_resident_reader_thread_fn"](old)
        raise BrokenPipeError("synthetic pipe raced idle exit")
    old,oldmsg,_=as_proc(gone); newproc,newmsg,_=as_proc()
    old.stdout=[]
    old.wait=lambda:None
    old.returncode=0
    ns["_resident_proc"]=old
    actual=ns["_ensure_resident_worker_locked"]
    def spawn_stub():
        if ns["_resident_proc"] is None:
            ns["_resident_proc"]=newproc
            return newproc
        return actual()
    ns["_ensure_resident_worker_locked"]=spawn_stub
    ns["handle_analyze"](request("A"))
    ns["handle_analyze"](request("B"))
    return {"jobsWrittenToSameReplacement":[m["id"] for m in newmsg],"jobInSupervisor":ns["_active_job"]["id"],"earlyError":out}

def owned_pipe_retry():
    ns,out=new()
    def close_before_first_write():
        old.ended=True
        raise BrokenPipeError("test: idle old worker died")
    old,_,_=as_proc(close_before_first_write); replacement,nmsg,_=as_proc()
    old.stdout=[]
    old.wait=lambda:None
    old.returncode=0
    ns["_resident_proc"]=old
    actual=ns["_ensure_resident_worker_locked"]
    def spawn_stub():
        if ns["_resident_proc"] is None:
            ns["_resident_proc"]=replacement
            return replacement
        return actual()
    ns["_ensure_resident_worker_locked"]=spawn_stub
    ns["handle_analyze"](request("A"))
    ns["_resident_reader_thread_fn"](old)
    return {"actual":ns["_active_job"]["proc"] is replacement,"writes":[m["id"] for m in nmsg],"oldOutput":out}

def run_safe(f):
    try:
        return f()
    except Exception as exc:
        return {"fixtureError": type(exc).__name__, "message": str(exc)}
print(json.dumps({"cancel_check_then_B":run_safe(cancellation_owner),"broken_pipe_receiver_race":run_safe(pipe_retry_owner),"owned_retry":run_safe(owned_pipe_retry)}))

`;

function runResidentProbe(t, script, mode) {
  const { spawnSync } = require('node:child_process');
  const python = process.env.ELITESAND_TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const sources = ['section_worker.py', 'section_supervisor.py'].map((name) =>
    fs.readFileSync(path.join(__dirname, '../ai', name), 'utf8'));
  const result = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', script, mode], {
    input: JSON.stringify(sources) + '\n', encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  if (result.error?.code === 'ENOENT') {
    t.skip('Python is required for the resident worker protocol test');
    return null;
  }
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('resident SongFormer worker crash ends its own job and lets the next song run', (t) => {
  const result = runResidentProbe(t, RESIDENT_PIPE_PROBE, 'terminal-less-exit');
  if (!result) return;
  assert.equal(result.started.event, 'progress');
  assert.equal(result.terminal?.id, 'A');
  assert.equal(result.terminal.error.code, 'INTERNAL');
  assert.equal(result.terminal.error.retryable, true);
  assert.equal(result.next.id, 'B');
  assert.ok(result.next.result?.sections.length);
  assert.notEqual(result.next.result.pid, result.started.pid);
  assert.deepEqual(result.terminals, ['A', 'B']);
  assert.equal(result.stderr, '');
});

test('resident SongFormer cancel escalation reaps the worker, then queues another song', (t) => {
  const result = runResidentProbe(t, RESIDENT_PIPE_PROBE, 'noncooperative');
  if (!result) return;
  assert.deepEqual(result.terminal, { id: 'A', error: { code: 'CANCELLED', retryable: false } });
  assert.equal(result.next.id, 'B');
  assert.ok(result.next.result?.sections.length);
  assert.notEqual(result.next.result.pid, result.started.pid);
  assert.deepEqual(result.terminals, ['cancel-A', 'A', 'B']);
  assert.equal(result.stderr, '');
});

test('resident SongFormer reuses a warm worker, then quietly releases and recreates it after idle', (t) => {
  const result = runResidentProbe(t, RESIDENT_PIPE_PROBE, 'normal');
  if (!result) return;
  assert.equal(result.terminal.result.pid, result.next.result.pid);
  assert.notEqual(result.fresh.result.pid, result.next.result.pid);
  assert.deepEqual(result.terminals, ['A', 'B', 'C']);
  assert.equal(result.rc, 0);
  assert.equal(result.stderr, '');
});

test('resident SongFormer never terminates B after checking A, or announces A complete before reap', (t) => {
  const result = runResidentProbe(t, RESIDENT_OWNERSHIP_PROBE, 'races');
  if (!result) return;
  const cancellation = result.cancel_check_then_B;
  assert.equal(cancellation.newOwner, 'B');
  assert.equal(cancellation.workerAfterB, false);
  assert.deepEqual(cancellation.trace, [['terminate', ['A', null]]]);
  assert.deepEqual(cancellation.freshWrites, ['B']);
  assert.deepEqual(cancellation.acks, [
    { id: 'ack-A', result: { cancelled: true } },
    { id: 'A', error: { code: 'CANCELLED', retryable: false } },
  ]);
});

test('resident SongFormer retries only while the same request is owned, ignoring the old worker exit', (t) => {
  const result = runResidentProbe(t, RESIDENT_OWNERSHIP_PROBE, 'races');
  if (!result) return;
  const finished = result.broken_pipe_receiver_race;
  assert.deepEqual(finished.jobsWrittenToSameReplacement, ['B']);
  assert.equal(finished.jobInSupervisor, 'B');
  assert.equal(finished.earlyError.length, 1);
  assert.equal(finished.earlyError[0].id, 'A');
  assert.equal(finished.earlyError[0].error.code, 'INTERNAL');
  assert.deepEqual(result.owned_retry, { actual: true, writes: ['A'], oldOutput: [] });
});
