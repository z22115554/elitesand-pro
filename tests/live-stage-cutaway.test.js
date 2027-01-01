'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../live-stage/cutaway.js'),'utf8');
function desk(scene='noel'){
 let time=30,age=0;
 const copies=[];
 function paper(width,height){
   return {canvas:{width,height},save(){},restore(){},
     drawImage(source){copies.push([source,this.canvas])}}
 }
 const window={TalkCamera:{away:'off',chatting:true,settings:{motion:true}},
   StageSafety:{silence:()=>age},VenueChange:{active:false}};
 const x={window,performance:{now:()=>time},paper,
   scenery:{userData:{house:true}},audio:{paused:true,currentTime:77},
   showHasWall:true,quickTweaks:{},bus:{},opts:{fx:1},track:{world:{scene},beat:.5},
   stageProfile:()=>({wallPos:{y:3,z:-5},emptyViews:[
     {v:[2.4,2,14,2,4.8,0,0],target:[0,2,-2]},
     {v:[4,2,13,1,8,0,0],target:[3,4,-2]}]})};
 vm.runInNewContext(script,x);
 const c=window.StageCutaway,clean=paper(1920,1080).canvas,out=paper(1920,1080);
 return {x,c,clean,out,copies,talk:window.TalkCamera,step:ms=>time+=ms,age:n=>age=n,
   draw:active=>c.mixFeed(out,clean,active)}
}
test('Chat stays on one real moving set detail through pauses, seeks and long waits',()=>{
 const r=desk(),a=r.c.select('auto');
 assert.ok(a.emptyStage);assert.equal(r.c.id,'detail');
 r.step(8500);
 const b=r.c.select('auto');
 assert.notDeepEqual(a.keys,b.keys);assert.deepEqual(a.target,b.target);
 r.x.audio.currentTime=0;r.x.audio.paused=false;r.step(45000);
 assert.deepEqual(r.c.select('auto').target,a.target);
 r.talk.settings.motion=false;
 const still=r.c.select('auto');r.step(7500);
 assert.deepEqual(r.c.select('auto').keys,still.keys);
 assert.equal(r.c.moving,false);
 const look=r.c.look({talk:true,wall:'feed',wc:'live'},'detail');
 assert.equal(look.wall,'off');assert.equal(look.wc,'off');
 r.talk.away='clear';assert.equal(r.c.select('auto'),null)
});
test('Studio follows one continuous physical camera to the mic and returns to the operator lens',()=>{
 const r=desk('studio'),c=r.c;
 const live={h:.74,d:3.6,x:.38,y:1.72,yaw:.12};
 const mic={emptyStage:true,h:.52,d:2.4,x:0,y:1.69,yaw:-.14,target:[.34,1.69,.78]};
 c.match(live,false);
 assert.equal(c.match(mic,true).h,live.h);
 r.step(440);const moving=c.match(mic,true);
 assert.ok(moving.h<live.h&&moving.h>mic.h);assert.ok(moving.emptyStage);
 r.step(800);assert.equal(c.match(mic,true).h,mic.h);
 const start=c.match(live,false);
 assert.equal(start.h,mic.h);assert.equal(start.reveal,0);
 r.step(650);const half=c.match(live,false);assert.ok(half.reveal>0&&half.reveal<1);
 r.step(900);const back=c.match(live,false);
 for(const field of ['h','x','yaw','d','y'])assert.equal(back[field],live[field]);
 assert.equal(back.reveal,undefined);assert.equal(c.mixing,false);
 assert.equal(c.select('emptyHouse').house,false)
});
test('Only an empty clean feed can dissolve back. Invalid input and FTB cancel an unfinished reveal',()=>{
 const r=desk();r.draw(false);r.c.select('auto');r.draw(true);
 assert.ok(!r.copies.some(([src])=>src===r.clean),'never copy the last performer');
 r.step(1700);r.draw(true);r.draw(false);
 assert.equal(r.copies.filter(([src])=>src===r.clean).length,1);assert.ok(r.c.mixing);
 r.step(70);r.c.select('auto');r.draw(true);assert.equal(r.c.mixing,false);
 r.x.bus.ftb=true;r.draw(true);assert.equal(r.c.needsCopy,false);
 r.x.bus.ftb=false;r.draw(false);assert.equal(r.c.mixing,false)
});
test('Silence begins with a grace period, and the focus effect obeys reduced effects',()=>{
 const r=desk();
 r.age(220);r.draw(false);assert.equal(r.copies.length,0);
 r.age(480);r.draw(false);assert.ok(r.copies.length>0);
 r.x.quickTweaks.lessFx=true;r.copies.length=0;
 r.draw(false);assert.equal(r.copies.length,0)
});
test('Song cutaways stay independent of lyric time and never capture a venue still',()=>{
 const r=desk(),{x,c}=r;
 r.talk.chatting=false;x.audio.paused=false;
 c.select('auto');r.step(4000);x.audio.currentTime=202;
 c.select('auto');assert.equal(c.id,'detail');
 r.step(4100);assert.ok(c.select('auto').house);
 x.scenery.userData.house=null;assert.equal(c.select('emptyHouse').house,false);
 assert.equal(c.bridge,undefined);
});
