'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/js/alert-design');
const Dynamics=require('../public/js/alert-dynamics');

const asset='a'.repeat(64)+'.png';
const input={type:'image',asset,w:560,h:460,lock:true,delay:.5};
const keys=(a,b)=>[{at:.5,value:a},{at:2.5,value:b}];

function mount(l,withGlow=false) {
  const canvases=[];
  const commands=[];
  let matrix;
  const source={naturalWidth:400,naturalHeight:300,replaceWith(node){canvases.push(node);}};
  const border=withGlow ? {width:200,height:200,style:{filter:'hue-rotate(30deg)'},replaceWith:source.replaceWith} : null;
  const ctx={
    drawImage(src,...args){commands.push({image:src===source,transform:matrix,args});},
    clearRect(){assert.equal(matrix,undefined);},
    setTransform(...m){matrix=m;},
    resetTransform(){matrix=undefined;},
  };
  const render=Dynamics.attach({
    querySelector:tag=>tag==='img'?source:border,
    ownerDocument:{createElement:()=>({style:{},getContext:()=>ctx})},
  },l);
  return {canvases,at(t,resolution){
    commands.length=0;
    render.draw(D.poseAt(l,t,4),resolution);
    return commands.slice();
  }};
}

test('only still artwork opts in to warp, and only allowlisted modes and bounded values survive',()=>{
  assert.equal(D.layer(input).warp,undefined);
  assert.equal(D.layer({type:'text',warp:{mode:'bend'}}).warp,undefined);
  for(const warp of [{mode:'url'},'wave',[]])assert.throws(()=>D.layer({...input,warp}),/INVALID_DESIGN/);
  const l=D.layer({...input,warp:{mode:'jelly',strength:102,speed:-100,phase:720,cycles:0,source:'file'}});
  assert.deepEqual(l.warp,{mode:'jelly',strength:100,speed:-12,phase:360,cycles:.1,axis:'y'});
  assert.deepEqual(D.layer(l).warp,l.warp);
});

test('animated strips have continuous boundaries, deterministic seeks and bounded backing stores',()=>{
  for (const axis of ['x','y']) for (const mode of ['wave','bend','jelly']) {
    const l=D.layer({...input,warp:{mode,axis},tracks:{
      'warp.strength':keys(0,80),'warp.cycles':keys(1,3),'warp.speed':keys(-.25,1.75),'warp.phase':keys(0,360),
    }});
    const position=D.poseAt(l,1.5,4);
    assert.deepEqual(position.style.warp,{mode,axis,strength:40,cycles:2,speed:.75,phase:180});
    const screen=mount(l);
    assert.equal(screen.at(.5).length,1);
    const frame=screen.at(1.5);
    assert.ok(frame.length>1&&frame.length<=448);
    assert.notDeepEqual(screen.at(1.65),frame);
    assert.deepEqual(screen.at(1.5),frame);
    const [canvas]=screen.canvases;
    const vertical=axis==='y';
    let edge=0,last;
    for(const {args,transform} of frame){
      assert.ok(args.every(Number.isFinite));
      const pos=args[vertical?5:4];
      assert.equal(pos,edge);
      edge+=args[vertical?7:6];
      if(mode==='jelly')continue;
      const slope=transform[vertical?2:1], offset=transform[vertical?4:5];
      if(last!=null)assert.ok(Math.abs(last-(slope*pos+offset))<1e-7);
      last=slope*edge+offset;
    }
    assert.equal(edge,vertical?canvas.height:canvas.width);
    const width=canvas.width;
    screen.at(1.5,.5);
    assert.ok(width>canvas.width);
    assert.deepEqual(screen.at(.25),[]);
    assert.equal(canvas.width*canvas.height,1);
  }
  const big=mount(D.layer({...input,w:3840,h:2160,warp:{mode:'bend'}}));
  big.at(1);
  assert.ok(big.canvases[0].width*big.canvases[0].height<1410000);
});

test('an art layer deforms both the loaded sticker and its cached outline',()=>{
  const l=D.layer({type:'effect',effect:'art',icon:'girl',warp:{mode:'wave'},glow:20});
  const screen=mount(l,true);
  const frame=screen.at(1);
  assert.equal(screen.canvases.length,2);
  assert.equal(screen.canvases[0].style.filter,'hue-rotate(30deg)');
  assert.ok(frame.some(c=>c.image));
  assert.ok(frame.some(c=>!c.image));
  assert.deepEqual(screen.at(1),frame);
});

test('photo particles retain their asset and animate emission, lifetime and forces independently',()=>{
  const l=D.layer({type:'effect',effect:'particles',asset,icon:'custom',particles:{kind:'image'},tracks:{
    'particles.originX':keys(10,60),'particles.direction':keys(-90,10),
    'particles.gravity':keys(-200,350),'particles.wind':keys(-900,600),
    'particles.life':keys(.6,3.4),'particles.spin':keys(90,240),
  }});
  assert.deepEqual(D.assets({layers:[l]}),[asset]);
  const at=t=>D.poseAt(l,t,4).style.particles;
  const p=at(1.5);
  assert.deepEqual([p.kind,p.originX,p.direction,p.gravity,p.wind,p.life,p.spin],['image',35,-40,75,-150,2,165]);
  assert.notDeepEqual(at(2.15),p);
  assert.deepEqual(at(1.5),p);
});
