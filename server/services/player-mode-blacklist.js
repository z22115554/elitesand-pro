'use strict';

/**
 * 播放模式的「絕對不播」規則。
 *
 * 不另做一份黑名單：直接讀 Twitch 點歌設定裡的黑名單（playState.twitchRequestSettings.blacklist，
 * 存在 state.json，沒連 Twitch 也在）。比對用的是同一支 findBlacklistMatch（public/js/twitch-request-settings.js），
 * 只是播放模式沒有「點歌的人」，所以只會命中影片、頻道、標題關鍵字三種規則。
 *
 * 「加入黑名單」只新增一條 type=video 的規則，走跟面板儲存點歌設定一樣的驗證與保存路徑。
 */

const crypto = require('crypto');
const TwitchRequestSettings = require('../../public/js/twitch-request-settings');

const REASON_MAX = 200;

/** 這首歌可以拿來比對的資料（標題可能有好幾種寫法：原始影片標題、整理過的歌名、歌手＋歌名）。 */
function candidateMetadata(item = {}) {
  const titles = [item.originalTitle, item.title, [item.artist, item.title].filter(Boolean).join(' - ')]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  const channelNames = [item.channel, item.uploader, item.artist]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  return { titles: [...new Set(titles)], channelNames: [...new Set(channelNames)], channelId: String(item.channelId || '').trim() };
}

/**
 * @returns {null | { ruleId, type, reason }} 命中的規則；沒命中回 null。
 */
function findNeverPlayMatch(settings, item, now = Date.now(), { includeExpiry = false } = {}) {
  if (!settings || !item) return null;
  const videoId = String(item.videoId || '').trim();
  const meta = candidateMetadata(item);
  const probes = [];
  const titles = meta.titles.length ? meta.titles : [''];
  const channels = meta.channelNames.length ? meta.channelNames : [''];
  for (const title of titles) {
    for (const author of channels) probes.push({ title, author, channelId: meta.channelId });
  }
  for (const metadata of probes) {
    const rule = TwitchRequestSettings.findBlacklistMatch(settings, { event: {}, videoId, metadata, phase: 'all', now });
    if (rule && rule.type !== 'user') {
      const match = { ruleId: rule.id, type: rule.type, reason: rule.reason || '' };
      if (includeExpiry && Number.isFinite(rule.expiresAt)) match.expiresAt = rule.expiresAt;
      return match;
    }
  }
  return null;
}

/**
 * 回傳加了一條「這支影片不播」規則的新設定（不改傳入的物件）。已經有同一支影片的規則就回 { exists: true }。
 */
function withVideoRule(settings, { videoId, title = '' }, { now = Date.now(), id = null } = {}) {
  // 現有設定驗不過時不能退回預設值再存回去（那會把使用者原本的黑名單整份洗掉）。
  const existing = TwitchRequestSettings.validateSettings(settings);
  if (!existing.ok) return { ok: false, code: 'INVALID_SETTINGS', error: existing.errors[0]?.message || '' };
  const current = existing.settings;
  const value = TwitchRequestSettings.normalizeBlacklistValue('video', videoId);
  if (!value) return { ok: false, code: 'INVALID_VIDEO' };
  if (current.blacklist.some((rule) => rule.type === 'video' && rule.value === value && rule.enabled
    && (rule.expiresAt == null || rule.expiresAt > now))) {
    return { ok: true, exists: true, settings: current };
  }
  const reason = Array.from(String(title || '').trim()).slice(0, REASON_MAX).join('');
  const next = {
    ...current,
    blacklist: [...current.blacklist, {
      id: id || `player-${crypto.randomBytes(6).toString('hex')}`,
      enabled: true,
      type: 'video',
      value,
      reason,
      expiresAt: null,
      // 「絕對不播」：管理員點歌也一樣擋。
      moderatorExempt: false,
    }],
  };
  const validation = TwitchRequestSettings.validateSettings(next);
  if (!validation.ok) return { ok: false, code: 'INVALID_SETTINGS', error: validation.errors[0]?.message || '' };
  return { ok: true, exists: false, settings: validation.settings };
}

module.exports = { findNeverPlayMatch, withVideoRule, candidateMetadata };
