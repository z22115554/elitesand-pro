'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scan } = require('./scanner');
const { build } = require('./graph');
const { parse, render } = require('./cli');

const web = 'public/js/panel.js';
const server = 'server/action.js';
test('stage paths cover the performer, program output and native build on either side of a cut', () => {
  const { tracked } = require('./repository');
  const guide = require('./flows').find(x => x.id === 'stage');
  const paths = guide.nodes.flatMap(n => n.files);
  for (const p of ['live-stage/performer.js', 'live-stage/engine/theatre.js',
    'live-stage/integrations/obs/pgm.js', 'live-stage/integrations/spout/build-native.cmd', 'tools/package-live-stage.js']) {
    assert.ok(tracked(p) && paths.includes(p), p);
  }
  assert.equal(tracked('live-stage/integrations/spout/build/stage_gpu.node'), false);
});

test('removing one GPU channel listener keeps the other direction visible', () => {
  const a = 'live-stage/integrations/host/gpu-preload.cjs';
  const b = 'live-stage/integrations/host/stage-gpu.cjs';
  const previous = { [a]: "ipcRenderer.on('stage-port', receive);ipcRenderer.send('stage-gpu-enable', true)",
    [b]: "desk.webContents.postMessage('stage-port', null, ports);ipcMain.on('stage-gpu-enable', start)" };
  const result = change(previous, { ...previous, [a]: "ipcRenderer.send('stage-gpu-enable', true)" });
  assert.deepEqual(result.warnings.map(w => w.id), ['renderer/stage-port']);
  assert.equal(result.warnings[0].refs[0].file, a);
});

const before = {
  [web]: "SocketClient.sendWithCallback('x:y', payload, done); SocketClient.on('x:y', render);",
  [server]: "socket.on('x:y', save); io.to(room).emit('x:y', payload);",
};
function change(old, next) {
  const files = obj => new Map(Object.entries(obj).map(([file, js]) => [file, scan(file, js)]));
  const keys = [...new Set([...Object.keys(old), ...Object.keys(next)])];
  return build({ before: files(old), files: files(next), changes: keys.filter(k => old[k] !== next[k]) });
}

test('direction, helpers and transport remain separate even when the event name is identical', () => {
  const result = change(before, { ...before, [server]: "emitToAccessRooms(io, 'x:y', data); ipcMain.handle('x:y', fn);" });
  assert.deepEqual(result.warnings.map(w => w.id), ['command/x:y', 'invoke/x:y']);
  assert.equal(result.groups.find(g => g.type === 'broadcast').refs.length, 2);
});

test('deleting one of multiple subscribers is visible, including the old source line', () => {
  const old = { ...before, 'public/js/widget.js': "\nSocketClient.on('x:y', fn)" };
  const { warnings } = change(old, before);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].refs[0].file, 'public/js/widget.js');
  assert.equal(warnings[0].refs[0].line, 2);
});

test('comments, dynamic keys and non-socket emitters do not create matches', () => {
  const file = scan(web, "// SocketClient.on('x:y', handler)\nSocketClient.on(name, fn); stream.emit('x:y');");
  assert.equal(file.endpoints.length, 0);
  assert.equal(file.dynamic.length, 1);
  assert.ok(scan(server, 'function (').error);
});

test('existing one-sided names and line shifts are not new warnings', () => {
  const old = { ...before, [server]: before[server] + "socket.on('legacy', fn);" };
  const data = change(old, { ...old, [web]: '\n' + before[web] });
  assert.deepEqual(data.warnings, []);
  assert.deepEqual(data.diff[0].ids, []);
});

test('field clues never become false claims about execution', () => {
  const data = change({}, { [server]: 'p.currentTrackStarted = true;', [web]: 'render(p.currentTrackStarted);' });
  assert.equal(data.groups[0].paired, false);
  assert.deepEqual(data.warnings, []);
});

test('shared forwarding and previously resolved imports are independently checked', () => {
  const file = 'public/js/socket-client.js';
  const old = { [file]: 'socket.onAny(fn)', [web]: "require('./socket-client')", 'public/index.html': '<script src="/js/socket-client.js?v=1"></script>' };
  const { warnings } = change(old, { [web]: old[web], 'public/index.html': old['public/index.html'] });
  assert.equal(warnings.filter(w => w.id === 'import/' + file).length, 2);
  assert.ok(warnings.some(w => w.id === 'bridge/socket.onAny'));
});

test('HTTP method and IPC calling convention are part of the connection', () => {
  const data = change({}, {
    [web]: "PinAuth.fetchWithPin('/api/song?a=1',{method:'POST'}); ipcRenderer.invoke('alpha');",
    'server/routes/api.js': "router.get('/song', read); ipcMain.on('alpha', fn);",
  });
  assert.deepEqual(data.warnings.map(w => w.id).sort(), ['http/GET /api/song', 'http/POST /api/song', 'invoke/alpha', 'ipc/alpha']);
});

