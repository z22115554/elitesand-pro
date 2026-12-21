# SPDX-License-Identifier: MPL-2.0
"""人聲橋接的 Linux 端對端測試：真的 OBS（無頭）＋真的外掛＋真的引擎執行檔（模擬麥克風）。

用法（見 ../../notes/E2E.txt）：
  python run_e2e.py --build <建置資料夾> --plugin-build <外掛建置> --test-source <假麥克風建置> --out <輸出資料夾>
                    [--only 名稱,...] [--long-minutes 30]

路徑：引擎模擬麥克風送 1000 Hz timecode（處理後路徑），OBS 裡的假麥克風送 3000 Hz timecode（原始麥克風），
兩者的內容只由擷取時間決定。錄影：第 1 軌＝聲嶼人聲來源，第 2 軌＝另一個假麥克風（直接進 OBS 的參考）。
"""
import argparse
import json
import os
import signal
import sys
import time
import traceback

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from obs_e2e import RATE, Engine, Obs, band_amplitudes, extract_tracks, grid_offset_ms, mono_ns, notch_times  # noqa: E402

CH = "e2e"
RESULTS = {}


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


class Rig:
    def __init__(self, args, name, fresh=True):
        self.args = args
        self.name = name
        self.dir = os.path.join(args.out, name)
        os.makedirs(self.dir, exist_ok=True)
        here = os.path.dirname(os.path.abspath(__file__))
        self.obs = Obs(os.path.join(args.out, "obshome"), os.path.join(args.plugin_build, "elitesand-vocal-bridge.so"),
                       os.path.join(here, "..", "..", "plugin", "data"),
                       os.path.join(args.test_source, "es-test-timecode-source.so"))
        self.obs.prepare(fresh=fresh)
        self.engine = None
        self.events = []  # (名稱, 單調時間 ns)
        self.rec_anchor = None

    def engine_new(self, **kw):
        return Engine(os.path.join(self.args.build, "engine", "elitesand-vocal-engine"), CH, **kw)

    def start_obs(self):
        self.obs.start()

    def scene(self, with_vocal=True, backup=True):
        o = self.obs
        o.req("CreateScene", {"sceneName": "es"})
        o.req("SetCurrentProgramScene", {"sceneName": "es"})
        self.mic = o.req("CreateInput", {"sceneName": "es", "inputName": "Mic", "inputKind": "es_test_timecode_mic",
                                         "inputSettings": {"frequency": 3000.0}})["inputUuid"]
        o.req("CreateInput", {"sceneName": "es", "inputName": "Ref", "inputKind": "es_test_timecode_mic",
                              "inputSettings": {"frequency": 3000.0}})
        o.req("SetInputAudioTracks", {"inputName": "Ref", "inputAudioTracks": {"1": False, "2": True, "3": False,
                                                                               "4": False, "5": False, "6": False}})
        if with_vocal:
            self.add_vocal(backup)

    def add_vocal(self, backup=True, name="Vocal"):
        o = self.obs
        o.req("CreateInput", {"sceneName": "es", "inputName": name, "inputKind": "elitesand_vocal_bridge_source",
                              "inputSettings": {"backup_uuid": self.mic if backup else "", "channel": CH}})
        o.req("SetInputAudioTracks", {"inputName": name, "inputAudioTracks": {"1": True, "2": False, "3": False,
                                                                              "4": False, "5": False, "6": False}})

    def record_start(self):
        self.obs.req("StartRecord")
        time.sleep(1.0)
        st = self.obs.req("GetRecordStatus")
        self.rec_anchor = (mono_ns(), st["outputDuration"] / 1000.0)

    def mark(self, name, t=None):
        t = t or mono_ns()
        self.events.append((name, t))
        return t

    def rec_time(self, t_ns):
        a_ns, a_s = self.rec_anchor
        return a_s + (t_ns - a_ns) / 1e9 + getattr(self, "rec_offset", 0.0)

    def record_stop(self):
        r = self.obs.req("StopRecord")
        path = r.get("outputPath")
        for _ in range(100):
            if not self.obs.req("GetRecordStatus")["outputActive"]:
                break
            time.sleep(0.1)
        last = -1
        for _ in range(50):  # 等檔案寫完（大小不再變）
            sz = os.path.getsize(path)
            if sz == last:
                break
            last = sz
            time.sleep(0.3)
        self.p, self.ref = extract_tracks(path, self.dir)
        os.remove(path)
        self.calibrate()
        return self.p, self.ref

    def calibrate(self):
        """用外掛日誌裡第一次「切回處理後」的時間（單調時鐘）對到錄音裡實際的切換點，校正時間對應。"""
        self.rec_offset = 0.0
        for e in self.plugin_events():
            if e.get("path") == "to_processed":
                t_ns = int(e["now_ns"])
                guess = self.rec_time(t_ns)
                sw = find_switch(self.p, guess, "b", window=2.0)
                if sw is not None:
                    self.rec_offset = sw - guess
                break

    def readers(self):
        if not self.engine or not self.engine.alive():
            return None
        st = self.engine.status()
        return st["result"]["obsBridge"]["readers"] if st else None

    def wait_state(self, want, timeout):
        t0 = time.time()
        while time.time() - t0 < timeout:
            r = self.readers()
            if r and r[0]["state"] == want:
                return time.time() - t0
            time.sleep(0.1)
        return None

    def plugin_events(self):
        out = []
        for line in self.obs.latest_log().splitlines():
            if "[elitesand-vocal-bridge] path=" in line:
                kv = dict(x.split("=", 1) for x in line.split("] ", 1)[1].split() if "=" in x)
                out.append(kv)
        return out

    def close(self):
        if self.engine and self.engine.alive():
            self.engine.proc.kill()
        self.obs.stop()


