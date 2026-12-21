'use strict';

const { AudioProcessor, log, requesterKey, crypto } = require('./shared');

const MAX_LOOKUPS = 12;
const MAX_PER_VIEWER = 2;
const TOTAL_TIMEOUT_MS = 25000;
const PROGRESS_AFTER_MS = 300;
const MUSIC_GRACE_MS = 250;
const fold = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

function candidates(rows) {
  return rows.filter(row => row?.title && /^[A-Za-z0-9_-]{6,18}$/.test(row.videoId || '')
    && !row.metadataPending && !row.unavailable && !row.isShort && !row.isCompilation);
}

// Only an exact title can stop other sources early. Keep the original ranking
// for ambiguous searches and give Music a short chance to supply a better hit.
async function lookupName(query, work) {
  const early = new AbortController();
  const signal = work ? AbortSignal.any([early.signal, work.signal]) : early.signal;
  const needle = fold(query);
  const exactMatch = row => {
    const title = fold(row.title);
    const artist = fold(row.channel).replace(/ - topic$/, '');
    return title === needle || (artist && (artist + ' ' + title === needle || title + ' ' + artist === needle));
  };
  const matches = row => exactMatch(row) || fold(row.title).includes(needle);
  let selected, grace, fallback;
  try {
    const result = await AudioProcessor.searchYouTube(query, {
      limit: 5, includeMusic: true, timeoutMs: 8000, priority: 'request-search', signal,
      onStarted: () => work?.started('search'),
      onUpdate({ results }) {
        if (signal.aborted) return;
        const exact = candidates(results).filter(exactMatch);
        fallback = exact[0];
        const official = exact.find(row => row.source === 'youtube-music');
        if (official) {
          selected = official;
          early.abort();
        } else if (fallback && !grace) {
          grace = setTimeout(() => {
            grace = null;
            if (!fallback || signal.aborted) return;
            selected = fallback;
            early.abort();
          }, MUSIC_GRACE_MS);
        }
      },
    });
    const rows = candidates(result.results);
    const music = rows.filter(row => row.source === 'youtube-music');
    const choice = music.find(matches) || music[0] || rows.find(matches) || rows[0];
    if (!choice && result.partial) throw new Error('YouTube 搜尋未完成');
    return choice || null;
  } catch (error) {
    if (selected && early.signal.aborted && !work?.signal.aborted) return selected;
    throw error;
  } finally {
    clearTimeout(grace);
  }
}

// The actual FIFO lives in AudioProcessor. Bound outstanding work before it
// enters that queue, independently of the streamer's pending approval limit.
function beginLookup(service, { event, requestId, source, byName }) {
  const owner = requesterKey(event);
  const jobs = service.requestLookups;
  if (jobs.size >= MAX_LOOKUPS || (owner && [...jobs.values()].filter(job => job.owner === owner).length >= MAX_PER_VIEWER)) return null;
  const controller = new AbortController();
  const channel = service.auth?.userId;
  const start = Date.now();
  const trace = crypto.randomBytes(5).toString('hex');
  const metrics = { trace, channelPoints: source === 'channel-points', byName, ahead: jobs.size };
  const timeout = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS);
  const current = () => !service.closed && service.auth?.userId === channel;
  const progress = setTimeout(() => {
    const key = source === 'chat' ? 'received' : 'rewardReceived';
    if (!current() || controller.signal.aborted || !service.requestSettings.enabled || !service.replySettings.replies[key]?.enabled) return;
    if (!service.replySettings.enabled || !service.replySettings.replies.requestProcessing?.enabled) return;
    metrics.progressMs = Date.now() - start;
    void service.sendConfiguredReply(event, 'requestProcessing', {}, () => current() && jobs.get(requestId) === job).catch(() => log.warn('Twitch 點歌查詢提示未送出'));
  }, PROGRESS_AFTER_MS);
  const job = {
    owner, controller, current, signal: controller.signal, metrics, start, trace,
    started(stage) { metrics[stage + 'QueueMs'] = Date.now() - (metrics.searchMs || 0) - start; },
    finish(outcome = 'stopped') {
      if (jobs.get(requestId) !== job) return;
      clearTimeout(timeout);
      clearTimeout(progress);
      jobs.delete(requestId);
      metrics.outcome = controller.signal.aborted && current() ? 'timeout' : outcome;
      log.perf('twitch-request-lookup', Date.now() - start, metrics);
    },
  };
  jobs.set(requestId, job);
  return job;
}

module.exports = { beginLookup, lookupName };
