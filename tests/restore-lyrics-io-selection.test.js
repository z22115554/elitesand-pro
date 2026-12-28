'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function cut(s,a,b){const p=s.indexOf(a),q=s.indexOf(b,p+a.length);assert.ok(p>=0&&q>p,a);return s.slice(p,q);}
function load(f,deps={}){
 const mod={exports:{}};
 vm.runInThisContext('(function(module,require,setTimeout,clearTimeout){'+read(f)+'\n})',{filename:f})(mod,
 n=>{assert.ok(Object.hasOwn(deps,n),f+': '+n);return deps[n];},()=>0,()=>{});
 return mod.exports;
}
const log={createLogger:()=>({info(){},warn(){},error(){},debug(){}})};
const trackSchema=load('server/utils/track-schema.js',{path,crypto});
const broadcast=load('server/utils/socket-broadcast.js');
const app=read('server/state/app-state.js');
const restoreInAppState=vm.runInThisContext('(function(libraryStore,MAX_PLAYLIST_SIZE,sanitizeTrack,sanitizeParsedLyrics){'
 + cut(app,'const LYRIC_FIELDS =', '// OBS / setlist renderers') + cut(app,'  // 狀態還原與持久化', '  /**\n   * state.json')
 + "return {restore:restorePersistedPlaylist,recover:typeof recoverUnreadableRestoredLyrics === 'function' ? recoverUnreadableRestoredLyrics : undefined};})");
const lyricVersion={lyrics:"[00:02]synthetic one\n[00:03]synthetic two", parsedLyrics:[{time:2000,duration:1000,text:'synthetic one'},{time:3000,duration:1200,text:'synthetic two'}]};
const slim={id:'synthetic_id',title:'synthetic track',filename:'synthetic.wav',lyricsType:'lrc',lyricsSource:'lrcred',source:'local'};
const saved={...slim,entryId:'synthetic_row'};
function run(startErr,{fallback=false, manual=false,persistent=false,explicitNull=false,ownerChanged=false,otherSource=false,rowReplaced=false}={}){
 const events=[], routes=new Map(), readCodes=[];
 const io={emit(){},to(room){return{emit:(event,payload)=>events.push({room,event,payload})}}};
 const socket={id:'synthetic',clientType:'controller',on:(event,fn)=>routes.set(event,fn),emit:()=>assert.fail('unexpected audio error')};
 const dir='/only-synthetic-reads', data=dir+'/data', downloads=dir+'/audio';
 const filename=path.join(data,'library-lyrics',crypto.createHash('sha256').update(slim.id).digest('hex').slice(0,40)+'.json');
 let unreadable=startErr, readAttempts=0;
 const lib=load('server/services/library-store.js',{path,crypto,
  fs:{existsSync:p=>p===path.join(downloads,slim.filename),readFileSync(p){
    assert.equal(p,filename,'only the source’s lyric sidecar can be read');
    readAttempts++;
    if(unreadable){readCodes.push(unreadable);if(unreadable==='corrupt')return '{';throw Object.assign(Error('inert failure'),{code:unreadable});}
    readCodes.push('ok');return JSON.stringify({id:slim.id,...lyricVersion});
  },statSync(p){assert.equal(p,path.join(downloads,slim.filename));return {isFile:()=>true,size:5};}},
  '../utils/logger': log, '../utils/app-paths':{dataDir:data,downloadsDir:downloads}, './json-store':{createJsonStore:()=>({load:()=>({[slim.id]:{...slim}}),save:()=>assert.fail('unexpected store write')}),atomicWrite(){assert.fail('unexpected real write')}},
  '../utils/exit-hooks':{onExit(){}}, '../utils/track-schema':trackSchema,
  '../utils/japanese-song':load('server/utils/japanese-song.js')
 });
 const pendingManual=manual?new Map([[slim.id,{lyrics:'manual authority',lyricsType:'txt',parsedLyrics:[{time:0,text:'manual authority'}]}]]):new Map();
 const {restore,recover}=restoreInAppState(lib,trackSchema.MAX_PLAYLIST_SIZE,trackSchema.sanitizeTrack,trackSchema.sanitizeParsedLyrics);
 const [row]=restore([fallback?{...saved,lyrics:'legacy inline',parsedLyrics:[{time:0,text:'legacy inline'}]}:explicitNull?{...saved,lyrics:null,parsedLyrics:null}:otherSource?{...saved,lyricsSource:'paxsenix'}:saved]);
 if(!persistent)unreadable=null;
 if(ownerChanged)lib.updateMeta(slim.id,{lyrics:'[00:04]new library revision',parsedLyrics:[{time:4000,text:'new library revision'}]});
 const ctx={playState:{playlist:[rowReplaced?{...row}:row],currentTrack:null},trackOffsets:new Map(),trackPitch:new Map(),trackSpeed:new Map(),
  manualLyricsCache:pendingManual, getEffectiveLyrics:id=>pendingManual.get(id)||null,
  persistState(){},emitSetlist(){},recordSessionSong(){},broadcastState(){},recoverUnreadableRestoredLyrics:recover};
 load('server/routes/handlers/playback.js',{'../../utils/logger':log,'../../services/library-store':lib,
  '../../utils/track-schema':trackSchema,'../../utils/socket-broadcast':broadcast,
  '../../services/romanizer':{needsRomanization:()=>false,needsFurigana:()=>false,addRomanization:()=>assert.fail('unexpected worker')},
  '../../services/usage-telemetry':{recordIncident:()=>assert.fail('unexpected telemetry')},
  '../../../public/js/lyric-template-defaults':{TEMPLATE_IDS:[]},
  '../emergency-hide':{setEmergencyHide(){}},'../../../public/js/playback-sequence':load('public/js/playback-sequence.js')
 })(io,socket,ctx);
 const play=()=>{events.length=0;routes.get('play:track')({...saved,autoplay:false});
 return events.find(x=>x.event==='play:track'&&x.room==='access:read-only')?.payload;};
 const first=play(), second=play();assert.ok(first&&second,'normal play reaches OBS');
 return {playReads:readCodes.slice(),readAttempts,first:first.lyrics,firstLine:first.parsedLyrics?.[0]?.text,
   second:second.lyrics,secondLine:second.parsedLyrics?.[0]?.text,library:lib.getEntry(slim.id)?.lyrics};
}
for (const code of ['EBUSY', 'EIO', 'EACCES']) {
 test(`startup ${code}: the existing restored row can receive its readable lyrics at first selection`, () => {
  const result = run(code);
  assert.equal(result.library, lyricVersion.lyrics, 'the original library lyrics are complete and readable');
  assert.equal(result.first, lyricVersion.lyrics);
  assert.equal(result.firstLine, 'synthetic one');
  assert.equal(result.second, lyricVersion.lyrics);
  assert.deepEqual(result.playReads, [code, 'ok', 'ok'], 'only one additional recovery read');
 });
}

