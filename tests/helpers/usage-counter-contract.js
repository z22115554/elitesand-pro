'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = function checkUsageCounterContract(fields) {
  const workerPath = path.join(__dirname, '..', '..', 'cloudflare', 'usage-worker', 'src', 'validation.ts');
  const source = fs.readFileSync(workerPath, 'utf8');
  const match = source.match(/ALLOWED_COUNTER_KEYS[^=]*=\s*new Set\(\s*(\[[\s\S]*?\])\s*\)/);
  assert.ok(match, '在 worker 找不到 ALLOWED_COUNTER_KEYS');
  const workerKeys = JSON.parse(match[1]);
  // Shared receiver also accepts the existing custom-venue category. The
  // desktop build only reports built-in venues, even on a newer agreement.
  const receiverOnly = ['stage.scene.custom'];
  for (const key of receiverOnly) {
    assert.ok(!fields.ALLOWED_KEYS.includes(key), `${key} 開放桌面回報前須核對告知範圍並更新兩端契約`);
  }
  assert.deepStrictEqual(
    workerKeys.slice().sort(),
    [...fields.ALLOWED_KEYS, ...receiverOnly].sort(),
    '用戶端與接收端的欄位白名單已漂移：改了 telemetry-fields.js 就要重新產生 worker 的清單',
  );

  const maxMatch = source.match(/MAX_COUNTER_VALUE\s*=\s*(\d+)/);
  assert.ok(maxMatch, 'worker 缺少 MAX_COUNTER_VALUE');
  assert.strictEqual(Number(maxMatch[1]), fields.MAX_COUNTER_VALUE, '計數上限兩邊必須一致');
  return workerKeys;
};
