// One local canvas for the console, PNG export and transparent OBS stage.
(() => {
  'use strict';
  const t = (key,args) => window.I18n.t('practice.cards.report.' + key,args);
  const date = stamp => new Date(stamp).toLocaleString(undefined, {
    month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
  });
  function draw(data, onAir = false) {
    // The Worker returns every song. OBS receives only the tied leaders.
    const best = data.songs.reduce((n,row) => Math.max(n,row.claimed),0);
    const leaders = data.claimed && best > 0 ? data.songs.filter(row => row.claimed === best) : [];
    // Keep a single day's maximum of 12 titles legible on stream. Longer
    // periods keep every title in the scrollable preview and the exported PNG.
    const visible = onAir ? leaders.slice(0,12) : leaders;
    const columns = Math.min(3,visible.length || 1);
    const extra = Math.max(0,Math.ceil(visible.length / columns)-1)*58;
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 840 + extra;
    canvas.className = 'pc-report-image';
    const c = canvas.getContext('2d');
    const gold = '#f3c777', ivory = '#f9f3e8', muted = '#c3bab0';
    function text(value,x,y,size,color=ivory,weight=600,max=1024,align='left') {
      c.font = weight + ' ' + size + 'px "Segoe UI","Microsoft JhengHei",sans-serif';
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(String(value),x,y,max);
    }
    const bg = c.createLinearGradient(0,0,1200,canvas.height);
    bg.addColorStop(0,'#32281d'); bg.addColorStop(.49,'#151412'); bg.addColorStop(1,'#221e1a');
    c.fillStyle=bg; c.fillRect(0,0,1200,canvas.height);
    c.strokeStyle='#8e7347';c.lineWidth=2;c.strokeRect(23,23,1154,canvas.height-46);
    c.fillStyle='#eac171';
    for(let i=0;i<56;i++) {
      const h=8+39*Math.abs(Math.sin(i*.32)*Math.sin(i*.13));
      c.fillRect(635+i*9,105-h/2,4,h);
    }
    text('ELITESAND PRO   /   LIVE',72,85,24,gold,700);
    text(t('title'),70,158,55);
    text(date(data.from)+'  –  '+date(data.to),72,204,25,muted,500);
    c.fillStyle='#665338';c.fillRect(72,246,1056,2);
    const values=[
      [t('claimed'),data.claimed],[t('performances'),data.performances],[t('shows'),data.shows],
      ['LR',data.grades.LR || 0],[t('hidden'),data.hidden],[t('limited'),data.limited],
    ];
    const desc=[t('title')];
    values.forEach(([name,n],i)=>{
      const x=76+i%3*365,y=305+Math.floor(i/3)*155;
      text(name,x,y,27,muted,500,320);
      text(n,x,y+84,74,i===0||i===3?gold:ivory,700,314);
      desc.push(name+' '+n);
    });
    c.fillStyle='#665338';c.fillRect(72,594,1056,2);
    if (leaders.length > 1) {
      const label = t('tie',{n:leaders.length});
      const each = t('each',{n:best});
      text(label,72,651,29,gold,600,760);
      text(each,1128,651,31,gold,700,280,'right');
      desc.push(label,each);
      for (let i=0; i<visible.length; i++) {
        const width = 1095 / columns;
        const x = 72 + (i % columns)*width;
        const y = 720 + Math.floor(i/columns)*58;
        if (i % columns) {
          c.fillStyle='#665338';
          c.fillRect(x-21,y-32,2,36);
        }
        const name = visible[i].song || '—';
        const maxWidth = width-39;
        let size=40;
        while (size>28) {
          c.font = '650 ' + size + 'px "Segoe UI","Microsoft JhengHei",sans-serif';
          if (c.measureText(name).width <= maxWidth) break;
          size -= 2;
        }
        c.font = '650 ' + size + 'px "Segoe UI","Microsoft JhengHei",sans-serif';
        const chars = Array.from(name);
        if (c.measureText(name).width > maxWidth) {
          while (chars.length && c.measureText(chars.join('')+'…').width > maxWidth) chars.pop();
          chars.push('…');
        }
        text(chars.join(''),x,y,size,ivory,650,maxWidth);
        desc.push(name);
      }
      if (leaders.length > visible.length) {
        text(t('more',{n:leaders.length-visible.length}),1128,784+extra,23,gold,600,260,'right');
      }
      canvas.title=leaders.map(row=>row.song).join(' · ');
    } else {
      const top=leaders[0];
      text(t('top'),72,657,26,gold);
      text(top?top.song:'—',72,724,45,ivory,650,850);
      if(top) {
        text(top.claimed,1127,724,47,gold,600,150,'right');
        desc.push(t('top')+' '+top.song+' '+top.claimed);
      }
    }
    text(data.partial?t('partial'):t('footnote'),72,784+extra,21,muted,500,800);
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',desc.join(' · '));
    return canvas;
  }
  async function open({ content, login, call, rpc, el, makeBtn, localTimeInput, start, back }) {
    const today = new Date();
    today.setHours(0,0,0,0);
    const when = value => localTimeInput(new Date(value).toISOString());
    const input = (value,label) => {
      const box=el('input','input');
      box.type='datetime-local'; box.value=when(value);
      box.min=when(Date.now()-30*86400000+60000); box.max=when(Date.now());
      box.setAttribute('aria-label',label);
      return box;
    };
    const startMs=Number(start) || Date.parse(start);
    const from=input(startMs> Date.now()-30*86400000 && startMs<Date.now()?startMs:today, t('start'));
    const until=input(Date.now(),t('until'));
    const output=el('div','pc-report-output');
    const controls=el('div','pc-controls-row');
    let generation=0;
    const invalidate=()=>{generation++;output.replaceChildren();};
    let liveEnd=true;
    from.oninput=invalidate;
    until.oninput=()=>{liveEnd=false;invalidate();};
    async function load() {
      const ticket=++generation;
      until.max=from.max=when(Date.now());
      if(liveEnd)until.value=until.max;
      const a=Date.parse(from.value);
      const b=Math.min(Date.parse(until.value)+60000,Date.now());
      if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b||a<Date.now()-2592000000-60000) {
        output.textContent=t('invalid'); return;
      }
      output.textContent=t('loading');
      try {
        const data=await call('report',{login,from:a,to:b});
        if(ticket!==generation||!output.isConnected)return;
        const image=draw(data);
        const save=makeBtn(t('save'),()=>new Promise((resolve,reject)=>image.toBlob(blob=>{
          if(!blob) return reject(Error(t('failed')));
          const a=el('a');a.href=URL.createObjectURL(blob);
          a.download='Elitesand-'+from.value.slice(0,10)+'.png';a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),60000);resolve();
        },'image/png')));
        const project=makeBtn(t('project'),async()=>{
          await rpc('project-report',{id:data.reportId});
          status.textContent=t('sent');
        },'btn btn-sm btn-primary');
        const status=el('span','pc-section-sub');
        status.setAttribute('role','status');
        output.replaceChildren(image,el('div','pc-controls-row',save, data.reportId&&project,status));
        if(data.partial)output.append(el('span','pc-section-sub',t('partial')));
        output.append(el('span','pc-section-sub',t('explain')));
      } catch(err){ if(ticket===generation)output.textContent=err.message; }
    }
    controls.append(makeBtn(t('back'),back),el('strong','',t('title')),makeBtn(t('refresh'),load));
    content.replaceChildren(controls,el('div','pc-report-range',el('label','pc-field',t('start'),from),
      el('label','pc-field',t('until'),until)),output);
    content.closest('dialog')?.scrollTo(0,0);
    await load();
  }
  let shown;
  function clear() {
    if(!shown)return;
    clearTimeout(shown.timer);shown.image.remove();shown=null;
  }
  function present(data) {
    clear();
    const image=draw(data,true);
    const width='min(76vw,'+(79 * image.width / image.height)+'vh)';
    Object.assign(image.style,{position:'fixed',top:'50%',left:'50%',width,
      transform:'translate(-50%,-50%)',pointerEvents:'none',zIndex:'10'});
    document.body.append(image);
    shown={image,timer:setTimeout(clear,12000)};
    image.animate([{opacity:0},{opacity:1,offset:.045},{opacity:1,offset:.94},{opacity:0}],{duration:12000,fill:'both'});
  }
  window.PracticeCardReport={open,present,clear};
})();
