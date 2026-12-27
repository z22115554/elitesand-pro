'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function panel() {
  const events = new Map();
  const mediaEvents = new Map();
  const timers = new Map();
  const playAttempts = [];
  const reported = [];
  let nextTimer = 0;
  let clickPlay;
  let clickNext;
  let socketId = 'desktop-a';
  const sentStatuses = [];
  const button = { addEventListener(_, handler) { clickPlay = handler; } };
  const nextButton = { addEventListener(_, handler) { clickNext = handler; } };
  const tracks = ['a', 'b'].map(id => ({ id, filename: id + '.wav' }));
  const audio = {
    style: {}, src: '', ended: false, paused: true, pauses: 0,
    addEventListener(name, handler) { mediaEvents.set(name, handler); },
    play() {
      this.ended = false;
      this.paused = false;
      return new Promise((resolve, reject) => playAttempts.push({ src: this.src, resolve, reject }));
    },
    pause() { this.paused = true; this.pauses++; },
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(read('public/js/app-bgm.js'), {
    window,
    SharedUtils: { escapeHtml: String },
    document: {
      body: { appendChild() {} }, readyState: 'complete', addEventListener() {},
      createElement: () => audio,
      getElementById: id => ({
        'bgm-transport-play': button, 'bgm-transport-next': nextButton,
      })[id] || null,
    },
    SocketClient: {
      on: (name, handler) => events.set(name, handler),
      send(name, data) {
        if (!socketId) return false;
        if (name === 'bgm:status') {
          reported.push(data.playing);
          sentStatuses.push({ ...data });
        }
        return true;
      },
      getId: () => socketId,
      sendWithCallback(name, _, reply) {
        if (name === 'bgm:list') reply({ tracks });
      },
    },
    setTimeout(handler, ms) { timers.set(++nextTimer, { handler, ms }); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const emit = (name, data) => events.get(name)(data);
  const enable = enabled => emit('bgm:settings:update', { enabled, pauseResumeDelayMs: 3000 });
  enable(true);
  return {
    audio, button, tracks, playAttempts, reported, emit, enable,
    click: () => clickPlay(), next: () => clickNext(), sing: window.AppBgm.syncWithPlayback,
    setSocket: id => { socketId = id; }, sentStatuses,
    finishTrack(ended = true) { audio.ended = ended; mediaEvents.get('ended')(); },
    hasTimer: ms => [...timers.values()].some(entry => entry.ms === ms),
    async resolve(index) { playAttempts[index].resolve(); await settle(); },
    runTimer(ms) {
      const timer = [...timers].find(([, entry]) => entry.ms === ms);
      assert.ok(timer, 'missing timer for ' + ms + ' ms');
      timers.delete(timer[0]);
      timer[1].handler();
    },
  };
}

test('an interrupted slow BGM start cannot bypass the live song resume delay', async () => {
  const f = panel();
  f.click();
  f.sing(true);
  f.sing(false, 'pause');
  await f.resolve(0);
  assert.deepEqual(f.reported, []);
  assert.equal(f.audio.paused, true);
  assert.equal(f.playAttempts.length, 1);

  f.runTimer(3000);
  await f.resolve(1);
  assert.deepEqual(f.reported, [true]);
  assert.equal(f.playAttempts[1].src, '/audio/a.wav');
});

test('a pending BGM start stays cancelled after disable and immediate re-enable', async () => {
  const f = panel();
  f.click();
  f.enable(false);
  f.enable(true);
  await f.resolve(0);
  assert.deepEqual(f.reported, []);
  assert.equal(f.audio.paused, true);

  f.click();
  await f.resolve(1);
  assert.deepEqual(f.reported, [true]);
});

test('the transport pause cancels a BGM start that is still loading', async () => {
  const f = panel();
  f.click();
  assert.equal(f.button.textContent, 'bgm.transportPause');
  f.click();
  await f.resolve(0);
  assert.deepEqual(f.reported, []);
  assert.equal(f.audio.paused, true);
  assert.equal(f.button.textContent, 'bgm.transportPlay');
  assert.equal(f.playAttempts.length, 1);
});

test('a viewer show cancels a BGM load and waits for the existing post-show grace period', async () => {
  const f = panel();
  f.emit('overlay-show:settings', { alerts: { timing: { bgm: 'pause' } } });
  f.click();
  f.emit('overlay-show:play', { kind: 'alert', id: 'show' });
  f.emit('overlay-show:clear', { id: 'show' });
  await f.resolve(0);
  assert.deepEqual(f.reported, []);
  assert.equal(f.audio.paused, true);

  f.runTimer(700);
  await f.resolve(1);
  assert.deepEqual(f.reported, [true]);
});

test('disabling BGM retires the interrupted show resume even across a quick re-enable', async () => {
  for (const clearBeforeDisable of [false, true]) {
    const f = panel();
    f.emit('overlay-show:settings', { alerts: { timing: { bgm: 'pause' } } });
    f.click();
    await f.resolve(0);
    f.emit('overlay-show:play', { kind: 'alert', id: 'show' });
    if (clearBeforeDisable) f.emit('overlay-show:clear', { id: 'show' });
    f.enable(false);
    f.enable(true);
    if (!clearBeforeDisable) f.emit('overlay-show:clear', { id: 'show' });
    assert.equal(f.hasTimer(700), false);
    f.runTimer(280);
    assert.deepEqual(f.reported, [true, false]);
    assert.equal(f.playAttempts.length, 1);
  }
});

test('explicit Play after a show ends cancels the redundant automatic restart', async () => {
  const f = panel();
  f.emit('overlay-show:settings', { alerts: { timing: { bgm: 'pause' } } });
  f.click();
  await f.resolve(0);
  f.emit('overlay-show:play', { kind: 'alert', id: 'show' });
  f.emit('overlay-show:clear', { id: 'show' });
  assert.equal(f.hasTimer(700), true);
  f.click();
  await f.resolve(1);
  assert.equal(f.hasTimer(700), false);
  assert.deepEqual(f.reported, [true, false, true]);
});

test('a cancelled handoff clears the prior playing state and ignores its later result', async () => {
  const f = panel();
  f.click();
  await f.resolve(0);
  f.finishTrack();
  assert.equal(f.playAttempts[1].src, '/audio/b.wav');
  f.sing(true);
  f.sing(false, 'pause');
  f.runTimer(3000);
  await f.resolve(2);
  f.playAttempts[1].reject(new Error('Rejected cancelled handoff'));
  await settle();
  assert.deepEqual(f.reported, [true, false, true]);
  assert.equal(f.audio.paused, false);
  assert.equal(f.playAttempts[2].src, '/audio/b.wav');
});

test('a track ending while BGM fades out leaves the live song resume countdown in place', async () => {
  const f = panel();
  f.click();
  await f.resolve(0);
  f.sing(true);
  f.sing(false, 'pause');
  f.finishTrack();
  assert.equal(f.playAttempts.length, 1);
  assert.equal(f.audio.src, '/audio/b.wav');

  f.runTimer(280);
  f.runTimer(3000);
  await f.resolve(1);
  f.finishTrack();
  await f.resolve(2);
  assert.deepEqual(f.playAttempts.map(attempt => attempt.src), ['/audio/a.wav', '/audio/b.wav', '/audio/a.wav']);
  assert.deepEqual(f.reported, [true, false, true]);
});

test('a delayed ended event from a retired media source cannot skip the selected track', async () => {
  const f = panel();
  f.click();
  await f.resolve(0);
  f.next();
  await f.resolve(1);
  f.finishTrack(false);
  assert.equal(f.audio.src, '/audio/b.wav');
  assert.equal(f.playAttempts.length, 2);
});

test('a reconnect reports a missed stop once, after the server supplies current settings', async () => {
  const f = panel();
  f.click();
  await f.resolve(0);
  f.setSocket(null);
  f.click();
  f.runTimer(280);
  f.setSocket('desktop-b');
  f.emit('connection-change', true);
  assert.deepEqual(f.sentStatuses, [{ playing: true }]);
  f.emit('bgm:settings:update', { enabled: true, playing: true });
  f.emit('bgm:settings:update', { enabled: true, playing: true });
  assert.deepEqual(f.sentStatuses, [{ playing: true }, { playing: false, stoppedOnSocket: 'desktop-a' }]);
});

test('the latest disabled settings discard the pending stop from before reconnect', async () => {
  const f = panel();
  f.click();
  await f.resolve(0);
  f.setSocket(null);
  f.click();
  f.runTimer(280);
  f.setSocket('desktop-b');
  f.emit('connection-change', true);
  f.emit('bgm:settings:update', { enabled: false, playing: false });
  f.emit('bgm:settings:update', { enabled: true, playing: true });
  assert.deepEqual(f.sentStatuses, [{ playing: true }]);
});

function server(initialSettings) {
  const module = { exports: {} };
  vm.runInNewContext(read('server/routes/handlers/bgm.js'), {
    module, require: () => ({}),
  });
  const broadcasts = [];
  const io = { emit: (_, data) => broadcasts.push(data) };
  const playState = { bgmSettings: { ...initialSettings } };
  const ctx = { playState, persistState() {} };
  const register = (clientType, id) => {
    const handlers = new Map();
    module.exports(io, { clientType, id, on: (name, handler) => handlers.set(name, handler) }, ctx);
    return handlers;
  };
  return { register, broadcasts };
}

test('a late desktop status cannot mark BGM playing after the phone turns it off', () => {
  const { register, broadcasts } = server({ enabled: true, playing: true });
  const desktop = register('controller', 'desktop');
  const phone = register('remote', 'phone');
  phone.get('bgm:disable')();
  desktop.get('bgm:status')({ playing: true });
  phone.get('bgm:enable')();
  assert.deepEqual(broadcasts.map(data => [data.enabled, data.playing]), [[false, false], [true, false]]);
});

test('a reconnect stop may only clear playback last reported by that panel', () => {
  const { register, broadcasts } = server({ enabled: true, playing: false });
  const panelA = register('controller', 'panel-a');
  const panelB = register('controller', 'panel-b');
  const panelAReconnected = register('controller', 'panel-a-new');
  const panelBReconnected = register('controller', 'panel-b-new');
  panelA.get('bgm:status')({ playing: true });
  panelB.get('bgm:status')({ playing: true });
  panelAReconnected.get('bgm:status')({ playing: false, stoppedOnSocket: 'panel-a' });
  assert.deepEqual(broadcasts.map(data => data.playing), [true]);
  panelBReconnected.get('bgm:status')({ playing: false, stoppedOnSocket: 'panel-b' });
  assert.deepEqual(broadcasts.map(data => data.playing), [true, false]);
});
