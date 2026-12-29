#!/usr/bin/env python3
"""AI Separation sidecar supervisor.

Long-lived process spawned once by Node (server/services/ai-separation.js).
Talks NDJSON over stdin/stdout (see docs/AI-SEPARATION-PLAN.md §4). Every
`separate` request gets its own short-lived worker.py process so a crash or
OOM in one job can never take the supervisor down with it — the supervisor
detects the dead worker, reports a retryable error, and stays ready for the
next job.

One inference job at a time. A Windows preloader is single-use and can be
claimed only with the same environment. It never loads a checkpoint before
a real job. Availability probes can reuse that worker on Windows NVIDIA.
"""
import json
import os
import subprocess
import sys
import threading
import time

WORKER_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "worker.py")
CANCEL_GRACE_SECONDS = 2.0
PREPARE_TTL = 30.0
_prepared = None

_stdout_lock = threading.Lock()
_active_job = None  # dict: id, proc, reader_thread, cancel_initiated (bool)
_active_lock = threading.Lock()


def _emit(obj):
    with _stdout_lock:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def _clear_active_job(job_id):
    """Clear _active_job if it's still this job, returning its dict (for
    callers that need cancel_initiated etc. — read it under the same lock
    as the clear so there's no window where the job info could be seen as
    already gone)."""
    global _active_job
    with _active_lock:
        if _active_job is not None and _active_job["id"] == job_id:
            job = _active_job
            _active_job = None
            if job.get("released") is not None:
                job["released"].set()
            return job
    return None


def _stderr_reader_thread_fn(proc):
    # audio_separator（跟 Python logging 本身）預設把一堆 INFO log 寫到 stderr。
    # 曾經直接把 worker 的 stderr 設成 stderr=sys.stderr（繼承 supervisor 自己的
    # handle）——在 Windows 上、supervisor 自己的 stderr 又是被 Node 用 pipe 接住
    # 時，這個 handle 繼承會壞掉，worker 一開始寫 log 就整個卡死在等一個沒人在讀
    # 的管線（2026-08-17 實測：worker 卡在 emit 完第一個 progress 事件之後，
    # GPU 完全閒置，因為它還沒真的走到 CUDA 那一步就先卡在寫 log）。改成獨立
    # PIPE 並在這裡主動讀掉，才不會回頭把整個 process 卡住。
    try:
        for line in proc.stderr:
            if not line.strip():
                continue
            sys.stderr.write("[worker] " + line)
            sys.stderr.flush()
    except Exception:  # noqa: BLE001 - 這條 thread 掛了也不該拖累主流程
        pass


def _reader_thread_fn(job_id, proc):
    terminal_seen = False
    try:
        for line in proc.stdout:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                continue
            if "result" in msg or "error" in msg:
                # 收到終局事件當下就讓下一個 job 可以排進來，不要卡到
                # OS 真的回收這個 process（proc.wait()）——那段空窗會讓
                # Node 端「job 完成後馬上送下一個」誤撞成 BUSY。
                terminal_seen = True
                _clear_active_job(job_id)
            with _stdout_lock:
                sys.stdout.write(line + "\n")
                sys.stdout.flush()
    finally:
        proc.wait()
        cleared_job = _clear_active_job(job_id)
        if not terminal_seen:
            # Worker died without reporting — synthesize the terminal event
            # so Node never hangs waiting for one that will never arrive.
            if cleared_job is not None and cleared_job.get("cancel_initiated"):
                _emit({"id": job_id, "error": {"code": "CANCELLED", "retryable": False}})
            else:
                code = proc.returncode
                _emit({
                    "id": job_id,
                    "error": {
                        "code": "INTERNAL",
                        "retryable": True,
                        "message": f"worker terminated unexpectedly (exit code {code})",
                    },
                })


def handle_hello(request):
    _emit({"id": request.get("id"), "result": {"pong": True, "pid": os.getpid()}})


