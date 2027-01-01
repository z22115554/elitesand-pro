'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../live-stage', name), 'utf8');
const clamp = (n, lo=0, hi=1) => Math.min(hi, Math.max(lo,n));
const mix = (a,b,k) => a+(b-a)*k;
const rad = Math.PI/180;

function concertDesk(){
  const c={clamp,mix,rad,sin:Math.sin,PI:Math.PI,quickTweaks:{},showSeed:0,
    track:{beat:.5,world:{scene:'tidal',seed:7}},stageClearance:{tidal:[6.34,9.28,20.1],kagura:[4.22,4.75,14]},
    sourceCapabilitiesFor:()=>({maxYawDeg:24}),rollCapFor:()=>4,cameraCurves:{},
    smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)},
    directorRuleFor:()=>({shotPool:['vistas','figures','halves'],beat1Release:true}),
    roleAt:()=> 'figures',snapshot:()=>({h:2,yaw:0})};
  function section(file,a,b){
    const source=read(file);
    return source.slice(source.indexOf(a),source.indexOf(b))+'\n';
  }
  vm.runInNewContext(read('direction.js')+
    section('engine/world.js','function dice(','function clean(')+
    section('director.js','const bounds=','function shotTemplate(')+
    section('director.js','function interp(','function phase(')+
    section('dispatch.js','function mountedFrame(','function cancelDispatch('),c);
  return c;
}

test('long lenses cross the original bank stops smoothly and land on a fixed mark',()=>{
  const c=concertDesk();
  for(const scene of ['tidal','kagura']){
    c.track.world.scene=scene;
    for(const id of ['surgeIn','surgeOut','sweepIn','spiralOut','skimIn','liveHand']){
      const r=c.headlineRig(id,{start:3,end:9},-1,true);
      const [top,side,depth]=c.stageClearance[scene];
      const values=Array.from({length:361},(_,i)=>c.mountedFrame(r,i/360,3+i/60));
      assert.ok(values[0].every((v,i)=>v===r.keys[0].v[i]));
      assert.ok(values.at(-1).every((v,i)=>v===r.keys.at(-1).v[i]));
      if(id!=='liveHand'){
        const ratio=values.at(-1)[0]/values[0][0];
        assert.ok(id.endsWith('Out')?ratio>7:ratio<1/6);
        assert.ok(Math.abs(Math.max(...values.map(v=>v[4]))-(scene==='tidal'?18:12.88))<1e-8);
      }
      for(const [i,[h,y,yaw,tilt,d,x,roll]] of values.entries()){
        assert.ok(Math.abs(x)<.012 && Math.abs(roll)<=4 && Math.abs(yaw)<=24);
        assert.ok(d<depth-.96 && Math.abs(d*Math.sin(yaw*rad))<side-.96);
        const eye=y+d*Math.sin(tilt*rad);
        assert.ok(eye>.14&&eye<top-.96,scene+' '+id+' eye height '+eye);
        if(i)assert.ok(Math.abs(h/values[i-1][0]-1)<.04);
      }
      c.quickTweaks.steady=true;
      assert.deepEqual(c.mountedFrame(r,.35,60),c.interp(r,.35));
      c.quickTweaks.steady=false;
      assert.deepEqual(c.mountedFrame(r,.35,18),values[126]);
      if(r.handheld)assert.notEqual(values[126][5],0);
    }
  }
});

test('automatic direction reserves the strongest refrain, changes direction and leaves the operator alone',()=>{
  const c=concertDesk();
  function plan(seed){
    c.track.world.seed=seed;
    const shots=Array.from({length:13},(_,i)=>({
      start:i*8,end:i*8+5,section:'chorus',specialMove:'chorusRelease',
      arc:{partObj:{energy:i===12?.3:.85}},rig:{choice:'base',formation:'strobeFreeze'}
    }));
    shots[1].cueEdit={locked:true};shots[3].rig.mount='tripod';shots[5].split1x3=true;
    shots[7].rig.edited=true;shots[9].cueEdit={transition:'mix'};
    c.scoreHeadlines(shots,s=>!s.cueEdit?.locked&&!s.rig.edited);
    for(const i of [1,3,5,7,9,12])assert.equal(shots[i].rig.choice,'base');
    const chosen=shots.filter(s=>s.rig.headline);
    const last=chosen.at(-1);
    assert.ok(last.start>=80);
    assert.ok(last.rig.keys.at(-1).v[0]>14);
    assert.equal(last.rig.formation,'strobeFreeze');
    for(let i=1;i<chosen.length;i++)assert.notEqual(chosen[i].rig.choice,chosen[i-1].rig.choice);
    return shots.map(s=>s.rig.choice);
  }
  assert.deepEqual(plan(208),plan(208));
  assert.ok(new Set(Array.from({length:20},(_,i)=>plan(i).join())).size>5);
});

