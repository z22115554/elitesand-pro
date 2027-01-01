'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'../live-stage',file),'utf8');
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const section=(file,a,b)=>{
  const s=read(file);return s.slice(s.indexOf(a),s.indexOf(b))+'\n'
};

function fixture(storage=new Map()){
  const c={
    clamp,rad:Math.PI/180,PI:Math.PI,abs:Math.abs,sin:Math.sin,cos:Math.cos,
    opts:{style:'auto',fx:2,pace:1,lyrics:true,typeStyle:'auto',frequency:'normal'},
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    localStorage:{getItem:()=>null},params:new URLSearchParams(),signature:null,
    songSource:{meta:{title:'Private title',id:'local'},beatmap:{duration:60}},showSeed:0,
    track:{world:{scene:'tidal',seed:12},beat:.5},quickTweaks:{},stageClearance:{tidal:[6.34,9.28,20.1]},
    sourceCapabilitiesFor:()=>({maxYawDeg:32}),rollCapFor:()=>6,world:{scene:'tidal'},
    mix:(a,b,f)=>a+(b-a)*f,smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)},
    bus:{mode:'auto'},editedStarts:null,session:{},plan:[],makeShow(){c.rebuilt++},rebuilt:0,syncControls(){},
    motionNames:{},cameraInVenue:a=>a,roleOf:([h])=>h>=4.36?'vistas':h>=2.53?'figures':h>=1.12?'halves':'faces',
    cameraCurves:{},locks:{},tracks:{},names:[],activeStylePersonality:()=>({key:'concert'}),
    hasVocalDuring:()=>true,directorRuleFor:()=>({shotPool:['figures','halves','faces','vistas']})
  };
  vm.runInNewContext(section('engine/world.js','function dice(','function clean(')+
    read('engine/rig.js')+read('engine/portraits.js')+
    section('curves.js','const cameraCurves=','function motionLabel(')+
    section('director.js','const bounds=','const defaultRigs=')+
    section('director.js','function interp(','// A 0.15 m')+
    section('dispatch.js','function mountedFrame(','function cancelDispatch(')+
    section('expression.js','function takePhase(','function phraseTiming(')+
    section('show.js','const rigRoutesFor=','function phraseView(')+
    read('concert-lenses.js')+read('shot-planner.js'),c);
  c.ShotPlanner.open();
  c.roleAt=(r,t)=>c.roleOf(c.interp(r,c.phase(r,t)));
  return c
}
const batch=c=>Array.from({length:16},(_,i)=>({
  start:i*4,end:i*4+4,id:i%3,role:'figures',section:'verse',arc:{},feel:{},length:0,
  rig:c.shotTemplate(0,'figuresFront')
}));
function direct(c,list){
  c.ShotPlanner.arrange(list,s=>!s.cueEdit?.locked&&!s.rig.edited,c.activeStylePersonality());
  c.ShotPlanner.finish(list);
  return list.map(s=>s.rig.choice)
}

test('the final path, composition and cadence diversify without moving locked or mounted cameras',()=>{
  const c=fixture(),list=batch(c);
  list[2].cueEdit={locked:true};list[4].rig.edited=true;list[7].rig.mount='hand';
  list[11].cueEdit={cam:1};list[12].specialMove='bridgePush';list[14].split1x3=true;
  const protectedRows=[2,4,7,11,12,14].map(i=>[i,JSON.stringify(list[i].rig)]);
  const names=direct(c,list);
  assert.ok(new Set(names).size>=8);
  for(const [i,before] of protectedRows)assert.equal(JSON.stringify(list[i].rig),before);
  assert.ok(list.every(s=>s.framePattern));
  c.quickTweaks.steady=true;
  assert.deepEqual([...new Set(direct(c,batch(c)))],['figuresFront']);
  c.quickTweaks.steady=false;c.locks.auto='faces';c.opts.frame='auto';
  assert.deepEqual([...new Set(direct(c,batch(c)))],['figuresFront'])
});

