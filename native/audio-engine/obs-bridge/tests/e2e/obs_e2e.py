# SPDX-License-Identifier: MPL-2.0
"""Linux 端對端測試的共用工具：無頭啟動 OBS、obs-websocket v5 用戶端、引擎控制、錄音分析。

需求：OBS Studio（含 obs-websocket）、xvfb-run、ffmpeg、Python 套件 websocket-client 1.8.0 與 numpy。
不會碰使用者自己的 OBS 設定：OBS 的 HOME 指到一個獨立的暫存資料夾。
"""
import json
import os
import shutil
import signal
import subprocess
import threading
import time

import numpy as np
import websocket  # websocket-client

RATE = 48000


def mono_ns():
    # Python 的 time.monotonic_ns() 在 Linux 就是 CLOCK_MONOTONIC，與 OBS 的 os_gettime_ns() 同一個時鐘
    return time.monotonic_ns()


# ------------------------------------------------------------------ OBS


class Obs:
    def __init__(self, home, plugin_so, plugin_data, test_so, port=4455, log=print):
        self.home = home
        self.plugin_so = plugin_so
        self.plugin_data = plugin_data
        self.test_so = test_so
        self.port = port
        self.proc = None
        self.ws = None
        self.log = log
        self.req_id = 0
        self.lock = threading.Lock()

    def prepare(self, fresh=True, with_plugin=True):
        """with_plugin=False：不裝聲嶼外掛（模擬使用者已經移除外掛）。"""
        cfg = os.path.join(self.home, ".config", "obs-studio")
        if fresh and os.path.exists(self.home):
            shutil.rmtree(self.home)
        os.makedirs(cfg, exist_ok=True)
        if not with_plugin:
            shutil.rmtree(os.path.join(cfg, "plugins", "elitesand-vocal-bridge"), ignore_errors=True)
        for name, so, data in (
            ("elitesand-vocal-bridge", self.plugin_so, self.plugin_data),
            ("es-test-timecode-source", self.test_so, None),
        ):
            if name == "elitesand-vocal-bridge" and not with_plugin:
                continue
            bindir = os.path.join(cfg, "plugins", name, "bin", "64bit")
            os.makedirs(bindir, exist_ok=True)
            shutil.copy(so, os.path.join(bindir, name + ".so"))
            ddir = os.path.join(cfg, "plugins", name, "data")
            if data:
                if os.path.exists(ddir):
                    shutil.rmtree(ddir)
                shutil.copytree(data, ddir)
            else:
                os.makedirs(ddir, exist_ok=True)
        if not fresh:
            return
        with open(os.path.join(cfg, "global.ini"), "w") as f:
            f.write(
                "[General]\nFirstRun=true\nLastVersion=503447555\nEnableAutoUpdates=false\n"
                "[Basic]\nProfile=e2e\nProfileDir=e2e\nSceneCollection=e2e\nSceneCollectionFile=e2e\n"
                "ConfigOnNewProfile=false\n"
            )
        prof = os.path.join(cfg, "basic", "profiles", "e2e")
        os.makedirs(prof, exist_ok=True)
        os.makedirs(os.path.join(cfg, "basic", "scenes"), exist_ok=True)
        self.rec_dir = os.path.join(self.home, "rec")
        os.makedirs(self.rec_dir, exist_ok=True)
        with open(os.path.join(prof, "basic.ini"), "w") as f:
            f.write(
                "[General]\nName=e2e\n"
                "[Video]\nBaseCX=320\nBaseCY=180\nOutputCX=320\nOutputCY=180\nFPSType=0\nFPSCommon=10\n"
                "[Audio]\nSampleRate=48000\nChannelSetup=Stereo\n"
                "[Output]\nMode=Advanced\n"
                "[AdvOut]\nRecType=Standard\nRecFilePath=%s\nRecFormat2=mkv\nRecTracks=3\n"
                "RecEncoder=obs_x264\nRecAudioEncoder=ffmpeg_flac\n" % self.rec_dir
            )
        wsdir = os.path.join(cfg, "plugin_config", "obs-websocket")
        os.makedirs(wsdir, exist_ok=True)
        with open(os.path.join(wsdir, "config.json"), "w") as f:
            json.dump(
                {"alerts_enabled": False, "auth_required": False, "first_load": False, "server_enabled": True,
                 "server_password": "", "server_port": self.port},
                f,
            )

    def start(self, timeout=40):
        env = dict(os.environ)
        env["HOME"] = self.home
        env.pop("XDG_CONFIG_HOME", None)
        env["LIBGL_ALWAYS_SOFTWARE"] = "1"
        self.out = open(os.path.join(self.home, "obs-stdout.txt"), "ab")
        self.proc = subprocess.Popen(
            ["xvfb-run", "-a", "-s", "-screen 0 1280x720x24", "obs", "--multi", "--disable-shutdown-check",
             "--disable-missing-files-check", "--collection", "e2e", "--profile", "e2e"],
            env=env, stdout=self.out, stderr=subprocess.STDOUT, start_new_session=True,
        )
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                self.connect()
                return
            except Exception:
                time.sleep(0.5)
        raise RuntimeError("OBS websocket did not come up")

    def connect(self):
        ws = websocket.create_connection("ws://127.0.0.1:%d" % self.port, timeout=10)
        hello = json.loads(ws.recv())
        assert hello["op"] == 0
        ws.send(json.dumps({"op": 1, "d": {"rpcVersion": 1, "eventSubscriptions": 0}}))
        ident = json.loads(ws.recv())
        assert ident["op"] == 2
        self.ws = ws
        self.version = self.req("GetVersion")

    def req(self, rtype, data=None, check=True):
        with self.lock:
            self.req_id += 1
            rid = str(self.req_id)
            self.ws.send(json.dumps({"op": 6, "d": {"requestType": rtype, "requestId": rid, "requestData": data or {}}}))
            while True:
                m = json.loads(self.ws.recv())
                if m["op"] == 7 and m["d"]["requestId"] == rid:
                    st = m["d"]["requestStatus"]
                    if check and not st["result"]:
                        raise RuntimeError("%s failed: %s" % (rtype, st))
                    return m["d"].get("responseData", {})

    def stop(self, kill=False):
        if self.ws:
            try:
                self.ws.close()
            except Exception:
                pass
            self.ws = None
        if self.proc:
            try:
                os.killpg(self.proc.pid, signal.SIGKILL if kill else signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                self.proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                os.killpg(self.proc.pid, signal.SIGKILL)
                self.proc.wait()
            self.proc = None

    def stop_graceful(self, timeout=30):
        """像使用者按關閉一樣結束 OBS（只對 OBS 本身送 SIGINT：OBS 會存檔並關閉主視窗；
        30.2.3 的 SIGTERM 不會存檔），再收掉 xvfb。回傳 OBS 是否自己結束、日誌是否有關閉分隔線。"""
        if self.ws:
            try:
                self.ws.close()
            except Exception:
                pass
            self.ws = None
        if not self.proc:
            return False
        pgid = os.getpgid(self.proc.pid)
        r = subprocess.run(["pgrep", "-g", str(pgid), "-x", "obs"], capture_output=True, text=True)
        pids = [int(x) for x in r.stdout.split()]
        for pid in pids:
            os.kill(pid, signal.SIGINT)
        ok = False
        deadline = time.time() + timeout
        while time.time() < deadline:
            if all(not os.path.exists("/proc/%d" % pid) or open("/proc/%d/stat" % pid).read().split()[2] == "Z"
                   for pid in pids):
                ok = True
                break
            time.sleep(0.2)
        self.stop(kill=True)
        return ok and bool(pids) and "Shutting down" in self.latest_log()

    def scene_file(self, name="e2e"):
        return os.path.join(self.home, ".config", "obs-studio", "basic", "scenes", name + ".json")

    def read_scene(self, name="e2e"):
        with open(self.scene_file(name), encoding="utf-8") as f:
            return json.load(f)

    def write_scene(self, data, name="e2e"):
        with open(self.scene_file(name), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4, ensure_ascii=False)

    def latest_log(self):
        d = os.path.join(self.home, ".config", "obs-studio", "logs")
        files = sorted(os.listdir(d)) if os.path.isdir(d) else []
        return open(os.path.join(d, files[-1]), errors="replace").read() if files else ""


# ------------------------------------------------------------------ 引擎


class Engine:
    def __init__(self, exe, channel, freq=1000, extra=None, log=print):
        self.exe = exe
        self.channel = channel
        self.freq = freq
        self.extra = extra or []
        self.proc = None
        self.lines = []
        self.log = log
        self.id = 0

    def start(self, arm=False):
        self.proc = subprocess.Popen(
            [self.exe, "--backend", "sim", "--output", "obs-bridge", "--bridge-channel", self.channel, "--settings",
             "none", "--no-monitor", "--sim-source", "timecode:%d" % self.freq] + self.extra,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0,
        )
        self.lines = []
        self._t = threading.Thread(target=self._read, daemon=True)
        self._t.start()
        self.send({"cmd": "select_devices", "input": "sim:capture", "output": "obs-bridge:" + self.channel})
        self.send({"cmd": "start"})
        self.send({"cmd": "set_bypass", "target": "chain", "bypass": True})  # 效果鏈旁通，只留安全限幅
        if arm:
            self.send({"cmd": "bridge_arm"})
        self.started_ns = mono_ns()

    def _read(self):
        for line in self.proc.stdout:
            self.lines.append(line.decode(errors="replace"))

    def send(self, obj):
        self.id += 1
        obj = dict(obj)
        obj["v"] = 1
        obj["id"] = self.id
        try:
            self.proc.stdin.write((json.dumps(obj) + "\n").encode())
        except BrokenPipeError:
            pass

    def status(self):
        n = len(self.lines)
        self.send({"cmd": "bridge_status"})
        deadline = time.time() + 3
        while time.time() < deadline:
            for l in self.lines[n:]:
                if '"obsBridge"' in l and '"type":"response"' in l:
                    return json.loads(l)
            time.sleep(0.02)
        return None

    def kill(self, sig=signal.SIGKILL):
        t = mono_ns()
        self.proc.send_signal(sig)
        if sig == signal.SIGKILL:
            self.proc.wait()
        return t

    def shutdown(self):
        self.send({"cmd": "shutdown"})
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.kill()

    def alive(self):
        return self.proc and self.proc.poll() is None


# ------------------------------------------------------------------ 錄音分析


def extract_tracks(mkv, outdir):
    """把 mkv 的兩條音訊軌解成 float32 numpy 陣列（第一聲道）。"""
    tracks = []
    for i in range(2):
        wav = os.path.join(outdir, "track%d.wav" % (i + 1))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mkv, "-map", "0:a:%d" % i, "-ac", "1", "-c:a",
                        "pcm_f32le", wav], check=True)
        data = np.fromfile(wav, dtype=np.uint8)
        # 找 data chunk（ffmpeg 的 WAV 標頭長度不固定）
        idx = data.tobytes().find(b"data")
        x = np.frombuffer(data.tobytes()[idx + 8:], dtype="<f4").copy()
        tracks.append(x)
        os.remove(wav)
    return tracks


