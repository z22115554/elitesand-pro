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
    async play() {}
    pause() {}
    load() {}
  }
  const window = { addEventListener() {}, dispatchEvent() {} };
  const events = [], requests = [], stopped = [];
  const mediaDevices = {
    enumerateDevices: () => new Promise((resolve, reject) => events.push({ resolve, reject })),
    async getUserMedia(options) {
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
    CustomEvent: class {}
  });
  const root = window.DeskMedia.mount(new Element('div'), 0);
  const list = root.find(e => e.tag === 'select');
  const button = name => root.find(e => e.tag === 'button' && e.textContent === name);
  async function settle(index, ids) {
    events[index].resolve(ids.map(deviceId => ({ kind:'videoinput', deviceId, label: deviceId })));
    await new Promise(resolve => setImmediate(resolve));
  }
  return { list, availability: events, requests, stopped, settle,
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
