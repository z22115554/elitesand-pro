'use strict';
// Every venue brings its own LED outline and floor lamps. Contact with the real
// triangles is checked in a browser by hand; this guards the tables and the grade.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../live-stage');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const load = (source, expose, context = {}) => { vm.runInNewContext(source + '\n' + expose, context); return context; };
const space = read('space.js');
const { profiles } = load(space.slice(0, space.indexOf('// Decide once per song')), 'this.profiles=STAGE_PROFILES', { world: null });
const { screens } = load(read('centre-screens.js'), 'this.screens=CentreScreens', {
  window: {}, THREE: { Vector3: class {} }, tau: Math.PI * 2, sin: Math.sin, cos: Math.cos, abs: Math.abs, hypot: Math.hypot });
const venues = Object.keys(profiles).filter(id => id !== 'studio');

test('every venue has a different, valid screen outline', () => {
  assert.ok(venues.length >= 12);
  const used = venues.map(id => profiles[id].screen?.shape);
  for (const [i, shape] of used.entries()) assert.ok(screens.shapes.includes(shape), venues[i] + ' ' + shape);
  assert.equal(new Set(used).size, used.length);
});

test('outlines stay inside the measured cabinet and light exactly their own area', () => {
  const [w, h] = screens.size;
  for (const shape of screens.shapes) {
    const def = screens.outline(shape);
    assert.ok(def.hang || def.legs?.length, shape + ' floats');
    for (const points of def.panels) {
      for (const [x, y] of points) assert.ok(Math.abs(x) <= w / 2 + .001 && Math.abs(y) <= h / 2 + .001, shape + ' ' + x + ',' + y);
      // The lit face covers exactly the outline, notches included.
      const xs = [...new Set(points.map(p => p[0]))].sort((p, q) => p - q);
      const face = xs.slice(1).reduce((sum, r, i) => sum + (r - xs[i] < 1e-6 ? 0 : screens.strips(points, xs[i], r)
        .reduce((s, [lo, hi]) => s + (hi[0] - lo[0] + hi[1] - lo[1]) / 2 * (r - xs[i]), 0)), 0);
      const area = points.reduce((s, [x, y], i) => { const q = points[(i + 1) % points.length]; return s + (x * q[1] - q[0] * y) / 2; }, 0);
      assert.ok(area > 0 && Math.abs(face - area) < 1e-3, shape + ' ' + face + ' vs ' + area);
    }
  }
});

test('the middle leaf of the fan is wide enough for a face', () => {
  const width = screens.outline('fan').panels.map(l => Math.max(...l.map(p => p[0])) - Math.min(...l.map(p => p[0])));
  assert.ok(width[3] > 2.2, String(width));
});

test('a shaft that dips behind the screen does not come back as a floating ball', () => {
  const source = read('engine/stages/lighting.js');
  const at = source.indexOf('const HazeWall={'), end = source.indexOf('\n};\n', at) + 4;
  const { haze } = load(source.slice(at, end), 'this.haze=HazeWall',
    { THREE: { Vector4: class { constructor(...v) { this.set(...v); } set(x, y, z, w) { Object.assign(this, { x, y, z, w }); } } } });
  const p = (x, y, z) => ({ x, y, z });
  assert.equal(haze.passes(p(1.8, 7.1, -3.6), p(-.8, 2.5, -1.7)), 1);
  haze.set({ y: 3.8, z: -3.5, s: 1 }, true);
  assert.ok(haze.passes(p(1.8, 7.1, -3.6), p(-.8, 2.5, -1.7)) < .3);
  assert.equal(haze.passes(p(3, 7, 3), p(0, 0, 0)), 1);
});

test('floor lamps are dressed for every venue and stand clear of the singer', () => {
  const source = read('engine/stages/lighting.js'), at = source.indexOf('const dress={');
  const { dress } = load(source.slice(at, source.indexOf('const dressed=', at)), 'this.dress=dress');
  for (const id of venues) {
    assert.ok(dress[id], id);
    assert.ok(dress[id].x > 1.1 && Number.isFinite(dress[id].z), id);
  }
});