test('ordinary startup keeps its existing deferred-words path', () => {
 const result = run(null);
 assert.equal(result.first, lyricVersion.lyrics);
 assert.equal(result.firstLine, 'synthetic one');
 assert.equal(result.secondLine, 'synthetic one');
 assert.deepEqual(result.playReads, ['ok', 'ok', 'ok']);
});

test('startup preserves existing inline fallback and explicit user lyrics', () => {
 const fallback = run('EIO', {fallback:true});
 const manual = run('EIO', {manual:true});
 const explicitEmpty = run('EIO', {explicitNull:true});
 assert.equal(fallback.first, 'legacy inline');
 assert.equal(fallback.firstLine, 'legacy inline');
 assert.equal(manual.first, 'manual authority');
 assert.equal(manual.firstLine, 'manual authority');
 assert.equal(explicitEmpty.first, null);
 assert.deepEqual(fallback.playReads, ['EIO', 'ok']);
 assert.deepEqual(manual.playReads, ['EIO', 'ok']);
 assert.deepEqual(explicitEmpty.playReads, ['EIO', 'ok']);
});

test('real absence and malformed sidecar are not selected for transient I/O recovery', () => {
 for (const code of ['ENOENT', 'corrupt']) {
  const result = run(code);
  assert.equal(result.first, null);
  assert.equal(result.second, null);
  assert.deepEqual(result.playReads, [code, 'ok']);
 }
});

test('different source, changed library entry or replacement row never takes the old recovery hint', () => {
 for (const options of [{otherSource:true}, {ownerChanged:true}, {rowReplaced:true}]) {
  const result = run('EIO', options);
  assert.equal(result.first, null);
  assert.equal(result.second, null);
  assert.deepEqual(result.playReads, ['EIO', 'ok']);
  if (options.ownerChanged) assert.equal(result.library, '[00:04]new library revision');
 }
});

test('a still unreadable file does not block selection or invent lyrics', () => {
 const result = run('EIO', {persistent:true});
 assert.equal(result.first, null);
 assert.equal(result.second, null);
 assert.equal(result.library, null);
 assert.ok(result.readAttempts <= 4, 'at most one extra read across both selections');
});
