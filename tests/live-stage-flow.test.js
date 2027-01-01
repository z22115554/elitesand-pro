'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const ctx=vm.createContext({});
for(const file of ['world','sets','meter','timing','moves','optics','rig','portraits','intake']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','live-stage','engine',file+'.js'),'utf8'),ctx);
}
const phrase=(i,start,duration=2,n=12)=>({
  text:Array.from({length:n},(_,j)=>String.fromCodePoint(0x4e00+i*20+j)).join(''),
  time:start*1000,duration:duration*1000
});
const plan=(lyrics,level=t=>t>=16&&t<28||t>=48&&t<58?215:65)=>ctx.LivePV.plan({
  meta:{title:'Fixture'},lyrics,
  beatmap:{duration:64,bpm:120,beats:Array.from({length:128},(_,i)=>i/2),
    energyRate:20,energy:Array.from({length:1280},(_,i)=>level(i/20))}
});

test('Separate loud passages in uninterrupted new lines are musical peaks without a forced chorus',()=>{
  const t=plan(Array.from({length:30},(_,i)=>phrase(i,2+i*2)));
  assert.equal(t.hooks.length,0);
  assert.equal(t.meta.sections.some(s=>s.label==='pre_chorus'),false);
  assert.ok(t.meta.musicPeaks.some(p=>p.start<20&&p.end>=18));
  assert.ok(t.meta.musicPeaks.some(p=>p.start<52&&p.end>=50));
  assert.ok(t.flowAt(18).peak>.5);
  assert.ok(t.flowAt(18).rap>.75);
  assert.equal(t.flowAt(18).repeat,0);
});

test('Returning phrases retain their chorus timing and their independent recurrence cue',()=>{
  const lyrics=Array.from({length:30},(_,i)=>phrase(i,2+i*2));
  for(let j=0;j<5;j++)lyrics[23+j]=phrase(7+j,48+j*2);
  const t=plan(lyrics);
  assert.ok(t.hooks.some(h=>h.start<=18&&h.end>=22));
  assert.ok(t.hooks.some(h=>h.start<=50&&h.end>=54));
  assert.equal(t.flowAt(18).repeat,1);
  assert.equal(t.flowAt(50).repeat,1);
  assert.equal(t.flowAt(10).repeat,0);
});

test('Word timestamps, dense lines and gaps can change delivery within one song',()=>{
  const held=phrase(1,2,4,2);
  held.words=[...held.text].map((text,i)=>({text,start:i*2000,duration:2000}));
  const lines=[held,...Array.from({length:5},(_,i)=>phrase(i+2,6+i*2,2,15)),phrase(9,25,3,4)];
  const t=plan(lines);
  assert.ok(t.flowAt(4).sustain>.85);
  assert.equal(t.flowAt(4).rap,0);
  assert.ok(t.flowAt(6).change>.8);
  assert.ok(t.flowAt(10).rap>.85&&t.flowAt(10).density>.85);
  assert.ok(t.flowAt(32).pause>.8);
  assert.equal(t.flowAt(32).rap,0);
  const saved={...t.flowAt(6)};
  for(let i=650;i>=-10;i--){
    for(const value of Object.values(t.flowAt(i/10)))assert.ok(value>=0&&value<=1);
  }
  assert.deepEqual({...t.flowAt(6)},saved);
});

test('Instrumental ticks never simulate vocals, while a returning beat follows real silence',()=>{
  const t=plan([],s=>s<16?0:s<28?220:85);
  assert.equal(t.musicOnly,true);
  assert.equal(t.cutAccents.length,0);
  assert.equal(t.hooks.length,0);
  assert.ok(t.flowAt(10).pause>.9);
  assert.ok(t.flowAt(16).returnHit>.8);
  assert.equal(t.flowAt(22).pause,0);
  for(let i=0;i<64;i++){
    const f=t.flowAt(i);
    for(const k of ['density','rap','change','sustain','repeat'])assert.equal(f[k],0);
  }
});

