'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {createPublisher} = require('../server/services/practice-card-drops');
const {createCardShows} = require('../server/services/practice-card-shows');

test('issuer stock is account bound and resolves opaque slots without sending profile IDs', async () => {
  let time=Date.now();
  const pool='a'.repeat(32), profileId='local-only';
  const slot=createHash('sha256').update(profileId).digest('hex').slice(0,32);
  const store={summary:()=>({settings:{artPool:{id:pool,entries:[{profileId,limit:3}]}}})};
  const publisher=createPublisher({endpoint:'https://cards.test',clientId:'local',now:()=>time,request:async(url,init)=>{
    if(url.endsWith('/device'))return Response.json({device_code:'temporary',user_code:'temporary',expires_in:600});
    if(url.endsWith('/token'))return Response.json({access_token:'isolated'});
    if(url.endsWith('/validate'))return Response.json({user_id:'42',client_id:'local',login:'channel',expires_in:6000});
    assert.equal(url,'https://cards.test/v1/manage/inventory');
    assert.deepEqual(JSON.parse(init.body),{pool});
    return Response.json({pool,slots:[{slot,issued:2,cap:3}]});
  }});
  await publisher.handle('bind',{});time+=6000;await publisher.handle('bind',{});
  const login='channel';
  const data=await publisher.handle('inventory',{login,pool},store);
  assert.deepEqual(data.stock,[{profileId,limit:3,issued:2}]);
  await assert.rejects(publisher.handle('inventory',{login:'other',pool},store),{status:409});
  await assert.rejects(publisher.handle('report',{login,from:time-32*86400000,to:time},store),{status:400});
});

test('a singing host keeps a viewer waiting and reports the position without leaking the code',async()=>{
  const events=[];
  const proof='ABCD2345';
  const shows=createCardShows({initial:{enabled:true,confirm:false,minGrade:'LR'},owner:()=> 'twitch:42',
    feedback:(...args)=>events.push(args),online:()=>true,playing:()=>true,schedule:()=>null,cancel(){},
    redeem:async(code,grade)=>{
      assert.equal(grade,'LR');
      if(code!==proof)throw Object.assign(Error(),{status:422});
      return {spec:{sample:false,source:'audience',mintId:'a'.repeat(32),grade:'LR'}};
    }});
  const input={source:'chat',channelId:'42',userId:'1',code:proof};
  await shows.submit({...input,userId:'2',code:'ZZZZ2234'});
  assert.equal(events[0][1],'card');
  assert.equal((await shows.submit(input)).ok,true);
  assert.deepEqual(events[1],[proof,'singing',1,0,'twitch:42']);
  assert.doesNotMatch(JSON.stringify(shows.snapshot()),/ABCD2345/);
  await shows.dispose();
  assert.equal(events.length,2);
});

test('only the original issuer can project a recent summary to an idle OBS source', async t => {
  const {attachShows}=require('../server/routes/practice-cards');
  const io={to:()=>({emit(){}})};
  const playState={};
  let channel='twitch:42';
  const shows=attachShows(io,{playState},{owner:()=>channel},()=>({}),deps=>
    createCardShows({...deps,schedule:()=>null,cancel(){}}));
  t.after(()=>shows.dispose());
  const id=shows.cacheReport({from:1,to:2,claimed:3,grades:{LR:1},songs:[{song:'Trial',claimed:3}],
    secret:'private',art:'private'});
  assert.throws(()=>shows.projectReport(id),/OBS/);
  const sent=[];
  shows.connect({emit:(event,data)=>sent.push(data)});
  assert.throws(()=>shows.projectReport('other'));
  for (const state of [{isPlaying:true},{currentTrack:{id:'1'},currentTrackStarted:true},{emergencyHide:true}]) {
    Object.assign(playState,state);
    assert.throws(()=>shows.projectReport(id));
    for(const key of Object.keys(state)) delete playState[key];
  }
  channel='twitch:9';
  assert.throws(()=>shows.projectReport(id));
  assert.equal(sent.length,0);
  channel='twitch:42';
  assert.equal(shows.projectReport(id),true);
  assert.equal(sent[0].type,'card-report');
  assert.equal(sent[0].report.songs[0].song,'Trial');
  for (const [claims, winners] of [
    [[0,0], []], [[1,3,1], ['B']], [[1,1,1], ['A','B','C']], [[4,1,4], ['A','C']],
  ]) {
    const songs = claims.map((n,i) => ({song:'ABC'[i], claimed:n, secret:'private'}));
    const report = shows.cacheReport({claimed:claims.reduce((a,b)=>a+b,0), grades:{}, songs});
    shows.projectReport(report);
    assert.deepEqual(sent.at(-1).report.songs, winners.map(song=>({song,claimed:Math.max(...claims)})));
  }
  assert.doesNotMatch(JSON.stringify(sent),/private/);
});

test('recap labels show the claim count per song, exclude runners-up and handle empty drops', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const window = { I18n:require('../public/js/i18n') };
  const labels=[];
  const ctx = {
    createLinearGradient:()=>({ addColorStop(){} }), fillRect(){}, strokeRect(){},
    measureText: name=>({ width:name.length*30 }),
    fillText(text){labels.push(text);},
  };
  const document = { body:{append(){}}, createElement:()=>({
    getContext:()=>ctx, style:{}, animate(){}, setAttribute(){}, remove(){},
  }) };
  const script=fs.readFileSync(require.resolve('../public/js/practice/card-report.js'),'utf8');
  vm.runInNewContext(script,{window,document,setTimeout:()=>0,clearTimeout(){}});
  function render(counts) {
    labels.length=0;
    const songs=counts.map((claimed,i)=>({song:'歌曲'+(i+1),claimed}));
    window.PracticeCardReport.present({from:1,to:2,grades:{},songs,
      claimed:counts.reduce((sum,n)=>sum+n,0),shows:0,performances:0,limited:0,hidden:0});
    return labels.filter(label=>label.startsWith('歌曲'));
  }
  assert.deepEqual(render([0,0]),[]);
  assert.deepEqual(render([1,3,2]),['歌曲2']);
  assert.deepEqual(render([2,2,1,2]),['歌曲1','歌曲2','歌曲4']);
  assert.ok(labels.includes('領取數並列第一 · 3 首歌'));
  assert.ok(labels.includes('各 2 張'));
  assert.equal(render(Array(14).fill(1)).length,12);
  assert.ok(labels.includes('另有 2 首'));
});
