'use strict';
// Extract *drawing instructions*, never a frame or a callable legacy scene.
// Only trusted source from the build goes through this pass. No editor data,
// uploaded programs, eval or Function constructors participate at runtime.
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const { buildEngine, loadEngine, readCatalog } = require('./build');
const root = path.resolve(__dirname,'../../public');
const geometry = path.join(root,'alert-show/motif-geometry.js');
const catalogFile = path.join(root,'js/alert-motif-data.js');
const locales = ['zh-TW','zh-CN','en','ja','ko','es'];
const strings = { name:'AkiQ', n:13793, amount:'A$ 7531' };
const parse = source => acorn.parse(source,{ecmaVersion:'latest'});
function walk(node, fn) {
  if (!node || typeof node.type !== 'string' || fn(node) === false) return;
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for(const child of value) walk(child, fn);
    else if (value && typeof value === 'object') walk(value, fn);
  }
}

function analyse(engine, catalog) {
  // Read the public registration data once, at build time. Undo the two
  // registration-time decorators so scale and message bindings become data.
  const source = engine.replace('function scaledVar(fn, ax, ay, s0) {',
    "function scaledVar(fn, ax, ay, s0) { return Object.assign(()=>{}, {shape:fn, scale:[ax,ay,typeof s0==='function'?null:s0]});")
    .replace('function genWrap(fn) {','function genWrap(fn) { return fn;');
  const vm = loadEngine(source,'window.profile=()=>CFG;window.p=P;window.hi=HI;');
  const kits = [], types = new Set();
  for (const tier of [...catalog.tiers, ...catalog.donation]) for (const v of tier.variants) {
    const variant = vm.VARS[tier.id][v.index];
    const labels = {};
    let cfg;
    for (const lang of locales) {
      Object.assign(vm.p, { name:strings.name, n:strings.n, dName:strings.name, amountText:strings.amount, lang });
      vm.setTier(tier.id, v.index);
      cfg = vm.profile();
      const text = {};
      for (const key of ['title','ticker','sub1','sub2','medalText']) {
        if(typeof cfg[key]!=='string') continue;
        text[key] = cfg[key].replaceAll(strings.name,'{name}').replaceAll(String(strings.n),'{quantity}').replaceAll(strings.amount,'{amount}');
      }
      labels[lang] = text;
    }
    const shape = variant.fn?.shape || variant.fn || vm.hi[cfg.kind] || (cfg.kind==='card'?vm.sceneCard:vm.scenePanel);
    if (!shape?.name) throw Error(tier.id+':'+v.index+' missing geometry');
    types.add(shape.name);
    const style = {};
    for (const k of ['id','pal','power','coins','led','echo','mascot','slash','flip','hi','tick','teaserHue']) {
      if (cfg[k]!=null) style[k]=cfg[k];
    }
    const sample = {id:shape.name+'-'+tier.id, name:v.name, sound:tier.id+':'+v.index,
      duration:v.dur, slots:[], shape:shape.name, style, labels,
      scale:variant.fn?.scale, binding:cfg.gen && {kind:cfg.gen.kind,subLine:cfg.gen.subLine},
      quantity:vm.TIERS[tier.id].n || 0};
    kits.push(sample);
  }
  if (new Set(kits.map(k=>k.id)).size!==kits.length) throw Error('Non-unique motion');
  return {kits,types};
}
function lower(engine, roots) {
  const ast=parse(engine), defs=new Map();
  // Some shared helpers have later, optimized implementations. JS function
  // declaration hoisting uses the last definition in the concatenated script.
  for(const node of ast.body) if(node.type==='FunctionDeclaration') defs.set(node.id.name,node);
  // Also bind dispatch tables of geometry helpers to the local sinks.
  for(const node of ast.body)if(node.type==='VariableDeclaration'&&node.declarations.length===1){
    const d=node.declarations[0], p=d.init?.properties;
    if(p?.length&&p.every(entry=>defs.has(entry.value?.name)))defs.set(d.id.name,node);
  }
  const cut=n=>engine.slice(n.start,n.end);
  const compiled=new Map(), used=new Set(), pending=[...roots];
  const paths=new Set(['drawImage','fillRect','fill','strokeRect','stroke','fillText','strokeText','putImageData']);
  while(pending.length) {
    const name=pending.pop();
    if(used.has(name))continue;
    used.add(name);
    const fn=defs.get(name);
    if(!fn)throw Error('No geometry source '+name);
    const edits=[], refs=new Set();
    walk(fn,node=>{
      if(node.type==='Identifier'&&defs.has(node.name)&&node.name!==name)refs.add(node.name);
      if(node.type==='IfStatement' && node.consequent.type==='BlockStatement') {
        const part=/parts\.(\w+)\?\.visible/.exec(cut(node.test));
        if(part) {
          const {start,end}=node.consequent;
          edits.push([start+1,start+1,'$group('+JSON.stringify(part[1])+',()=>{'],[end-1,end-1,'});']);
        }
      }
      if(node.type!=='CallExpression')return;
      const callee=node.callee;
      if(callee.type==='Identifier' && callee.name==='cardPart'){
        const box=node.arguments[1];
        edits.push([box.start,box.end,'('+cut(box)+'?.motionOnly?null:'+cut(box)+')']);
      }
      if(callee.type==='Identifier' && callee.name==='alertPiece')edits.push([callee.start,callee.end,'$part']);
      if(callee.type==='Identifier' && callee.name==='runV2')edits.push([callee.start,callee.end,'$sequence']);
      if(callee.type!=='MemberExpression'||callee.computed||!paths.has(callee.property.name))return;
      const from=engine.indexOf('(',callee.end);
      const key=JSON.stringify(callee.property.name);
      // A self-copy must sample this layer's surface, also inside a mask.
      if(callee.property.name==='drawImage'&&node.arguments[0]?.name==='cv'){
        const input=node.arguments[0];edits.push([input.start,input.end,'ctx.canvas']);
      }
      edits.push([callee.start,from+1,'$stroke('+cut(callee.object)+','+key+(node.arguments.length?',':'')]);
    });
    for(const dep of refs) if(!['alertPiece','runV2','exitV2','exitSmear'].includes(dep))pending.push(dep);
    let source=cut(fn);
    for(const [a,b,s] of edits.sort((a,b)=>b[0]-a[0]))source=source.slice(0,a-fn.start)+s+source.slice(b-fn.start);
    compiled.set(name,{source,refs,draws:edits.length>0||roots.has(name)});
  }
  // Pure easing, text metrics, palette and layout helpers stay shared.
  let changed;
  do {
    changed=false;
    for(const item of compiled.values()) if(!item.draws&&[...item.refs].some(r=>compiled.get(r)?.draws)){
      changed=item.draws=true;
    }
  } while(changed);
  const body=[...compiled.values()].filter(d=>d.draws).map(item=>item.source).join('\n');
  if(/\b(?:VARS|varFn|setTier|window\.draw|new Function|eval)\b/.test(body))throw Error('Unexpected scene dependency');
  return '// Generated by tools/alert-show/compile-motifs.js. Only vector sinks can produce pixels.\n'+
    'window.AlertGeometryPrograms=function({stroke:$stroke,part:$part,group:$group,sequence:$sequence}){\n'+
    body+'\nreturn { '+[...roots].sort().join(', ')+' };\n};\n';
}
function compile() {
  const engine=buildEngine();
  const {kits,types}=analyse(engine, readCatalog(engine));
  const output=lower(engine,types);
  const manifest=path.join(__dirname,'motif-slots.json');
  if(fs.existsSync(manifest)){
    const channels=JSON.parse(fs.readFileSync(manifest,'utf8'));
    for(const kit of kits)kit.slots=channels[kit.id]||[];
  }
  return {kits,output,engine};
}
function emit(check=false){
 const {kits,output}=compile();
 if(kits.some(k=>k.slots.length<2))throw Error('Run node tools/alert-show/trace-motifs.js and check the manifest first.');
 const data="// Generated by tools/alert-show/compile-motifs.js\n(function(kits){\n"+
   "  if(typeof module!=='undefined'&&module.exports)module.exports=kits;\n"+
   "  else window.AlertMotifData=kits;\n})([\n"+kits.map(kit=>JSON.stringify(kit)).join(',\n')+"\n]);\n";
 for(const [file,body] of [[geometry,output],[catalogFile,data]]){
   if(check){
     if(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==body)throw Error('Stale file: '+file);
   }else fs.writeFileSync(file,body);
 }
 console.log(kits.length+' motion palettes, '+kits.reduce((n,k)=>n+k.slots.length,0)+' channels.');
}
module.exports={compile,emit,geometry,catalogFile};
if(require.main===module)emit(process.argv.includes('--check'));
