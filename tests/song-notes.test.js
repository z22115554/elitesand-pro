'use strict';

// 歌曲筆記（主播私用）：存讀、清理、只推給主播端
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

function runIsolated(script) {
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-song-notes-'));
  try {
    const result = spawnSync(process.execPath, ['-e', script, root], {
      encoding: 'utf8', timeout: 20000,
      env: { ...process.env, ELITESAND_DATA_DIR: tempData, ELITESAND_DOWNLOADS_DIR: path.join(tempData, 'dl'), ELITESAND_LOGS_DIR: path.join(tempData, 'logs') },
    });
    assert.equal(result.status, 0, result.stderr);
    return { out: JSON.parse(result.stdout.split('__RESULT__')[1]), file: path.join(tempData, 'song-notes.json'), tempData };
  } catch (error) {
    fs.rmSync(tempData, { recursive: true });
    throw error;
  }
}

test('歌曲筆記：整首與逐句分開更新、清掉控制字元與超長內容、兩者都清空就刪掉紀錄、會落盤', () => {
  const { out, file, tempData } = runIsolated(`
    const path = require('path');
    const notes = require(path.join(process.argv[1], 'server/services/song-notes'));
    const a = notes.set('aaaaaaaaaaa', { songNote: ' 降 2 Key\\r\\n唱完謝謝小明\\u0007 ' });
    const b = notes.set('aaaaaaaaaaa', { lines: [
      { time: 12000.4, text: '第二句', note: '換氣' },
      { time: 3000, text: '第一句', note: 'x'.repeat(500) },
      { time: 5000, text: '空的', note: '   ' },
      { time: 'abc', text: '壞的', note: '壞' },
      { time: 12000, text: '第二句', note: '重複的不收' },
    ] });
    const keepSong = notes.get('aaaaaaaaaaa').songNote;
    const invalid = notes.set('', { songNote: 'x' });
    notes.set('bbbbbbbbbbb', { songNote: '暫時的' });
    notes.set('bbbbbbbbbbb', { songNote: '' });
    notes.saveNow();
    process.stdout.write('__RESULT__' + JSON.stringify({ a, b, keepSong, invalid, empty: notes.get('bbbbbbbbbbb'), missing: notes.get('zzz') }));
  `);
  try {
    assert.equal(out.a.songNote, '降 2 Key\n唱完謝謝小明', '保留換行、去掉控制字元');
    assert.deepEqual(out.b.lines.map((l) => [l.time, l.text, l.note.length]), [[3000, '第一句', 200], [12000, '第二句', 2]], '依時間排序、截長、丟掉空的／壞的／重複的');
    assert.equal(out.keepSong, '降 2 Key\n唱完謝謝小明', '只改逐句不會動到整首');
    assert.equal(out.invalid, null);
    assert.deepEqual(out.empty, { songNote: '', lines: [], updatedAt: 0 });
    assert.deepEqual(out.missing.lines, []);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const doc = saved.data || saved;
    const stored = (doc.notes || doc).aaaaaaaaaaa || JSON.stringify(saved).includes('aaaaaaaaaaa');
    assert.ok(stored, '要落盤');
    assert.ok(!JSON.stringify(saved).includes('bbbbbbbbbbb'), '清空的那首不留紀錄');
  } finally {
    fs.rmSync(tempData, { recursive: true });
  }
});

test('歌曲筆記：更新只推給主播端房間，絕不 io.emit 到 OBS', () => {
  const { out, tempData } = runIsolated(`
    const path = require('path');
    const register = require(path.join(process.argv[1], 'server/routes/handlers/song-notes'));
    const rooms = []; const globalEmits = []; const events = new Map();
    const io = { to(room) { return { emit(event) { rooms.push([room, event]); } }; }, emit(event) { globalEmits.push(event); } };
    register(io, { on(event, handler) { events.set(event, handler); } });
    let setAck = null; let getAck = null; let badAck = null;
    events.get('song-notes:set')({ trackId: 'aaaaaaaaaaa', songNote: '換氣' }, (r) => { setAck = r; });
    events.get('song-notes:get')({ trackId: 'aaaaaaaaaaa' }, (r) => { getAck = r; });
    require(path.join(process.argv[1], 'server/services/song-notes')).saveNow();
    events.get('song-notes:set')({ trackId: 'aaaaaaaaaaa' }, (r) => { badAck = r; });
    process.stdout.write('__RESULT__' + JSON.stringify({ rooms, globalEmits, setAck, getAck, badAck }));
  `);
  fs.rmSync(tempData, { recursive: true });
  const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');
  assert.deepEqual(out.rooms, [[CONTROL_ROOM, 'song-notes:updated']]);
  assert.deepEqual(out.globalEmits, []);
  assert.equal(out.setAck.ok, true);
  assert.equal(out.getAck.notes.songNote, '換氣');
  assert.deepEqual(out.badAck, { ok: false, error: 'invalid' });
});