test('scene light is graded from float targets that never carry a NaN', () => {
  const theatre = read('engine/theatre.js'), stage = read('engine/stages/stage.js');
  assert.match(theatre, /EXT_color_buffer_float[\s\S]{0,140}HalfFloatType:T\.UnsignedByteType/);
  assert.match(theatre, /mirror=rt\(\.57,0,true,T\.UnsignedByteType\)/);
  assert.match(stage, /floatBitsToUint\(o\)&0x7f800000u/);
});

test('the desk loads the outlines before the wall that builds them', () => {
  const html = read('index.html');
  const own = html.indexOf('src="centre-screens.js"');
  assert.ok(own > 0 && own < html.indexOf('src="wall.js"'));
});

function wallMediaFixture() {
  class Node {
    constructor(tag) { Object.assign(this,{tag,children:[],dataset:{},classList:{toggle(){}},value:''}); }
    append(...nodes) { this.children.push(...nodes); for(const n of nodes)n.parentElement=this; }
    add(n) { this.append(n); }
    replaceChildren(...nodes) { this.children=[];this.append(...nodes); }
    setAttribute() {}
    removeAttribute(name) { if(name==='src')this.src=''; }
    addEventListener() {}
    find(fn){if(fn(this))return this;for(const n of this.children){const r=n.find?.(fn);if(r)return r;}}
  }
  let pendingPhoto=null;
  class Photo extends Node {
    constructor(){super('img');this.naturalWidth=1600;this.naturalHeight=900;this.complete=true;}
    get currentSrc(){return this.src;}
    decode(){return pendingPhoto?new Promise(resolve=>{pendingPhoto.resolve=resolve;}):Promise.resolve();}
  }
  class Video extends Node {
    constructor(){super('video');this.readyState=2;this.videoWidth=1600;this.videoHeight=900;this.paused=true;}
    async play(){this.paused=false;}
    pause(){this.paused=true;}
    load(){}
  }
  const canvases=[];
  const raster = (width,height) => {
    const events=new Map();
    const c={canvas:{width,height,addEventListener(name,fn){events.set(name,fn);}},
      lost:false, trace:[], globalAlpha:1,imageSmoothingQuality:'low',
      isContextLost(){return this.lost;},
      lose(){this.lost=true;this.trace=[];events.get('contextlost')?.();},
      restoreContext(){this.lost=false;this.trace=[];events.get('contextrestored')?.();},
      save(){},restore(){},
      fillRect(x,y,w,h){
        if(this.lost)return;
        if(x===0&&y===0&&w===1200&&h===500&&this.fillStyle==='#000')this.trace=[];
        this.trace.push(['fill',this.fillStyle,x,y,w,h]);
      },
      drawImage(image,...args){if(!this.lost)this.trace.push(['draw',image instanceof Photo?image.currentSrc:image instanceof Video?['video',image.frame]: 'overlay',...args]);},
      fillText(...args){if(!this.lost)this.trace.push(['text',...args]);},
      strokeRect(...args){if(!this.lost)this.trace.push(['stroke',...args]);},
      createLinearGradient(){return this.gradient();},createRadialGradient(){return this.gradient();},
      gradient(){return {stops:[],addColorStop(i,v){this.stops.push([i,v]);}};}
    };
    canvases.push(c);return c;
  };
  let urlSerial=0,haze=0;
  const colour={copy(){return this;},multiplyScalar(){return this;}};
  const makeScene=()=>({userData:{centrepiece:{value:0},screenLight:{value:0.5}},add(){}});
  const screen=()=>{
    const node={isMesh:true};
    return {group:{visible:true,position:{set(){}},scale:{setScalar(){}},traverse(fn){fn(node);}},node,
      gain:{value:1},mesh:{value:0},clock:{value:0},trim:{value:1},
      strip:{color:colour},frame:{color:colour},shell:{color:colour},base:{strip:colour,frame:colour,shell:colour}};
  };
  const track={world:{scene:'arena'}};
  const env={W:1280,H:720,track,opts:{},scenery:makeScene(),reusable:[],
    HTMLImageElement:Photo,Image:Photo,HTMLVideoElement:Video,CustomEvent:class{},
    URL:{createObjectURL:()=> 'blob:fixture/'+(++urlSerial),revokeObjectURL(){}},
    document:{createElement:tag=>tag==='video'?new Video():new Node(tag)},
    Option:class{}, navigator:{mediaDevices:{enumerateDevices:async()=>[],getUserMedia:async()=>({getTracks:()=>[],getVideoTracks:()=>[{label:'Mock camera'}]})}},
    addEventListener(){},dispatchEvent(){}, invalidate(){}, paper:raster,
    clamp:(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),
    texture(canvas){return {writes:0,image:canvas,set needsUpdate(v){if(v)this.writes++;}};},
    CentreScreens:{build:screen}, HazeWall:{set(_p,on){if(on)haze++;}},
    stageProfile:()=>({wallPos:{y:3,z:-2,s:1}}), camera:()=>({}),
    LiveLighting:{score:()=>({ld:{left:[.1,.2,.3],right:[.4,.5,.6]}})}
  };
  env.window=env;
  vm.runInNewContext(read('desk-media.js')+'\n'+read('wall.js')+
    '\nthis.wallFrame=(t,mode)=>{frameLook={wall:mode,wc:mode};updateWall(t,{});};this.wall=()=>backdrop;',env);
  env.LiveVJ.feed=()=>null;
  const root=env.DeskMedia.mount(new Node('host'),5);
  const pick=async(name,type)=>{
    const input=root.find(e=>e.type==='file');input.files=[{name,type}];input.onchange();
    await new Promise(resolve=>setImmediate(resolve));
  };
  return {env,pick,canvases,delayPhoto(){pendingPhoto={};},resumePhoto(){pendingPhoto.resolve();pendingPhoto=null;},step(t,mode='media'){
    env.wallFrame(t,mode);const wall=env.wall();wall?.screen.node.onBeforeRender?.();
    return wall;
  },newScene(){env.scenery=makeScene();},haze:()=>haze,
    remove(){root.find(e=>e.tag==='button'&&e.textContent==='移除').onclick();},
    async camera(){await root.find(e=>e.tag==='button'&&e.textContent==='連接').onclick();}};
}

