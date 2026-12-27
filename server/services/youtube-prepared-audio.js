'use strict';

// Only the original, in-process inspection object can redeem a prepared
// format. Neither the API response nor the library ever contains this data.
const prepared = new WeakMap();
const TTL_MS = 60_000;

function prepareAudio(info, data) {
  if (!/^[\w-]{11}$/.test(info.id) || info.id !== data.id || data.extractor !== 'youtube'
      || data.availability !== 'public' || data.is_live || !['not_live', 'was_live'].includes(data.live_status)
      || !(Number.isFinite(info.duration) && info.duration > 0) || data.has_drm || data.cookies
      || !/^\d{1,6}(?:-[\w-]{1,32})?$/.test(data.format_id) || data.protocol !== 'https' || data.vcodec !== 'none'
      || !data.acodec || data.acodec === 'none' || !['webm', 'm4a'].includes(data.ext)
      || typeof data.url !== 'string' || data.url.length > 8192) return;
  let media;
  try { media = new URL(data.url); } catch { return; }
  if (media.protocol !== 'https:' || !media.hostname.endsWith('.googlevideo.com')
      || media.username || media.password || media.port || media.pathname !== '/videoplayback') return;

  // Keep only yt-dlp's chosen bestaudio format. No webpage_url (implicit
  // re-extraction would skip our retry policy), extra URLs or account headers.
  const format = {};
  for (const key of ['url', 'format_id', 'protocol', 'ext', 'container', 'acodec',
    'vcodec', 'abr', 'asr', 'tbr', 'audio_channels', 'filesize']) format[key] = data[key];
  const size = data.downloader_options?.http_chunk_size;
  if (Number.isSafeInteger(size) && size > 0) format.downloader_options = { http_chunk_size: size };
  const agent = data.http_headers?.['User-Agent'];
  if (typeof agent === 'string' && !/[\r\n]/.test(agent)) format.http_headers = { 'User-Agent': agent };
  const payload = JSON.stringify({
    _type: 'video', extractor: 'youtube', extractor_key: 'Youtube',
    id: info.id, title: info.title, duration: info.duration, formats: [format],
  });
  if (payload.length > 16384) return;
  const timer = setTimeout(() => prepared.delete(info), TTL_MS);
  timer.unref();
  prepared.set(info, { id: info.id, expiresAt: Date.now() + TTL_MS, payload, timer });
}

function takeAudio(info, id) {
  const value = prepared.get(info);
  if (!value) return null;
  clearTimeout(value.timer);
  prepared.delete(info);
  return value.id === id && value.expiresAt > Date.now() ? value.payload : null;
}

module.exports = { prepareAudio, takeAudio };
