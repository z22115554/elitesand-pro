/* Editor-only ES5 generator. Input and output are JSON. No native callbacks, DOM or live playback. */
'use strict';
importScripts('/vendor/js-interpreter.min.js');
self.onmessage=({data})=>{
  try{
    if(typeof data.source!=='string'||data.source.length>64000||typeof data.raw!=='string'||data.raw.length>4194304)throw Error();
    const code='JSON.stringify((function(project){\n"use strict";\n'+data.source+'\n})(JSON.parse(snapshot)));';
    const vm=new self.JSInterpreter(code);
    vm.REGEXP_MODE=0;
    const root=vm.globalObject;
    for(const k of ['window','self','eval','Function','Date','RegExp','setTimeout','setInterval','clearTimeout','clearInterval']){
      delete root.properties[k];
    }
    delete vm.FUNCTION_PROTO.properties.constructor;
    vm.setProperty(root,'snapshot',data.raw);
    let remaining=500000;
    while(vm.step())if(--remaining===0)throw Error();
    if(typeof vm.value!=='string'||vm.value.length>4194304)throw Error();
    self.postMessage({result:vm.value});
  }catch{self.postMessage({error:true});}
};
