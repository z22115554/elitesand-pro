'use strict';

// Local, short-lived snapshots of already prepared and redacted reports.
// The opaque ID stays in the previewing panel; there is no endpoint to retrieve a snapshot.
function createFeedbackPreviewStore({ newId, now = Date.now, ttlMs = 15 * 60 * 1000, limit = 16 }) {
  const entries = new Map();
  function remove(id) {
    const entry = entries.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    entries.delete(id);
  }
  function save(client, report) {
    const id = newId();
    while (entries.size >= limit) remove(entries.keys().next().value);
    const timer = setTimeout(() => remove(id), ttlMs);
    timer.unref?.();
    // Keep only fields used by the relay (the free-text draft title is not sent).
    const { schemaVersion, type, locale, appVersion, issueTitle, issueBody, issueLabels, attachments } = report;
    entries.set(id, { client, expiresAt: now() + ttlMs, timer,
      report: { schemaVersion, type, locale, appVersion, issueTitle, issueBody, issueLabels: [...issueLabels],
        ...(attachments ? { attachments: Object.freeze([...attachments]) } : {}) } });
    return id;
  }
  function get(client, id) {
    if (typeof id !== 'string' || id.length > 64) return null;
    const entry = entries.get(id);
    if (!entry) return null;
    if (entry.expiresAt <= now()) { remove(id); return null; }
    return client === entry.client ? entry.report : null;
  }
  return { save, get };
}

module.exports = { createFeedbackPreviewStore };
