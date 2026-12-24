'use strict';
const monitors=new Map([['elitesand-pvw','pvw'],['elitesand-multiview','multiview']]);
const deny=()=>({action:'deny'});
const prevent=event=>event.preventDefault();

// layers.js paints synchronously into an inherited-origin blank document.
// No stage preload, transport or external navigation belongs in these windows.
function install(desk,site,icon,report=()=>{}){
  const owner=desk.webContents;
  const children=new Map();
  // Loading a song reloads the desk, and that takes its windows along. Remember
  // where they were, so the page can put them back without taking the focus.
  const places=new Map();
  owner.setWindowOpenHandler(({url,frameName,postBody})=>{
    const target=monitors.get(frameName);
    if(!target||url!=='about:blank'||postBody||owner.isDestroyed()||
       !owner.getURL().startsWith(site+'/index.html?')){
      report('monitor-error',{target,reason:'rejected'});
      return deny();
    }
    const existing=children.get(target);
    if(existing&&!existing.isDestroyed()){
      if(existing.isMinimized())existing.restore();
      existing.focus();
      return deny();
    }
    return {action:'allow',outlivesOpener:false,overrideBrowserWindowOptions:{
      show:!places.has(target),icon,autoHideMenuBar:true,backgroundColor:'#151513',resizable:true,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInSubFrames:false,
        webviewTag:false,webSecurity:true,backgroundThrottling:false},
    }};
  });
  owner.on('did-create-window',(child,{frameName,url})=>{
    const target=monitors.get(frameName);
    if(!target||url!=='about:blank'||children.has(target)){child.destroy();return}
    children.set(target,child);
    const place=places.get(target);
    if(place){
      places.delete(target);
      child.setBounds(place.bounds);
      if(place.minimized)child.minimize();
      else{
        child.showInactive();
        if(place.fullScreen)child.setFullScreen(true);
        else if(place.maximized)child.maximize();
      }
    }
    const wc=child.webContents;
    wc.setWindowOpenHandler(deny);
    for(const name of ['will-navigate','will-frame-navigate','will-redirect','will-attach-webview'])wc.on(name,prevent);
    wc.on('render-process-gone',(_,info)=>report('monitor-error',{target,reason:info.reason,code:info.exitCode}));
    child.once('closed',()=>{children.delete(target);report('monitor-close',{target})});
    report('monitor-open',{target});
  });
  const closeAll=()=>{
    for(const [target,child] of children)if(!child.isDestroyed()){
      places.set(target,{bounds:child.getNormalBounds(),minimized:child.isMinimized(),
        maximized:child.isMaximized(),fullScreen:child.isFullScreen()});
      child.destroy()
    }
    children.clear();
  };
  owner.on('did-start-navigation',e=>{if(e.isMainFrame&&!e.isSameDocument)closeAll()});
  desk.once('closed',closeAll);
}
module.exports={install};
