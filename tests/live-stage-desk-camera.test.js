'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../live-stage/desk-media.js'), 'utf8');

function mountInput() {
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.classList = { toggle() {} };
      this.dataset = {};
      this.hidden = false;
      this.value = '';
    }
    setAttribute() {}
    addEventListener() {}
    removeAttribute() {}
    append(...children) { this.children.push(...children); }
    add(option) { this.append(option); }
    get length() { return this.children.length; }
    replaceChildren(...children) { this.children = children; this.value = children[0]?.value || ''; }
    find(fn) { if (fn(this)) return this; for (const child of this.children) { const found=child.find?.(fn); if(found) return found; } }
  }
  class Video extends Element {
    constructor() { super('video'); }
    async play() { this.paused=false; }
    pause() { this.paused=true; }
    load() {}
  }
  const window = { addEventListener() {}, dispatchEvent() {} };
  const events = [], requests = [], stopped = [];
  let cameraFailure = null;
  const mediaDevices = {
    enumerateDevices: () => new Promise((resolve, reject) => events.push({ resolve, reject })),
    async getUserMedia(options) {
      if (cameraFailure) throw cameraFailure;
      const id = options.video.deviceId?.exact || 'default-physical';
      const track = { label: id, getSettings: () => ({ deviceId: id }), stop: () => stopped.push(id) };
      requests.push({ id: options.video.deviceId?.exact, audio: options.audio });
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    }
  };
  vm.runInNewContext(source, {
    window, document: {createElement: tag => tag === 'video' ? new Video() : new Element(tag)},
    navigator: {mediaDevices}, HTMLVideoElement: Video,
    Option: class { constructor(label, value) { this.label = label; this.value = value; } },
    URL: {createObjectURL: file => "blob:"+file.name,revokeObjectURL() {}},
    CustomEvent: class {}
  });
  const root = window.DeskMedia.mount(new Element('div'), 0);
  const list = root.find(e => e.tag === 'select');
  const button = name => root.find(e => e.tag === 'button' && e.textContent === name);
  async function settle(index, ids) {
    events[index].resolve(ids.map(deviceId => ({ kind:'videoinput', deviceId, label: deviceId })));
    await new Promise(resolve => setImmediate(resolve));
  }
  return { media:window.DeskMedia, meta:()=>window.DeskMedia.meta(0), button,
    rejectCamera:()=>{cameraFailure=Object.assign(new Error('denied'),{name:'NotAllowedError'});},
    note:()=>root.find(e=>e.className==='dm-note'),
    pick:name=>{const input=root.find(e=>e.type==='file');input.files=[{name,type:'video/mp4'}];input.onchange();},
    list, availability: events, requests, stopped, settle,
    toggle: () => button('攝影機').onclick(), connect: () => button('連接').onclick(),
    active: () => window.DeskMedia.get(0)?.srcObject?.getVideoTracks()[0].label };
}

for (const choice of ['b', '']) {
  test('refresh keeps the operator’s ' + (choice || 'default') + ' camera choice until Connect', async () => {
    const f = mountInput();
    f.toggle();
    await f.settle(0, ['a', 'b']);
    f.list.value = 'a';
    await f.connect(); // launches a second enumeration (labels may now be available)
    assert.equal(f.active(), 'a');
    f.list.value = choice;
    await f.settle(1, ['a', 'b']);
    assert.equal(f.list.value, choice);
    assert.equal(f.active(), 'a');
    assert.deepEqual(f.stopped, []);
    await f.connect();
    assert.deepEqual(f.requests, [{id:'a',audio:false}, {id:choice || undefined,audio:false}]);
    assert.deepEqual(f.stopped, ['a']);
    assert.equal(f.active(), choice || 'default-physical');
  });
}

test('an older enumeration cannot remove a newer attached camera from the picker', async () => {
  const f = mountInput();
  f.toggle(); f.toggle(); f.toggle(); // open, close, reopen: two pending enumerations
  await f.settle(1, ['a','b']);
  f.list.value = 'b';
  await f.settle(0, ['a']);
  assert.deepEqual(f.list.children.map(o => o.value), ['', 'a', 'b']);
  assert.equal(f.list.value, 'b');
  assert.deepEqual(f.requests, []);
});

test('refreshing a removed camera falls back to Default without opening anything', async () => {
  const f=mountInput();
  f.toggle(); await f.settle(0,['a','b']); f.list.value='b';
  f.toggle(); f.toggle(); await f.settle(1,['a']);
  assert.equal(f.list.value,'');
  assert.deepEqual(f.requests,[]);
});

for (const action of ['replace','remove','keep']) {
  test('a late resume failure belongs only to its current desk clip: '+action, async () => {
    const f=mountInput();
    const flush=()=>new Promise(resolve=>setImmediate(resolve));
    f.pick('intro.mp4'); await flush();
    const first=f.media.get(0);
    assert.equal(f.meta().name,'intro.mp4');
    await f.button('暫停').onclick();
    let reject;
    first.play=()=>{first.paused=false;return new Promise((_,fail)=>{reject=fail});};
    const resuming=f.button('播放').onclick();
    if(action==='replace'){f.pick('show.mp4');await flush();}
    if(action==='remove')f.button('移除').onclick();
    reject(new Error('aborted resume'));
    await resuming;
    if(action==='keep'){
      assert.equal(f.meta().error,'無法播放');assert.equal(f.media.get(0),first);
    }else{
      assert.equal(f.meta().name,action==='replace'?'show.mp4':'');
      assert.equal(f.meta().error,'');
      assert.equal(f.note().hidden,action==='remove');
      assert.equal(f.note().textContent,action==='replace'?'show.mp4':'');
    }
  });
}

