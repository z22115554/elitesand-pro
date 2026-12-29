'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const shared = { window: {} };
vm.runInNewContext(read('public/js/shared-utils.js'), shared);
const { SharedUtils } = shared.window;
const clientSource = read('public/js/setlist.js');
const serverSource = read('server/state/app-state.js');
const payloadStart = serverSource.indexOf('  function setlistPayload(');
const payloadEnd = serverSource.indexOf('  // 播放模式（server/services/player-mode.js）', payloadStart);
assert.ok(payloadStart >= 0 && payloadEnd > payloadStart);
const layouts = vm.runInNewContext(serverSource.match(/^const SETLIST_LAYOUTS = (\[.*?\]);/m)[1]);
const scenes = vm.runInNewContext(serverSource.match(/^const SETLIST_SCENE = (\[.*?\]);/m)[1]);
const ui = read('public/index.html');
assert.match(ui, /<option value="constellation" hidden>/);
assert.doesNotMatch(ui, /data-setlist-layout="constellation"/);

function fixture(src) {
  const noop=()=>{}, callbacks=new Map(), timers=new Map(), seeded=new Map(), raf=[], requests=[];
  let now=0, id=0, root;
  const style=()=>({setProperty(k,v){this[k]=v;}, removeProperty(k){delete this[k];}});
  function node() {
    const attrs=new Map(); let clazz="", html="", txt="";
    const self={dataset:{},style:style(),children:[],hidden:false,clientWidth:0,clientHeight:0,
      appendChild(n){n.parentElement=this; this.children.push(n); return n;},
      remove(){const p=this.parentElement; if(p){const i=p.children.indexOf(this); if(i>=0)p.children.splice(i,1);} this.parentElement=null;},
      querySelector(selector){
        if(selector.startsWith('[data-k="') && selector.endsWith('"]')){
          const key=selector.slice(9,-2);
          return this.children.find(n=>n.dataset.k===key)||null;
        }
        return this._query?.(selector)||null;
      },
      querySelectorAll(selector){return selector==='.cn-item'?this.children.filter(n=>n.classList.contains('cn-item')):[];},
      replaceChildren(...children){this.children=[]; for(const child of children)this.appendChild(child);},
      setAttribute(k,v){attrs.set(k,String(v));},removeAttribute(k){attrs.delete(k);},hasAttribute(k){return attrs.has(k);},toggleAttribute(k,on){if(on)attrs.set(k,'');else attrs.delete(k);},
    };
    self.classList={
      contains:k=>clazz.split(/\s+/).includes(k),
      add(...words){clazz=[...new Set([...clazz.split(/\s+/).filter(Boolean),...words])].join(' ');},
      remove(...words){clazz=clazz.split(/\s+/).filter(x=>!words.includes(x)).join(' ');},
      toggle(k,on){const yes=on===undefined?!this.contains(k):on; this[yes?'add':'remove'](k); return yes;},
    };
    Object.defineProperties(self,{
      className:{get:()=>clazz,set:v=>{clazz=v;}},
      innerHTML:{get:()=>html,set:v=>{html=v;txt='';for(const child of self.children)child.parentElement=null; self.children=[];if(self===root)seeded.clear();}},
      textContent:{get:()=>txt,set:v=>{txt=v;}},
    });
    return self;
  }
  root=node();root._query=s=>{if(!seeded.has(s))seeded.set(s,node());return seeded.get(s);};
  const html=node(),location={origin:'http://localhost',search:''};
  const window={location,innerWidth:1920,innerHeight:1080,addEventListener:noop};
  const document={getElementById:()=>root,querySelectorAll:()=>[],createElement:node,documentElement:html};
  const socket={init:noop,on(n,c){if(!callbacks.has(n))callbacks.set(n,[]);callbacks.get(n).push(c);},sendWithCallback(...a){requests.push(a);}};
  const set=(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;};
  const receive=(event,data)=>{for(const cb of callbacks.get(event)||[])cb(JSON.parse(JSON.stringify(data)));};
  vm.runInNewContext(src, { window, document, location, URLSearchParams, CSS: { escape: String }, SharedUtils,
    requestAnimationFrame: fn => raf.push(fn), setTimeout: set, clearTimeout: key => timers.delete(key),
    fetch: async () => ({ json: async () => ({ success: false }) }), SocketClient: socket,
  });
  const frame=()=>{for(const f of raf.splice(0))f();};
  function advance(at){
    while(true){const hit=[...timers].filter(([k,x])=>x.at<=at).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!hit)break;timers.delete(hit[0]);now=hit[1].at;hit[1].fn();}
    now=at;
  }
  return {receive,advance,frame,find:key=>seeded.get('#cn-wrap')?.children.find(n=>n.dataset.k===key+'|'),nodes:()=>seeded.get('#cn-wrap')?.children.map(n=>[n.dataset.k,n.className,n.style.opacity]),requests};
}

