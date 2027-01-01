// Desktop only. Opening the panel enumerates devices, never opens a microphone.
(() => {
  'use strict';
  const vx = (key,tw,vars) => window.I18n?.vocal?.(key,tw,vars) ?? tw.replace(/\{(\w+)\}/g,(token,k)=>vars?.[k]??token);
  function vocalError(message) {
    switch (message) {
      case '獨佔監聽尚未啟動或已中斷。': return vx('error.exclusive','獨佔監聽尚未啟動或已中斷。');
      case '伴奏緩衝已滿。': return vx('error.buffer','伴奏緩衝已滿。');
      case '伴奏傳送中斷，請重新開啟監聽。': return vx('error.music','伴奏傳送中斷，請重新開啟監聽。');
      case '人聲引擎尚未啟動或已中斷': return vx('error.engine','人聲引擎尚未啟動或已中斷');
      case '請先關閉獨佔監聽。': return vx('error.off','請先關閉獨佔監聽。');
      case '請先開啟獨佔監聽。': return vx('error.on','請先開啟獨佔監聽。');
      case '請重新選擇試聽輸出裝置。': return vx('error.out','請重新選擇試聽輸出裝置。');
      case '試聽輸出和麥克風不能使用同一條虛擬線路。': return vx('error.cable','試聽輸出和麥克風不能使用同一條虛擬線路。');
      case '請重新整理並選擇麥克風與耳機。': return vx('error.refresh','請重新整理並選擇麥克風與耳機。');
      case '無法啟動獨佔監聽。': return vx('error.start','無法啟動獨佔監聽。');
      case '無效的人聲引擎指令': return vx('error.bad','無效的人聲引擎指令');
      case '請重新讀取要還原的場景。': return vx('error.restore','請重新讀取要還原的場景。');
      case '請確認監聽模式，重新選擇麥克風與備援。': return vx('error.check','請確認監聽模式，重新選擇麥克風與備援。');
      case '此版本未附 OBS 外掛安裝檔。': return vx('error.missing','此版本未附 OBS 外掛安裝檔。');
      case '找不到 Windows 版聲嶼人聲外掛安裝檔。': return vx('error.win','找不到 Windows 版聲嶼人聲外掛安裝檔。');
      case '引擎忙碌中': return vx('error.busy','引擎忙碌中');
      case '輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。': return vx('mix.feedback','輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。');
      default: return message;
    }
  }
  // 未連線或尚未掃描裝置時，為空下拉選單補上清楚佔位選項（避免呈現空白框）
  function ensureEmptySelectPlaceholders() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || typeof Option !== 'function') return;
    const placeholders = [
      ['vx-mic', '未偵測到麥克風'],
      ['vx-talk', '尚未載入音色'],
      ['vx-sing', '尚未載入音色'],
      ['vx-pick-a', '尚未選擇'],
      ['vx-pick-b', '尚未選擇'],
      ['vx-user', '尚無個人預設'],
    ];
    for (const [id, text] of placeholders) {
      const select = document.getElementById(id);
      if (select && select.options && select.options.length === 0 && typeof select.append === 'function') {
        const opt = new Option(text, '');
        opt.disabled = true;
        opt.selected = true;
        select.append(opt);
      }
    }
  }
  ensureEmptySelectPlaceholders();
  const host = window.electronVocal;
  if (!host) return;
  const lib = window.VocalLibrary, analysis = window.VocalAnalysis;
  const desk = document.getElementById('vocal-desk');
  const entry = document.getElementById('vocal-open');
  const el = id => document.getElementById('vx-' + id);
  const storeKey = 'elitesand.vocal.profiles.1';
  const profiles = [];
  let current = lib.create('singing'), selected = -1;
  let running = false, dry = false, armed = false, listening = false, linked = false;
  let busy = false, sampling = null, advice = null, timer, session = 0;
  const monitor = { dry: 25, processed: 0, wet: 0 };
  // The last device choice and headphone balance. Restoring them opens nothing.
  const deviceKey = 'elitesand.vocal.devices.1';
  let chosen = {};
  try { chosen = JSON.parse(localStorage.getItem(deviceKey)) || {}; } catch {}
  for (const key of Object.keys(monitor)) {
    const n = chosen.monitor?.[key];
    if (Number.isFinite(n) && n >= 0 && n <= 100) monitor[key] = n;
  }
  function remember(change) {
    chosen = {...chosen,...change};
    try { localStorage.setItem(deviceKey,JSON.stringify(chosen)); } catch {}
  }
  let monitorClipSample = null, monitorClipAt = -Infinity;
  let exclusive = null, preview = false, take = 0;
  let temporary = false, scanned = false, takePanel = 0;
  let paintNext = () => {}; // Set once the stream check exists.
  let away = null; // The OBS scene on air right now, when it lacks the vocal source.
  const steps = {on:false,auto:false,fresh:false,updating:false,keepOld:false,wasOld:false,obsOpen:false,voiceOk:false};
  // Plugin files as last read outside the stream check. '' means not read yet.
  let pluginFiles = '', readingPlugin, warnedPlugin = false, loadedOld = false;
  const confirm = el('confirm');
  const controls = {};
  const scenes = window.VocalScenes;
  const editor = window.VocalStudio.editor({el,change:p=>run(()=>choose(p)),
    liveScope:()=>appliedScope,interrupted:()=>notice(editInterrupted()),
    audition:p=>queueAudition(p),solo:()=>run(()=>replay('solo'))});
  let pendingScene = false, sceneFailed = false, appliedScope = scenes.snapshot().scope;
  let live = scenes.snapshot().profile, draft = null, slot = 'a', held = false, released = false, audition = '';
  current = live;
  let editableReplay=false, renderPending=false, updateTimer, queuedUpdate;
  const playingTake=()=>held && preview && audition && audition!=='record';
  const historyKind=()=>draft?slot:'live';
  function travel(dir) {
    const label=scenes.travel(dir,historyKind());
    if (!label) return;
    selected=-1;
    if (draft) {
      draft=scenes.choices().slots;
      current=editingTone(slot);
      queueAudition(current);
    } else if (!scenes.sameTone(scenes.snapshot().profile,live)) queueScene();
    render();
    notice(dir==='undo'?vx('scene.undone','已復原{label}。',{label})
      :vx('scene.redone','已重做{label}。',{label}));
  }
  function editingTone(key) {
    return key==='trial'?scenes.trialTone():draft[key];
  }
  function storeEdit(p) {
    if (slot==='trial') scenes.setTrial(p);
    else {
      draft[slot]=p;
      scenes.setSlot(slot,p);
    }
  }
  function switchSlot(next) {
    if (!draft) draft=scenes.choices().slots;
    slot=next;
    current=editingTone(slot);
    selected=-1;
    el('destination').value='';
    if (!held) notice(vx('scene.editing','試調音色 {slot}，調整會自動儲存，不改變目前輸出。',{slot:slot.toUpperCase()}));
    render();
  }
  function forgetDraft() {
    cancelUpdate();
    scenes.resetTrial();
    el('loop').checked=false;
    draft=null;
    held=false;
    audition='';
    current=live;
    selected=-1;
  }
  const routeNames = {
    get talk() {return vx('scene.talk','講話');},
    get sing() {return vx('scene.sing','唱歌');}
  };
  const tones = window.VocalPresets.list.map(p=>lib.create(p.id));
  function fillPick(select, profile, groups, value, fallback) {
    const list=document.createDocumentFragment();
    function group(label,items) {
      if (!items.length) return;
      const g=document.createElement('optgroup');
      g.label=label;
      for (const [id,name] of items) g.append(new Option(name,id));
      list.append(g);
    }
    for (const [label,items] of groups) group(label,items);
    const stock=tones.find(p=>p.id===profile.id && scenes.sameTone(p,profile));
    const personal=profiles.findIndex(p=>p.name===profile.name && scenes.sameTone(p,profile));
    if (!value) value=personal>=0?'user:'+personal:stock?'stock:'+stock.id:'custom';
    if (value==='custom') {
      const opt=new Option(fallback || lib.toneName(profile)+' · '+vx('scene.adjusted','已調整'),'custom');
      opt.disabled=true;
      list.prepend(opt);
    }
    group(vx('scene.stock','內建音色'),tones.map(p=>['stock:'+p.id,lib.toneName(p)]));
    group(vx('scene.personal','個人預設'),profiles.map((p,i)=>['user:'+i,p.name]));
    select.replaceChildren(list);
    select.value=value;
    select.title=select.selectedOptions[0]?.textContent || '';
  }
  function renderPicks() {
    const {global,talk,sing,slots,links}=scenes.choices();
    const ab=['a','b'].map(id=>[id,vx('scene.slot','音色 {slot}',{slot:id.toUpperCase()})+' · '+lib.toneName(slots[id])]);
    for (const role of ['talk','sing']) {
      const s=el(role), ref=links[role], profile=role==='talk'?talk:sing;
      const pending=ref && scenes.pending(ref).includes(role);
      const groups=[[vx('scene.trialPreset','試調音色'),ab]];
      if (role==='sing') groups.push([vx('scene.rules','預設規則'),[['global',vx('scene.useGlobal','沿用全域')+' · '+lib.toneName(global)]]]);
      fillPick(s,profile || global,groups,pending?'custom':!profile?'global':ref,
        pending?vx('scene.pending','音色 {slot} · {name}（更新前）',{slot:ref.toUpperCase(),name:lib.toneName(profile)}):'');
    }
    for (const id of ['a','b']) {
      fillPick(el('pick-'+id),slots[id],[[vx('scene.copyFrom','從目前複製'),[['live',lib.toneName(live)+' · '+vx('scene.current','目前音色')]]]]);
    }
  }
  function picked(value) {
    if (value==='live') return lib.clean(live);
    const p=value.startsWith('user:') ? profiles[Number(value.slice(5))] :
      tones.find(item=>'stock:'+item.id===value);
    if (!p) throw Error(vx('scene.changed','音色已變更，請重新選擇。'));
    return lib.clean({...p,gain:live.gain});
  }
  function assignRole(role, value) {
    const choice=value==='a'||value==='b'||value===null ? value : picked(value);
    scenes.assign(role,choice);
    const s=scenes.snapshot();
    if (s.scope===role) queueScene();
    render();
    const info=!s.auto?vx('scene.autoEnable','勾選「自動切換」後生效。'):role==='sing' && s.bound?
      vx('scene.priority','這首歌有指定音色，會優先使用。'):'';
    notice((vx('scene.assigned','已設定{role}音色。',{role:routeNames[role]}) + info).trim());
  }
  for (const role of ['talk','sing']) el(role).onchange=event=>{
    const value=event.target.value;
    run(()=>assignRole(role,value==='global'?null:value));
  };
  for (const id of ['a','b']) el('pick-'+id).onchange=event=>{
    const value=event.target.value;
    run(async()=>{
      const p=picked(value);
      switchSlot(id);
      await choose(p,value.startsWith('user:')?Number(value.slice(5)):-1);
    });
  };
  el('exit-edit').onclick=()=>run(async()=>{
    await clearTake();
    notice(vx('scene.finish','已結束試調，保留音色 A 和 B。'));
  });
  function paintScene() {
    const s=scenes.snapshot();
    paintTune();
    const label=s.role==='talk'?vx('scene.talk','講話'):s.role==='sing'?vx('scene.singing','演唱'):vx('scene.global','全域');
    el('auto').checked=s.auto;
    el('role').hidden=!s.auto;
    el('role').value=s.manual;
    for (const key of ['talk','sing']) el(key).parentElement.toggleAttribute('data-current',s.scope===key);
    const status=sceneFailed?vx('scene.switchFail','切換失敗 · 仍使用'):(appliedScope!==s.scope?vx('scene.switching','切換中')+' · ':'')+label;
    const storageWarning=scenes.storageWarning?.();
    el('follow').textContent=status+(!sceneFailed && s.scope.startsWith('song:')?' · '+vx('scene.song','單曲'):'')+' · '+lib.toneName(live)+(storageWarning?' · '+storageWarning:'');
    el('follow').title=el('follow').textContent;
    if (s.auto || scenes.hasSettings()) el('quick-label').hidden=false;
    el('quick-role').value=s.auto?s.manual:'global';
    el('quick-role').title=el('follow').textContent;
    paintSong(s);
    for (const mode of ['quick','simple','pro']) el('mode-'+mode).setAttribute('aria-pressed',String(s.mode===mode));
    desk.dataset.mode=s.mode;
    el('knobs').hidden=s.mode!=='simple';
    el('tips').hidden=s.mode!=='simple';
    el('pro').hidden=s.mode!=='pro';
    el('draft-row').hidden=!draft;
    const scratch=draft && slot==='trial';
    const targets=draft && !scratch?scenes.pending(slot).map(k=>routeNames[k]):[];
    const name=slot.toUpperCase();
    el('draft').textContent=scratch?vx('scene.scratch','暫存試調 · 未寫入 A／B'):
      draft?vx('scene.savedSlot','已存入 {slot}',{slot:name})+' · '+(targets.length?vx('scene.notUpdated','尚未更新'):vx('scene.draft','試調中')):'';
    el('exit-edit').textContent=held?vx('scene.clearExit','清除錄音並結束'):vx('scene.exit','結束試調');
    const dest=el('destination');
    dest.hidden=!!targets.length;
    for (const id of ['a','b']) dest.querySelector('[value="'+id+'"]').hidden=!scratch;
    const to=dest.value;
    el('use').disabled=appliedScope!==s.scope || sceneFailed || (!targets.length && !to);
    const labelTo={...routeNames,global:vx('scene.global','全域'),a:vx('scene.slot','音色 {slot}',{slot:'A'}),b:vx('scene.slot','音色 {slot}',{slot:'B'})};
    el('use').textContent=targets.length?vx('scene.update','更新{role}',{role:targets.join(vx('scene.and','和'))})
      :to?vx('scene.applyTo','套用到{target}',{target:labelTo[to]}):vx('scene.apply','套用');
    el('copy-ab').hidden=!!scratch;
    el('copy-ab').textContent=vx('scene.copyTo','複製到 {slot}',{slot:slot==='a'?'B':'A'});
    for (const id of ['a','b']) el('slot-'+id).setAttribute('aria-pressed',String(!!draft && slot===id));
    paintQuick(s);
  }
  // Quick keeps only what a stream needs. CSS hides the rest by mode. Anything
  // still in progress is marked here so its way out stays on screen.
  const quickTarget=s=>s.mode==='quick' && draft && slot==='trial' && !s.scope.startsWith('song:') ? s.scope : '';
  function paintQuick(s) {
    for (const [name,on] of [['auto',s.auto],['draft',!!draft],['ab',!!draft && slot!=='trial'],['held',held],['mine',!!profiles.length]])
      desk.toggleAttribute('data-'+name,on);
    const to=quickTarget(s);
    if (!to) return;
    el('destination').hidden=true;
    el('draft').textContent=vx('scene.trying','正在試聽，觀眾聽到的音色還沒變。');
    if (to==='global') el('use').textContent=vx('scene.useThis','就用這個音色');
    else el('use').textContent=vx('scene.applyTo','套用到{target}',{target:routeNames[to]});
    el('use').disabled=appliedScope!==s.scope || sceneFailed || scenes.sameTone(current,live);
  }
  // The mixer owns no timers that inspect player position. Collapse commands
  // during quick transport changes. If IPC is occupied always apply the latest.
  const editInterrupted=()=>vx('scene.interrupted','音色剛切換，請在新音色上重新調整。');
  let sceneTimer;
  function queueScene() {
    pendingScene=true;
    clearTimeout(sceneTimer);
    sceneTimer=setTimeout(applyScene,55);
  }
  async function applyScene() {
    if (!pendingScene || busy || recovery.kind==='mic') return;
    pendingScene=false;
    sceneFailed=false;
    const s=scenes.snapshot();
    if (JSON.stringify(s.profile)===JSON.stringify(live)) {
      const rebind=!draft && s.mode==='pro' && appliedScope!==s.scope;
      appliedScope=s.scope;
      if (rebind) editor.draw(current,held,false);
      return paintScene();
    }
    await run(async()=>{
      const next=s.profile;
      try {
        if (running && !temporary) await sendProfile(next);
      } catch (err) {
        if (running) await sendProfile(live).catch(()=>stop());
        sceneFailed=true;
        paintScene();
        throw Error(vx('scene.switchError','未能切換音色，請確認目前輸出。')+err.message);
      }
      appliedScope=s.scope;
      if (held && scenes.sameTone(scenes.trialTone(),live) && !scenes.history('trial').undo) {
        scenes.resetTrial(next);
        if (slot==='trial') current=scenes.trialTone();
      }
      live=next;
      if (audition==='live') queueAudition(live,'live');
      if (!draft) {current=live;selected=-1;}
      resetCalibration();
      render();
      const retry=el('notice').textContent===editInterrupted();
      notice((vx('scene.switched','已切換至「{name}」。',{name:lib.toneName(live)}) + (retry?vx('scene.retry','請重新調整剛才的參數。'):'')).trim());
    });
  }
  scenes.subscribe((s,changed)=>{
    if (changed || s.scope!==appliedScope) queueScene();
    paintScene();
  });
  function showHotkeys() {
    const names={talk:vx('scene.talk','講話'),sing:vx('scene.sing','唱歌'),auto:vx('scene.follow','跟隨')};
    const shown=[];
    for (const [key,name] of Object.entries(names)) {
      const binding=window.AppHotkeys?.getBindingLabel?.('vocal-'+key);
      if (binding) shown.push(name+' '+binding);
    }
    el('shortcuts').textContent=shown.join('　') || vx('scene.hotkeys','切換快捷鍵可在「設定 → 快捷鍵」指定');
  }
  function switchRole(value) {
    if (!['auto','talk','sing','global'].includes(value)) return;
    if (temporary || sampling || recovery.kind==='mic') {
      paintScene();
      const message=vx('scene.wait','請等試聽、校準或麥克風重連完成再切換。');
      if (desk.open) notice(message); else window.AppShared?.showToast?.(message);
      return;
    }
    if (value==='global') scenes.enable(false);
    else scenes.switchRole(value);
    el('destination').value='';
    paintScene();
    const name={auto:vx('scene.auto','跟隨歌曲'),talk:vx('scene.holdTalk','固定講話'),
      sing:vx('scene.holdSing','固定演唱'),global:vx('scene.globalPreset','全域音色')}[value];
    const hint=name+(value==='talk'||value==='sing'?' · '+vx('scene.session','本次使用'):'')+' · '+lib.toneName(scenes.snapshot().profile);
    if (desk.open) notice(hint);
    else window.AppShared?.showToast?.(hint);
  }
  window.VocalDesk=Object.freeze({switchRole});
  el('quick-role').onchange=()=>switchRole(el('quick-role').value);
  el('auto').onchange=()=>switchRole(el('auto').checked?'auto':'global');
  el('role').onchange=()=>switchRole(el('role').value);
  let songKey, songSource='';
  function paintSong(s) {
    const id=s.track?.id;
    if (songKey!==id) {songKey=id;songSource='';}
    const source=el('song-pick');
    el('song-source').hidden=el('song-hint').hidden=!id;
    el('song-name').textContent=id?s.track.title:vx('scene.loadSong','載入歌曲後可指定演唱音色。');
    el('unbind').hidden=!s.bound;
    el('unbind').disabled=!!draft;
    el('bind').disabled=true;
    if (!id) {
      el('bind').textContent=vx('ui.bind','設為這首歌的音色');
      el('song-hint').textContent='';
      source.replaceChildren();
      source.removeAttribute('title');
      return;
    }
    const bound=scenes.songTone();
    const {sing,global,slots}=scenes.choices();
    const base=sing || global;
    // Never copy the currently active talk voice or a draft to a song.
    const saved=!!bound && !songSource;
    fillPick(source,base,[[vx('scene.songVoice','演唱音色'),[['sing',vx('scene.normal','一般唱歌')+' · '+lib.toneName(base)],
      ['a',vx('scene.slot','音色 {slot}',{slot:'A'})+' · '+lib.toneName(slots.a)],
      ['b',vx('scene.slot','音色 {slot}',{slot:'B'})+' · '+lib.toneName(slots.b)]]]],saved?'custom':songSource || 'sing',
      saved?vx('scene.song','單曲')+' · '+lib.toneName(bound):'');
    if (!source.value) {songSource='';source.value='sing';}
    source.disabled=!!draft;
    const chosen=saved?bound:songVoice(source.value);
    const same=bound && scenes.sameTone(chosen,bound);
    el('bind').disabled=!!draft || !!same;
    el('bind').textContent=bound?vx('scene.updateSong','更新單曲'):vx('scene.assignSong','指定單曲');
    el('song-hint').textContent=draft?vx('scene.finishFirst','先結束試調，再指定單曲音色。'):
      (bound?vx('scene.songNow','單曲已指定「{name}」',{name:lib.toneName(bound)})
        +(same?'':' → '+vx('scene.quoted','「{name}」',{name:lib.toneName(chosen)}))
        :vx('scene.songNext','將使用「{name}」',{name:lib.toneName(chosen)}))+
      (!s.auto?' · '+vx('scene.autoOff','自動切換已關閉'):s.role==='sing'&&!same?' · '+vx('scene.immediate','立即生效'):'');
  }
  function songVoice(value) {
    const {sing,global,slots}=scenes.choices();
    return value==='sing'?sing || global:slots[value] || picked(value);
  }
  el('song-pick').onchange=()=>{songSource=el('song-pick').value;paintSong(scenes.snapshot());};
  el('bind').onclick=()=>run(()=>{
    const s=scenes.snapshot();
    if (draft || !s.track || s.track.id!==songKey) return;
    const next=songVoice(el('song-pick').value);
    songSource='';
    scenes.bind(next,false);
    if (s.role==='sing') queueScene();
    notice((vx('scene.bound','單曲已指定「{name}」。',{name:lib.toneName(next)})
      + (!s.auto?vx('scene.enableToUse','開啟自動切換後生效。'):s.role==='talk'?vx('scene.whenSinging','唱歌時生效。'):'')).trim());
  });
  el('unbind').onclick=()=>run(()=>{
    if (draft) return;
    songSource='';
    scenes.unbind();
    notice(vx('scene.unbound','已解除單曲音色。'));
  });
  for (const mode of ['quick','simple','pro']) el('mode-'+mode).onclick=()=>{
    scenes.mode(mode);
    render();
  };
  el('undo').onclick=()=>run(()=>travel('undo'));
  el('redo').onclick=()=>run(()=>travel('redo'));
  for (const id of ['a','b']) el('slot-'+id).onclick=()=>{
    switchSlot(id);
    queueAudition(current);
  };
  el('copy-ab').onclick=()=>{
    const other=slot==='a'?'b':'a';
    draft[other]=lib.clean(current);
    scenes.setSlot(other,current);
    switchSlot(other);
    queueAudition(current);
    notice(vx('scene.copied','已複製到音色 {slot}。',{slot:other.toUpperCase()}));
  };
  el('destination').onchange=paintScene;
  el('use').onclick=()=>run(async()=>{
    if (!draft) return;
    const roles=slot==='trial'?[]:scenes.pending(slot);
    const to=quickTarget(scenes.snapshot()) || el('destination').value;
    if (roles.length) {
      scenes.publish(slot);
      if (roles.includes(scenes.snapshot().scope)) queueScene();
      notice(vx('scene.updated','已更新{role}音色。',{role:roles.map(k=>routeNames[k]).join(vx('scene.and','和'))}));
    } else if (to==='talk' || to==='sing') {
      if (slot==='trial') {
        scenes.assign(to,current);
        if (scenes.snapshot().scope===to) queueScene();
        notice((vx('scene.assigned','已設定{role}音色。',{role:routeNames[to]}) + (scenes.snapshot().auto?'':vx('scene.autoEnable','勾選「自動切換」後生效。'))).trim());
      } else assignRole(to,slot);
    } else if (slot==='trial' && (to==='a'||to==='b')) {
      scenes.setSlot(to,current);
      draft[to]=lib.clean(current);
      switchSlot(to);
      queueAudition(current);
      notice(vx('scene.saved','已存入音色 {slot}，直播音色不變。',{slot:to.toUpperCase()}));
    } else if (to==='global') {
      const p=lib.clean({...current,gain:live.gain});
      scenes.update(p,'global');
      if (!scenes.sameTone(scenes.snapshot().profile,live)) queueScene();
      notice(vx('scene.globalChanged','全域音色已更新為「{name}」。',{name:lib.toneName(p)}));
    } else return;
    if (!held) forgetDraft();
    render();
  });
  function syncStudio() {
    const locked=busy || !!sampling || (preview && !playingTake()) || recovery.kind==='mic';
    for(const id of ['fx','fx-fields','fx-head','chart','routing','song','slots','modes'])
      el(id).inert=locked;
    const h=scenes.history(historyKind());
    for (const dir of ['undo','redo']) {
      const b=el(dir);
      b.disabled=locked || !h[dir];
      b.title=h[dir]?b.textContent+' · '+h[dir]:'';
    }
    el('range-gain').disabled=!!draft;
    el('gain').title=draft?vx('scene.gain','輸入增益由麥克風共用，結束試調後可調整。'):'';
    el('cal').disabled ||= !!draft;
    el('dry').disabled ||= !!draft;
    el('listen').disabled ||= held || !!audition;
    syncTake();
    const warning=scenes.saveWarning?.() || '';
    const saveStatus=el('scene-unsaved');
    if (saveStatus && saveStatus.textContent!==warning) saveStatus.textContent=warning;
    const issue=scenes.message();
    if (issue && (!saveStatus || issue!==warning)) notice(issue,true);
  }

  document.getElementById('vocal-live').hidden=false;
  entry.hidden = false;
  function notice(text, error = false) {
    el('notice').textContent = text;
    el('notice').toggleAttribute('data-error',error);
  }
  const messages = () => ({
    unsupported: vx('scene.unsupported','目前僅支援 Windows 桌面版。'),
    engine_missing: vx('scene.missing','未安裝人聲引擎，請使用含混音元件的桌面版。'),
    device_probe_unavailable: vx('scene.outputProbe','無法列出輸出裝置。請稍後按「重新掃描」；若仍失敗，請檢查混音元件。'),
    device_error: vx('scene.device','無法啟動音訊裝置，請重新掃描並確認裝置設定。'),
    forbidden: vx('scene.forbidden','請從聲嶼桌面主視窗操作。'),
    timeout: vx('scene.timeout','人聲引擎未回應，請停止後重新啟動。')
  });
  function deviceFailureText(reason) {
    switch (reason) {
      case 'device_scan': return vx('scene.deviceScan','無法列出音訊裝置，請稍後重新掃描。');
      case 'input_open': return vx('scene.inputOpen','無法開啟麥克風。請確認連線、使用權限及是否被其他程式占用。');
      case 'output_open': return vx('scene.outputOpen','無法開啟輸出裝置。請確認耳機連線及輸出設定。');
      case 'bridge_busy': return vx('scene.bridgeBusy','另一個混音引擎正在使用這個 OBS 頻道。請確認是否重複啟動聲嶼。');
      case 'exclusive_unavailable': return vx('scene.exclusiveError','無法獨佔裝置，請使用一般監聽。');
    }
  }
  async function call(cmd,args = {}) {
    const reply = await host.invoke(cmd,args);
    if (!reply?.ok) {
      const err = reply?.error;
      if (err?.code === 'device_error') {
        const reason = cmd === 'list_devices' ? 'device_scan' : err.deviceReason;
        const detail = deviceFailureText(reason);
        const fallback = exclusive ? vx('scene.exclusiveError','無法獨佔裝置，請使用一般監聽。') : messages().device_error;
        throw Object.assign(Error(detail || fallback), {code:'device_error', deviceReason:detail ? reason : undefined});
      }
      throw Object.assign(Error(messages()[err?.code] || (err?.message && vocalError(err.message)) || vx('scene.offline','引擎未連線')),{code:err?.code});
    }
    return reply.result;
  }
  const recovery = window.VocalRecovery.create(call);
  // Pitch correction keeps its own small state: it follows the player, not the
  // mixer's edits, and must keep running while this dialog is busy or closed.
  const tune = window.VocalTune.create({
    invoke:(cmd,args)=>host.invoke(cmd,args),
    snapshot:()=>window.AppShared?.getPracticePlaybackSnapshot?.(),
    subscribe:fn=>window.AppShared?.subscribePracticePlayback?.(fn),
    async load(id) {
      const res=await PinAuth.fetchWithPin('/api/practice/guides/'+encodeURIComponent(id));
      const body=await res.json().catch(()=>({}));
      if (!res.ok) throw Object.assign(Error(body.error || 'HTTP '+res.status),{code:body.code});
      return body;
    },
    prepare:id=>window.PracticePrep.prepare(id),
    async loadKey(id) {
      const res=await PinAuth.fetchWithPin('/api/song-keys/'+encodeURIComponent(id));
      if (res.status===404) return {status:'missing'};
      if (!res.ok) throw Error('HTTP '+res.status);
      return res.json();
    },
    onFollowing:yes=>window.AppShared?.setAudienceVocalFocus?.(
      yes && !exclusive && !temporary && !dry && onAir && stateKey==='active'),
    onHarmony:()=>window.UsageFeatures?.report('vocal_harmony'),
    talking:()=>scenes.snapshot().role==='talk',
    // Backing buffered between the player and the exclusive headphones.
    lag:()=>exclusive?.live?.085:0,
    changed:()=>paintTune()
  });
  // How late viewers hear the voice, and so their copy of the backing. Only
  // counts while OBS really plays the engine's voice, not the backup microphone.
  let onAir=false;
  const obsSocket=typeof ObsWs==='object' ? ObsWs : null;
  const backing=window.VocalBacking.create({
    request:(type,data)=>obsSocket.request(type,data),
    connected:()=>!!obsSocket?.isConnected(),
    dual:{
      enabled:()=>!!window.AppShared?.getDualAudioState?.().enabled,
      // A song sent to one output only never reaches the audience's route.
      active:()=>!!window.AppShared?.getDualAudioState?.().active || !window.AppShared?.isPlaying?.(),
      set:ms=>window.AppShared?.setAudienceBackingDelay?.(ms)
    },
    changed:()=>{
      paintBacking();
      paintTunePlugin();
      if (backing.state().legacy) void tuneNeedsPlugin();
    }
  });
  let obsUp=!!obsSocket?.isConnected();
  if (obsUp) backing.refresh(true);
  obsSocket?.on('status',s=>{
    if (!!s?.connected===obsUp) return;
    obsUp=!!s?.connected;
    loadedOld=false;
    if (obsUp && tune.state().mode!=='off') void readLoaded().then(()=>{ paintTunePlugin(); return tuneNeedsPlugin(); });
    backing.refresh(obsUp);
  });
  for (const last of ['pagehide','elitesand:quitting']) window.addEventListener(last,()=>backing.leave());
  const tuneButtons=[...desk.querySelectorAll('[data-tune]')];
  if (typeof SocketClient!=='undefined') SocketClient.on('song-key:update', update=>{
    const s=tune.state();
    if (s.harmony!=='off' && s.track && String(update?.trackId)===s.track) tune.refresh();
  });
  const tuneOptions=el('tune-options');
  tuneOptions.onclick=()=>{
    tuneOptions.setAttribute('aria-expanded',String(tuneOptions.getAttribute('aria-expanded')!=='true'));
    paintTune();
  };
  el('harmony').onchange=()=>tune.setHarmony(el('harmony').value);
  el('focus').onchange=()=>tune.setFocus(el('focus').checked);
  for (const b of tuneButtons) b.onclick=()=>{
    tune.setMode(b.dataset.tune);
    void tuneNeedsPlugin();
  };
  function tuneNote(s) {
    if (s.mode==='off') return vx('tune.off','只修送給觀眾的歌聲，耳機裡仍是原音。');
    if (!s.supported) return vx('tune.old','請更新人聲引擎後再使用修音。');
    if (!s.live) return vx('tune.idle','啟動引擎後生效。');
    if (!s.track) return vx('tune.noSong','播放歌曲後，會跟著它的旋律修音。');
    switch (s.phase) {
      case 'busy': return vx('tune.busy','正在分析這首歌的旋律… {progress}%',{progress:s.progress});
      case 'missing': return vx('tune.missing','這首歌還沒有旋律，不會修音。');
      case 'stale': return vx('tune.stale','歌詞改過，請重新建立旋律。');
      case 'vocals': return vx('tune.vocals','要先製作 AI 伴奏，才能取得這首歌的旋律。');
      case 'failed': return vx('tune.failed','旋律沒有建立成功，請到練唱頁查看原因。');
      case 'error': return vx('tune.error','讀取旋律失敗，稍後會自動再試。');
      case 'empty': return vx('tune.empty','這首歌分析不到清楚的旋律，不會修音。');
      case 'ready': return s.talking?vx('tune.talk','講話中，暫不修音。')
        :s.playing?vx('tune.on','正在跟著這首歌的旋律修音。'):vx('tune.ready','旋律已備妥，播放後開始修音。');
      default: return vx('tune.loading','正在讀取這首歌的旋律…');
    }
  }
  function paintTune() {
    const s=tune.state(), text=(node,value)=>{ if (node.textContent!==value) node.textContent=value; };
    for (const b of tuneButtons) b.setAttribute('aria-pressed',String(b.dataset.tune===s.mode));
    text(el('tune-note'),tuneNote(s));
    tuneOptions.hidden=s.mode==='off' || !s.supported || !s.extrasSupported;
    if (tuneOptions.hidden) tuneOptions.setAttribute('aria-expanded','false');
    tuneOptions.toggleAttribute('data-enabled',s.harmony!=='off' || s.focus);
    el('tune-extras').hidden=tuneOptions.getAttribute('aria-expanded')!=='true';
    el('harmony').value=s.harmony;
    el('focus').checked=s.focus;
    const on=s.live && s.supported && s.mode!=='off';
    const go=el('tune-go'), build=['missing','stale'].includes(s.phase);
    go.hidden=!on || !(build || ['vocals','failed'].includes(s.phase));
    go.dataset.action=build?'build':'practice';
    text(go,build?vx('tune.build','建立旋律'):vx('tune.practice','前往練唱'));
    paintBacking();
    paintTunePlugin();
  }
  function paintBacking() {
    const s=tune.state(), ms=s.live && s.supported && s.mode!=='off' ? Math.round(s.latencyMs) : 0;
    if (!el('tune-extras').hidden) {
      const notes=[], dual=window.AppShared?.getDualAudioState?.();
      if (s.chorus==='missing') notes.push(vx('tune.chorusMissing','未辨識出副歌，和聲暫停。'));
      else if (s.harmony!=='off' && s.phase==='ready' && s.majorPc<0) notes.push(vx('tune.noKey','調性未確定，暫停和聲。'));
      else if (s.chorus==='waiting') notes.push(vx('tune.chorusWaiting','等待副歌。'));
      else if (s.chorus==='active') notes.push(vx('tune.chorusActive','副歌和聲已開啟。'));
      if (s.focus && !exclusive && !(s.playing ? dual?.active : dual?.enabled))
        notes.push(vx('tune.focusRoute','伴奏讓位只適用雙路輸出或獨佔監聽。'));
      const message=notes.join(' ') || vx('tune.viewers','只影響觀眾聽到的聲音。');
      if (el('tune-extras-note').textContent!==message) el('tune-extras-note').textContent=message;
    }
    backing.update(exclusive?0:ms,onAir);
    const b=backing.state(), delay=el('tune-delay'), row=el('tune-source-row'), pick=el('tune-source');
    const note=()=>{
      if (exclusive) return vx('tune.together','歌聲和伴奏會一起晚 {ms} 毫秒送出，不用另外調整。',{ms});
      if (!b.live && ['dual','obs'].includes(b.way)) return vx('tune.soon','歌聲送到 OBS 後會晚 {ms} 毫秒，屆時會自動對齊伴奏。',{ms});
      switch (b.way) {
        case 'dual': return vx('tune.dual','歌聲會晚 {ms} 毫秒送出，觀眾那一路的伴奏已一起延後。',{ms});
        case 'obs': {
          const said=vx('tune.obs','歌聲會晚 {ms} 毫秒送出，已把 OBS 的「{name}」一起延後，關閉修音就還原。',{ms,name:b.names.join('、')});
          return b.shared?said+(said.endsWith('。')?'':' ')+vx('tune.shared','這個來源的其他聲音也會一起晚。'):said;
        }
        case 'choose': return vx('tune.choose','歌聲會晚 {ms} 毫秒送出。請選擇 OBS 用哪個來源收伴奏，聲嶼會自動對齊。',{ms});
        case 'offline': return vx('tune.offline','歌聲會晚 {ms} 毫秒送出。到「設定」連上 OBS，聲嶼就會自動對齊伴奏。',{ms});
        default: return vx('tune.delay','歌聲會晚 {ms} 毫秒送出。伴奏若由 OBS 另外擷取，請把那個來源的同步偏移加 {ms} 毫秒。',{ms});
      }
    };
    delay.hidden=!(ms>0);
    if (!delay.hidden && delay.textContent!==note()) delay.textContent=note();
    row.hidden=delay.hidden || !!exclusive || !b.options.length;
    if (row.hidden) return;
    const list=[['',vx('tune.pick','請選擇')],...b.options.map(o=>[o.id,o.name]),['none',vx('tune.none','都不是')]];
    if (JSON.stringify(list)!==pick.dataset.list) {
      pick.dataset.list=JSON.stringify(list);
      pick.replaceChildren(...list.map(([value,label])=>new Option(label,value)));
    }
    pick.value=list.some(([id])=>id===b.choice)?b.choice:'';
  }
  el('tune-source').onchange=()=>backing.choose(el('tune-source').value);
  el('tune-go').onclick=()=>{
    if (el('tune-go').dataset.action==='build') return void tune.build();
    desk.close();
    document.querySelector('.nav-item[data-nav="practice"]')?.click();
  };
  function recoveryStatus() { return guideRecovery(recovery.status()); }
  async function retryRecovery(action) {
    if (!recovery.kind || busy) return;
    const shown = typeof action === 'string' ? action : action?.currentTarget?.textContent;
    if (shown && shown.trim() !== recoveryStatus().action) return;
    if (recoveryStatus().state === 'failed') {
      recovery.retry();
      notice(recoveryStatus().message);
      sync();
      return;
    }
    await run(async () => {
      if (recovery.kind === 'mic') await stop();
      else {
        recovery.cancel();
        await call('stop_monitor');
      }
      notice(vx('scene.retryCancel','已取消自動重連。'));
    });
  }
  const stateLabels = {
    idle:()=>vx('ui.idle','尚未啟動'),
    wait:()=>vx('mix.wait','等待 OBS'),
    released:()=>vx('mix.released','麥克風已釋放'),
    releasing:()=>vx('mix.releasing','正在釋放麥克風'),
    lost:()=>vx('mix.lost','麥克風中斷'),
    retry:()=>vx('mix.retry','麥克風重連中'),
    noObs:()=>vx('mix.noObs','尚未連接 OBS'),
    multipleSources:()=>vx('obs.duplicate','可能重複收音，請檢查 OBS 來源'),
    mismatch:()=>vx('mix.mismatch','取樣率不同'),
    muted:()=>vx('mix.muted','已靜音'),
    backup:()=>vx('mix.backup','備援中'),
    stable:()=>vx('mix.stable','等待穩定'),
    pause:()=>vx('mix.pause','等待停頓'),
    bypass:()=>vx('mix.bypass','原音比較中'),
    active:()=>vx('mix.active','處理中'),
    away:()=>vx('mix.away','這個場景沒有混音'),
    locked:()=>vx('mix.locked','已鎖定備援'),
    unsent:()=>vx('mix.unsent','未傳送'),
    noBackup:()=>vx('mix.noBackup','未設定備援'),
    previewing:()=>vx('mix.previewing','試聽中')
  };
  let stateKey='idle';
  function state(key,force=false) {
    if (stateKey==='active' && key!=='active') window.AppShared?.setAudienceVocalFocus?.(false);
    stateKey=key;
    let label=stateLabels[key]();
    if (exclusive && running) label = vx('scene.exclusive','獨佔監聽') + ' · ' + label;
    if (el('state').textContent === label && entry.hasAttribute('data-running')===running && !force) return;
    el('state').textContent = label;
    el('state').toggleAttribute('data-active',running);
    entry.toggleAttribute('data-running',running);
    if (running && !temporary) el('quick-label').hidden=false;
    const text = vx('scene.mixer','人聲混音') + (running ? ' · ' + label : '');
    if (entry.firstChild?.nodeType === 3) entry.firstChild.nodeValue = text;
  }
  function sync() {
    const reconnecting = !!recovery.kind;
    for (const id of ['mic','refresh']) el(id).disabled = running || busy;
    el('start').textContent = running ? (exclusive ? vx('scene.stopExclusive','停止獨佔監聽') : vx('scene.stop','停止引擎')) : vx('scene.start','啟動引擎');
    el('start').classList?.toggle?.('btn-primary', !running);
    el('arm').classList?.toggle?.('btn-primary', running && !armed);
    desk.toggleAttribute('data-exclusive',!!exclusive);
    desk.toggleAttribute('data-running',running);
    el('exclusive').hidden = !!exclusive;
    el('exclusive').disabled = busy || running || !el('mic').value || !el('out').value;
    el('exclusive-hint').textContent = exclusive ? vx('scene.exclusiveActive','獨佔中 · 監聽只使用原音，伴奏音量跟隨播放器。')
      : running ? vx('scene.stopFirst','切換至獨佔前，請先停止引擎。') : vx('scene.headphones','請戴上耳機，選好麥克風和耳機後再開啟。');
    for (const key of ['processed','wet']) el('range-'+key).parentElement.hidden = !!exclusive;
    el('start').disabled = busy || temporary || (!running && !el('mic').value);
    el('arm').textContent = armed ? (exclusive ? vx('scene.stopSend','停止傳送') : vx('scene.fallback','切回備援'))
      : (exclusive ? vx('scene.sendMix','送混音到 OBS') : vx('scene.send','送到 OBS'));
    el('dry').title = armed ? vx('scene.bypassWarn','原音比較會同步影響 OBS 輸出') : vx('scene.bypassHint','暫時略過音色效果，保留安全限幅');
    el('arm').disabled = busy || temporary || !running || recovery.kind === 'mic' || (!armed && !linked) || !!sampling;
    if (!preview) el('audition').removeAttribute('data-active');
    el('playback').hidden = !held || !!exclusive || listening;
    el('preview-out').disabled = busy || preview;
    el('cal').disabled = busy || !running || armed || preview || recovery.kind === 'mic';
    el('cal').textContent = sampling ? vx('scene.cancelCal','取消校準') : vx('scene.calibrate','自動校準');
    el('apply').hidden = !advice?.ok;
    el('apply').disabled = !!draft;
    if (advice?.ok) paintCalibration();
    el('dry').disabled = !running || busy || !!sampling || preview || recovery.kind === 'mic';
    el('dry').setAttribute('aria-pressed',String(dry));
    el('dry').textContent = dry ? vx('scene.restore','恢復效果') : vx('scene.bypass','直播旁通');
    el('out').disabled = !!exclusive || listening || busy || reconnecting;
    el('listen').disabled = busy || temporary || !running || recovery.kind === 'mic' || (!listening && !el('out').value);
    el('listen').textContent = recovery.kind === 'phones' ? vx('scene.cancelReconnect','取消重連')
      : listening ? vx('scene.stopMonitor','停止監聽') : vx('scene.monitor','開啟監聽');
    if (!listening || exclusive) el('latency').hidden = true;
    for (const id of ['update','remove']) el(id).disabled = selected < 0;
    el('mix').inert = reconnecting;
    syncStudio();
    for (const id of ['stock','user','knobs','gain','apply','reset','save','import','update','remove'])
      el(id).inert = busy || !!sampling || (preview && !playingTake()) || recovery.kind === 'mic';
    paintNext();
  }
  async function run(fn) {
    if (busy) return;
    // The inert lock during an IPC request and a studio redraw can remove focus.
    const field=document.activeElement;
    const restore=desk.contains(field) && field.matches('input[type=range], input[type=number], select');
    busy = true;
    sync();
    try { await fn(); }
    catch (e) {
      if (!e.scanFailure || e.scanId === scanSerial) notice(e.message,true);
    }
    finally {
      busy = false;
      sync();
      if (restore && desk.open && (document.activeElement===document.body || document.activeElement===field)) {
        const replacement=field.isConnected?field:Array.from(el('fx-fields').querySelectorAll('input,select')).find(n=>
          field.dataset.slider?n.dataset.slider===field.dataset.slider:field.dataset.param && n.dataset.param===field.dataset.param);
        if (replacement && !replacement.disabled && !replacement.closest('[inert]')) replacement.focus({preventScroll:true});
      }
      if (pendingScene && recovery.kind!=='mic') queueScene();
    }
  }
  function render() {
    paintScene();
    renderPicks();
    if (desk.dataset.mode==='pro') editor.draw(current,held,!!draft);
    for (const button of el('stock').children)
      button.setAttribute('aria-pressed',String(selected < 0 && current.id === button.dataset.id));
    el('name').textContent = selected >= 0 ? current.name : lib.toneName(current);
    el('desc').textContent = lib.toneDescription(current);
    el('user').replaceChildren(new Option(personalPresetsUnreadable ? vx('scene.presetsUnavailable','個人預設無法讀取')
      : !profiles.length ? vx('scene.none','尚無個人預設')
      : selected>=0 ? vx('scene.backToStock','改回內建音色') : vx('scene.chooseMine','選擇我的預設'),''));
    profiles.forEach((profile,i) => el('user').add(new Option(profile.name,String(i))));
    el('user').value = selected < 0 ? '' : String(selected);
    const warning=el('user-warning');
    if (warning) {
      const text=personalPresetsUnreadable?personalPresetWarning():'';
      if (warning.textContent!==text) warning.textContent=text;
      warning.hidden=!text;
    }
    const actual = {...lib.ranges(current),...lib.details(current)};
    for (const [key,paint] of Object.entries(controls)) {
      paint(exclusive && key==='dry' ? exclusive.dry : actual[key]?.value ?? monitor[key] ?? current.gain,actual[key]);
    }
    sync();
  }
  function refreshSceneLocale() {
    for (const button of el('stock').children) {
      const tone=tones.find(p=>p.id===button.dataset.id);
      if (tone) button.textContent=lib.toneName(tone);
    }
    showHotkeys();
    render();
  }
  function resetCalibration() {
    sampling = advice = null;
    paintCalibration();
    sync();
  }
  function paintCalibration() {
    if (advice) {
      const message = advice.ok && draft ? vx('scene.gain','輸入增益由麥克風共用，結束試調後可調整。')
        : advice.ok ? vx('mix.advice','增益 {gain} dB · 壓縮 +{comp} dB · 噪音門 {gate}',{gain:advice.inputGainDb,comp:advice.compression,gate:advice.gate?.enabled ? advice.gate.thresholdDb+' dB' : vx('mix.off','關閉')}) : advice.reason;
      if (el('cal-note').textContent!==message) el('cal-note').textContent=message;
      return;
    }
    el('cal-note').textContent = armed ? vx('scene.calWait','切回備援後可校準。') : vx('scene.calHint','先安靜 2 秒，再用平常音量唱 6 秒。');
  }
  async function sendProfile(next) {
    await call('apply_preset',{preset:lib.chain(next)});
    await call('set_input_gain',{db:next.gain});
    await call('set_bypass',{target:'chain',bypass:dry});
  }
  async function choose(next,index = selected,{changeGain=false,absolute=false}={}) {
    const profile = lib.clean({...next,gain:changeGain && !draft?next.gain:live.gain});
    if (draft) {
      current=profile;
      storeEdit(current);
      queueAudition(current);
      selected=index;
      notice(slot==='trial'?vx('scene.temporary','試調只供本次比較，套用後才會保留。'):vx('scene.draftSaved','音色 {slot} 已儲存。試調不會改變目前輸出。',{slot:slot.toUpperCase()}));
      return render();
    }
    // Binding a song or switching roles changes the edit destination immediately.
    // The engine may still be on the previous voice during the playback debounce.
    const target=scenes.snapshot();
    // A relative edit belongs to the tone the user saw. A complete preset
    // selected after a song binding intentionally targets the new scope.
    if (!absolute && (target.scope!==appliedScope || !scenes.sameTone(target.profile,live))) {
      notice(editInterrupted());
      return render();
    }
    try {
      if (running && !temporary) await sendProfile(profile);
      current = live = profile;
      appliedScope=target.scope;
      sceneFailed=false;
      scenes.update(live,target.scope,target.track);
      selected = index;
      resetCalibration();
      notice(running ? vx('scene.applied','已套用「{name}」',{name:lib.toneName(current)}) : vx('scene.whenStarted','啟動引擎後套用音色。'));
    } catch (err) {
      if (running && !temporary) await sendProfile(live).catch(() => stop());
      throw err;
    } finally { render(); }
  }
  for (const p of window.VocalPresets.list) {
    const b = document.createElement('button');
    b.className = 'btn btn-ghost';
    b.dataset.id = p.id;
    b.textContent = lib.toneName(p);
    b.onclick = () => run(() => choose(lib.create(p.id,current.gain),-1,{absolute:true}));
    el('stock').append(b);
  }
  // A shared scale keeps thumb positions comparable across presets, even
  // where the safe relative adjustment limits differ.
  const limits = window.VocalPresets.list.map(p=>lib.ranges(lib.create(p.id)));
  const localLabels = [];
  function addRange(group,key,name,min,max,unit) {
    const row = document.createElement('label'), slider = document.createElement('input'), value = document.createElement('output');
    row.className = 'vx-control';
    Object.assign(slider,{type:'range',id:'vx-range-'+key,min,max,step:1});
    localLabels.push(()=>{
      const text=name();
      row.firstChild.nodeValue=text;
      slider.setAttribute('aria-label',text);
      if (track) row.title=hints[key]();
    });
    const track = group==='knobs' ? document.createElement('span') : null;
    if (track) {
      track.className = 'vx-track';
      track.append(slider);
    }
    const lo = track && (Object.hasOwn(lib.fields,key)?Math.min(...limits.map(p=>p[key].min)):min);
    const hi = track && (Object.hasOwn(lib.fields,key)?Math.max(...limits.map(p=>p[key].max)):max);
    if (track) {
      row.title=hints[key]();
      slider.onfocus=row.onpointerenter=()=>{el('tips').textContent=hints[key]();};
    }
    controls[key] = (n,range) => {
      if (range) {
        Object.assign(slider,{min:range.min,max:range.max,step:range.step});
        const left=Math.min(lo,range.min),span=Math.max(hi,range.max)-left;
        slider.style.setProperty('--vx-offset',(range.min-left)/span*100+'%');
        slider.style.setProperty('--vx-length',(range.max-range.min)/span*100+'%');
      }
      if (key === 'dry') slider.max = exclusive ? 25 : max;
      slider.value = n;
      value.textContent = (n > 0 && unit === ' dB' ? '+' : '') + n + unit;
      slider.setAttribute('aria-valuetext',value.textContent);
    };
    const adjusted=n=>Object.hasOwn(lib.fields,key)?lib.withValue(current,key,n):lib.withDetail(current,key,n);
    // A playback boundary may switch roles while a relative knob is held,
    // even without a redraw when both roles currently use the same sound.
    let knobDrag = null;
    if (group === 'knobs') {
      slider.onpointerdown = e => {
        if (e.button === 0 && e.isPrimary !== false)
          knobDrag = draft ? null : { id:e.pointerId, scope:appliedScope };
      };
      slider.onkeydown = () => { knobDrag = null; };
      slider.onpointerup = slider.onpointercancel = e => {
        const drag = knobDrag;
        // Allow the native range change for this release, before or after pointerup.
        if (drag && drag.id === e.pointerId)
          setTimeout(() => { if (knobDrag === drag) knobDrag = null; }, 0);
      };
    }
    slider.oninput = () => {
      controls[key](slider.valueAsNumber);
      if (playingTake() && group!=='mix' && key!=='gain') queueAudition(adjusted(slider.valueAsNumber));
    };
    slider.onchange = () => {
      const n = slider.valueAsNumber, drag = knobDrag;
      knobDrag = null;
      if (busy || (preview && !playingTake() && group!=='mix')) return render();
      if (!draft && drag && drag.scope !== appliedScope) {
        notice(editInterrupted());
        return render();
      }
      run(async () => {
        if (group === 'mix') {
          const next = {...monitor,[key]:n};
          try {
            if (exclusive) {
              if (key === 'dry') {
                await call('exclusive_gain',{dry:n/100});
                exclusive.dry = n;
              }
            } else {
              if (listening) await setMix(next);
              monitor[key] = n;
              remember({monitor:{...monitor}});
            }
          } finally { render(); }
        } else {
          if (key==='gain') {
            if (draft) return render();
            try {
              if (running && !temporary) await call('set_input_gain',{db:n});
              scenes.setGain(n);
              current=live={...live,gain:n};
              resetCalibration();
              notice(vx('mix.gainChanged','已調整共用輸入增益。'));
            } finally { render(); }
            return;
          }
          await choose(adjusted(n));
        }
      });
    };
    row.append(name(),track || slider,value);
    slider.setAttribute('aria-label',name());
    el(group).append(row);
  }
  const hints = {
    tone:()=>vx('mix.toneHelp','亮度提高會讓高音更明亮。'),body:()=>vx('mix.bodyHelp','厚度提高會讓低音更飽滿。'),compression:()=>vx('mix.compressionHelp','門檻越低，大小聲差距越小。'),
    space:()=>vx('mix.spaceHelp','殘響量越高，尾音越明顯。'),echo:()=>vx('mix.echoHelp','回音增加重複的聲音。'),trim:()=>vx('mix.trimHelp','音量補償可平衡切換音色時的音量。'),
    clarity:()=>vx('mix.clarityHelp','提高清晰度讓咬字更突出。'),size:()=>vx('mix.sizeHelp','空間越大，反射聽起來越遠。請搭配殘響。'),
    deess:()=>vx('mix.deessHelp','減少刺耳的齒音，設為零可關閉。'),noise:()=>vx('mix.noiseHelp','減少持續的環境噪音，會增加送出延遲。')
  };
  const labels = {tone:()=>vx('mix.tone','亮度'),body:()=>vx('mix.body','厚度'),compression:()=>vx('mix.compression','壓縮門檻'),space:()=>vx('mix.space','殘響'),echo:()=>vx('mix.echo','回音'),trim:()=>vx('mix.trim','音量補償')};
  for (const [k,max] of Object.entries(lib.fields))
    addRange('knobs',k,labels[k],-max,max,['space','echo'].includes(k) ? '%' : ' dB');
  for (const [k,label,unit] of [['clarity',()=>vx('mix.clarity','清晰度'),' dB'],['size',()=>vx('mix.size','空間大小'),' ms'],['deess',()=>vx('mix.deess','齒音抑制'),' dB'],['noise',()=>vx('mix.noise','降噪'),' dB']]) {
    const {min,max}=lib.details(current)[k];
    addRange('knobs',k,label,min,max,unit);
  }
  addRange('gain','gain',()=>vx('mix.gain','輸入增益'),-24,12,' dB');
  for (const [k,label] of Object.entries({dry:()=>vx('ui.dry','原音'),processed:()=>vx('mix.processed','處理後'),wet:()=>vx('mix.wet','純效果')}))
    addRange('mix',k,label,0,100,'%');
  const meters = [()=>vx('mix.input','輸入'),outputMeterName,()=>vx('mix.backing','伴奏')].map(name => {
    const row = document.createElement('div'), bar = document.createElement('span');
    const fill = document.createElement('i'), text = document.createElement('output');
    row.className = 'vx-meter';
    bar.append(fill);
    row.append(name(),bar,text);
    const updateLabel = () => {
      const label = name();
      if (row.firstChild.nodeValue !== label) row.firstChild.nodeValue = label;
    };
    localLabels.push(updateLabel);
    el('levels').append(row);
    return (db, refreshLabel = false) => {
      if (refreshLabel) updateLabel();
      fill.style.width = Math.min(100,Math.max(0,((db ?? -60)+60)*100/60)) + '%';
      text.textContent = Number.isFinite(db) && db > -90 ? db.toFixed(1)+' dBFS' : '—';
    };
  });
  function outputMeterName() {
    return exclusive?.live === true ? vx('mix.programOutput','混音輸出') : vx('ui.voice','人聲');
  }
  function balance(m) {
    const b = m && analysis.balance(m, exclusive?.live === true);
    editor.meter(m);
    meters[0](m?.inputPeakDb);
    meters[1](m?.outputPeakDb,true);
    meters[2](b?.backingDb);
    el('advice').textContent = b?.reason || vx('mix.compare','啟動引擎並播放歌曲後可比較峰值。');
  }
  function measure(m) {
    if (!sampling) return;
    if (!sampling.start) sampling.start = performance.now();
    else {
      const t = (performance.now()-sampling.start)/1000;
      if (t<8) {
        sampling[t<2?'quiet':'voice'].push(m);
        el('cal-note').textContent = t<2 ? vx('mix.quiet','保持安靜 · {n} 秒',{n:Math.ceil(2-t)}) : vx('mix.sing','請持續唱幾句 · {n} 秒',{n:Math.ceil(8-t)});
        return;
      }
      advice = analysis.calibrate(sampling.quiet,sampling.voice);
      sampling = null;
      paintCalibration();
      sync();
    }
  }
  el('cal').onclick = () => {
    const cancel = !!sampling;
    resetCalibration();
    if (!cancel) {
      sampling = {quiet:[],voice:[]};
      el('cal-note').textContent = vx('mix.quiet','保持安靜 · {n} 秒',{n:2});
      sync();
    }
  };
  el('apply').onclick = () => {
    if (draft || !advice?.ok) return;
    return run(() => choose({...current, gain:advice.inputGainDb,gate:advice.gate,
      knobs:{...current.knobs,compression:advice.compression}},selected,{changeGain:true}));
  };
  let deviceList;
  let reselectPreviewOutput = false;
  let deviceScanError, scanSerial = 0;
  // Scan failures can occur before a microphone exists in the picker.
  // Keep stage and recognized code only; native stderr and paths are not
  // appropriate for the preflight help text.
  const scanCodes = new Set(['unsupported','engine_missing','hello_timeout','protocol_mismatch','engine_exited',
    'not_running','timeout','device_probe_unavailable','device_error','forbidden','cancelled']);
  function scanFailureText(failure) {
    const labels = messages();
    const reasons = {
      unsupported: labels.unsupported, engine_missing: labels.engine_missing,
      device_probe_unavailable: labels.device_probe_unavailable, forbidden: labels.forbidden,
      hello_timeout: vx('scene.scanHello','人聲引擎未回傳啟動回覆。請完整退出聲嶼後重開；若仍失敗，請核對同版本桌面安裝包。'),
      protocol_mismatch: vx('scene.scanProtocol','人聲引擎通訊版本不相容。請完整退出聲嶼，確認使用同版本正式安裝包後再開啟。'),
      engine_exited: vx('scene.scanExited','人聲引擎在掃描期間結束。請完整退出聲嶼後重開；若仍失敗，請回報此錯誤碼。'),
      not_running: vx('scene.scanOffline','人聲引擎未啟動或已中斷。請重新掃描；若仍失敗，請重開聲嶼。'),
      timeout: vx('scene.scanTimeout','人聲引擎在掃描期間未回應。請重新掃描；若仍失敗，請完整退出聲嶼後重開。'),
      device_error: vx('scene.scanDevice','無法完成音訊裝置檢查。請確認裝置與系統音訊權限，再重新掃描。'),
      cancelled: vx('scene.scanCancelled','掃描已取消，請需要時重新掃描。')
    };
    const open = failure.stage === 'open';
    const stage = open ? vx('scene.scanOpen','人聲引擎連線') : vx('scene.scanList','音訊裝置掃描');
    const code = failure.code;
    if (Object.hasOwn(reasons,code))
      return vx('scene.scanFailedCode','{stage}失敗（{code}）：{reason}',{stage,code,reason:reasons[code]});
    const reason = open ? vx('scene.scanUnknownOpen','無法建立人聲引擎連線。請完整退出聲嶼後重開；若仍失敗，請核對同版本桌面安裝包。')
      : vx('scene.scanUnknownList','無法取得音訊裝置清單。請重新掃描，並檢查裝置及系統音訊權限。');
    return vx('scene.scanFailed','{stage}失敗：{reason}',{stage,reason});
  }
  function devices(select,items,empty) {
    const before = select.value;
    select.replaceChildren(new Option(empty,''));
    for (const d of items || []) if (d.id) select.add(new Option(d.name + (d.isDefault ? vx('mix.default','（預設）') : ''),d.id));
    select.value = [...select.options].some(o => o.value === before) ? before : '';
  }
  async function refresh() {
    const scanId = ++scanSerial;
    let stage = 'open';
    notice(vx('mix.search','正在尋找音訊裝置…'));
    try {
      await call('open');
      if (scanId !== scanSerial) return;
      stage = 'list';
      const list = await call('list_devices');
      if (scanId !== scanSerial) return;
      deviceList=list;
      const playback = el('preview-out'), previous = playback.value;
      populateDevices(list);
      for (const id of ['mic','out']) {
        const select = el(id);
        if (!select.value && [...select.options].some(o=>o.value===chosen[id])) select.value = chosen[id];
      }
      if (previous) reselectPreviewOutput = !playback.value;
      // A missing headphone output is not permission to send the next audition to the speakers.
      if (!playback.value && !reselectPreviewOutput) playback.value = list.outputs.find(d=>d.isDefault)?.id || '';
      scanned = true;
      deviceScanError = null;
      notice(el('mic').value ? vx('mix.offer','可直接錄一段試聽，或啟動引擎持續混音。') : vx('mix.first','請先選擇麥克風。'));
    } catch (error) {
      const failure = {stage,code:scanCodes.has(error?.code) ? error.code : null};
      if (scanId === scanSerial) deviceScanError = failure;
      throw Object.assign(Error(scanFailureText(failure)),{code:error?.code,scanFailure:true,scanId});
    }
  }
  function populateDevices(list) {
    devices(el('mic'),list.inputs,vx('mix.chooseMic','選擇麥克風'));
    devices(el('out'),list.outputs,vx('mix.chooseOut','選擇耳機'));
    const playback = el('preview-out');
    devices(playback,list.outputs,vx('mix.choosePreview','選擇試聽裝置'));
  }
  function resetMonitorClipping() {
    monitorClipSample = null;
    monitorClipAt = -Infinity;
  }
  function showLatency(m) {
    const output = el('latency');
    const {bufferMs, totalEstimateMs} = m?.latency || {};
    // A stopped/reopened monitor or a reopened mixer panel hides this label.
    // Do not compare the newly visible session to the previous hidden one.
    if (output.hidden) resetMonitorClipping();
    output.hidden = !listening || !!exclusive || !Number.isFinite(bufferMs) || !Number.isFinite(totalEstimateMs);
    if (output.hidden) { resetMonitorClipping(); return; }
    const now = performance.now(), clips = m?.xruns?.guardClipSamples;
    const mix = [m?.mix?.dry, m?.mix?.processed, m?.mix?.wet];
    // Only compare fresh samples from the same active headphone mix. The
    // engine counts its hard guard before the mute gate, unlike the program limiter.
    if (m?.state !== 'running' || m.silent !== false || !m.output ||
        !Number.isSafeInteger(clips) || clips < 0 || !mix.every(Number.isFinite)) {
      resetMonitorClipping();
    } else {
      const previous = monitorClipSample;
      const key = JSON.stringify([m.output, ...mix]);
      if (!previous || key !== previous.key || clips < previous.clips || now-previous.at > 3000) resetMonitorClipping();
      else if (clips > previous.clips) monitorClipAt = now;
      monitorClipSample = {key,clips,at:now};
    }
    const note = m.xruns?.underruns > 0 ? vx('mix.buffer',' · 已增加緩衝') : '';
    const overload = now-monitorClipAt < 3000
      ? vx('mix.monitorOverload',' · 監聽近期過載，可能失真。請降低監聽混音音量。') : '';
    const label = vx('mix.latency','監聽估計 {ms} ms（含引擎 {engine} ms）',{ms:Math.round(totalEstimateMs),engine:Math.round(bufferMs)}) + note + overload;
    if (output.textContent !== label) output.textContent = label;
  }
  function setMix(m) {
    return call('set_monitor_mix',{dry:m.dry/100,processed:m.processed/100,wet:m.wet/100});
  }
  el('listen').onclick = () => run(async () => {
    if (recovery.kind === 'phones') {
      recovery.cancel();
      await call('stop_monitor');
      return notice(vx('mix.cancel','已取消耳機重連。'));
    }
    if (preview) await endPreview();
    if (listening) await call('stop_monitor');
    else {
      if (/CABLE Output \(VB-Audio/i.test(el('mic').selectedOptions[0]?.text) &&
          /CABLE In(?:put| 16ch) \(VB-Audio/i.test(el('out').selectedOptions[0]?.text))
        throw Error(vx('mix.feedback','輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。'));
      await call('select_monitor',{output:el('out').value,lowLatency:true});
      await setMix(monitor);
      await call('start_monitor');
    }
    listening = !listening;
    notice(listening ? vx('mix.listenOn','耳機監聽已開啟。') : vx('mix.listenOff','耳機監聽已關閉。'));
  });
  // One explicit request, never persisted or restarted with the panel.
  el('exclusive').onclick = () => {
    if (busy || running || !el('mic').value || !el('out').value) return;
    el('devices').textContent = el('mic').selectedOptions[0].text + ' → ' + el('out').selectedOptions[0].text;
    confirm.returnValue = '';
    confirm.showModal();
  };
  confirm.onclose = () => {
    if (confirm.returnValue !== 'ok' || !desk.open || running || busy) return;
    confirm.returnValue = '';
    run(startExclusive);
  };
  // 匿名統計（EULA §7.9(a)(b)(d)）：只送成敗與固定代碼，不送裝置名稱、混音設定或訊息。
  // 尚未選裝置、使用者取消或操作衝突不計。已選裝置在啟動時消失則記對應端點。
  const notFailures = new Set(['cancelled','busy','forbidden','unsupported','bad_request','invalid_state','shutdown']);
  const launchReasons = new Set(['device_scan','input_open','output_open','bridge_busy','exclusive_unavailable']);
  function recordLaunch(error) {
    if (!error) window.UsageFeatures?.report('vocal_mixer');
    else if (!error.code || notFailures.has(error.code)) return;
    // Never forward arbitrary native strings, device labels or identifiers.
    let code;
    if (error) {
      switch (error.code) {
        case 'device_probe_unavailable': code = 'device_scan'; break;
        case 'device_error': code = launchReasons.has(error.deviceReason) ? error.deviceReason : 'device_error'; break;
        case 'engine_exited': code = 'not_running'; break;
        case 'not_running': case 'timeout': case 'engine_missing': code = error.code; break;
        default: code = 'other';
      }
    }
    window.UsageFeatures?.outcome('mixer',!error,code);
  }
  function recordFault(reason) {
    window.UsageFeatures?.incident({
      input_device_lost:'mixer_input_lost', input_stalled:'mixer_input_lost',
      output_device_lost:'mixer_output_lost', output_stalled:'mixer_output_lost', xrun_burst:'mixer_dropout',
    }[reason] || 'mixer_stopped');
  }
  async function startExclusive() {
    const input = el('mic').value, output = el('out').value;
    if (!input || !output || !window.ExclusiveMusic) throw Error(vx('mix.chooseBoth','請選擇麥克風與耳機，並使用支援獨佔的 Windows 桌面版。'));
    const route = exclusive = {dry:15, live:false, error:'', skipped:0};
    function check() {
      if (exclusive !== route || !desk.open || route.error) throw Error(route.error || vx('mix.cancelExclusive','已取消獨佔監聽。'));
    }
    const fault = message => {
      if (exclusive !== route || route.error) return;
      route.error = message;
      if (!route.live) return;
      route.live = false;
      stop(message+vx('mix.reconfirm',' 請再次確認獨佔監聽。')).catch(()=>{}).finally(() => { sync(); notice(message,true); });
    };
    const send = pcm => {
      if (!route.live || exclusive !== route) return;
      host.invoke('exclusive_music',{pcm}).then(reply => {
        if (reply?.ok || !route.live || exclusive !== route) return;
        if (reply?.error?.code === 'busy') route.skipped++;
        else fault(vx('mix.musicFault','聲嶼音樂傳送中斷，已停止獨佔監聽。'));
      }).catch(()=>fault(vx('mix.musicFault','聲嶼音樂傳送中斷，已停止獨佔監聽。')));
    };
    notice(vx('mix.calibrating','正在確認裝置並校準獨佔監聽…'));
    try {
      await call('open');
      const devices = await call('list_devices');
      check();
      const missingInput = !devices.inputs.some(d=>d.id===input);
      if (missingInput || !devices.outputs.some(d=>d.id===output))
        throw Object.assign(Error(vx('mix.rescan','音訊裝置已變更，請重新掃描。')),
          {code:'device_error', deviceReason:missingInput ? 'input_open' : 'output_open'});
      await call('select_devices',{input});
      await sendProfile(live);
      await tune.arm();
      await call('select_exclusive',{output,dry:route.dry/100});
      check();
      await window.ExclusiveMusic.start(send,fault);
      check();
      const status = await call('start');
      check();
      if (!status.exclusive?.active) throw Object.assign(Error(vx('mix.fallback','裝置無法啟動獨佔監聽，請使用一般監聽。')),{code:'device_error',deviceReason:'exclusive_unavailable'});
      recovery.reset();
      running = route.live = true;
      tune.setLive(true);
      recordLaunch();
      guideStart(true);
      render();
      state('wait');
      notice(vx('mix.exclusiveOn','獨佔監聽已開啟。送到 OBS 時將包含伴奏，請避免重複收音。'));
      poll(++session);
    } catch (error) {
      recordLaunch(error);
      await stop();
      guideStart(true,error);
      throw error;
    }
  }
  async function stop(reason = '') {
    recovery.reset(reason);
    const route = exclusive;
    if (route) route.live = false;
    exclusive = null;
    ++session;
    clearTimeout(timer);
    onAir = false;
    running = dry = armed = listening = linked = preview = temporary = scanned = released = false;
    tune.setLive(false);
    if (held || draft || audition) {forgetDraft();render();}
    ++take;
    analysis.reset();
    balance(null);
    resetCalibration();
    state('idle');
    try { await call('shutdown'); }
    finally {
      if (route) {
        render();
        await window.ExclusiveMusic.stop();
      }
    }
  }
  async function poll(epoch,tick = 0,missed = 0) {
    if (!running || session !== epoch) return;
    // One slow reading is not a dead engine. The client's heartbeat ends a stuck
    // process; only a run of unanswered readings may stop the live mix here.
    let late = false;
    const read = async cmd => {
      try { return await call(cmd); }
      catch (e) { late = e.code === 'timeout'; throw e; }
    };
    const answered = () => {
      if (missed) notice(vx('mix.answered','人聲引擎已恢復回應。'));
      missed = 0;
    };
    try {
      if (!busy && !released && desk.open && recovery.kind !== 'mic') {
        const m = await read('meters');
        if (epoch !== session) return;
        if (desk.open) { balance(m); measure(m); collectLevels(m); }
      }
      if (!busy && (!desk.open || preview || tick%6 === 0)) {
        const reading=take;
        const status = await read('status');
        if (epoch !== session || busy) return;
        if (!temporary) tune.observe(status.tune);
        const prior = recoveryStatus();
        if (released && status.state==='stopped') state('released');
        const broken = !released && (status.state !== 'running' || status.gate?.fault);
        if (broken && !temporary && recovery.kind !== 'mic') recordFault(status.lastFault?.reason);
        else if (listening && status.monitor?.state !== 'running') recordFault('output_device_lost');
        if (held && !status.previewTake && !preview) {
          forgetDraft();
          if (temporary) return await stop();
          render();
          notice(vx('mix.cleared','錄音已因裝置或靜音狀態變更而清除。'));
        }
        const recoveringMic = recovery.kind === 'mic';
        const canRetry = !exclusive && !temporary && (broken || (listening && status.monitor?.state !== 'running')) &&
          recovery.disconnected(status,el('mic').value,listening ? el('out').value : '');
        if (canRetry && !recoveringMic) {
          listening = false;
          if (broken) {
            linked = false;
            balance(null);
            resetCalibration();
          }
          if (preview || held) {
            const clear=held || !!audition;
            forgetDraft();
            render();
            ++take;
            showPreview('idle',0);
            await call(clear?'clear_preview':'stop_preview');
            if (epoch !== session) return;
          }
          sync();
        }
        if (broken && !canRetry) {
          const reason = status.lastFault?.reason;
          if (reason === 'input_device_lost' || reason === 'input_stalled')
            throw Error(vx('mix.micLost','麥克風已中斷，請確認裝置後再啟動。'));
          if (reason === 'output_device_lost' || reason === 'output_stalled')
            throw Error(vx('mix.outLost','音訊輸出中斷，請確認輸出裝置後重試。'));
          if (reason === 'xrun_burst') throw Error(vx('mix.drop','音訊連續斷音，請降低電腦負載後重試。'));
          throw Error(vx('mix.stopped','混音引擎已停止，請確認音訊裝置後重試。'));
        }
        if (exclusive && !status.exclusive?.active) recordFault(status.lastFault?.reason || 'output_device_lost');
        if (exclusive && !status.exclusive?.active) throw Error(vx('mix.interrupted','獨佔監聽已中斷，請確認裝置後再開啟。'));
        if (listening && status.monitor?.state !== 'running') {
          listening = false;
          notice(vx('mix.phonesLost','監聽已中斷，請檢查耳機。'),true);
        }
        if (preview && reading===take) {
          const wasRecording=audition==='record';
          const done=status.previewState==='idle' || status.previewState==='failed';
          // Keep the recording lock until the temporary input has actually
          // been released. A close or cancellation can win this race.
          if (done && wasRecording && status.previewTake && temporary) {
            await call('stop_preview_input');
            if (epoch!==session || reading!==take || !desk.open) return;
            released=true;
            balance(null);
            state('releasing');
          }
          if (!done && renderPending && !status.previewUpdating) {
            renderPending=false;
            if (queuedUpdate) updateTimer=setTimeout(flushAudition,0);
          }
          showPreview(status.previewState,status.previewSeconds);
          if (!preview) {
            audition='';
            held=status.previewTake===true;
            if (held && wasRecording) {
              if (!scenes.trialTone()) scenes.resetTrial(live);
              switchSlot(draft?slot:'trial');
              notice(desk.dataset.mode==='quick'?vx('mix.readyQuick','錄好了，錄音不存檔。先放來聽，再點其他音色比較。')
                :vx('mix.ready','乾聲已錄好。選擇原音、目前音色或 A／B，錄音不存檔。'));
            } else if (!held) {
              forgetDraft();
              if (temporary) await stop();
              render();
              notice(vx('mix.takeLost','錄音或試聽已中斷，請檢查裝置。'),true);
            } else notice(vx('mix.ended','回放結束，可繼續比較音色。'));
            if (status.previewState==='failed') notice(vx('mix.playLost','回放中斷，請確認試聽輸出裝置。'),true);
            if (epoch !== session) return;
            sync();
          } else if (tick%6 !== 0) return;
        }
        if (temporary) return answered();
        if (desk.open) showLatency(status.monitor);
        const {obsBridge:b} = await read('bridge_status');
        if (epoch !== session || busy) return;
        answered();
        collectStability(status,b);
        const disarmed = await recovery.observe(b);
        if (epoch !== session || busy) return;
        const resumed = await recovery.step(status);
        if (epoch !== session) return;
        if (resumed === 'phones') listening = true;
        if (resumed === 'mic' && pendingScene) queueScene();
        const currentRecovery = recoveryStatus();
        if (resumed === 'muted') notice(vx('mix.checkMute','靜音中，請確認後再開啟監聽。'));
        else if (resumed === 'cancelled') notice(vx('mix.checkMonitor','監聽設定已變更，請確認後再開啟。'));
        else if (currentRecovery.state !== 'ok' && currentRecovery.message !== prior.message)
          notice(currentRecovery.message,currentRecovery.state === 'failed');
        else if (resumed === 'phones' || resumed === 'mic') notice(vx('mix.connected','裝置已重新連接。'));
        else if (prior.state === 'waiting' && !prior.action && currentRecovery.state === 'ok') notice(vx('mix.obsBack','OBS 已重新連接。'));
        if (recovery.kind === 'mic' || resumed === 'mic') {
          armed = linked = false;
          state(resumed === 'mic' ? 'wait' : currentRecovery.state === 'failed' ? 'lost' : 'retry');
          sync();
          return;
        }
        const reader = b.readers.length === 1 && b.readers[0];
        linked = !!reader && (!!exclusive || reader.state !== 'no_backup') && !b.rateMismatch;
        armed = !disarmed && (b.armed || window.VocalPreflight.retainedSend(b));
        // The plugin keeps processing off screen, but viewers of this scene don't hear it.
        const statusKey = b.readers.length > 1 ? 'multipleSources' : !reader ? 'noObs' : b.rateMismatch ? 'mismatch' :
          away ? 'away' : reader.muteIntent ? 'muted' : ({
            idle:'backup', waiting_stable:'stable', waiting_quiet:'pause', processed:dry?'bypass':'active',
            locked_out:'locked', no_backup:exclusive ? (armed?'stable':'unsent') : 'noBackup'
          }[reader.state] || 'wait');
        // A muted source says nothing about the route, so keep the last answer.
        if (!reader?.muteIntent) onAir = reader?.state === 'processed';
        paintBacking();
        state(statusKey);
        if (statusKey === 'active') window.UsageFeatures?.report('vocal_obs');
        sync();
      }
    } catch (e) {
      if (epoch !== session) return;
      if (late && ++missed < 3) {
        if (missed === 1) notice(vx('mix.slow','人聲引擎回應較慢，混音維持不變，正在重試。'));
        return;
      }
      if (!temporary && e.code) recordFault(); // 沒有代碼的是上面已經記過的裝置中斷
      await stop(temporary ? '' : exclusive ? vx('mix.exclusiveStopped','獨佔監聽已停止，請重新確認原裝置後再開啟。') : e.message).catch(()=>{});
      notice(e.message,true);
      return;
    } finally {
      if (epoch === session && running) timer = setTimeout(() => poll(epoch,tick+1,missed),desk.open ? 125 : 1000);
    }
  }
  async function startShared(forTake = false) {
    try {
      if (!scanned) await refresh();
      if (!desk.open || !el('mic').value) throw Error(vx('mix.micRequired','請選擇麥克風。'));
      await call('select_devices',{input:el('mic').value});
      if (forTake) await call('bridge_disarm');
      await sendProfile(live);
      if (!forTake) await tune.arm();
      await call('start');
      recovery.reset();
      running = true;
      temporary = forTake;
      tune.setLive(!forTake);
      if (!forTake) { recordLaunch(); guideStart(false); }
      state(forTake ? 'previewing' : 'wait');
      notice(forTake ? vx('mix.autoStop','試聽結束後會自動停止引擎。') : vx('mix.started','已啟動，可先校準或使用耳機監聽。'));
      poll(++session);
    } catch (e) {
      if (!forTake) recordLaunch(e);
      await stop().catch(()=>{});
      if (!forTake) guideStart(false,e);
      throw e;
    }
  }
  el('start').onclick = () => run(async () => {
    if (!running) return startShared();
    await stop();
    notice(vx('mix.engineOff','引擎已停止。'));
  });
  el('arm').onclick = () => run(async () => {
    await call(armed ? 'bridge_disarm' : 'bridge_arm');
    armed = !armed;
    resetCalibration();
    notice(armed ? vx('mix.arm','引擎穩定滿 10 秒後，OBS 將在停頓時切換。') :
      exclusive ? vx('mix.disarm','已停止傳送混音，耳機仍在獨佔監聽。') : vx('mix.back','OBS 已要求切回備援。'));
  });
  el('dry').onclick = () => run(async () => {
    await call('set_bypass',{target:'chain',bypass:!dry});
    dry = !dry;
    notice(dry ? vx('mix.dryNotice','原音比較中，保留安全限幅。此操作會影響直播輸出。') : vx('mix.restore','已恢復效果。'));
  });
  el('mic').onchange = () => {
    // The gain belongs to one microphone. A system alias can point to another
    // one at any time, so it never inherits the previous calibration.
    const id = el('mic').value;
    if (id && id !== chosen.mic) {
      live={...live,gain:0};
      scenes.setGain(0);
      remember({mic:id==='default' || id==='communications' ? '' : id});
    }
    forgetDraft();
    resetCalibration();
    render();
    notice(el('mic').value ? vx('mix.offer','可直接錄一段試聽，或啟動引擎持續混音。') : vx('mix.first','請先選擇麥克風。'));
  };
  el('out').onchange = () => { remember({out:el('out').value}); sync(); };
  el('refresh').onclick = () => run(refresh);
  el('reset').onclick = () => run(() => choose(selected < 0 ? lib.create(current.id) : profiles[selected]));
  el('user').onchange = () => run(() => el('user').value === '' ? choose(lib.create(current.id),-1) :
    choose(profiles[+el('user').value],+el('user').value,{absolute:true}));
  function persist(next,index) {
    if (personalPresetsUnreadable) throw Error(personalPresetWarning());
    if (next.length > 80) throw Error(vx('mix.max','最多可儲存 80 組個人預設'));
    localStorage.setItem(storeKey,JSON.stringify(next));
    if (next.length===profiles.length-1 && songSource.startsWith('user:')) {
      // A pending song choice follows its profile, not a reused menu position.
      const survivor=next.indexOf(profiles[Number(songSource.slice(5))]);
      songSource=survivor<0?'':'user:'+survivor;
    }
    profiles.splice(0,profiles.length,...next);
    selected = index;
    render();
  }
  let editing = null;
  // Loading happens synchronously before this panel can accept user input.
  let personalPresetsUnreadable = false;
  const personalPresetWarning = () => vx('obs.profiles','無法完整讀取個人預設，為免覆蓋舊資料，本次不會寫入預設庫。可先匯出目前音色，再重新啟動聲嶼。');
  function paintEdit(mode) {
    const remove = mode==='remove';
    el('edit-title').textContent = remove ? vx('mix.delete','刪除「{name}」？',{name:editing.name}) :
      mode === 'save' ? vx('ui.savePreset','另存個人預設') : vx('mix.update','更新個人預設');
    el('ok').textContent = remove ? vx('ui.delete','刪除') : vx('ui.save','儲存');
  }
  function edit(mode) {
    const remove = mode==='remove';
    const dlg = el('edit');
    dlg.dataset.mode=mode;
    // A song may switch the tone while this dialog is open. Keep the preset and
    // the sound the user saw instead of reading the selection again on submit.
    const target = editing = profiles[selected];
    const shown = {current,draft,slot,scope:appliedScope}, tone = lib.clean(current);
    paintEdit(mode);
    const suffix=vx('mix.copy',' 副本');
    el('label').value = mode === 'save' && selected >= 0 ? current.name.slice(0,32-suffix.length)+suffix : selected>=0 ? current.name : lib.toneName(current);
    el('label').disabled = el('label').hidden = remove;
    dlg.returnValue = '';
    // Enter in the name field submits the first submit button. Only deletion defaults to Cancel.
    const cancel = dlg.querySelector('button[value="cancel"]');
    cancel.type = remove ? 'submit' : 'button';
    cancel.onclick = remove ? null : () => dlg.close('cancel');
    dlg.querySelector('form').onsubmit = event => {
      if (event.submitter?.value === 'cancel') return;
      event.preventDefault();
      dlg.close('ok');
      run(async () => {
        const next = profiles.slice();
        const at = mode==='save' ? next.length : next.indexOf(target);
        if (at < 0) throw Error(vx('scene.changed','音色已變更，請重新選擇。'));
        const moved = current!==shown.current || draft!==shown.draft || slot!==shown.slot || appliedScope!==shown.scope;
        const keep = profiles[selected];
        if (remove) {
          next.splice(at,1);
          persist(next,moved ? next.indexOf(keep) : -1);
          notice(vx('mix.deleted','已刪除，現在使用的音色暫時保留。'));
        } else {
          const item = lib.clean({...tone,name:el('label').value});
          if (next.some((p,j)=>j!==at && p.name===item.name)) throw Error(vx('mix.exists','已有同名預設，請使用其他名稱。'));
          next[at] = item;
          persist(next,moved ? next.indexOf(keep) : at);
          // Saving a library entry must not replace a tone that just went live.
          if (!moved) {
            current = lib.clean(item);
            if (draft) storeEdit(current);
            else {live=current;scenes.update(live,appliedScope);}
            render();
          }
          notice(vx('mix.saved','已儲存到此電腦。'));
        }
      });
    };
    dlg.showModal();
    if (!remove) el('label').select();
    else cancel.focus();
  }
  // Selecting an IME candidate must not also save the name, even if Enter stays down.
  el('label').onkeydown = event => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || event.repeat)) event.preventDefault();
  };
  for (const mode of ['save','update','remove']) el(mode).onclick = () => edit(mode);
  el('export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lib.encode(current)],{type:'application/json'}));
    a.download = 'elitesand-vocal-'+current.name.replace(/[\\/:*?"<>|]/g,'_')+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  el('import').onclick = () => el('file').click();
  el('file').onchange = () => run(async () => {
    const file = el('file').files[0];
    el('file').value = '';
    if (!file) return;
    if (file.size>16384) throw Error(vx('mix.large','檔案過大'));
    const item = lib.decode(await file.text());
    let name=item.name;
    for (let n=2; profiles.some(p=>p.name===name); n++) name=item.name.slice(0,27)+' '+n;
    persist([...profiles,{...item,name}],selected);
    notice(vx('mix.imported','已匯入「{name}」，請從個人預設選取。',{name}));
  });
  // The dry take and all its renders stay in the engine. Only parameter
  // changes travel over IPC. Never retune or restart a live output here.
  const auditionLabels=()=>({raw:vx('ui.dry','原音'),live:vx('ui.live','目前音色'),trial:vx('ui.trial','試調音色'),a:vx('ui.slotA','音色 A'),b:vx('ui.slotB','音色 B'),solo:vx('mix.solo','齒音頻段')});
  let previewSeconds=0;
  function syncTake() {
    const playing=playingTake(), recording=audition==='record';
    const locked=busy || !!sampling || !!recovery.kind;
    const ready=held && !recording;
    const loop=el('loop');
    el('ab').toggleAttribute('data-ready',ready);
    el('loop-label').hidden=!ready || !editableReplay;
    loop.disabled=locked || !editableReplay;
    for (const key of ['raw','live','trial','a','b']) {
      const b=el('play-'+key);
      b.disabled=locked || !ready || (!!playing && !editableReplay);
      b.setAttribute('aria-pressed',String(audition===key));
      if (key==='trial') b.hidden=!ready || (audition!=='trial' && scenes.sameTone(scenes.trialTone(),live));
      if (ready) b.title=key==='raw'?vx('mix.rawTitle','未套用音色的人聲'):lib.toneName(key==='live'?live:editingTone(key));
    }
    const action=el('take');
    action.disabled=busy || (!preview && (locked || dry));
    action.setAttribute('aria-pressed',String(!!preview));
    action.firstChild.nodeValue=recording?vx('mix.cancelRec','取消錄音'):playing?vx('mix.stopPlay','停止試聽'):ready?vx('mix.again','重錄 5 秒'):vx('ui.take','錄音試聽 5 秒');
    el('clear').hidden=!ready;
    el('clear').disabled=busy;
    const status=recording?vx('mix.recording','正在錄音 · {n} 秒',{n:previewSeconds}):
      playing?(vx('mix.playing','正在播放 · {name} · {n} 秒',{name:auditionLabels()[audition],n:previewSeconds})):
      ready?vx('mix.chooseTake','選擇音色回放，調整時只改試聽效果。'):
      dry?(draft?vx('mix.exitTrial','先結束試調，再按「恢復效果」即可錄音。'):vx('mix.dryFirst','請先按「恢復效果」，再錄音試聽。')):
      vx('mix.intro','錄一次乾聲，反覆比較同一句。');
    const note=el('take-note');
    if (note.textContent!==status) note.textContent=status;
    const hint=el('preview-note');
    const message=ready?(exclusive?vx('mix.exclusivePlay','只回放到獨佔耳機。'):vx('mix.capture','OBS 擷取桌面音訊時可能收到回放。'))+
      (editableReplay?'':vx('mix.upgrade','更新人聲引擎後可循環與切換。')):'';
    if (hint.textContent!==message) hint.textContent=message;
    hint.hidden=!message;
  }
  function showPreview(stage, seconds) {
    preview = stage === 'recording' || stage === 'playing';
    previewSeconds=Math.max(1,Math.min(5,Math.ceil(seconds)||5));
    el('audition').toggleAttribute('data-active',preview);
    if (preview) syncTake();
    else cancelUpdate();
  }
  function cancelUpdate() {
    clearTimeout(updateTimer);
    updateTimer=null;
    queuedUpdate=null;
    renderPending=false;
  }
  function soundArgs(which,profile) {
    if (which==='raw') return {gain:0};
    const p=profile || (which==='live'?live:which==='solo'?current:editingTone(which));
    const preset=lib.chain(p);
    if (which==='solo') {
      const de=preset.chain.find(e=>e.type==='deesser');
      preset.chain=[{...de,enabled:true,listen:true},preset.chain.at(-1)];
    }
    return {preset,gain:p.gain};
  }
  // Keep one render in flight plus the latest drag value. Cancelling a slow
  // render for every pointer event would defer all feedback until mouse-up.
  // The regular status poll releases the next value after the crossfade.
  function queueAudition(p,which=slot) {
    if (!editableReplay || !playingTake() || !desk.open) return;
    queuedUpdate={which,p:lib.clean(p)};
    if (!renderPending && !updateTimer) updateTimer=setTimeout(flushAudition,16);
  }
  async function flushAudition() {
    const next=queuedUpdate;
    cancelUpdate();
    if (!next || !playingTake() || !desk.open) return;
    const id=++take;
    renderPending=true;
    try {
      await call('update_preview',soundArgs(next.which,next.p));
      if (id!==take || !playingTake()) return;
      audition=next.which;
      syncTake();
    } catch (err) {
      if (id===take && err.code!=='invalid_state') notice(vx('mix.failed','試聽更新失敗。')+err.message,true);
    }
  }
  async function clearTake() {
    ++take;
    const hadAudio=held || !!audition;
    forgetDraft();
    showPreview('idle',0);
    try {
      if (temporary) await stop();
      else if (hadAudio && running) await call('clear_preview');
      if (hadAudio) notice(vx('mix.clearedTake','錄音已清除。'));
    } finally {render();}
  }
  async function stopHeldReplay() {
    const id = ++take;
    cancelUpdate();
    // Keep the Stop action until this take's IPC acknowledges or the normal
    // status poll confirms the replay ended. Never retry a failed stop here.
    let failure;
    try { await call('stop_preview'); }
    catch (err) { failure = err; }
    if (id !== take || !desk.open || !playingTake()) return;
    if (failure) throw failure;
    audition = '';
    showPreview('idle', 0);
    notice(vx('mix.stoppedTake','已停止回放，可繼續比較音色。'));
  }
  async function recordTake() {
    if (playingTake()) return stopHeldReplay();
    if (audition) return endPreview();
    if (!el('mic').value) {
      notice(vx('mix.first','請先選擇麥克風。'));
      return el('mic').focus();
    }
    const panel=takePanel, currentPanel=()=>panel===takePanel && desk.open;
    if (held) {
      const previous=draft, activeSlot=slot, trial=scenes.trialTone();
      await clearTake();
      if (!currentPanel()) return;
      scenes.resetTrial(trial);
      draft=previous;
      switchSlot(activeSlot);
    }
    const id=++take;
    try {
      if (!running) await startShared(true);
      if (id!==take || !currentPanel()) return clearTake();
      const status=await call('status');
      if (id!==take || !currentPanel()) return clearTake();
      if (typeof status.previewTake!=='boolean') throw Error(vx('mix.updateEngine','請更新人聲引擎後再錄音。'));
      editableReplay=typeof status.previewLoop==='boolean';
      let failed;
      try { await call('start_preview',{retain:true}); } catch (err) { failed=err; }
      if (id!==take || !currentPanel()) {
        await call('clear_preview').catch(()=>{});
        return clearTake();
      }
      if (failed) throw failed;
      audition='record';
      showPreview('recording',5);
      notice(vx('mix.phrase','請唱一句，錄完後自行選擇試聽音色。'));
    } catch(e) {
      if (temporary) await stop().catch(()=>{});
      throw e;
    }
  }
  async function replay(which) {
    if (!held || !draft || !desk.open) return;
    cancelUpdate();
    const args=soundArgs(which);
    if (editableReplay) args.loop=el('loop').checked;
    const id=++take;
    if (playingTake()) {
      if (!editableReplay) return;
      await call('update_preview',args);
    } else {
      if (!listening && !exclusive) {
        args.output=el('preview-out').value;
        if (!args.output) throw Error(vx('mix.selectOut','請選擇試聽輸出裝置。'));
      }
      await call('replay_preview',args);
    }
    if (id!==take || !desk.open) return call('clear_preview');
    const switching=!!playingTake();
    audition=which;
    renderPending=editableReplay;
    // Only an explicit A/B selection should edit a saved slot. Switching to
    // the raw or live reference must not leave the previous slot armed.
    if (which!=='solo') switchSlot(which==='a'||which==='b'?which:'trial');
    showPreview('playing',switching?previewSeconds:5);
    notice(vx('mix.listening','試聽中 · {name}，直播音色不變。',{name:auditionLabels()[which]}));
  }
  function endPreview() {
    if (audition==='record') return clearTake().then(()=>notice(vx('mix.cancelled','已取消錄音。')));
    ++take;
    audition='';
    showPreview('idle',0);
    return call('stop_preview').then(()=>notice(vx('mix.stoppedTake','已停止回放，可繼續比較音色。')));
  }
  el('take').onclick=()=>run(recordTake);
  el('clear').onclick=()=>run(async () => {
    if (!desk.open || !held || !running || temporary || exclusive) return clearTake();
    // The shared engine can keep playing after a rejected clear. Leave this take
    // controllable until its clear is acknowledged; close/re-record keep their own cleanup.
    const id=++take;
    cancelUpdate();
    let failure;
    try { await call('clear_preview'); }
    catch (err) { failure=err; }
    if (id!==take || !desk.open || !running || !held) return;
    if (failure) throw failure;
    forgetDraft();
    showPreview('idle',0);
    render();
    notice(vx('mix.clearedTake','錄音已清除。'));
  });
  for (const k of ['raw','live','trial','a','b']) el('play-'+k).onclick=()=>run(()=>replay(k));
  el('loop').onchange=()=>run(async()=>{
    if (!playingTake() || !editableReplay) return;
    const loop=el('loop').checked;
    try { await call('update_preview',{loop}); }
    catch (err) {
      if (err.code==='invalid_state') return;
      el('loop').checked=!loop;
      throw err;
    }
    notice(loop?vx('mix.looping','循環播放中，按「停止試聽」即可停止。'):vx('mix.last','播完這一輪後停止。'));
  });

  const preflight = window.VocalPreflight.create();
  let healthAt = -Infinity, healthSession, healthPending = false;
  let input = {session:null,peak:-Infinity,heard:false,since:0};
  function collectLevels(m) {
    preflight.levels(session,m);
    if (input.session !== session) input = {session,heard:false,since:performance.now()};
    input.peak = m.muted || !Number.isFinite(m.inputPeakDb) ? -Infinity : m.inputPeakDb;
    if (input.peak > -55) input.heard = true;
  }
  function collectStability(status,bridge) {
    const key = session;
    preflight.sample(key,status,bridge,status.exclusive?.active ? window.AppShared?.isPlaying?.() : undefined,
      exclusive?.skipped);
    if (healthPending || (healthSession === key && performance.now()-healthAt < 2500)) return;
    healthPending = true;
    healthAt = performance.now();
    healthSession = key;
    call('health').then(h => {
      if (key === session) preflight.updateHealth(key,h,status.generation);
    }).catch(()=>{}).finally(()=>{ healthPending = false; });
  }
  let guideChannel = '';
  const guide = el('guide');
  // Session-only intent. A tutorial selection is never an engine command.
  let preferredGuide, configuredGuide;
  function guideRecovery(info) { return preflight.recoveryView(session,info); }
  function guideStart(mode,error) {
    const mic = el('mic').value;
    preferredGuide = {mic,mode};
    if (error?.scanFailure) return; // A failed scan is not a microphone start failure.
    startError = error ? {mic,get message() { return (mode ? vx('obs.exclusiveFailed', '獨佔啟動失敗') : vx('obs.failedStart', '啟動失敗'))+' · '+
      (error.message || vx('obs.permissions', '請確認裝置與麥克風權限。')); }} : null;
  }
  el('mic').addEventListener('change',() => { startError = null; });
  function guideMode(isExclusive) {
    el('guide-exclusive').setAttribute('aria-pressed',String(isExclusive));
    el('guide-shared').setAttribute('aria-pressed',String(!isExclusive));
    el('guide-route').textContent = isExclusive
      ? vx('obs.guideExclusive', '歌聲和伴奏一起送出。備援要用另一支麥克風；設好後，到「耳機監聽」開啟獨佔。')
      : vx('obs.guideShared', '聲嶼只送歌聲，伴奏照你原本的方式收。原本的麥克風留著當備援。');
    el('backup-title').textContent = isExclusive ? vx('obs.releaseMic', '釋放主麥克風，另選備援') : vx('obs.useOriginal', '用原本的 OBS 麥克風備援');
    el('backup-how').textContent = isExclusive
      ? vx('obs.backupExclusive', '先讓 OBS 釋放主麥克風，靜音仍會占用裝置。全域麥克風可在「設定 → 音訊」停用。有第二支麥克風，請用「來源 → ＋ → 音訊輸入擷取」加入並解除靜音，再到「聲嶼人聲 → 屬性 → 備援麥克風」選它。')
      : vx('obs.backupShared', '在「備援麥克風」選原本的麥克風來源，保留濾鏡並解除靜音。若清單裡沒有，先在「來源 → ＋ → 音訊輸入擷取」加入麥克風，再回到「聲嶼人聲 → 屬性」選它。');
    el('backup-alert').textContent = isExclusive
      ? vx('obs.alertExclusive', '第二支麥克風只能接替人聲。未設備援時，引擎中斷會讓人聲和伴奏都無聲。')
      : vx('obs.alertShared', '聲嶼中斷時會自動切回原麥克風。待命時請勿手動勾回麥克風音軌，以免人聲重複。');
    el('arm-how').textContent = isExclusive
      ? vx('obs.armExclusive', '先停止一般引擎、關閉雙路輸出。選好麥克風和耳機，確認「獨佔低延遲監聽」後按「送混音到 OBS」。')
      : vx('obs.armShared', '選好麥克風，按「啟動引擎」。確認已連上 OBS 並設好備援後，按「送到 OBS」。');
    el('music-how').textContent = isExclusive
      ? vx('obs.musicExclusive', '這一路已含伴奏，不必再擷取聲嶼的音樂。其他程式在這副耳機上會暫時無聲。')
      : vx('obs.musicShared', '伴奏可用「來源 → ＋ → 應用程式音訊擷取」選聲嶼，或沿用桌面音訊，兩者擇一。直播前請確認沒有重複收到耳機監聽。');
    el('backup-check').textContent = isExclusive
      ? vx('obs.testExclusive', '有第二支麥克風時，按「停止傳送」測備援。未設備援時，停止傳送會讓這一路無聲。')
      : vx('obs.testShared', '直播前按「切回備援」，確認原本的麥克風接手，再按「送到 OBS」。切換前請等待引擎穩定並短暫停頓。');
  }
  const wireNotes = {
    get restored() { return vx('obs.wiringRestored', '接線已還原，原有來源已保留。'); },
    get no_restore() { return vx('obs.noRestore', '這個場景沒有可還原的接線紀錄。'); },
    get outdated() { return vx('obs.update', '請先關閉 OBS，再安裝新版外掛。'); },
    get offline() { return vx('obs.launch', '請開啟已安裝外掛的 OBS，再讀取場景。'); },
    get multiple() { return vx('obs.closeOthers', '開啟了多個支援接線的 OBS，請只保留一個再試。'); },
    get live() { return vx('obs.notChanged', '已取消，OBS 沒有變更。'); },
    get need_mic() { return vx('obs.addMic', '請在 OBS「來源 → ＋ → 音訊輸入擷取」加入這支麥克風並解除靜音，再按一次「設定來源與備援」。'); },
    get no_scene() { return vx('obs.pickScene', '請先在 OBS 選好直播場景。'); },
    get changed() { return vx('obs.recheck', '請按「重新檢查」確認新場景。'); },
    get occupied() { return vx('obs.occupied', 'OBS 正占用主麥克風，獨佔模式需先釋放它。靜音無法釋放裝置。'); },
    get other_mic() { return vx('obs.otherMic', 'OBS 正在使用另一支麥克風。請核對選擇，以免重複收音。'); },
    get check_mic() { return vx('obs.sameMic', '已有同裝置來源。請確認它只有一個、正在收音、未靜音且未開 OBS 監聽。'); },
    get conflict() { return vx('obs.wireConflict', '已有其他人聲接線，已保留原設定。請展開手動接線說明。'); },
    get device() { return vx('obs.micNotFound', '找不到麥克風。請關閉檢查視窗，重新整理裝置。'); },
    get uncertain() { return vx('obs.uncertain', 'OBS 沒有回覆。請重新讀取場景並核對來源。'); },
    get solo() { return vx('obs.soloSetup', '已設定人聲，不使用備援。引擎中斷時會無聲。'); },
    get busy() { return vx('obs.retryLater', '正在讀取 OBS，請稍後再試。'); },
    get created() { return vx('obs.created', '已新增專用備援麥克風並接好人聲，備援不會單獨輸出。'); },
    get linked() { return vx('obs.linked', '已接好人聲，沿用 OBS 原有的麥克風和濾鏡。'); },
    get already() { return vx('obs.already', '來源和備援已設定，無需重複新增。'); }
  };
  let target, pinned, guideTimer, note, startError;
  let wiring = false, installed = false, probing = false;
  const spare = el('spare');
  const exclusiveGuide = () => el('guide-exclusive').getAttribute('aria-pressed') === 'true';
  // The check and its action must describe the same route even if the user
  // opens the other wiring tutorial or refreshes the current OBS scene.
  function checkExclusive() {
    if (running) return !!exclusive;
    if (configuredGuide && configuredGuide.mic===el('mic').value &&
        (!target?.target || configuredGuide.target===target.target)) return configuredGuide.mode;
    return exclusiveGuide();
  }
  function paintChecks() {
    const mic = el('mic').value, recovery = recoveryStatus();
    const scanFailure = !running && deviceScanError;
    const startFailure = !running && startError?.mic === mic ? startError.message : '';
    const failure = scanFailure ? scanFailureText(scanFailure) : startFailure;
    const checkMode=checkExclusive();
    const report = preflight.snapshot({key:session,active:running && !temporary,mic,obs:target,
      exclusive:checkMode,
      dry,armed,recovery,startError:failure});
    el('signal-engine').textContent = running && temporary ? vx('obs.preview', '試聽中 · 未傳送') : report.signal.engine;
    el('signal-plugin').textContent = report.signal.plugin;
    const summary = el('check-summary');
    if (summary.textContent !== report.summary) summary.textContent = report.summary;
    summary.toggleAttribute('data-alert',!!report.issues);
    for (const [id,row] of Object.entries(report.rows)) {
      const node = el('check-'+id);
      node.dataset.state = row.state;
      node.dataset.label = {ok:vx('obs.ok', '正常'),warn:vx('obs.warn', '注意'),wait:vx('obs.wait', '待測')}[row.state];
      node.textContent = row.text;
    }
    const start = el('check-start'), retry = el('check-retry'), go = el('check-go');
    start.hidden = running || !mic || checkMode || !!recovery.action;
    start.textContent = startFailure ? vx('obs.retryMic', '重試麥克風') : vx('obs.start', '啟動引擎檢查收音');
    start.disabled = busy || wiring || installing;
    go.hidden = running || !!recovery.action || scanFailure?.code === 'unsupported' || (!!mic && !checkMode && !failure);
    go.disabled = start.disabled;
    go.textContent = scanFailure ? vx('obs.rescanDevices','前往重新掃描')
      : mic && checkMode ? vx('obs.goMonitor', '前往耳機監聽') : vx('obs.selectMic', '選擇麥克風');
    retry.hidden = !recovery.action;
    retry.textContent = recovery.action || '';
    retry.disabled = busy || wiring;
    el('check-actions').hidden = start.hidden && retry.hidden && go.hidden;
    const c = report.counts;
    el('stats').hidden = !c;
    if (c) {
      el('stats-audio').textContent = vx('obs.audioStats', '引擎缺樣或溢位 {audio} · 監聽異常 {monitor} · OBS 缺樣 {obs} · 備援缺樣 {backup} · 備援切換 {swaps}', c);
      el('stats-music').textContent = vx('obs.musicStats', 'OBS 中斷 {recovery} · 引擎重啟 {restarts} · 檢查中斷 {gaps}', c)+
        (exclusive && report.musicCorrection != null ? ' · ' + vx('obs.correction', '伴奏校正 {value} ppm', {value:report.musicCorrection})
          : report.drift == null ? '' : ' · ' + vx('obs.drift', '時鐘偏差 {value} ppm', {value:report.drift}))+
        (exclusive ? ' · ' + vx('obs.buffers', '伴奏重緩衝 {rebuffers} · 裁切 {trims}', c) : '')+
        (c.skipped ? ' · ' + vx('obs.skipped', '忙碌略過 {skipped} 包伴奏', c) : '');
    }
    return report;
  }
  function canSetUp(info) {
    // An unbound manual source may accept a new backup. A previous automatic
    // setup must first be undone, so its original receipt isn't overwritten.
    return info?.code === 'ready' && (info.bridge === 'missing' ||
      (info.bridge === 'ok' && info.backup === 'none' && !info.canRestore));
  }
  // ---- More than one scene ----
  // One vocal source shown in several scenes keeps playing across a scene change.
  // Nothing is added until the main button is pressed.
  let sceneRows = [], sceneNote = '', sceneIssue = '', listing = false;
  const scenePicks = new Map();
  const lacksHere = info => info?.code === 'ready' && !!info.multi && info.bridge === 'inactive' && info.here === 'off';
  const ticked = row => scenePicks.get(row.id) ?? row.voice;
  const picks = () => sceneRows.filter(row => !row.current && row.state === 'off' && ticked(row)).map(row => row.id).slice(0,199);
  const canAddScenes = info => info?.code === 'ready' && !!info.multi && ['ok','inactive'].includes(info.bridge) &&
    !canSetUp(info) && (lacksHere(info) || sceneRows.some(row => !row.current && row.state === 'off'));
  async function loadScenes(read) {
    if (listing) return;
    listing = true;
    let reply;
    try { reply = await call('list_obs_scenes'); } catch { reply = {}; }
    listing = false;
    if (read !== guideRead || reply.code !== 'ready' || reply.target !== target?.target) return;
    sceneRows = [...reply.scenes].sort((a,b) => b.current-a.current);
    renderSetup();
  }
  function paintScenes() {
    const box = el('scenes'), body = el('scenes-list');
    const shown = sceneRows.length > 1 && (canSetUp(target) || canAddScenes(target));
    if (!steps.on) box.hidden = !shown;
    if (!shown) return;
    const said = row => row.current ? vx('scenes.current','目前場景') : row.state === 'on' ? vx('scenes.on','已加入')
      : row.state === 'hidden' ? vx('scenes.hidden','在 OBS 裡被關掉') : row.voice ? vx('scenes.voice','有麥克風') : '';
    const key = JSON.stringify(sceneRows.map(row => [row.id,row.name,row.state,said(row)]));
    if (body.dataset.key !== key) {
      body.dataset.key = key;
      body.replaceChildren(...sceneRows.map(row => {
        const label = document.createElement('label'), box = document.createElement('input');
        const name = document.createElement('span'), info = document.createElement('small');
        box.type = 'checkbox';
        box.onchange = () => { scenePicks.set(row.id,box.checked); renderSetup(); };
        name.textContent = row.name;
        info.textContent = said(row);
        label.append(box,name,info);
        return label;
      }));
    }
    sceneRows.forEach((row,i) => {
      const box = body.children[i].firstChild;
      box.checked = row.state === 'on' || (row.state === 'off' && (row.current || ticked(row)));
      box.disabled = wiring || row.current || row.state !== 'off';
    });
  }
  async function addTo(scene,scenes,consent = {}) {
    const send = async () => {
      try { return await call('add_obs_scenes',{target:scene,scenes,...consent}); }
      catch { return {code:'uncertain'}; }
    };
    let reply = await send();
    if (reply.code === 'live' && await askLive(reply,false)) {
      consent.allowLive = true;
      reply = await send();
    }
    return reply;
  }
  // Only what still needs the user: scenes that were skipped, or a failure.
  function sceneTrouble(reply) {
    if (reply.code !== 'added') return reply.code === 'live' ? wireNotes.live : vx('scenes.failed','場景沒有加成功，請再試一次。');
    const {skipped} = reply;
    // Pressing again would only skip them again.
    for (const row of sceneRows) if (skipped.includes(row.name)) scenePicks.set(row.id,false);
    return skipped.length ? vx('scenes.skipped','沒有加到「{scenes}」，因為那裡已有別的收音，或聲嶼人聲被關掉了。',{scenes:skipped.join(vx('scenes.sep','」、「'))}) : '';
  }
  const addedText = reply => [reply.added ? vx('scenes.added','已加到 {n} 個場景。',{n:reply.added}) : '',sceneTrouble(reply)].filter(Boolean).join(' ');
  async function addScenes(event) {
    if (!event.isTrusted || !guide.open || wiring || installing || busy || !canAddScenes(target)) return;
    const current = lacksHere(target) ? sceneRows.filter(row => row.current).map(row => row.id) : [];
    const scenes = [...current,...picks()], scene = target.target;
    if (!scenes.length) return;
    const read = ++guideRead;
    probing = false;
    wiring = true;
    renderSetup();
    const reply = await addTo(scene,scenes);
    wiring = false;
    if (read !== guideRead) return probeScene();
    target = null;
    await probeScene();
    if (read !== guideRead) return;
    note = '';
    sceneNote = addedText(reply);
    sceneIssue = sceneTrouble(reply);
    renderSetup();
  }
  // The mixer names the scene that lacks the vocal and offers the one fix.
  function noteScene(info) {
    // An older plugin can't tell missing from hidden, but it does know the voice is off.
    const next = info?.code === 'ready' && info.bridge === 'inactive' && info.here !== 'on' ? info : null;
    const same = next?.target === away?.target && next?.here === away?.here;
    away = next;
    if (away && el('notice').textContent === vx('next.live','觀眾現在聽到的是混音。')) notice('');
    if (!same) paintNext();
  }
  async function watchScene() {
    if (!running || !linked) away = null;
    // Also with the mixer closed: its button in the panel carries the same status.
    if (guide.open || wiring || !running || temporary || !linked) return;
    const mine = session;
    let info;
    try { info = await call('check_obs_scene'); } catch { return; }
    if (mine === session && !guide.open && !wiring && info.code !== 'busy') noteScene(info);
  }
  setInterval(() => void watchScene(),2000);
  async function addHere(event) {
    const info = away;
    if (!event.isTrusted || wiring || busy || !lacksHere(info)) return;
    wiring = true;
    paintNext();
    let reply;
    try {
      const list = await call('list_obs_scenes');
      const row = list.code === 'ready' && list.target === info.target && list.scenes.find(item => item.current);
      reply = row ? await addTo(info.target,[row.id]) : {code:'changed'};
    } catch { reply = {code:'uncertain'}; }
    wiring = false;
    notice(reply.code === 'changed' ? vx('scenes.moved','OBS 換了場景，請再按一次。') : addedText(reply),reply.code !== 'added' || !!reply.skipped.length);
    paintNext();
    await watchScene();
  }
  function renderSetup() {
    const {stopping} = paintChecks();
    const mode = exclusiveGuide(), mic = el('mic'), ready = target?.code === 'ready';
    const solo = mode && spare.value === 'none';
    const done = ['created','linked','already','solo','restored','live'].includes(note);
    const show = ready || installed || ['live','multiple','changed'].includes(target?.code);
    el('wiring').hidden = !show;
    // A responding OBS may still use a previous compatible plugin. Keep
    // confirmed disk mismatches and failed installs visible without exposing
    // the installer in any scene state where it was previously hidden.
    const hideInstaller = ready || target?.code === 'unsupported' || (show && !installed);
    const installNotice = ['different','obs_open','verify_failed','install_failed'].includes(pluginKey);
    el('plugin-row').hidden = target?.code === 'unsupported' || (hideInstaller && !installNotice);
    el('install-obs').disabled = !target || probing || installing || wiring;
    el('install-obs').hidden = hideInstaller || ['installed','missing','unavailable','checking','outdated','busy'].includes(pluginKey);
    el('guide-exclusive').disabled = el('guide-shared').disabled = wiring;
    el('recheck').disabled = wiring || installing;
    el('scene').textContent = ready ? vx('obs.scene', 'OBS 場景「{scene}」', {scene:target.scene}) : vx('obs.sources', 'OBS 來源與備援');
    const undo = el('restore'), explain = el('restore-note');
    undo.hidden = !ready || !target.canRestore;
    undo.disabled = wiring || armed || stopping || busy || installing;
    explain.hidden = undo.hidden;
    explain.toggleAttribute('data-alert',armed);
    explain.textContent = armed ? vx('obs.disarm', '請先回混音台按「{button}」，再還原接線。', {button:el('arm').textContent})
      : stopping ? vx('obs.waitRestore', '外掛正在切換，完成後即可還原。')
      : vx('obs.remove', '從所有場景移除聲嶼加的來源，保留你原有的來源並還原音軌。');
    paintScenes();
    if (!show) return;
    const btn = el('wire');
    const writable = canSetUp(target), adding = canAddScenes(target), here = lacksHere(target);
    const connected = ready && !writable;
    const hint = !mic.value ? vx('obs.chooseMain', '請先關閉檢查視窗，選擇主麥克風。')
      : running && !!exclusive !== mode ? vx('obs.activeMode', '請切回使用中的監聽模式，或先停止引擎。')
      : mode && !spare.value ? vx('obs.chooseBackup', '請選擇第二支麥克風，或明確選擇不使用備援。') : '';
    spare.hidden = !writable || !mode || !mic.value;
    spare.disabled = wiring;
    btn.disabled = wiring || busy || (adding ? !here && !picks().length : !!hint || (solo && target?.bridge === 'ok'));
    btn.hidden = !writable && !adding;
    el('wire-label').textContent = wiring ? vx('obs.setting', '設定中…')
      : adding ? here && !picks().length ? vx('scenes.addHere','加到這個場景') : vx('scenes.add','加到勾選的場景') : solo ? vx('obs.voiceOnly', '只設定人聲')
      : target?.bridge === 'ok' ? vx('obs.setupBackup', '設定備援') : vx('obs.setup', '設定來源與備援');
    const name = Array.from(mic.options).find(opt => opt.value && opt.value.toLowerCase() === target?.backupDevice?.toLowerCase());
    const label = connected ? name?.textContent : !mode && writable && mic.value ? mic.selectedOptions[0]?.textContent : '';
    el('target').textContent = label ? (connected ? vx('obs.current', '目前備援') + ' · ' : vx('obs.planned', '預定備援') + ' · ')+label : '';
    const message = el('wire-note');
    message.toggleAttribute('data-alert',(!!note && !done) || (here && !note));
    message.textContent = [wiring ? vx('obs.checking', '正在核對 OBS 場景…')
      : !ready ? wireNotes[target?.code] || wireNotes.offline      : note ? wireNotes[note] || vx('obs.incomplete', '設定未完成，請確認 OBS 外掛與來源。')
      : here ? window.VocalSetup.absent(target).text
      : connected ? (undo.hidden ? vx('obs.keep', '已有接線，保留目前設定。') : '') : hint ||
        (target.live ? vx('obs.liveHint', 'OBS 正在{outputs}，變更前會再確認一次。', {outputs:outputNames(target.outputs)})
          : solo ? vx('obs.only', '只建立人聲來源，不會自動切回麥克風。') : vx('obs.selected', '會啟用選定的麥克風收音，沿用 OBS 現有的來源。')),
      wiring ? '' : sceneNote].filter(Boolean).join(' ');
  }
  // The dialog follows levels, never a different write target. A scene or PID
  // change requires an explicit refresh before setup or undo becomes available.
  async function probeScene() {
    if (!guide.open || installing || wiring || probing) return;
    const read = guideRead;
    probing = true;
    el('install-obs').disabled = true;
    let info;
    try { info = await call('check_obs_scene'); }
    catch (e) { info = {code:e.code === 'unsupported' ? 'unsupported' : 'offline'}; }
    if (read !== guideRead) return;
    probing = false;
    if (info.code === 'ready') {
      if (!pinned) pinned = info.target;
      if (pinned !== info.target) info = {code:'changed'};
    }
    if (info.code !== 'ready' || target?.bridge !== info.bridge) note = sceneNote = sceneIssue = '';
    target = info;
    noteScene(info);
    if (running && !temporary) preflight.updateRoute(session,info);
    renderSetup();
    if (info.multi && ['missing','ok','inactive'].includes(info.bridge)) void loadScenes(read);
  }
  function resetRead() {
    ++guideRead;
    probing = false;
    target = null;
    note = sceneNote = sceneIssue = pinned = '';
    sceneRows = [];
  }
  guide.onclose = () => {
    if (guide.open) return; // A queued close event can follow a quick reopen.
    ++guideView;
    clearInterval(guideTimer);
    resetRead();
  };
  el('recheck').onclick = () => {
    if (wiring || installing) return;
    resetRead();
    renderSetup();
    void probeScene();
  };
  el('check-start').onclick = async event => {
    if (!event.isTrusted || running || busy || wiring || installing || checkExclusive() || !guide.open) return;
    await run(() => startShared());
    if (guide.open) renderSetup();
  };
  el('check-go').onclick = () => {
    if (!running && deviceScanError) {
      if (deviceScanError.code === 'unsupported') return;
      guide.close();
      el('refresh').focus();
      el('refresh').scrollIntoView({block:'center'});
      return; // Leave retry explicit, using the existing scan button.
    }
    const monitor = el('mic').value && checkExclusive();
    guide.close();
    if (monitor) el('monitor').open = true;
    const control = !monitor ? el('mic') : el('exclusive').disabled ? el('out') : el('exclusive');
    control.focus();
    control.scrollIntoView({block:'center'});
  };
  el('check-retry').onclick = async event => {
    if (!event.isTrusted || !guide.open || wiring || busy) return;
    await retryRecovery(el('check-retry').textContent);
    if (guide.open) renderSetup();
  };
  spare.onchange = () => { note = ''; renderSetup(); };
  function outputNames(list = []) {
    const names = {stream:vx('obs.streaming','直播'),record:vx('obs.recording','錄影'),
      replay:vx('obs.replay','使用重播緩衝'),virtualcam:vx('obs.virtualcam','使用虛擬攝影機')};
    return list.map(kind => names[kind]).filter(Boolean).join(vx('obs.listSep','、')) || vx('obs.output','輸出');
  }
  // Resolves true only for the affirmative button. Esc and Cancel leave OBS alone.
  function ask(title,text,no,yes) {
    const box = el('ask');
    el('ask-title').textContent = title;
    el('ask-note').textContent = text;
    el('ask-no').textContent = no;
    el('ask-yes').textContent = yes;
    box.returnValue = '';
    box.showModal();
    return new Promise(resolve => { box.onclose = () => resolve(box.returnValue === 'yes'); });
  }
  const askLive = ({outputs,silent},restore) => ask(
    vx('obs.liveTitle','OBS 正在{outputs}，確定要變更嗎？',{outputs:outputNames(outputs)}),
    silent ? vx('obs.liveSilent','聲嶼加的麥克風也會一起移除。OBS 沒有其他麥克風的話，直播會沒有人聲。')
      : restore ? vx('obs.liveRestore','會移除聲嶼加的來源並還原麥克風音軌，人聲可能短暫中斷。')
      : vx('obs.liveSetup','會在目前場景加入來源並切換麥克風音軌，人聲可能短暫中斷。'),
    vx('ui.cancel','取消'), vx('obs.liveYes','確定變更'));
  const askMic = mic => ask(
    vx('obs.micTitle','OBS 裡沒有可用的備援麥克風'),
    vx('obs.micText','聲嶼中斷時，要靠備援麥克風接手人聲。你可以自己在 OBS 加入「{mic}」，或由聲嶼幫你加。',{mic}),
    vx('obs.micSelf','我自己加'), vx('obs.micAdd','由聲嶼新增'));
  async function changeScene(event,restore) {
    if (!event.isTrusted || !guide.open || wiring || installing || busy || target?.code !== 'ready') return;
    const input = el('mic').value, mode = exclusiveGuide();
    if (restore ? !target.canRestore || armed : !canSetUp(target) || !input ||
        (running && !!exclusive !== mode) || (mode && !spare.value)) return;
    const backup = !mode ? input : spare.value === 'none' ? '' : spare.value;
    const more = restore || !target.multi ? [] : picks();
    const read = ++guideRead;
    probing = false;
    wiring = true;
    renderSetup();
    const scene = target.target;
    const micName = [...el('mic').options].find(opt => opt.value === backup)?.textContent || '';
    const send = async consent => {
      const finishRestore = restore ? preflight.beginRestore(session,scene) : null;
      let reply;
      try {
        reply = restore ? await call('restore_obs_scene',{target:scene,...consent})
          : await call('setup_obs_scene',{input,backup,exclusive:mode,target:scene,...consent});
      } catch { reply = {code:'uncertain'}; }
      finishRestore?.(reply.code === 'restored');
      return reply;
    };
    // OBS writes nothing until each question it raises has been answered here.
    const consent = {};
    let reply = await send(consent);
    if (reply.code === 'need_mic' && await askMic(micName)) {
      consent.createMic = true;
      reply = await send(consent);
    }
    if (reply.code === 'live' && await askLive(reply,restore)) {
      consent.allowLive = true;
      reply = await send(consent);
    }
    const {code} = reply;
    let extra = '', trouble = '';
    if (code === 'restored') {
      configuredGuide = null;
      notice(vx('obs.undoDone', '已還原 OBS 接線，原有來源已保留。'));
    }
    if (['linked','created','already','solo'].includes(code)) {
      preferredGuide = configuredGuide = {mic:input,mode,target:scene};
      // The scenes ticked above belong to the same decision.
      if (more.length) {
        const added = await addTo(scene,more,consent);
        extra = addedText(added);
        trouble = sceneTrouble(added);
      }
    }
    wiring = false;
    if (read !== guideRead) return probeScene();
    target = null;
    await probeScene();
    if (read !== guideRead) return;
    note = code;
    sceneNote = extra;
    sceneIssue = trouble;
    renderSetup();
  }
  el('wire').onclick = event => canSetUp(target) ? changeScene(event,false) : addScenes(event);
  el('restore').onclick = event => changeScene(event,true);
  const pluginNotes = {
    get absent() { return vx('obs.absent', '先關閉 OBS。適用 Windows 標準安裝版。'); },
    get different() { return vx('obs.different', 'OBS 外掛不是最新版（檢查的是 Windows 標準安裝位置）。請下播後完全關閉 OBS，再重新安裝；舊版會先備份。可攜版 OBS 請看下方「進階」的手動安裝。'); },
    get installed() { return vx('obs.installed', '已安裝聲嶼人聲外掛。'); },
    get installing() { return vx('obs.installing', '正在安裝並核對外掛檔案…'); },
    get busy() { return vx('obs.installBusy', '正在安裝，請稍後重新開啟教學確認。'); },
    get outdated() { return vx('obs.restart', '請完整退出並重新開啟聲嶼，或使用下方的手動安裝。'); },
    get obs_open() { return vx('obs.obsOpen', '結束直播及錄影後，請完全關閉 OBS（包含系統匣），再按一次安裝。'); },
    get missing() { return vx('obs.missing', '此版本未附安裝檔，請使用含聲嶼人聲外掛的 Windows 版。'); },
    get unavailable() { return vx('obs.unavailable', '沒有外掛資料夾的存取權限，請改用下方的手動安裝。'); },
    get verify_failed() { return vx('obs.verifyFailed', '外掛檔案核對失敗。請結束直播及錄影、完全關閉 OBS 後再重新安裝。'); },
    get install_failed() { return vx('obs.installFailed', '無法完成安裝。請結束直播及錄影、完全關閉 OBS 後，改用下方的手動安裝。'); }
  };
  let installing = false, guideRead = 0, guideView = 0, pluginKey;
  function pluginStatus(key) {
    pluginKey = key;
    installed = key === 'installed';
    renderSetup();
    el('install-label').textContent = key === 'installing' ? vx('obs.installWorking', '安裝中…')
      : key === 'different' ? vx('obs.reinstall', '重新安裝外掛') : vx('obs.install', '安裝 OBS 外掛');
    el('kit-note').textContent = key === 'checking' ? vx('obs.checkingPlugin', '正在檢查外掛…') : pluginNotes[key] || pluginNotes.install_failed;
    el('kit-note').toggleAttribute('data-alert',['different','obs_open','unavailable','verify_failed','install_failed'].includes(key));
  }
  el('install-obs').onclick = async event => {
    if (!event.isTrusted || installing || wiring || probing || !target || !guide.open || el('install-obs').hidden) return;
    installing = true;
    pluginStatus('installing');
    try {
      const result = await call('install_obs_plugin');
      pluginStatus(result.pluginState);
    } catch (e) {
      pluginStatus('install_failed');
      if (e.code === 'plugin_missing') pluginStatus('missing');
      else el('kit-note').textContent = e.message;
    } finally {
      installing = false;
      if (guide.open) renderSetup();
    }
  };
  el('guide-close').onclick = () => guide.close();
  for (const mode of [false,true]) el(mode ? 'guide-exclusive' : 'guide-shared').onclick = () => {
    note = '';
    preferredGuide = {mic:el('mic').value,mode};
    guideMode(mode);
    renderSetup();
  };
  let channelError = false, copyResult = '';
  function paintChannel() {
    el('channel').textContent = channelError ? vx('obs.channelError', '讀取失敗，請重新開啟桌面版') : guideChannel;
    el('copy').textContent = copyResult === 'copied' ? vx('obs.copied', '已複製')
      : copyResult === 'manual' ? vx('obs.copyManually', '請選取頻道名稱複製') : vx('obs.copy', '複製頻道');
  }
  function localizeSpare() {
    spare.options[0].text = vx('obs.spare', '選擇另一支備援麥克風');
    spare.options[spare.options.length - 1].text = vx('obs.none', '不使用備援（中斷時無聲）');
  }
  function refreshObsLocale() {
    if (!guide.open) {
      el('scene').textContent=vx('ui.scene','OBS 來源與備援');
      el('install-label').textContent=vx('ui.install','安裝 OBS 外掛');
      el('wire-label').textContent=vx('ui.wire','設定來源與備援');
      el('channel').textContent=vx('ui.load','讀取中');
      el('copy').textContent=vx('ui.copyChannel','複製頻道');
      return;
    }
    localizeSpare();
    for (const opt of spare.options) {
      const mic=opt.value && [...el('mic').options].find(o=>o.value===opt.value);
      if (mic) opt.text=mic.text;
    }
    paintChannel();
    guideMode(exclusiveGuide());
    pluginStatus(pluginKey);
  }
  el('how').onclick = async () => {
    clearInterval(guideTimer);
    resetRead();
    el('stats').open = false;
    el('manual').open = false;
    spare.replaceChildren(new Option('',''));
    for (const opt of el('mic').options) {
      if (opt.value && opt.value !== el('mic').value) spare.add(new Option(opt.text, opt.value));
    }
    spare.add(new Option('','none'));
    localizeSpare();
    guideMode(running ? !!exclusive : preferredGuide?.mic === el('mic').value ? preferredGuide.mode : false);
    guideChannel = '';
    copyResult = '';
    channelError = false;
    paintChannel();
    el('copy').disabled = true;
    // Plugin and channel information belongs to the open dialog, not to one scene scan.
    const view = ++guideView, read = guideRead;
    el('install').hidden = true;
    pluginStatus(installing ? 'installing' : 'checking');
    guide.showModal();
    guideTimer = setInterval(() => { if (guide.open) void probeScene(); },1000);
    guide.querySelector('.vx-guide-body').scrollTop=0;
    try {
      const info = await call('obs_guide');
      if (!guide.open || view !== guideView) return;
      guideChannel = info.channel;
      paintChannel();
      el('copy').disabled = !guideChannel;
      el('install').hidden = !info.installer;
      if (!installing) {
        pluginStatus(info.pluginState || (info.installer ? 'outdated' : 'missing'));
        if (read === guideRead) void probeScene();
      }
    } catch (_) {
      if (!guide.open || view !== guideView) return;
      channelError = true;
      paintChannel();
      if (!installing) pluginStatus('missing');
    }
  };
  el('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(guideChannel); copyResult = 'copied'; }
    catch (_) { copyResult = 'manual'; }
    paintChannel();
  };
  el('install').onclick = async () => {
    try { await call('reveal_obs_plugin'); }
    catch (e) { el('kit-note').textContent = e.code === 'plugin_missing' ? pluginNotes.missing : e.message; }
  };
  entry.onclick = () => {
    showHotkeys();
    el('quick-label').hidden=false;
    // A pending recording request belongs to this opening, never to the next one.
    desk.showModal();
    tune.refresh();
    ++takePanel;
    if (!running) run(refresh);
  };
  // A shared/exclusive trial may loop indefinitely in a healthy engine.
  // Keep its stop/clear controls visible until this explicit close is confirmed.
  function takeNeedsClose() { return running && !temporary && (held || !!audition || preview); }
  function closeDesk() {
    if (!takeNeedsClose()) return desk.close();
    const unconfirmed=()=>vx('mix.closeUnconfirmed','尚未確認錄音與試聽已清除，請稍後重試關閉或先停止試聽。');
    if (busy) return notice(unconfirmed(),true);
    return run(async()=>{
      const id=++take;
      cancelUpdate();
      try { await call('clear_preview'); }
      catch (_) {
        if (id===take && desk.open) throw Error(unconfirmed());
        return;
      }
      if (id!==take || !desk.open) return;
      forgetDraft();
      showPreview('idle',0);
      render();
      notice(vx('mix.clearedTake','錄音已清除。'));
      desk.close();
    });
  }
  el('close').onclick = closeDesk;
  desk.oncancel = e => {
    if (!takeNeedsClose()) return;
    e.preventDefault();
    closeDesk();
  };
  desk.onclose = () => {
    el('latency').hidden = true;
    if (held || audition || draft) clearTake().catch(()=>{}).finally(sync);
    else if (preview) endPreview().catch(()=>{}).finally(sync);
    resetCalibration();
    analysis.reset();
    if (exclusive && !running) exclusive.error = vx('obs.exclusiveCancelled', '已取消獨佔監聽。');
    if (!running) call('shutdown').catch(()=>{});
  };
  // ---- First-time setup, the "what's next" line and the plugin warning ----
  // The steps are another view of the stream check, so scanning, installing and
  // wiring stay behind the same guards. Nothing here talks to OBS on its own.
  const setupKey = 'elitesand.vocal.setup.1';
  const setupSeen = () => { try { return !!localStorage.getItem(setupKey); } catch { return true; } };
  function readPlugin() {
    return readingPlugin ||= call('obs_guide').then(info=>{ pluginFiles = info.pluginState || 'missing'; },()=>{ pluginFiles = 'unavailable'; })
      .finally(()=>{ readingPlugin = null; });
  }
  // A portable OBS is not in the standard folder. When OBS is connected, ask what it
  // really loaded: the voice source without the backing filter means an older plugin.
  async function readLoaded() {
    loadedOld = false;
    if (!obsSocket?.isConnected()) return;
    try {
      const {inputKinds} = await obsSocket.request('GetInputKindList',{unversioned:true});
      if (!inputKinds.includes('elitesand_vocal_bridge_source')) return;
      const {sourceFilterKinds} = await obsSocket.request('GetSourceFilterKindList');
      loadedOld = !sourceFilterKinds.includes('elitesand_backing_delay');
    } catch { /* Not known. The files or the first alignment can still tell. */ }
  }
  const legacyPlugin = () => loadedOld || !!backing.state().legacy;
  const oldPlugin = () => pluginFiles === 'different' || legacyPlugin();
  function paintTunePlugin() {
    const row = el('tune-plugin');
    row.hidden = tune.state().mode === 'off' || !oldPlugin();
  }
  async function tuneNeedsPlugin() {
    if (warnedPlugin || steps.on || !desk.open || tune.state().mode === 'off') return;
    if (!oldPlugin()) await Promise.all([readPlugin(),readLoaded()]);
    paintTunePlugin();
    // An unknown or portable OBS that already carries the voice has a plugin.
    const none = pluginFiles === 'absent' && !linked && !setupSeen() && !legacyPlugin();
    if (warnedPlugin || steps.on || !desk.open || guide.open || el('ask').open || tune.state().mode === 'off' || !(none || oldPlugin())) return;
    warnedPlugin = true;
    const yes = none ? await ask(vx('warn.none','OBS 還沒裝聲嶼外掛'),
      vx('warn.noneText','沒有外掛，觀眾聽不到修音後的歌聲。跟著步驟設定，只要做一次。'),
      vx('warn.later','之後再說'),vx('warn.setup','開始設定'))
      : await ask(vx('warn.old','OBS 外掛需要更新'),
        vx('warn.oldText','你的 OBS 還在用舊版外掛。開關修音時，觀眾聽到的伴奏可能會斷一下。更新前要先完全關閉 OBS；正在直播的話，請下播後再更新。'),
        vx('warn.keep','這次先用舊版'),vx('warn.update','更新外掛'));
    if (yes && desk.open) openSteps({updating:!none});
  }
  el('tune-update').onclick = () => openSteps({updating:true});

  paintNext = () => {
    const off = !running || temporary || recovery.kind || !desk.open, idle = off || exclusive;
    if (!idle && stateKey === 'noObs' && !pluginFiles) void readPlugin().then(()=>paintNext());
    const issue = !off && linked && away ? window.VocalSetup.absent(away) : idle || (stateKey === 'noObs' && !pluginFiles) ? null : window.VocalSetup.blocked(stateKey,pluginFiles)
      || (stateKey === 'backup' && !armed ? {text:vx('next.send','已經接好了。按「送到 OBS」，觀眾才會聽到混音。')} : null);
    el('next').hidden = !issue;
    // The countdown is over once OBS has really switched.
    if (stateKey === 'active' && el('notice').textContent === vx('mix.arm','引擎穩定滿 10 秒後，OBS 將在停頓時切換。'))
      notice(vx('next.live','觀眾現在聽到的是混音。'));
    if (!issue) return;
    if (el('next-text').textContent !== issue.text) el('next-text').textContent = issue.text;
    el('next-go').hidden = !issue.go;
    el('next-go').disabled = wiring;
    if (issue.go) el('next-go').textContent = issue.go;
  };
  el('next-go').onclick = event => lacksHere(away) ? addHere(event) : openSteps({updating:!!away && !away.multi});

  const setup = window.VocalSetup.create({el,desk:{
    state() {
      const key = steps.obsOpen ? 'obs_open' : pluginKey;
      if (key === 'different') steps.wasOld = true;
      const legacy = legacyPlugin();
      if (key === 'installed' && !legacy) steps.wasOld = steps.updating = false;
      if (steps.obsOpen && target?.code === 'offline') steps.obsOpen = false;
      if (!running) steps.voiceOk = false;
      const mine = input.session === session ? input : {peak:-Infinity,heard:false,since:performance.now()};
      const quietCodes = ['created','linked','already','solo','restored'];
      return {plugin:key,legacy,wasOld:steps.wasOld,keepOld:steps.keepOld,updating:steps.updating,installing,
        pluginNote:pluginNotes[key],busy,running:running && !temporary,armed,onAir,linked,stateKey,
        mic:el('mic').value,mics:[...el('mic').options].map(o=>[o.value,o.text]),
        tone:tones.some(p=>p.id===live.id) ? live.id : '',tones:tones.map(p=>[p.id,lib.toneName(p)]),
        scanError:!running && deviceScanError ? scanFailureText(deviceScanError) : '',
        startError:!running && startError?.mic === el('mic').value ? startError.message : '',
        heard:mine.heard,quiet:!mine.heard && performance.now()-mine.since > 6000,
        level:Math.max(0,Math.min(1,(mine.peak+60)/60)) || 0,voiceOk:steps.voiceOk,
        obs:target,canWire:canSetUp(target),canAdd:lacksHere(target),scenes:sceneRows.length > 1,more:picks().length,wiring,sceneNote,
        wireNote:!note || quietCodes.includes(note) ? '' : note === 'need_mic'
          ? vx('setup.addMic','請在 OBS「來源 → ＋ → 音訊輸入擷取」加入這支麥克風並解除靜音，再按一次「自動接線」。')
          : wireNotes[note] || vx('obs.incomplete','設定未完成，請確認 OBS 外掛與來源。')};
    },
    summary(id,s) {
      if (id === 'plugin') return s.plugin === 'installed' ? vx('setup.isNew','已是最新版') : s.wasOld ? vx('setup.isOld','舊版，仍可使用') : vx('setup.isOn','已連上');
      if (id === 'voice') return [el('mic').selectedOptions[0]?.text,lib.toneName(live)].filter(Boolean).join(' · ');
      if (id !== 'obs' || !target?.scene) return '';
      const where = target.places > 1 ? vx('scenes.places','已加到 {n} 個 OBS 場景',{n:target.places}) : vx('obs.scene','OBS 場景「{scene}」',{scene:target.scene});
      return [where,sceneIssue].filter(Boolean).join(' · ');
    },
    // Someone already wired, or a system without the mixer, never needs the steps.
    settled(s) {
      if (!steps.auto) return false;
      const wired = s.obs?.code === 'ready' && s.obs.bridge === 'ok' && !s.canWire;
      if (!wired && !['unsupported','engine_missing'].includes(deviceScanError?.code)) return false;
      steps.fresh = false;
      closeSteps(wired);
      return true;
    },
    pickMic(id) { steps.auto = false; el('mic').value = id; el('mic').dispatchEvent(new Event('change')); },
    pickTone(id) { steps.auto = false; if (id) run(()=>choose(lib.create(id,live.gain),-1,{absolute:true})); },
    async act(id,event) {
      steps.auto = false;
      switch (id) {
        case 'install':
          for (let i=0; i<40 && (probing || !target); i++) await new Promise(r=>setTimeout(r,50));
          // OBS is answering, so its plugin files are in use right now.
          if (el('install-obs').hidden) { steps.obsOpen = true; return; }
          await el('install-obs').onclick(event);
          pluginFiles = '';
          return;
        case 'keep': steps.keepOld = true; steps.updating = steps.obsOpen = false; return;
        case 'renew': steps.updating = steps.wasOld = true; steps.keepOld = false; return;
        case 'refresh': return el('recheck').onclick();
        case 'scan': return run(refresh);
        case 'start': return run(()=>startShared());
        case 'stop': return run(()=>stop());
        case 'voice': steps.voiceOk = true; return;
        case 'wire': return changeScene(event,false);
        case 'add': return addScenes(event);
        case 'send': return armed ? undefined : el('arm').onclick();
        case 'finish': return closeSteps();
        case 'manual': case 'trouble': case 'check':
          showSteps(false);
          el('recheck').focus();
          if (id === 'check') return;
          el(id).open = true;
          el(id).scrollIntoView({block:'start'});
      }
    }
  }});
  function markSetup() { try { localStorage.setItem(setupKey,'1'); } catch {} }
  function showSteps(on) {
    steps.on = on;
    guide.toggleAttribute('data-steps',on);
    desk.toggleAttribute('data-steps',on); // Only one thing to look at.
    el('guide-title').textContent = on ? vx('setup.title','設定人聲混音') : vx('ui.check','開播檢查');
    // One scene list serves both views.
    if (on) el('step-alt').before(el('scenes'));
    else el('wire').parentElement.before(el('scenes'));
    if (on) setup.start();
    else { setup.stop(); paintScenes(); }
  }
  function closeSteps(seen = true) {
    if (seen) markSetup();
    showSteps(false);
    guide.close();
    // A newcomer meets the short mixer first. Nobody else's view is changed.
    if (steps.fresh) { scenes.mode('quick'); render(); }
    steps.fresh = false;
  }
  function openSteps({auto = false,updating = false} = {}) {
    if (exclusive || (guide.open && steps.on)) return;
    Object.assign(steps,{auto,updating,fresh:auto && !scenes.hasSettings(),keepOld:false,obsOpen:false,
      wasOld:updating,voiceOk:running && !temporary});
    if (!guide.open) el('how').onclick();
    guideMode(false);
    showSteps(true);
    el('step-go').focus();
  }
  el('how').addEventListener('click',()=>showSteps(false));
  el('again').onclick = () => openSteps();
  el('step-skip').onclick = () => closeSteps();
  guide.addEventListener('close',()=>{
    if (guide.open) return;
    pluginFiles = '';
    if (steps.on) { markSetup(); showSteps(false); }
    if (tune.state().mode !== 'off') void readPlugin().then(paintTunePlugin);
    paintNext();
  });
  guide.addEventListener('cancel',()=>{ if (steps.on && steps.fresh) closeSteps(); });
  entry.addEventListener('click',()=>{
    if (running || setupSeen()) {
      if (running) markSetup();
      void tuneNeedsPlugin();
    } else openSteps({auto:true});
  });

  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || '[]');
    if (!Array.isArray(saved) || saved.length > 80) throw Error('Invalid personal preset library');
    profiles.push(...saved.map(lib.clean));
  } catch {
    personalPresetsUnreadable = true;
    notice(personalPresetWarning(),true);
  }
  let locale=window.I18n?.current();
  window.addEventListener('i18n:change',()=>{
    const next=window.I18n.current();
    for (const update of localLabels) update();
    el('tips').textContent='';
    if (deviceList) populateDevices(deviceList);
    if (!running) balance(null);
    if (locale!==next) {
      if (!running && deviceScanError) notice(scanFailureText(deviceScanError),true);
      else el('notice').textContent='';
      locale=next;
    }
    if (!sampling) paintCalibration();
    state(stateKey,true);
    paintEdit(el('edit').open ? el('edit').dataset.mode : 'save');
    refreshSceneLocale();
    refreshObsLocale();
    if (steps.on) showSteps(true);
    paintNext();
    paintTune();
  });
  paintTune();
  balance(null);
  render();
})();
