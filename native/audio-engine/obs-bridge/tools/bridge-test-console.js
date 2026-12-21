#!/usr/bin/env node
// SPDX-License-Identifier: MPL-2.0
'use strict';

// 人聲橋接的真機測試主控台（給擁有者在 Windows 上驗證用；Linux 也可以配模擬裝置跑）。
// 代替「聲嶼」當父程序：啟動引擎（送給 OBS）、選麥克風、啟用、靜音、看狀態、模擬當掉與重啟。
// 不需要任何 npm 套件。用法：
//   node bridge-test-console.js --engine <elitesand-vocal-engine.exe> [--channel main] [--input <裝置 id>]
//   node bridge-test-console.js --engine <engine> --sim          （模擬麥克風，給沒有麥克風的環境）
// 指令（輸入字母後按 Enter）：
//   a 啟用   d 停用   m 靜音切換   s 狀態   k 強制結束引擎（等同工作管理員結束工作）
//   r 重新啟動引擎（模擬聲嶼重啟引擎；不會自動重新啟用）   q 正常關閉（等同關閉聲嶼）

const { spawn } = require('child_process');
const readline = require('readline');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : def;
}
const enginePath = arg('--engine');
const channel = arg('--channel', 'main');
const sim = process.argv.includes('--sim');
let inputId = arg('--input', '');
if (!enginePath) {
  console.log('用法：node bridge-test-console.js --engine <elitesand-vocal-engine.exe 的路徑> [--channel main] [--sim]');
  process.exit(2);
}

let child = null;
let nextId = 1;
const pending = new Map();
let muted = false;

function startEngine() {
  const args = ['--output', 'obs-bridge', '--bridge-channel', channel, '--settings', 'none', '--no-monitor'];
  if (sim) args.unshift('--backend', 'sim', '--sim-source', 'voice');
  child = spawn(enginePath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.type === 'response' && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.type === 'event' && msg.event !== 'meters' && msg.event !== 'health') {
        console.log(`[引擎事件] ${msg.event}${msg.reason ? '：' + msg.reason : ''}${msg.detail ? '（' + msg.detail + '）' : ''}`);
      }
    }
  });
  child.stderr.on('data', () => {});
  child.on('exit', (code, sig) => {
    console.log(`[引擎已結束] code=${code} signal=${sig || ''}`);
    child = null;
  });
}

function send(cmd, extra = {}) {
  return new Promise((resolve) => {
    if (!child) return resolve({ ok: false, error: { code: 'no_engine', message: '引擎沒有在執行' } });
    const id = nextId++;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ v: 1, id, cmd, ...extra }) + '\n');
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        resolve({ ok: false, error: { code: 'timeout', message: '引擎沒有回應' } });
      }
    }, 4000);
  });
}

async function selectAndStart() {
  const list = await send('list_devices');
  if (!list.ok) {
    console.log('無法列出裝置：', list.error);
    return false;
  }
  const devices = (list.result.devices || list.result.inputs || []).filter((d) => d.capture !== false && d.id && !String(d.id).startsWith('obs-bridge:'));
  if (!inputId) {
    console.log('\n可用的麥克風：');
    devices.forEach((d, i) => console.log(`  ${i + 1}. ${d.name}${d.isDefault ? '（預設）' : ''}`));
    const ans = await ask('請輸入要用的麥克風編號（要和 OBS 裡「備援麥克風」是同一支）：');
    const idx = parseInt(ans, 10) - 1;
    if (!(idx >= 0 && idx < devices.length)) {
      console.log('編號不正確。');
      return false;
    }
    inputId = devices[idx].id;
  }
  const sel = await send('select_devices', { input: inputId, output: 'obs-bridge:' + channel });
  if (!sel.ok) {
    console.log('選擇裝置失敗：', sel.error);
    return false;
  }
  const st = await send('start');
  if (!st.ok) {
    console.log('啟動失敗：', st.error && st.error.message);
    return false;
  }
  console.log('引擎已啟動，正在把處理後的人聲送給 OBS（頻道 ' + channel + '）。尚未啟用：直播仍走原始麥克風。');
  return true;
}