test('successive light formations vary the rail height without losing the assigned effect',()=>{
  const c=concertDesk(),partObj={energy:.8,start:0,end:24};
  const events=Array.from({length:4},(_,i)=>({start:6*i,end:6*i+4,effect:'whiteMatrix'}));
  Object.assign(c,{opts:{fx:1,pace:1,frame:'auto'},locks:{},motionNames:{},compositions:{},
    LiveStageDefaults:{lighting:{automaticLaserVenues:['tidal']}},
    LiveLighting:{timeline:()=>({events})},DIRECTOR_RULES:{constraints:{minHardCutAngleDeg:30}},
    activeStylePersonality:()=>({key:'concert'}),hardCutMinFor:()=>.6});
  const shots=events.map(({start},i)=>({start,end:start+6,length:.2,id:i,section:'chorus',role:'vistas',
    rig:{choice:'base'},arc:{partObj,index:0}}));
  c.finishDirection(shots);
  assert.ok(shots.some(s=>s.rig.choice==='stageCrane'));
  assert.ok(shots.some(s=>s.rig.choice==='formationRail'));
  assert.ok(shots.every(s=>s.rig.formation==='whiteMatrix'));
});

test('adjacent short and overhead lighting cues use a different camera height while preserving their hits',()=>{
  const c=concertDesk(),partObj={energy:.8,start:0,end:18};
  const events=['whiteMatrix','eclipsePillars','iceLattice','iceLattice'].map((effect,i)=>({
    start:[0,3,6,12][i],end:[3,6,12,18][i],effect
  }));
  Object.assign(c,{opts:{fx:1,pace:1,frame:'auto'},locks:{},motionNames:{},compositions:{},
    LiveStageDefaults:{lighting:{automaticLaserVenues:['tidal']}},
    LiveLighting:{rig:{tidal:{truss:[0,5]}},timeline:()=>({events})},
    DIRECTOR_RULES:{constraints:{minHardCutAngleDeg:30}},
    activeStylePersonality:()=>({key:'concert'}),hardCutMinFor:()=>.6});
  const shots=events.map(({start,end},id)=>({start,end,length:.2,id,section:'interlude',role:'vistas',
    rig:{choice:'base'},arc:{partObj,index:0}}));
  c.finishDirection(shots);
  assert.deepEqual(shots.map(s=>s.rig.formation),events.map(e=>e.effect));
  assert.equal(shots[0].rig.choice,'formationRail');
  assert.match(shots[1].rig.choice,/^arenaStandsR?$/);
  assert.equal(shots[2].rig.choice,'formationRail');
  assert.match(shots[3].rig.choice,/^arenaBalconyR?$/);
  assert.ok(shots[3].rig.keys.at(-1).v[0]>shots[2].rig.keys.at(-1).v[0]+2);
});

test('concert release crosses the apron on the pickup and lands without a slider jump', () => {
  const desk = read('director.js');
  const c = {clamp, mix, rad, motionNames:{}, track:{beat:.5, world:{scene:'tidal'}},
    opts:{pace:1}, sourceCapabilitiesFor:()=>({maxYawDeg:24}), rollCapFor:()=>4, cameraCurves:{}};
  vm.runInNewContext(read('direction.js') +
    desk.slice(desk.indexOf('const bounds='),desk.indexOf('function shotTemplate(')) +
    desk.slice(desk.indexOf('function interp('),desk.indexOf('function phase(')),c);
  const shot = {start:23,end:30,arc:{partObj:{start:24}}};
  for (const name of ['arenaRise','arenaRiseR','arenaBalcony','arenaBalconyR']) {
    const r = c.arenaRig(shot,name,true);
    assert.equal(r.keys.length,4);
    assert.equal(r.cueClock.start,23);
    assert.ok(Math.abs(23+r.keys[1].at/1000*7-24.32)<.005);
    const start = c.interp(r,0), end = c.interp(r,1);
    assert.ok(start[2]*end[2]<0);
    assert.equal(Math.abs(end[6]),0);
    let prev=start;
    for(let frame=1;frame<=420;frame++){
      const v=c.interp(r,frame/420);
      assert.ok(v.every(Number.isFinite));
      assert.ok(v[1]+v[4]*Math.sin(v[3]*rad)>=.14);
      assert.ok(Math.abs(v[2])<=24 && Math.abs(v[6])<=4);
      assert.ok(Math.abs(v[0]/v[4]-start[0]/start[4])<1e-6);
      assert.ok(v.every((n,i)=>Math.abs(n-prev[i])<.66),'discontinuous '+name+' at '+frame);
      prev=v;
    }
    assert.equal(c.arenaRig(shot,name).keys.length,2,'operator preset');
    assert.equal(c.arenaRig({...shot,end:25},name,true).keys.length,2,'short release');
  }
  assert.ok(!c.arenaRig(shot,'arenaStands',true).arenaSweep);
});