test('the live set remembers aired shots only, freezes during seeks and expires after five songs',()=>{
  const storage=new Map(),c=fixture(storage),p=c.ShotPlanner,list=batch(c);
  const initial=direct(c,list);
  assert.deepEqual(direct(c,batch(c)),initial);
  assert.equal(storage.size,0);
  p.broadcast(list[0],0,.11);assert.equal(storage.size,0);
  p.broadcast(list[0],0,1);const data=[...storage.values()][0];
  p.broadcast(list[0],0,3);assert.equal([...storage.values()][0],data);
  assert.ok(!data.includes('Private title'));
  assert.deepEqual(direct(c,batch(c)),initial);
  p.replay(0);assert.equal(c.rebuilt,0);
  p.end();p.replay(0);assert.equal(c.rebuilt,1);
  assert.notDeepEqual(direct(c,batch(c)),initial);
  for(let i=0;i<8;i++){p.open();p.broadcast(list[i],i,list[i].start+1)}
  assert.equal(JSON.parse([...storage.values()][0]).length,5);
  c.localStorage.getItem=()=>'[[0,{"locked":true}]]';
  p.open();assert.equal(p.salt(),0);
  assert.deepEqual(direct(c,batch(c)),initial)
});

test('effect selection can prefer a clean frame throughout, with rough storage and saved settings',()=>{
  const c=fixture(),p=c.ShotPlanner,s=batch(c)[0];
  c.sessionStorage.getItem=()=>'{broken';p.open();
  c.sessionStorage.setItem=()=>{throw Error('storage is full')};
  p.broadcast(s,0,1);
  for(let i=0;i<20;i++){assert.equal(p.split(s,i,0),false);assert.equal(p.exposure(s,i),false)}
  c.opts.frequency='often';assert.equal(p.exposure(s,0),true);
  s.rig.concertLens='trussReveal';assert.equal(p.exposure(s,0),false);
  c.track.flowAt=()=>({pause:0,sustain:1,rap:0,change:0,returnHit:0,attack:0});
  assert.equal(p.hold(4,{label:'intro'},false),1);
  assert.ok(p.hold(4,{label:'verse'},false)>1);
  assert.ok(p.boundary(4,4,4,1)<0);
  c.track.flowAt=()=>({sustain:0,change:1,returnHit:1,attack:.75});
  assert.ok(p.boundary(4,4,4,1)>2)
});

