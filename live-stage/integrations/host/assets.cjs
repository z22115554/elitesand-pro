'use strict';
// This private Electron session resolves only local, shipped assets. No HTTP
// listener, song files, passwords, source credentials or remote text imports.
const fs = require('node:fs'), path = require('node:path');
const site = 'http://127.0.0.1:17420';
const root = path.resolve(__dirname, '../..');
const appRoot = path.dirname(root);
const types = { '.png':'image/png', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.html':'text/html;charset=utf-8', '.js':'text/javascript;charset=utf-8', '.css':'text/css;charset=utf-8' };
function resources(packaged) {
  const files = new Map();
  files.set('/public/img/logo-icon.png',path.join(appRoot,'public/img/logo-icon.png'));
  const gallery=path.join(appRoot,'public/img/live-stage');
  if(fs.existsSync(gallery)){
    for(const item of fs.readdirSync(gallery,{withFileTypes:true})){
      if(item.isFile()&&/^[a-z]+\.jpg$/.test(item.name))files.set('/public/img/live-stage/'+item.name,path.join(gallery,item.name));
    }
  }
  files.set('/integrations/obs/live-stage-clock.lua',path.join(root,'integrations/obs/live-stage-clock.lua'));
  for (const name of ['index.html','obs.html']) {
    const file = path.join(root, name);
    files.set('/'+name,file);
    for (const [,ref] of fs.readFileSync(file,'utf8').matchAll(/(?:href|src)="([.\w/-]+\.(?:css|js))(?:\?[^"]*)?"/g)) {
      const key = new URL(ref,site).pathname;
      const target = packaged && key.startsWith('/public/js/') ? path.join(root,'shared',path.basename(key)) :
        path.join(key.startsWith('/public/') ? appRoot : root,key.slice(1));
      if (!fs.existsSync(target)) throw Error('Missing Live Stage asset '+key);
      files.set(key,target);
    }
  }
  const fonts = path.join(appRoot,'public/fonts');
  for (const name of fs.readdirSync(fonts)) if (name.endsWith('.woff2')) files.set('/public/fonts/'+name,path.join(fonts,name));
  return files;
}
function install(session,packaged) {
  const files=resources(packaged);
  session.protocol.handle('http', async request => {
    const url = new URL(request.url);
    const file = url.origin === site && request.method === 'GET' && files.get(decodeURIComponent(url.pathname));
    if (!file) return new Response(null,{status:404});
    const data = await fs.promises.readFile(file);
    return new Response(data,{headers:{
      'Content-Type':types[path.extname(file)] || 'application/octet-stream','X-Content-Type-Options':'nosniff',
      ...(path.extname(file)==='.lua'?{'Content-Disposition':'attachment; filename="live-stage-clock.lua"'}:{}),
      'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob: data: ws://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    }});
  });
}
module.exports={site,install,resources};
