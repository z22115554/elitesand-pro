'use strict';
// Refresh the reviewed channel manifest after editing the drawing source.
// Traverse the timeline without subscribing to any layers. No screenshots,
// scene documents, runtime code generation or private viewer data are used.
const fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const {chromium}=require('@playwright/test');
const express=require('express');
const {compile,geometry}=require('./compile-motifs');
async function trace(){
  const {kits,output}=compile();
  const app=express();
  app.get('/',(_,res)=>res.type('html').send('<base href="/alert-show/"><canvas id="c" width="1920" height="1080"></canvas><script src="engine.js"></script>'));
  app.use(express.static(path.resolve(__dirname,'../../public')));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const browser=await chromium.launch({channel:'chromium',args:['--disable-gpu']});
  try{
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/?dither=0');
    await page.evaluate(()=>window.ready);
    await page.addScriptTag({content:output});
    await page.addScriptTag({content:'window.AlertMotifData='+JSON.stringify(kits)});
    await page.addScriptTag({path:path.join(path.dirname(geometry),'design-motifs.js')});
    // Keep asset dimensions, metrics and branch decisions, skip costly
    // offscreen rasterization. The separate parity suite always paints pixels.
    await page.evaluate(()=>{
      const proto=CanvasRenderingContext2D.prototype;
      for(const action of ['drawImage','fill','stroke','fillRect','strokeRect','fillText','strokeText','clearRect','putImageData'])
        proto[action]=function(){};
    });
    const slots={};
    for(const k of kits){
      slots[k.id]=await page.evaluate(({id,fps})=>{
        const kit=AlertMotifs.patterns.get(id), out=new Set();
        const ctx=document.createElement('canvas').getContext('2d');
        ctx.canvas.width=1920;ctx.canvas.height=1080;
        P.msg='Thank you';P.amountText='NT$ 340';P.n=43;
        for(let i=0;i<kit.duration*fps;i++)AlertMotifs.render(ctx,kit,i/fps,new Map(),out);
        return [...out];
      },{id:k.id,fps:Number(process.argv[2])||30});
      if(slots[k.id].length<2)throw Error(k.id+' missing channels');
      console.log(k.id,slots[k.id].join(','));
    }
    fs.writeFileSync(path.join(__dirname,'motif-slots.json'),JSON.stringify(slots,null,2)+'\n');
  }finally{await browser.close();server.close();}
}
trace().catch(e=>{console.error(e);process.exit(1);});
