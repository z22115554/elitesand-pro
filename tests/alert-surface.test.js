'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const isolated=require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env,isolated.env);
after(isolated.cleanup);
const {createStore}=require('../server/services/alert-designs');
const D=require('../public/js/alert-design');
const S=require('../public/js/alert-surface');
const lang=require('../public/js/i18n').catalogs;
const drawing='1'.repeat(64)+'.png', other='2'.repeat(64)+'.webp';
const surface=raw=>D.layer({type:'text',surface:raw}).surface;
const project=(event,extra)=>{
  const {tier,index}=D.choices(event)[0];
  return D.normalize({version:1,event,tier,variant:index,duration:4,layers:[],...extra});
};

test('backplates are opt-in, shared across event types and independent of foreground media',()=>{
  for(const event of D.events){
    const before=project(event,{layers:[{type:'text'}]});
    assert.ok(!Object.hasOwn(before.layers[0],'surface'));
    assert.ok(!Object.hasOwn(before.titleBox,'surface'));
    const plate={shape:'pill',asset:drawing,keepDecor:true};
    const pieces={plate:{surface:plate}};
    const layers=[{type:'image',asset:other,surface:plate},
      {type:'effect',effect:'paint',brush:{kind:'label'},surface:plate}];
    const d=project(event,{layers,pieces,titleBox:{surface:plate},components:[{id:1,name:'art',duration:2,layers}]});
    assert.deepEqual(d.layers[0].surface,d.layers[1].surface);
    assert.deepEqual(d.pieces.plate.surface,d.titleBox.surface);
    assert.deepEqual(d.components[0].layers[0].surface,d.layers[1].surface);
    assert.equal(d.layers[0].asset,other);
    assert.equal(d.layers[0].surface.keepDecor,true);
    assert.deepEqual(D.assets(d).sort(),[drawing,other]);
    assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(d))),d);
  }
});