# ------------------------------------------------------------------ 分析


def dominant(p, t0, t1):
    i0, i1 = int(max(0, t0) * RATE), int(min(len(p) / RATE, t1) * RATE)
    a, b = band_amplitudes(p[i0:i1])
    return a, b


def find_switch(p, approx_s, frm, window=3.0, thr=0.05):
    """approx_s 附近，P 軌從 frm 頻帶（'a' 或 'b'）換成另一個的位置（ms 精度，回傳秒）。"""
    a, b = dominant(p, approx_s - window, approx_s + window)
    base = approx_s - window
    src, dst = (a, b) if frm == "a" else (b, a)
    for i in range(len(src)):
        if dst[i] > thr and src[i] < dst[i] and (i + 20 < len(src)) and np.all(dst[i:i + 20] > thr):
            return base + i / 1000.0
    return None


def switch_metrics(p, ref, t_switch, frm):
    """切換點 ±1 秒內：雙重人聲（重疊）毫秒數、最長空白（扣掉 2 ms 缺口）、切換前後的時間格線偏移（對齊誤差）。"""
    a, b = dominant(p, t_switch - 1.0, t_switch + 1.0)
    thr = 0.05
    # 雙重人聲：兩個頻帶都超過 0.15（訊號振幅 0.5 的 30%）。門檻再低會把 2 ms 缺口的頻譜洩漏也算進去
    both = int(((a > 0.15) & (b > 0.15)).sum())
    none = (a < thr) & (b < thr)
    longest = run = 0
    for v in none:
        run = run + 1 if v else 0
        longest = max(longest, run)
    pre0, pre1 = int((t_switch - 2.0) * RATE), int((t_switch - 0.1) * RATE)
    post0, post1 = int((t_switch + 0.1) * RATE), int((t_switch + 2.0) * RATE)
    g_pre = grid_offset_ms(notch_times(p, max(0, pre0), pre1))
    g_post = grid_offset_ms(notch_times(p, post0, min(len(p), post1)))
    g_ref = grid_offset_ms(notch_times(ref, max(0, pre0), min(len(ref), post1)))
    mis = None if g_pre is None or g_post is None else ((g_post - g_pre + 50) % 100) - 50
    lat_pre = None if g_pre is None or g_ref is None else (g_pre - g_ref) % 100
    return {"overlap_ms": both, "longest_silence_ms": int(longest), "misalign_ms": mis, "latency_vs_ref_ms": lat_pre,
            "switch_rec_s": round(t_switch, 3)}


def band_presence(p, t0, t1):
    a, b = dominant(p, t0, t1)
    return {"a_ms": int((a > 0.05).sum()), "b_ms": int((b > 0.05).sum()),
            "silent_ms": int(((a < 0.05) & (b < 0.05)).sum()), "peak": float(np.abs(p[int(t0 * RATE):int(t1 * RATE)]).max()
                                                                             if t1 > t0 else 0.0)}


def kill_and_measure(rig, label):
    """殺掉引擎並量：外掛決定切換的時間（相對於殺掉）、錄音裡的切換點。"""
    before = len(rig.plugin_events())
    t_kill = rig.engine.kill()
    rig.mark(label, t_kill)
    time.sleep(1.5)
    ev = rig.plugin_events()[before:]
    decided = None
    for e in ev:
        if e.get("path") in ("to_raw", "raw") and int(e.get("decided_ns", "0")) > t_kill:
            decided = (int(e["decided_ns"]) - t_kill) / 1e6
            break
    return t_kill, decided


# ------------------------------------------------------------------ 情境


