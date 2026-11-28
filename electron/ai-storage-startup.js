'use strict';

// Startup step for a queued AI storage operation. The shell calls this once,
// at a cold start that owns the server, BEFORE the server (and any AI worker)
// starts, and never from the crash-restart path.
//
// Order of checks:
//  1. nothing queued                      -> nothing to do
//  2. previous shutdown was not clean     -> do nothing, keep it queued
//  3. a valid one-shot restart token      -> the user just chose "restart
//     (written right before a clean          now" in the panel: no second
//     relaunch, <= 2 minutes old, nonce      question, straight to progress
//     matches the queued operation)
//  4. otherwise                           -> ask; "稍後再說" is the default and
//                                            keeps the operation queued
// The live-safety record never blocks; it only strengthens the wording.
const path = require('node:path');
const defaultMaintenance = require('./ai-storage-maintenance');
const { createCatalog } = require('./ai-storage-i18n');
const { readLiveSafetyHint } = require('./live-safety-record');
const { openProgressWindow } = require('./ai-storage-progress');

async function runQueuedAiStorageOperation({
  dataDir, activeDirectory, installRoot, locale, dialog, BrowserWindow,
  maintenance = defaultMaintenance, readLiveHint = readLiveSafetyHint,
  openProgress = (options) => openProgressWindow({ BrowserWindow, ...options }), now = Date.now,
}) {
  const operation = maintenance.pending(dataDir);
  // Always consumed, matched or not: it can never apply to a later launch.
  const token = maintenance.consumeRestartToken(dataDir, operation, now());
  if (!operation) return { ran: false, reason: 'none' };
  if (!maintenance.requireCleanShutdown(dataDir)) return { ran: false, reason: 'unclean' };
  const catalog = createCatalog(locale);
  let asked = false;
  if (!token.valid) {
    asked = true;
    const hint = readLiveHint(dataDir);
    const q = catalog.question(operation, { live: hint.level === 'live' });
    const answer = await dialog.showMessageBox({ type: 'question', title: q.title, message: q.message, detail: q.detail, buttons: q.buttons, defaultId: q.defaultId, cancelId: q.cancelId, noLink: true });
    if (answer?.response !== 1) return { ran: false, reason: 'later', asked };
  }
  // The progress window offers "停止並保留原本的位置" only after a long stall
  // and never while files are being deleted (see ai-storage-progress.js).
  const controller = new AbortController();
  const progress = openProgress({ catalog, operation, onStop: () => controller.abort() });
  let result;
  try {
    result = await maintenance.executePending(dataDir, activeDirectory, installRoot, {
      onProgress: progress.update, signal: controller.signal, onStep: (name) => progress.step?.(name),
    });
  } finally { progress.close(); }
  if (result && !result.ok) {
    const f = catalog.failure(result);
    await dialog.showMessageBox({ type: 'warning', title: f.title, message: f.message, detail: f.detail, buttons: f.buttons, noLink: true });
  }
  return { ran: !!result, result, asked };
}

module.exports = { runQueuedAiStorageOperation, installRootOf: exe => path.dirname(exe) };
