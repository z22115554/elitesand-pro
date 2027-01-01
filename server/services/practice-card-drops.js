'use strict';

const QRCode = require('qrcode');
const { audienceSeries } = require('./practice-card-audience-series');
const { DEFAULT_COMMAND, normalizeCommand } = require('./practice-card-command');
const durations = [5, 15, 30, 60, 1440];

function reject(status, message) { throw Object.assign(new Error(message), { status }); }

function editions(card) {
  if (!card?.opened || card.spec?.source !== 'practice' || card.spec.sample !== false) {
    reject(400, '僅能發放已開封的正式演唱卡。');
  }
  const s = card.spec;
  const designs = audienceSeries(s.seriesId);
  if (!designs.length) reject(400, '找不到卡面。');
  return designs.map(design => {
    // Whitelist only the public performance. Never spread the card, profile, asset ID or local event.
    return {
      v: s.v, source: 'practice', sample: false, song: s.song, singer: s.singer, score: s.score,
      grade: s.grade, stats: s.stats, badges: s.badges, detailLabels: s.detailLabels, detailShort: s.detailShort,
      key: s.key, scoreMode: s.scoreMode, tech: s.tech, maxCombo: s.maxCombo, createdAt: s.createdAt,
      rendererVersion: s.rendererVersion, signature: card.portrait?.signature || '',
      seriesId: design.id, look: design.look, editionId: 'ST', number: 0, cap: 0, seed: s.seed,
    };
  });
}

// A pool can include a hidden portrait. Reject transparent images, wrong
// sizes or metadata before they leave this device. Chromium may add an ICC
// profile, so keep just its single opaque VP8 frame. The Worker also checks it.
function opaquePrint(encoded, field) {
  const file = Buffer.from(encoded, 'base64');
  const tag = i => file.toString('latin1', i, i + 4);
  const invalid = () => reject(400, '請重新合成不透明的卡面。');
  if (file.length < 30 || tag(0) !== 'RIFF' || file.readUInt32LE(4) !== file.length - 8 || tag(8) !== 'WEBP') invalid();
  let offset = 12;
  if (tag(offset) === 'VP8X') {
    if (file.length < 38 || file.readUInt32LE(16) !== 10 || file.readUInt32LE(20) !== 32 || tag(30) !== 'ICCP') invalid();
    const size = file.readUInt32LE(34);
    if (!size || size > 8192) invalid();
    offset = 38 + size + (size % 2);
  }
  if (file.length < offset + 18 || tag(offset) !== 'VP8 ') invalid();
  const n = file.readUInt32LE(offset + 4);
  const frame = offset + 8;
  if (n < 10 || frame + n + (n % 2) !== file.length || (file[frame] & 1) ||
      file.readUIntLE(frame + 3, 3) !== 0x2a019d) invalid();
  const w = file.readUInt16LE(frame + 6), h = file.readUInt16LE(frame + 8);
  if (field === 'stamp' ? w !== 400 || h !== 120 : field === 'depth' ? w !== 144 || h !== 208 :
      !((w === 950 && h === 1330) || (w === 720 && h === 1040))) invalid();
  if (offset === 12) return encoded;
  if (file.readUIntLE(24, 3) !== w - 1 || file.readUIntLE(27, 3) !== h - 1) invalid();
  const stripped = Buffer.concat([file.subarray(0, 12), file.subarray(offset)]);
  stripped.writeUInt32LE(stripped.length - 8, 4);
  return stripped.toString('base64');
}

function printMaterials(input, portrait, pooled) {
  const fields = portrait.autographId ? ['print', 'depth', 'stamp'] : ['print', 'depth'];
  const art = {};
  for (const field of fields) {
    const value = input?.[field];
    if (typeof value !== 'string' || !/^UklGR[a-z0-9+/]+=*$/i.test(value)) reject(400, '請先在本機合成卡面。');
    if (value.length > { print: 625000, depth: 48000, stamp: 40000 }[field]) reject(413, '合成卡面過大，請重新合成。');
    art[field] = pooled ? opaquePrint(value, field) : value;
  }
  return art;
}

function requireActivePool(pool, now) {
  if (pool?.endAt && !(Date.parse(pool.endAt) > now)) reject(410, '立繪卡池活動已結束，無法開始新的發放。');
}