test('a still image on the live LED wall only uploads one unchanged panel, while time and brightness keep updating',async t=>{
  const f=wallMediaFixture();
  await f.pick('sample.png','image/png');
  const first=f.step(0), expected=JSON.stringify(first.panel.trace);
  assert.ok(first.panel.trace.some(x=>x[0]==='draw'&&x[1]==='blob:fixture/1'));
  for(let i=1;i<600;i++){
    if(i===100)f.env.StageWallMedia.setBrightness(.62);
    const wall=f.step(i/60);
    assert.equal(JSON.stringify(wall.panel.trace),expected);
    assert.equal(wall.screen.clock.value,i/60);
    assert.equal(wall.screen.gain.value,i>=100?.62:1);
    assert.equal(wall.screen.mesh.value,0);
  }
  assert.equal(f.haze(),600);
  t.diagnostic('texture update requests over 600 frames: '+first.map.writes);
  assert.equal(first.map.writes,1);
});

test('the LED still image redraws on fit, same-name replacement, new scene or changing display modes',async()=>{
  const f=wallMediaFixture();
  await f.pick('sample.png','image/png');
  let wall=f.step(0);
  const cover=JSON.stringify(wall.panel.trace);
  f.env.StageWallMedia.setFit('contain');
  f.step(0);
  assert.notEqual(JSON.stringify(wall.panel.trace),cover);
  const contain=wall.panel.trace.find(x=>x[0]==='draw'&&x[1]==='blob:fixture/1');
  assert.equal(contain.length,6);assert.equal(contain[3],0);assert.equal(contain[5],500);
  assert.equal(wall.map.writes,2);f.step(1);assert.equal(wall.map.writes,2);
  await f.pick('sample.png','image/png');f.step(2);
  assert.ok(wall.panel.trace.some(x=>x[0]==='draw'&&x[1]==='blob:fixture/2'));
  assert.equal(wall.map.writes,3);
  f.step(3,'silk');assert.equal(wall.map.writes,4);
  f.step(4);assert.equal(wall.map.writes,5);
  f.step(5,'off');assert.equal(wall.group.visible,false);
  f.step(6);assert.equal(wall.map.writes,6);assert.equal(wall.group.visible,true);
  const old=wall;f.newScene();wall=f.step(7);
  assert.notEqual(wall,old);assert.equal(wall.map.writes,1);
  f.remove();f.step(8);
  assert.ok(wall.panel.trace.some(x=>x[0]==='text'&&x[1]==='LED WALL STANDBY'));
  f.step(9);assert.equal(wall.map.writes,3);
});

