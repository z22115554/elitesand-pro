const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validTrackId } = require('./practice-guide-service');
const { decodeMono, SAMPLE_RATE, MAX_SECONDS } = require('./beat-analysis');
const { analyzeKeyCooperatively } = require('./song-key-analysis');

const SCHEMA_VERSION = 1;
// 調性判定、取樣率或頻帶權重改動時升版，避免沿用舊結果。
const ALGORITHM_VERSION = 5;
const SHA256 = /^[a-f0-9]{64}$/;
const MAX_CACHE_BYTES = 4096;

function isInside(root, filename) {
  const relative = path.relative(root, filename);
  return !!relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function isKey(key) {
  return key && Number.isInteger(key.tonicPc) && key.tonicPc >= 0 && key.tonicPc <= 11
    && (key.mode === 'major' || key.mode === 'minor');
}

function validResult(result) {
  if (!isKey(result) || !['high', 'low', 'none'].includes(result.confidence)
    || typeof result.relativeAmbiguous !== 'boolean' || typeof result.modulation !== 'boolean'
    || !Number.isFinite(result.tuningCents) || Math.abs(result.tuningCents) > 50
    || !Number.isFinite(result.analyzedSeconds) || result.analyzedSeconds < 0 || result.analyzedSeconds > MAX_SECONDS
    || !Array.isArray(result.alternatives)) return false;
  const candidates = result.alternatives;
  if (result.confidence === 'none') return candidates.length === 0 && !result.relativeAmbiguous && !result.modulation;
  if (result.confidence === 'high' && (result.relativeAmbiguous || result.modulation)) return false;
  return result.analyzedSeconds >= 2 && candidates.length === 3 && candidates.every((key, i) => isKey(key)
    && Number.isFinite(key.score) && Math.abs(key.score) <= 1
    && (!i || key.score <= candidates[i - 1].score))
    && candidates[0].tonicPc === result.tonicPc && candidates[0].mode === result.mode
    && new Set(candidates.map((key) => key.tonicPc + key.mode)).size === 3;
}

function readJson(filename) {
  let fd;
  try {
    fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_CACHE_BYTES) return null;
    const buffer = Buffer.alloc(MAX_CACHE_BYTES + 1);
    const length = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (length !== stat.size) return null;
    return JSON.parse(buffer.toString('utf8', 0, length));
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

async function hashAudio(filename) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}

async function writeJson(filename, value, checkSource) {
  const temporary = `${filename}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.promises.mkdir(path.dirname(filename), { recursive: true });
    await fs.promises.writeFile(temporary, JSON.stringify(value), { flag: 'wx' });
    checkSource();
    fs.renameSync(temporary, filename);
  } finally {
    await fs.promises.unlink(temporary).catch(() => {});
  }
}

function failed(code) {
  return { status: 'failed', code };
}

function createSongKeyService({
  dataDir,
  downloadsDir,
  getTrack = (trackId) => require('./library-store').peekEntry(trackId),
  runQueued,
  getFfmpegPath = () => require('./ffmpeg-provider').getFfmpegPath(),
  decode = decodeMono,
  analyze = analyzeKeyCooperatively,
  onUpdate = () => {},
  log,
}) {
  const root = path.resolve(downloadsDir);
  const cacheDir = path.join(dataDir, 'song-keys');
  const hashMemo = new Map();
  const failures = new Map();
  const inflight = new Map();
  let draining = false;
  let upcomingPlayback = null;
  let takeOldestNext = false;

  function sourceFor(trackId) {
    if (!validTrackId(trackId)) return failed('INVALID_TRACK_ID');
    const track = getTrack(trackId);
    if (!track) return failed('TRACK_NOT_FOUND');
    const filename = track.filename;
    if (!filename || typeof filename !== 'string' || filename !== path.basename(filename) || /[\\/:\x00]/.test(filename)) {
      return failed('INVALID_AUDIO_PATH');
    }
    const sourcePath = path.resolve(root, filename);
    if (!isInside(root, sourcePath)) return failed('INVALID_AUDIO_PATH');
    try {
      const stat = fs.lstatSync(sourcePath);
      const realRoot = fs.realpathSync(root);
      const realFile = fs.realpathSync(sourcePath);
      if (!stat.isFile() || !isInside(realRoot, realFile)) return failed('INVALID_AUDIO_PATH');
      const { size, mtimeMs } = stat;
      const stamp = [stat.dev, stat.ino, size, mtimeMs, stat.ctimeMs].join(':');
      return { filename: realFile, stamp, size, mtimeMs };
    } catch (_) {
      return failed('AUDIO_MISSING');
    }
  }

  const jobKey = (source) => JSON.stringify([source.filename, source.stamp]);
  // 路徑索引只保存指紋與內容雜湊，讓重啟後的同步查詢也能直接讀快取。
  const indexFor = (source) => path.join(cacheDir, 'sources',
    crypto.createHash('sha256').update(source.filename).digest('hex') + '.json');
  const cacheFor = (sha) => path.join(cacheDir, `${sha}-v${ALGORITHM_VERSION}.json`);

  function knownHash(source) {
    const memo = hashMemo.get(source.filename) || readJson(indexFor(source));
    if (memo?.stamp !== source.stamp || typeof memo.sourceSha256 !== 'string' || !SHA256.test(memo.sourceSha256)) return null;
    hashMemo.set(source.filename, memo);
    return memo.sourceSha256;
  }

  function cachedResult(source, sha = knownHash(source)) {
    if (!sha) return null;
    const cached = readJson(cacheFor(sha));
    if (!cached || cached.schemaVersion !== SCHEMA_VERSION || cached.algorithmVersion !== ALGORITHM_VERSION
      || cached.sourceSha256 !== sha || cached.size !== source.size || !Number.isFinite(cached.mtimeMs)
      || typeof cached.createdAt !== 'string' || !Number.isFinite(Date.parse(cached.createdAt))
      || new Date(cached.createdAt).toISOString() !== cached.createdAt
      || !validResult(cached.result)) return null;
    // 同一份內容可能經過複製而有不同 mtime，雜湊已確認內容一致。
    return cached.result;
  }

  function getCached(trackId) {
    const source = sourceFor(trackId);
    if (source.status) return source;
    const key = jobKey(source);
    const job = inflight.get(key);
    if (job) return { status: job.status };
    const result = cachedResult(source);
    if (result) return { status: 'ready', result };
    const failure = failures.get(source.filename);
    return failure?.stamp === source.stamp ? failure.state : { status: 'not_analyzed' };
  }

  async function processJob(job, source, key) {
    const sourceMatches = (trackId) => {
      const current = sourceFor(trackId);
      return !current.status && jobKey(current) === key;
    };
    function checkSource() {
      if ([...job.tracks.keys()].some(sourceMatches)) return;
      throw Object.assign(new Error('分析期間原始音檔已變更'), { code: 'SOURCE_CHANGED' });
    }

    job.status = 'processing';
    let state;
    try {
      checkSource();
      const sourceSha256 = knownHash(source) || await hashAudio(source.filename);
      checkSource();
      const memo = { stamp: source.stamp, sourceSha256 };
      hashMemo.set(source.filename, memo);
      let result = cachedResult(source, sourceSha256);
      if (!result) {
        const mono = await runQueued(async () => {
          checkSource();
          const bin = getFfmpegPath();
          if (!bin) throw Object.assign(new Error('找不到 FFmpeg'), { code: 'FFMPEG_MISSING' });
          try {
            return await decode(source.filename, bin, { reportSpawnError: true });
          } catch (err) {
            if (!['ENOENT', 'EACCES', 'ENOEXEC', 'EPERM'].includes(err.code)) throw err;
            throw Object.assign(new Error(err.message), { code: 'FFMPEG_MISSING' });
          }
        });
        checkSource();
        if (!mono || mono.length > MAX_SECONDS * SAMPLE_RATE) throw new Error('原始音檔解碼失敗或超過 20 分鐘');
        result = await analyze(mono, SAMPLE_RATE);
        if (!validResult(result)) throw new Error('調性分析結果無效');
        await writeJson(cacheFor(sourceSha256), {
          schemaVersion: SCHEMA_VERSION, algorithmVersion: ALGORITHM_VERSION, sourceSha256,
          size: source.size, mtimeMs: source.mtimeMs, result, createdAt: new Date().toISOString(),
        }, checkSource);
      }
      await writeJson(indexFor(source), memo, checkSource);
      checkSource();
      failures.delete(source.filename);
      state = { status: 'ready', result };
    } catch (err) {
      const code = ['FFMPEG_MISSING', 'SOURCE_CHANGED'].includes(err.code) ? err.code : 'ANALYSIS_FAILED';
      state = failed(code);
      failures.set(source.filename, { stamp: source.stamp, state });
      log?.warn(`歌曲調性分析失敗 (${code}): ${err.message}`);
    }

    inflight.delete(key);
    for (const [trackId, notifyFailure] of job.tracks) {
      if (state.status === 'ready' && !sourceMatches(trackId)) continue;
      if (state.status === 'failed' && !notifyFailure) continue;
      try {
        const update = { trackId, status: state.status, result: state.result || null };
        // Only expose the actionable component code, never decoder paths or errors.
        if (state.code === 'FFMPEG_MISSING') update.code = state.code;
        onUpdate(update);
      } catch (err) {
        log?.warn(`歌曲調性通知失敗: ${err.message}`);
      }
    }
  }

  function selectQueuedJob() {
    const oldest = inflight.values().next().value;
    if (!oldest) { takeOldestNext = false; return null; }
    if (takeOldestNext) { takeOldestNext = false; return oldest; }
    if (upcomingPlayback && !upcomingPlayback.stillCurrent()) upcomingPlayback = null;
    const preferred = upcomingPlayback && inflight.get(upcomingPlayback.key);
    if (!preferred || preferred === oldest) return oldest;
    // 只可超過自動背景工作；前方有明確分析（需要失敗通知）的工作就維持 FIFO。
    for (const job of inflight.values()) {
      if (job === preferred) {
        takeOldestNext = true; // 不讓持續換歌一直擋住較早的工作。
        return preferred;
      }
      if (job.wantsFailureNotice) break;
    }
    return oldest;
  }

  function startDrain() {
    if (draining) return;
    draining = true;
    const resume = () => {
      const job = selectQueuedJob();
      if (!job) { draining = false; return; }
      if (upcomingPlayback?.key === job.key) upcomingPlayback = null;
      processJob(job, job.source, job.key).then(resume, (error) => {
        if (inflight.get(job.key) === job) inflight.delete(job.key);
        log?.warn(`歌曲調性工作未能完成：${error.message}`);
        resume();
      });
    };
    queueMicrotask(resume);
  }

  function ensure(trackId, { notifyFailure = true, stillCurrent } = {}) {
    const source = sourceFor(trackId);
    if (source.status) return source;
    const key = jobKey(source);
    const current = inflight.get(key);
    const prefer = typeof stillCurrent === 'function' && stillCurrent();
    if (prefer) upcomingPlayback = null;
    if (current) {
      if (prefer && current.status === 'queued') upcomingPlayback = { key, stillCurrent };
      current.tracks.set(trackId, notifyFailure || current.tracks.get(trackId));
      current.wantsFailureNotice ||= notifyFailure;
      return { status: current.status };
    }
    const result = cachedResult(source);
    if (result) return { status: 'ready', result };
    const job = { status: 'queued', key, source, wantsFailureNotice: notifyFailure, tracks: new Map([[trackId, notifyFailure]]) };
    inflight.set(key, job);
    if (prefer) upcomingPlayback = { key, stillCurrent };
    startDrain();
    return { status: 'queued' };
  }

  return { getCached, ensure };
}

module.exports = { createSongKeyService, ALGORITHM_VERSION, validTrackId };