test('Free and empty CAMs pan independently of the singer and retain a keyed stage target', () => {
  const d=read('director.js'), dispatch=read('dispatch.js'), fly=read('fly-desk.js'), captions=read('engine/caption.js');
  const section=(source,from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)+1));
  const c={clamp,mix,rad,ratio:16/9,sin:Math.sin,cos:Math.cos,PI:Math.PI,cameraCurves:{},safeLens:x=>x,
    window:{StagePoints:{}},opts:{},track:{},stageClearance:{},venueMargin:.96,world:{scene:'tidal'},cameraInVenue:x=>x};
  vm.runInNewContext([
    section(d,'const bounds=','function shotTemplate('),section(d,'function interp(','function phase('),
    section(d,'function panTarget(','// Default cameras'),section(dispatch,'function mountedFrame(','function cancelDispatch('),
    section(fly,'function adjust(','function preview('),section(captions,'function freeCaptionPose(','function drawArtwork(')
  ].join('\n'),c);
  const keys=[{at:0,v:[2,1.2,0,0,4,0,0,-4,2,-3]},{at:1000,v:[2,1.2,0,0,4,0,0,4,6,3]}];
  const rig={keys,aimMode:'free',curve:'smooth',edited:true};
  const a=c.poseFor(rig,0,{},.5);
  assert.deepEqual(Array.from(a.target),[0,4,0]);
  const empty=c.poseFor({...rig,aimMode:'empty',emptyStage:true},0,{},.25);
  assert.equal(empty.emptyStage,true);
  assert.ok(empty.target[0]<0&&empty.target[2]<0);
  const before=c.poseFor(rig,0,{},0);
  const trim={pan:true,panHeight:2,dx:-7/c.ratio,dy:1,zoom:1,roll:0};
  const moved=c.adjust(before,trim);
  assert.deepEqual(Array.from(moved.target),[3,3,-3]);
  assert.deepEqual(Array.from(c.adjust(before,{...trim,zoom:2}).target),[3,3,-3]);
  assert.deepEqual(Array.from(before.target),[-4,2,-3],'PVW drag never mutates PGM');
  assert.ok(c.freeCaptionPose(moved).x < -1,'the singer can leave the frame');
  assert.equal(c.freeCaptionPose(moved).inkSide,-1,'PV moves opposite the singer');
  assert.equal(c.panTarget([0,2,0],{...a,house:true},2,0)[0],-2);
  assert.equal(c.panTarget([0,2,0],a,20,20)[0],14);
  assert.deepEqual(Array.from(c.poseFor({...rig,mount:'rail'},0,{},.5).target),[0,4,0]);
  const classic=c.poseFor({keys:keys.map(k=>({...k,v:k.v.slice(0,7)})),edited:true},0,{},.5);
  assert.equal(classic.target,undefined);
  assert.equal(classic.y,1.2);
});

test('Operator PV routing works on a manual CAM without touching preferences, even with side LED off', () => {
  const c={clamp,T:{Vector3:class{},Color:class{}},bus:{level:0},showHasWall:false,
    opts:{lyrics:true,lyricLayout:'full',led:false},stageProfile:()=>({sides:{}}),plainCaption:()=>true,artLevel:()=>1};
  vm.runInNewContext(read('side-screens.js')+'\nthis.screens=SideScreens;',c);
  const render=(route,patch={})=>{
    const l={active:true,art:{},line:{text:'光落在海面'},wc:'auto',wall:'off',type:'side',u:.5,...patch};
    c.screens.direct(l,route);return l;
  };
  assert.equal(render('centre').wall,'text');
  assert.equal(render('centre',{wc:'media',wall:'media'}).wall,'media');
  assert.equal(render('echo',{emptyStage:true}).wings.join(''),'光落在海面');
  assert.deepEqual(Array.from(render('wings',{line:{text:'Two words on stage'}}).wingLines),['Two words','on stage']);
  assert.equal(render('front',{wall:'text',type:'stage'}).wall,'off');
  assert.equal(render('wings',{active:false}).route,undefined);
  assert.equal(render('echo',{editedLine:true}).route,undefined);
  assert.equal(c.opts.led,false);
  c.opts.lyricLayout='single';
  assert.equal(render('echo').wings,undefined);
});

