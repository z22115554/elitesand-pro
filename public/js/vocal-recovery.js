/* 同一個引擎、同一支裝置。沿用原生閘門，不啟動新引擎、不解除靜音、不代按送出。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VocalRecovery = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const vx = (key,tw,vars) => globalThis.I18n?.vocal?.(key,tw,vars) ?? tw.replace(/\{(\w+)\}/g,(_,k)=>vars?.[k]??_);

  const lost = new Set(['input_device_lost','input_stalled','output_device_lost','output_stalled']);
  const delays = [1000, 2000, 4000, 8000, 12000];
  const pinned = id => !!id && id !== 'default' && id !== 'communications';
  const muted = status => status.gate?.userMuted || status.gate?.controlLost ||
    status.obsBridge?.readers?.some(reader => reader.muteIntent);
  const sameMonitor = (s,task) => s.monitor?.output === task.output && s.monitor.wanted === task.wanted;

  // Driven by the existing status poll. Cancelling invalidates a pending device
  // scan before it can issue another command, including after the panel closes.
  function create(call, now = () => performance.now()) {
    let job, priorPid, missing, confirmSend, stopped, attempts;
    function reset(reason = '') {
      job = priorPid = null;
      missing = confirmSend = false;
      stopped = reason;
      attempts = [];
    }
    reset();

    function status() {
      if (job) {
        const name = job.kind === 'mic' ? vx('obs.mic', '麥克風') : vx('obs.headphones', '耳機');
        if (job.failed) return {state:'failed',message:vx('obs.failed', '{name}未復原，請確認原裝置已接上。', {name}),action:vx('obs.retry', '重新連線')};
        return {state:'waiting',message:vx('obs.reconnecting', '正在重新連接原本的{name}。', {name}),action:vx('obs.cancel', '取消重連')};
      }
      if (stopped) return {state:'confirm',message:stopped};
      if (missing) return {state:'waiting',message:vx('obs.waitingObs', '等待 OBS 重新連接，請確認只有一個人聲來源。')};
      if (confirmSend) return {state:'confirm',message:vx('obs.verify', '已重新連接，請確認備援後再按送到 OBS。')};
      return {state:'ok',message:vx('obs.noDevices', '沒有待復原的裝置。')};
    }

    function begin(kind, generation, input, output, wanted = false) {
      job = {kind,generation,input,output,wanted,tries:0,next:now()+delays[0]};
    }
    function disconnected(s, input, output) {
      if (!pinned(input) || s.devices?.input !== input || !Number.isSafeInteger(s.generation) || s.exclusive?.active)
        return false;
      if (s.state === 'fault' && lost.has(s.lastFault?.reason)) {
        if (job?.kind === 'mic') return job.generation === s.generation;
        const phones = output || job?.output;
        const restore = pinned(phones) && s.monitor?.wanted && phones === s.monitor.output && !muted(s);
        begin('mic',s.generation,input,restore ? phones : '');
        return true;
      }
      if (s.state === 'running' && s.monitor?.state === 'fault' && s.monitor.wanted &&
          lost.has(s.monitor.lastFault?.reason) && pinned(output) && output === s.monitor.output && !muted(s)) {
        begin('phones',s.generation,input,output,true);
        return true;
      }
      return false;
    }

    // Returning OBS may have a different profile or scene collection. Leave
    // the reader connected for backup but require an explicit send in that case.
    async function observe(bridge) {
      const reader = bridge.readers.length === 1 && bridge.readers[0];
      const changed = missing || (priorPid != null && priorPid !== reader?.pid);
      missing = !reader && (priorPid != null || missing || bridge.armed);
      priorPid = reader?.pid;
      if (!bridge.armed) return false;
      if (job?.kind !== 'mic' && reader && !changed && !bridge.rateMismatch) {
        confirmSend = false;
        return false;
      }
      confirmSend = true;
      await call('bridge_disarm');
      return true;
    }

    async function step(s) {
      const task = job;
      if (!task || task.checking) return;
      const mic = task.kind === 'mic';
      if (s.generation !== task.generation || s.devices?.input !== task.input || s.exclusive?.active ||
          s.state !== (mic ? 'fault' : 'running'))
        throw Error(vx('obs.sessionChanged', '音訊裝置或工作階段已變更，請重新啟動。'));
      if (!mic && !sameMonitor(s,task)) { job = null; return 'cancelled'; }
      if (muted(s) || (!mic && s.gate?.awaitingConfirm)) {
        task.output = '';
        if (!mic) { job = null; return 'muted'; }
      }
      if (task.failed || s.gate?.controlLost || now() < task.next) return;
      // Limit even successful restarts that immediately fail again.
      attempts = attempts.filter(t => now()-t < 60000);
      if (attempts.length >= delays.length) { task.failed = true; return 'failed'; }
      attempts.push(now());
      task.checking = true;
      try {
        // start() restores a previously wanted monitor. Clear that request
        // first and reconnect the headphones separately by their original ID.
        if (mic && s.monitor?.wanted) await call('stop_monitor');
        if (task !== job) return;
        let list;
        try { list = await call('list_devices'); }
        catch (e) {
          // Enumeration uses a separate render-device probe. A failed probe
          // must not shut down a healthy program mix.
          if (e.code === 'device_probe_unavailable' || e.code === 'engine_error' || e.code === 'timeout') return;
          throw e;
        }
        if (task !== job) return;
        if (!list.inputs.some(d => d.id === task.input)) return;
        if (mic) {
          const selected = await call('select_devices',{input:task.input,inputChannel:s.devices.inputChannel});
          if (task !== job) return;
          if (selected.generation !== task.generation || selected.state !== 'fault' ||
              selected.devices?.input !== task.input || selected.exclusive?.active ||
              selected.gate?.controlLost || selected.monitor?.wanted || selected.obsBridge?.armed) return;
          if (muted(selected)) task.output = '';
          const next = await call('start');
          if (task !== job) return;
          if (next.state !== 'running' || next.gate?.fault) return;
          if (task.output && !muted(next)) begin('phones',next.generation,task.input,task.output);
          else job = null;
          return 'mic';
        }
        if (!list.outputs.some(d => d.id === task.output)) return;
        const latest = await call('status');
        if (task !== job) return;
        if (muted(latest) || latest.gate?.awaitingConfirm) { job = null; return 'muted'; }
        if (!sameMonitor(latest,task)) { job = null; return 'cancelled'; }
        if (latest.exclusive?.active || latest.state !== 'running' || latest.generation !== task.generation ||
            latest.devices?.input !== task.input) return;
        const mon = await call('start_monitor');
        if (task !== job || mon.state !== 'running') return;
        job = null;
        return 'phones';
      } catch (e) {
        // A detached or occupied endpoint is expected while waiting. Never
        // launch another engine if the current one has crashed or shut down.
        if (task === job && e.code !== 'device_error' && e.code !== 'invalid_state') throw e;
      } finally {
        task.checking = false;
        if (task === job) {
          task.failed = ++task.tries >= delays.length;
          if (!task.failed) task.next = now()+delays[task.tries];
        }
      }
    }

    return {
      reset, status, disconnected, observe, step,
      get kind() { return job?.kind; },
      retry() {
        if (!job?.failed) return;
        attempts = [];
        job.next = now();
        job.tries = 0;
        job.failed = false;
      },
      cancel() { job = null; }
    };
  }

  return { create };
});
