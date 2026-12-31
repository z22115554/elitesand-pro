'use strict';
// node tools/alert-parity/review.js [--serve] [--dir ../alerts-39-all]
// File view uses recorded samples. With --serve it can also play the frozen
// original and either actual export, muted, via a loopback-only stage.
const fs=require('node:fs'),path=require('node:path');
const {parseArgs}=require('node:util');
const Zip=require('adm-zip');
const {root,commit,hash,source}=require('./compare-source');
const {values:opts}=parseArgs({options:{serve:{type:'boolean'},port:{type:'string'},dir:{type:'string'}}});
const folder=path.resolve(opts.dir||path.join(root,'../alerts-39-all'));
const baseline=path.join(folder,'baseline');
const load=file=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
const cases=load(path.join(baseline,'cases.json'));
const modes=['GUI','Code'];
function collect(c){
  if(!/^[a-z0-9-]+$/.test(c.id))throw Error('Invalid case');
  const shots=[];
  const trace=load(path.join(folder,'trace/cases',c.id+'.json'));
  const files={},sizes={},commands={};
  for(const key of modes){
    const file=path.join(folder,key,c.id+'.esalert');
    if(!fs.existsSync(file))continue;
    files[key]=hash(fs.readFileSync(file));
    const track=trace?.[key];
    if(track?.archiveSHA256===files[key]&&!track.nativeCalls){
      commands[key]={total:track.samples.length,changed:track.different.length};
    }
  }
  for(const set of ['','edges/']){
    const dir=path.join(baseline,set);
    const original=load(path.join(dir,'results',c.id+'.json'));
    if(!original)continue;
    if(original.commit!==commit)throw Error('Wrong reference for '+c.id);
    const reports=modes.map(k=>load(path.join(dir,'comparison',k,c.id+'.json')));
    for(const frame of original.frames){
      if(!frame.file)continue;
      const pic={t:frame.t,src:'baseline/'+set+frame.file};
      for(const [i,key] of modes.entries()){
        const report=reports[i], match=report?.frames.find(f=>f.t===frame.t);
        if(!match||report.commit!==commit||report.archiveSHA256!==files[key]||report.baseVisible!==false)continue;
        sizes[key]=report.layers;
        pic[key]=match.rgbaSHA256===frame.rgbaSHA256&&match.nativeDrawCalls===0;
      }
      shots.push(pic);
    }
  }
  const group=load(path.join(baseline,'canvas-'+(c.officialId==='fleet-panels'?'raid-r4-0':c.id)+'.json'));
  if(group?.ids.includes(c.id)&&group.commit===commit&&group.frames.length===group.total&&
     !group.errors.length&&!group.different&&modes.every(k=>files[k]===group.files[k])){
    for(const k of modes)commands[k]={total:group.total,changed:0,
      type:group.ids.length>1?'完整畫布':'圖層與畫布'};
  }
  return {...c,shots:shots.sort((a,b)=>a.t-b.t),sizes,commands};
}
function build(){
  const rows=cases.map(collect);
  const data=JSON.stringify(rows).replaceAll('<','\\u003c');
  const page=fs.readFileSync(path.join(__dirname,'review.html'),'utf8').replace('/* RESULTS */[]',()=>data);
  fs.writeFileSync(path.join(folder,'review.html'),page);
  for(const k of modes){
    const frames=rows.flatMap(row=>row.shots);
    console.log(k,frames.filter(f=>f[k]).length,'of',frames.length,'equal,',frames.filter(f=>f[k]===false).length,'changed');
  }
}
build();
if(opts.serve)serve();
function serve(){
  const express=require('express');
  const app=express();
  const ref=source(baseline),dest=load(path.join(root,'.local/demo-manifest.json')).dest;
  const port=Number(opts.port||3119);
  if(!fs.existsSync(path.join(dest,'index.html')))throw Error('Run node tools/alert-demo/build.js');
  const ids=new Set(cases.map(c=>c.id));
  app.use((req,res,next)=>{
    if(req.headers.host!=='127.0.0.1:'+port)return res.sendStatus(403);
    res.set('X-Content-Type-Options','nosniff');
    res.set('Referrer-Policy','no-referrer');
    next();
  });
  app.get('/',(_,res)=>res.sendFile(path.join(folder,'review.html')));
  app.use('/studio',express.static(dest));
  app.get('/Elitesand-alerts.zip',(_,res)=>res.download(path.join(folder,'Elitesand-alerts.zip')));
  app.use('/remix',express.static(path.join(folder,'remix'),{index:false}));
  // The archived stage has absolute /js and /vendor paths. The demo uses
  // relative files and never reads from those two routes.
  // Match the offline capture environment. An archived stage can otherwise
  // request replacement glyphs not present in the bundled font subset.
  app.use('/alert-show',(_req,res,next)=>{
    res.set('Content-Security-Policy',"style-src 'self' 'unsafe-inline'; font-src 'self' blob: data:");
    next();
  });
  for(const dir of ['alert-show','js','vendor'])app.use('/'+dir,express.static(path.join(ref.frozen,dir)));
  for(const dir of ['baseline/frames','baseline/edges/frames'])app.use('/'+dir,express.static(path.join(folder,dir)));
  app.get('/play/:mode/:id',(req,res)=>{
    const {id,mode}=req.params;
    if(!ids.has(id)||!['original',...modes].includes(mode))return res.sendStatus(404);
    const c=cases.find(c=>c.id===id);
    if(mode==='original')return res.json(ref.official.find(v=>v.id===c.officialId)?.design||null);
    const bytes=new Zip(path.join(folder,mode,id+'.esalert')).readFile('design.json');
    const design=JSON.parse(bytes).design;
    if(design.code?.enabled||design.base?.visible!==false)return res.sendStatus(400);
    res.json(design);
  });
  app.get('/:kind/:name',(req,res)=>{
    const {kind,name}=req.params;
    const ext=kind==='ES5'?'.js':'.esalert';
    if(!['GUI','Code','ES5'].includes(kind)||!name.endsWith(ext)||!ids.has(name.slice(0,-ext.length)))return res.sendStatus(404);
    res.download(path.join(folder,kind,name));
  });
  const server=app.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close(()=>ref.cleanup()));
}
