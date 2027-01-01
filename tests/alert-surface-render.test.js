'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const D = require('../public/js/alert-design');
const B = require('../public/js/alert-brush');
const S = require('../public/js/alert-surface');

function stage() {
  const events = [], kit = { shape:'sample', labels:{ en:{title:'Default'} }, style:{}, duration:4 };
  // A translated canvas is enough to exercise local ownership independently
  // of any one template, skin, asset set, or browser.
  const matrix = (e=0,f=0) => ({
    a:1,b:0,c:0,d:1,e,f,
    multiply(m){ return matrix(e+m.e,f+m.f); },
    inverse(){ return matrix(-e,-f); },
  });
  const saved = [];
  let m = matrix(10,20);
  const c = {
    globalAlpha:1, save(){saved.push(m);}, restore(){m=saved.pop();},
    getTransform:()=>m,
    setTransform(a,b,c,d,e,f){m=typeof a==='object'?a:matrix(e,f);},
    transform(a,b,c,d,e,f){this.translate(e,f);},
    translate(x,y){m=m.multiply(matrix(x,y));}, scale(){}, rotate(){},
    fillRect(label){events.push(label);},
    fillText(text){events.push(text);},strokeText(){},
  };
  const body = [300,225,400,150];
  function geometry(part,paint) {
    const block=(key,label,...rect)=>part(c,key,...rect,()=>paint(label));
    part(c,'plate',...body,()=>{
      paint('old');
      block('badge','badge',227,190,40,30);
    });
    block('backdrop','sky',...body);
    block('wave','water',300,280,400,40);
    block('rim','edge',...body);
    c.save();c.translate(20,0);
    block('plate','inset',335,247,160,50);
    c.restore();
    block('rim','other',800,225,400,150);
  }
  const env = {
    AlertDesign:D, AlertMotifData:[kit], bctx:{}, P:{lang:'en',name:'Test'}, CFG:{title:'Saved'},
    AlertSurface:{
      bounds:S.bounds,
      replaces:S.replaces,
      draw(ctx,s,box,image){events.push([s.shape,s.dx,box.x,Math.round(ctx.getTransform().e),image]);},
      clip(){events.push('clip');},
    },
    AlertGeometryPrograms({part,stroke}){
      return {sample(){
        events.push(env.CFG.title);
        geometry(part,label=>stroke(c,'fillRect',label));
      }};
    },
  };
  env.window=env;
  for(const id of ['pieces','motifs'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../public/alert-show/design-'+id),'utf8'),env);
  return {env,c,events,kit,draw:()=>geometry(env.alertPiecePainter,label=>c.fillRect(label))};
}

test('native surface follows local motion, keeps its independent media and discards the whole backing',()=>{
  const {env,c,events,draw}=stage();
  const plate=D.piece({x:300,y:225,w:400,h:150,surface:{shape:'circle'},
    tracks:{'surface.dx':[{at:0,value:0},{at:4,value:40}]}},4);
  const image={width:10,height:10};
  const player=env.AlertPieces.create({pieces:{plate},duration:4},{},D.poseAt,true,new Map([[plate,image]]));
  player.render(draw,2,.5,4);
  assert.deepEqual(events,[['circle',20,300,10,image],'other']);
  assert.deepEqual({...player.info().boxes.plate},{x:330,y:245,w:150,h:150});
  assert.equal(env.alertPiecePainter,undefined);
  events.length=0;
  c.translate(40,0);
  player.render(draw,1,.25,4);
  assert.deepEqual(events,[['circle',10,300,50,image],'other']);
  events.length=0;
  assert.equal(player.card(plate)(c,0,0,60,60,D.poseAt(plate,3,4)),false);
  assert.deepEqual(events,[['circle',30,0,50,image]]);
});

test('automatic backings retain card text and artwork, explicit replacement takes precedence',()=>{
  const {env,c,events}=stage();
  const titleBox=D.piece({surface:{shape:'round'}});
  const faceBox=D.piece({surface:{shape:'triangle'}});
  const player=env.AlertPieces.create({pieces:{},titleBox,faceBox,duration:4},{},D.poseAt,true);
  player.set(titleBox,(_c,_x,_y,_w,_h,_pos,label)=>events.push(label));
  function card(box){
    return player.card(box)(c,10,15,60,40,D.poseAt(box,1,4),'Custom');
  }
  assert.equal(card(faceBox),false);
  assert.equal(card(titleBox),true);
  assert.deepEqual(events,[['triangle',0,10,10,undefined],['round',0,10,10,undefined],'Custom']);
  events.length=0;
  titleBox.surface.mode=faceBox.surface.mode='replace';
  assert.equal(card(faceBox),true);
  assert.equal(card(titleBox),true);
  assert.deepEqual(events,[['triangle',0,10,10,undefined],['round',0,10,10,undefined]]);
});

test('custom motif labels are painted over their backing unless explicitly replaced',()=>{
  const {env,c,events,kit}=stage();
  const badge={params:B.read({kind:'motif'},4).params,index:0,alpha:1,
    surface:D.piece({surface:{shape:'circle'}}).surface};
  const paint=()=>{
    events.length=0;
    env.AlertMotifs.render(c,kit,1,new Map([['badge',badge]]));
    return events.slice(1);
  };
  const background=['circle',0,227,10,undefined];
  assert.deepEqual(paint(),[background,'badge']);
  badge.text='Changed';
  assert.deepEqual(paint(),[background,'Changed']);
  badge.surface.mode='replace';
  assert.deepEqual(paint(),[background]);
});

test('retained trim follows the moved plate without repositioning unrelated layers',()=>{
  const {env,c}=stage();
  const group=env.AlertPieces.surfaceGroup();
  const box={x:400,y:230,w:300,h:200};
  const surface=D.piece({surface:{shape:'circle',keepDecor:true}}).surface;
  group(c,'plate',box,surface,false,'',ctx=>ctx.translate(50,30));
  c.translate(2,3);
  const rim=group(c,'rim',box,null,false);
  assert.equal(typeof rim,'function');
  rim(()=>{
    const m=c.getTransform();
    assert.deepEqual([m.e,m.f],[62,53]);
  });
  assert.equal(c.getTransform().e,12);
  assert.equal(group(c,'rim',box,null,true),undefined);
  assert.equal(group(c,'rim',box,null,false,'in.'),undefined);
});

test('motif surfaces preserve nested parts, clips, edited neighbours and separate canvas runs',()=>{
  const {env,c,events,kit}=stage();
  const item=()=>({params:B.read({kind:'motif'},4).params,index:0,alpha:1});
  const layers=new Map(['plate','badge','wave','rim','backdrop'].map(slot=>[slot,item()]));
  const plate=layers.get('plate'), old=env.CFG;
  function frame(owners) {
    events.length=0;
    env.AlertMotifs.render(c,kit,1,layers,null,owners);
    assert.equal(env.CFG,old);
    return events.slice();
  }
  assert.deepEqual(frame(),['Default','old','badge','sky','water','edge','inset','other']);
  env.alertConversion={title:'Converted'};
  plate.surface=D.piece({surface:{shape:'triangle'}}).surface;
  plate.surfaceImage={id:'surface'};
  const painted=['triangle',0,300,10,plate.surfaceImage];
  assert.deepEqual(frame(),['Converted',painted,'badge','other']);
  plate.surface.keepDecor=true;
  assert.deepEqual(frame(),['Converted',painted,'badge','clip','water','clip','edge','clip','inset','other']);
  layers.delete('plate');
  plate.surface.keepDecor=false;
  layers.get('wave').edited=true;
  assert.deepEqual(frame(new Map([['plate',{surface:plate.surface}]])),['Converted','badge','water','other']);
  assert.deepEqual(frame(),['Converted','badge','sky','water','edge','other']);
  env.P.titleOverride='Manual';
  assert.equal(frame()[0],'Manual');
});
