'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const A = require('../public/js/alert-activities');
const E = require('../public/js/alert-events');

test('editor vote samples agree with their rows and stay separate from goal samples', () => {
  for (const type of ['poll','prediction']) {
    const a = E.sample(type);
    assert.equal(a.total, 100);
    assert.equal(a.total, a.current);
    assert.equal(a.target, 0);
    assert.equal(a.total, E.totalOf(a.choices));
    a.choices[0].value = 0;
    assert.equal(E.totalOf(a.choices), 47);
    assert.equal(E.totalOf(E.sample(type).choices), 100);
    assert.equal(E.totalOf(E.rows([{value:-8},{value:1e12},{value:20}], 'choices',25)), 1e12);
    assert.equal(E.totalOf([]),0);
  }
  assert.equal(E.sample('goal').current, 650);
  assert.equal(E.sample('goal').total, 12);
});

function fixture() {
  let at = 1000000;
  const now = () => at;
  const state = A.create({now});
  return {
    ...state, now,
    advance(ms) { at += ms; },
    feed(type, phase, fields = {}) {
      return state.ingest({type,phase,activityId:type+'-1',source:'twitch',at,...fields});
    },
  };
}

test('progress can arrive before begin; duplicates, stale updates and a late begin never restart a Hype Train',()=>{
  const f = fixture();
  const first = {level:2,current:150,target:300,total:450,eventId:'p1'};
  const p = f.feed('hype','progress',first);
  assert.ok(p.changed);
  assert.deepEqual(p.cues,['progress']);
  assert.equal(p.row.progress,50);
  assert.equal(p.row.delta,0);
  f.advance(200);
  assert.equal(f.feed('hype','begin',{level:1}).changed,false);
  assert.equal(f.feed('hype','progress',{...first,current:999}).changed,false);
  assert.equal(f.feed('hype','progress',{...first,eventId:'p2'}).changed,false);
  assert.equal(f.feed('hype','progress',{current:10,at:f.now()-10}).changed,false);
  f.advance(500);
  const level = f.feed('hype','progress',{level:3,current:40,total:640,target:400});
  assert.deepEqual(level.cues,['level']);
  assert.equal(level.row.delta,190);
  assert.equal(level.row.progress,10);
  const next = f.feed('hype','progress',{level:3,current:650,total:1250});
  assert.equal(next.row.progress,100);
  assert.deepEqual(next.cues,['progress']);
  assert.equal(f.snapshot().length,1);
});

test('countdown is projected without per-second updates and the ten-second cue occurs once, even after extension',()=>{
  const f = fixture();
  f.feed('poll','begin',{startedAt:f.now(),expiresAt:f.now()+20000});
  f.advance(9001);
  assert.deepEqual(f.tick(),[]);
  assert.equal(f.snapshot()[0].remaining,11);
  assert.equal(f.snapshot()[0].clockOrigin,f.now());
  f.advance(999);
  const warning = f.tick();
  assert.equal(warning.length,1);
  assert.deepEqual(warning[0].cues,['ending']);
  assert.equal(warning[0].row.remaining,10);
  assert.equal(warning[0].row.progress,50);
  assert.deepEqual(f.tick(),[]);
  f.feed('poll','progress',{expiresAt:f.now()+17000});
  f.advance(7500);
  assert.deepEqual(f.tick(),[]);
  assert.equal(f.snapshot()[0].remaining,10);
  f.advance(9500);
  assert.equal(f.snapshot()[0].remaining,0);
  assert.deepEqual(f.tick(),[]);
  f.advance(9999);
  assert.deepEqual(f.tick(),[]);
  f.advance(1);
  const [removed]=f.tick();
  assert.ok(removed.removed && removed.changed);
  assert.deepEqual(removed.cues,[]);
  assert.equal(removed.row.activityId,'poll-1');
  assert.deepEqual(f.snapshot(),[]);
  assert.equal(f.feed('poll','progress',{}).changed,false);
});