def s_obs_first_and_failover_cycles(args):
    """OBS（外掛）先開、引擎後開 → 未啟用走原始麥克風 → 啟用 → 切回 → 殺三次（退避、鎖定）→ 重新啟用。"""
    rig = Rig(args, "cycles")
    res = {}
    try:
        rig.start_obs()
        rig.scene()
        rig.record_start()
        time.sleep(3)
        tr = rig.obs.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["mic_tracks_on_standby"] = tr
        # 引擎啟動但沒啟用：仍是原始麥克風
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        t_eng = rig.mark("engine_start")
        time.sleep(14)
        res["before_arm_state"] = rig.readers()[0]["state"]
        t_arm = rig.mark("arm")
        rig.engine.send({"cmd": "bridge_arm"})
        dt = rig.wait_state("processed", 30)
        res["arm_to_processed_s"] = dt
        time.sleep(3)
        kills = []
        for k in range(3):
            t_kill, decided = kill_and_measure(rig, "kill%d" % (k + 1))
            st = {"decided_after_kill_ms": decided}
            time.sleep(2)
            r_eng = rig.mark("restart%d" % (k + 1))
            rig.engine = rig.engine_new()
            rig.engine.start(arm=False)  # 重啟的引擎不知道啟用狀態
            want = 60 if k < 2 else 70
            dt = rig.wait_state("processed", want)
            st["restart_to_processed_s"] = dt
            r = rig.readers()
            st["reader_after"] = r[0] if r else None
            kills.append(st)
            if dt is not None:
                time.sleep(3)
        res["kills"] = kills
        # 第三次之後應該鎖定：再等 30 秒仍是原始麥克風
        time.sleep(30)
        r = rig.readers()
        res["after_lockout_wait"] = r[0] if r else None
        rig.mark("rearm")
        rig.engine.send({"cmd": "bridge_arm"})
        res["rearm_to_processed_s"] = rig.wait_state("processed", 30)
        time.sleep(3)
        p, ref = rig.record_stop()
        # 錄音分析
        evs = dict(rig.events)
        sw = []
        t_arm_rec = rig.rec_time(evs["arm"])
        t_s = find_switch(p, t_arm_rec + res["arm_to_processed_s"], "b", window=6.0)
        if t_s:
            sw.append(("return_after_arm", switch_metrics(p, ref, t_s, "b")))
        for k in range(3):
            tk = rig.rec_time(evs["kill%d" % (k + 1)])
            t_s = find_switch(p, tk + 0.3, "a", window=1.5)
            if t_s:
                m = switch_metrics(p, ref, t_s, "a")
                m["switch_after_kill_ms_in_recording"] = round((t_s - tk) * 1000, 1)
                sw.append(("failover%d" % (k + 1), m))
        res["switch_metrics"] = sw
        res["pre_arm_presence"] = band_presence(p, rig.rec_time(t_eng) + 1, rig.rec_time(t_arm) - 0.5)
        res["plugin_events"] = rig.plugin_events()
    finally:
        rig.close()
    return res


def s_mute_privacy(args):
    """靜音意圖：備援麥克風靜音、引擎端靜音、本來源靜音，與引擎當掉的各種組合。"""
    rig = Rig(args, "mute")
    res = {}
    try:
        rig.start_obs()
        rig.scene()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        rig.record_start()
        res["to_processed_s"] = rig.wait_state("processed", 30)
        time.sleep(2)
        o = rig.obs
        # (1) 處理後路徑上把 Mic 靜音 → 第 1 軌無聲
        t1 = rig.mark("mic_mute")
        o.req("SetInputMute", {"inputName": "Mic", "inputMuted": True})
        time.sleep(3)
        # (2) 靜音中殺引擎 → 仍無聲
        t2, _ = kill_and_measure(rig, "kill_while_muted")
        time.sleep(3)
        # (3) 解除靜音 → 原始麥克風出聲
        t3 = rig.mark("mic_unmute")
        o.req("SetInputMute", {"inputName": "Mic", "inputMuted": False})
        time.sleep(3)
        # (4) 新引擎、在聲嶼端靜音、等它穩定切回 → 無聲；殺掉 → 仍無聲（閂鎖）；新引擎（未知）→ 仍無聲
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        rig.engine.send({"cmd": "mute", "muted": True})
        t4 = rig.mark("engine_mute")
        res["engine_muted_to_processed_s"] = rig.wait_state("processed", 40)
        time.sleep(2)
        t5, _ = kill_and_measure(rig, "kill_engine_muted")
        time.sleep(1)
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        time.sleep(4)
        t6 = rig.mark("new_engine_unknown")
        time.sleep(4)
        # (5) 使用者在 OBS 把聲嶼人聲來源靜音再取消 → 清掉閂鎖 → 有聲
        o.req("SetInputMute", {"inputName": "Vocal", "inputMuted": True})
        time.sleep(0.5)
        o.req("SetInputMute", {"inputName": "Vocal", "inputMuted": False})
        t7 = rig.mark("vocal_toggle")
        time.sleep(4)
        # (6) 按住說話式：Mic 靜音後解除，期間的聲音不會被放出（以內容檢查）
        p, ref = rig.record_stop()
        rt = rig.rec_time
        res["muted_on_processed"] = band_presence(p, rt(t1) + 0.2, rt(t2))
        res["muted_after_kill"] = band_presence(p, rt(t2) + 0.2, rt(t3))
        res["after_unmute"] = band_presence(p, rt(t3) + 0.3, rt(t4))
        res["engine_muted_then_killed"] = band_presence(p, rt(t5) + 0.2, rt(t6))
        res["new_engine_unknown_mute"] = band_presence(p, rt(t6), rt(t7) - 1.0)
        res["after_vocal_toggle"] = band_presence(p, rt(t7) + 0.5, rt(t7) + 3.5)
        res["plugin_events"] = rig.plugin_events()
    finally:
        rig.close()
    return res