function publicCards(card, variants, materials) {
  const pool = card.artPool;
  if (!pool) return variants.map(spec => card.portrait
    ? { spec, art: printMaterials(materials?.[spec.seriesId], card.portrait, false) }
    : { spec });
  // Bind every candidate to the original performance snapshot. Neither the
  // current profile nor client-supplied odds, IDs or signatures are trusted.
  const validId = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
  if (!validId(pool.id) || !Array.isArray(pool.entries) || !pool.entries.length || pool.entries.length > 6) {
    reject(400, '立繪卡池資料不完整。');
  }
  return pool.entries.flatMap(({ slot, weight, hidden, limit, portrait }) => {
    if (!portrait || !validId(slot) || !Number.isInteger(weight) || weight < 1 || weight > 1000 ||
        typeof hidden !== 'boolean' || !Number.isInteger(limit) || limit < 0 || limit > 500) {
      reject(400, '立繪卡池資料不完整。');
    }
    return variants.map(spec => ({
      spec: { ...spec, signature: portrait.signature || '' },
      art: printMaterials(materials?.[slot + ':' + spec.seriesId], portrait, true),
      variant: { pool: pool.id, slot, weight, hidden, limit },
    }));
  });
}

// A dedicated, session-only Device Code grant. The livestream bot token is never reused.
function createPublisher({
  endpoint = process.env.ELITESAND_CARDS_URL ?? 'https://elitesand-cards.elitesand.workers.dev',
  clientId = process.env.ELITESAND_CARDS_TWITCH_CLIENT_ID ?? require('../utils/load-config').twitchClientId,
  request = fetch, now = Date.now,
} = {}) {
  const configured = Boolean(clientId && endpoint && /^https:\/\/[a-z0-9.-]+$/i.test(endpoint));
  let pending, session, revision = 0;
  const publishing = new Map();
  function status() {
    if (pending?.until <= now()) pending = null;
    if (session?.until <= now()) session = null;
    return { configured, bound: !!session, login: session?.login, code: pending?.code,
      pollAfterMs: pending && Math.max(0, pending.next - now()) };
  }
  async function oauth(action, params) {
    const response = await request('https://id.twitch.tv/oauth2/' + action, {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, ...params }),
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    return response.json();
  }
  async function bind(pollOnly) {
    if (!configured) reject(503, '尚未設定觀眾發卡服務。');
    if (status().bound) return status();
    const ticket = revision;
    if (!pending) {
      // A timer from an expired or cancelled dialog must never start another grant.
      if (pollOnly) return status();
      const data = await oauth('device', { scopes: 'openid' });
      if (!data.device_code || !data.user_code || !(data.expires_in > 0)) reject(502, 'Twitch 暫時無法綁定。');
      const interval = Math.max(5, Number(data.interval) || 5) * 1000;
      if (ticket === revision && !pending) pending = {
        secret: data.device_code, code: data.user_code, until: now() + data.expires_in * 1000,
        interval, next: now() + interval,
      };
    } else if (now() >= pending.next) {
      const p = pending;
      p.next = now() + p.interval;
      const data = await oauth('token', {
        scopes: 'openid', device_code: p.secret, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
      if (pending !== p) return status();
      if (data.message === 'slow_down') {
        p.interval += 5000;
        p.next = now() + p.interval;
      } else if (data.access_token) {
        const resp = await request('https://id.twitch.tv/oauth2/validate', {
          headers: { Authorization: 'Bearer ' + data.access_token }, redirect: 'error', signal: AbortSignal.timeout(8000),
        });
        const user = await resp.json();
        if (pending !== p) return status();
        pending = null;
        if (!resp.ok || user.client_id !== clientId || !user.user_id || !user.login || !(user.expires_in > 0)) {
          reject(401, '發卡身分驗證失敗。');
        }
        session = { issuer: 'twitch:' + user.user_id, login: user.login, token: data.access_token, until: now() + user.expires_in * 1000 };
      } else if (data.message !== 'authorization_pending') {
        pending = null;
        reject(400, 'Twitch 授權已取消或逾時。');
      }
    }
    return status();
  }
  async function handle(action, input, store) {
    if (action === 'status') return status();
    if (action === 'bind') return bind(input?.poll === true);
    if (action === 'unbind') {
      revision++;
      publishing.clear();
      const token = session?.token;
      session = pending = null;
      if (token) await oauth('revoke', { token }).catch(() => {});
      return status();
    }
    if (action === 'inventory' || action === 'report') {
      if (!status().bound) reject(401, '請先綁定 Twitch 發卡帳號。');
      const current = session;
      if (input.login !== current.login) reject(409, '發卡帳號已變更，請重新整理。');
      if (action === 'inventory') {
        const pool = store.summary().settings.artPool;
        if (!pool || input.pool !== pool.id) reject(409, '卡池已變更，請重新載入。');
        // A draft may re-add a previously removed portrait without creating a
        // new campaign. Include its saved cap and real issued count so a removed
        // sold-out slot does not look replenished in the editor.
        const known = [...pool.entries, ...(pool.removed || [])];
        if (new Set(known.map(e => e.profileId)).size !== known.length) {
          reject(409, '活動庫存與本機設定不一致，請更新卡池。');
        }
        const result = await remote(current, '/v1/manage/inventory', true, JSON.stringify({ pool: pool.id }));
        if (result.pool !== pool.id || !Array.isArray(result.slots)) reject(502, '無法讀取庫存。');
        const slots = new Map(result.slots.map(e => [e.slot, e]));
        const stock = known.map(({profileId, limit}) => {
          const entry = slots.get(require('node:crypto').createHash('sha256').update(profileId).digest('hex').slice(0,32));
          if (entry && (limit !== entry.cap || !Number.isSafeInteger(entry.issued) || entry.issued < 0 ||
              (limit && entry.issued > limit))) reject(409, '活動庫存與本機設定不一致，請更新卡池。');
          return { profileId, limit, issued: entry?.issued ?? 0 };
        });
        return { pool: pool.id, stock, at: now() };
      }
      const { from, to } = input;
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to ||
          from < now() - 30*86400000 - 300000 || to > now()+300000) reject(400,'請選擇最近 30 天內的時段。');
      const report = await remote(current, '/v1/manage/report', true, JSON.stringify({from,to}));
      if (!Array.isArray(report.songs) || !report.grades || !Number.isSafeInteger(report.claimed)) reject(502,'無法讀取戰報。');
      return report;
    }
    const management = ['history', 'stop', 'resume', 'end'].includes(action);
    if (!management && !['lookup', 'publish', 'close'].includes(action)) reject(404, '未知操作。');
    if (!status().bound) reject(401, '請先綁定 Twitch 發卡帳號。');
    const current = session;
    if (management) {
      if (input.login !== current.login) reject(409, '發卡帳號已變更，請重新開啟管理。');
      if (action === 'end' && !/^[a-f0-9]{40}$/.test(input.dropId)) reject(400, '無效的發卡紀錄。');
      if (action !== 'history') publishing.clear();
      const data = await remote(current, '/v1/manage/' + action, action !== 'history',
        action === 'end' ? JSON.stringify({ id: input.dropId }) : undefined);
      if (!Array.isArray(data.history) || data.history.length > 30) reject(502, '發卡服務回應異常。');
      return data;
    }
    const card = store.get(input.id);
    const variants = editions(card);
    let body;
    if (action === 'publish') {
      if (!durations.includes(input.minutes)) reject(400, '請選擇發放時間。');
      requireActivePool(card.artPool, now());
      const cards = publicCards(card, variants, input.materials);
      const claimLimit = input.claimLimit ?? 500;
      if (!Number.isInteger(claimLimit) || claimLimit < 1 || claimLimit > 500) reject(400, '領取上限須為 1 至 500。');
      body = JSON.stringify({ cards, minutes: input.minutes, claimLimit,
        ...(card.artPool?.endAt ? { poolEndsAt: Date.parse(card.artPool.endAt) } : {}),
      });
      if (Buffer.byteLength(body) > (card.artPool ? 12 : 2) * 1024 * 1024) reject(413, '合成卡面過大，請先縮小立繪。');
    }
    // Ending a link is a separate host intent, never shared with an earlier upload.
    if (action === 'close') publishing.delete(card.id);
    const data = await (action === 'publish' ? publishOnce(current, card.id, body)
      : remote(current, '/v1/publish/' + card.id + (action === 'close' ? '/close' : ''), action !== 'lookup'));
    if (data.state === 'new') {
      requireActivePool(card.artPool, now());
      if (card.artPool && data.artPools !== true) reject(503, '觀眾端尚未支援立繪卡池，請稍後再發放。');
      return card.artPool ? { state: 'new', variants, artPool: card.artPool } : { state: 'new', variants };
    }
    if (!/^[0-9a-f]{40}$/.test(data.id) || !Number.isSafeInteger(data.expires) ||
        !['active', 'closed', 'expired'].includes(data.state)) reject(502, '發卡服務回應異常。');
    const result = { state: data.state, expires: data.expires };
    if (result.state === 'active') {
      if (data.full === true) return { ...result, full:true };
      result.url = endpoint + '/?drop=' + data.id;
      result.qr = await QRCode.toDataURL(result.url, { width: 360, margin: 4 });
    }
    return result;
  }
  function publishOnce(current, id, body) {
    const earlier = publishing.get(id);
    if (earlier?.session === current && earlier.body === body) return earlier.task;
    // Two controllers may ask to publish the same immutable card simultaneously.
    // Reuse only the exact request still in flight, not a completed result or
    // a different duration, cap, artwork, session or later stop/resume intent.
    const entry = { session: current, body };
    entry.task = remote(current, '/v1/publish/' + id, true, body).finally(() => {
      if (publishing.get(id) === entry) publishing.delete(id);
    });
    publishing.set(id, entry);
    return entry.task;
  }
  async function remote(current, path, post, body) {
    const response = await request(endpoint + path, {
      method: post ? 'POST' : 'GET', body,
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(25000),
    });
    if (session !== current) reject(409, '發卡帳號已變更。');
    if (response.status === 401) { session = null; reject(401, '請重新綁定發卡帳號。'); }
    if (response.status === 409) reject(409, '頻道已停止發卡，請至發卡管理恢復。');
    if (response.status === 429) reject(429, '已達發放上限或操作太頻繁，請稍後重試。');
    if (!response.ok) reject(502, '發卡服務暫時無法使用。');
    const data = await response.json();
    // fetch resolves at headers; reading the body can outlive a binding.
    if (session !== current) reject(409, '發卡帳號已變更。');
    return data;
  }
  // A report route may still be awaiting its result when this binding is
  // replaced, even by the same Twitch account. Keep the credential private.
  function captureBinding() {
    status();
    const current = session;
    return () => !!current && status().bound && session === current;
  }
  function owner() { return status().bound ? session.issuer : null; }
  // Only a bound issuer opening chat shows has a public command. Don't send
  // the settings object, probe on startup, or invalidate the grant if a legacy
  // Worker doesn't support this optional hint. Serialize rapid renames per grant.
  function syncShowCommand(value) {
    if (!status().bound) return;
    const current = session;
    if (current.legacy || (value === null && !current.commandSent)) {
      if (value === null) current.showCommand = null;
      return;
    }
    // An explicit default clears an older grant's custom hint. When chat is
    // disabled, clear only hints we tried to publish during this binding.
    const command = value === null ? DEFAULT_COMMAND : normalizeCommand(value);
    if (!command) return;
    if (current.showCommand === command && now() < current.nextCommandSync) return current.commandTask;
    current.showCommand = command;
    current.nextCommandSync = now() + 60000;
    current.commandTask = Promise.resolve(current.commandTask).then(async () => {
      if (!status().bound || session !== current || current.showCommand !== command || current.legacy) return;
      current.commandSent = true;
      const response = await request(endpoint + '/v1/manage/show-command', {
        method: 'POST', body: JSON.stringify({ command }),
        headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) current.legacy = true;
      if (response.ok && current.showCommand === command) {
        current.commandSent = command !== DEFAULT_COMMAND;
        current.nextCommandSync = now() + 12 * 60 * 60 * 1000;
      }
    }).catch(() => {}); // Local chat and the legacy alias are independent of the viewer.
    return current.commandTask;
  }
  async function redeem(code, minGrade = 'N') {
    const issuer = owner();
    if (!issuer) reject(401, '請先綁定發卡帳號。');
    const current = session;
    const response = await request(endpoint + '/v1/show/redeem', {
      method: 'POST', body: JSON.stringify(minGrade === 'N' ? { code } : { code, minGrade }), redirect: 'error',
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (current !== session) reject(409, '發卡帳號已變更。');
    if (response.status === 401) session = null;
    if (!response.ok) reject(response.status, '無法驗證秀卡碼。');
    const result = await response.json();
    if (result.issuer !== issuer || owner() !== issuer) reject(403, '無法核對發卡頻道。');
    return result;
  }
  // Low-priority feedback has a separate local ceiling. A full queue or
  // disabled chat cannot turn every incoming line into a Worker request.
  const recent = [], tails = new Map();
  function feedback(code, state, position = 0, seconds = 0, channel) {
    if (!channel || owner() !== channel || !/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return;
    const t = now();
    while (recent.length && recent[0] <= t - 60000) recent.shift();
    const terminal = ['shown','removed','playing'].includes(state);
    if (recent.length >= (terminal ? 30 : 12)) return;
    recent.push(t);
    const current = session;
    const task = (tails.get(code) || Promise.resolve()).then(async () => {
      if (current !== session) return;
      await remote(current, '/v1/show/result', true, JSON.stringify({code,state,position,seconds}));
    }).catch(() => {}).finally(() => { if (tails.get(code) === task) tails.delete(code); });
    tails.set(code, task);
    return task;
  }
  return { handle, status, owner, redeem, feedback, captureBinding, syncShowCommand };
}
module.exports = { createPublisher, editions };
