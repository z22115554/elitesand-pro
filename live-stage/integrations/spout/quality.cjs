'use strict';
// Only local launcher and user actions in the GPU desk may resize VTS. The bridge exposes no resize route.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const classify=require('../../performer.js').createAlignmentMask();
const {nativeFile,stateDir}=require('./paths.cjs');
// The Mac desk shares the settings and silhouette helpers only. Never
// resolve a Windows executable against the signed macOS manifest.
const exe=process.platform==='darwin'?null:nativeFile('window-preview.exe');
const backup=path.join(stateDir,'vts-window-placement.bin');
const owner=path.join(stateDir,'hd-preview.bin');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function place(mode){
 execFileSync(exe,['--'+mode],{windowsHide:true,timeout:12000,stdio:'ignore',env:{...process.env,ELITESAND_STAGE_PLACEMENT_DIR:stateDir}});
}
function identity(){
 const result=execFileSync(exe,['--identity'],{windowsHide:true,timeout:4000,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(!/^\d+-[a-fA-F0-9]{16}-[a-fA-F0-9]+$/.test(result))throw Error('無法識別原本的 VTS 視窗。');
 return result;
}
function hasBackup(){
 if(!fs.existsSync(backup))return false;
 // A saved placement is valid only for the exact process/window that created it.
 try{place('has-backup');return true}catch(e){return e.status!==3}
}
function ownerTime(){
 return fs.existsSync(owner)?fs.statSync(owner,{bigint:true}).mtimeNs:null;
}
function owned(){
 try{return fs.readFileSync(owner).equals(fs.readFileSync(backup))}catch{return false}
}
function restore(explicit=false){
 if(explicit?fs.existsSync(backup):owned())place('restore');
 if(fs.existsSync(owner))fs.unlinkSync(owner);
}
// Compare the silhouette to the actual frame boundaries, independent of model ID or colour.
function inspect(frame){
 if(!frame||frame.length<12)return null;
 const width=frame.readUInt32LE(),height=frame.readUInt32LE(4);
 if(!width||!height||width>8192||height>8192||width*height>16777216||frame.length!==8+4*width*height)return null;
 let left=width,right=-1,top=height,bottom=-1,count=0,edge=width;
 const step=Math.max(1,Math.floor(Math.min(width,height)/600));
 const mask=classify(frame.subarray(8),width,height,step,24);
 let i=0;
 for(let y=0;y<height;y+=step){
  for(let x=0;x<width;x+=step,i++){
   if(frame[11+4*(y*width+x)])edge=Math.min(edge,x,width-1-x);
   if(!mask.cells[i])continue;
   count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
  }
 }
 if(count<12)return null;
 return {width,height,mid:(left+right+1)/(2*width),margin:edge/width,wide:left<width*.018||right>=width*.982,top:top/height,bottom:(bottom+1)/height,
  ignoredCorners:mask.ignoredCorners,opaque:mask.total>=mask.h*mask.w*.995};
}
async function sample(rx,width,height){
 const limit=Date.now()+(height>=5120?5400:3000);
 let last=null,wide=false,clipsTop=false,clipsBottom=false,rows=0,margin=1;
 while(Date.now()<limit){
  const frame=rx.preview?.();
  const info=frame?inspect(frame.sample):rx.preview?null:inspect(rx.read());
  if(info&&frame){
    info.width=frame.width;info.height=frame.height;
    if(Number.isInteger(frame.clearMargin))info.margin=frame.clearMargin/frame.width;
  }
  if(info && (!width||info.width===width)&&(!height||info.height===height)){
   margin=Math.min(margin,info.margin);
   last=info;wide||=info.wide;clipsTop||=info.top<.005;clipsBottom||=info.bottom>.995;
   if(++rows===4)return {...last,margin,wide,clipsTop,clipsBottom};
  }
  await wait(60);
 }
 throw Error('等不到對應尺寸的角色影格，請確認 VTS 已開啟 Spout2。');
}
const preferences=path.join(stateDir,'display.json');
function readPrefs(){
 try{const data=JSON.parse(fs.readFileSync(preferences,'utf8'));return data&&typeof data==='object'?data:{}}catch{return {}}
}
function writePrefs(patch){
 const next={...readPrefs(),...patch};
 fs.writeFileSync(preferences+'.tmp',JSON.stringify(next));
 fs.renameSync(preferences+'.tmp',preferences);
}
function readAuto(){
 return readPrefs().auto!==false;
}
function saveAuto(auto){
 writePrefs({auto:!!auto});
}
function readPreset(){
 const p=readPrefs().preset;
 return presets.includes(p)||p==='original'?p:'auto';
}
function savePreset(preset){
 if(!presets.includes(preset)&&preset!=='original')throw Error('無效的角色畫質。');
 writePrefs({preset});
}
function maxFitWidth(target){
 if(![7680,8192,9216].includes(target))throw Error('不支援該角色高度。');
 return Math.min(target/2,Math.floor(33554432/target/64)*64);
}
function fitWidth({width,height,margin},target){
 // Preserve pixel density and centre. Reserve at least 2.3% per side and
 // align to a 64-pixel boundary. Use all alpha, including corner graphics.
 const max=maxFitWidth(target);
 if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1||!Number.isFinite(margin)||margin<0||margin>=.5)throw Error('無法判斷角色寬度。');
 const need=Math.max(target/4,2*(.5-margin)*width*target/height/.954);
 if(need>max){
   if(max===target/2)return max;
   throw Error('角色與配件需要更寬的畫面，請改用 8192 px。');
 }
 return Math.ceil(need/64)*64;
}
const presets=['1440','2160','2560','2816','3072','3328','3584','3840','4096','4608','5120','5632','5760','6144','7168','7680','8192','7680-fit','8192-fit','9216-fit','auto'];
async function apply({preset='auto',explicit=true,widen=false}={}){
 if(process.platform!=='win32')throw Error('Spout2 高畫質僅支援 Windows。');
 if(!presets.includes(preset))throw Error('無效的畫質選項。');
 const auto=preset==='auto',fit=preset.endsWith('-fit');
 if(widen&&(!fit||!owned()||!hasBackup()))throw Error('請重新確認 VTS 視窗。');
 const rx=require(nativeFile('receiver.node'));
 let changed=false;
 try{
  rx.start('VTubeStudioSpout');
  const before=await sample(rx);
  if(before.opaque)throw Error('目前沒有透明背景，請先開啟 VTS 的透明擷取。');
  if(auto&&before.height>=2560&&!before.wide&&(!explicit||!owned())){
   console.log('已有高解析度來源，沿用目前尺寸。');return;
  }
  if(hasBackup()&&!owned()){
   // A previous manual preset belongs to the user, not this launcher.
   throw Error('已有還原紀錄，請先按「還原上次設定」。');
  }
  const h=auto?2560:parseInt(preset,10),w=h>2160?h/2:h;
  const baseH=Math.min(8192,h),baseW=baseH>2160?baseH/2:baseH;
  // Keep an off-centre chat composition intact. Never pan or zoom the
  // model to compensate for cutting either side off a landscape source.
  const landscape=baseH<=2560&&before.width>before.height&&Math.abs(before.mid-.5)>.14;
  place(landscape?'aspect-'+baseH:String(baseH));changed=true;
  fs.copyFileSync(backup,owner);
  let after=await sample(rx,landscape?0:baseW,baseH);
  if(landscape){
    // At the same aspect ratio the camera still moves. A skirt crossing
    // the lower edge between samples is not a resize-induced crop.
    if(Math.abs(after.width/baseH-before.width/before.height)>.003||after.opaque)
      throw Error('角色可能超出畫面，已還原原始視窗。請選較寬的尺寸。');
    return;
  }
  const clips=()=>after.wide||after.opaque||!before.clipsTop&&after.clipsTop||!before.clipsBottom&&after.clipsBottom;
  if(auto&&clips()){
   console.log('直式來源邊緣不足，改試較寬的畫面。');
   place('2160');after=await sample(rx,2160,2160);
  }
  if(clips())throw Error('角色可能超出畫面，已還原原始視窗。請選較寬的尺寸。');
  if(fit){
   const ref=after;
   const width=widen?maxFitWidth(h):fitWidth(ref,h);
   if(!widen&&ref.margin<.018||width*h>33554432)throw Error('側邊需要更多空間，請選較寬的尺寸。');
   if(width<w){
     place('portrait-'+width+'x'+h);
     after=await sample(rx,width,h);
     if(clips()||after.margin<(widen ? .005 : .02)||after.bottom-after.top<(ref.bottom-ref.top)*.99){
       if(h>8192)throw Error('角色太寬，請改用 8192 px。');
       place(String(h));after=await sample(rx,w,h);
       if(clips())throw Error('角色可能超出畫面，已還原視窗。');
     }
   }
   console.log('Verified silhouette '+JSON.stringify({ref,after}));
  }
  console.log('VTS 高畫質輸入 '+after.width+' × '+after.height+'。');
 }catch(e){
  if(changed&&fs.existsSync(backup))restore(true);
  throw e;
 }finally{rx.stop()}
}
module.exports={identity,maxFitWidth,fitWidth,inspect,restore,apply,hasBackup,ownerTime,owned,backup,readAuto,saveAuto,readPreset,savePreset,presets};