test('local report escapes embedded data and confines the output name', () => {
  const html = render({ name: '</script><b>test</b>' });
  assert.ok(!html.includes('</script><b>test'));
  assert.throws(() => parse(['--name', '../bad']));
  assert.throws(() => parse(['--base', '--help']));
});

test('Socket transport events are not application commands, both conditional names are traced', () => {
  const data = change({}, {
    [web]: "SocketClient.send(on ? 'panel:show' : 'panel:hide');",
    [server]: "socket.on('close', fn); socket.on('panel:show', fn); socket.on('panel:hide', fn);",
  });
  assert.deepEqual(data.groups.map(g => g.key), ['panel:hide','panel:show']);
  assert.deepEqual(data.warnings, []);
});

test('audience routes do not collide with YouTube imports or other API subrouters', () => {
  const audience = 'server/routes/api/audience.js';
  const designs = 'server/routes/api/alert-designs.js';
  const base = { [audience]:"router.post('/youtube', fn);", [designs]:"router.get('/:id/export', fn);" };
  const result = change(base, { ...base, [web]:
    "fetch('/api/audience/youtube',{method:'POST'}); fetch(`/api/alert-designs/${encodeURIComponent(id)}/export`);" });
  assert.deepEqual(result.groups.map(g=>g.key).sort(), ['GET /api/alert-designs/:id/export', 'POST /api/audience/youtube']);
  assert.ok(result.groups.every(g=>g.refs.length===2));
  const { tracked } = require('./repository');
  const guide = require('./flows').find(f=>f.id==='audience');
  for(const file of guide.nodes.flatMap(n=>n.files)) assert.ok(tracked(file),file);
});

test('audience control helpers trace PIN-protected reads and writes separately from live signals', () => {
  const result = change({}, {
    'public/js/app-audience.js': "request(); PanelConfirm.request({}); SocketClient.on('overlay-show:status',fn);",
    'public/js/audience-hub.js': "api.request('/overview'); api.request('/stop-all',{});",
    'public/js/audience-channels.js': "api.persist('/channel',body,after);",
    'server/routes/api/audience.js': "router.get('/',fn); router.get('/overview',fn); router.post('/stop-all',fn); router.post('/channel',fn);",
    'server/services/overlay-show.js': "send('overlay-show:status', status());",
  });
  assert.deepEqual(result.groups.map(g=>g.key).sort(), ['GET /api/audience','GET /api/audience/overview',
    'POST /api/audience/channel','POST /api/audience/stop-all','overlay-show:status']);
  assert.ok(result.groups.every(g=>g.refs.length===2));
});

test('encoded path parameters match the route shape, arbitrary path segments stay dynamic', () => {
  const base = { 'server/routes/api.js': "router.post('/items/:item/run', fn);" };
  const data = change(base, { ...base, [web]:
    "fetch(`/api/items/${encodeURIComponent(player.id)}/run`, {method:'POST'}); fetch(`/api/${path}`);" });
  assert.deepEqual(data.diff[0].ids, ['http/POST /api/items/:item/run']);
  assert.equal(data.groups[0].refs.length, 2);
  assert.equal(data.dynamic.length, 1);
  assert.deepEqual(data.warnings, []);
});

test('a disappearing field clue is distinguished from loss of an event endpoint', () => {
  const old = { [web]: 'display(x.entryId);', [server]: 'p.entryId = 5;' };
  const data = change(old, { ...old, [web]: 'display(x.id);' });
  assert.deepEqual(data.warnings.map(w => w.id), ['field/entryId']);
  assert.equal(data.warnings[0].refs[0].file, web);
});

test('one use can disappear inside the same function even if the file still consumes the field', () => {
  const old = { [web]: 'function read(x) {\n  if (x.isPlaying === false) return 0;\n  return x.isPlaying === true;\n}' };
  const now = { [web]: 'function read(x) { return x.isPlaying === true; }' };
  const { warnings } = change(old, now);
  assert.deepEqual(warnings.map(w => w.id), ['field/isPlaying']);
  assert.deepEqual(warnings[0].refs.map(r => r.line), [2]);
});

test('moving repeated calls to one line is not a missing connection', () => {
  const old = { [web]: "SocketClient.on('x:y', a);\nSocketClient.on('x:y', b);" };
  const data = change(old, { [web]: old[web].replace('\n', ' ') });
  assert.deepEqual(data.warnings, []);
  assert.deepEqual(data.diff[0].ids, []);
});

test('guide paths report stale keys without turning a past behavior into a condition', () => {
  const files = new Map([[web, scan(web, "SocketClient.on('new', paint)")]]);
  const guide = { short: 'Widget', nodes: [{ files: [web], keys: ['old'], name: 'View' }], tests: /widget/ };
  const map = build({ files, before: files, changes: [] }, [guide]);
  assert.deepEqual(map.flows[0].nodes[0].unlinked, ['old']);
  assert.equal(map.errors.length, 1);
  assert.deepEqual(map.warnings, []);
});
