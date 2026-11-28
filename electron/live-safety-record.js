'use strict';

// Tolerant, read-only view of the live-safety record that the server's
// live-safety lock persists (data/live-safety-lock.json, written by
// server/services/live-safety-lock.js once that module is merged):
//   { "version": 1, "manual": <bool>, "held": <bool> }
// "held" stays true while a live session was observed, while the user's
// manual lock is on, and while recovery after an unexpected exit is pending.
//
// AI maintenance runs before the server starts, so it reads the file
// directly. It never refuses because of it: the record only decides whether
// the confirmation shows the stronger "you may still be live" wording.
// Missing, unreadable, corrupt or newer-version records give the normal
// wording, exactly like a branch where the lock module does not exist yet.
const fs = require('node:fs');
const path = require('node:path');

const RECORD_NAME = 'live-safety-lock.json';
const RECORD_VERSION = 1;

function readLiveSafetyHint(dataDir, { readFileSync = fs.readFileSync } = {}) {
  let raw;
  try { raw = readFileSync(path.join(dataDir, RECORD_NAME), 'utf8'); }
  catch (error) { return { level: 'normal', record: error?.code === 'ENOENT' ? 'none' : 'unreadable' }; }
  let record;
  try { record = JSON.parse(raw); } catch (_) { return { level: 'normal', record: 'unreadable' }; }
  if (!record || record.version !== RECORD_VERSION || typeof record.manual !== 'boolean' || typeof record.held !== 'boolean') {
    return { level: 'normal', record: 'unreadable' };
  }
  return record.held || record.manual ? { level: 'live', record: 'locked' } : { level: 'normal', record: 'unlocked' };
}

module.exports = { readLiveSafetyHint, RECORD_NAME };
