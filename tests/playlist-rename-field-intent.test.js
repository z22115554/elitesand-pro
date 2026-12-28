'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

function fixture(panelSrc,serverSrc,schemaSrc){
  const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error(a);return s.slice(i,j);};
  const mod={exports:{}};new Function('require','module',schemaSrc)(name=>{if(name==='path')return {basename:s=>s.split('/').at(-1)};if(name==='crypto')return {randomUUID(){throw Error('unexpected UUID');}};throw Error(name);},mod);
  function setup({ separate = false, running = 'entry-a' } = {}) {
    const record={id:'track-1',entryId:'entry-a',title:'Old title',artist:'Old Artist',performer:'Singer',artistConfidence:0.75,filename:'synthetic.mp3'};
    const active={...record, entryId: running},repeat={...record,entryId:'entry-b',title:'Encore alias',artist:'Encore Artist'};
    const main={playlist:[record,repeat,{id:'other',entryId:'other-entry',title:'Unrelated',artist:'Unaffected'}],currentTrack:active};
    if (running === 'entry-b') { active.title = repeat.title; active.artist = repeat.artist; }
    const f={...record,performer:'Library credit'};const writes=[];const session={songs:[{...record,entryId:'sung-1',offset:1000},{...repeat,entryId:'sung-2',offset:2000}]};
    const notifications=[],registered=new Map();
    const libraryStore={peekEntry:id=>id===f.id?f:null,updateMeta(id,patch){if(id!==f.id)throw Error('unexpected');writes.push({ ...patch });Object.assign(f,patch);},getLibrarySummary(){return [{...f}];}};
    new Function('socket','ctx','io','playState','sanitizeTrack','libraryStore','emitToControlClients','emitToAccessRooms','onPlaylistChanged',
      cut(serverSrc,'function syncNamesToSession(','// 單曲唱完')+cut(serverSrc,'function publishPlaylistChange(','function insertPlaylistRows(')+cut(serverSrc,'function syncNamesToLibrary(','// playlist:update 是')+cut(serverSrc,"  socket.on('playlist:rename-row'","  socket.on('playlist:add'"))(
      {on:(name,fn)=>registered.set(name,fn)}, {session,getPublicPlaylist:()=>main.playlist.slice(),emitSetlist(){notifications.push('setlist');},broadcastState(){notifications.push('state');},persistState(){notifications.push('persist');}},
      {},main,mod.exports.sanitizeTrack,libraryStore,()=>notifications.push('library'),()=>notifications.push('queue'),()=>{});
    const events=[],views=[];
    function client(which){
      const panel={playlist:main.playlist.map(x=>({...x}))};
      views.push(panel);
      const element=()=>({value:'',focus(){},handlers:new Map(),hidden:true,addEventListener(e,fn){this.handlers.set(e,fn);}});
      const controls={a:element(),b:element(),save:element(),cancel:element(),modal:element()};
      const doc={getElementById(id){return /save/.test(id)?controls.save:controls.cancel;}};
      function sendWithCallback(event,data,reply){
        events.push([event,data,undefined]);
        registered.get(event)(data, res=>{
          events.at(-1)[2]=res;
          reply(res);
          views.forEach(v=>{v.playlist=main.playlist.map(x=>({...x}));});
        });
      }
      new Function('state','window','document','trackEditModal','trackEditTitleInput','trackEditArtistInput','trackEditArtistCandidates','SocketClient','AppShared','t',
        'let trackEditSave=null;\n'+cut(panelSrc,'  function openTrackEditDialog(','  // 歌曲準備度')+'\nopenTrackEditModal('+which+');')(
        panel,{},doc,controls.modal,controls.a,controls.b,null,{sendWithCallback},{showToast:()=>{}},x=>x);
      return {click(field,text){ if(field==='title')controls.a.value=text;if(field==='artist') controls.b.value=text; controls.save.handlers.get('click')(); }, cancel(){controls.cancel.handlers.get('click')();}, read:()=>[controls.a.value,controls.b.value], hidden:()=>controls.modal.hidden};
    }
    const a = client(0), b = client(separate ? 1 : 0);
    function serverCall(payload) {
      let value;
      registered.get('playlist:rename-row')(payload, result => { value = result; });
      return value;
    }
    function removeTargetAndRepaint() {
      main.playlist = main.playlist.filter(row => row.entryId !== 'entry-a');
      views.forEach(v => { v.playlist = main.playlist.map(row => ({ ...row })); });
    }
    function reorderAndRepaint() {
      main.playlist.reverse();
      views.forEach(v => { v.playlist = main.playlist.map(row => ({ ...row })); });
    }
    return { a, b, events, notifications, main, active, library: f, session, writes, serverCall, removeTargetAndRepaint, reorderAndRepaint };
  }
  return setup;
}

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
const setup = fixture(read('public/js/app-playlist.js'), read('server/routes/handlers/playlist.js'), read('server/utils/track-schema.js'));

