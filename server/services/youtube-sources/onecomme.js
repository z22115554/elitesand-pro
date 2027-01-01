'use strict';

// Public plugin API only: https://onecomme.com/docs/developer/plugin/
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { uid } = require('./onecomme-plugin');

const VERSION = 1;
const TIMEOUT = 4500;
const INTERVAL = 750;
const MAX_RESPONSE = 256 * 1024;
const random = () => crypto.randomBytes(16).toString('hex');
const fail = code => Object.assign(new Error('OneComme: ' + code), { code });

function defaultPlugins() {
  if (process.platform === 'win32') {
    const parent = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(parent, 'onecomme', 'plugins');
  }
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'onecomme', 'plugins');
  return null;
}

function checkPath(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || /^[/\\]{2}/.test(value) ||
      value.includes('\0') || value.split(/[/\\]/).includes('..') || path.resolve(value) === path.parse(value).root ||
      (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(value) || value.slice(2).includes(':')))) throw fail('conflict');
  return path.resolve(value);
}

const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function directoryExists(dir) {
  const root = path.parse(dir).root;
  let parent = root;
  for (const part of dir.slice(root.length).split(path.sep)) {
    parent = path.join(parent, part);
    const info = stat(parent);
    if (!info) return false;
    if (info.isSymbolicLink() || !info.isDirectory()) throw fail('conflict');
  }
  if (path.relative(dir, fs.realpathSync.native(dir))) throw fail('conflict');
  return true;
}

function read(file, limit) {
  const info = stat(file);
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > limit ||
      path.relative(file, fs.realpathSync.native(file))) throw fail('conflict');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (opened.ino !== info.ino || opened.dev !== info.dev || opened.size > limit || opened.nlink !== 1) throw fail('conflict');
    return fs.readFileSync(fd, 'utf8');
  } finally { fs.closeSync(fd); }
}

function credentials(file) {
  const content = read(file, 2048);
  if (content === null) return null;
  try {
    const { format, key } = JSON.parse(content);
    if (format !== VERSION || typeof key !== 'string') throw fail('conflict');
    const secret = crypto.createPrivateKey({ key: Buffer.from(key, 'base64'), type: 'pkcs8', format: 'der' });
    if (secret.asymmetricKeyType !== 'ed25519') throw fail('conflict');
    return secret;
  } catch { throw fail('conflict'); }
}

function script(key) {
  const pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  const source = fs.readFileSync(require.resolve('./onecomme-plugin'), 'utf8').replace(/\r\n/g, '\n');
  if (source.split('__ELITESAND_PUBLIC_KEY__').length !== 2) throw fail('installFailed');
  return source.replace('__ELITESAND_PUBLIC_KEY__', pub);
}

function inspect(directory, pluginsDir) {
  if (!pluginsDir || !directory) return { status: 'unsupported' };
  const root = checkPath(pluginsDir), data = checkPath(directory);
  if (!directoryExists(path.dirname(root))) return { status: 'missingApp' };
  const dir = path.join(root, 'elitesand-pro');
  const file = path.join(dir, 'plugin.js'), pair = path.join(data, 'onecomme-pair.json');
  const key = directoryExists(data) ? credentials(pair) : null;
  const info = { root, data, dir, file, pair, key };
  if (!directoryExists(dir)) return { ...info, status: 'missing' };
  // Never execute an installed file or replace a file we did not sign.
  const current = read(file, 100000);
  const match = current?.match(/^\/\/ Elitesand Pro ([a-zA-Z0-9+/]{86}==)\n/);
  if (!match || !key) throw fail('conflict');
  const code = current.slice(match[0].length);
  if (!crypto.verify(null, Buffer.from(code), crypto.createPublicKey(key), Buffer.from(match[1], 'base64'))) throw fail('conflict');
  return { ...info, current, status: code === script(key) ? 'installed' : 'outdated' };
}

