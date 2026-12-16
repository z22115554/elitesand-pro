'use strict';

const QRCode = require('qrcode');
const rules = require('./practice-cards-data.gen');
const durations = [5, 15, 30, 60, 1440];

function reject(status, message) { throw Object.assign(new Error(message), { status }); }

function editions(card) {
  if (!card?.opened || card.spec?.source !== 'practice' || card.spec.sample !== false) {
    reject(400, '僅能發放已開封的正式演唱卡。');
  }
  const s = card.spec;
  const at = rules.SERIES.findIndex(d => d.id === s.seriesId);
  if (at < 0) reject(400, '找不到卡面。');
  const start = at < 9 ? at - at % 3 : at;
  return [0, 1, 2].map(i => {
    const design = rules.SERIES[at < 9 ? start + i : 9 + (start - 9 + i) % (rules.SERIES.length - 9)];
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

// A dedicated, session-only Device Code grant. The livestream bot token is never reused.
function createPublisher({
  endpoint = process.env.ELITESAND_CARDS_URL ?? 'https://elitesand-cards.elitesand.workers.dev',
  clientId = process.env.ELITESAND_CARDS_TWITCH_CLIENT_ID ?? require('../utils/load-config').twitchClientId,
  request = fetch, now = Date.now,
} = {}) {
  const configured = Boolean(clientId && endpoint && /^https:\/\/[a-z0-9.-]+$/i.test(endpoint));
  let pending, session, revision = 0;
  function status() {
    if (pending?.until <= now()) pending = null;
    if (session?.until <= now()) session = null;
    return { configured, bound: !!session, login: session?.login, code: pending?.code };
  }
  async function oauth(action, params) {
    const response = await request('https://id.twitch.tv/oauth2/' + action, {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, ...params }),
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    return response.json();
  }
  async function bind() {
    if (!configured) reject(503, '尚未設定觀眾發卡服務。');
    if (status().bound) return status();
    const ticket = revision;
    if (!pending) {
      const data = await oauth('device', { scopes: 'openid' });
      if (!data.device_code || !data.user_code || !(data.expires_in > 0)) reject(502, 'Twitch 暫時無法綁定。');
      if (ticket === revision && !pending) pending = {
        secret: data.device_code, code: data.user_code, until: now() + data.expires_in * 1000,
        interval: Math.max(5, data.interval || 5) * 1000, next: now() + 5000,
      };
    } else if (now() >= pending.next) {
      const p = pending;
      p.next = now() + p.interval;
      const data = await oauth('token', {
        scopes: 'openid', device_code: p.secret, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
      if (pending !== p) return status();
      if (data.message === 'slow_down') p.interval += 5000;
      else if (data.access_token) {
        const resp = await request('https://id.twitch.tv/oauth2/validate', {
          headers: { Authorization: 'Bearer ' + data.access_token }, redirect: 'error', signal: AbortSignal.timeout(8000),
        });
        const user = await resp.json();
        if (pending !== p) return status();
        pending = null;
        if (!resp.ok || user.client_id !== clientId || !user.user_id || !user.login || !(user.expires_in > 0)) {
          reject(401, '發卡身分驗證失敗。');
        }
        session = { login: user.login, token: data.access_token, until: now() + user.expires_in * 1000 };
      } else if (data.message !== 'authorization_pending') {
        pending = null;
        reject(400, 'Twitch 授權已取消或逾時。');
      }
    }
    return status();
  }
  async function handle(action, input, store) {
    if (action === 'status') return status();
    if (action === 'bind') return bind();
    if (action === 'unbind') {
      revision++;
      const token = session?.token;
      session = pending = null;
      if (token) await oauth('revoke', { token }).catch(() => {});
      return status();
    }
    if (!['lookup', 'publish', 'close'].includes(action)) reject(404, '未知操作。');
    if (!status().bound) reject(401, '請先綁定 Twitch 發卡帳號。');
    const card = store.get(input.id);
    const variants = editions(card);
    let body;
    if (action === 'publish') {
      if (!durations.includes(input.minutes)) reject(400, '請選擇發放時間。');
      const cards = variants.map(spec => {
        if (!card.portrait) return { spec };
        const art = input.materials?.[spec.seriesId];
        if (!['print','depth'].every(k => typeof art?.[k] === 'string' && /^UklGR[a-z0-9+/]+=*$/i.test(art[k]))) {
          reject(400, '請先在本機合成卡面。');
        }
        return { spec, art: { print: art.print, depth: art.depth } };
      });
      body = JSON.stringify({ cards, minutes: input.minutes });
    }
    const current = session;
    const response = await request(endpoint + '/v1/publish/' + card.id + (action === 'close' ? '/close' : ''), {
      method: body || action === 'close' ? 'POST' : 'GET', body,
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(25000),
    });
    if (session !== current) reject(409, '發卡帳號已變更。');
    if (response.status === 401) { session = null; reject(401, '請重新綁定發卡帳號。'); }
    if (response.status === 429) reject(429, '已達發放上限或操作太頻繁，請稍後重試。');
    if (!response.ok) reject(502, '發卡服務暫時無法使用。');
    const data = await response.json();
    if (data.state === 'new') return { state: 'new', variants };
    if (!/^[0-9a-f]{40}$/.test(data.id) || !Number.isSafeInteger(data.expires) ||
        !['active', 'closed', 'expired'].includes(data.state)) reject(502, '發卡服務回應異常。');
    const result = { state: data.state, expires: data.expires };
    if (result.state === 'active') {
      result.url = endpoint + '/?drop=' + data.id;
      result.qr = await QRCode.toDataURL(result.url, { width: 360, margin: 4 });
    }
    return result;
  }
  return { handle, status };
}
module.exports = { createPublisher, editions };
