'use strict';

const TwitchRequestSettings = require('../../public/js/twitch-request-settings');
const defaults = TwitchRequestSettings.getDefaults();
const DEFAULT_COMMAND = '!秀卡';

function normalizeCommand(value) {
  if (typeof value !== 'string') return '';
  const command = value.normalize('NFKC').trim();
  // Keep a single, printable command token. Count Unicode characters, including the !.
  return /^![\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{0,18}$/u.test(command) ? command : '';
}

function commandTaken(command, rules) {
  const name = command.toLowerCase();
  // Challenges run before the regular Twitch command table. Reserve inactive
  // commands and aliases too, so enabling one later cannot steal show codes.
  if (name === '!challenge' || name === '!挑戰') return true;
  const entries = [...Object.values(rules?.commands || defaults.commands), ...(rules?.customCommands || [])];
  return entries.some(entry => [entry.command, ...(entry.aliases || [])]
    .some(value => normalizeCommand(value).toLowerCase() === name));
}

function showText(key, locale) {
  const { catalogs, DEFAULT_LOCALE } = require('../../public/js/i18n');
  return (catalogs[locale] || catalogs[DEFAULT_LOCALE])['practice.cards.' + key];
}

function commandError(key, locale) {
  return showText('shows.' + key, locale);
}

function localizedDefaults(locale, rules) {
  const candidate = normalizeCommand(showText('shows.defaultCommand', locale));
  return {
    chatCommand: candidate && !commandTaken(candidate, rules) ? candidate : DEFAULT_COMMAND,
    rewardTitle: showText('navShows', locale),
  };
}

// Return null for unrelated messages, including longer commands with the same
// prefix. Keep accepting old links and previously copied !秀卡 codes.
function readShowCode(value, command, allowBare = false) {
  const text = String(value || '').normalize('NFKC').trim();
  if (allowBare && !text.startsWith('!')) return text.toUpperCase();
  if (!text.startsWith('!')) return null;
  const token = text.split(/\s/u, 1)[0];
  if (token !== DEFAULT_COMMAND && token.toLowerCase() !== command?.toLowerCase()) return null;
  return text.slice(token.length).trim().toUpperCase();
}

module.exports = { DEFAULT_COMMAND, normalizeCommand, commandTaken, commandError, localizedDefaults, readShowCode };