test('automatic fire uses the existing downbeat and respects colour locks and quiet styles', () => {
  const space = read('space.js');
  const c = {clamp,track:{beat:.5,zero:0,audio:{},world:{scene:'tidal'}},
    sourceShots:{parts:[{label:'chorus',start:24.04,end:42,energy:.83}]},
    opts:{fx:2},quickTweaks:{},LiveStageDefaults:{lighting:{automaticLaserVenues:['tidal']}}};
  vm.runInNewContext(space.slice(space.indexOf('function stageBurstSeconds'),space.indexOf('function stageWeather')),c);
  const score=(style='concert',events=[],ports=2)=>c.effectScore({style,events},Array(ports));
  assert.deepEqual(Array.from(score().filter(e=>e.ignite),e=>e.start),[24]);
  assert.equal(score()[0].pattern,'double');
  assert.ok(score()[0].end>=26.2,'second hit lasts through the two-beat tail');
  assert.ok(!score('concert',[{effect:'iceLattice',start:25.6,end:27}]).some(e=>e.ignite));
  c.sourceShots.parts.push({label:'chorus',start:54,end:75,energy:.92});
  c.track.world.seed=1;
  assert.deepEqual(Array.from(score().filter(e=>e.ignite),e=>e.pattern),['chase','double']);
  c.track.world.seed=2;
  assert.deepEqual(Array.from(score().filter(e=>e.ignite),e=>e.pattern),['fan','double']);
  c.sourceShots.parts.pop();
  assert.ok(!score('concert',[],1).some(e=>e.ignite));
  for(const style of ['minimal','ballad','cinema'])assert.ok(!score(style).some(e=>e.ignite));
  for(const effect of ['iceLattice','emeraldBlades']){
    assert.ok(!score('rock',[{effect,start:24.4,end:27}]).some(e=>e.ignite));
  }
  c.track.world.scene='pocket';
  assert.ok(!score().some(e=>e.ignite));
  c.quickTweaks.lessFx=true;
  assert.equal(score().length,0);
});

test('one lyric destination per release, with rests, manual edits and layer controls preserved', () => {
  const c={clamp, T:{Vector3:class {}, Color:class {}}, bus:{level:0}, showHasWall:false,
    opts:{lyrics:true,lyricLayout:'full',led:true},stageProfile:()=>({sides:{}}),plainCaption:()=>true,artLevel:()=>1};
  vm.runInNewContext(read('side-screens.js')+'\nthis.screens=SideScreens;',c);
  const text='點亮夜空', shot={rig:{arenaSweep:true},specialMove:'chorusRelease',start:23,end:30,arc:{partObj:{start:24}}};
  const line={text,time:25925};
  const phrase={text,start:26,end:28,words:[{text:'點亮',start:0,duration:300},{text:'夜空',start:1300,duration:700}]};
  const render=(overrides={})=>{
    const l={line,phrase,art:{},time:26.6,u:.34,shot,fc:'auto',wc:'auto',wall:'off',active:true,type:'side',spatial:true,...overrides};
    c.screens.direct(l);
    return l;
  };
  const l=render();
  assert.equal(l.route,'wings');
  assert.equal(l.wings.join(''),text);
  assert.equal(l.screenU,.5,'holds through a rest');
  assert.equal(l.type,'sub');
  assert.equal(l.spatial,false);
  assert.equal(render({time:27.65}).screenU.toFixed(2),'0.75');
  assert.equal(render({line:{...line,time:24000}}).route,'strike');
  const tail=render({time:29.8,line:{text:'下一句',time:29925}});
  assert.equal(tail.route,'tail');
  assert.equal(tail.type,'sub');
  assert.equal(tail.wings,undefined);
  for(const override of [{fc:'pulse'},{wc:'media'},{wc:'off'},{active:false},{editedLine:true},{hasKey:true},
    {glyph:true},{shot:{...shot,cueEdit:{locked:true}}},{shot:{...shot,rig:{arenaSweep:true,edited:true}}},
    {line:{...line,text:'Longer English line'}},{line:{...line,text:'星光照亮我心中的每一道門'}}]) {
    assert.equal(render(override).route,undefined);
  }
  c.opts.led=false;
  assert.equal(render().route,undefined);
  c.showHasWall=true;
  assert.equal(render().wall,'text');
  assert.equal(render().route,'centre');
  for(const layout of ['single','art']){
    c.opts.lyricLayout=layout;
    assert.equal(render().route,undefined);
  }
  c.opts.lyricLayout='full';
  c.artLevel=i=>i===4?.5:1;
  assert.equal(render().route,undefined);
});
