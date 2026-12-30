'use strict';

// 只允許一段 VP8 影格。EXIF、ICC、XMP、動畫及檔尾均不可夾帶。
// 和中繼採同一規格。三張圖加上文字與 JSON 都在 Express 既有 2 MiB 之內。
const MAX_IMAGE_BYTES = 360 * 1024;
function validWebp(data) {
  if (typeof data !== 'string' || !data || data.length > MAX_IMAGE_BYTES * 4 / 3) return false;
  const file = Buffer.from(data, 'base64');
  if (file.length < 32 || file.toString('base64') !== data) return false;
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 16) !== 'WEBPVP8 ') return false;
  const size = file.readUInt32LE(16);
  if (file.readUInt32LE(4) !== file.length - 8 || size + (size % 2) !== file.length - 20) return false;
  if ((size % 2 && file[file.length - 1] !== 0) || (file[20] & 1) || file.readUIntBE(23, 3) !== 0x9d012a) return false;
  const width = file.readUInt16LE(26), height = file.readUInt16LE(28);
  return width > 0 && width <= 1920 && height > 0 && height <= 1920;
}

function validScreenshots(items) {
  return Array.isArray(items) && items.length > 0 && items.length <= 3 && items.every(validWebp);
}

module.exports = { validScreenshots };
