'use strict';
// Desktop and preview share the exact same Three.js instance. The import never
// grants URL or file access and only feeds the validated default scene to Three.
window.StageGLB=(()=>{
  const maxBytes=128*1024*1024;
  const path=new URL('glb-worker.js',document.currentScript.src);
  function failure(code,detail=''){
    const messages={
      format:'請使用 glTF 2.0 的單檔 GLB 格式。',
      external:'舞台引用外部檔案。請將模型與貼圖一併嵌入 GLB。',
      unsupported:'舞台包含不支援的功能。請改用靜態網格、內嵌 PNG 或 JPEG，關閉壓縮後重新匯出。',
      invalid:'舞台資料不完整或無法解析，請重新匯出 GLB。',
      empty:'預設場景沒有可顯示的舞台網格。',
      'too-large':'舞台超過匯入上限，請簡化模型或縮小貼圖。',
      texture:'無法解碼貼圖，請重新匯出內嵌的 PNG 或 JPEG。',
      worker:'無法啟動本機舞台檢查。請重新開啟導播台。',
      timeout:'舞台檢查逾時，請簡化模型後再試。'
    };
    if(!Object.hasOwn(messages,code))code='invalid';
    return Object.assign(new Error(messages[code]+(detail?'（'+detail+'）':'')),{code,detail})
  }
  function aborted(){return new DOMException('已取消匯入舞台。','AbortError')}
  function inspect(bytes,signal){
    return new Promise((resolve,reject)=>{
      let worker,timer;
      const stop=()=>{
        clearTimeout(timer);
        signal?.removeEventListener('abort',cancel);
        worker?.terminate()
      };
      const fail=e=>{stop();reject(e)};
      const cancel=()=>fail(aborted());
      try{
        worker=new Worker(path);
        worker.onmessage=({data})=>{
          stop();
          if(data.code)reject(failure(data.code,data.detail));
          else resolve(data)
        };
        worker.onerror=e=>{e.preventDefault();fail(failure('worker'))};
        worker.onmessageerror=()=>fail(failure('worker'));
        signal?.addEventListener('abort',cancel,{once:true});
        timer=setTimeout(()=>fail(failure('timeout')),30000);
        // Do not detach the caller's bytes. A successful preview may be saved.
        worker.postMessage(bytes)
      }catch{fail(failure('worker'))}
    })
  }
  function own(scene,images){
    // Collect only GLB-owned resources, before the desk attaches any displays,
    // stage lights or replacement materials. Clones can share the same objects.
    const resources=new Set();
    scene.traverse(node=>{
      if(node.geometry)resources.add(node.geometry);
      if(node.isLight)resources.add(node);
      if(!node.material)return;
      for(const mat of Array.isArray(node.material)?node.material:[node.material]){
        if(resources.has(mat))continue;
        resources.add(mat);
        for(const value of Object.values(mat))if(value?.isTexture)resources.add(value)
      }
    });
    return ()=>{
      for(const value of resources)value.dispose?.();
      resources.clear();
      for(const image of images)image.close();
      images.length=0
    }
  }
  async function load(data,{signal}={}){
    if(signal?.aborted)throw aborted();
    if(data?.byteLength>maxBytes)throw failure('too-large','GLB 128 MiB');
    const bytes=ArrayBuffer.isView(data)?data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength):data;
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<28)throw failure('format');
    const stage=await inspect(bytes,signal);
    const {json,start,images,stats}=stage;
    let dispose;
    try{
      if(signal?.aborted)throw aborted();
      const T=window.THREE;
      const manager=new T.LoadingManager();
      manager.setURLModifier(()=>{throw failure('external')});
      const loader=new window.StageGLTFLoader(manager);
      loader.register(parser=>{
        // Use the validated bitmaps directly, avoiding temporary object URLs
        // (including r169's fallback to an untextured mesh on decode failure).
        parser.loadImageSource=async i=>{
          const texture=new T.Texture(images[i]);
          texture.needsUpdate=true;
          texture.userData.mimeType=json.images[i].mimeType;
          return texture
        };
        return {
          name:'EmbeddedStage',
          loadBufferView(i){
            const view=json.bufferViews[i],offset=start+(view.byteOffset||0);
            return Promise.resolve(stage.bytes.slice(offset,offset+view.byteLength))
          }
        }
      });
      const {scene}=await loader.parseAsync(json,'');
      dispose=own(scene,images);
      if(signal?.aborted)throw aborted();
      scene.traverse(node=>{
        // Three r169 clones repeated punctual lights, but can leave their
        // target pointing at a detached copy instead of the cloned child.
        if((node.isDirectionalLight||node.isSpotLight)&&node.target.parent!==node){
          const child=node.children[0];
          if(child&&!child.isMesh&&child.position.equals(node.target.position))node.target=child;
          else node.add(node.target)
        }
      });
      scene.updateMatrixWorld(true);
      scene.traverse(node=>{
        if(!node.matrixWorld.elements.every(Number.isFinite))throw failure('invalid')
      });
      return {scene,stats,dispose}
    }catch(error){
      if(dispose)dispose();else for(const bitmap of images)bitmap.close();
      if(error?.name==='AbortError'||error?.code==='external')throw error;
      throw failure('invalid')
    }
  }
  return Object.freeze({maxBytes,load})
})();
