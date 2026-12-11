#!/usr/bin/env node
'use strict';

/**
 * 發版用的 npm audit 閘門。
 *
 * 原本是 `npm audit --omit=dev --audit-level=low`，門檻是「零漏洞」。問題在於
 * 偶爾會出現「advisory 對我們的用法不成立、但上游還沒有修好的版本」的情況：
 * 這時 npm audit 只看版本號，不知道我們已經在程式層繞開了。把 --audit-level
 * 調鬆會連帶放行所有同等級的真漏洞，等於廢掉這道閘門；讓它永遠是紅的則會被
 * 習慣性忽略，一樣廢掉。
 *
 * 所以改成「白名單例外」：預設仍是零容忍，只有寫進 ACKNOWLEDGED 的 advisory
 * 才放行，而且必須寫清楚為什麼不成立、以及下次要複查的日期。不在名單上的
 * 一律 fail——fail-closed。
 */

const { execSync } = require('child_process');

// 單一字串交給 shell，而不是 execFileSync + args 陣列：Windows 上 npm 是 .cmd，
// 不透過 shell 會 EINVAL；但 execFileSync 搭 shell:true 又會觸發 DEP0190
// （參數不跳脫）。這裡沒有任何外來輸入拼進命令，用固定字串最單純。
const AUDIT_COMMAND = 'npm audit --omit=dev --json';

// electron 只因為 electron-builder 要求才放在 devDependencies，但它就是每個使用者實際
// 執行的 runtime（Chromium + Node）。--omit=dev 會把它整個略過：2026-10 才發現打包的
// 43.1.1 帶著四個 sandbox／跨來源讀取 advisory，閘門卻一直是綠的。所以另跑一次完整
// audit，只挑「會被打包進產品的 dev 套件」併入同一套 fail-closed 判定；electron-builder
// 等純建置工具的 advisory 不會出貨，不在這裡擋。
const FULL_AUDIT_COMMAND = 'npm audit --json';
const SHIPPED_DEV_PACKAGES = new Set(['electron']);

/**
 * 已評估、確認對本專案不成立的 advisory。
 * key 是 GHSA 編號；每一筆都要有 package / why / reviewOn。
 */
const ACKNOWLEDGED = {
  // 2026-09-13：adm-zip 升到 0.6.1 後 GHSA-vwc7-r8mq-g2x9 不再命中，該筆例外已刪。
  // 2026-12-02 評估（1.3.2 發版前）：實際處理 socket.io 連線的是 engine.io 帶的 ws 8.23.1，已含修正（8.23.0 起）。
  // 命中的是 socket.io-adapter 自帶的 ws 8.21.0，只用來呼叫靜態的 WebSocket.Sender.frame() 預先編碼封包，
  // 從不建立連線、不收 ping，漏洞的自動回 pong 路徑走不到。socket.io-adapter 把 ws 升到 ≥8.23.0 後移除這筆。
  'GHSA-37g9-w4hg-h9qr': {
    package: 'ws',
    why: '只有 socket.io-adapter 的 ws 8.21.0 命中，且只用 Sender.frame() 編碼封包、不建立連線；實際連線由 engine.io 的 ws 8.23.1（已修正）處理',
    reviewOn: '2026-12-16',
  },
};

function runAudit(command) {
  let raw;
  try {
    raw = execSync(command, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    // 有漏洞時 npm audit 會以非 0 結束，但 stdout 仍是完整 JSON
    raw = error.stdout || '';
    if (!raw.trim()) {
      console.error('npm audit 沒有輸出可解析的 JSON：', error.message);
      process.exit(1);
    }
  }

  try {
    const report = JSON.parse(raw);
    // npm also returns valid JSON for registry/network failures. An error object
    // is not an empty vulnerability report and must never make the gate green.
    if (!report || report.error || report.auditReportVersion !== 2
      || !report.vulnerabilities || typeof report.vulnerabilities !== 'object'
      || Array.isArray(report.vulnerabilities)
      || !Number.isInteger(report.metadata?.vulnerabilities?.total)) {
      throw new Error('npm audit 未完成或回傳了不支援的報告格式');
    }
    return report;
  } catch (error) {
    console.error('無法解析 npm audit 的 JSON 輸出：', error.message);
    process.exit(1);
  }
}

function main() {
  const report = runAudit(AUDIT_COMMAND);
  const shippedDev = Object.entries(runAudit(FULL_AUDIT_COMMAND).vulnerabilities || {})
    .filter(([name]) => SHIPPED_DEV_PACKAGES.has(name));
  const audited = [...Object.entries(report.vulnerabilities || {}), ...shippedDev];

  const blocking = [];
  const waived = [];

  for (const [name, vuln] of audited) {
    const via = Array.isArray(vuln.via) ? vuln.via : [vuln.via];
    for (const item of via) {
      if (!item || typeof item !== 'object' || !item.url) continue; // 字串 = 間接相依，源頭會另外列出
      const id = String(item.url).split('/').pop();
      const entry = { id, name, severity: item.severity || vuln.severity, title: item.title };
      if (ACKNOWLEDGED[id]) waived.push(entry); else blocking.push(entry);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  for (const [id, ack] of Object.entries(ACKNOWLEDGED)) {
    if (ack.reviewOn && today > ack.reviewOn) {
      console.error(`例外 ${id}（${ack.package}）已過複查日 ${ack.reviewOn}，請重新評估或升級後移除。`);
      process.exit(1);
    }
  }

  if (waived.length) {
    console.log('已評估、放行的 advisory：');
    for (const w of waived) {
      const ack = ACKNOWLEDGED[w.id];
      console.log(`  ${w.severity.toUpperCase()}  ${w.name}  ${w.id}`);
      console.log(`      ${w.title}`);
      console.log(`      理由：${ack.why}`);
      console.log(`      複查日：${ack.reviewOn}`);
    }
    console.log('');
  }

  if (blocking.length) {
    console.error('發版被擋下——以下 advisory 尚未評估：');
    for (const b of blocking) {
      console.error(`  ${String(b.severity).toUpperCase()}  ${b.name}  ${b.id}  ${b.title}`);
    }
    console.error('\n請修復、升級，或在 tools/audit-release.js 的 ACKNOWLEDGED 中');
    console.error('寫明為什麼對本專案不成立（含複查日）後再發版。');
    process.exit(1);
  }

  console.log(`audit 通過：0 個待處理 advisory${waived.length ? `（${waived.length} 個已評估放行）` : ''}。`);
}

main();