test('automatic short scans return to the singer while an authored shoe insert is left alone',()=>{
  const c=fixture();
  c.track.world.seed=0;
  const pair=batch(c).slice(0,2);
  for(const s of pair){
    s.rig=c.shotTemplate(0,'scanBreath');
    s.rig.take={start:s.start,duration:4,extent:.28}
  }
  pair[1].cueEdit={locked:true};
  c.signature={selected:true,bias:{verse:{halves:10},all:{}}};
  const before=JSON.stringify(pair[1].rig);
  const low=c.interp(pair[0].rig,c.phase(pair[0].rig,2));
  assert.ok(low[1]+low[0]/2<1.8);
  // Judge these independently. Two consecutive shoe inserts would trigger
  // the planner's repetition penalty and replace the shot under test.
  for(const s of pair)direct(c,[s]);
  assert.equal(JSON.stringify(pair[1].rig),before);
  assert.equal(pair[0].rig.choice,'scanBreath');
  for(const f of [.24,.51,.75]){
    const r=pair[0].rig,v=c.interp(r,c.phase(r,f*4));
    assert.ok(v[1]+v[0]/2>=1.97, r.choice+' still below the face')
  }
});
test('a lyric triplet cuts across a cue boundary without adding a fourth flash or mutating cue times',()=>{
  const c=fixture();
  vm.runInNewContext(read('solo-camera.js')+
    section('director.js','function programRig(','function makeShow(')+
    section('director.js','function atShot(','function planNext('),c);
  c.opts.autoCut='style';c.dispatch={};c.rigs=[];c.plan=batch(c);
  const before=c.plan.map(s=>s.start);
  c.track.cutAccents=[{times:[7.34,7.82,8.29],end:8.79,score:.91}];
  c.plan[1].length=.6;c.plan[2].specialMove='chorusRelease';
  c.SoloCamera.assign(c.plan,{key:'concert'},c.ShotPlanner);
  assert.deepEqual(c.plan.map(s=>s.start),before);
  const cuts=c.plan[1].inserts;
  assert.equal(c.plan[2].inserts,cuts);assert.equal(c.plan[1].length,0);
  assert.equal(new Set(cuts.map(o=>o.rig.choice)).size,3);
  for(const [t,n] of [[7.34,0],[7.819,0],[7.82,1],[8,1],[8.29,2]]){
    assert.equal(c.programRig(c.plan[c.atShot(t)].id,t),cuts[n].rig);
  }
  const last=cuts.at(-1);
  assert.equal(last.end,c.plan[2].end);
  for(const t of [8.8,9,10,11.99])assert.equal(c.programRig(2,t),last.rig);
  assert.equal(c.programRig(0,last.end),c.plan[3].rig);
  assert.notDeepEqual(c.interp(last.rig,0),c.interp(last.rig,1));
  assert.equal(c.programRig(1,7.33),c.plan[1].rig);
  for(const prop of ['key','linkedMotion','cueEdit','emptyStage','split1x3']){
    const list=batch(c);list[1][prop]=true;
    c.SoloCamera.assign(list,{key:'concert'},c.ShotPlanner);
    assert.ok(!list.some(s=>s.inserts),prop);
  }
  for(const update of [()=>{c.quickTweaks.steady=true},()=>{c.quickTweaks={};c.opts.frame='face';c.locks.face='faces'},
    ()=>{c.opts.frame='auto';c.editedStarts=[0]},()=>{c.editedStarts=null;c.opts.autoCut='mix'}]){
    const list=batch(c);update();
    c.SoloCamera.assign(list,{key:'concert'},c.ShotPlanner);
    assert.ok(!list.some(s=>s.inserts));
  }
});
test('A four-shot run can cross a cue cleanly and a later two-shot run can use another opening',()=>{
  const c=fixture();
  vm.runInNewContext(read('solo-camera.js'),c);
  c.opts.autoCut='style';
  const l=c.SoloCamera,list=batch(c),times=list.map(s=>s.start);
  c.track.flowAt=t=>({energy:.8,attack:0,change:0,pause:0,lift:0,rap:0,sustain:0});
  c.track.cutAccents=[
    {times:[7.3,7.65,8.1,8.5],score:.94,end:9,source:'onsets'},
    {times:[46.2,46.61],score:.91,end:47.1,source:'beats'}
  ];
  list[1].length=.5;
  l.assign(list,{key:'concert'},c.ShotPlanner);
  assert.deepEqual(list.map(s=>s.start),times);
  assert.equal(list[1].inserts,list[2].inserts);
  assert.equal(list[1].length,0);
  assert.equal(l.at(list[1],7.99),l.at(list[2],8));
  for(const [i,j] of [[1,0],[11,1]]){
    const cuts=list[i].inserts,accent=c.track.cutAccents[j];
    assert.deepEqual(Array.from(cuts,x=>x.start),accent.times);
    for(const [k,cut] of cuts.entries()){
      assert.equal(cut.rapid,k+1);
      assert.equal(cut.rapidCount,accent.times.length);
      assert.equal(cut.rapidSource,accent.source);
      assert.equal(l.at(list[i],accent.times[k]),cut);
    }
    assert.equal(l.at(list[i],cuts.at(-1).end),undefined);
  }
  assert.notEqual(list[1].inserts[0].rig.choice,list[11].inserts[0].rig.choice);
  const slow=batch(c);
  l.assign(slow,{key:'ballad'},c.ShotPlanner);
  assert.ok(!slow.some(s=>s.inserts));
});