def handle_probe(request):
    if _use_worker_probe():
        started = time.monotonic()
        try:
            result = _probe_in_worker(request)
        except (ValueError, OSError, RuntimeError, AttributeError) as exc:
            # Keep the original probe for a missing or older worker. Do not
            # start a second heavy import near the Node request deadline.
            if time.monotonic() - started >= 6:
                _emit({"id": request.get("id"), "result": {
                    "implemented": True, "cudaAvailable": False, "error": str(exc)}})
                return
        else:
            _emit({"id": request.get("id"), "result": result})
            return
    # 只回答主 Python 引擎能不能使用 CUDA；產品層不把這個能力做成使用者選項，
    # 但協調器需要它來維持 Python GPU → WebGPU → CPU 的固定順序。探測失敗時
    # 保守回 false，讓工作走 WebGPU/CPU，不因驅動資訊查詢本身卡死。
    # macOS（Apple Silicon）沒有 CUDA，「GPU 那條」是 MPS：mpsAvailable 讓協調器照同一個順序走
    # Python GPU（MPS）→ CPU。Windows 這裡永遠回 mpsAvailable: False，行為不變。
    try:
        import torch
        available = bool(torch.cuda.is_available())
        name = torch.cuda.get_device_name(0) if available else None
        mps = False
        if sys.platform == "darwin":
            try:
                mps = bool(torch.backends.mps.is_available())
            except Exception:  # noqa: BLE001
                mps = False
        _emit({"id": request.get("id"), "result": {"implemented": True, "cudaAvailable": available, "mpsAvailable": mps,
                                                   "deviceName": name or ("mps" if mps else None)}})
    except Exception as exc:  # noqa: BLE001
        _emit({"id": request.get("id"), "result": {"implemented": True, "cudaAvailable": False, "error": str(exc)}})


def _worker_env(request):
    env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
    # FFmpeg may have been installed after this supervisor started.
    if "workerPath" in request:
        path = request.pop("workerPath")
        if isinstance(path, str):
            env["PATH"] = path
        elif path is None:
            env.pop("PATH", None)
    return env


def _spawn_worker(env, prepare=False, probe=False):
    args = [sys.executable, WORKER_PATH]
    if prepare:
        args.append("--prepare-import")
    elif probe:
        args.append("--probe")
    proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, encoding="utf-8", env=env)
    try:
        threading.Thread(target=_stderr_reader_thread_fn, args=(proc,), daemon=True).start()
    except RuntimeError:
        _discard_worker(proc)
        raise
    return proc


def _discard_worker(proc):
    # Only for a job that hasn't started. Never discard the active worker here.
    if proc.poll() is None:
        try:
            proc.terminate()
        except OSError:
            pass
    try:
        proc.wait(timeout=1)
    except subprocess.TimeoutExpired:
        return
    for pipe in (proc.stdin, proc.stdout):
        try:
            pipe.close()
        except OSError:
            pass


def _can_prepare(free_gib=3):
    if sys.platform != "win32" or os.environ.get("CUDA_VISIBLE_DEVICES") in ("", "-1"):
        return False
    try:
        import ctypes
        mem = (ctypes.c_uint64 * 8)()
        mem[0] = ctypes.sizeof(mem)
        if ctypes.WinDLL("kernel32.dll", winmode=0x800).GlobalMemoryStatusEx(ctypes.byref(mem)):
            return min(mem[2], mem[4]) >= free_gib * 1024 ** 3
    except (OSError, AttributeError, TypeError):
        pass
    return False


def _cpu_times():
    # GetSystemTimes includes idle in kernel. A failed reading skips the hint.
    if sys.platform != "win32" or (os.cpu_count() or 0) < 6:
        return None
    try:
        import ctypes
        idle, kernel, user = (ctypes.c_uint64() for _ in range(3))
        dll = ctypes.WinDLL("kernel32.dll", winmode=0x800)
        if dll.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user)):
            return idle.value, kernel.value + user.value
    except (OSError, AttributeError, TypeError):
        pass
    return None


def _can_overlap(job, after_job):
    if (not job or job["id"] != after_job or job["cancel_initiated"]
            or not job.get("cpu") or not _can_prepare(5)):
        return False
    now = _cpu_times()
    idle, total = job["cpu"]
    return bool(now and now[1] > total and now[0] - idle >= (now[1] - total) * 0.35)


def _expire(prepared):
    global _prepared
    while not prepared["claimed"].wait(1):
        if (prepared["proc"].poll() is None and time.monotonic() < prepared["until"]
                and (prepared.get("probed") or _can_prepare())):
            continue
        with _active_lock:
            if _prepared is not prepared:
                return
            _prepared = None
        _discard_worker(prepared["proc"])
        return


def _use_worker_probe():
    # Only hand off probes on Windows NVIDIA systems. Keep the original
    # engine choice for CPU, MPS and non-Windows installations.
    return (sys.platform == "win32" and os.environ.get("CUDA_VISIBLE_DEVICES") not in ("", "-1")
            and os.path.isfile(os.path.join(os.environ.get("SystemRoot", ""), "System32", "nvcuda.dll")))