def s_hang_rename_delete(args):
    """引擎卡住（SIGSTOP）與恢復、備援來源改名、刪除、第二個引擎搶同一頻道、第二個外掛實例搶同一個備援。"""
    rig = Rig(args, "hang")
    res = {}
    try:
        rig.start_obs()
        rig.scene()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        rig.record_start()
        res["to_processed_s"] = rig.wait_state("processed", 30)
        time.sleep(2)
        # 第二個引擎：同一頻道 → 啟動失敗
        e2 = rig.engine_new()
        e2.start(arm=False)
        time.sleep(1.5)
        res["second_engine_error"] = [l.strip() for l in e2.lines if '"error"' in l][:2]
        e2.proc.kill()
        # 第二個外掛實例搶同一個備援
        rig.add_vocal(backup=True, name="Vocal2")
        time.sleep(1.0)
        rig.obs.req("RemoveInput", {"inputName": "Vocal2"})
        res["mic_tracks_after_second_instance_removed"] = rig.obs.req("GetInputAudioTracks", {"inputName": "Mic"})[
            "inputAudioTracks"]
        # 卡住
        t_stop = rig.mark("sigstop")
        rig.engine.proc.send_signal(signal.SIGSTOP)
        time.sleep(2)
        ev = rig.plugin_events()
        dec = [int(e["decided_ns"]) for e in ev if e.get("path") == "to_raw" and int(e.get("decided_ns", 0)) > t_stop]
        res["hang_decided_ms"] = (dec[0] - t_stop) / 1e6 if dec else None
        rig.mark("sigcont")
        rig.engine.proc.send_signal(signal.SIGCONT)
        time.sleep(3)
        # 引擎自己的看門狗會把卡住當成故障並停在故障狀態（不會自己解除）：外掛不可切回
        r = rig.readers()
        res["after_sigcont_state"] = r[0]["state"] if r else None
        # 由父程序（這裡由測試代替）重啟引擎 → 穩定後自動切回
        rig.engine.proc.kill()
        rig.engine.proc.wait()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        res["hang_restart_to_processed_s"] = rig.wait_state("processed", 60)
        # 改名：仍然綁著（依 UUID）
        rig.obs.req("SetInputName", {"inputName": "Mic", "newInputName": "Mic renamed"})
        time.sleep(1)
        t_k, dec = kill_and_measure(rig, "kill_after_rename")
        res["rename_failover_decided_ms"] = dec
        time.sleep(2)
        t_del = rig.mark("delete_backup")
        rig.obs.req("RemoveInput", {"inputName": "Mic renamed"})
        time.sleep(3)
        res["obs_alive_after_delete"] = rig.obs.req("GetVersion") is not None
        p, ref = rig.record_stop()
        res["after_rename_failover"] = band_presence(p, rig.rec_time(t_k) + 0.3, rig.rec_time(t_del) - 0.1)
        res["after_delete"] = band_presence(p, rig.rec_time(t_del) + 0.5, rig.rec_time(t_del) + 2.5)
        res["plugin_events"] = rig.plugin_events()
    finally:
        rig.close()
    return res


def s_engine_first_then_obs_restart(args):
    """引擎先開、OBS 後開；OBS 被強制結束後重開（場景檔裡可能存著待命的 0 軌）；移除來源時還原軌道。"""
    rig = Rig(args, "order")
    res = {}
    try:
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        time.sleep(3)
        rig.start_obs()
        rig.scene()
        res["engine_first_to_processed_s"] = rig.wait_state("processed", 40)
        res["mic_tracks_standby"] = rig.obs.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        time.sleep(6)  # 讓 OBS 有機會存檔
        rig.obs.stop(kill=True)  # 模擬 OBS 當掉
        rig.obs.prepare(fresh=False)
        rig.obs.start()
        time.sleep(3)
        res["after_obs_restart_inputs"] = [i["inputName"] for i in rig.obs.req("GetInputList")["inputs"]]
        res["mic_tracks_after_restart"] = rig.obs.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["after_restart_to_processed_s"] = rig.wait_state("processed", 40)
        rig.obs.req("RemoveInput", {"inputName": "Vocal"})
        time.sleep(1)
        res["mic_tracks_after_vocal_removed"] = rig.obs.req("GetInputAudioTracks", {"inputName": "Mic"})[
            "inputAudioTracks"]
        # 正常關閉聲嶼（shutdown）→ 不會自動切回
        rig.add_vocal()
        time.sleep(15)
        rig.engine.shutdown()
        time.sleep(1)
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        time.sleep(20)
        r = rig.readers()
        res["after_clean_shutdown_new_engine"] = r[0] if r else None
    finally:
        rig.close()
    return res