test('歌曲筆記：唯讀端不能讀寫、只在非唯讀 socket 註冊、不放進 track／播放清單、跟唱視圖已接上', () => {
  // CI 的 Windows checkout 是 CRLF，下面比對含換行的字串前先統一成 LF
  const handler = fs.readFileSync(path.join(root, 'server/routes/socket-handler.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = handler.indexOf('const READ_ONLY_EVENTS');
  const readOnly = handler.slice(start, handler.indexOf(']);', start));
  assert.ok(!readOnly.includes('song-notes'), 'OBS／唯讀端不可讀寫筆記');
  const guarded = handler.slice(handler.indexOf('if (!socket.readOnly) {\n      registerPlaybackHandlers'));
  assert.ok(guarded.indexOf('registerSongNotesHandlers(io, socket)') > 0, '要在非唯讀區塊裡註冊');
  const schema = fs.readFileSync(path.join(root, 'server/utils/track-schema.js'), 'utf8');
  assert.ok(!/songNote|lineNotes/.test(schema), '筆記不可放進 track（會跟著播放清單廣播到唯讀端）');
  const prompter = fs.readFileSync(path.join(root, 'public/js/prompter.js'), 'utf8');
  assert.ok(prompter.includes("'song-notes:get'") && prompter.includes("SocketClient.on('song-notes:updated'"));
  for (const page of ['display', 'setlist']) {
    const html = fs.readFileSync(path.join(root, `public/${page}.html`), 'utf8');
    assert.ok(!html.includes('song-notes'), `${page} 不可碰筆記`);
  }
  const html = fs.readFileSync(path.join(root, 'public/prompter.html'), 'utf8');
  assert.ok(html.includes('data-new-feature="song-notes"'));
  assert.match(fs.readFileSync(path.join(root, 'public/js/new-badges.js'), 'utf8'), /'song-notes': '\d{4}-\d{2}-\d{2}'/);
});

test('跟唱視圖：遲到的筆記儲存回覆只能更新原本那次選歌', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(root, 'public/js/prompter.js'), 'utf8');
  const between = (from, to) => {
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  const status = [];
  const pending = [];
  const setup = between('  let notes = ', '  let songNoteTimer');
  const methods = between('  function sendNotes(', '  function flushSongNote(')
    + between('  function ensureNotesFor(', "  SocketClient.on('connection-change', (connected)");
  const { ensureNotesFor, sendNotes } = vm.runInNewContext(
    setup + 'let songNoteDirty = false;\n' + methods + '\n({ ensureNotesFor, sendNotes })',
    {
      notesDom: { song: null },
      flushSongNote() {},
      renderNotesPanel() {},
      setNotesStatus(key) { status.push(key); },
      SocketClient: {
        sendWithCallback(event, payload, callback) {
          if (event === 'song-notes:set') pending.push({ trackId: payload.trackId, callback });
        },
      },
    },
  );

  ensureNotesFor('A');
  sendNotes({ songNote: 'old A' });
  ensureNotesFor('B');
  sendNotes({ songNote: 'new B' });
  const [oldA, newB] = pending;
  newB.callback({ ok: true, trackId: 'B', notes: { songNote: 'new B', lines: [] } });
  assert.equal(status.at(-1), 'prompter.notes.saved');
  oldA.callback({ ok: false, code: 'TIMEOUT' });
  assert.equal(status.at(-1), 'prompter.notes.saved', 'A 的失敗不可蓋掉 B 的成功');

  sendNotes({ songNote: 'old B' });
  const oldB = pending.at(-1);
  ensureNotesFor('A');
  ensureNotesFor('B');
  sendNotes({ songNote: 'current B' });
  const currentB = pending.at(-1);
  assert.deepEqual(pending.map(({ trackId }) => trackId), ['A', 'B', 'B', 'B']);
  oldB.callback({ ok: true, trackId: 'B', notes: { songNote: 'old B', lines: [] } });
  assert.equal(status.at(-1), 'prompter.notes.saving', '即使回到同一首，前一次儲存不能冒充這次的結果');
  currentB.callback({ ok: false, code: 'TIMEOUT' });
  assert.equal(status.at(-1), 'prompter.notes.failed', '這次真的失敗仍需提醒');
});

test('歌曲筆記：寫入失敗不回已儲存，保留編輯後可重試並落盤', () => {
  const { out, tempData } = runIsolated(`
    const fs = require('fs'), path = require('path');
    const notes = require(path.join(process.argv[1], 'server/services/song-notes'));
    const register = require(path.join(process.argv[1], 'server/routes/handlers/song-notes'));
    const file = path.join(process.env.ELITESAND_DATA_DIR, 'song-notes.json');
    notes.set('a', { songNote: 'old' });
    if (!notes.saveNow()) throw new Error('could not seed the fixture');

    const events = new Map(), replies = [], pushed = [];
    register({ to(room) { return { emit(event) { pushed.push([room, event]); } }; } },
      { on(event, cb) { events.set(event, cb); } });
    const set = (trackId, songNote) => events.get('song-notes:set')({ trackId, songNote }, reply => replies.push(reply));
    const read = () => JSON.parse(fs.readFileSync(file, 'utf8')).notes;
    const write = fs.writeFileSync;
    const schedule = global.setTimeout;
    const pending = [];
    fs.writeFileSync = (candidate, ...args) => {
      if (String(candidate).startsWith(file + '.tmp-')) throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' });
      return write(candidate, ...args);
    };
    global.setTimeout = (fn, ms) => { pending.push({ fn, ms }); return { unref() {} }; };
    try {
      set('a', 'new');
      set('b', 'another');
      const beforeWrite = replies.length;
      const timers = pending.length;
      const delay = pending[0].ms;
      pending[0].fn();
      const diskAfterFailure = read();
      const inMemory = notes.get('a').songNote;
      fs.writeFileSync = write;
      // Same value remains retryable. Clearing the other note still works.
      set('a', 'new');
      set('b', '');
      pending[1].fn();
      process.stdout.write('__RESULT__' + JSON.stringify({
        beforeWrite, timers, delay, pushed, diskAfterFailure, inMemory, diskAfterRetry: read(), replies,
      }));
    } finally {
      global.setTimeout = schedule;
      fs.writeFileSync = write;
    }
  `);
  try {
    assert.equal(out.beforeWrite, 0);
    assert.equal(out.timers, 1);
    assert.equal(out.delay, 1000);
    assert.equal(out.diskAfterFailure.a.songNote, 'old');
    assert.equal(out.diskAfterFailure.b, undefined);
    assert.equal(out.inMemory, 'new');
    assert.deepEqual(out.replies.slice(0, 2), [
      { ok: false, trackId: 'a', error: 'NOTE_SAVE_FAILED' },
      { ok: false, trackId: 'b', error: 'NOTE_SAVE_FAILED' },
    ]);
    assert.equal(out.replies[2].ok, true);
    assert.equal(out.replies[2].notes.songNote, 'new');
    assert.equal(out.replies[3].ok, true);
    assert.equal(out.diskAfterRetry.a.songNote, 'new');
    assert.equal(out.diskAfterRetry.b, undefined);
    assert.equal(out.pushed.length, 4);
    assert.ok(out.pushed.every(([room]) => room === 'access:control'));
  } finally {
    fs.rmSync(tempData, { recursive: true });
  }
});

test('跟唱筆記：儲存結果不蓋掉換歌後的狀態，也不把正在輸入的文字標為已儲存', () => {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(root, 'public/js/prompter.js'), 'utf8');
  const code = src.slice(src.indexOf('  function sendNotes('), src.indexOf('  function flushSongNote('));
  const replies = [], states = [];
  const ctx = {
    notesTrackId: 'a', notes: { songNote: 'active', lines: [] }, notesWriteSeq: 0, notesSongVisit: 0, songNoteDirty: false,
    setNotesStatus: (key) => states.push(key),
    SocketClient: { sendWithCallback: (_event, _data, reply) => replies.push(reply) },
  };
  vm.runInNewContext(code, ctx);
  ctx.sendNotes({ songNote: 'active' });
  ctx.notesTrackId = 'b';
  ctx.sendNotes({ songNote: 'next' });
  replies[0]({ ok: false, error: 'NOTE_SAVE_FAILED' });
  assert.deepEqual(states, ['prompter.notes.saving', 'prompter.notes.saving']);
  ctx.songNoteDirty = true;
  replies[1]({ ok: true, trackId: 'b', notes: { songNote: 'next', lines: [] } });
  assert.equal(ctx.notes.songNote, 'active');
  assert.equal(states.at(-1), 'prompter.notes.saving');
  ctx.songNoteDirty = false;
  ctx.sendNotes({ songNote: 'next' });
  replies[2]({ ok: false, trackId: 'b', error: 'NOTE_SAVE_FAILED' });
  assert.equal(states.at(-1), 'prompter.notes.failed');
  ctx.sendNotes({ songNote: 'next' });
  replies[3]({ ok: true, trackId: 'b', notes: { songNote: 'next', lines: [] } });
  assert.equal(states.at(-1), 'prompter.notes.saved');
  ctx.sendNotes({ songNote: 'earlier on B' });
  ctx.sendNotes({ songNote: 'latest on B' });
  replies[5]({ ok: true, trackId: 'b', notes: { songNote: 'latest on B', lines: [] } });
  replies[4]({ ok: false, trackId: 'b', error: 'NOTE_SAVE_FAILED' });
  assert.equal(states.at(-1), 'prompter.notes.saved');
  assert.equal(ctx.notes.songNote, 'latest on B');
});