test('LED still image cache is invalidated by context loss/restoration and backing dimensions',async()=>{
  const f=wallMediaFixture();
  await f.pick('sample.png','image/png');
  const wall=f.step(0),expected=JSON.stringify(wall.panel.trace);
  wall.panel.lose();f.step(1);
  wall.panel.restoreContext();
  const before=wall.map.writes;f.step(2);
  assert.equal(wall.map.writes,before+1);
  assert.equal(JSON.stringify(wall.panel.trace),expected);
  f.step(3);assert.equal(wall.map.writes,before+1);
  wall.panel.canvas.width=1198;wall.panel.trace=[];f.step(4);
  assert.equal(JSON.stringify(wall.panel.trace),expected);
  assert.equal(wall.map.writes,before+2);
  const overlay=f.canvases.find(c=>c!==wall.panel&&c.canvas.width===1200&&c.canvas.height===500);
  overlay.lose();f.step(5);assert.equal(wall.map.writes,before+3);
  overlay.restoreContext();f.step(6);assert.equal(wall.map.writes,before+4);
});

test('LED media videos, cameras and not-ready sources continue repainting their current frames',async()=>{
  const f=wallMediaFixture();
  await f.pick('test.mp4','video/mp4');let vid=f.env.DeskMedia.get(5);
  let wall=f.step(0);
  for(let i=1;i<=8;i++){vid.frame=i;f.step(i);assert.ok(wall.panel.trace.some(x=>x[0]==='draw'&&x[1][0]==='video'&&x[1][1]===i));}
  assert.equal(wall.map.writes,9);
  await f.camera();vid=f.env.DeskMedia.get(5);
  vid.frame=100;f.step(9);
  assert.ok(wall.panel.trace.some(x=>x[0]==='draw'&&x[1][0]==='video'&&x[1][1]===100));
  vid.frame=101;f.step(10);assert.equal(wall.map.writes,11);
  f.remove();f.step(11);f.step(12);assert.equal(wall.map.writes,13);
  await f.pick('still.png','image/png');f.step(13);
  const photo=f.env.DeskMedia.get(5);
  photo.complete=false;f.step(14);f.step(15);
  assert.ok(wall.panel.trace.some(x=>x[0]==='text'&&x[1]==='LED WALL STANDBY'));
  photo.complete=true;f.step(16);
  assert.ok(wall.panel.trace.some(x=>x[0]==='draw'&&x[1]==='blob:fixture/2'));
  assert.equal(wall.map.writes,17);
});

test('selecting an image still decoding keeps the previously painted LED picture until the new image is ready',async()=>{
  const f=wallMediaFixture();
  await f.pick('original.png','image/png');
  const wall=f.step(0),trace=JSON.stringify(wall.panel.trace);
  f.delayPhoto();await f.pick('replacement.png','image/png');
  assert.equal(f.env.DeskMedia.meta(5).loading,true);
  f.step(1);assert.equal(JSON.stringify(wall.panel.trace),trace);assert.equal(wall.map.writes,1);
  f.resumePhoto();await new Promise(resolve=>setImmediate(resolve));
  f.step(2);assert.equal(wall.map.writes,2);assert.notEqual(JSON.stringify(wall.panel.trace),trace);
  f.step(3);assert.equal(wall.map.writes,2);
});