def s_long_run(args):
    """長時間：處理後路徑跑 N 分鐘，看延遲是否漂移、有沒有斷音。"""
    rig = Rig(args, "long")
    res = {}
    try:
        rig.start_obs()
        rig.scene()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        rig.record_start()
        res["to_processed_s"] = rig.wait_state("processed", 30)
        t0 = rig.mark("long_start")
        minutes = args.long_minutes
        samples = []
        end = time.time() + minutes * 60
        while time.time() < end:
            time.sleep(60)
            r = rig.readers()
            samples.append(r[0] if r else None)
        t1 = rig.mark("long_end")
        st = rig.engine.status()
        res["engine_bridge"] = {k: v for k, v in st["result"]["obsBridge"].items() if k != "readers"} if st else None
        p, ref = rig.record_stop()
        a0 = rig.rec_time(t0) + 1
        a1 = rig.rec_time(t1) - 1
        # 每分鐘量一次 P 對參考軌的格線偏移（＝延遲）
        lat = []
        tt = a0
        while tt + 5 < a1:
            gp = grid_offset_ms(notch_times(p, int(tt * RATE), int((tt + 5) * RATE)))
            gr = grid_offset_ms(notch_times(ref, int(tt * RATE), int((tt + 5) * RATE)))
            if gp is not None and gr is not None:
                lat.append(round((gp - gr) % 100, 2))
            tt += 60
        res["latency_vs_ref_per_minute_ms"] = lat
        pres = band_presence(p, a0, a1)
        res["presence"] = pres
        # 斷音：處理後頻帶（1000 Hz）缺席超過 3 ms 的段落數（2 ms 缺口本來就有）
        a, b = dominant(p, a0, a1)
        missing = a < 0.05
        runs = 0
        run = 0
        for v in missing:
            if v:
                run += 1
            else:
                if run > 3:
                    runs += 1
                run = 0
        res["dropouts_gt3ms"] = runs
        res["reader_samples_last"] = samples[-1] if samples else None
        res["failovers"] = samples[-1]["failovers"] if samples and samples[-1] else None
    finally:
        rig.close()
    return res


def s_device_lost(args):
    """麥克風裝置消失（引擎模擬裝置的 input_lost）→ 引擎故障 → 外掛立即切換；聲嶼重啟引擎 → 穩定後切回。"""
    rig = Rig(args, "device")
    res = {}
    try:
        rig.start_obs()
        rig.scene()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        rig.record_start()
        res["to_processed_s"] = rig.wait_state("processed", 30)
        time.sleep(2)
        before = len(rig.plugin_events())
        t = rig.mark("input_lost")
        rig.engine.send({"cmd": "sim_fault", "kind": "input_lost"})
        time.sleep(1.5)
        ev = rig.plugin_events()[before:]
        dec = [e for e in ev if e.get("path") in ("to_raw", "raw") and int(e.get("decided_ns", 0)) > t]
        res["decided_ms"] = (int(dec[0]["decided_ns"]) - t) / 1e6 if dec else None
        res["reason"] = dec[0].get("reason") if dec else None
        rig.engine.proc.kill()
        rig.engine.proc.wait()
        rig.engine = rig.engine_new()
        rig.engine.start(arm=False)
        res["restart_to_processed_s"] = rig.wait_state("processed", 40)
        p, ref = rig.record_stop()
        tr = rig.rec_time(t)
        sw = find_switch(p, tr + 0.2, "a", window=1.5)
        if sw:
            res["switch"] = switch_metrics(p, ref, sw, "a")
    finally:
        rig.close()
    return res


def plugin_lines(rig):
    return [l.split("] ", 1)[1] for l in rig.obs.latest_log().splitlines() if "[elitesand-vocal-bridge]" in l]


def standby_log(rig):
    """待命相關的外掛日誌（依序）：taken over／on standby／restored／kept。"""
    out = []
    for l in plugin_lines(rig):
        for k in ("standby taken over", "on standby", "restored", "standby kept"):
            if k in l:
                out.append(l)
                break
    return out


def find_source(scene, name=None, uuid=None):
    for s in scene.get("sources", []):
        if (name and s.get("name") == name) or (uuid and s.get("uuid") == uuid):
            return s
    return None


def s_takeover_on_load(args):
    """OBS 正常關閉時存著待命（軌道 0＋saved_mixers）→ 重開時直接接手，不先還原（不會有短暫雙重人聲）；
    本來源不在直播畫面時，等 OBS 載入完才還原。"""
    rig = Rig(args, "takeover")
    res = {}
    o = rig.obs
    try:
        rig.start_obs()
        rig.scene()
        o.req("CreateScene", {"sceneName": "other"})
        time.sleep(3)
        res["mic_tracks_standby"] = o.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["graceful_close_1"] = o.stop_graceful()
        sc = o.read_scene()
        res["saved_mic_mixers"] = find_source(sc, "Mic")["mixers"]
        vs = find_source(sc, "Vocal")["settings"]
        res["saved_vocal_settings"] = {k: vs.get(k) for k in ("saved_mixers", "saved_for_uuid", "backup_uuid")}
        # A：本來源在直播畫面中 → 接手，日誌裡不應有 restored
        o.prepare(fresh=False)
        rig.start_obs()
        time.sleep(5)
        res["A_standby_log"] = standby_log(rig)
        res["A_mic_tracks"] = o.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["A_ok"] = (any("taken over" in l for l in res["A_standby_log"])
                       and not any("restored" in l for l in res["A_standby_log"])
                       and not any(res["A_mic_tracks"].values()))
        res["graceful_close_2"] = o.stop_graceful()
        # B：把直播畫面改成沒有本來源的場景 → 接手，載入完（約 3 秒）確認不在畫面中才還原
        sc = o.read_scene()
        res["B_saved_mic_mixers"] = find_source(sc, "Mic")["mixers"]
        sc["current_scene"] = "other"
        sc["current_program_scene"] = "other"
        o.write_scene(sc)
        o.prepare(fresh=False)
        rig.start_obs()
        t0 = time.time()
        early = o.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["B_mic_tracks_right_after_load"] = early
        res["B_ws_up_after_s"] = round(time.time() - t0, 2)
        time.sleep(6)
        res["B_standby_log"] = standby_log(rig)
        res["B_mic_tracks_after_6s"] = o.req("GetInputAudioTracks", {"inputName": "Mic"})["inputAudioTracks"]
        res["B_ok"] = (any("taken over" in l for l in res["B_standby_log"])
                       and any("restored" in l for l in res["B_standby_log"])
                       and all(res["B_mic_tracks_after_6s"].values()))
        res["plugin_lines"] = plugin_lines(rig)
    finally:
        rig.close()
    return res