const row = (title, i) => ({ title, artist: '', id: 'song-' + i, entryId: 'row-' + i });
function savedConstellation(playlist, i) {
  // The regular configuration reader preserves the existing saved layout. The
  // renderer receives that authoritative layout on setlist:get, not a forced ID.
  const saved = { setlistLayout: 'constellation' };
  const { setlistLayout } = saved;
  const playState = { playlist, currentTrack: playlist[i], currentTrackStarted: true,
    playedEntryIds: new Set(), isPlaying: false, setlistLayout, setlistIdleLayout: 'same',
    setlistTemplateStyles: { constellation: {} },
  };
  const session = { active: false, startedAt: null, source: null, songs: [] };
  const payload = vm.runInNewContext(serverSource.slice(payloadStart, payloadEnd) + '\nsetlistPayload;', {
    playState, session, playlistEntryId: item => item?.entryId, withJapanese: item => item,
    publicSessionSong: item => item, getSetlistSongKey: () => undefined,
    SETLIST_LAYOUTS: layouts, SETLIST_SCENE: scenes, effSetlistStore: () => ({}),
  });
  return { playState, session, payload };
}
const readyRows = () => ['Queue 1', 'Queue 2', 'Queue 3', 'Queue 4', 'Queue 5', 'Ready A', 'Ready B'].map(row);
function connect(reader, authority) {
  reader.receive('connection-change', true);
  assert.deepEqual(reader.requests.slice(-1)[0].slice(0, 2), ['setlist:get', null]);
  reader.requests.at(-1)[2](authority.payload());
  reader.frame();
}
function update(reader, authority) {
  reader.receive('setlist:update', authority.payload());
  reader.frame();
}

test('a preloaded song in saved Constellation stays in the queue without the active highlight', () => {
  const r = fixture(clientSource);
  const a = savedConstellation(readyRows(), 1);
  a.playState.currentTrackStarted = false;
  connect(r, a);
  assert.ok(r.find('Queue 2').classList.contains('wait'));
  assert.equal(r.nodes().filter(([, classes]) => classes.includes('active')).length, 0);
  a.playState.currentTrackStarted = true;
  update(r, a);
  assert.ok(r.find('Queue 2').classList.contains('active'));
});

test('a returned paused song in pre-existing saved Constellation survives the earlier exit deadline', () => {
  const r = fixture(clientSource);
  const a = savedConstellation(readyRows(), 5);
  connect(r, a);
  const first = r.find('Ready A');
  assert.ok(first.classList.contains('active'));
  r.advance(50); a.playState.currentTrack = a.playState.playlist[6]; update(r, a);
  assert.equal(first.style.opacity, '0');
  r.advance(200); a.playState.currentTrack = a.playState.playlist[5]; update(r, a);
  assert.equal(r.find('Ready A'), first);
  assert.equal(first.style.opacity, '1');
  r.advance(550);
  assert.equal(r.find('Ready A'), first, 'cancel the old removal after returning');
  assert.equal(r.requests.length, 1, 'only the initial read');
});

test('an absent song fades and is removed at the original 500 ms', () => {
  const r = fixture(clientSource);
  const a = savedConstellation(readyRows(), 5);
  connect(r, a);
  const first = r.find('Ready A');
  r.advance(100); a.playState.currentTrack = a.playState.playlist[6]; update(r, a);
  assert.equal(first.style.opacity, '0');
  r.advance(410); update(r, a); // unchanged snapshot while it is already leaving
  r.advance(599); assert.equal(r.find('Ready A'), first);
  r.advance(600); assert.equal(r.find('Ready A'), undefined);
  assert.ok(r.find('Ready B').classList.contains('active'));
});

test('a second departure gets its own fade time rather than being removed by the first', () => {
  const r = fixture(clientSource);
  const a = savedConstellation(readyRows(), 5);
  connect(r, a);
  const first = r.find('Ready A');
  r.advance(50); a.playState.currentTrack = a.playState.playlist[6]; update(r, a);
  r.advance(200); a.playState.currentTrack = a.playState.playlist[5]; update(r, a);
  r.advance(320); a.playState.currentTrack = a.playState.playlist[6]; update(r, a);
  r.advance(550); assert.equal(r.find('Ready A'), first);
  r.advance(819); assert.equal(r.find('Ready A'), first);
  r.advance(820); assert.equal(r.find('Ready A'), undefined);
});

test('a reordered edge item returns once even with another occurrence of the same song outside the window', () => {
  const r = fixture(clientSource);
  const rows = ['P1', 'P2', 'Target', 'P3', 'P4', 'Current'].map(row);
  rows.push({ ...rows[2], entryId: 'encore' });
  const a = savedConstellation(rows, 5);
  a.playState.currentTrackStarted = true;
  a.playState.isPlaying = true;
  connect(r, a);
  const target = r.find('Target');
  const current = r.find('Current');
  assert.ok(target && current.classList.contains('active'));
  r.advance(100); a.playState.playlist = [rows[0], rows[1], rows[3], rows[2], rows[4], rows[5], rows[6]]; update(r, a);
  assert.equal(target.style.opacity, '0');
  r.advance(250); a.playState.playlist = rows.slice(); update(r, a);
  assert.equal(r.find('Target'), target);
  assert.equal(r.nodes().filter(([key]) => key === 'Target|').length, 1);
  r.advance(600);
  assert.equal(r.find('Target'), target);
  assert.equal(r.find('Current'), current);
  assert.ok(current.classList.contains('active'));
});

test('switching to Film detaches the old nodes without letting their delayed removal touch another reader', () => {
  const r = fixture(clientSource);
  const a = savedConstellation(readyRows(), 5);
  connect(r, a);
  r.advance(100); a.playState.currentTrack = a.playState.playlist[6]; update(r, a);
  const old = r.find('Ready A');
  r.advance(150); r.receive('setlist:layout', { layout: 'film' }); r.frame();
  assert.equal(r.find('Ready A'), undefined);
  const restored = fixture(clientSource);
  a.playState.currentTrack = a.playState.playlist[5];
  connect(restored, a);
  const other = restored.find('Ready A');
  assert.notEqual(other, old);
  r.advance(600); restored.advance(600);
  assert.equal(restored.find('Ready A'), other);
  assert.ok(other.classList.contains('active'));
});
