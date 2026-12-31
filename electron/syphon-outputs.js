'use strict';

const path = require('node:path');
const settings = require('./spout-settings');
const {createSpoutDisplayOutput} = require('./spout-display-output');
const {PROGRAM, SETLIST, publisher, loadSyphon} = require('./syphon');

function normalize(input = {}) {
  const {senderName, width, height, fps} = settings.normalize(input);
  const front = {senderName:senderName.trim(),width,height,fps};
  const back = settings.normalizeBack(input.back);
  const setlist = settings.normalizeBack({senderName:SETLIST,...input.setlist});
  const names = [PROGRAM,front.senderName,back.senderName,setlist.senderName].map(x => x.trim().toLowerCase());
  if (names.includes('') || new Set(names).size !== names.length)
    throw Error('Syphon 輸出名稱請勿重複或留白。');
  return {front,back,setlist};
}

function createOutputs({BrowserWindow, userData, fs, getPort, load = loadSyphon, display = createSpoutDisplayOutput}) {
  const file = path.join(userData, 'syphon-output.json');
  let config, active = null, pending = Promise.resolve(), operations = 0;
  const outputs = new Map();
  try { config = normalize(JSON.parse(fs.readFileSync(file,'utf8'))); }
  catch { config = normalize(); }

  function options(input) {
    return normalize({...config.front, back:config.back, setlist:config.setlist, ...input});
  }
  function save(input) {
    const next = options(input);
    const tmp = file + '.' + process.pid + '.tmp';
    fs.mkdirSync(userData,{recursive:true});
    fs.writeFileSync(tmp,JSON.stringify({...next.front,back:next.back,setlist:next.setlist}) + '\n');
    fs.renameSync(tmp,file);
    config = next;
    return config.front;
  }
  const state = key => outputs.get(key)?.getStatus() || {state:'idle'};
  function status() {
    return {available:true, transport:'syphon', options:config.front, output:state('front'),
      back:{options:config.back,output:state('back')},
      setlist:{options:config.setlist,output:state('setlist')}};
  }
  function serialize(fn) {
    operations++;
    const job = pending.then(fn);
    pending = job.catch(()=>{}).finally(()=>{ operations--; });
    return job;
  }
  async function close() {
    active = null;
    const results = await Promise.allSettled(Array.from(outputs.values(), output => output.stop()));
    outputs.clear();
    const failure = results.find(x => x.status === 'rejected');
    if (failure) throw failure.reason;
  }
  function start(input, persist = true) {
    return serialize(async () => {
      const next = options(input);
      const key = JSON.stringify(next);
      if (active === key && Array.from(outputs.values()).every(o => ['running','starting'].includes(o.getStatus().state)))
        return state('front');
      const native = load();
      if (!native.supported()) throw Error('Syphon 需要支援 Metal 的 Mac。');
      if (persist) save(input);
      await close();
      try {
        for (const [layer, slot, displayPath] of [
          ['front',0,'/display?output=spout'],
          ['back',1,'/display?output=spout&layer=back'],
          ['setlist',2,'/setlist'],
        ]) {
          if (layer !== 'front' && !next[layer].enabled) continue;
          const output = display({BrowserWindow,port:getPort(),...next.front,senderName:next[layer].senderName,
            displayPath, addon:publisher(native,slot), syphon:true});
          outputs.set(layer,output);
          await output.start();
        }
        active = key;
        return state('front');
      } catch (error) {
        await close();
        throw error;
      }
    });
  }
  return {save, start, status, stop:() => serialize(close), busy:() => !!(operations || outputs.size)};
}

module.exports = { createOutputs, normalize };