test('A late accent carries the same moving shot across a short automatic cue only',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  c.opts.autoCut='style';
  c.track.cutAccents=[{times:[7.05,7.55],end:8,score:.96,source:'words'}];
  const l=c.SoloCamera;
  const run=(changes={})=>{
    const list=batch(c);
    Object.assign(list[2],changes);
    list[1].length=.6;
    l.assign(list,{key:'concert'},c.ShotPlanner);
    return list
  };
  const list=run();
  assert.equal(list[1].length,0);
  const last=l.at(list[1],7.99);
  assert.equal(last.rapid,2);
  assert.equal(last.end,12);
  assert.equal(l.at(list[2],8),last);
  assert.equal(l.at(list[2],11.999),last);
  assert.equal(l.at(list[3],12),undefined);
  for(const change of [{cueEdit:{locked:true}},{key:true},{emptyStage:true},{section:'chorus'},
      {specialMove:'chorusRelease'},{linkedMotion:true},{split1x3:true},{rig:{edited:true}}]){
    const protectedList=run(change);
    assert.ok(!protectedList.some(s=>s.inserts));
    assert.equal(protectedList[1].length,.6);
  }
});

test('Flat portraits need a new crop at the splice. Pan, tilt, offset and roll alone are insufficient',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  const frame=(h,y,sign=1)=>c.ShotPlanner.sample({seconds:4,keys:[{at:0,v:[h,y,sign*32,sign*12,4,.48*sign,sign*4]}]},0);
  const half=frame(1.42,1.47);
  assert.equal(c.ShotPlanner.distinct(half,frame(1.6,1.39,-1)),false);
  assert.equal(c.ShotPlanner.distinct(half,frame(3.22,1.1)),true);
  assert.equal(c.ShotPlanner.distinct(frame(3.22,1.1),frame(6.4,1.55)),true);
  assert.equal(c.ShotPlanner.distinct(frame(.55,1.04),frame(.55,1.8)),true);
  c.opts.autoCut='style';
  c.track.cutAccents=[{times:[4.6,5.1,5.59],end:6,score:.96,source:'words'}];
  c.window={PerformerSource:{getState:()=>({mode:'spout',ready:true,calibration:{usingHead:true}})}};
  const list=batch(c);
  c.SoloCamera.assign(list,{key:'concert'},c.ShotPlanner);
  const run=list[1].inserts;
  assert.equal(run.length,3);
  assert.ok(run.every(o=>!c.SoloCamera.isDetail(o.rig.choice)));
  const sequence=[list[1],...run,list[2]];
  for(let i=1;i<sequence.length;i++){
    const t=sequence[i].start;
    assert.ok(c.ShotPlanner.distinct(c.ShotPlanner.sample(sequence[i-1].rig,t),c.ShotPlanner.sample(sequence[i].rig,t)));
  }
});

test('Professional two and four shot presets keep the original attacks when the last shot is extended',()=>{
  const c=fixture();
  vm.runInNewContext(read('solo-camera.js'),c);
  for(const [id,times] of [['pulseDuo',[10,10.43]],['pulseQuartet',[10,10.43,11.02,11.48]]]){
    c.track.cutAccents=[{times,end:12,score:.9}];
    const r=c.SoloCamera.build(id,{start:10,end:15},1);
    assert.equal(r.keys.length,times.length+1);
    for(const seconds of [5,10]){
      if(seconds===10)c.SoloCamera.retime(r,seconds);
      assert.deepEqual(Array.from(r.keys.filter(k=>k.cut),k=>k.at),
        times.slice(1).map(t=>Math.round((t-10)*1000/seconds)));
    }
  }
});