const syllables=(time,parts=['甲','甲','乙'],lengths=[490,510,620])=>{
  let start=0;
  const words=parts.map((text,i)=>{
    const word={text,start,duration:lengths[i]};
    start+=word.duration;
    return word;
  });
  return {time,duration:start,text:parts.join(' '),words};
};
const threeHits=t=>[4,4.5,5,20,20.5,21].some(a=>t>=a&&t<a+.1)?225:40;

test('Cut accents keep actual word starts and ends separate from lyric display lead and drum times',()=>{
  const lines=[syllables(20000,['乙','丁','丙']),syllables(4000)];
  const t=plan(lines,threeHits);
  assert.equal(t.cutAccents.length,2);
  assert.deepEqual(Array.from(t.cutAccents[0].times),[4,4.49,5]);
  assert.equal(t.cutAccents[0].source,'words');
  assert.equal(t.cutAccents[0].end,5.62);
  assert.equal(t.cutAccents[1].source,'onsets');
  assert.deepEqual(Array.from(t.cutAccents[1].times),[20,20.49,21]);
  assert.ok(t.cutAccents.every(c=>c.score>=.64&&c.score<=1));
  assert.deepEqual(t.cutAccents,plan(lines,threeHits).cutAccents);
});

test('Two and four word attacks retain their actual timing without adding an extra beat',()=>{
  const lyrics=[syllables(4000,['甲','乙'],[490,530]),syllables(10000,['戊','己','庚','辛'],[490,510,500,480])];
  const music=t=>[4,4.5,10,10.5,11,11.5].some(a=>t>=a&&t<a+.1)?225:40;
  const {cutAccents}=plan(lyrics,music);
  assert.deepEqual(Array.from(cutAccents,c=>Array.from(c.times)),[[4,4.49],[10,10.49,11,11.5]]);
  assert.ok(cutAccents.every(c=>c.source==='onsets'));
});

test('Line-only lyrics need a distinct group of measured beats, never a steady loop or a sustained note',()=>{
  const line={time:4000,duration:2100,text:'甲乙丙丁戊己庚辛'};
  const music=t=>[4,4.5,5,5.5].some(a=>t>=a&&t<a+.1)?225:40;
  const {cutAccents}=plan([line],music);
  assert.deepEqual(Array.from(cutAccents,c=>Array.from(c.times)),[[4,4.5,5,5.5]]);
  assert.equal(cutAccents[0].source,'beats');
  assert.equal(plan([line],t=>t%.5<.09?225:40).cutAccents.length,0);
  assert.equal(plan([line],()=>0).cutAccents.length,0);
  assert.equal(plan([{...line,text:'啊'}],music).cutAccents.length,0);
});

test('A short separate line per syllable works only with actual measured durations',()=>{
  const lines=['甲','乙','丙'].map((text,i)=>({time:4000+500*i,duration:390+i*30,text}));
  const t=plan(lines,threeHits);
  assert.equal(t.cutAccents.length,1);
  assert.deepEqual(Array.from(t.cutAccents[0].times),[4,4.5,5]);
  assert.equal(t.cutAccents[0].end,5.45);
  assert.equal(plan(lines.map(({time,text})=>({time,text})),threeHits).cutAccents.length,0);
});

test('Do not manufacture three cuts from a long note, guessed subdivisions, loose or unsupported words',()=>{
  for(const line of [
    syllables(4000,undefined,[490,510,1350]),
    syllables(4000,undefined,[500,500,500]),
    syllables(4000,undefined,[300,700,550]),
    syllables(4000,['甲','乙','丙','丁'],[490,510,500,480]),
    {...syllables(4000),text:'不相符'},
    {...syllables(4000),words:[]}
  ])assert.equal(plan([line],threeHits).cutAccents.length,0);
  assert.equal(plan([syllables(4000)],()=>120).cutAccents.length,0);
  assert.equal(plan([syllables(4000)],t=>t<4.9?threeHits(t):40).cutAccents.length,0);
});
