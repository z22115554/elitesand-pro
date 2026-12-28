'use strict';

// Local Qt socket exposed by our OBS source plugin. Only the main process resolves
// the pipe and channel. Never send a write to an unpreviewed scene or a second OBS.
const fs = require('node:fs/promises');
const net = require('node:net');
const prefix = '\\\\.\\pipe\\';
const pattern = /^Elitesand-Vocal-Setup-v1-\d+$/;
const outputKinds = ['stream','record','replay','virtualcam'];
const running = info => Array.isArray(info.outputs) ? outputKinds.filter(kind => info.outputs.includes(kind)) : [];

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
      if (body.length > 262144) return finish(); // A long scene list still fits.
      if (body.includes('\n')) {
        try { finish(JSON.parse(body)); } catch { finish(); }
      }
    });
  });
}

function createObsSetup(channel, { list = () => fs.readdir(prefix), send = request } = {}) {
  let pending = false;
  async function perform(selection) {
    const listing = selection?.kind === 'scenes';
    const checking = listing || selection?.kind === 'check';
    if (pending) return {code:'busy'};
    if (!checking) pending = true;
    let sent = false;
    try {
      const names = (await list()).filter(name => pattern.test(name));
      if (names.length !== 1) return { code:names.length ? 'multiple' : 'offline' };
      const [name] = names;
      const info = await send(name, selection ? {action:'check', channel} : {action:'inspect'});
      const {code, scene, id} = info;
      if (selection && code === 'changed') return {code:'outdated'};
      if (code !== 'ready') return {code};
      if (!scene || !id || typeof scene !== 'string' || typeof id !== 'string') return {code:'offline'};
      const target = JSON.stringify([name,id,scene]);
      // An older plugin ignores allowLive and createMic, so it must be updated before any write.
      if (selection && (info.api !== 2 || typeof info.live !== 'boolean' || !Number.isInteger(info.rate) ||
          typeof info.bridge !== 'string')) return {code:'outdated'};
      if (listing) {
        if (info.multi !== true) return {code:'outdated'};
        const reply = await send(name, {action:'scenes', channel});
        if (reply.code !== 'ready' || !Array.isArray(reply.scenes)) return {code:reply.code === 'ready' ? 'offline' : reply.code};
        const scenes = reply.scenes.filter(s => typeof s?.id === 'string' && s.id && typeof s.name === 'string')
          .map(s => ({id:s.id,name:s.name,state:['on','hidden'].includes(s.state) ? s.state : 'off',voice:s.voice === true,current:s.id === id}));
        return {code,scene,target,scenes};
      }
      if (checking) {
        const {live,rate,streamTrack,bridge,trackOk,duplicate,backup,backupLevelDb,backupDevice,canRestore} = info;
        return {code,scene,target,live,outputs:running(info),rate,streamTrack,bridge,trackOk:trackOk===true,duplicate:duplicate===true,
          backup,backupLevelDb,backupGaps:info.backupGaps,backupDevice:typeof backupDevice === 'string' && backupDevice ? 'wasapi:'+backupDevice : '',
          canRestore:canRestore===true,multi:info.multi===true,here:info.here,places:Number.isInteger(info.places) ? info.places : 0};
      }
      if (!selection) return {code,scene,target};
      if (target !== selection.target) return {code:'changed'};
      // The plugin has the last word: it re-reads the outputs right before writing and
      // answers 'live' or 'need_mic' without touching anything until the user has agreed.
      const allowLive = selection.allowLive === true;
      const {input,backup,exclusive} = selection;
      if (selection.kind === 'add' && info.multi !== true) return {code:'outdated'};
      sent = true;
      const result = await send(name, selection.kind === 'restore'
        ? {action:'restore',id,scene,channel,allowLive}
        : selection.kind === 'add' ? {action:'add',id,scene,channel,allowLive,scenes:selection.scenes}
        : {action:'setup',id,scene,channel,exclusive,allowLive,createMic:selection.createMic === true,
          input:input.slice(7), backup:backup.slice(7)});
      if (result.code === 'added') return {code:'added',added:Number(result.added) || 0,
        skipped:Array.isArray(result.skipped) ? result.skipped.filter(n => typeof n === 'string') : []};
      return result.code === 'live' ? {code:'live',outputs:running(result),silent:result.silent === true} : {code:result.code};
    } catch {
      return {code:sent ? 'uncertain' : 'offline'};
    } finally { if (!checking) pending = false; }
  }
  return perform;
}

module.exports = { createObsSetup };