test('a real end can arrive during expiry grace, with a stable tie and bounded final display',()=>{
  const f = fixture();
  const choices = [{title:'North',value:13},{title:'East',value:13},{title:'South',value:9}];
  f.feed('poll','begin',{title:'Vote',expiresAt:f.now()+20000});
  f.advance(24500);
  assert.deepEqual(f.tick(),[]);
  const end = f.feed('poll','end',{choices,key:'completed'});
  assert.deepEqual(end.cues,['end']);
  assert.equal(end.row.winner,'North / East');
  assert.equal(end.row.total,35);
  assert.deepEqual(end.row.choices.map(c=>c.won),[true,true,false]);
  assert.equal(end.row.title,'Vote');
  assert.equal(end.row.remaining,0);
  f.advance(7999);
  assert.equal(f.feed('poll','progress',{total:101}).changed,false);
  assert.deepEqual(f.feed('poll','end',{choices}).cues,[]);
  assert.equal(f.snapshot()[0].endedAt,end.row.endedAt);
  assert.deepEqual(f.tick(),[]);
  f.advance(1);
  assert.equal(f.tick()[0].removed,true);
  assert.equal(f.feed('poll','begin').changed,false);
  f.clear('poll');
  const canceled = f.feed('poll','end',{choices,key:'terminated',winner:'South'});
  assert.equal(canceled.row.winner,'');
  assert.ok(canceled.row.choices.every(c=>!c.won));
});

test('prediction locks once on the local clock and waits for an official outcome rather than inferring one from stakes',()=>{
  const f = fixture();
  const choices = [{title:'High',value:90},{title:'Low',value:10}];
  f.feed('prediction','begin',{choices,expiresAt:f.now()+30000});
  f.advance(30000);
  const [lock] = f.tick();
  assert.deepEqual(lock.cues,['lock']);
  assert.equal(lock.row.phase,'lock');
  assert.equal(lock.row.remaining,0);
  assert.equal(lock.row.winner,'');
  f.advance(10000);
  assert.deepEqual(f.feed('prediction','lock',{at:f.now()-9999,key:'locked'}).cues,[]);
  assert.equal(f.feed('prediction','progress',{choices}).changed,false);
  f.advance(7200000);
  assert.deepEqual(f.tick(),[]);
  assert.equal(f.snapshot()[0].phase,'lock');
  const end=f.feed('prediction','end',{key:'resolved',winner:'Low'});
  assert.deepEqual(end.cues,['end']);
  assert.deepEqual(end.row.choices.map(c=>c.won),[false,true]);
  assert.equal(end.row.winner,'Low');
});

test('recovery is silent, including near expiry, and only future transitions can emit cues',()=>{
  const f = fixture();
  assert.equal(f.feed('poll','end',{recovery:true,winner:'Past'}).changed,false);
  assert.deepEqual(f.snapshot(),[]);
  const restore = {level:4,total:1000,current:70,target:300,expiresAt:f.now()+8000,recovery:true};
  assert.deepEqual(f.feed('hype','progress',restore).cues,[]);
  assert.deepEqual(f.tick(),[]);
  assert.deepEqual(f.feed('hype','progress',{...restore,recovery:false,total:1200}).cues,['progress']);
  assert.deepEqual(f.feed('hype','end',{recovery:true}).cues,[]);
  const old=f.feed('prediction','progress',{recovery:true,expiresAt:f.now()-1});
  assert.deepEqual(old.cues,[]);
  assert.equal(old.row.phase,'lock');
  assert.deepEqual(f.tick(),[]);
  f.feed('poll','progress',{recovery:true,expiresAt:f.now()+14000});
  f.advance(4000);
  const [warning]=f.tick();
  assert.equal(warning.row.recovery,false);
  assert.deepEqual(warning.cues,['ending']);
  assert.equal(f.feed('hype','begin').changed,false);
});

