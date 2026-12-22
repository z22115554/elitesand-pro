'use strict';
// Separate preview receiver. Avoid blocking the GPU queue or the main audio host.
const port = process.parentPort;
if (!port) throw Error('Missing host');
port.once('message', async ({ data }) => {
  try {
    const quality = require('./quality.cjs');
    if (data.choice === 'original') quality.restore(true);
    else await quality.apply({ preset: data.choice, widen: data.widen === true });
    port.postMessage({ ok: true });
  } catch (err) {
    port.postMessage({ ok: false, message: /^[\p{Script=Han}]/u.test(err.message)
      ? err.message.slice(0, 120) : '無法調整視窗，請確認 VTS 已開啟。' });
  }
  setImmediate(() => process.exit(0));
});