const names = ({ title, artist }) => [title, artist];
for (const [first, second] of [['title', 'artist'], ['artist', 'title']]) {
  test('independent edits survive either send order: ' + first + ' then ' + second, () => {
    const f = setup();
    const value = { title: 'New title', artist: 'New Artist' };
    f.a.click(first, value[first]);
    assert.deepEqual(f.b.read(), ['Old title', 'Old Artist'], 'an open form still shows its initial inputs after authority changed');
    f.b.click(second, value[second]);
    for (const object of [f.main.playlist[0], f.active, f.library, ...f.session.songs]) {
      assert.deepEqual(names(object), ['New title', 'New Artist']);
    }
    assert.deepEqual(f.events.map(([, payload, answer]) => [payload.entryId, payload.changedFields, answer.ok]), [
      ['entry-a', [first], true], ['entry-a', [second], true],
    ]);
    assert.deepEqual(f.main.playlist.slice(1).map(names), [['Encore alias', 'Encore Artist'], ['Unrelated', 'Unaffected']]);
    assert.equal(f.active.filename, 'synthetic.mp3');
    assert.equal(f.library.performer, 'Library credit');
  });
}

test('one modified field does not copy an unedited alternate-entry alias or credit into Library/history/current', () => {
  const f = setup({ separate: true, running: 'entry-b' });
  f.a.click('title', 'New title');
  assert.deepEqual(f.writes[0], { title: 'New title' });
  assert.equal(f.library.artistConfidence, 0.75);
  f.b.click('artist', 'New Artist');
  assert.deepEqual(names(f.main.playlist[0]), ['New title', 'Old Artist']);
  assert.deepEqual(names(f.main.playlist[1]), ['Encore alias', 'New Artist']);
  assert.deepEqual(names(f.active), ['Encore alias', 'New Artist']);
  assert.deepEqual(names(f.library), ['New title', 'New Artist']);
  assert.equal(f.library.performer, 'Library credit');
  assert.deepEqual(f.session.songs.map(names), [['New title', 'New Artist'], ['New title', 'New Artist']]);
});

test('two explicit edits of the same field use the last one and keep the other field and artist confidence', () => {
  const f = setup();
  f.a.click('title', 'First');
  f.b.click('title', 'Second');
  assert.deepEqual(names(f.library), ['Second', 'Old Artist']);
  assert.deepEqual(names(f.active), ['Second', 'Old Artist']);
  assert.equal(f.library.artistConfidence, 0.75);
  assert.equal(f.active.artistConfidence, 0.75);
  assert.deepEqual(f.writes, [{ title: 'First' }, { title: 'Second' }]);
});

test('explicit artist removal still updates confirmation flags and does not rename current or saved title', () => {
  const f = setup();
  f.b.click('artist', '');
  assert.deepEqual(f.events[0][1].changedFields, ['artist']);
  for (const object of [f.main.playlist[0], f.active, f.library]) {
    assert.deepEqual(names(object), ['Old title', '']);
    assert.equal(object.artistConfidence, 0);
    assert.equal(object.needsArtistConfirmation, true);
  }
  assert.deepEqual(f.session.songs.map(names), [['Old title', ''], ['Encore alias', '']]);
});

test('legacy full-name payload works, and later intent ignores a stale value in the field not changed', () => {
  const f = setup();
  assert.equal(f.serverCall({ entryId: 'entry-a', title: 'Legacy fixed', artist: 'Legacy artist' }).ok, true);
  f.a.click('artist', 'Next artist');
  assert.deepEqual(names(f.library), ['Legacy fixed', 'Next artist']);
  assert.deepEqual(names(f.active), ['Legacy fixed', 'Next artist']);
});

test('empty, unknown, duplicate, omitted values and invalid optional scopes do not publish or write', () => {
  const f = setup();
  for (const payload of [
    { changedFields: ['title', 'title'], title: 'Repeat' },
    { changedFields: ['performer'], performer: 'Do not change' },
    { changedFields: [] },
    { changedFields: 'title', title: 'String list' },
    { changedFields: null },
    { changedFields: [undefined] },
    { changedFields: ['title'], title: '  ' },
    { changedFields: ['title'] },
    { changedFields: ['artist'], artist: 2 },
    { changedFields: ['artist'] },
    { title: 'Legacy incomplete' },
  ]) assert.equal(f.serverCall({ entryId: 'entry-a', ...payload }).code, 'PLAYLIST_RENAME_INVALID');
  assert.deepEqual(f.notifications, []);
  assert.deepEqual(f.writes, []);
  assert.equal(f.serverCall({ entryId: 'not-there', changedFields: ['title'], title: 'Valid' }).code, 'PLAYLIST_ROW_MISSING');
  assert.equal(f.serverCall({ entryId: 'entry-a', changedFields: ['title'], title: 'Only supplied field' }).ok, true);
  assert.equal(f.library.artist, 'Old Artist');
});

test('no-op and cancel do not send; an open edit follows its original entry over reorder but not removal', () => {
  const f = setup();
  f.a.click('title', ' Old title ');
  assert.equal(f.a.hidden(), true);
  f.b.cancel();
  f.b.click('artist', 'Do not send after cancel');
  assert.deepEqual(f.events, []);
  const moved = setup();
  moved.reorderAndRepaint();
  moved.a.click('title', 'Renamed, not another row');
  assert.equal(moved.events[0][1].entryId, 'entry-a');
  assert.equal(moved.main.playlist[0].entryId, 'other-entry');
  assert.equal(moved.main.playlist[2].title, 'Renamed, not another row');
  const removed = setup();
  removed.removeTargetAndRepaint();
  removed.a.click('title', 'Gone');
  assert.deepEqual(removed.events, []);
  assert.deepEqual(removed.writes, []);
});