for (const mode of ['立即清空', '延遲儲存失敗後', '無變更唯讀救援']) {
  test('換機匯出歌曲筆記：' + mode, () => {
    const { out, tempData } = runIsolated(`
      const fs = require('fs'), path = require('path'), http = require('http');
      const express = require('express'), AdmZip = require('adm-zip');
      const load = name => require(path.join(process.argv[1], 'server', name));
      load('services/usage-telemetry').recordFeature = () => {};
      const app = express(), notes = load('services/song-notes');
      app.use('/api', load('routes/api/backup'));
      const file = path.join(process.env.ELITESAND_DATA_DIR, 'song-notes.json');
      const mode = ${JSON.stringify(mode)};
      notes.set('a', { songNote: '清空前內容' });
      notes.set('b', { songNote: '其他筆記' });
      if (!notes.saveNow()) throw new Error('could not seed notes');
      const write = fs.writeFileSync, replies = [];
      let writes = 0;
      fs.writeFileSync = (candidate, ...args) => {
        if (String(candidate).startsWith(file + '.tmp-')) {
          writes++;
          throw Object.assign(new Error('synthetic write failure'), { code: 'ENOSPC' });
        }
        return write(candidate, ...args);
      };
      const server = http.createServer(app);
      (async () => {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const request = async () => {
          const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/backup/export', { method: 'POST' });
          if (!res.ok) return { status: res.status, attachment: res.headers.has('content-disposition'), body: await res.json() };
          const zip = new AdmZip(Buffer.from(await res.arrayBuffer()));
          return { status: res.status, notes: JSON.parse(zip.readAsText('data/song-notes.json')).notes };
        };
        if (mode !== '無變更唯讀救援') {
          const firstSave = new Promise(resolve => notes.set('a', { songNote: '' }, ok => {
            replies.push(ok);
            resolve();
          }));
          if (mode === '延遲儲存失敗後') await firstSave;
        }
        const repliesBefore = replies.slice(), first = await request();
        const disk = JSON.parse(fs.readFileSync(file, 'utf8')).notes;
        fs.writeFileSync = write;
        const retry = await request();
        await new Promise(resolve => server.close(resolve));
        process.stdout.write('__RESULT__' + JSON.stringify({ repliesBefore, replies, first, disk, retry, writes }));
      })().catch(err => { console.error(err); process.exit(1); });
    `);
    try {
      assert.equal(out.disk.a.songNote, '清空前內容');
      assert.equal(out.retry.status, 200);
      assert.equal(out.retry.notes.b.songNote, '其他筆記');
      if (mode === '無變更唯讀救援') {
        assert.equal(out.first.status, 200);
        assert.equal(out.first.notes.a.songNote, '清空前內容');
        assert.equal(out.writes, 0);
        assert.deepEqual(out.first.notes, out.retry.notes);
      } else {
        assert.deepEqual(out.repliesBefore, mode === '立即清空' ? [] : [false]);
        assert.deepEqual(out.replies, [false]);
        assert.equal(out.first.status, 503);
        assert.equal(out.first.attachment, false);
        assert.equal(out.first.body.code, 'BACKUP_EXPORT_NOTES_SAVE_FAILED');
        assert.ok(!JSON.stringify(out.first.body).includes('清空前內容'));
        assert.equal(out.retry.notes.a, undefined);
      }
    } finally {
      fs.rmSync(tempData, { recursive: true, force: true });
    }
  });
}