def band_amplitudes(x, freqs=(1000.0, 3000.0), win=48):
    """每 1 ms 一個視窗，回傳各頻率的振幅（兩個頻率在 1 ms 視窗內正交）。"""
    n = len(x) // win
    xs = x[: n * win].reshape(n, win)
    t = np.arange(win) / RATE
    out = []
    for f in freqs:
        c = np.cos(2 * np.pi * f * t)
        s = np.sin(2 * np.pi * f * t)
        out.append(2.0 / win * np.hypot(xs @ c, xs @ s))
    return out


def notch_times(x, start=0, end=None, thr=0.02):
    """找出 2 ms 缺口的中心時間（秒，相對於錄音開頭）。以 0.25 ms 視窗的峰值找「連續很小」的段落。"""
    end = len(x) if end is None else end
    seg = np.abs(x[start:end])
    w = 12
    n = len(seg) // w
    peaks = seg[: n * w].reshape(n, w).max(axis=1)
    low = peaks < thr
    res = []
    i = 0
    while i < n:
        if low[i]:
            j = i
            while j < n and low[j]:
                j += 1
            run = j - i
            if 5 <= run <= 10:  # 1.25–2.5 ms
                res.append((start + (i + j) / 2 * w) / RATE)
            i = j
        else:
            i += 1
    return np.array(res)


def grid_offset_ms(times):
    """缺口時間對 100 ms 格線的位置（ms，0–100），取圓形平均。"""
    if len(times) == 0:
        return None
    ph = (times % 0.1) / 0.1 * 2 * np.pi
    m = np.angle(np.mean(np.exp(1j * ph)))
    return (m % (2 * np.pi)) / (2 * np.pi) * 100.0


def transition_stats(p, i0, i1, thr=0.05):
    """在 P 軌的 [i0, i1) 樣本區間量：雙重人聲（兩個頻率都在）的毫秒數、空白（都不在）的最長連續毫秒數。"""
    a, b = band_amplitudes(p[i0:i1])
    both = (a > thr) & (b > thr)
    none = (a < thr) & (b < thr)
    longest = 0
    run = 0
    for v in none:
        run = run + 1 if v else 0
        longest = max(longest, run)
    # 缺口（2 ms）會造成 2–3 個視窗「都不在」：最長空白扣掉這部分才算真正的空白
    return {"overlap_ms": int(both.sum()), "longest_silence_ms": int(longest), "a_ms": int((a > thr).sum()),
            "b_ms": int((b > thr).sum())}