test('individual cutaways need a musical opening and stay out of adjacent solo moves',()=>{
  const c=fixture();
  vm.runInNewContext(read('solo-camera.js'),c);
  c.opts.autoCut='style';
  const l=c.SoloCamera;
  const run=(f,neighbor=false)=>{
    const list=batch(c);
    if(neighbor)list[4].rig=l.build('waistRise',list[4],1);
    c.track.flowAt=t=>({attack:0,change:0,pause:0,lift:0,rap:0,energy:0,sustain:0,...(t===12?f:{})});
    l.assign(list,{key:'concert'},c.ShotPlanner);
    return list.flatMap(s=>s.inserts||[]);
  };
  const hit={attack:1,change:1,energy:1};
  assert.equal(run({}).length,0);
  assert.equal(run({...hit,sustain:1}).length,0);
  assert.equal(run(hit,true).length,0);
  const cuts=run(hit);
  assert.equal(cuts.length,1);assert.equal(cuts[0].start,12);
  assert.equal(cuts[0].rapid,0);
  assert.ok(l.isDetail(cuts[0].rig.choice)&&cuts[0].end<13.1);
});

test('Solo rails rise from the audience, centre a low diagonal and open from a hand to the room',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  for(const side of [-1,1]){
    const path=id=>{
      assert.ok(c.SoloCamera.paths.includes(id));
      const r=c.SoloCamera.build(id,{start:30,end:36},side);
      return seconds=>c.interp(r,c.phase(r,30+seconds));
    };
    const pit=path('pitLift'),track=path('lowTraverse'),open=path('gestureOpen');
    assert.ok(pit(0)[0]>6&&pit(3)[3]>18&&pit(6)[0]<3);
    assert.ok(pit(0)[4]>pit(3)[4]&&pit(3)[4]>pit(6)[4]);
    assert.ok(track(0)[3]<0&&track(0)[0]>3&&track(0)[5]*side<-.35);
    assert.ok(track(6)[0]<1.5&&Math.abs(track(6)[5])<.1);
    assert.ok(open(0)[1]<1.1&&open(0)[0]<.7);
    assert.ok(open(1)[1]+open(1)[0]/2>2&&open(6)[0]>5);
  }
});

test('solo camera motions are continuous on the beat and never add an edit to end a zoom',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  const l=c.SoloCamera,ids=l.paths.filter(id=>l.move(id));
  assert.equal(ids.length,28);
  for(const seconds of [2,3.6,6,60])for(const beat of [.32,.52,.8]){
    c.track.beat=beat;
    const build=id=>l.build(id,{start:10,end:10+seconds},-1);
    for(const id of ids){
      const r=build(id);
      assert.equal(r.after,'hold');
      assert.equal(r.keys[0].at,0);
      assert.equal(r.keys.at(-1).at,1000);
      assert.ok(r.keys.every((k,j)=>!k.cut&&(!j||k.at>r.keys[j-1].at)&&k.v.every(Number.isFinite)),id);
      assert.deepEqual(c.interp(r,c.phase(r,11+seconds)),r.keys.at(-1).v,id);
    }
    if(seconds<3.6)continue;
    for(const [id,n] of [['doublePress',2],['stepRelease',3]]){
      const r=build(id);
      for(let i=1;i<=n;i++)assert.ok(Math.abs(r.keys[i*2-1].at*seconds/1000-beat*i)<.005+seconds*.001,id);
    }
  }
});

test('solo movement families respond to song phrasing and respect close-only feeds and desk limits',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  const l=c.SoloCamera;
  c.window={PerformerSource:{getState:()=>({mode:'spout',ready:true,calibration:{usingHead:true}})}};
  for(const id of ['cuffArc','hemSwing','kneelRise','shoeRise'])assert.equal(l.available(id),false,id);
  for(const id of ['craneLock','tunnelPortrait','doublePress'])assert.equal(l.available(id),true,id);
  const run=(energy,sustain)=>{
    c.track.flowAt=()=>({density:energy,rap:energy,change:energy,pause:0,returnHit:energy,sustain,
      repeat:energy,peak:energy,energy,attack:energy,lift:energy});
    return direct(c,batch(c)).filter(id=>l.move(id));
  };
  const quiet=run(.16,.92),hot=run(.54,.06);
  assert.ok(quiet.length&&hot.length);
  assert.ok(!quiet.some(id=>l.move(id).group===3));
  assert.ok(!quiet.concat(hot).some(id=>!l.available(id)));
  assert.deepEqual(hot,run(.54,.06));
  assert.notDeepEqual(quiet,hot);
  c.directorRuleFor=()=>({shotPool:['halves','faces']});
  assert.ok(!run(.98,.06).some(id=>l.wide(id)));
  c.quickTweaks.lessFx=true;
  assert.equal(run(.98,.06).length,0);
});

