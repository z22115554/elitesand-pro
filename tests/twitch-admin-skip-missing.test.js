'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { recoveryKind } = require('../public/js/missing-audio-core');
const PlaybackSequence = require('../public/js/playback-sequence');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const playback = read('public/js/app-playback.js');
const recovery = read('public/js/missing-audio-recovery.js');
const panel = read('public/js/app-twitch.js');
const handler = read('server/routes/handlers/twitch.js');
const requests = read('server/services/twitch-service/requests.js');

function slice(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

async function skip(next, { noList = false } = {}) {
  const state = { currentTrackIndex: 0, playlist: noList ? [] : [
    { id: 'current', entryId: 'current-1', title: 'Current sample' },
    { id: 'next', entryId: 'next-1', title: 'Next sample', ...next },
  ] };
  const playbackReached = [], recoveries = [], notifications = [], chatKeys = [];
  const noop = () => {};
  const app = { renderPlaylist: noop, showToast: noop };
  const window = { MissingAudioCore: { recoveryKind } };
  const ctx = {
    window, AppShared: app, state, PlaybackSequence, Core: { recoveryKind },
    cancelOutroPauseFinish: noop, setAudioErrorSkipIntent: noop, scheduleRender: noop,
    toast: (key) => notifications.push(key), t: (key) => key, queue: { get: () => null },
    startPlayRecovery: track => recoveries.push(track.entryId), playbackReached,
  };
  window.MissingAudio = {
    onPlayMissing: vm.runInNewContext(slice(recovery, '  function onPlayMissing(', '  /** playTrack() 真的載入') + 'onPlayMissing;', ctx),
  };
  // Keep the production missing-file and advance logic. Normal audio setup
  // after those gates is a recording boundary; do not open files or providers.
  const start = slice(playback, '  function playTrack(', '    christmasVolume?.cancel();');
  const advance = slice(playback, '  function advanceTrack(', '  dom.btnPrev.addEventListener');
  app.advanceTrack = vm.runInNewContext(start + '  playbackReached.push(index);\n}\n' + advance + 'advanceTrack;', ctx);

  const service = {
    adminPanelActions: new Map([['fixture-action', { event: {}, targetSocketId: 'fixture-panel' }]]),
    sendConfiguredReply: async (_event, key) => chatKeys.push(key),
  };
  const completion = slice(requests, '  async completeAdminPanelAction(', '  async ');
  service.completeAdminPanelAction = vm.runInNewContext('({' + completion + '})', { clearTimeout: noop }).completeAdminPanelAction;

  const routes = new Map();
  vm.runInNewContext(slice(handler, "  socket.on('twitch:admin-action:result',", "  socket.on('twitch:reply-settings:update'"), {
    socket: { id: 'fixture-panel', on: (event, callback) => routes.set(event, callback) },
    getTwitchService: () => service,
    log: { warn: noop },
  });
  let handleAction, delivered;
  vm.runInNewContext(slice(panel, "  SocketClient.on('twitch:admin-action',", "  SocketClient.on('twitch:song-request',"), {
    AppShared: app, SocketClient: {
      on(_event, callback) { handleAction = callback; },
      sendWithCallback(event, payload, ack) { delivered = routes.get(event)(payload, ack); },
    },
  });
  handleAction({ actionId: 'fixture-action', type: 'skip' });
  await delivered;
  return { playbackReached, recoveries, notifications, chatKeys, current: state.currentTrackIndex };
}

test('Twitch moderator skip reports failure when the next local file cannot be recovered', async () => {
  const result = await skip({ audioMissing: true, source: 'local', audioRecovery: 'reimport' });
  assert.deepEqual(result, {
    playbackReached: [], recoveries: [], notifications: ['missingAudio.needsReimportToast'],
    chatKeys: ['adminActionFailed'], current: 0,
  });
});

test('Twitch moderator skip reports failure when the next missing item has no recovery source', async () => {
  const result = await skip({ audioMissing: true, source: 'youtube', audioRecovery: 'no-source' });
  assert.deepEqual(result, {
    playbackReached: [], recoveries: [], notifications: ['missingAudio.noSourceToast'],
    chatKeys: ['adminActionFailed'], current: 0,
  });
});

test('a recoverable missing video keeps the existing deferred recovery and reply', async () => {
  const result = await skip({ audioMissing: true, source: 'youtube', url: 'https://www.youtube.com/watch?v=synthetic01' });
  assert.deepEqual(result, { playbackReached: [], recoveries: ['next-1'], notifications: [], chatKeys: ['adminSkipped'], current: 0 });
});

test('a present next track and an empty list keep their different existing moderator replies', async () => {
  const available = await skip({ audioMissing: false });
  assert.deepEqual(available.playbackReached, [1]);
  assert.deepEqual(available.chatKeys, ['adminSkipped']);
  const empty = await skip({}, { noList: true });
  assert.deepEqual(empty.playbackReached, []);
  assert.deepEqual(empty.chatKeys, ['adminActionFailed']);
});
