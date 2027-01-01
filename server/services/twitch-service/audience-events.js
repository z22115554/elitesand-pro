'use strict';

// Only project fields intended for the public overlay. No raw Twitch objects,
// supporter IDs, chat badges, moderation data or individual bets leave here.
const { REDEMPTION_SCOPE } = require('./shared');
const REDEMPTION = 'channel.channel_points_custom_reward_redemption.add';
const CHAT = 'channel.chat.message';
const sources = {
  bits: { scope: 'bits:read', topics: ['channel.cheer', 'channel.bits.use'] },
  hype: { scope: 'channel:read:hype_train', prefix: 'channel.hype_train', version: '2', path: 'hypetrain/status' },
  twitchGoal: { scope: 'channel:read:goals', prefix: 'channel.goal', path: 'goals' },
  poll: { scope: 'channel:read:polls', alternative: 'channel:manage:polls', prefix: 'channel.poll', path: 'polls' },
  prediction: { scope: 'channel:read:predictions', alternative: 'channel:manage:predictions', prefix: 'channel.prediction', path: 'predictions' },
  reward: { scope: REDEMPTION_SCOPE, alternative: 'channel:read:redemptions', topics: [REDEMPTION], shared: true },
  firstChat: { scope: 'user:read:chat', shared: true },
  chat: { scope: 'user:read:chat', topics: [CHAT], shared: true },
};
const topics = new Map();
for (const [type, spec] of Object.entries(sources)) {
  if (spec.prefix) {
    const phases = type === 'prediction' ? ['begin', 'progress', 'lock', 'end'] : ['begin', 'progress', 'end'];
    spec.topics = phases.map(phase => spec.prefix + '.' + phase);
  }
  for (const topic of spec.topics || []) topics.set(topic, type);
}

const text = (s, n = 96) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const value = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const time = s => typeof s === 'string' && Number.isFinite(Date.parse(s)) ? Date.parse(s) : 0;
const label = e => e.is_anonymous === true ? '' : text(e.user_name) || text(e.user_login);
const list = (v, n) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : [];

function oneShot(type, topic, event, metadata) {
  const eventId = text(metadata.message_id, 128);
  const at = time(metadata.message_timestamp) || Date.now();
  const base = { type, source: 'twitch', eventId, at };
  if (topic === CHAT) {
    const message = text(event.message?.text, 500);
    if (!message || !event.chatter_user_id || String(event.chatter_user_id) === String(event.broadcaster_user_id) ||
      (event.source_broadcaster_user_id && event.source_broadcaster_user_id !== event.broadcaster_user_id)) return;
    const name = text(event.chatter_user_name) || text(event.chatter_user_login);
    if (!name || event.chatter_is_anonymous) return;
    return { ...base, eventId: text(event.message_id, 128) || eventId, name, message, count: 1 };
  }
  if (topic === REDEMPTION) {
    const key = text(event.reward?.id, 128);
    const id = text(event.id, 128);
    if (!key || !id) return;
    return { ...base, eventId: id, key, name: label(event), title: text(event.reward.title, 160),
      message: text(event.user_input, 500), at: time(event.redeemed_at) || at, count: 1, amount: value(event.reward.cost) };
  }
  // channel.bits.use also sends ordinary Cheers but does not expose the
  // anonymity flag. Only channel.cheer owns that part of this stream.
  const cheer = topic === 'channel.cheer';
  if (!cheer && !['power_up', 'custom_power_up'].includes(event.type)) return;
  const amount = value(event.bits);
  if (!amount || (!cheer && event.user_id && event.user_id === event.broadcaster_user_id)) return;
  const name = label(event);
  return { ...base, name, anonymous: !name, amount, count: amount, key: cheer ? 'cheer' : event.type,
    title: cheer ? '' : text(event.custom_power_up?.title, 160) || text(event.power_up?.type),
    message: text(cheer ? event.message : event.message?.text, 500) };
}

function activity(type, phase, event, metadata, recovery = false) {
  const activityId = text(event.id, 128);
  if (!activityId) return;
  const startedAt = time(event.started_at || event.created_at);
  const at = time(metadata.message_timestamp) || Date.now();
  const base = {
    type, source: 'twitch', activityId, phase, recovery, startedAt, at,
    eventId: recovery ? 'sync:' + type + ':' + activityId + ':' + phase + ':' + at : text(metadata.message_id, 128),
  };
  const end = time(event.ended_at);
  if (type === 'hype') {
    const leaders = list(event.top_contributions, 10).map(person => ({
      name: label(person), value: value(person.total), ...(person.type && { type:text(person.type,36) }),
    }))
      .filter(person => person.name).sort((a,b) => b.value - a.value);
    return { ...base, key: text(event.type), level: value(event.level), total: value(event.total),
      current: value(event.progress), target: value(event.goal), expiresAt: end || time(event.expires_at), leaders };
  }
  if (type === 'twitchGoal') return {
    ...base, key: text(event.type), title: text(event.description, 200),
    current: value(event.current_amount), target: value(event.target_amount), expiresAt: end,
  };

  const poll = type === 'poll';
  const rows = poll ? list(event.choices, 5) : list(event.outcomes, 10);
  const choices = rows.map(row => ({ title: text(row.title, 160), value: value(poll ? row.votes : row.channel_points) }));
  const total = choices.reduce((sum, choice) => sum + choice.value, 0);
  const key = text(event.status).toLowerCase() || (phase === 'lock' ? 'locked' : 'active');
  const winners = [];
  if (phase === 'end' && !['canceled', 'terminated', 'archived', 'invalid'].includes(key)) {
    const max = Math.max(0, ...choices.map(c => c.value));
    for (const [i, choice] of choices.entries()) {
      if (poll ? max > 0 && choice.value === max : event.winning_outcome_id && rows[i].id === event.winning_outcome_id) {
        choice.won = true;
        winners.push(choice.title);
      }
    }
  }
  const seconds = value(poll ? event.duration : event.prediction_window);
  const expiresAt = end || time(event.ends_at || event.locks_at || event.locked_at) ||
    (seconds && startedAt ? startedAt + seconds * 1000 : 0);
  return { ...base, key, title: text(event.title, 200), expiresAt, choices, winner: winners.join(' / '),
    total, current: total, count: total };
}

function snapshots(type, data) {
  const rows = list(data, 50);
  if (type === 'hype') return rows.map(x => x.current).filter(Boolean);
  if (type === 'twitchGoal') return rows;
  return rows.filter(x => x.status === 'ACTIVE' || (type === 'prediction' && x.status === 'LOCKED'));
}

module.exports = { CHAT, REDEMPTION, sources, topics, oneShot, activity, snapshots };