test('solo cameras reveal the performer without forcing a head-only feed to show shoes',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  const l=c.SoloCamera,span={start:10,end:15};
  for(const [id] of l.choices)for(const sign of [1,-1]){
    const rig=l.build(id,span,sign);
    for(let j=0;j<=50;j++){
      const v=c.interp(rig,j/50);
      assert.ok(v.every(Number.isFinite)&&Math.abs(v[2])<=32&&Math.abs(v[6])<=6,id);
    }
    if(id==='shoeRise'||id==='waistRise'){
      assert.ok(c.interp(rig,0)[1]<1.1);assert.ok(c.interp(rig,1)[1]>1.55);
    }
  }
  const leg=l.build('shoeInsert',span,1),base={h:.6,y:.24,x:-.31};
  c.window={PerformerSource:{getState:()=>({mode:'spout',ready:true,calibration:{usingHead:true}})}};
  const out={...base};l.pose(out,leg);
  assert.ok(out.y>1&&out.h>1.2);
  const custom={...base};l.pose(custom,{...leg,edited:true});
  assert.equal(custom.y,base.y);
  c.track.cutAccents=[{times:[10,10.43,11.02],end:11.37,score:.9}];
  const r=l.build('pulseTrio',span,-1);
  assert.equal(r.keys[1].at,86);assert.equal(r.keys[2].at,204);
  l.retime(r,10);
  assert.equal(r.keys[1].at,43);assert.equal(r.keys[2].at,102);
});

test('one musical path has reproducible timing and geometry across versions without moving its cuts',()=>{
  const c=fixture();vm.runInNewContext(read('solo-camera.js'),c);
  const l=c.SoloCamera,p=c.ShotPlanner,s={start:12,end:16};
  for(const id of l.paths){
    const r=l.build(id,s,1),original=JSON.stringify(r),angles=new Set(),times=new Set();
    for(let i=0;i<6;i++){
      const a=p.variation(r,s,undefined,i);
      assert.deepEqual(a,p.variation(r,s,undefined,i),id);
      assert.deepEqual(a.cueClock,r.cueClock);
      assert.equal(a.keys[0].v[0],r.keys[0].v[0]);
      assert.equal(a.keys.at(-1).v[0],r.keys.at(-1).v[0]);
      assert.ok(a.keys.every(({at,v},j)=>v.every(Number.isFinite)&&Math.abs(v[2])<=32&&Math.abs(v[6])<=6&&(!j||at>a.keys[j-1].at)),id);
      angles.add(a.keys.map(k=>k.v[2].toFixed(2)).join('/'));
      times.add(a.keys.map(k=>k.at).join('/'));
      const anchor={doublePress:[1,3],stepRelease:[1,3,5],snapRecoil:[1],catchDown:[2],delayedBurst:[3],kneelRise:[2]};
      for(const j of anchor[id]||[])assert.equal(a.keys[j].at,r.keys[j].at);
    }
    assert.ok(angles.size>1,id);
    if(l.move(id))assert.ok(times.size>1,id);
    assert.equal(JSON.stringify(r),original,id);
    const hand={...r,edited:true};assert.equal(p.variation(hand,s),hand);
    assert.equal(p.variation(r,{...s,cueEdit:{locked:true}}),r)
  }
  const r=l.build('vaultDrop',s,1);
  const strong=p.variation(r,s,{attack:1,lift:1,returnHit:1});
  const calm=p.variation(r,s,{sustain:1,pause:1});
  assert.ok(strong.keys[2].at<calm.keys[2].at);
  const b=l.build('pulseTrio',s,1);
  assert.equal(p.variation(b,s),b);
  c.quickTweaks.steady=true;
  assert.equal(p.variation(r,s),r);
});

