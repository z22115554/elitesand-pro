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
  const text = await readText(response, 'text/html');
  return text ? parsePage(text) : [];
}

async function readText(response, type) {
  if (!response.ok || !response.headers.get('content-type')?.startsWith(type)
      || Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    if (response.status === 429) {
      throw Object.assign(new Error('YouTube 暫時限制請求，請稍後再試'), { code: 'YOUTUBE_RATE_LIMITED' });
    }
    return '';
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return '';
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size).toString('utf8');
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

// Use the same Songs filter as yt-dlp's Music search. This is an anonymous
// catalogue lookup, not a player request. Never obtain links, cookies or keys.
const SONGS_FILTER = 'EgWKAQIIAWoKEAoQAxAEEAkQBQ==';

function songCards(data, count, query) {
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs;
  const sections = tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
  const shelf = sections?.length === 1 && sections[0]?.musicShelfRenderer;
  if (label(shelf?.title) !== 'Songs' || !Array.isArray(shelf.contents)) return [];
  const cards = [];
  // Only move an exact full artist + title match from Music's audio tracks.
  // Keep qualifiers like Live, cover and remix. A partial or ambiguous query
  // should retain Music's ranking. Never remove an alternative recording.
  const key = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const wanted = key(query);
  const exact = [];
  for (const row of shelf.contents.slice(0, count)) {
    const item = row?.musicResponsiveListItemRenderer;
    const column = index => item?.flexColumns?.[index]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs;
    const titles = column(0), details = column(1);
    if (!Array.isArray(titles) || titles.length !== 1 || !Array.isArray(details)) return [];
    const watch = titles[0]?.navigationEndpoint?.watchEndpoint;
    const play = item.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint;
    const kind = ep => ep?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType;
    const id = watch?.videoId, type = kind(watch);
    // Songs can include an official MV. Keep Music's own ordering and expose
    // duration and artist while full metadata is pending. Reject mixed shelves.
    if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id) || id !== play?.videoId
      || id !== item.playlistItemData?.videoId || type !== kind(play)
      || (type !== 'MUSIC_VIDEO_TYPE_ATV' && type !== 'MUSIC_VIDEO_TYPE_OMV')) return [];
    const title = titles[0].text?.trim();
    const end = details.findIndex(x => x?.text?.trim() === '•');
    const channel = end > 0 && details.slice(0, end).map(x => x.text).join('').trim();
    const time = details.at(-1)?.text?.trim();
    if (!title || !channel || !/^\d{1,4}(:[0-5]\d){1,2}$/.test(time)) return [];
    const duration = time.split(':').reduce((n, v) => n * 60 + Number(v), 0);
    if (!duration) return [];
    if (type === 'MUSIC_VIDEO_TYPE_ATV') {
      const artist = key(channel), name = key(title);
      if (artist && name && (wanted === artist + ' ' + name || wanted === name + ' ' + artist)) {
        exact.push(cards.length);
      }
    }
    cards.push({ id, title, channel, duration });
  }
  if (exact.length === 1 && exact[0] > 0) cards.unshift(...cards.splice(exact[0], 1));
  return cards;
}

async function publicSongs(query, count, signal) {
  const deadline = AbortSignal.timeout(PAGE_TIMEOUT_MS);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  try {
    const response = await fetch('https://music.youtube.com/youtubei/v1/search?alt=json', {
      method: 'POST', redirect: 'error', credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query, params: SONGS_FILTER,
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.' + stamp + '.01.00', hl: 'en' } },
      }),
    });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      throw Object.assign(new Error('YouTube Music 搜尋服務暫時無法使用'), { code: 'YOUTUBE_SEARCH_FAILED' });
    }
    const body = await readText(response, 'application/json');
    return body ? songCards(JSON.parse(body), count, query) : [];
  } catch (error) {
    if (error?.code === 'YOUTUBE_RATE_LIMITED' || error?.code === 'YOUTUBE_SEARCH_FAILED') throw error;
    return []; // unfamiliar response / timeout → use the existing extractor
  }
}

module.exports = { publicResults, publicSongs, clearPublicResults: () => pages.clear() };