test('invalid images, geometry and nested paths never become drawing instructions',()=>{
  for(const raw of [
    [],false,{}, {shape:'url(http://invalid)'},{shape:'image',asset:'../file.png'},
    {shape:'image',asset:'0'.repeat(64)+'.mp3'},{shape:'rect',asset:false},
    {shape:'custom',points:[[0,0],[0,1]]},{shape:'custom',points:Array(33).fill([1,1])},
    {shape:'custom',points:[[0,0],[1,1],[null,99]]},{shape:'custom',points:Array(4)},
  ])assert.throws(()=>surface(raw),/INVALID_DESIGN/);
  const shape=surface({shape:'custom',points:[[1,2],[5,120],[-3,80]],width:1e9,height:-20,
    color:'url(red)',strokeWidth:500,fill:'pattern',fit:'repeat',callback:'code',sides:3.7});
  assert.equal(shape.callback,undefined);
  assert.equal(shape.width,500);
  assert.equal(shape.height,1);
  assert.equal(shape.sides,4);
  assert.equal(shape.strokeWidth,120);
  assert.deepEqual(shape.points,[[1,2],[5,100],[0,80]]);
  assert.match(shape.color,/^#[0-9a-f]{6}$/);
  assert.equal(shape.fill,'gradient');
  assert.equal(shape.fit,'cover');
  assert.equal(shape.keepDecor,false);
});

const box={x:110,y:65,w:200,h:100};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
test('bounds and animated surface controls respect local centers and backwards seeks',()=>{
  const base=surface({shape:'rect',width:50,height:160,angle:90,dx:8,dy:-4});
  const b=S.bounds(base,box);
  assert.equal(b.x,118);
  assert.equal(b.y,61);
  close(b.w,160);
  close(b.h,100);
  const c=S.bounds({...base,shape:'circle',angle:17},box);
  close(c.w,100);close(c.h,100);
  assert.deepEqual(S.bounds(null,box),box);
  const keys=(a,b)=>[{at:0,value:a},{at:2,value:b}];
  const l=D.layer({type:'text',surface:base,tracks:{
    'surface.dx':keys(-20,40),'surface.width':keys(80,160),
    'surface.color':keys('#000000','#ffffff'),'surface.imageAngle':keys(-20,60),
  }});
  const at=t=>D.poseAt(l,t,4).style.surface;
  const middle=at(1);
  assert.deepEqual([middle.dx,middle.width,middle.color,middle.imageAngle],[10,120,'#808080',20]);
  assert.notDeepEqual(at(2),middle);
  assert.deepEqual(at(1),middle);
  assert.deepEqual(l.surface,base);
});

function recording(t) {
  class Path {
    commands=[];
    moveTo(...p){this.commands.push(['M',...p]);}
    lineTo(...p){this.commands.push(['L',...p]);}
    arcTo(...p){this.commands.push(['A',...p]);}
    ellipse(...p){this.commands.push(['E',...p]);}
    rect(...p){this.commands.push(['R',...p]);}
    closePath(){this.commands.push(['Z']);}
  }
  const old=globalThis.Path2D;
  globalThis.Path2D=Path;
  t.after(()=>{if(old)globalThis.Path2D=old;else delete globalThis.Path2D;});
  const history=[],clips=[],pictures=[],fills=[],strokes=[];
  return {
    globalAlpha:.8, matrix:[],clips,pictures,fills,strokes,
    getTransform(){return this.matrix.slice();},
    setTransform(m){this.matrix=m;},
    save(){history.push([this.globalAlpha,this.getTransform()]);},
    restore(){[this.globalAlpha,this.matrix]=history.pop();},
    translate(x,y){this.matrix.push([x,y]);},
    rotate(a){this.matrix.push(a);},
    clip(path,rule){clips.push({path,rule});},
    createLinearGradient(...args){return {args,stops:[],addColorStop(n,c){this.stops.push([n,c]);}};},
    fillRect(){fills.push([this.fillStyle,this.globalAlpha]);},
    stroke(){strokes.push([this.strokeStyle,this.lineWidth,this.globalAlpha]);},
    drawImage(src,...args){pictures.push([args,this.globalAlpha,this.getTransform()]);},
  };
}

test('all paths, decoration clips and hidden plates leave the caller’s transform and alpha intact',t=>{
  const ctx=recording(t);
  assert.equal(S.draw(ctx,null,box),false);
  for (const shape of S.shapes) {
    const s=surface({shape,angle:16,fillOpacity:50,strokeWidth:4,stroke:'#ff00aa'});
    const n=ctx.clips.length;
    assert.equal(S.draw(ctx,s,box),true);
    if(shape!=='hidden'){
      const {path,rule}=ctx.clips[n];
      assert.equal(rule,'evenodd');
      assert.ok(path.commands.length>0);
      for(const parts of path.commands)assert.ok(parts.slice(1).every(Number.isFinite));
    }else assert.equal(ctx.clips.length,n);
    assert.equal(S.clip(ctx,s,box),shape!=='hidden');
    assert.deepEqual(ctx.matrix,[]);
    assert.equal(ctx.globalAlpha,.8);
  }
  const count=S.shapes.length-2;
  assert.equal(ctx.fills.length,count);
  assert.equal(ctx.strokes.length,count);
  assert.equal(ctx.fills[0][0].stops.length,2);
  assert.equal(ctx.fills[0][1],.4);
  assert.deepEqual(ctx.strokes[0],['#ff00aa',8,.8]);
});

test('transparent image mode paints only pixels from the source and background images fit independently',t=>{
  const picture={naturalWidth:150,naturalHeight:150};
  const ctx=recording(t);
  for(const fit of ['contain','cover','stretch']){
    S.draw(ctx,surface({shape:'image',fit,imageOpacity:25,asset:drawing,imageAngle:90,imageX:12}),box,picture);
  }
  assert.equal(ctx.fills.length,0);
  assert.equal(ctx.strokes.length,0);
  assert.deepEqual(ctx.pictures.map(([args])=>args),[
    [-50,-50,100,100],[-100,-100,200,200],[-100,-50,200,100],
  ]);
  assert.equal(ctx.pictures[0][1],.2);
  assert.deepEqual(ctx.pictures[0][2],[[110,65],0,[12,0],Math.PI/2]);
  S.draw(ctx,surface({shape:'ellipse',asset:drawing,fill:'solid'}),box,picture);
  assert.equal(ctx.pictures.length,4);
  assert.equal(ctx.fills.length,1);
  assert.equal(ctx.strokes.length,1);
  ctx.drawImage=()=>{throw new Error('decode');};
  assert.throws(()=>S.draw(ctx,surface({shape:'image',asset:drawing}),box,picture),/decode/);
  assert.deepEqual(ctx.matrix,[]);
  assert.equal(ctx.globalAlpha,.8);
});

test('an image referenced only by a backplate is included in export and import',async()=>{
  const db=name=>createStore(path.join(isolated.env.ELITESAND_DATA_DIR,name));
  const source=db('source');
  const {asset}=source.upload(fs.readFileSync(path.join(__dirname,'../public/img/live-stage/guide/obs-tools.png')));
  const d=project('raid',{layers:[{type:'text',surface:{shape:'star',asset,sides:8}}]});
  const {item}=source.save({name:'Background',design:d});
  const destination=db('restored');
  const copy=destination.importPackage(await source.exportPackage(item.id)).item;
  assert.deepEqual(copy.design,d);
  assert.deepEqual(D.assets(copy.design),[asset]);
  assert.ok(await destination.exportPackage(copy.id));
});

test('shape names, field labels and editor actions are translated in all supported languages',()=>{
  const names=[...S.shapes,...Object.keys(surface({shape:'star'})),
    'slantShape','title','original','tips','point','insert','remove','move','gradient','solid','none',
    'choose','upload','clear','contain','cover','stretch','layout'];
  for (const locale of Object.values(lang)) for(const k of names){
    const id='alertDesign.surface.'+k;
    assert.ok(locale[id]?.trim(),id);
  }
});
