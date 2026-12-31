'use strict';
// Additional full-frame check for single surfaces or DOM + canvas layers. Requires the
// loopback review server. The main suite checks the composited DOM separately.
const {chromium}=require('@playwright/test');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {hash,commit,write}=require('./compare-source');
const folder=path.resolve(process.argv[2]||'../alerts-39-all');
const cases=JSON.parse(fs.readFileSync(path.join(folder,'baseline/cases.json')));
const ids=process.argv.slice(3);
const origin='http://127.0.0.1:3119';
async function run(){
  const list=ids.map(id=>cases.find(c=>c.id===id));assert.ok(list.length&&list.every(Boolean));
  // Multiple originals can be compared against the same authoring result
  // only when the exports and the input event are actually identical.
  const files={};
  for(const key of ['GUI','Code']){
    const hashes=list.map(c=>hash(fs.readFileSync(path.join(folder,key,c.id+'.esalert'))));
    assert.equal(new Set(hashes).size,1);files[key]=hashes[0];
  }
  for(const c of list)assert.deepEqual([c.duration,c.event,c.values],[list[0].duration,list[0].event,list[0].values]);
  const browser=await chromium.launch({args:['--disable-gpu','--disable-background-timer-throttling','--disable-accelerated-2d-canvas']});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    // The archived desktop boot script can request additional online fonts.
    // Compare like for like, with the same local faces as the frozen suite.
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin);
    await page.evaluate(async list=>{
      const single=list.length>1||!list[0].officialId;
      document.body.replaceChildren();
      async function player(c,key){
        const design=await (await fetch('play/'+key+'/'+c.id)).json();
        const frame=document.createElement('iframe');
        frame.width=1920;frame.height=1080;
        const messages=new Map();
        const wait=type=>new Promise((yes,no)=>{
          const timeout=setTimeout(()=>no(Error('Timeout '+type)),25000);
          messages.set(type,()=>{clearTimeout(timeout);yes();});
        });
        addEventListener('message',ev=>{
          if(ev.source!==frame.contentWindow||ev.data.source!=='alert-show-stage')return;
          messages.get(ev.data.type)?.();
          if(['design-warning','error'].includes(ev.data.type))throw Error(JSON.stringify(ev.data));
        });
        frame.src=(key==='original'?'':'studio/')+'alert-show/stage.html?mute=1';
        const ready=wait('ready');document.body.append(frame);await ready;
        const w=frame.contentWindow;
        let pending=new Map(),seq=0;
        Object.defineProperty(w.performance,'now',{value:()=>0});
        w.requestAnimationFrame=fn=>{pending.set(++seq,fn);return seq;};
        w.cancelAnimationFrame=n=>pending.delete(n);
        if(key!=='original')w.draw=()=>{throw Error('Unexpected original draw');};
        const started=wait('started');
        w.postMessage({...c.values,eventType:c.event,id:c.id,tier:design?.tier||c.tier,
          variant:design?.variant??c.variant,target:'alert-show-stage',type:'play',muted:true,volume:0,design},location.origin);
        await started;await w.document.fonts.ready;
        const canvas=w.document.querySelector('#c'),ctx=canvas.getContext('2d');
        const media=new Map();
        if(!single)for(const img of w.document.querySelectorAll('#design-stage img')){
          const url=img.getAttribute('src');
          if(!url||media.has(url))continue;
          let bytes;
          if(/^data:image\/webp;base64,/.test(url)){
            bytes=Uint8Array.from(atob(url.slice(url.indexOf(',')+1)),c=>c.charCodeAt(0));
          }else{
            const response=await w.fetch(url);
            if(!response.ok)throw Error('Missing image');
            bytes=await response.arrayBuffer();
          }
          const digest=await crypto.subtle.digest('SHA-256',bytes);
          media.set(url,Array.from(new Uint8Array(digest)).join('-'));
        }
        return i=>{
          const tasks=[...pending];pending.clear();
          if(!tasks.length)throw Error('No RAF');
          for(const [,fn] of tasks)fn(i/60*1000);
          if(!single){
            const stage=w.document.getElementById('design-stage');
            if(!stage||!stage.children.length)throw Error('Missing design DOM');
            const pixels=[];
            for(const el of stage.querySelectorAll('canvas')){
              if(!el.width||!el.height||el.style.visibility==='hidden'||el.style.display==='none')continue;
              pixels.push(new Uint32Array(el.getContext('2d').getImageData(0,0,el.width,el.height).data.buffer));
            }
            // A desktop file and its data URL in the static demo must contain
            // identical bytes. Compare the DOM using that content identity.
            let markup=stage.outerHTML;
            for(const [url,id] of media)markup=markup.replaceAll('src="'+url+'"','src="'+id+'"');
            return {markup,pixels};
          }
          if(canvas.width!==1920||canvas.height!==1080||w.document.querySelectorAll('canvas').length!==1)throw Error('Not a single canvas');
          return new Uint32Array(ctx.getImageData(0,0,1920,1080).data.buffer);
        };
      }
      const players=[];
      for(const c of list)players.push(await player(c,'original'));
      for(const key of ['GUI','Code'])players.push(await player(list[0],key));
      window.compareAt=i=>{
        const [ref,...rest]=players.map(p=>p(i));
        if(!single){
          const differences=[];
          return {i,visible:ref.markup.length,surfaces:ref.pixels.length,differences,deltas:rest.map((r,index)=>{
            if(ref.markup!==r.markup){
              let j=0;while(j<ref.markup.length&&ref.markup[j]===r.markup[j])j++;
              throw Error('DOM mismatch '+i+' '+ref.markup.slice(j-24,j+84)+' vs '+r.markup.slice(j-24,j+84));
            }
            if(ref.pixels.length!==r.pixels.length)throw Error('Surface count');
            let diff=0;
            for(const [k,a] of ref.pixels.entries()){
              const b=r.pixels[k];
              if(a.length!==b.length)throw Error('Surface dimension');
              const before=diff;
              for(let j=0;j<a.length;j++)if(a[j]!==b[j])diff++;
              if(before!==diff)differences.push({index,k,pixels:diff-before,length:a.length});
            }
            return diff;
          })};
        }
        let visible=0;
        for(let j=0;j<ref.length;j++)if(ref[j])visible++;
        return {i,visible,deltas:rest.map(p=>{
          let count=0;
          for(let j=0;j<p.length;j++)if(p[j]!==ref[j])count++;
          return count;
        })};
      };
    },list);
    const total=Math.ceil(list[0].duration*60-1e-7);
    const scope=list.length>1||!list[0].officialId?'RGBA, single canvas':'Stage DOM markup and individual visible canvas surfaces, before CSS compositing';
    const report={ids,scope,commit,files,fps:60,total,offline:true,frames:[],errors};
    const dest=path.join(folder,'baseline','canvas-'+ids[0]+'.json');
    for(let i=0;i<total;i+=8){
      report.frames.push(...await page.evaluate(([at,end])=>Array.from({length:end-at},(_,j)=>window.compareAt(at+j)),[i,Math.min(total,i+8)]));
      report.different=report.frames.filter(r=>r.deltas.some(Boolean)).length;
      write(dest,report);
      if(i%80===0)console.log(i,report.different,errors.length);
      if(errors.length)throw Error('Browser error at '+i);
    }
    assert.ok(report.frames.some(f=>f.visible>100));assert.equal(report.different,0);console.log('Exact',total);
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