def _park(proc, env, ttl, probed=False, after_job=None):
    global _prepared
    _prepared = {"proc": proc, "path": env.get("PATH"), "claimed": threading.Event(),
                 "until": time.monotonic() + ttl, "probed": probed, "after_job": after_job}
    try:
        threading.Thread(target=_expire, args=(_prepared,), daemon=True).start()
    except RuntimeError:
        _prepared = None
        _discard_worker(proc)


def _probe_in_worker(request):
    # A probe imports PyTorch. During dispatch do that in the worker that
    # will actually run the job. A confirmed import can reuse its first
    # availability check, too. Ordinary panel probes always exit.
    env = _worker_env(request)
    params = request.get("params") or {}
    immediate = params.get("forJob") is True
    deadline = time.monotonic() + 12
    if immediate:
        # Cancel is acknowledged before the reader releases the slot. Avoid
        # probing twice or returning BUSY for the very next queued song.
        with _active_lock:
            released = _active_job.get("released") if _active_job else None
        if released is not None:
            # The reader needs _active_lock. Wait outside it, counting
            # the handoff against the existing probe deadline.
            released.wait(CANCEL_GRACE_SECONDS + .25)
    with _active_lock:
        immediate = immediate and _active_job is None
        preload = (not immediate and params.get("forImport") is True
                   and _active_job is None and _prepared is None and _can_prepare())
        proc = _claim_worker(request, env) if immediate else None
    if proc is None:
        proc = _spawn_worker(env, probe=True)
    keep = False

    def expire_probe():
        if proc.poll() is None:
            try:
                proc.terminate()
            except OSError:
                pass

    timer = threading.Timer(max(0, deadline - time.monotonic()), expire_probe)
    timer.daemon = True
    try:
        timer.start()
        proc.stdin.write('{"method":"probe","forImport":true}\n' if preload else '{"method":"probe"}\n')
        proc.stdin.flush()
        line = proc.stdout.readline()
        if not line:
            raise RuntimeError("No response from CUDA probe")
        reply = json.loads(line)
        result = reply.get("probe")
        preload = preload and reply.get("importReady") is True
        if not isinstance(result, dict) or type(result.get("cudaAvailable")) is not bool:
            raise ValueError("Invalid CUDA probe response")
        timer.cancel()
        timer.join()
        # The job request follows in the next IPC message. Reusing this
        # worker also avoids a second import on memory-constrained systems.
        if (immediate or preload) and result["cudaAvailable"] and proc.poll() is None:
            with _active_lock:
                if _active_job is None and _prepared is None and (immediate or _can_prepare()):
                    _park(proc, env, 3 if immediate else PREPARE_TTL, probed=immediate)
                    if preload:
                        result["prepared"] = _prepared is not None
                    keep = True
        return result
    finally:
        timer.cancel()
        if not keep:
            _discard_worker(proc)


def handle_prepare(request):
    # Explicit automatic accompaniment only. No model, downloads or CUDA context.
    global _prepared
    params = request.get("params") or {}
    after_job = params.get("afterJob")
    discard = None
    with _active_lock:
        if params.get("release"):
            if after_job and _prepared and _prepared.get("after_job") == after_job:
                discard, _prepared = _prepared, None
                discard["claimed"].set()
        elif _prepared is None:
            allowed = (_can_overlap(_active_job, after_job) if after_job
                       else _active_job is None and _can_prepare())
            if allowed:
                env = _worker_env(request)
                proc = _spawn_worker(env, prepare=True)
                _park(proc, env, 12 if after_job else PREPARE_TTL, after_job=after_job)
        ok = _prepared is not None
    if discard:
        _discard_worker(discard["proc"])
    _emit({"id": request.get("id"), "result": {"prepared": ok}})


def _claim_worker(request, env):
    global _prepared
    if _prepared is None:
        return None
    item, _prepared = _prepared, None
    item["claimed"].set()
    proc = item["proc"]
    params = request.get("params") or {}
    if (not params.get("forceCpu") and not params.get("fake") and params.get("useAutocast", True)
            and params.get("model", "vocals_mel_band_roformer.ckpt") == "vocals_mel_band_roformer.ckpt"
            and item["path"] == env.get("PATH") and time.monotonic() < item["until"]
            and (item.get("probed") or _can_prepare()) and proc.poll() is None):
        return proc
    _discard_worker(proc)
    return None


