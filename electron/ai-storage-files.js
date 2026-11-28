'use strict';

// Small, durable JSON records for AI storage (location, queued operation,
// last result). A power cut during a plain rename can leave an empty or
// truncated file; for ai-storage.json that would lose the only record of
// where several GB of components live. Write a temporary file, flush it,
// rename it over the target, then flush the directory where the platform
// allows it (Windows does not expose directory fsync through Node).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function flushFile(file, fsImpl = fs) {
  const fd = fsImpl.openSync(file, 'r+');
  try { fsImpl.fsyncSync(fd); } finally { fsImpl.closeSync(fd); }
}

function flushDirectory(directory, fsImpl = fs) {
  let fd;
  try { fd = fsImpl.openSync(directory, 'r'); fsImpl.fsyncSync(fd); }
  catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM', 'EACCES', 'EBADF'].includes(error.code)) throw error;
  } finally { if (fd !== undefined) { try { fsImpl.closeSync(fd); } catch (_) { /* already closed */ } } }
}

// Antivirus or indexers can briefly hold the target open on Windows.
function renameWithRetry(from, to, fsImpl = fs, attempts = 5) {
  for (let i = 0; ; i++) {
    try { fsImpl.renameSync(from, to); return; }
    catch (error) {
      if (i >= attempts - 1 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      const until = Date.now() + 40 * (i + 1);
      while (Date.now() < until) { /* short synchronous back-off; config writes are rare */ }
    }
  }
}

function temporaryFor(file) { return `${file}.${crypto.randomUUID()}.tmp`; }

function writeJsonDurable(file, value, fsImpl = fs) {
  writeBytesDurable(file, Buffer.from(JSON.stringify(value), 'utf8'), fsImpl);
}

function writeBytesDurable(file, bytes, fsImpl = fs) {
  const temporary = temporaryFor(file);
  try {
    fsImpl.writeFileSync(temporary, bytes, { flag: 'wx' });
    flushFile(temporary, fsImpl);
    renameWithRetry(temporary, file, fsImpl);
    flushDirectory(path.dirname(file), fsImpl);
  } finally {
    try { fsImpl.unlinkSync(temporary); } catch (_) { /* rename consumed it */ }
  }
}

// Exclusive creation: fails with EEXIST when another startup already chose a
// location. A hard link is atomic and never replaces an existing file.
function createJsonDurable(file, value, fsImpl = fs) {
  const temporary = temporaryFor(file);
  try {
    fsImpl.writeFileSync(temporary, JSON.stringify(value), { flag: 'wx', encoding: 'utf8' });
    flushFile(temporary, fsImpl);
    try { fsImpl.linkSync(temporary, file); }
    catch (error) {
      if (error.code === 'EEXIST' || !['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV'].includes(error.code)) throw error;
      // Volumes without hard links: exclusive write, then flush.
      fsImpl.writeFileSync(file, JSON.stringify(value), { flag: 'wx', encoding: 'utf8' });
      flushFile(file, fsImpl);
    }
    flushDirectory(path.dirname(file), fsImpl);
  } finally {
    try { fsImpl.unlinkSync(temporary); } catch (_) { /* best effort */ }
  }
}

function readJson(file, fsImpl = fs) {
  try { return JSON.parse(fsImpl.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

function removeFile(file, fsImpl = fs) {
  try { fsImpl.unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

module.exports = { writeJsonDurable, writeBytesDurable, createJsonDurable, readJson, removeFile, flushDirectory };