test('aired composition history affects the next song and a saved version restores its own prior',()=>{
  const storage=new Map(),c=fixture(storage),p=c.ShotPlanner,list=batch(c);direct(c,list);
  p.broadcast(list[1],1,5);p.open();
  assert.ok(p.lastUse(list[1].framing)>0);
  const version=JSON.parse(JSON.stringify(p.snapshot()));
  const expected=direct(c,batch(c));
  c.localStorage.getItem=k=>k.endsWith('.cutmap')?JSON.stringify({planner:version}):null;
  storage.clear();p.open();
  assert.equal(p.salt(),version.offset);
  assert.deepEqual(direct(c,batch(c)),expected);
  assert.equal(p.restore({offset:4,prior:[['bad',Infinity]]}),false);
  assert.equal(p.salt(),version.offset);
  assert.equal(storage.size,0)
});

test('converting a show saves its clock and cues together or leaves the previous version intact',()=>{
  const c=fixture(),stored=new Map([['song','old cues']]);
  let full=true;
  Object.assign(c,{cueKey:'song',cues:[[0],[4],[8]],notice(){},localStorage:{
    getItem:k=>stored.get(k)??null,removeItem:k=>stored.delete(k),
    setItem(k,v){if(k==='song'&&full)throw Error('quota');stored.set(k,v)}
  }});
  vm.runInNewContext(section('show.js','function saveCuts(','function rebuildShots('),c);
  const next=new Map([[0,{direction:{start:0,end:4}}],[2,{light:'off'}]]);
  assert.equal(c.saveCuts(next),false);
  assert.deepEqual([...stored],[['song','old cues']]);
  stored.set('song.cutmap','old cuts');
  assert.equal(c.saveCuts(next),false);
  assert.deepEqual([...stored],[['song','old cues'],['song.cutmap','old cuts']]);
  full=false;
  assert.equal(c.saveCuts(next),true);
  assert.deepEqual(JSON.parse(stored.get('song')),[...next]);
  const map=JSON.parse(stored.get('song.cutmap'));
  assert.deepEqual(map.starts,[0,4,8]);
  assert.deepEqual(map.planner,JSON.parse(JSON.stringify(c.ShotPlanner.snapshot())));
});

test('a lock on a variation uses the automatic planning slot and reopens without suppressing later inserts',()=>{
  const c=fixture(),pins=new Map(),variation={cam:1,direction:{onlyMove:true,scene:'tidal',start:0,end:4,seed:2}};
  Object.assign(c,{pins,showSeed:2,edit:variation,index:0,locked:()=>!!c.edit.locked,
    info(){},update:change=>{const edits=[c.edit];change(edits);c.edit=edits[0]},
    captureShot:()=>({cam:1,direction:{scene:'tidal',start:0,end:4}}),editFor:()=>c.edit,
    cueKey:'song',sourceShots:{starts:[0,4]},cutMap:a=>a.map(t=>[t]),syncMap(){}});
  c.track.meta={duration:8};
  c.localStorage.getItem=()=>JSON.stringify({seed:2,starts:[0,4]});
  vm.runInNewContext(section('timeline.js',' function lockShot(){',' function split(alt)')+
    section('show.js','function restoreShots(','function saveCuts(')+
    'function forPlanning(i,start,end){'+section('show.js','   let edit=editFor(start,end);','   // Intro faces')+
    'return edit}',c);
  c.lockShot();
  const lock=c.edit;
  assert.equal(lock.locked,true);
  c.restoreShots();
  assert.equal(c.editedStarts,null);
  assert.equal(c.forPlanning(0,0,4),null);
  assert.equal(pins.get(0),lock);
  c.showSeed++;
  assert.equal(c.forPlanning(0,0,4),lock);
  c.lockShot();assert.equal(c.edit,variation);
  c.localStorage.getItem=()=>JSON.stringify({seed:2,starts:[0,3.5]});
  c.restoreShots();
  assert.deepEqual([...c.editedStarts],[0,3.5]);
  assert.equal(c.forPlanning(0,0,3.5),variation)
});