GLOBAL_MIC = "Mic/Aux"
FILTERS = [  # 6 個濾鏡；第一個 -6 dB 用來證明備援路徑是「濾鏡之後」的聲音，其他對 3000 Hz 振幅不影響
    ("Gain -6", "gain_filter", {"db": -6.0}),
    ("Invert", "invert_polarity_filter", {}),
    ("Gate", "noise_gate_filter", {"open_threshold": -90.0, "close_threshold": -100.0}),
    ("Comp", "compressor_filter", {"threshold": 0.0, "ratio": 1.0}),
    ("Limit", "limiter_filter", {"threshold": 0.0}),
    ("Expand", "expander_filter", {"threshold": -90.0}),
]


def band_level(p, t0, t1, which=1):
    """[t0, t1] 秒內某頻帶（0=1000 Hz、1=3000 Hz）每 1 ms 振幅的中位數。"""
    a, b = dominant(p, t0, t1)
    x = (a, b)[which]
    return float(np.median(x)) if len(x) else None


def setup_global_mic(rig, res):
    """全域音訊裝置「Mic/Aux」（AuxAudioDevice1，假麥克風 3000 Hz）、遮罩 193、6 個濾鏡、參考軌、聲嶼人聲來源。"""
    o = rig.obs
    rig.start_obs()
    o.req("CreateScene", {"sceneName": "es"})
    o.req("SetCurrentProgramScene", {"sceneName": "es"})
    res["graceful_close_0"] = o.stop_graceful()
    sc = o.read_scene()
    aux_uuid = "e2e0a0a0-0000-4000-8000-000000000193"
    sc["AuxAudioDevice1"] = {
        "prev_ver": 503447555, "name": GLOBAL_MIC, "uuid": aux_uuid, "id": "es_test_timecode_mic",
        "versioned_id": "es_test_timecode_mic", "settings": {"frequency": 3000.0}, "mixers": 193, "sync": 0,
        "flags": 0, "volume": 1.0, "balance": 0.5, "enabled": True, "muted": False, "monitoring_type": 0,
    }
    o.write_scene(sc)
    o.prepare(fresh=False)
    rig.start_obs()
    res["global_device_loaded"] = "[Loaded global audio device]: '%s'" % GLOBAL_MIC in o.latest_log()
    for name, kind, st in FILTERS:
        o.req("CreateSourceFilter", {"sourceName": GLOBAL_MIC, "filterName": name, "filterKind": kind,
                                     "filterSettings": st})
    filters_before = o.req("GetSourceFilterList", {"sourceName": GLOBAL_MIC})["filters"]
    res["filters_before"] = [(f["filterName"], f["filterKind"], f["filterEnabled"]) for f in filters_before]
    o.req("CreateInput", {"sceneName": "es", "inputName": "Ref", "inputKind": "es_test_timecode_mic",
                          "inputSettings": {"frequency": 3000.0}})
    o.req("SetInputAudioTracks", {"inputName": "Ref", "inputAudioTracks": {"1": False, "2": True, "3": False,
                                                                           "4": False, "5": False, "6": False}})
    rig.mic = aux_uuid
    rig.add_vocal(backup=True)
    return filters_before, aux_uuid


