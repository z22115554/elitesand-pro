'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { safeRemove } = require('./safe-remove');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CARD_ID = /^[a-f0-9-]{36}$/;
const PNG_HEADER = Buffer.from('89504e470d0a1a0a', 'hex');

function pngBytes(value, maxBytes, width, height) {
  if (typeof value !== 'string' || !value.startsWith('data:image/png;base64,') || value.length > maxBytes * 1.34 + 24) {
    throw new Error('INVALID_PNG');
  }
  const bytes = Buffer.from(value.slice(22), 'base64');
  if (bytes.length < 33 || bytes.length > maxBytes || !bytes.subarray(0, 8).equals(PNG_HEADER)
      || bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) {
    throw new Error('INVALID_PNG');
  }
  return bytes;
}

function childDirectory(parent, name) {
  const dir = path.join(parent, name);
  try { fs.mkdirSync(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(dir) !== dir) throw new Error('INVALID_DIRECTORY');
  return dir;
}

function defaultExportDirectory(directory, date) {
  if (typeof date !== 'string' || !DATE.test(date)) throw new Error('INVALID_DATE');
  fs.mkdirSync(directory, { recursive: true });
  return childDirectory(childDirectory(fs.realpathSync(directory), 'christmas-cards'), date);
}

function atomicWrite(file, bytes) {
  const temporary = path.join(path.dirname(file), `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    safeRemove(temporary);
  }
}

function exportCard(directory, { date, id, png }) {
  if (typeof date !== 'string' || !DATE.test(date) || typeof id !== 'string' || !CARD_ID.test(id)) throw new Error('INVALID_CARD');
  const file = path.join(directory, `christmas-card-${date}-${id}.png`);
  atomicWrite(file, pngBytes(png, 5 * 1024 * 1024, 1200, 1600));
  return file;
}

module.exports = { CARD_ID, atomicWrite, childDirectory, pngBytes, defaultExportDirectory, exportCard };