async function showStatus() {
  const r = await send('bridge_status');
  if (!r.ok) return console.log('狀態：', r.error && r.error.message);
  const b = r.result.obsBridge;
  console.log(`\n引擎：送出中=${b.deliverable ? '是' : '否'}  已啟用=${b.armed ? '是' : '否'}  估計延遲=${b.latencyMs.toFixed(1)} ms` +
    `  取樣率=${b.sampleRate}  計時器晚醒次數=${b.lateWakeups}（最大 ${b.maxWakeLateMs.toFixed(1)} ms）`);
  if (!b.readers.length) console.log('OBS：沒有偵測到外掛（OBS 沒開、沒有「聲嶼人聲」來源、或頻道名稱不同）');
  for (const x of b.readers) {
    const names = { idle: '尚未啟用（原始麥克風）', waiting_stable: '等待引擎穩定（原始麥克風）', waiting_quiet: '等停頓切回（原始麥克風）',
      processed: '處理後人聲', locked_out: '已鎖定在原始麥克風', no_backup: '沒有設定備援麥克風' };
    console.log(`OBS：${names[x.state] || x.state}  最後原因=${x.lastReason}  10 分鐘內失敗=${x.failuresLast10Min}` +
      `  需要穩定=${(x.stableNeededMs / 1000).toFixed(0)} 秒  切到備援=${x.failovers} 次  切回=${x.returns} 次  對齊=${x.alignMs.toFixed(1)} ms` +
      `${x.muteIntent ? '  （靜音中）' : ''}`);
  }
}

let rl;
const lines = [];
const waiters = [];
function ask(q) {
  process.stdout.write(q);
  if (lines.length) return Promise.resolve(lines.shift());
  return new Promise((resolve) => waiters.push(resolve));
}

async function main() {
  rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (l) => (waiters.length ? waiters.shift()(l) : lines.push(l)));
  rl.on('close', () => lines.push('q'));
  startEngine();
  if (!(await selectAndStart())) {
    if (child) child.kill();
    process.exit(1);
  }
  console.log('\n指令：a 啟用  d 停用  m 靜音切換  s 狀態  k 強制結束引擎  r 重新啟動引擎  q 正常關閉');
  for (;;) {
    const c = (await ask('> ')).trim().toLowerCase();
    if (c === 'a') {
      const r = await send('bridge_arm');
      console.log(r.ok ? '已啟用：OBS 外掛連續看到引擎正常 10 秒後（已經超過就不用再等），會在下一個停頓自動切到處理後人聲（一直說話最多再等 4 秒）。' : r.error);
    } else if (c === 'd') {
      const r = await send('bridge_disarm');
      console.log(r.ok ? '已停用：OBS 會切回原始麥克風，之後不會自動切回。' : r.error);
    } else if (c === 'm') {
      muted = !muted;
      const r = await send('mute', { muted });
      console.log(r.ok ? (muted ? '已靜音（兩條路徑都會靜音）' : '已取消靜音') : r.error);
    } else if (c === 's') {
      await showStatus();
    } else if (c === 'k') {
      if (child) {
        const t = new Date();
        child.kill('SIGKILL');
        console.log(`已強制結束引擎（${t.toISOString()}）。OBS 應立刻改用原始麥克風。`);
      }
    } else if (c === 'r') {
      if (child) child.kill('SIGKILL');
      await new Promise((r) => setTimeout(r, 500));
      startEngine();
      muted = false;
      if (await selectAndStart()) console.log('已重新啟動（沒有重新啟用；OBS 端若仍記得啟用，穩定後會自動切回）。');
    } else if (c === 'q') {
      await send('shutdown');
      console.log('已正常關閉（等同關閉聲嶼：OBS 會改用原始麥克風，且不會自動切回）。');
      break;
    } else if (c) {
      console.log('指令：a 啟用  d 停用  m 靜音切換  s 狀態  k 強制結束引擎  r 重新啟動引擎  q 正常關閉');
    }
  }
  rl.close();
  setTimeout(() => process.exit(0), 500);
}

main();