// 本機讀取失敗與真正空庫的跨層唯讀合約。
{
  const vm = require('node:vm');
  const {catalogs, LOCALES} = require('../public/js/i18n.js');
  const read = file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const source = Object.fromEntries([
    'server/services/json-store.js','server/services/atomic-store-file.js',
    'server/services/song-notes.js','server/routes/handlers/song-notes.js','public/js/prompter.js',
  ].map(file=>[file,read(file)]));
  const page=read('public/prompter.html');
  assert.match(page,/id="pt-notes-song"|id="pt-song-note"/);
  assert.match(page,/id="pt-notes-retry"/);
  const id='synthetic-notes-A', legacyId='synthetic-notes-B';
  const stored = text => JSON.stringify({schemaVersion:1,notes:{[id]:{songNote:text,lines:[{text:'Fixture line',time:123,note:'Local line note'}],updatedAt:1700000000000}}});
  const emptyJson = JSON.stringify({schemaVersion:1,notes:{}});
  const cut=(hay,a,b)=>{const l=hay.indexOf(a),r=hay.indexOf(b,l+a.length);assert.ok(l>=0&&r>l,a);return hay.slice(l,r);};
  const clientScript = [
    cut(source['public/js/prompter.js'],'  function lineNoteHtml(', '  function sendNotes('),
    cut(source['public/js/prompter.js'],'  function ensureNotesFor(', '  // 點「＋ 筆記」'),
  ].join('\n');

  function fixture(t, {primary, backup, readFault, recoverWriteFault=false}={}) {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n688-only-synth-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,'song-notes.json'), lastGood=file+'.last-good';
    if(primary!==undefined)fs.writeFileSync(file,primary);
    if(backup!==undefined)fs.writeFileSync(lastGood,backup);
    let readFails=readFault, writeFails=recoverWriteFault;
    const failure = code => Object.assign(new Error('inert synthetic I/O failure'),{code});
    const uses={read:[],renames:[]};
    const fakeFs=Object.assign(Object.create(fs),{
      readFileSync(p,...args){
        uses.read.push(p);
        if(p===file&&readFails)throw failure(readFails);
        return fs.readFileSync(p,...args);
      },
      renameSync(a,b){
        uses.renames.push(b);
        if(b===file&&writeFails)throw failure('EROFS');
        return fs.renameSync(a,b);
      }
    });
    const opts={inputFile:file,lastGood,uses,repair(){readFails=false;writeFails=false;}};
    function start(locale = 'zh-TW') {
      let actualJsonStore;
      const noteEvents=new Map(), logs=[];
      const compile=(p, imports, extra={})=>{
        const module={exports:{}};
        vm.runInNewContext(source[p],{
          module,
          require(name){
            if(name==='path')return path;
            if(name==='fs')return fakeFs;
            if(name==='crypto')return require('node:crypto'); // built-in unique temp file names, unchanged
            if(name in imports)return imports[name];
            assert.fail('unexpected dependency: '+name);
          },...extra
        },{filename:'canonical '+p});
        return module.exports;
      };
      const atomic=compile('server/services/atomic-store-file.js',{}, {process});
      const primitive=compile('server/services/json-store.js',{'./atomic-store-file':atomic});
      const notes=compile('server/services/song-notes.js',{
        '../utils/logger':{createLogger:()=>({info(){},warn(...x){logs.push(x);}})},
        '../utils/app-paths':{dataDir:dir},
        './json-store':{createJsonStore(args){actualJsonStore=primitive.createJsonStore(args);return actualJsonStore;}},
      },{setTimeout:()=>1,clearTimeout(){}});
      const route=compile('server/routes/handlers/song-notes.js',{
        '../../services/song-notes':notes,
        '../../utils/socket-broadcast':{emitToControlClients(){assert.fail('read-only path may not broadcast');}},
      });
      route({}, {on:(kind,handler)=>noteEvents.set(kind,handler)});
      const sends=[], clientListeners=new Map(), retry={}, input={value:''}, ackQueue=[];
      let defer=false;
      const tr=k=>catalogs[locale][k]||k;
      const ctx=vm.createContext({
        escapeHtml:value=>String(value),
        currentTrackId:null, notesTrackId:null, notesSongVisit:0, notesRequestSeq:0,
        notes: {songNote:'',lines:[]}, songNoteDirty:false,songNoteRead:'',
        notesDom:{song:input,retry:{addEventListener(kind,fn){retry[kind]=fn;}},status:{textContent:''}},
        t:tr, flushSongNote(){assert.equal(ctx.songNoteDirty,false);},
        matchLineNotes(){return {orphans:[]};},
        document:{activeElement:null},
        renderLyricsSkeleton(){ctx.renderNotesPanel([]);},
        updateLyricsHighlight(){},
        SocketClient:{
          on(kind,fn){clientListeners.set(kind,fn);},
          sendWithCallback(kind,body,cb){
            assert.equal(kind,'song-notes:get');
            sends.push({kind,id:body.trackId});
            noteEvents.get(kind)(body,ack=>{ if(defer)ackQueue.push([ack,cb]); else cb(ack); opts.lastAck=ack; });
          }
        }
      });
      vm.runInContext(clientScript,ctx,{filename:'canonical prompter note read/render block'});
      return {opts, ctx, input, retry, sends, logs, notes,
        stale:ackQueue, status:()=>actualJsonStore.getStatus(),
        defer(){defer=true;},
        pick(track=id){ctx.currentTrackId=track;ctx.ensureNotesFor(track);},
        resume(){clientListeners.get('connection-change')(true);},
        push(data){clientListeners.get('song-notes:updated')(data);},
        observe(){return {readOnly:input.readOnly,retry:!ctx.notesDom.retry.hidden,value:input.value,placeholder:input.placeholder,lines:ctx.notes.lines.length};},
        ack(){return {ok:opts.lastAck.ok,id:opts.lastAck.trackId,notes:!!opts.lastAck.notes,error:opts.lastAck.error};}
      };
    }
    return {start,...opts};
  }
  test('本機讀取：主檔啟動未讀到時不是空筆記，原檔仍保持且只能真正重讀後恢復',t=>{
    const raw=stored('Synthetic retained local note');
    const older=stored('Synthetic older local note');
    const f=fixture(t,{primary:raw,backup:older,readFault:'EIO'});
    const key='prompter.notes.startupReadUnavailable';
    for(const locale of LOCALES){
      const a=f.start(locale);
      a.pick();
      assert.equal(a.status().writeBlocked,true);
      assert.deepEqual(a.ack(),{ok:false,id,notes:false,error:'NOTE_READ_UNAVAILABLE'});
      assert.equal(typeof catalogs[locale][key],'string',locale);
      assert.deepEqual(a.observe(), {readOnly:true,retry:false,value:'',placeholder:catalogs[locale][key],lines:0});
      assert.equal(a.ctx.lineNoteHtml(0,null),'','a per-line Add control must not appear while read is unavailable');
      a.push({trackId:id,notes:{songNote:'unconfirmed cached note',lines:[]}});
      assert.equal(a.observe().readOnly,true);
      assert.equal(a.observe().value,'');
    }
    assert.equal(fs.readFileSync(f.inputFile,'utf8'),raw);
    assert.equal(fs.readFileSync(f.lastGood,'utf8'),older);
    assert.equal(f.uses.read.includes(f.lastGood),false,'transient primary fault cannot use stale backup');
    const blocked=f.start();
    blocked.pick();
    f.repair();
    blocked.resume();
    assert.equal(blocked.sends.length,2);
    assert.equal(blocked.observe().readOnly,true,'reconnecting to same instance never reopens the file');
    assert.equal(blocked.status().writeBlocked,true);
    assert.equal(blocked.notes.saveNow(),false);
    const reopened=f.start();
    reopened.pick();
    assert.equal(reopened.observe().value,'Synthetic retained local note');
    assert.equal(reopened.observe().lines,1);
    assert.equal(reopened.status().writeBlocked,false);
    assert.equal(reopened.observe().readOnly,false);
    assert.equal(fs.readFileSync(f.inputFile,'utf8'),raw);
    assert.equal(fs.readFileSync(f.lastGood,'utf8'),older);
  });

  test('本機讀取：真空、首次缺檔與可讀整首及逐句仍是成功',t=>{
    for(const [raw,text,lines] of [[undefined,'',0],[emptyJson,'',0],[stored('Synthetic saved note'),'Synthetic saved note',1]]){
      const f=fixture(t,{primary:raw});
      const a=f.start(); a.pick();
      assert.equal(a.status().writeBlocked,false);
      assert.equal(a.ack().ok,true);
      assert.equal(a.observe().value,text);
      assert.equal(a.observe().lines,lines);
      assert.equal(a.observe().readOnly,false);
      assert.equal(a.observe().retry,false);
    }
  });
  test('本機讀取：可讀 last-good 不因回寫失敗變成讀取失敗，含真空',t=>{
    for(const [raw,expected] of [[stored('Synthetic last-good note'),'Synthetic last-good note'],[emptyJson,'']]){
      const f=fixture(t,{backup:raw,recoverWriteFault:true});
      const a=f.start(); a.pick();
      assert.equal(a.status().writeBlocked,true);
      assert.equal(a.ack().ok,true);
      assert.equal(a.observe().value,expected);
      assert.equal(a.observe().lines, expected?1:0);
      assert.equal(fs.existsSync(f.inputFile),false);
      assert.equal(fs.readFileSync(f.lastGood,'utf8'),raw);
      assert.ok(f.uses.renames.includes(f.inputFile));
    }
  });
  test('本機讀取：上一首讀取失敗回覆不凍結新的一首',t=>{
    const f=fixture(t,{primary:stored('Synthetic owned A note')});
    const a=f.start();
    a.defer();a.pick(id);a.pick(legacyId);
    const [older,newer]=a.stale;
    newer[1](newer[0]);
    assert.equal(a.observe().value,'');
    older[1]({ok:false,trackId:id,error:'NOTE_READ_UNAVAILABLE'});
    assert.equal(a.observe().value,'');
    assert.equal(a.ctx.notesTrackId,legacyId);
    assert.equal(a.observe().readOnly,false);
  });
  test('本機讀取：普通無回覆仍可重試，不等同程序初啟讀不到',t=>{
    const f=fixture(t,{primary:stored('Synthetic loaded note')});
    const a=f.start();
    a.defer(); a.pick();
    a.stale[0][1](null);
    assert.equal(a.observe().readOnly,true);
    assert.equal(a.observe().retry,true);
    a.retry.click();
    assert.equal(a.sends.length,2);
    a.stale[1][1](a.stale[1][0]);
    assert.equal(a.observe().value,'Synthetic loaded note');
    assert.equal(a.observe().retry,false);
    assert.equal(a.observe().readOnly,false);
  });

  test('本機讀取：同曲原已讀成功、有未儲存文字時，不清掉目前輸入',t=>{
    const f=fixture(t,{primary:stored('Synthetic loaded note')});
    const a=f.start();
    a.pick();
    a.input.value='Synthetic local typed draft';
    a.ctx.songNoteDirty=true;
    a.defer();
    a.resume();
    a.stale[0][1]({ok:false,trackId:id,error:'NOTE_READ_UNAVAILABLE'});
    assert.equal(a.observe().value,'Synthetic local typed draft');
    assert.equal(a.observe().lines,1);
    assert.equal(a.observe().readOnly,false);
    assert.equal(a.ctx.songNoteDirty,true);
  });
}
