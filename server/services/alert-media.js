'use strict';

// 上傳、匯入與 OBS 素材讀取共用同一組格式。不使用原始檔名或瀏覽器回報的 MIME。
const { createHash } = require('crypto');
const { isSupportedTemplateWebm } = require('./custom-template-webm');
const MAX_FILE = 12 * 1024 * 1024;
const MAX_SIDE = 4096;
const TYPES = {
  png: 'image/png', webp: 'image/webp', gif: 'image/gif', jpg: 'image/jpeg',
  webm: 'video/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav',
  woff2: 'font/woff2', ttf: 'font/ttf',
};

function mediaType(asset) {
  const match = typeof asset === 'string' && /^[a-f0-9]{64}\.([a-z0-9]+)$/.exec(asset);
  return match && Object.hasOwn(TYPES, match[1]) ? TYPES[match[1]] : null;
}
function mediaId(bytes, ext) {
  return createHash('sha256').update(bytes).digest('hex') + '.' + ext;
}

/** 從檔頭認格式並讀長寬；不是 PNG／WebP 就回 null。 */
function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  if (buffer.readUInt32BE(0) === 0x89504e47 && buffer.readUInt32BE(4) === 0x0d0a1a0a && buffer.toString('ascii', 12, 16) === 'IHDR') {
    return { ext: '.png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { ext: '.webp', width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    if (chunk === 'VP8L' && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      return { ext: '.webp', width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
    if (chunk === 'VP8 ' && buffer.length >= 30) {
      return { ext: '.webp', width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    }
  }
  return null;
}

function jpegSize(data) {
  let i = 2;
  while (i + 9 < data.length && data[i] === 0xff) {
    while (data[i] === 0xff) i++;
    const marker = data[i++];
    if (i + 2 > data.length || marker === 0xda) break;
    const size = data.readUInt16BE(i);
    if (size < 2 || i + size > data.length) break;
    if (marker >= 0xc0 && marker <= 0xc3 && size >= 8) {
      return { ext: '.jpg', width: data.readUInt16BE(i + 5), height: data.readUInt16BE(i + 3) };
    }
    i += size;
  }
  return null;
}

function isMp3(data) {
  let offset = 0;
  if (data.toString('latin1', 0, 3) === 'ID3') {
    for (const n of data.subarray(6, 10)) {
      if (n > 127) return false;
      offset = offset * 128 + n;
    }
    offset += 10;
  }
  if (offset + 4 >= data.length) return false;
  const header = data.readUInt32BE(offset);
  return (header >>> 21) === 0x7ff && ((header >>> 19) & 3) !== 1 && ((header >>> 17) & 3) === 1
    && ((header >>> 12) & 15) !== 15 && ((header >>> 10) & 3) !== 3;
}

function sniffFormat(data) {
  if (!Buffer.isBuffer(data) || data.length < 24 || data.length > MAX_FILE) return null;
  const signature = data.toString('latin1', 0, 4);
  let image = sniffImage(data);
  if (image?.ext === '.png' && (data.readUInt32BE(8) !== 13 || data.indexOf('IDAT', 33) < 0 || data.indexOf('IEND', 41) < 0)) return null;
  if (image?.ext === '.webp' && data.readUInt32LE(4) + 8 !== data.length) return null;
  if (data.readUInt16BE(0) === 0xffd8 && data.lastIndexOf(Buffer.from([0xff, 0xd9])) > 8) image = jpegSize(data);
  if (/^GIF8[79]a$/.test(data.toString('latin1', 0, 6)) && data.indexOf(0x2c, 13) >= 0 && data.includes(0x3b, 23)) {
    image = { ext: '.gif', width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  }
  if (image) return image.width > 0 && image.width <= MAX_SIDE && image.height > 0 && image.height <= MAX_SIDE
    ? image.ext.slice(1) : null;
  if (data.readUInt32BE(0) === 0x1a45dfa3 && isSupportedTemplateWebm(data, { maxSide: MAX_SIDE })) return 'webm';
  if (signature === 'RIFF' && data.toString('latin1', 8, 12) === 'WAVE' && data.length > 44
    && data.indexOf('fmt ', 12) >= 0 && data.indexOf('data', 20) >= 0) return 'wav';
  if (signature === 'OggS' && data[4] === 0 && data[26] > 0) {
    const start = 27 + data[26];
    if (/^(?:OpusHead|\x01vorbis)/.test(data.toString('latin1', start, start + 8))) return 'ogg';
  }
  if (isMp3(data)) return 'mp3';
  if (data.length > 4 * 1024 * 1024) return null;
  if (signature === 'wOF2' && data.length > 48 && data.readUInt32BE(8) === data.length
    && data.readUInt16BE(12) && data.readUInt32BE(16) <= 32 * 1024 * 1024) return 'woff2';
  if (data.readUInt32BE(0) === 0x10000 || signature === 'true') {
    const count = data.readUInt16BE(4);
    if (!count || count > 256 || 12 + 16 * count > data.length) return null;
    for (let i = 0; i < count; i++) {
      const p = 12 + i * 16;
      if (data.readUInt32BE(p + 8) + data.readUInt32BE(p + 12) > data.length) return null;
    }
    return 'ttf';
  }
  return null;
}

module.exports = { MAX_FILE, mediaType, mediaId, sniffImage, sniffFormat };
