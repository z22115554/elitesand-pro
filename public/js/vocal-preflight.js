// Session-only diagnostics. Never request a second microphone or consume the audio
// meters twice. The desk already polls them, including while the check dialog is open.
(function (root) {
  'use strict';
  const normal = text => ({state:'ok',text});
  const wait = text => ({state:'wait',text});
  const warn = text => ({state:'warn',text});
  const seconds = ms => Math.max(0,Math.floor(ms/1000));
  function duration(ms) {
    const s = seconds(ms);
    return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  const backupIssues = {
    muted:'備援已靜音，請核對 OBS', inactive:'備援來源未啟用', stale:'備援音訊中斷，請檢查裝置',
    missing:'找不到備援來源', none:'未設備援，中斷時無聲'
  };
  const bridgeIssues = {
    missing:'尚未設定人聲來源', inactive:'目前場景未啟用聲嶼人聲', muted:'人聲已靜音或音量為零',
    conflict:'人聲來源衝突，請檢查接線', wrong_channel:'引擎頻道與 OBS 不同'
  };
  const obsIssues = {
    offline:'尚未連線，請查看下方的外掛狀態',unsupported:'僅支援 Windows 桌面版',multiple:'找到多個 OBS，請只保留一個',
    outdated:'請先關閉 OBS，再更新外掛',no_scene:'請先選擇直播場景',changed:'OBS 或場景已切換，請按重新檢查',
    live:'直播或錄影中，舊版外掛無法檢查',busy:'正在讀取 OBS…'
  };

  // An armed writer isn't proof that the OBS reader has switched. A reader
  // reports its path, not whether the stream contains audible samples.
  function signals({active,current,exclusive,dry,armed,muted,status,bridge,reader,obs}) {
    if (!active || !current) return {
      engine:active ? '等候引擎回報' : '尚未啟動 · 未傳送',
      plugin:active ? '等候外掛回報' : '引擎未連線 · 路徑未確認'
    };
    const bypass = status.fx?.chainBypass ?? dry;
    const voice = bypass == null ? '人聲效果未確認' : bypass ? '原音旁通' : '處理後人聲';
    const music = exclusive ? '含伴奏通道' : '伴奏分開擷取';
    const sending = status.gate?.fault ? '裝置中斷'
      : muted || status.gate?.outputSilent ? '已靜音'
      : !bridge.writerOpen ? '未連線'
      : armed != null && armed !== bridge.armed ? '等候確認'
      : !bridge.armed ? '未傳送' : bridge.deliverable === false ? '暫無法傳送' : '已啟用傳送';
    const engine = [exclusive ? '獨佔' : '一般',voice,music,sending].join(' · ');
    const backup = obs?.code !== 'ready' ? '備援未確認' : obs.backup === 'none' ? '未設備援'
      : obs.backup === 'signal' || obs.backup === 'silent' ? '已設備援' : '備援待查';
    const path = reader?.path;
    const route = bridge.readers?.length > 1 ? '多個來源 · 路徑未確認'
      : !reader || !bridge.writerOpen ? '尚未連接'
      : reader.muteIntent || obs?.bridge === 'muted' ? '已靜音'
      : path === 'to_raw' ? '正在退出引擎路徑'
      : path === 'to_processed' ? '正在切至引擎'
      : path === 'processed' || (!path && reader.state === 'processed') ? '引擎路徑 · '+voice+' · '+music
      : path === 'raw' || (!path && ['idle','waiting_stable','waiting_quiet','locked_out','no_backup'].includes(reader.state))
        ? (reader.state === 'no_backup' || obs?.backup === 'none' ? '未採用引擎' : '備援路徑')+(exclusive?' · 不含伴奏':'')
      : '路徑未確認';
    return {engine,plugin:route+' · '+backup};
  }

  function create(clock = () => performance.now()) {
    let run, start, last, status, bridge, health, healthAt, lastProblem, readerPid, backupTarget;
    let levelAt, clippingAt, clips, muted, peak, totals, baseline, playing, drainUntil, restore;
    function reset(key) {
      run = key;
      status = bridge = health = null;
      readerPid = backupTarget = restore = undefined;
      start = last = healthAt = null;
      lastProblem = levelAt = clippingAt = -Infinity;
      peak = undefined;
      clips = 0;
      playing = undefined;
      drainUntil = -Infinity;
      muted = false;
      totals = {audio:0, backup:0, monitor:0, obs:0, recovery:0, restarts:0, swaps:0, rebuffers:0, trims:0, skipped:0, gaps:0};
      baseline = {};
    }
    // Keep totals across automatic device restarts, but don't attribute a
    // previously running OBS source's historical counters to this session.
    function count(name,delta = 1) {
      if (delta > 0) {
        totals[name] += delta;
        lastProblem = clock();
      }
    }
    function observe(name,value,initial = 0,manual = false) {
      if (!Number.isFinite(value)) return;
      const previous = baseline[name] ?? initial;
      const delta = value >= previous ? value-previous : value;
      // OBS counts the user's own stop as a switch. Keep the switch in
      // the history but don't flag that last transition as a dropout.
      if (manual && delta === 1) totals[name]++;
      else count(name,delta);
      baseline[name] = value;
    }
    function levels(key,m) {
      if (key !== run) reset(key);
      muted = !!m.muted;
      if (!muted && Number.isFinite(m.inputPeakDb) && m.inputPeakDb > -55) {
        levelAt = clock();
        peak = Math.round(m.inputPeakDb);
      }
      if (m.inputClipSamples > clips) clippingAt = clock();
      clips = m.inputClipSamples || 0;
    }
    // The source can disappear before the restore reply. Defer only that
    // disarmed reader's loss; a failed write must still count it as a gap.
    function beginRestore(key,target) {
      if (key !== run || readerPid == null || bridge?.armed || bridge?.readers?.length !== 1) return;
      const request = restore = {target,pid:readerPid,pending:true};
      return success => {
        if (request !== restore) return;
        if (!success) {
          if (request.detached) count('recovery');
          restore = null;
        } else {
          request.pending = false;
          request.until = clock()+5000;
        }
      };
    }
    function recoveryView(key,info) {
      if (key !== run || !restore?.detached || info.state !== 'waiting' || info.action) return info;
      return {state:'ok',message:restore.pending ? '正在還原 OBS 接線…' : '已主動還原 OBS 接線。'};
    }
    function sample(key,s,b,musicPlaying,skipped) {
      if (key !== run) reset(key);
      const now = clock();
      if (start == null) start = now;
      if (last != null && now-last > 5000) count('gaps');
      last = now;
      if (status && s.generation !== status.generation) {
        restore = null;
        count('restarts');
        health = null;
        levelAt = clippingAt = -Infinity;
        clips = 0;
        playing = undefined;
        drainUntil = -Infinity;
        baseline = {};
      }
      const reader = b.readers?.[0];
      if (restore && (b.armed || (reader && (restore.detached || reader.pid !== restore.pid)) ||
          (!restore.detached && now > restore.until))) restore = null;
      if (readerPid != null && readerPid !== reader?.pid) {
        if (restore && !reader) restore.detached = true;
        else count('recovery');
      }
      if (!reader || readerPid !== reader.pid) {
        delete baseline.obs;
        delete baseline.swaps;
      }
      readerPid = reader?.pid;
      if (reader) {
        observe('obs',reader.underruns,reader.underruns);
        observe('swaps',reader.failovers,reader.failovers,['disarmed','stopping'].includes(reader.lastReason));
      }
      const mon = s.monitor?.xruns;
      if (mon) observe('monitor',(mon.underruns||0)+(mon.overflows||0)+(mon.resyncDrops||0));
      else delete baseline.monitor;
      // Pausing or ending a song deliberately stops the worklet feed. Its
      // final queued audio drains once, sometimes just after this poll.
      const buffers = s.exclusive?.musicRebuffers;
      if (playing === true && musicPlaying === false) drainUntil = now + 2000;
      if (musicPlaying !== false) drainUntil = -Infinity;
      playing = musicPlaying;
      if (now <= drainUntil && buffers > (baseline.rebuffers ?? 0)) {
        baseline.rebuffers = (baseline.rebuffers ?? 0) + 1;
        drainUntil = -Infinity;
      }
      observe('rebuffers',buffers);
      observe('trims',s.exclusive?.musicTrims);
      observe('skipped',skipped);
      status = s;
      bridge = b;
    }
    function updateHealth(key,h,generation = status?.generation) {
      if (key !== run || !status || generation !== status.generation || !Number.isFinite(h?.xruns?.total)) return;
      health = h;
      healthAt = clock();
      observe('audio',h.xruns.total);
      if (h.drift?.saturated) lastProblem = healthAt;
    }
    // Only compare consecutive reads of the same scene. The first read
    // includes the source's entire pre-session history, including startup.
    function updateRoute(key,obs) {
      if (key !== run || !status) return;
      // A manually created source can survive undo. Never suppress its next loss.
      if (restore && !restore.pending && obs?.code === 'ready' &&
          (obs.target !== restore.target || obs.bridge !== 'missing')) restore = null;
      const usable = obs?.code === 'ready' && ['signal','silent'].includes(obs.backup)
        && Number.isSafeInteger(obs.backupGaps);
      if (!usable || obs.target !== backupTarget) delete baseline.backup;
      backupTarget = usable ? obs.target : undefined;
      if (usable) observe('backup',obs.backupGaps,obs.backupGaps);
    }
    function snapshot({key,active,mic,obs,exclusive,recovery,startError,dry,armed}) {
      const now = clock();
      const current = active && run === key && last != null && now-last <= 5000;
      const heard = active && run === key && now-levelAt <= 6000;
      if (current) exclusive = status.exclusive?.active ?? exclusive;
      const input = !active && startError ? warn(startError)
        : !mic ? wait('請先回混音台選擇麥克風') : !active ? wait(exclusive ? '請從「耳機監聽」開啟獨佔' : '啟動引擎後，請說一句話')
        : !current ? wait('正在確認裝置…') : status.gate?.fault ? warn('裝置中斷，請接回原裝置')
        : muted || status.gate?.outputSilent ? warn('麥克風或引擎已靜音')
        : now-clippingAt < 6000 ? warn('輸入削波，請降低增益')
        : heard ? normal('收到聲音 · '+peak+' dBFS') : wait('沒收到明顯聲音，請說一句話');
      const online = obs?.code === 'ready';
      const reader = current && bridge.readers?.length === 1 ? bridge.readers[0] : null;
      const stopping = current && armed === false && (bridge.armed === true ||
        ['processed','to_raw','to_processed'].includes(reader?.path ?? reader?.state));
      const signal = signals({active,current,exclusive,dry,armed,muted,status,bridge,reader,obs});
      const connection = !obs ? wait('讀取中…') : !online ? warn(obsIssues[obs.code] || '無法讀取 OBS')
        : restore && obs.target === restore.target && obs.bridge === 'missing' ? wait('接線已還原，尚未設定人聲來源')
        : obs.bridge !== 'ok' ? warn(bridgeIssues[obs.bridge] || '請確認人聲來源')
        : obs.duplicate || (current && bridge.readers?.length > 1) ? warn('可能重複收音，請檢查 OBS 來源')
        : !obs.trackOk ? warn('人聲未送到直播音軌 '+obs.streamTrack)
        : current && (!reader || !bridge.writerOpen) ? warn('外掛尚未連上引擎')
        : reader?.lockedOut ? warn('已鎖定備援，請在外掛確認')
        : reader?.muteIntent ? warn('OBS 麥克風或人聲已靜音')
        : current && bridge.armed && reader?.failuresLast10Min > 0 && ['raw','to_raw'].includes(reader.path)
          ? warn(exclusive ? '主音中斷，伴奏暫停，請確認備援' : '混音中斷，請確認備援收音')
        : current && bridge.armed && bridge.deliverable === false ? warn('引擎暫無法傳送，請確認裝置')
        : stopping ? wait('等候外掛停止使用引擎路徑')
        : current && armed != null && armed !== bridge.armed ? wait('等候傳送狀態更新')
        : reader && (reader.path === 'unknown' || reader.state === 'unknown') ? wait('外掛路徑未確認')
        : reader && ['to_raw','to_processed'].includes(reader.path) ? wait('外掛正在切換路徑')
        : current && bridge.armed && (reader.state !== 'processed' || reader.path === 'raw')
          ? wait(reader.state === 'waiting_quiet' ? '請停頓一下，等候外掛切換' : '等候引擎穩定並切換')
        : normal('直播音軌 '+obs.streamTrack+' · 無來源衝突');
      const rate = !online ? wait('等候 OBS') : !obs.rate ? warn('無法取得取樣率')
        : current && (bridge.rateMismatch || bridge.sampleRate !== obs.rate) ? warn('取樣率不同，請統一為 48 kHz')
        : obs.rate !== 48000 ? warn('OBS '+obs.rate/1000+' kHz，建議 48 kHz')
        : normal(current ? '引擎與 OBS 均為 48 kHz' : 'OBS 48 kHz');
      const same = !!mic && !!obs?.backupDevice && mic.toLowerCase() === obs.backupDevice.toLowerCase();
      const backup = !online || obs.bridge === 'missing' ? wait('等候人聲來源')
        : backupIssues[obs.backup] ? warn(backupIssues[obs.backup])
        : same && exclusive ? warn('獨佔時需使用另一支麥克風')
        : mic && !exclusive && obs.backupDevice && !same ? warn('備援與所選麥克風不同，請核對')
        : obs.backup === 'signal' ? normal('近期有聲'+(Number.isFinite(obs.backupLevelDb) ? ' · '+Math.round(obs.backupLevelDb)+' dBFS' : ''))
        : obs.backup === 'silent' ? wait('備援目前安靜，請說一句話') : wait('尚未確認備援聲音');
      const recover = recovery.state === 'ok' ? normal(recovery.message || '未偵測到中斷')
        : recovery.state === 'waiting' ? wait(recovery.message) : warn(recovery.message);
      const counts = current ? {...totals} : null;
      const drift = current && Number.isFinite(health?.drift?.estimatePpm) ? Math.round(health.drift.estimatePpm) : null;
      const musicCorrection = current && Number.isFinite(status.exclusive?.musicCorrectionPpm)
        ? status.exclusive.musicCorrectionPpm : null;
      const elapsed = current ? duration(last-start) : '';
      const stability = !active ? wait('啟動引擎後持續觀察') : !current ? wait('等候引擎狀態')
        : status.gate?.fault ? warn('裝置已中斷，請查看「裝置復原」')
        : !health || now-healthAt>8000 ? wait('等候音訊統計')
        : health.drift?.saturated ? warn('時鐘校正已達上限')
        : now-lastProblem < 10000 ? warn(elapsed+' · 近期異常，請查看運行紀錄')
        : last-start < 10000 ? wait(elapsed+' · 觀察前 10 秒')
        : normal(elapsed+(Number.isFinite(lastProblem) ? ' · 近 10 秒穩定' : ' · 未偵測到中斷'));
      const rows = {input, connection, rate, backup, recover, stability};
      const issues = Object.values(rows).filter(r=>r.state==='warn').length;
      const waiting = Object.values(rows).filter(r=>r.state==='wait').length;
      const summary = issues ? issues+' 項需處理' : waiting ? waiting+' 項待確認'
        : !bridge.armed ? '檢查通過 · 混音尚未送到 OBS'
        : (status.fx?.chainBypass ?? dry) ? '檢查通過 · 原音旁通中' : '檢查通過 · 混音傳送中';
      return {rows,counts,drift,musicCorrection,issues,waiting,elapsed,summary,signal,stopping};
    }
    return {levels,sample,updateHealth,updateRoute,snapshot,beginRestore,recoveryView};
  }
  const api = {create,duration};
  if (typeof module === 'object') module.exports=api;
  else root.VocalPreflight=api;
})(globalThis);
