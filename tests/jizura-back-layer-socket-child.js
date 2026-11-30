'use strict';
/*
 * 文字PV 後景層的伺服器端整合測試（由 jizura-back-layer.test.js 以子行程執行，隔離的 data 目錄）。
 * 直接走 Engine.IO 的 WebSocket 協定（同 socket-state-sync-matrix-child.js），不需要 socket.io-client。
 * 驗：後景來源（display-back）另外計數、不算進 OBS 歌詞來源數；只有它送的 back-layer:ready 才算；
 *     前景頁（display）一連上就收到狀態、後景回報／斷線時即時收到；後景頁也收到完整的恢復狀態。
 */
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const dataDir = path.resolve(process.argv[3] || path.join(root, '.back-layer-data'));
process.env.PORT = '0';
process.env.ELITESAND_DATA_DIR = dataDir;
fs.mkdirSync(dataDir, { recursive: true });
const MARK = '__BACK_LAYER__';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(url, type) { this.url = url; this.type = type; this.events = []; }
  connect() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(this.type + ' connect timeout')), 8000);
      this.ws = new WebSocket(this.url);
      this.ws.on('error', (e) => { clearTimeout(timer); reject(e); });
      this.ws.on('message', (raw) => {
        const p = String(raw);
        if (p === '2') return this.ws.send('3');
        if (p.startsWith('0')) return this.ws.send(`40${JSON.stringify({ clientType: this.type })}`);
        if (p.startsWith('40')) { this.send('client:type', this.type); clearTimeout(timer); return resolve(this); }
        if (p.startsWith('42')) { const [ev, data] = JSON.parse(p.slice(2)); this.events.push([ev, data]); }
      });
    });
  }
  send(ev, data) { this.ws.send(`42${JSON.stringify([ev, data])}`); }
  last(ev) { const all = this.events.filter(([e]) => e === ev); return all.length ? all[all.length - 1][1] : undefined; }
  async until(ev, pred, label) {
    for (let i = 0; i < 160; i++) { const v = this.last(ev); if (v !== undefined && pred(v)) return v; await wait(25); }
    throw new Error(`${this.type}: ${label || ev} 沒有等到（最後一次：${JSON.stringify(this.last(ev))}）`);
  }
  close() { return new Promise((r) => { const t = setTimeout(r, 500); this.ws.once('close', () => { clearTimeout(t); r(); }); this.ws.close(); }); }
}

async function run() {
  const { server, gracefulShutdown } = require(path.join(root, 'server', 'index'));
  const clients = [];
  let exitCode = 0;
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`;
    const display = await new Client(url, 'display').connect(); clients.push(display);
    await display.until('back-layer:status', (s) => s.connected === 0 && s.ready === 0, '一連上就收到後景狀態');
    const back = await new Client(url, 'display-back').connect(); clients.push(back);
    await back.until('state:recovery', (s) => !!s && typeof s === 'object', '後景頁收到恢復狀態');
    await display.until('back-layer:status', (s) => s.connected === 1 && s.ready === 0, '後景連上但還沒畫');
    // 前景頁冒充回報：伺服器拒絕（唯讀白名單有這個事件，但 handler 只認 display-back）
    display.send('back-layer:ready', { ready: true });
    await wait(150);
    if (display.last('back-layer:status').ready !== 0) throw new Error('前景頁不可回報後景在畫');
    back.send('back-layer:ready', { ready: true });
    await display.until('back-layer:status', (s) => s.ready === 1, '後景回報在畫了');
    const counts = await display.until('client:counts', (c) => c.backLayers && c.backLayers.ready === 1, 'client:counts 帶後景數');
    if (counts.displays !== 1) throw new Error('後景來源不可算進 OBS 歌詞來源數：' + counts.displays);
    back.send('back-layer:ready', { ready: false });
    await display.until('back-layer:status', (s) => s.ready === 0 && s.connected === 1, '後景卸下模板');
    back.send('back-layer:ready', { ready: true });
    await display.until('back-layer:status', (s) => s.ready === 1, '再回報');
    await back.close();
    await display.until('back-layer:status', (s) => s.ready === 0 && s.connected === 0, '後景斷線');
    // Spout 那一對（display-spout ＋ display-spout-back）：另外計數，跟 OBS 那一對互不影響
    const spout = await new Client(url, 'display-spout').connect(); clients.push(spout);
    await spout.until('back-layer:status', (s) => s.spoutConnected === 0 && s.spoutReady === 0, 'Spout 前景一連上就收到狀態');
    const spoutBack = await new Client(url, 'display-spout-back').connect(); clients.push(spoutBack);
    await spoutBack.until('state:recovery', (s) => !!s && typeof s === 'object', 'Spout 後景收到恢復狀態');
    await spout.until('back-layer:status', (s) => s.spoutConnected === 1 && s.spoutReady === 0 && s.connected === 0, 'Spout 後景連上但還沒畫');
    spout.send('back-layer:ready', { ready: true });
    await wait(150);
    if (spout.last('back-layer:status').spoutReady !== 0) throw new Error('Spout 前景不可回報後景在畫');
    spoutBack.send('back-layer:ready', { ready: true });
    await spout.until('back-layer:status', (s) => s.spoutReady === 1 && s.ready === 0 && s.connected === 0, 'Spout 後景在畫，OBS 那一對不受影響');
    const spoutCounts = await display.until('client:counts', (c) => c.backLayers && c.backLayers.spoutReady === 1, 'client:counts 帶 Spout 後景');
    if (spoutCounts.displays !== 1) throw new Error('Spout 後景不可算進 OBS 歌詞來源數：' + spoutCounts.displays);
    await spoutBack.close();
    await spout.until('back-layer:status', (s) => s.spoutReady === 0 && s.spoutConnected === 0, 'Spout 後景斷線');
    process.stdout.write(`${MARK}${JSON.stringify({ ok: true })}\n`);
  } catch (error) {
    exitCode = 1;
    process.stdout.write(`${MARK}${JSON.stringify({ ok: false, error: error.message })}\n`);
  } finally {
    await Promise.all(clients.map((c) => c.close().catch(() => {})));
    await wait(20);
    gracefulShutdown({ reason: 'back-layer-test', exitCode });
  }
}
run().catch((error) => { process.stdout.write(`${MARK}${JSON.stringify({ ok: false, error: error.message })}\n`); process.exit(1); });
