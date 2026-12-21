'use strict';

// Local Qt socket exposed by our OBS source plugin. Only the main process resolves
// the pipe and channel. Never send a write to an unpreviewed scene or a second OBS.
const fs = require('node:fs/promises');
const net = require('node:net');
const prefix = '\\\\.\\pipe\\';
const pattern = /^Elitesand-Vocal-Setup-v1-\d+$/;

function request(name, data) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(prefix + name);
    const timer = setTimeout(() => finish(), 3500);
    let body = '';
    function finish(value) {
      clearTimeout(timer);
      socket.destroy();
      if (typeof value?.code === 'string') resolve(value);
      else reject(new Error('OBS not ready'));
    }
    socket.setEncoding('utf8');
    socket.once('connect', () => socket.write(JSON.stringify(data) + '\n'));
    socket.once('error', () => finish());
    socket.once('end', () => finish());
    socket.on('data', chunk => {
      body += chunk;
      if (body.length > 4096) return finish();
      if (body.includes('\n')) {
        try { finish(JSON.parse(body)); } catch { finish(); }
      }
    });
  });
}

function createObsSetup(channel, { list = () => fs.readdir(prefix), send = request } = {}) {
  let pending = false;
  async function perform(selection) {
    const checking = selection?.kind === 'check';
    if (pending) return {code:'busy'};
    if (!checking) pending = true;
    try {
      const names = (await list()).filter(name => pattern.test(name));
      if (names.length !== 1) return { code:names.length ? 'multiple' : 'offline' };
      const [name] = names;
      const info = await send(name, checking ? {action:'check', channel} : {action:'inspect'});
      const {code, scene, id} = info;
      if (checking && code === 'changed') return {code:'outdated'};
      if (code !== 'ready') return {code};
      if (!scene || !id || typeof scene !== 'string' || typeof id !== 'string') return {code:'offline'};
      const target = JSON.stringify([name,id,scene]);
      if (checking) {
        if (typeof info.live !== 'boolean' || !Number.isInteger(info.rate) || typeof info.bridge !== 'string')
          return {code:'outdated'};
        const {live,rate,streamTrack,bridge,trackOk,duplicate,backup,backupLevelDb,backupDevice,canRestore} = info;
        return {code,scene,target,live,rate,streamTrack,bridge,trackOk:trackOk===true,duplicate:duplicate===true,
          backup,backupLevelDb,backupGaps:info.backupGaps,backupDevice:typeof backupDevice === 'string' && backupDevice ? 'wasapi:'+backupDevice : '',
          canRestore:!live && canRestore===true};
      }
      if (!selection) return {code,scene,target};
      if (target !== selection.target) return {code:'changed'};
      if (selection.kind === 'restore') {
        const restored = await send(name, {action:'restore',id,scene,channel});
        return {code:restored.code};
      }
      const {input,backup,exclusive} = selection;
      const result = await send(name, {action:'setup',id,scene,channel,exclusive,
        input:input.slice(7), backup:backup.slice(7)});
      return {code:result.code};
    } catch {
      return {code:selection && !checking ? 'uncertain' : 'offline'};
    } finally { if (!checking) pending = false; }
  }
  return perform;
}

module.exports = { createObsSetup };
