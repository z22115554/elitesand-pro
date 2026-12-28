const fs = require('fs');
const path = require('path');
const { redactDiagnosticText, redactValue } = require('./redaction');
const { logsDir: LOG_DIR } = require('./app-paths');

const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
};

const MAX_LOG_SIZE = 50 * 1024 * 1024;
const MAX_LOG_FILES = 30;

let currentLogLevel = LOG_LEVELS.INFO;
let logStream = null;
let currentLogDate = '';
let fileLoggingDisabled = false;
const openLogStreams = new Set();
let lastRotationTimestamp = 0;
// 目前這條串流已經寫了多少 bytes：輪替判斷改成「寫入當下即時檢查」，不能只在開新
// 串流那一刻檢查一次——同一天內持續寫入（例如失控迴圈）原本完全不會被這個上限攔住，
// 2026-08-04 就是這樣一路寫到 80GB 才把 C 槽灌滿。
let currentStreamBytes = 0;

function writeConsole(write, ...args) {
  try { write(...args); } catch (_) { /* A detached terminal can no longer receive logs. */ }
}

function ensureLogDir() {
  if (fileLoggingDisabled) return false;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    return true;
  } catch (err) {
    fileLoggingDisabled = true;
    writeConsole(console.error, '[Logger] log directory unavailable, console logging only:', err.message);
    return false;
  }
}

function getDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTimestamp() {
  return new Date().toISOString().replace('T', ' ').replace('Z', '');
}

function formatMessage(level, moduleName, message, extra) {
  let line = `[${getTimestamp()}] [${level}] [${moduleName}] ${redactDiagnosticText(message)}`;

  if (extra !== undefined && extra !== null) {
    if (extra instanceof Error) {
      line += `\n  Stack: ${redactDiagnosticText(extra.stack || extra.message)}`;
    } else if (typeof extra === 'object') {
      try {
        line += `\n  Data: ${JSON.stringify(redactValue(extra))}`;
      } catch (err) {
        line += '\n  Data: [unserializable]';
      }
    } else {
      line += `\n  Extra: ${redactDiagnosticText(extra)}`;
    }
  }

  return line;
}

function pruneOldLogFiles() {
  try {
    const files = fs.readdirSync(LOG_DIR)
      .filter((f) => f.startsWith('elitesand-pro-') && f.endsWith('.log'))
      .sort()
      .reverse();

    for (const f of files.slice(MAX_LOG_FILES)) {
      try { fs.unlinkSync(path.join(LOG_DIR, f)); } catch (err) { /* ignore */ }
    }
  } catch (err) {
    // Best-effort only.
  }
}

function closeCurrentStream() {
  const stream = logStream;
  logStream = null;
  currentStreamBytes = 0;
  if (stream) stream.end();
}

function rotateLogFile(logFile) {
  try {
    const base = logFile.slice(0, -'.log'.length);
    let timestamp = Math.max(Date.now(), lastRotationTimestamp + 1);
    let backupFile = base + '.' + timestamp + '.log';
    while (fs.existsSync(backupFile)) {
      timestamp += 1;
      backupFile = base + '.' + timestamp + '.log';
    }
    fs.renameSync(logFile, backupFile);
    lastRotationTimestamp = timestamp;
    writeConsole(console.log, '[Logger] rotated log: ' + path.basename(backupFile));
    return true;
  } catch (_) {
    return false;
  }
}

function disableFileLogging(err) {
  fileLoggingDisabled = true;
  if (logStream) {
    try { logStream.destroy(); } catch (_) { /* Best effort. */ }
    logStream = null;
  }
  if (err) writeConsole(console.error, '[Logger] log file unavailable, console logging only:', err.message || err);
}

function currentLogFile(date) {
  return path.join(LOG_DIR, 'elitesand-pro-' + date + '.log');
}

function getLogStream() {
  if (fileLoggingDisabled) return null;

  const today = getDateString();
  if (today === currentLogDate && logStream) return logStream;
  if (!ensureLogDir()) return null;

  let fd;
  try {
    closeCurrentStream();
    const logFile = currentLogFile(today);
    let priorBytes = fs.statSync(logFile, { throwIfNoEntry: false })?.size ?? 0;
    if (priorBytes >= MAX_LOG_SIZE && rotateLogFile(logFile)) priorBytes = 0;
    // Acquire the file before queuing writes so immediate rotation always has
    // a directory entry. The stream still writes and flushes asynchronously.
    fd = fs.openSync(logFile, 'a');
    const stream = fs.createWriteStream(logFile, { fd, encoding: 'utf8' });
    fd = undefined; // The stream now owns the descriptor.
    stream.on('error', (error) => {
      // A rotated stream can still be draining after the next file opens.
      if (logStream === stream) disableFileLogging(error);
      else writeConsole(console.error, '[Logger] previous log stream failed to flush');
    });
    openLogStreams.add(stream);
    stream.once('close', () => openLogStreams.delete(stream));
    logStream = stream;
    currentLogDate = today;
    const divider = '='.repeat(60);
    const header = '\n' + divider + '\n  Elitesand Pro log - ' + today +
      '\n  Started: ' + getTimestamp() + '\n' + divider + '\n\n';
    stream.write(header);
    currentStreamBytes = priorBytes + Buffer.byteLength(header);
    pruneOldLogFiles();
  } catch (err) {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (_) { /* Best effort. */ }
    }
    disableFileLogging(err);
  }
  return logStream;
}