function installPlugin(directory, pluginsDir) {
  const info = inspect(directory, pluginsDir);
  if (info.status === 'installed') return;
  if (!['missing', 'outdated'].includes(info.status)) throw fail(info.status);
  let { key } = info;
  if (!key) {
    if (!directoryExists(info.data)) fs.mkdirSync(info.data, { mode: 0o700 });
    if (!directoryExists(info.data)) throw fail('conflict');
    key = crypto.generateKeyPairSync('ed25519').privateKey;
    const content = { format: VERSION, key: key.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
    fs.writeFileSync(info.pair, JSON.stringify(content), { mode: 0o600, flag: 'wx' });
  }
  const code = script(key);
  const signature = crypto.sign(null, Buffer.from(code), key).toString('base64');
  const content = '// Elitesand Pro ' + signature + '\n' + code;
  if (!directoryExists(info.root)) fs.mkdirSync(info.root, { mode: 0o700 });
  if (!directoryExists(info.root)) throw fail('conflict');
  if (info.status === 'missing') {
    fs.mkdirSync(info.dir, { mode: 0o700 });
    if (!directoryExists(info.dir)) throw fail('conflict');
    fs.writeFileSync(info.file, content, { mode: 0o600, flag: 'wx' });
  } else {
    const temp = path.join(info.dir, '.' + random() + '.tmp');
    fs.writeFileSync(temp, content, { mode: 0o600, flag: 'wx' });
    try {
      if (!directoryExists(info.dir) || read(info.file, 100000) !== info.current) throw fail('conflict');
      fs.renameSync(temp, info.file);
    } finally {
      if (directoryExists(info.dir) && stat(temp)) fs.unlinkSync(temp);
    }
  }
}

function httpError(status) {
  return fail([401, 403].includes(status) ? 'auth' : status === 404 ? 'pluginOff' :
    status === 429 ? 'limited' : 'network');
}

async function reply(res) {
  if (res.status !== 200) {
    try { await res.body?.cancel(); } catch { /* closed */ }
    throw httpError(res.status);
  }
  if (!res.body?.getReader) throw fail('invalid');
  const reader = res.body.getReader();
  const pieces = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) {
        try { await reader.cancel(); } catch { /* closed */ }
        throw fail('invalid');
      }
      pieces.push(value);
    }
  } finally { reader.releaseLock(); }
  let result;
  try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(pieces, size))); }
  catch { throw fail('invalid'); }
  // OneComme 9.2 wraps the plugin's {code,response} even on HTTP 200.
  if (Number.isInteger(result?.code)) {
    if (result.code !== 200) throw httpError(result.code);
    return result.response;
  }
  return result;
}

function createOneComme({ directory, pluginsDir = defaultPlugins(), fetch = globalThis.fetch, now = Date.now,
  timers = globalThis, onStatus = () => {}, onEvent = () => {} } = {}) {
  let active;

  function installed() {
    try { return inspect(directory, pluginsDir).status; }
    catch { return 'conflict'; }
  }
  function install() {
    try { installPlugin(directory, pluginsDir); }
    catch (e) {
      if (['unsupported', 'missingApp', 'conflict'].includes(e.code)) throw fail(e.code);
      throw fail(e.code === 'EEXIST' ? 'conflict' : 'installFailed');
    }
  }
  function stop() {
    const run = active;
    active = null;
    if (!run) return;
    timers.clearTimeout(run.job);
    timers.clearTimeout(run.timeout);
    run.controller?.abort();
  }

  async function poll(run) {
    if (run !== active) return;
    const { session, after } = run;
    const nonce = random(), at = now();
    const bytes = Buffer.from(JSON.stringify([uid, VERSION, session, nonce, at, after]));
    const signature = crypto.sign(null, bytes, run.key).toString('base64');
    const controller = run.controller = new AbortController();
    run.timeout = timers.setTimeout(() => controller.abort(), TIMEOUT);
    let delay = INTERVAL;
    try {
      const res = await fetch(run.url, { method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session, nonce, at, after, signature }) });
      const payload = await reply(res);
      if (active !== run) return;
      if (payload?.format !== VERSION) throw fail('outdated');
      if (payload.nonce !== nonce || !Array.isArray(payload.events) || payload.events.length > 32) throw fail('invalid');
      run.errors = 0;
      const code = payload.limited ? 'limited' : '';
      if (run.live !== code) {
        run.live = code;
        onStatus({ state: 'live', code });
      }
      for (const entry of payload.events) {
        if (run !== active) return;
        if (!Number.isSafeInteger(entry?.n) || entry.n <= run.after || typeof entry.test !== 'boolean' ||
            !/^oc-[\da-f]{64}$/.test(entry.item?.id)) continue;
        run.after = entry.n;
        const event = require('../audience-youtube').parseYouTubeMessage(entry.item, { allowUnknownMonths: true });
        if (!event || event.at < Math.max(run.since - 1000, now() - 30000) || event.at > now() + 5000) continue;
        onEvent(event, { test: entry.test });
      }
    } catch (err) {
      if (active !== run) return;
      const code = ['auth', 'pluginOff', 'limited', 'outdated', 'invalid'].includes(err?.code) ? err.code : 'network';
      delay = Math.min(15000, 1000 * 2 ** Math.min(4, run.errors++));
      run.live = null;
      onStatus({ state: ['auth', 'pluginOff', 'outdated'].includes(code) ? 'waiting' : 'retrying', code, nextAt: now() + delay });
    } finally {
      timers.clearTimeout(run.timeout);
      if (active === run) run.job = timers.setTimeout(() => poll(run), delay);
    }
  }

  function start({ port = 11180 } = {}) {
    stop();
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      onStatus({ state: 'error', code: 'invalid' });
      return;
    }
    let info;
    try { info = inspect(directory, pluginsDir); }
    catch { info = { status: 'conflict' }; }
    if (info.status !== 'installed') {
      onStatus({ state: 'error', code: info.status === 'missing' ? 'pluginOff' : info.status });
      return;
    }
    const run = active = { key: info.key, session: random(), after: 0, since: now(), errors: 0,
      url: 'http://127.0.0.1:' + port + '/api/plugins/' + uid };
    onStatus({ state: 'connecting', code: '' });
    void poll(run);
  }

  return { installed, install, start, stop };
}

module.exports = { createOneComme };
