'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { atomicWriteRaw } = require('../atomic-store-file');
const { createSealedCredentialFile } = require('../sealed-credential-file');
const { getCredentialVault } = require('../credential-vault');
const { createOsSecureStorage } = require('../os-secure-storage');

function requireInput(value) {
  if (!value) throw Object.assign(new Error('INVALID_YOUTUBE'),{code:'INVALID_YOUTUBE',status:400});
}

// Project to a strict allowlist before using, storing or restoring anything.
// The renderer cannot supply a network address, a path, or plugin contents.
function options(body) {
  const source = body?.source;
  const remember = body?.remember === true;
  if (source === 'manual') {
    const {videoId,apiKey} = body;
    requireInput(typeof videoId==='string' && /^[\w-]{11}$/.test(videoId) &&
      typeof apiKey==='string' && /^[\w-]{8,128}$/.test(apiKey) && !remember);
    return {source,videoId,apiKey};
  }
  if (source === 'streamelements') {
    const {token, tokenType='apikey'} = body;
    requireInput(['apikey','jwt','oauth2'].includes(tokenType) &&
      typeof token==='string' && /^[\x21-\x7e]{8,4096}$/.test(token));
    return {source,token,tokenType,remember};
  }
  requireInput(source==='onecomme' || source==='streamerbot');
  const port = body.port ?? (source==='onecomme'?11180:8080);
  requireInput(Number.isInteger(port) && port>0 && port<=65535);
  if (source==='onecomme') return {source,port,remember};
  const password = body.password ?? '';
  requireInput(typeof password==='string' && password.length<=4096 && !/[\x00-\x1f]/.test(password));
  return {source,port,password,remember};
}

function preferences({directory,storage=getCredentialVault().active ?
  createOsSecureStorage({unrefTimers:true}):null}) {
  const file = path.join(directory,'youtube-live-source.json');
  const sealed = createSealedCredentialFile({
    file:path.join(directory,'youtube-source-auth.sealed'),purpose:'youtube-source',
  });
  function forget() {
    try { fs.unlinkSync(file); } catch (err) {
      if (err.code!=='ENOENT') return false;
    }
    return !sealed.exists() || sealed.remove();
  }
  // A single small marker commits the connection only after the system vault
  // has confirmed the ciphertext. It contains no identifiers or credentials.
  async function save(config,stillWanted) {
    if (!stillWanted()) return false;
    const {source,port,password,token} = config;
    const secure = !!(password || token);
    if (secure) {
      if (!storage) return false;
      const result = await sealed.write(storage,config,{stillWanted});
      if (result.state!=='ok' || !stillWanted()) return false;
    }
    fs.mkdirSync(directory,{recursive:true});
    atomicWriteRaw(file,JSON.stringify({source,port,secure}),{mode:0o600});
    return true;
  }
  async function read() {
    const marker = JSON.parse(fs.readFileSync(file,'utf8'));
    if (!['onecomme','streamerbot','streamelements'].includes(marker.source)) throw Error('storage');
    if (!marker.secure) return options({source:marker.source,port:marker.port,remember:true});
    if (!storage) throw Error('storage');
    const result = await sealed.read(storage);
    if (result.state!=='ok' || result.document?.source!==marker.source || result.document.port!==marker.port)
      throw Error('storage');
    return options({...result.document,remember:true});
  }
  return {read,save,forget,exists:()=>fs.existsSync(file),available:async()=>!!storage && await storage.probe()};
}

module.exports = { options, preferences };