def _start_worker(request):
    env = _worker_env(request)
    data = json.dumps(request, ensure_ascii=False) + "\n"
    proc = _claim_worker(request, env)
    if proc is not None:
        try:
            proc.stdin.write(data)
            proc.stdin.flush()
            return proc
        except (OSError, ValueError):
            _discard_worker(proc)
    proc = _spawn_worker(env)
    try:
        proc.stdin.write(data)
        proc.stdin.flush()
        return proc
    except (OSError, ValueError):
        _discard_worker(proc)
        raise


def handle_separate(request):
    job_id = request.get("id")
    global _active_job
    with _active_lock:
        if _active_job is not None:
            _emit({
                "id": job_id,
                "error": {"code": "BUSY", "retryable": True, "message": "another job is already running"},
            })
            return
        proc = _start_worker(request)
        job = {"id": job_id, "proc": proc, "cancel_initiated": False}
        params = request.get("params") or {}
        if not params.get("forceCpu") and not params.get("fake"):
            job["cpu"] = _cpu_times()
        _active_job = job

    reader = threading.Thread(target=_reader_thread_fn, args=(job_id, proc), daemon=True)
    reader.start()


def handle_cancel(request):
    target_id = request.get("params", {}).get("jobId") or request.get("id")
    with _active_lock:
        job = _active_job if _active_job and _active_job["id"] == target_id else None
        if job is None:
            _emit({"id": request.get("id"), "result": {"cancelled": False, "reason": "no active job"}})
            return
        job["cancel_initiated"] = True
        job.setdefault("released", threading.Event())
        proc = job["proc"]

    try:
        proc.stdin.write(json.dumps({"method": "cancel"}, ensure_ascii=False) + "\n")
        proc.stdin.flush()
    except (BrokenPipeError, OSError):
        pass

    def _escalate():
        time.sleep(CANCEL_GRACE_SECONDS)
        if proc.poll() is None:
            proc.terminate()

    threading.Thread(target=_escalate, daemon=True).start()
    _emit({"id": request.get("id"), "result": {"cancelled": True}})


HANDLERS = {
    "hello": handle_hello,
    "probe": handle_probe,
    "prepare": handle_prepare,
    "separate": handle_separate,
    "cancel": handle_cancel,
}


def _shutdown():
    global _prepared
    with _active_lock:
        job = _active_job
        item, _prepared = _prepared, None
    if item:
        item["claimed"].set()
        _discard_worker(item["proc"])
    if job is not None and job["proc"].poll() is None:
        job["proc"].terminate()


def main():
    try:
        for raw_line in sys.stdin:
            # 有些工具會在第一行前面塞 UTF-8 BOM（PowerShell 的 -Encoding utf8 就是），
            # 那會讓 json.loads 直接失敗。先剝掉再判斷。
            line = raw_line.lstrip("\ufeff").strip()
            if not line:
                continue
            try:
                request = json.loads(line)
            except json.JSONDecodeError as exc:
                # 以前這裡是 silent continue：呼叫端只會等到 15 秒逾時，兩邊日誌都沒有
                # 任何線索。id 不明，喚不醒對應的 pending request，但至少要留下證據。
                _emit({"id": None, "error": {"code": "BAD_REQUEST", "retryable": False, "message": f"could not parse request line: {exc}"}})
                print(f"[supervisor] dropped unparseable stdin line: {exc}", file=sys.stderr, flush=True)
                continue
            if not isinstance(request, dict):
                # 合法 JSON 但不是物件（例如一行 `5`）。以前會在下一行 .get() 拋
                # AttributeError，而那個例外在迴圈外面，整個 supervisor 直接收攤。
                _emit({"id": None, "error": {"code": "BAD_REQUEST", "retryable": False, "message": "request must be a JSON object"}})
                print("[supervisor] dropped non-object stdin request", file=sys.stderr, flush=True)
                continue
            handler = HANDLERS.get(request.get("method"))
            if handler is None:
                _emit({"id": request.get("id"), "error": {"code": "INTERNAL", "retryable": False, "message": f"unknown method: {request.get('method')}"}})
                continue
            try:
                handler(request)
            except Exception as exc:  # noqa: BLE001 - 一個 request 處理失敗不該拖垮整個 supervisor
                # 2026-08-17 實測過真的會發生（UnicodeEncodeError），沒包住時整個 supervisor
                # process 直接崩潰、後面所有 job 全部收不到回應。
                _emit({"id": request.get("id"), "error": {"code": "INTERNAL", "retryable": True, "message": str(exc)}})
    finally:
        # stdin closed = Node/Electron is gone. Never leave an orphaned
        # worker process behind (memory `electron-quit-orphan-server`).
        _shutdown()


if __name__ == "__main__":
    main()