def s_global_mic(args):
    """備援綁定 OBS 的「全域音訊裝置」（設定→音效的麥克風，場景檔裡的 AuxAudioDevice1），
    上面有 6 個濾鏡、軌道遮罩 193（非全勾）：待命、還原原樣、備援路徑是濾鏡之後的聲音、濾鏡不被動到。"""
    rig = Rig(args, "globalmic")
    res = {}
    o = rig.obs
    try:
        filters_before, aux_uuid = setup_global_mic(rig, res)
        time.sleep(2)
        res["mic_tracks_standby"] = o.req("GetInputAudioTracks", {"inputName": GLOBAL_MIC})["inputAudioTracks"]
        # 錄音：未啟用（備援路徑）→ 啟用切到處理後 → 殺引擎（備援路徑）
        rig.record_start()
        t_raw0 = rig.mark("raw_start")
        time.sleep(3)
        t_raw1 = rig.mark("raw_end")
        rig.engine = rig.engine_new()
        rig.engine.start(arm=True)
        res["to_processed_s"] = rig.wait_state("processed", 30)
        time.sleep(2)
        t_k, dec = kill_and_measure(rig, "kill")
        res["failover_decided_ms"] = dec
        time.sleep(2)
        t_after = rig.mark("after_kill")
        p, ref = rig.record_stop()
        rt = rig.rec_time
        res["raw_before_arm_3k_level"] = band_level(p, rt(t_raw0) + 0.3, rt(t_raw1) - 0.2, 1)
        res["raw_after_kill_3k_level"] = band_level(p, rt(t_k) + 0.5, rt(t_after) - 0.1, 1)
        res["ref_3k_level"] = band_level(ref, rt(t_raw0) + 0.3, rt(t_after) - 0.1, 1)
        # 參考軌是同樣的假麥克風、沒有濾鏡：備援路徑應比它低 6 dB（比值約 0.50），沒經過濾鏡會是 1.0
        rl = res["ref_3k_level"]
        res["raw_vs_ref_ratio"] = [None if (v is None or not rl) else round(v / rl, 3) for v in
                                   (res["raw_before_arm_3k_level"], res["raw_after_kill_3k_level"])]
        res["filtered_ok"] = all(r is not None and 0.45 < r < 0.56 for r in res["raw_vs_ref_ratio"])
        filters_after = o.req("GetSourceFilterList", {"sourceName": GLOBAL_MIC})["filters"]
        res["filters_unchanged"] = filters_after == filters_before
        # 正常關閉 → 場景檔存著待命（0）與原值 193；重開 → 直接接手
        res["graceful_close_1"] = o.stop_graceful()
        sc = o.read_scene()
        res["saved_aux_mixers"] = sc["AuxAudioDevice1"]["mixers"]
        vs = find_source(sc, "Vocal")["settings"]
        res["saved_vocal"] = {k: vs.get(k) for k in ("saved_mixers", "saved_for_uuid")}
        o.prepare(fresh=False)
        rig.start_obs()
        time.sleep(5)
        res["reload_standby_log"] = standby_log(rig)
        res["reload_mic_tracks"] = o.req("GetInputAudioTracks", {"inputName": GLOBAL_MIC})["inputAudioTracks"]
        # 刪除本來源 → 還原；正常關閉後場景檔裡要原樣是 193
        o.req("RemoveInput", {"inputName": "Vocal"})
        time.sleep(1)
        res["mic_tracks_after_remove"] = o.req("GetInputAudioTracks", {"inputName": GLOBAL_MIC})["inputAudioTracks"]
        res["filters_after_remove_unchanged"] = (
            o.req("GetSourceFilterList", {"sourceName": GLOBAL_MIC})["filters"] == filters_before)
        res["graceful_close_2"] = o.stop_graceful()
        sc = o.read_scene()
        res["final_aux_mixers"] = sc["AuxAudioDevice1"]["mixers"]
        res["final_aux_filter_count"] = len(sc["AuxAudioDevice1"].get("filters", []))
        res["ok"] = (res["final_aux_mixers"] == 193 and res["saved_aux_mixers"] == 0
                     and res["saved_vocal"]["saved_mixers"] == 193 and res["filtered_ok"]
                     and res["filters_unchanged"] and res["filters_after_remove_unchanged"]
                     and not any(res["mic_tracks_standby"].values())
                     and not any("restored" in l for l in res["reload_standby_log"]))
        res["plugin_lines"] = plugin_lines(rig)
    finally:
        rig.close()
    return res


def json_diff(a, b, path=""):
    """兩份 JSON 的所有差異（路徑, 舊, 新）。"""
    out = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            out += json_diff(a.get(k, "<無>"), b.get(k, "<無>"), path + "/" + str(k))
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            out += json_diff(x, y, path + "/" + str(i))
    elif a != b:
        out.append((path, a, b))
    return out


def run_uninstall_ps1(args, ps_args):
    """以 --pwsh 指定的方式執行 windows/uninstall-plugin.ps1（例如 Wine＋pwsh）。回傳 (結束代碼, 輸出)。"""
    import shlex
    import subprocess
    here = os.path.dirname(os.path.abspath(__file__))
    script = os.path.normpath(os.path.join(here, "..", "..", "windows", "uninstall-plugin.ps1"))

    def conv(x):
        return "Z:" + x.replace("/", "\\") if args.pwsh_wine_paths and x.startswith("/") else x

    cmd = shlex.split(args.pwsh) + ["-File", conv(script)] + [conv(a) for a in ps_args]
    r = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=600)
    out = r.stdout + r.stderr
    rc = r.returncode
    for line in out.splitlines():  # runps.sh 之類的包裝會印出 __RC=<代碼>
        if "__RC=" in line:
            rc = int(line.split("__RC=", 1)[1].strip()[:3].strip() or rc)
    return rc, out


