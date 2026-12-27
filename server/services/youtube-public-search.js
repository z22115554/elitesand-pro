'use strict';

// Anonymous desktop search only. Read the video cards already present in
// the public results page. Never evaluate scripts or follow links from it.
const MAX_BYTES = 3 * 1024 * 1024;
const PAGE_TIMEOUT_MS = 1200;
const pages = new Map();

function label(value) {
  return String(value?.simpleText || (Array.isArray(value?.runs)
    ? value.runs.map(run => run?.text || '').join('') : '')).trim();
}

function parsePage(html) {
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start < 0) return [];
  const end = html.indexOf('</script>', start);
  if (end < 0) return [];
  const data = JSON.parse(html.slice(start + marker.length, end).trim().replace(/;$/, ''));
  const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;
  const entries = [], seen = new Set();
  for (const section of sections || []) {
    for (const item of section?.itemSectionRenderer?.contents || []) {
      const video = item?.videoRenderer;
      if (!video) continue;
      const id = video.videoId;
      const title = label(video.title);
      const channel = label(video.ownerText) || label(video.longBylineText);
      if (!/^[\w-]{11}$/.test(id) || !title || !channel) return [];
      if (seen.has(id)) continue;
      const badge = video.thumbnailOverlays?.find(o => o?.thumbnailOverlayTimeStatusRenderer)?.thumbnailOverlayTimeStatusRenderer;
      const live = video.upcomingEventData || badge?.style === 'UPCOMING' ? 'is_upcoming'
        : badge?.style === 'LIVE' || video.badges?.some(b => b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW') ? 'is_live' : null;
      const time = label(video.lengthText) || label(badge?.text);
      if (!live && !/^\d{1,4}(:[0-5]\d){1,2}$/.test(time)) return [];
      const views = label(video.viewCountText).match(/^([\d,]+) views?$/i);
      const image = video.thumbnail?.thumbnails?.[0]?.url;
      entries.push({
        id, title: title.slice(0, 300), channel: channel.slice(0, 200),
        duration: live ? 0 : time.split(':').reduce((sum, unit) => sum * 60 + Number(unit), 0),
        live_status: live, view_count: views ? Number(views[1].replace(/,/g, '')) : undefined,
        thumbnail: typeof image === 'string' && /^https:\/\/i\.ytimg\.com\//.test(image) ? image.slice(0, 2048) : '',
        url: badge?.style === 'SHORTS' || video.navigationEndpoint?.reelWatchEndpoint ? '/shorts/' + id : '',
      });
      seen.add(id);
      if (entries.length === 50) return entries;
    }
  }
  return entries;
}

async function fetchPage(query, signal) {
  const deadline = AbortSignal.timeout(PAGE_TIMEOUT_MS);
  // The public Videos filter excludes channels and playlists.
  const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query) + '&sp=EgIQAQ%3D%3D';
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    redirect: 'error', credentials: 'omit', headers: { 'Accept-Language': 'en-US' },
  });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')
      || Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    if (response.status === 429) {
      throw Object.assign(new Error('YouTube 暫時限制請求，請稍後再試'), { code: 'YOUTUBE_RATE_LIMITED' });
    }
    return [];
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return [];
    chunks.push(chunk);
  }
  return parsePage(Buffer.concat(chunks, size).toString('utf8'));
}

// Hold just the compact public cards so "more" can consume the remaining
// positions of the same page. On an unfamiliar layout defer to yt-dlp.
async function publicResults(query, count, offset, signal) {
  const cached = pages.get(query);
  if (cached?.expiresAt > Date.now()) return cached.entries.slice(0, count);
  pages.delete(query);
  if (offset) return [];
  const entries = await fetchPage(query, signal).catch(error => {
    if (error?.code === 'YOUTUBE_RATE_LIMITED') throw error;
    return [];
  });
  if (signal?.aborted || entries.length < count) return [];
  pages.set(query, { entries, expiresAt: Date.now() + 60000 });
  if (pages.size > 32) pages.delete(pages.keys().next().value);
  return entries.slice(0, count);
}

module.exports = { publicResults, clearPublicResults: () => pages.clear() };