const flushClip = () => new Promise(resolve=>setImmediate(resolve));
async function openPausedClip(f) {
  f.pick('intro.mp4'); await flushClip();
  const button=f.button('暫停');
  await button.onclick();
  assert.equal(button.textContent,'播放');
  const video=f.media.get(0);
  const attempts=[];
  video.play=()=>{
    // Match HTMLMediaElement.play(): paused becomes false before its promise settles.
    video.paused=false;
    return new Promise((resolve,reject)=>attempts.push({resolve,reject}));
  };
  return {video,button,attempts,restart:f.button('重播')};
}

for (const abort of [false,true]) {
  test('a second press pauses an unfinished play without a false error: AbortError='+abort, async()=>{
    const f=mountInput();
    const {video,button,attempts}=await openPausedClip(f);
    const playing=button.onclick();
    assert.equal(video.paused,false);
    const during=button.textContent;
    const pausing=button.onclick();
    await pausing;
    attempts[0].reject(Object.assign(new Error('interrupted'),{name:abort?'AbortError':'Error'}));
    await playing;
    assert.equal(video.paused,true);
    assert.equal(f.meta().error,'');
    assert.equal(f.note().textContent,'intro.mp4');
    assert.equal(button.textContent,'播放');
    assert.equal(during,'暫停');
  });
}

for (const failure of ['播放','重播']) for (const retry of ['播放','重播']) {
  test('successful '+retry+' clears only the previous '+failure+' error of the same clip', async()=>{
    const f=mountInput();
    const {video,button,attempts,restart}=await openPausedClip(f);
    const fail=(failure==='播放'?button:restart).onclick();
    video.paused=true;
    attempts[0].reject(new Error('temporarily unavailable'));
    await fail;
    const message=failure==='播放'?'無法播放':'無法重播這段影片';
    assert.equal(f.meta().error,message);
    const success=(retry==='播放'?button:restart).onclick();
    assert.equal(f.meta().error,message); // an unfinished retry is not proof of recovery
    attempts[1].resolve();await success;
    assert.equal(f.meta().error,'');
    assert.equal(f.note().textContent,'intro.mp4');
    assert.equal(button.textContent,'暫停');
  });
}

for (const latestFails of [false,true]) {
  test('a newer restart owns the current clip after play is paused; latest fails='+latestFails,async()=>{
    const f=mountInput();
    const {video,button,attempts,restart}=await openPausedClip(f);
    const old=button.onclick();
    await button.onclick();
    const newest=restart.onclick();
    if(latestFails){video.paused=true;attempts[1].reject(new Error('restart failed'));}
    else attempts[1].resolve();
    await newest;
    if(latestFails)attempts[0].resolve();
    else attempts[0].reject(new Error('old failure'));
    await old;
    assert.equal(f.meta().error,latestFails?'無法重播這段影片':'');
    assert.equal(button.textContent,latestFails?'播放':'暫停');
  });
}

test('pausing a pending restart keeps the current clip and suppresses its cancellation error',async()=>{
  const f=mountInput();
  const {video,button,attempts,restart}=await openPausedClip(f);
  video.currentTime=12;
  const pending=restart.onclick();
  await button.onclick();
  attempts[0].reject(Object.assign(new Error('paused'),{name:'AbortError'}));
  await pending;
  assert.equal(video.currentTime,0);
  assert.equal(video.paused,true);
  assert.equal(f.meta().error,'');
  assert.equal(button.textContent,'播放');
});

test('a successful resume of the still-current clip does not erase a failed camera connection',async()=>{
  const f=mountInput();
  const {button,attempts}=await openPausedClip(f);
  const pending=button.onclick();
  f.rejectCamera();await f.connect();
  assert.equal(f.meta().error,'未取得攝影機授權');
  attempts[0].resolve();await pending;
  assert.equal(f.meta().kind,'clip');
  assert.equal(f.note().textContent,'未取得攝影機授權');
});

for(const replacement of ['clip','camera']){
  test('a late successful retry cannot erase a disconnected '+replacement,async()=>{
    const f=mountInput();
    const {button,attempts}=await openPausedClip(f);
    const pending=button.onclick();
    if(replacement==='clip'){
      f.pick('show.mp4');await flushClip();
      f.media.get(0).onerror();
    }else{
      await f.connect();
      f.media.get(0).srcObject.getVideoTracks()[0].onended();
    }
    const message=replacement==='clip'?'影片訊號已中斷':'攝影機已中斷';
    assert.equal(f.meta().error,message);
    attempts[0].resolve();await pending;
    assert.equal(f.meta().error,message);
    assert.equal(f.note().textContent,message);
  });
}