def s_uninstall_without_delete(args):
    """沒先刪「聲嶼人聲」來源就移除外掛：重現「原本的麥克風沒有任何軌道、沒聲音」，
    再用 uninstall-plugin.ps1 -RestoreTracksOnly -Yes 還原（需要 --pwsh），確認只改了軌道、聲音回來、濾鏡還在。"""
    rig = Rig(args, "uninstall")
    res = {}
    o = rig.obs
    try:
        filters_before, aux_uuid = setup_global_mic(rig, res)
        time.sleep(2)
        res["graceful_close_standby"] = o.stop_graceful()
        standby_doc = o.read_scene()
        res["saved_aux_mixers"] = standby_doc["AuxAudioDevice1"]["mixers"]
        # 外掛被移除（使用者沒先刪來源）
        o.prepare(fresh=False, with_plugin=False)
        rig.start_obs()
        res["plugin_loaded_after_removal"] = "[elitesand-vocal-bridge] plugin loaded" in o.latest_log()
        res["no_plugin_mic_tracks"] = o.req("GetInputAudioTracks", {"inputName": GLOBAL_MIC})["inputAudioTracks"]
        rig.record_start()
        t0 = rig.mark("np0")
        time.sleep(3)
        t1 = rig.mark("np1")
        p, ref = rig.record_stop()
        res["no_plugin_track1_3k_level"] = band_level(p, rig.rec_time(t0) + 0.3, rig.rec_time(t1) - 0.2, 1)
        res["no_plugin_ref_3k_level"] = band_level(ref, rig.rec_time(t0) + 0.3, rig.rec_time(t1) - 0.2, 1)
        res["graceful_close_no_plugin"] = o.stop_graceful()
        before = o.read_scene()
        res["vocal_kept_by_obs_without_plugin"] = find_source(before, "Vocal") is not None
        if not args.pwsh:
            res["skipped"] = "no --pwsh given; restore step not run"
            return res
        scenes = os.path.dirname(o.scene_file())
        rc, out = run_uninstall_ps1(args, ["-RestoreTracksOnly", "-Yes", "-ScenesDir", scenes])
        res["ps1_exit"] = rc
        res["ps1_output_tail"] = out[-800:]
        after = o.read_scene()
        res["diff_after_restore"] = json_diff(before, after)
        res["backups"] = [f for f in os.listdir(scenes) if ".elitesand-backup-" in f]
        # 再執行一次：已經還原，不應再改
        rc2, _ = run_uninstall_ps1(args, ["-RestoreTracksOnly", "-Yes", "-ScenesDir", scenes])
        res["ps1_second_run_exit"] = rc2
        res["second_run_changed"] = json_diff(after, o.read_scene())
        # 沒有外掛的 OBS 載入還原後的檔：麥克風回到原本的軌道、聲音回來（濾鏡之後，-6 dB）
        o.prepare(fresh=False, with_plugin=False)
        rig.start_obs()
        res["restored_mic_tracks"] = o.req("GetInputAudioTracks", {"inputName": GLOBAL_MIC})["inputAudioTracks"]
        res["filters_unchanged"] = o.req("GetSourceFilterList", {"sourceName": GLOBAL_MIC})["filters"] == filters_before
        rig.record_start()
        t0 = rig.mark("r0")
        time.sleep(3)
        t1 = rig.mark("r1")
        p, ref = rig.record_stop()
        lv = band_level(p, rig.rec_time(t0) + 0.3, rig.rec_time(t1) - 0.2, 1)
        rl = band_level(ref, rig.rec_time(t0) + 0.3, rig.rec_time(t1) - 0.2, 1)
        res["restored_track1_vs_ref_ratio"] = round(lv / rl, 3) if lv is not None and rl else None
        res["graceful_close_final"] = o.stop_graceful()
        res["final_aux_mixers"] = o.read_scene()["AuxAudioDevice1"]["mixers"]
        res["ok"] = (res["saved_aux_mixers"] == 0 and not any(res["no_plugin_mic_tracks"].values())
                     and (res["no_plugin_track1_3k_level"] or 0) < 0.01 and rc == 0
                     and res["diff_after_restore"] == [("/AuxAudioDevice1/mixers", 0, 193)]
                     and len(res["backups"]) == 1 and rc2 == 0 and res["second_run_changed"] == []
                     and res["restored_mic_tracks"].get("1") is True and res["filters_unchanged"]
                     and res["restored_track1_vs_ref_ratio"] is not None
                     and 0.45 < res["restored_track1_vs_ref_ratio"] < 0.56 and res["final_aux_mixers"] == 193)
    finally:
        rig.close()
    return res


SCENARIOS = {
    "device": s_device_lost,
    "cycles": s_obs_first_and_failover_cycles,
    "mute": s_mute_privacy,
    "hang": s_hang_rename_delete,
    "order": s_engine_first_then_obs_restart,
    "long": s_long_run,
    "takeover": s_takeover_on_load,
    "globalmic": s_global_mic,
    "uninstall": s_uninstall_without_delete,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--build", required=True)
    ap.add_argument("--plugin-build", required=True)
    ap.add_argument("--test-source", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--long-minutes", type=float, default=30)
    ap.add_argument("--pwsh", default="", help="執行 PowerShell 的命令（uninstall 情境用），例如 Wine＋pwsh 的包裝腳本")
    ap.add_argument("--pwsh-wine-paths", action="store_true", help="傳給 PowerShell 的路徑轉成 Wine 的 Z:\\ 形式")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    names = [n for n in args.only.split(",") if n] or list(SCENARIOS)
    for n in names:
        log("== scenario", n)
        try:
            RESULTS[n] = SCENARIOS[n](args)
        except Exception as e:
            RESULTS[n] = {"error": repr(e), "trace": traceback.format_exc()}
            log("scenario failed:", e)
        with open(os.path.join(args.out, "results.json"), "w") as f:
            json.dump(RESULTS, f, indent=1, default=str)
        log(json.dumps({k: v for k, v in RESULTS[n].items() if k != "plugin_events"}, default=str)[:3000])


if __name__ == "__main__":
    main()
