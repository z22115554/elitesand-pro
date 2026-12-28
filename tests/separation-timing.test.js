'use strict';
// 人聲分離各階段計時：Node 這邊把 worker 回報的秒數排成一行日誌；Python 那邊的計時包裝不能影響原本的呼叫。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { formatSeparationTiming } = require('../server/services/separation-timing');

function runWorkerCheck(t, script) {
  const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
  if (!python) { t.skip('這台機器沒有 Python'); return; }
  const result = spawnSync(python, ['-B', '-c', `
import importlib.util, sys
from types import SimpleNamespace
spec = importlib.util.spec_from_file_location("worker_under_test", sys.argv[1])
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
${script}`, path.join(__dirname, '..', 'ai', 'worker.py')], { input: '', encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

test('Kim 的 CUDA 等待只套用到新 worker 的預設 context，驅動不支援就略過', t => {
  runWorkerCheck(t, `
import ctypes, os
from unittest.mock import Mock, patch
torch = SimpleNamespace(version=SimpleNamespace(cuda="12.4"), cuda=SimpleNamespace(is_initialized=lambda: False))
sys.modules["torch"] = torch
os.environ.pop("CUDA_VISIBLE_DEVICES", None)
cu = Mock()
cu.cuInit.return_value = 0
def device(out, index):
    assert index == 0
    out._obj.value = 5
    return 0
def state(dev, flags, active):
    assert dev.value == 5
    flags._obj.value = requested
    active._obj.value = in_use
    return 0
cu.cuDeviceGet.side_effect = device
cu.cuDevicePrimaryCtxGetState.side_effect = state
apply = cu.cuDevicePrimaryCtxSetFlags_v2
apply.return_value = 0
wait = worker._prefer_blocking_cuda_wait
with patch.object(ctypes, "WinDLL", create=True, return_value=cu) as loader:
    with patch.object(sys, "platform", "darwin"):
        assert not wait()
    with patch.object(sys, "platform", "win32"):
        with patch.dict(os.environ, CUDA_VISIBLE_DEVICES="-1"):
            assert not wait()
        with patch.object(torch.version, "cuda", None):
            assert not wait()
        with patch.object(torch.cuda, "is_initialized", lambda: True):
            assert not wait()
        loader.assert_not_called()
        for requested, in_use in [(0, 1), (1, 0), (2, 0), (8, 0)]:
            assert not wait()
        requested = in_use = 0
        for stage in ["cuInit", "cuDeviceGet", "cuDevicePrimaryCtxGetState"]:
            with patch.object(cu, stage, return_value=1):
                assert not wait()
        apply.assert_not_called()
        assert wait()
        assert apply.call_count == 1
        dev, value = apply.call_args.args
        assert dev.value == 5 and value == 4
        apply.return_value = 1
        assert not wait()
        apply.side_effect = AttributeError("legacy driver")
        assert not wait()
        loader.side_effect = OSError("driver missing")
        assert not wait()
`);
});

test('CUDA 僅映射指定的 Kim 權重，映射不支援可退回一般讀取，出錯也還原 torch.load', t => {
  runWorkerCheck(t, `
import os, zipfile, tempfile
calls = []
def original(path, **kw):
    calls.append(kw)
    if failed and kw.get("mmap"):
        raise RuntimeError(failed)
    return 7
torch = sys.modules["torch"] = SimpleNamespace(load=original)
name = "vocals_mel_band_roformer.ckpt"
class Separator:
    torch_device = SimpleNamespace(type="cuda")
    def load_model(self, model_filename):
        torch.load("elsewhere", map_location="cuda")
        return torch.load(os.path.join(folder, model_filename), map_location="cuda:0", weights_only=True)
with tempfile.TemporaryDirectory() as folder:
    with zipfile.ZipFile(os.path.join(folder, name), "w") as z:
        z.writestr("fixture", b"123")
    sep = Separator()
    failed = ""
    assert worker._load_separation_model(sep, name, folder) == 7
    assert calls == [dict(map_location="cuda"), dict(map_location="cpu", weights_only=True, mmap=True)]
    assert torch.load is original
    failed = "mmap unsupported"
    worker._load_separation_model(sep, name, folder)
    assert calls[-1] == dict(map_location="cpu", weights_only=True)
    failed = "broken weights"
    try:
        worker._load_separation_model(sep, name, folder)
        raise AssertionError("checkpoint error swallowed")
    except RuntimeError as e:
        assert str(e) == failed
    assert torch.load is original
    for device, model in [("cpu", name), ("mps", name), ("cuda", "other.ckpt")]:
        sep.torch_device.type = device
        worker._load_separation_model(sep, model, folder)
        assert calls[-1]["map_location"] == "cuda:0"
`);
});

test('套件吞掉取消訊號回傳空結果時，worker 仍回報取消，不觸發重試', t => {
  runWorkerCheck(t, `
import tempfile
messages = []
worker._emit = messages.append
worker._install_progress_and_cancel_hook = lambda *args: lambda: None
worker._watch_stdin_for_cancel = lambda: None
class Separator:
    def __init__(self, **kwargs): pass
    def load_model(self, **kwargs): pass
    def separate(self, path):
        worker._cancel_requested.set()
        return []
sys.modules["audio_separator"] = SimpleNamespace()
sys.modules["audio_separator.separator"] = SimpleNamespace(Separator=Separator)
with tempfile.TemporaryDirectory() as folder:
    worker._run_real_job("stop", dict(inputPath=sys.argv[1], outputDir=folder))
assert messages[-1]["error"] == dict(code="CANCELLED", retryable=False)
`);
});

test('延後編譯僅限已知 librosa 核心，第一次呼叫時才用原簽名編譯一次', t => {
  runWorkerCheck(t, `
compiled = []
def factory(signature, cache):
    def decorate(fn):
        compiled.append((signature, cache, fn.__module__))
        return lambda v, offset=0: fn(v) + offset
    return decorate
lazy = worker._defer_librosa_kernels(factory)
def _localmax(v): return v*2
_localmax.__module__ = "librosa.util.utils"
kernel = lazy("sig", cache=True)(_localmax)
assert not compiled
assert kernel(3, offset=1) == 7 and kernel(2) == 4
assert compiled == [("sig", True, "librosa.util.utils")]
_localmax.__module__ = "other"
lazy("another", cache=False)(_localmax)
assert compiled[-1] == ("another", False, "other")
`);
});

test('不熟悉的音訊格式、非預設位元率或磁碟空間不足都走原本輸出', t => {
  runWorkerCheck(t, `
from unittest.mock import patch
model = SimpleNamespace(output_format="MP3", output_dir="dest", output_bitrate=None, use_soundfile=False)
audio = SimpleNamespace(subtype="MPEG_LAYER_III", channels=2, duration=200)
sys.modules["soundfile"] = SimpleNamespace(info=lambda path: audio)
with patch("shutil.disk_usage", return_value=SimpleNamespace(free=1024**3)):
    assert worker._can_pair_mp3(model, worker._source_info("song"))
    assert not worker._can_pair_mp3(model, None)
    for obj, key, value in [(audio,"subtype","PCM_24"),(audio,"channels",6),(model,"output_format","wav"),
                            (model,"output_bitrate","192k"),(model,"use_soundfile",True)]:
        with patch.object(obj,key,value):
            assert not worker._can_pair_mp3(model, audio)
with patch("shutil.disk_usage", return_value=SimpleNamespace(free=1024)):
    assert not worker._can_pair_mp3(model, audio)
`);
});

test('合併寫出維持兩軌順序與位元率，失敗可沿用原音軌，取消不覆蓋原檔', t => {
  runWorkerCheck(t, `
from pathlib import Path
from unittest.mock import patch
import subprocess, tempfile
class Segment:
    converter = "ffmpeg"
    @staticmethod
    def from_wav(src):
        def export(target, **kwargs):
            assert kwargs == dict(format="mp3", bitrate="320k")
            Path(target).write_bytes(Path(src).read_bytes() + b"-serial")
            return open(target, "rb")
        return SimpleNamespace(export=export)
sys.modules["pydub"] = SimpleNamespace(AudioSegment=Segment)
calls = []
def encode(cmd):
    calls.append(cmd)
    assert cmd[0] == "ffmpeg"
    for i, pos in enumerate(p for p, arg in enumerate(cmd) if arg == "-map"):
        assert cmd[pos+1:pos+6] == [str(i)+":a:0", "-b:a", "320k", "-f", "mp3"]
        Path(cmd[pos+6]).write_bytes(str(i).encode())
class Separator:
    def separate(self, src):
        assert model.output_format == "wav"
        names = ["song_(other).wav", "song_(vocals).wav"]
        for i, name in enumerate(names):
            (Path(model.output_dir)/name).write_bytes(str(i).encode())
        return names
with tempfile.TemporaryDirectory() as folder:
    sep = Separator()
    model = sep.model_instance = SimpleNamespace(output_format="mp3", output_dir=folder)
    timings = {}
    with patch.object(worker, "_run_stem_encoder", encode):
        names = worker._separate_mp3(sep, "input", folder, timings)
    assert len(calls) == 1 and names == ["song_(other).mp3", "song_(vocals).mp3"]
    def results(): return [(Path(folder)/name).read_bytes() for name in names]
    assert results() == [b"0", b"1"] and "writeS" in timings
    with patch.object(worker, "_run_stem_encoder", side_effect=subprocess.TimeoutExpired("ffmpeg", 1)):
        worker._separate_mp3(sep, "input", folder, timings)
    assert results() == [b"0-serial", b"1-serial"]
    def cancel(cmd):
        encode(cmd)
        worker._cancel_requested.set()
    with patch.object(worker, "_run_stem_encoder", cancel):
        try:
            worker._separate_mp3(sep, "input", folder, timings)
            raise AssertionError("lost cancellation")
        except worker._CancelledDuringInference:
            pass
    assert results() == [b"0-serial", b"1-serial"]
    assert model.output_format == "mp3" and model.output_dir == folder
    assert sorted(p.name for p in Path(folder).iterdir()) == names
`);
});

test('Kim CUDA 核心須逐位元一致才能沿用，編譯失敗或比對不同就停用，OOM 仍交給原有降級流程', t => {
  runWorkerCheck(t, `
import os
from unittest.mock import Mock
path = os.path.join(os.path.dirname(sys.argv[1]), "kim_cuda.py")
spec = importlib.util.spec_from_file_location("kim_cuda", path)
gpu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gpu)
torch = SimpleNamespace(uint8="u8", equal=lambda a,b: a == b, OutOfMemoryError=MemoryError)
class Bits:
    def __init__(self, value): self.value = value
    def view(self, dtype):
        assert dtype == "u8"
        return self.value
kernel = Mock(return_value=Bits(0))
check = gpu._CheckedKernel(torch, kernel)
assert check.call((), lambda x: (x, Bits(1))) is None
assert check.call((), None) is None and kernel.call_count == 1
good = gpu._CheckedKernel(torch, kernel)
assert good.call((), lambda x: (x, Bits(0))).value == 0
assert good.call((), None).value == 0
kernel.side_effect = RuntimeError("compile failed")
assert good.call((), None) is None and good.kernel is None
for error in (MemoryError(), RuntimeError("CUDA out of memory")):
    kernel.side_effect = error
    try:
        gpu._CheckedKernel(torch, kernel).call((), None)
        raise AssertionError("lost OOM")
    except type(error) as exc:
        assert exc is error
`);
});

test('離開分離工作或載入加速失敗都還原原版，CPU 和已編譯模型不安裝 CUDA 快速路徑', t => {
  runWorkerCheck(t, `
import os
spec = importlib.util.spec_from_file_location("kim_cuda", os.path.join(os.path.dirname(sys.argv[1]), "kim_cuda.py"))
gpu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gpu)
class MelBandRoformer:
    training = False
net = MelBandRoformer()
model = SimpleNamespace(model_run=net)
calls = []
def setup(net, stack):
    calls.append("install")
    stack.callback(calls.append, "restore")
    if fail: raise ImportError("optional")
gpu._install = setup
for fail in (False, True):
    calls.clear()
    try:
        with gpu.optimized(model):
            assert calls == (["install", "restore"] if fail else ["install"])
            raise worker._CancelledDuringInference()
    except worker._CancelledDuringInference:
        pass
    assert calls == ["install", "restore"]
calls.clear()
model.is_torch_compiled = True
with gpu.optimized(model): pass
assert not calls
for device, duration in [("cpu", 178), ("mps", 178), ("cuda", 6), ("cuda", 29.9)]:
    sep = SimpleNamespace(torch_device=SimpleNamespace(type=device))
    ctx = worker._kim_cuda_context(sep, SimpleNamespace(duration=duration))
    assert isinstance(ctx, worker.nullcontext)
assert isinstance(worker._kim_cuda_context(None, None), worker.nullcontext)
`);
});

test('每個階段各列一項，沒被算到的時間歸在「其他」，總計含開始前的等待', () => {
  const line = formatSeparationTiming({
    timing: { importS: 9.81, initS: 2.1, loadModelS: 6.02, readAudioS: 3.1, inferenceS: 21.4, writeS: 9.9, separateS: 34.6, totalS: 53 },
    queuedMs: 1200, attemptMs: 54000,
  });
  assert.equal(line, '總計 55.2s｜開始前等待 1.2s｜載入程式 9.8s｜準備引擎 2.1s｜載入模型 6.0s｜讀音檔 3.1s｜推論 21.4s｜寫出檔案 9.9s｜其他 1.7s');
});

test('worker 沒回報分段（舊版或假工作）時只列等待與這一次嘗試；什麼都沒有就不寫', () => {
  assert.equal(formatSeparationTiming({ timing: null, queuedMs: 500, attemptMs: 3000 }), '總計 3.5s｜開始前等待 0.5s｜這一次嘗試 3.0s');
  assert.equal(formatSeparationTiming({}), '');
  assert.equal(formatSeparationTiming(), '');
});

test('亂七八糟的數值不會進日誌，也不會丟例外', () => {
  const line = formatSeparationTiming({ timing: { importS: 'abc', initS: -1, loadModelS: null, inferenceS: 20 }, queuedMs: NaN, attemptMs: 25000 });
  assert.equal(line, '總計 25.0s｜推論 20.0s｜其他 5.0s');
});

test('分離協調器把計時寫成一行本機日誌，而且不放進匿名統計', () => {
  const jobs = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'ai-separation-jobs.js'), 'utf8');
  assert.match(jobs, /timing: result\.timing/);
  assert.match(jobs, /log\.info\(`分離耗時 track=/);
  const telemetry = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'telemetry-fields.js'), 'utf8');
  assert.doesNotMatch(telemetry, /importS|loadModelS|inferenceS/);
});

test('Python 計時包裝：累加秒數、回傳值與例外照舊、物件沒有那個方法就略過', (t) => {
  const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
  if (!python) { t.skip('這台機器沒有 Python'); return; }
  const script = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("worker_under_test", sys.argv[1])
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)  # stdin 是空的，不會跑任何工作
class Model:
    def demix(self, mix):
        return {"vocals": mix * 2}
    def boom(self):
        raise ValueError("x")
timings = {}
m = Model()
wrapped = worker._time_calls(m, "demix", timings, "inferenceS")
missing = worker._time_calls(m, "nope", timings, "writeS")
worker._time_calls(m, "boom", timings, "boomS")
out = m.demix(3); m.demix(4)
raised = False
try:
    m.boom()
except ValueError:
    raised = True
print(json.dumps({"wrapped": wrapped, "missing": missing, "out": out, "raised": raised, "keys": sorted(timings), "ok": timings["inferenceS"] >= 0}))
`;
  const result = spawnSync(python, ['-c', script, path.join(__dirname, '..', 'ai', 'worker.py')], { input: '', encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim().split('\n').pop()), {
    wrapped: true, missing: false, out: { vocals: 6 }, raised: true, keys: ['boomS', 'inferenceS'], ok: true,
  });
});