test('several goals are independent, negative deltas survive and superseded single-activity IDs stay retired',()=>{
  const f=fixture();
  f.feed('twitchGoal','progress',{activityId:'a',current:500,target:550});
  f.feed('twitchGoal','progress',{activityId:'b',current:30,target:100});
  assert.equal(f.feed('twitchGoal','progress',{activityId:'a',current:490}).row.delta,-10);
  f.feed('hype','begin',{activityId:'train-1'});
  f.advance(500);
  f.feed('hype','progress',{activityId:'train-2',level:2});
  assert.equal(f.feed('hype','progress',{activityId:'train-1'}).changed,false);
  assert.equal(f.feed('hype','begin',{activityId:'older',startedAt:f.now()-500}).changed,false);
  assert.deepEqual(f.snapshot().map(row=>row.activityId),['a','b','train-2']);
  f.feed('twitchGoal','end',{activityId:'b',recovery:true});
  f.advance(9000);
  f.tick();
  assert.deepEqual(f.snapshot().map(row=>row.activityId),['a','train-2']);
  f.clear('twitchGoal');
  assert.deepEqual(f.snapshot().map(row=>row.activityId),['train-2']);
  f.clear();
  assert.equal(f.feed('hype','begin',{activityId:'train-1'}).changed,true);
});

test('public snapshots are capped, detached, sanitized and contain no raw provider details',()=>{
  const f=fixture();
  for(const e of [null,{},[],{type:'chat',phase:'begin',activityId:'bad'},
    {type:'hype',phase:'lock',activityId:'bad'},{type:'poll',phase:'unknown',activityId:'x'}])
    assert.equal(f.ingest(e).changed,false);
  const raw={title:'A\u202eB',current:Infinity,secret:'private',
    leaders:Array.from({length:40},()=>({name:'private',anonymous:true,value:10,user_id:'private'})),
    choices:[{title:'Yes',value:30,top_predictors:['private']}],eventId:'private'};
  const result=f.feed('hype','progress',raw);
  assert.equal(result.row.leaders.length,10);
  assert.equal(result.row.title,'A B');
  assert.equal(result.row.current,0);
  result.row.choices[0].title='changed';
  raw.choices[0].title='changed';
  const first=f.snapshot();
  first[0].leaders[0].name='changed';
  assert.doesNotMatch(JSON.stringify(f.snapshot()),/changed|private|user_id|top_predictors/);
  for(let i=0;i<100;i++)f.feed('twitchGoal','progress',{activityId:'g'+i,current:i});
  assert.equal(f.snapshot().length,32);
  assert.ok(f.snapshot().some(row=>row.type==='hype'));
  assert.equal(f.feed('twitchGoal','begin',{activityId:'g0'}).changed,false);
});

test('sample events use the same state machine in Node and a browser with no timers',()=>{
  const env={window:{}};
  for(const file of ['alert-events','alert-activities'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../public/js/'+file),'utf8'),env);
  const preview=env.window.AlertActivities;
  const clock=()=>1000000;
  for(const type of E.activities){
    const node=A.create({now:clock}), browser=preview.create({now:clock});
    const phases=['begin','progress',...(type==='hype'?['level']:[]),'ending',...(type==='prediction'?['lock']:[]),'end'];
    for(const phase of phases){
      const event=A.sample(type,phase,{activityId:'local',now:clock});
      assert.deepEqual(JSON.parse(JSON.stringify(preview.sample(type,phase,{activityId:'local',now:clock}))),event);
      const result=node.ingest(event);
      assert.deepEqual(JSON.parse(JSON.stringify(browser.ingest(event))),result);
      assert.equal(result.row.activityId,'local');
      assert.ok(result.cues.includes(phase),type+' '+phase);
    }
  }
  assert.equal(A.sample('chat','begin'),null);
  const one=A.create({now:clock});
  assert.deepEqual(one.ingest(A.sample('hype','level',{now:clock})).cues,['level']);
});