function writeLog(level, levelName, moduleName, message, extra) {
  if (level < currentLogLevel) return;

  const formatted = formatMessage(levelName, moduleName, message, extra);
  const consoleFn = level >= LOG_LEVELS.ERROR ? console.error
    : level >= LOG_LEVELS.WARN ? console.warn
    : console.log;
  // 曾經在正式環境把 80GB 空間吃光：stdout/stderr 管道斷掉時（父行程/終端機已關閉，
  // 子行程還活著）console.error 本身會丟出 EPIPE，若不包住，這個丟出會被 server/index.js
  // 的 uncaughtException 安全網接到、再呼叫這裡想記錄它、又再丟一次 EPIPE——無限迴圈，
  // 每一輪都把完整 stack trace 寫進 log，全速跑到硬碟見底。這裡吞掉寫入失敗就好，
  // 檔案那邊的寫入已經有獨立的 try/catch（見下方 stream.write），沒有理由 console 這邊沒有。
  writeConsole(consoleFn, formatted);

  const stream = getLogStream();
  if (stream && stream.writable) {
    try {
      const line = formatted + '\n';
      stream.write(line);
      currentStreamBytes += Buffer.byteLength(line);
      // 即時檢查，不等下一次開新串流才輪替——見檔案開頭的說明，這是這次 80GB
      // 事故的第二個破口（原本只在開新串流那一刻檢查一次，同一天內完全不會再重算）。
      if (currentStreamBytes > MAX_LOG_SIZE) {
        closeCurrentStream();
        rotateLogFile(currentLogFile(currentLogDate));
        pruneOldLogFiles();
      }
    } catch (err) {
      disableFileLogging(err);
    }
  }
}

function createLogger(moduleName) {
  return {
    info(message, extra) {
      writeLog(LOG_LEVELS.INFO, 'INFO', moduleName, message, extra);
    },
    warn(message, extra) {
      writeLog(LOG_LEVELS.WARN, 'WARN', moduleName, message, extra);
    },
    error(message, extra) {
      writeLog(LOG_LEVELS.ERROR, 'ERROR', moduleName, message, extra);
    },
    debug(message, extra) {
      writeLog(LOG_LEVELS.DEBUG, 'DEBUG', moduleName, message, extra);
    },
    request(method, url, statusCode, durationMs, extra) {
      const msg = `${method} ${url} -> ${statusCode} (${durationMs}ms)`;
      const level = statusCode >= 500 ? 'ERROR' : statusCode >= 400 ? 'WARN' : 'INFO';
      writeLog(LOG_LEVELS[level] || LOG_LEVELS.INFO, level, 'API', msg, extra);
    },
    socket(event, socketId, data) {
      writeLog(LOG_LEVELS.DEBUG, 'DEBUG', 'Socket', `Socket[${socketId}] ${event}`, data);
    },
    perf(operation, durationMs, extra) {
      writeLog(LOG_LEVELS.INFO, 'INFO', 'Perf', `PERF ${operation}: ${durationMs.toFixed(1)}ms`, extra);
    },
  };
}

async function shutdown() {
  writeLog(LOG_LEVELS.INFO, 'INFO', 'Logger', 'Logger shutting down');
  const flushed = [...openLogStreams].map(stream => new Promise(resolve => stream.once('close', resolve)));
  closeCurrentStream();
  await Promise.all(flushed);
}

// 只保留「logger 自身資源」的收尾（關閉檔案串流）。
// uncaughtException / unhandledRejection 等 process 級 handler 屬於應用層決策，
// 定義在 server/index.js 進入點，不藏在這個工具模組裡。
require('./exit-hooks').onExit(() => {
  if (logStream) {
    try { logStream.end(); } catch (err) { /* ignore */ }
  }
});

module.exports = {
  createLogger,
  shutdown,
  LOG_LEVELS,
  LOG_DIR,
};
