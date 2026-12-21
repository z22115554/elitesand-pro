// Desktop only. Opening the panel enumerates devices, never opens a microphone.
(() => {
  'use strict';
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
  let exclusive = null, preview = false, take = 0;
  let temporary = false, scanned = false;
  const confirm = el('confirm');
  const controls = {};
  const scenes = window.VocalScenes;
  const editor = window.VocalStudio.editor({el,change:p=>run(()=>choose(p)),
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
    notice((dir==='undo'?'已復原':'已重做')+label+'。');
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
    if (!held) notice('試調音色 '+slot.toUpperCase()+'，調整會自動儲存，不改變目前輸出。');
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
  const routeNames = {talk:'講話',sing:'唱歌'};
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
      const opt=new Option(fallback || profile.name+' · 已調整','custom');
      opt.disabled=true;
      list.prepend(opt);
    }
    group('內建音色',tones.map(p=>['stock:'+p.id,p.name]));
    group('個人預設',profiles.map((p,i)=>['user:'+i,p.name]));
    select.replaceChildren(list);
    select.value=value;
    select.title=select.selectedOptions[0]?.textContent || '';
  }
  function renderPicks() {
    const {global,talk,sing,slots,links}=scenes.choices();
    const ab=['a','b'].map(id=>[id,'音色 '+id.toUpperCase()+' · '+slots[id].name]);
    for (const role of ['talk','sing']) {
      const s=el(role), ref=links[role], profile=role==='talk'?talk:sing;
      const pending=ref && scenes.pending(ref).includes(role);
      const groups=[['試調音色',ab]];
      if (role==='sing') groups.push(['預設規則',[['global','沿用全域 · '+global.name]]]);
      fillPick(s,profile || global,groups,pending?'custom':!profile?'global':ref,
        pending?'音色 '+ref.toUpperCase()+' · '+profile.name+'（更新前）':'');
    }
    for (const id of ['a','b']) {
      fillPick(el('pick-'+id),slots[id],[['從目前複製',[['live',live.name+' · 目前音色']]]]);
    }
  }
  function picked(value) {
    if (value==='live') return lib.clean(live);
    const p=value.startsWith('user:') ? profiles[Number(value.slice(5))] :
      tones.find(item=>'stock:'+item.id===value);
    if (!p) throw Error('音色已變更，請重新選擇。');
    return lib.clean({...p,gain:live.gain});
  }
  function assignRole(role, value) {
    const choice=value==='a'||value==='b'||value===null ? value : picked(value);
    scenes.assign(role,choice);
    const s=scenes.snapshot();
    if (s.scope===role) queueScene();
    render();
    const info=!s.auto?'勾選「自動切換」後生效。':role==='sing' && s.bound?
      '這首歌有指定音色，會優先使用。':'';
    notice('已設定'+routeNames[role]+'音色。'+info);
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
    notice('已結束試調，保留音色 A 和 B。');
  });
  function paintScene() {
    const s=scenes.snapshot();
    const label=s.role==='talk'?'講話':s.role==='sing'?'演唱':'全域';
    el('auto').checked=s.auto;
    el('role').hidden=!s.auto;
    el('role').value=s.manual;
    for (const key of ['talk','sing']) el(key).parentElement.toggleAttribute('data-current',s.scope===key);
    el('follow').textContent=(sceneFailed?'切換失敗 · ':appliedScope!==s.scope?'切換中 · ':'')+(sceneFailed?'仍使用':label)+
      (!sceneFailed && s.scope.startsWith('song:')?' · 單曲':'')+' · '+live.name;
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
    el('draft').textContent=scratch?'暫存試調 · 未寫入 A／B':
      draft?'已存入 '+name+(targets.length?' · 尚未更新':' · 試調中'):'';
    el('exit-edit').textContent=held?'清除錄音並結束':'結束試調';
    const dest=el('destination');
    dest.hidden=!!targets.length;
    for (const id of ['a','b']) dest.querySelector('[value="'+id+'"]').hidden=!scratch;
    const to=dest.value;
    el('use').disabled=appliedScope!==s.scope || sceneFailed || (!targets.length && !to);
    const labelTo={...routeNames,global:'全域',a:'音色 A',b:'音色 B'};
    el('use').textContent=targets.length?'更新'+targets.join('和'):to?'套用到'+labelTo[to]:'套用';
    el('copy-ab').hidden=!!scratch;
    el('copy-ab').textContent='複製到 '+(slot==='a'?'B':'A');
    for (const id of ['a','b']) el('slot-'+id).setAttribute('aria-pressed',String(!!draft && slot===id));
  }
  // The mixer owns no timers that inspect player position. Collapse commands
  // during quick transport changes. If IPC is occupied always apply the latest.
  const editInterrupted='音色剛切換，請在新音色上重新調整。';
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
      appliedScope=s.scope;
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
        throw Error('未能切換音色，請確認目前輸出。'+err.message);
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
      const retry=el('notice').textContent===editInterrupted;
      notice('已切換至「'+live.name+'」。'+(retry?'請重新調整剛才的參數。':''));
    });
  }
  scenes.subscribe((s,changed)=>{
    if (changed || s.scope!==appliedScope) queueScene();
    paintScene();
  });
  function showHotkeys() {
    const names={talk:'講話',sing:'唱歌',auto:'跟隨'};
    const shown=[];
    for (const [key,name] of Object.entries(names)) {
      const binding=window.AppHotkeys?.getBindingLabel?.('vocal-'+key);
      if (binding) shown.push(name+' '+binding);
    }
    el('shortcuts').textContent=shown.join('　') || '切換快捷鍵可在「設定 → 快捷鍵」指定';
  }
  function switchRole(value) {
    if (!['auto','talk','sing','global'].includes(value)) return;
    if (temporary || sampling || recovery.kind==='mic') {
      paintScene();
      const message='請等試聽、校準或麥克風重連完成再切換。';
      if (desk.open) notice(message); else window.AppShared?.showToast?.(message);
      return;
    }
    if (value==='global') scenes.enable(false);
    else scenes.switchRole(value);
    el('destination').value='';
    paintScene();
    const name={auto:'跟隨歌曲',talk:'固定講話',sing:'固定演唱',global:'全域音色'}[value];
    const hint=name+(value==='talk'||value==='sing'?' · 本次使用':'')+' · '+scenes.snapshot().profile.name;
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
    el('song-name').textContent=id?s.track.title:'載入歌曲後可指定演唱音色。';
    el('unbind').hidden=!s.bound;
    el('unbind').disabled=!!draft;
    el('bind').disabled=true;
    if (!id) return;
    const bound=scenes.songTone();
    const {sing,global,slots}=scenes.choices();
    const base=sing || global;
    // Never copy the currently active talk voice or a draft to a song.
    const saved=!!bound && !songSource;
    fillPick(source,base,[['演唱音色',[['sing','一般唱歌 · '+base.name],
      ['a','音色 A · '+slots.a.name],['b','音色 B · '+slots.b.name]]]],saved?'custom':songSource || 'sing',
      saved?'單曲 · '+bound.name:'');
    if (!source.value) {songSource='';source.value='sing';}
    source.disabled=!!draft;
    const chosen=saved?bound:songVoice(source.value);
    const same=bound && scenes.sameTone(chosen,bound);
    el('bind').disabled=!!draft || !!same;
    el('bind').textContent=bound?'更新單曲':'指定單曲';
    el('song-hint').textContent=draft?'先結束試調，再指定單曲音色。':
      (bound?'目前用「'+bound.name+'」'+(same?'':' → 「'+chosen.name+'」'):'將使用「'+chosen.name+'」')+
      (!s.auto?' · 自動切換已關閉':s.role==='sing'&&!same?' · 立即生效':'');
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
    notice('單曲已指定「'+next.name+'」。'+(!s.auto?'開啟自動切換後生效。':s.role==='talk'?'唱歌時生效。':''));
  });
  el('unbind').onclick=()=>run(()=>{
    if (draft) return;
    songSource='';
    scenes.unbind();
    notice('已解除單曲音色。');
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
    notice('已複製到音色 '+other.toUpperCase()+'。');
  };
  el('destination').onchange=paintScene;
  el('use').onclick=()=>run(async()=>{
    if (!draft) return;
    const roles=slot==='trial'?[]:scenes.pending(slot);
    const to=el('destination').value;
    if (roles.length) {
      scenes.publish(slot);
      if (roles.includes(scenes.snapshot().scope)) queueScene();
      notice('已更新'+roles.map(k=>routeNames[k]).join('和')+'音色。');
    } else if (to==='talk' || to==='sing') {
      if (slot==='trial') {
        scenes.assign(to,current);
        if (scenes.snapshot().scope===to) queueScene();
        notice('已設定'+routeNames[to]+'音色。'+(scenes.snapshot().auto?'':'勾選「自動切換」後生效。'));
      } else assignRole(to,slot);
    } else if (slot==='trial' && (to==='a'||to==='b')) {
      scenes.setSlot(to,current);
      draft[to]=lib.clean(current);
      switchSlot(to);
      queueAudition(current);
      notice('已存入音色 '+to.toUpperCase()+'，直播音色不變。');
    } else if (to==='global') {
      const p=lib.clean({...current,gain:live.gain});
      scenes.update(p,'global');
      if (!scenes.sameTone(scenes.snapshot().profile,live)) queueScene();
      notice('全域音色已更新為「'+p.name+'」。');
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
    el('gain').title=draft?'輸入增益由麥克風共用，結束試調後可調整。':'';
    el('cal').disabled ||= !!draft;
    el('dry').disabled ||= !!draft;
    el('listen').disabled ||= held || !!audition;
    syncTake();
    const issue=scenes.message();
    if (issue) notice(issue,true);
  }

  document.getElementById('vocal-live').hidden=false;
  entry.hidden = false;
  function notice(text, error = false) {
    el('notice').textContent = text;
    el('notice').toggleAttribute('data-error',error);
  }
  const messages = {
    unsupported: '目前僅支援 Windows 桌面版。',
    engine_missing: '未安裝人聲引擎，請使用含混音元件的桌面版。',
    device_error: '無法開啟裝置，請確認裝置與系統音訊權限。',
    forbidden: '請從聲嶼桌面主視窗操作。',
    timeout: '人聲引擎未回應，請停止後重新啟動。'
  };
  async function call(cmd,args = {}) {
    const reply = await host.invoke(cmd,args);
    if (!reply?.ok) {
      const err = reply?.error;
      if (exclusive && err?.code === 'device_error') throw Error(err.message || '無法獨佔裝置，請使用一般監聽。');
      throw Object.assign(Error(messages[err?.code] || err?.message || '引擎未連線'),{code:err?.code});
    }
    return reply.result;
  }
  const recovery = window.VocalRecovery.create(call);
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
      notice('已取消自動重連。');
    });
  }
  function state(label) {
    if (exclusive && running) label = '獨佔監聽 · ' + label;
    if (el('state').textContent === label) return;
    el('state').textContent = label;
    el('state').toggleAttribute('data-active',running);
    entry.toggleAttribute('data-running',running);
    if (running && !temporary) el('quick-label').hidden=false;
    const text = running ? '人聲混音 · ' + label : '人聲混音';
    if (entry.firstChild?.nodeType === 3) entry.firstChild.nodeValue = text;
  }
  function sync() {
    const reconnecting = !!recovery.kind;
    for (const id of ['mic','refresh']) el(id).disabled = running || busy;
    el('start').textContent = running ? (exclusive ? '停止獨佔監聽' : '停止引擎') : '啟動引擎';
    desk.toggleAttribute('data-exclusive',!!exclusive);
    el('exclusive').hidden = !!exclusive;
    el('exclusive').disabled = busy || running || !el('mic').value || !el('out').value;
    el('exclusive-hint').textContent = exclusive ? '獨佔中 · 監聽只使用原音，伴奏音量跟隨播放器。'
      : running ? '切換至獨佔前，請先停止引擎。' : '請戴上耳機，選好麥克風和耳機後再開啟。';
    for (const key of ['processed','wet']) el('range-'+key).parentElement.hidden = !!exclusive;
    el('start').disabled = busy || temporary || (!running && !el('mic').value);
    el('arm').textContent = armed ? (exclusive ? '停止傳送' : '切回備援') : (exclusive ? '送混音到 OBS' : '送到 OBS');
    el('dry').title = armed ? '原音比較會同步影響 OBS 輸出' : '暫時略過音色效果，保留安全限幅';
    el('arm').disabled = busy || temporary || !running || recovery.kind === 'mic' || (!armed && !linked) || !!sampling;
    if (!preview) el('audition').removeAttribute('data-active');
    el('playback').hidden = !held || !!exclusive || listening;
    el('preview-out').disabled = busy || preview;
    el('cal').disabled = busy || !running || armed || preview || recovery.kind === 'mic';
    el('cal').textContent = sampling ? '取消校準' : '自動校準';
    el('apply').hidden = !advice?.ok;
    el('dry').disabled = !running || busy || !!sampling || preview || recovery.kind === 'mic';
    el('dry').setAttribute('aria-pressed',String(dry));
    el('dry').textContent = dry ? '恢復效果' : '直播旁通';
    el('out').disabled = !!exclusive || listening || busy || reconnecting;
    el('listen').disabled = busy || temporary || !running || recovery.kind === 'mic' || (!listening && !el('out').value);
    el('listen').textContent = recovery.kind === 'phones' ? '取消重連' : listening ? '停止監聽' : '開啟監聽';
    if (!listening || exclusive) el('latency').hidden = true;
    for (const id of ['update','remove']) el(id).disabled = selected < 0;
    el('mix').inert = reconnecting;
    syncStudio();
    for (const id of ['stock','user','knobs','gain','apply','reset','save','import','update','remove'])
      el(id).inert = busy || !!sampling || (preview && !playingTake()) || recovery.kind === 'mic';
  }
  async function run(fn) {
    if (busy) return;
    // The inert lock during an IPC request and a studio redraw can remove focus.
    const field=document.activeElement;
    const restore=desk.contains(field) && field.matches('input[type=range], input[type=number], select');
    busy = true;
    sync();
    try { await fn(); }
    catch (e) { notice(e.message,true); }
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
    el('name').textContent = current.name;
    el('desc').textContent = lib.chain(current).description;
    el('user').replaceChildren(new Option(profiles.length ? '選擇我的預設' : '尚無個人預設',''));
    profiles.forEach((profile,i) => el('user').add(new Option(profile.name,String(i))));
    el('user').value = selected < 0 ? '' : String(selected);
    const actual = {...lib.ranges(current),...lib.details(current)};
    for (const [key,paint] of Object.entries(controls)) {
      paint(exclusive && key==='dry' ? exclusive.dry : actual[key]?.value ?? monitor[key] ?? current.gain,actual[key]);
    }
    sync();
  }
  function resetCalibration() {
    sampling = advice = null;
    el('cal-note').textContent = armed ? '切回備援後可校準。' : '先安靜 2 秒，再用平常音量唱 6 秒。';
    sync();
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
      notice(slot==='trial'?'試調只供本次比較，套用後才會保留。':'音色 '+slot.toUpperCase()+' 已儲存。試調不會改變目前輸出。');
      return render();
    }
    // Binding a song or switching roles changes the edit destination immediately.
    // The engine may still be on the previous voice during the playback debounce.
    const target=scenes.snapshot();
    // A relative edit belongs to the tone the user saw. A complete preset
    // selected after a song binding intentionally targets the new scope.
    if (!absolute && (target.scope!==appliedScope || !scenes.sameTone(target.profile,live))) {
      notice(editInterrupted);
      return render();
    }
    try {
      if (running && !temporary) await sendProfile(profile);
      current = live = profile;
      appliedScope=target.scope;
      sceneFailed=false;
      scenes.update(live,target.scope);
      selected = index;
      resetCalibration();
      notice(running ? '已套用「' + current.name + '」' : '啟動引擎後套用音色。');
    } catch (err) {
      if (running && !temporary) await sendProfile(live).catch(() => stop());
      throw err;
    } finally { render(); }
  }
  for (const p of window.VocalPresets.list) {
    const b = document.createElement('button');
    b.className = 'btn btn-ghost';
    b.dataset.id = p.id;
    b.textContent = p.name;
    b.onclick = () => run(() => choose(lib.create(p.id,current.gain),-1,{absolute:true}));
    el('stock').append(b);
  }
  // A shared scale keeps thumb positions comparable across presets, even
  // where the safe relative adjustment limits differ.
  const limits = window.VocalPresets.list.map(p=>lib.ranges(lib.create(p.id)));
  function addRange(group,key,name,min,max,unit) {
    const row = document.createElement('label'), slider = document.createElement('input'), value = document.createElement('output');
    row.className = 'vx-control';
    Object.assign(slider,{type:'range',id:'vx-range-'+key,min,max,step:1});
    slider.setAttribute('aria-label',name);
    const track = group==='knobs' ? document.createElement('span') : null;
    if (track) {
      track.className = 'vx-track';
      track.append(slider);
    }
    const lo = track && (Object.hasOwn(lib.fields,key)?Math.min(...limits.map(p=>p[key].min)):min);
    const hi = track && (Object.hasOwn(lib.fields,key)?Math.max(...limits.map(p=>p[key].max)):max);
    if (track) {
      row.title=hints[key];
      slider.onfocus=row.onpointerenter=()=>{el('tips').textContent=hints[key];};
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
    slider.oninput = () => {
      controls[key](slider.valueAsNumber);
      if (playingTake() && group!=='mix' && key!=='gain') queueAudition(adjusted(slider.valueAsNumber));
    };
    slider.onchange = () => {
      const n = slider.valueAsNumber;
      if (busy || (preview && !playingTake() && group!=='mix')) return render();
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
              notice('已調整共用輸入增益。');
            } finally { render(); }
            return;
          }
          await choose(adjusted(n));
        }
      });
    };
    row.append(name,track || slider,value);
    el(group).append(row);
  }
  const hints = {
    tone:'亮度提高會讓高音更明亮。',body:'厚度提高會讓低音更飽滿。',compression:'門檻越低，大小聲差距越小。',
    space:'殘響量越高，尾音越明顯。',echo:'回音增加重複的聲音。',trim:'音量補償可平衡切換音色時的音量。',
    clarity:'提高清晰度讓咬字更突出。',size:'空間越大，反射聽起來越遠。請搭配殘響。',
    deess:'減少刺耳的齒音，設為零可關閉。',noise:'減少持續的環境噪音，會增加送出延遲。'
  };
  const labels = {tone:'亮度',body:'厚度',compression:'壓縮門檻',space:'殘響',echo:'回音',trim:'音量補償'};
  for (const [k,max] of Object.entries(lib.fields))
    addRange('knobs',k,labels[k],-max,max,['space','echo'].includes(k) ? '%' : ' dB');
  for (const [k,label,unit] of [['clarity','清晰度',' dB'],['size','空間大小',' ms'],['deess','齒音抑制',' dB'],['noise','降噪',' dB']]) {
    const {min,max}=lib.details(current)[k];
    addRange('knobs',k,label,min,max,unit);
  }
  addRange('gain','gain','輸入增益',-24,12,' dB');
  for (const [k,label] of Object.entries({dry:'原音',processed:'處理後',wet:'純效果'}))
    addRange('mix',k,label,0,100,'%');
  const meters = ['輸入','人聲','伴奏'].map(name => {
    const row = document.createElement('div'), bar = document.createElement('span');
    const fill = document.createElement('i'), text = document.createElement('output');
    row.className = 'vx-meter';
    bar.append(fill);
    row.append(name,bar,text);
    el('levels').append(row);
    return db => {
      fill.style.width = Math.min(100,Math.max(0,((db ?? -60)+60)*100/60)) + '%';
      text.textContent = Number.isFinite(db) && db > -90 ? db.toFixed(1)+' dBFS' : '—';
    };
  });
  function balance(m) {
    const b = m && analysis.balance(m);
    editor.meter(m);
    meters[0](m?.inputPeakDb);
    meters[1](m?.outputPeakDb);
    meters[2](b?.backingDb);
    el('advice').textContent = b?.reason || '啟動引擎並播放歌曲後可比較峰值。';
  }
  function measure(m) {
    if (!sampling) return;
    if (!sampling.start) sampling.start = performance.now();
    else {
      const t = (performance.now()-sampling.start)/1000;
      if (t<8) {
        sampling[t<2?'quiet':'voice'].push(m);
        el('cal-note').textContent = t<2 ? '保持安靜 · '+Math.ceil(2-t)+' 秒' : '請持續唱幾句 · '+Math.ceil(8-t)+' 秒';
        return;
      }
      advice = analysis.calibrate(sampling.quiet,sampling.voice);
      sampling = null;
      el('cal-note').textContent = advice.ok ? '增益 '+advice.inputGainDb+' dB · 壓縮 +'+advice.compression+' dB · 噪音門 '+
        (advice.gate?.enabled ? advice.gate.thresholdDb+' dB' : '關閉') : advice.reason;
      sync();
    }
  }
  el('cal').onclick = () => {
    const cancel = !!sampling;
    resetCalibration();
    if (!cancel) {
      sampling = {quiet:[],voice:[]};
      el('cal-note').textContent = '保持安靜 · 2 秒';
      sync();
    }
  };
  el('apply').onclick = () => run(() => choose({...current, gain:advice.inputGainDb,gate:advice.gate,
    knobs:{...current.knobs,compression:advice.compression}},selected,{changeGain:true}));
  function devices(select,items,empty) {
    const before = select.value;
    select.replaceChildren(new Option(empty,''));
    for (const d of items || []) if (d.id) select.add(new Option(d.name + (d.isDefault ? '（預設）' : ''),d.id));
    select.value = [...select.options].some(o => o.value === before) ? before : '';
  }
  async function refresh() {
    notice('正在尋找音訊裝置…');
    const {channel} = await call('open');
    const list = await call('list_devices');
    devices(el('mic'),list.inputs,'選擇麥克風');
    devices(el('out'),list.outputs,'選擇耳機');
    const playback = el('preview-out');
    const previous = playback.value;
    devices(playback,list.outputs,'選擇試聽裝置');
    if (!previous) playback.value = list.outputs.find(d=>d.isDefault)?.id || '';
    scanned = true;
    notice('OBS 引擎頻道 '+channel+'。請先做「開播檢查」。');
  }
  function showLatency(m) {
    const output = el('latency');
    const {bufferMs, totalEstimateMs} = m?.latency || {};
    output.hidden = !listening || !Number.isFinite(bufferMs) || !Number.isFinite(totalEstimateMs);
    if (output.hidden) return;
    const note = m.xruns?.underruns > 0 ? ' · 已增加緩衝' : '';
    const label = '監聽估計 ' + Math.round(totalEstimateMs) + ' ms（含引擎 ' + Math.round(bufferMs) + ' ms）' + note;
    if (output.textContent !== label) output.textContent = label;
  }
  function setMix(m) {
    return call('set_monitor_mix',{dry:m.dry/100,processed:m.processed/100,wet:m.wet/100});
  }
  el('listen').onclick = () => run(async () => {
    if (recovery.kind === 'phones') {
      recovery.cancel();
      await call('stop_monitor');
      return notice('已取消耳機重連。');
    }
    if (preview) await endPreview();
    if (listening) await call('stop_monitor');
    else {
      if (/CABLE Output \(VB-Audio/i.test(el('mic').selectedOptions[0]?.text) &&
          /CABLE In(?:put| 16ch) \(VB-Audio/i.test(el('out').selectedOptions[0]?.text))
        throw Error('輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。');
      await call('select_monitor',{output:el('out').value,lowLatency:true});
      await setMix(monitor);
      await call('start_monitor');
    }
    listening = !listening;
    notice(listening ? '耳機監聽已開啟。' : '耳機監聽已關閉。');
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
  async function startExclusive() {
    const input = el('mic').value, output = el('out').value;
    if (!input || !output || !window.ExclusiveMusic) throw Error('請選擇麥克風與耳機，並使用支援獨佔的 Windows 桌面版。');
    const route = exclusive = {dry:15, live:false, error:'', skipped:0};
    function check() {
      if (exclusive !== route || !desk.open || route.error) throw Error(route.error || '已取消獨佔監聽。');
    }
    const fault = message => {
      if (exclusive !== route || route.error) return;
      route.error = message;
      if (!route.live) return;
      route.live = false;
      stop(message+' 請再次確認獨佔監聽。').catch(()=>{}).finally(() => { sync(); notice(message,true); });
    };
    const send = pcm => {
      if (!route.live || exclusive !== route) return;
      host.invoke('exclusive_music',{pcm}).then(reply => {
        if (reply?.ok || !route.live || exclusive !== route) return;
        if (reply?.error?.code === 'busy') route.skipped++;
        else fault('聲嶼音樂傳送中斷，已停止獨佔監聽。');
      }).catch(()=>fault('聲嶼音樂傳送中斷，已停止獨佔監聽。'));
    };
    notice('正在確認裝置並校準獨佔監聽…');
    try {
      await call('open');
      const devices = await call('list_devices');
      check();
      if (!devices.inputs.some(d=>d.id===input) || !devices.outputs.some(d=>d.id===output))
        throw Error('音訊裝置已變更，請重新掃描。');
      await call('select_devices',{input});
      await sendProfile(live);
      await call('select_exclusive',{output,dry:route.dry/100});
      check();
      await window.ExclusiveMusic.start(send,fault);
      check();
      const status = await call('start');
      check();
      if (!status.exclusive?.active) throw Error('裝置無法啟動獨佔監聽，請使用一般監聽。');
      recovery.reset();
      running = route.live = true;
      guideStart(true);
      render();
      state('等待 OBS');
      notice('獨佔監聽已開啟。送到 OBS 時將包含伴奏，請避免重複收音。');
      poll(++session);
    } catch (error) {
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
    running = dry = armed = listening = linked = preview = temporary = scanned = released = false;
    if (held || draft || audition) {forgetDraft();render();}
    ++take;
    analysis.reset();
    balance(null);
    resetCalibration();
    state('尚未啟動');
    try { await call('shutdown'); }
    finally {
      if (route) {
        render();
        await window.ExclusiveMusic.stop();
      }
    }
  }
  async function poll(epoch,tick = 0) {
    if (!running || session !== epoch) return;
    try {
      if (!busy && !released && desk.open && recovery.kind !== 'mic') {
        const m = await call('meters');
        if (epoch !== session) return;
        if (desk.open) { balance(m); measure(m); collectLevels(m); }
      }
      if (!busy && (!desk.open || preview || tick%6 === 0)) {
        const reading=take;
        const status = await call('status');
        if (epoch !== session || busy) return;
        const prior = recoveryStatus();
        if (released && status.state==='stopped') state('麥克風已釋放');
        const broken = !released && (status.state !== 'running' || status.gate?.fault);
        if (held && !status.previewTake && !preview) {
          forgetDraft();
          if (temporary) return await stop();
          render();
          notice('錄音已因裝置或靜音狀態變更而清除。');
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
            throw Error('麥克風已中斷，請確認裝置後再啟動。');
          if (reason === 'output_device_lost' || reason === 'output_stalled')
            throw Error('音訊輸出中斷，請確認輸出裝置後重試。');
          if (reason === 'xrun_burst') throw Error('音訊連續斷音，請降低電腦負載後重試。');
          throw Error('混音引擎已停止，請確認音訊裝置後重試。');
        }
        if (exclusive && !status.exclusive?.active) throw Error('獨佔監聽已中斷，請確認裝置後再開啟。');
        if (listening && status.monitor?.state !== 'running') {
          listening = false;
          notice('監聽已中斷，請檢查耳機。',true);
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
            state('正在釋放麥克風');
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
              notice('乾聲已錄好。選擇原音、目前音色或 A／B，錄音不存檔。');
            } else if (!held) {
              forgetDraft();
              if (temporary) await stop();
              render();
              notice('錄音或試聽已中斷，請檢查裝置。',true);
            } else notice('回放結束，可繼續比較音色。');
            if (status.previewState==='failed') notice('回放中斷，請確認試聽輸出裝置。',true);
            if (epoch !== session) return;
            sync();
          } else if (tick%6 !== 0) return;
        }
        if (temporary) return;
        if (desk.open) showLatency(status.monitor);
        const {obsBridge:b} = await call('bridge_status');
        if (epoch !== session || busy) return;
        collectStability(status,b);
        const disarmed = await recovery.observe(b);
        if (epoch !== session || busy) return;
        const resumed = await recovery.step(status);
        if (epoch !== session) return;
        if (resumed === 'phones') listening = true;
        if (resumed === 'mic' && pendingScene) queueScene();
        const currentRecovery = recoveryStatus();
        if (resumed === 'muted') notice('靜音中，請確認後再開啟監聽。');
        else if (resumed === 'cancelled') notice('監聽設定已變更，請確認後再開啟。');
        else if (currentRecovery.state !== 'ok' && currentRecovery.message !== prior.message)
          notice(currentRecovery.message,currentRecovery.state === 'failed');
        else if (resumed === 'phones' || resumed === 'mic') notice('裝置已重新連接。');
        else if (prior.state === 'waiting' && !prior.action && currentRecovery.state === 'ok') notice('OBS 已重新連接。');
        if (recovery.kind === 'mic' || resumed === 'mic') {
          armed = linked = false;
          state(resumed === 'mic' ? '等待 OBS' : currentRecovery.state === 'failed' ? '麥克風中斷' : '麥克風重連中');
          sync();
          return;
        }
        const reader = b.readers.length === 1 && b.readers[0];
        linked = !!reader && (!!exclusive || reader.state !== 'no_backup') && !b.rateMismatch;
        armed = !disarmed && b.armed;
        const label = !reader ? '尚未連接 OBS' : b.rateMismatch ? '取樣率不同' :
          reader.muteIntent ? '已靜音' : ({
            idle:'備援中', waiting_stable:'等待穩定', waiting_quiet:'等待停頓', processed:dry?'原音比較中':'處理中',
            locked_out:'已鎖定備援', no_backup:exclusive ? (armed?'等待穩定':'未傳送') : '未設定備援'
          }[reader.state] || '等待 OBS');
        state(label);
        sync();
      }
    } catch (e) {
      if (epoch !== session) return;
      await stop(temporary ? '' : exclusive ? '獨佔監聽已停止，請重新確認原裝置後再開啟。' : e.message).catch(()=>{});
      notice(e.message,true);
      return;
    } finally {
      if (epoch === session && running) timer = setTimeout(() => poll(epoch,tick+1),desk.open ? 125 : 1000);
    }
  }
  async function startShared(forTake = false) {
    try {
      if (!scanned) await refresh();
      if (!desk.open || !el('mic').value) throw Error('請選擇麥克風。');
      await call('select_devices',{input:el('mic').value});
      if (forTake) await call('bridge_disarm');
      await sendProfile(live);
      await call('start');
      recovery.reset();
      running = true;
      temporary = forTake;
      if (!forTake) guideStart(false);
      state(forTake ? '試聽中' : '等待 OBS');
      notice(forTake ? '試聽結束後會自動停止引擎。' : '已啟動，可先校準或使用耳機監聽。');
      poll(++session);
    } catch (e) {
      await stop().catch(()=>{});
      if (!forTake) guideStart(false,e);
      throw e;
    }
  }
  el('start').onclick = () => run(async () => {
    if (!running) return startShared();
    await stop();
    notice('引擎已停止。');
  });
  el('arm').onclick = () => run(async () => {
    await call(armed ? 'bridge_disarm' : 'bridge_arm');
    armed = !armed;
    resetCalibration();
    notice(armed ? '引擎穩定滿 10 秒後，OBS 將在停頓時切換。' :
      exclusive ? '已停止傳送混音，耳機仍在獨佔監聽。' : 'OBS 已要求切回備援。');
  });
  el('dry').onclick = () => run(async () => {
    await call('set_bypass',{target:'chain',bypass:!dry});
    dry = !dry;
    notice(dry ? '原音比較中，保留安全限幅。此操作會影響直播輸出。' : '已恢復效果。');
  });
  el('mic').onchange = () => {
    live={...live,gain:0};
    scenes.setGain(0);
    forgetDraft();
    resetCalibration();
    render();
    notice(el('mic').value ? '可直接錄一段試聽，或啟動引擎持續混音。' : '請先選擇麥克風。');
  };
  el('out').onchange = sync;
  el('refresh').onclick = () => run(refresh);
  el('reset').onclick = () => run(() => choose(selected < 0 ? lib.create(current.id) : profiles[selected]));
  el('user').onchange = () => run(() => el('user').value === '' ? choose(lib.create(current.id),-1) :
    choose(profiles[+el('user').value],+el('user').value,{absolute:true}));
  function persist(next,index) {
    if (next.length > 80) throw Error('最多可儲存 80 組個人預設');
    localStorage.setItem(storeKey,JSON.stringify(next));
    profiles.splice(0,profiles.length,...next);
    selected = index;
    render();
  }
  function edit(mode) {
    const remove = mode==='remove';
    const dlg = el('edit');
    el('edit-title').textContent = remove ? '刪除「'+profiles[selected].name+'」？' :
      mode === 'save' ? '另存個人預設' : '更新個人預設';
    el('label').value = mode === 'save' && selected >= 0 ? current.name.slice(0,28)+' 副本' : current.name;
    el('label').disabled = el('label').hidden = remove;
    el('ok').textContent = remove ? '刪除' : '儲存';
    dlg.returnValue = '';
    dlg.querySelector('form').onsubmit = event => {
      if (event.submitter?.value === 'cancel') return;
      event.preventDefault();
      dlg.close('ok');
      run(async () => {
        const next = profiles.slice();
        if (remove) {
          next.splice(selected,1);
          persist(next,-1);
          notice('已刪除，現在使用的音色暫時保留。');
        } else {
          const item = lib.clean({...current,name:el('label').value});
          const i = mode==='save' ? next.length : selected;
          if (next.some((p,j)=>j!==i && p.name===item.name)) throw Error('已有同名預設，請使用其他名稱。');
          next[i] = item;
          persist(next,i);
          current = lib.clean(item);
          if (draft) storeEdit(current);
          else {live=current;scenes.update(live,appliedScope);}
          render();
          notice('已儲存到此電腦。');
        }
      });
    };
    dlg.showModal();
    if (!remove) el('label').select();
    else dlg.querySelector('button[value="cancel"]').focus();
  }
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
    if (file.size>16384) throw Error('檔案過大');
    const item = lib.decode(await file.text());
    let name=item.name;
    for (let n=2; profiles.some(p=>p.name===name); n++) name=item.name.slice(0,27)+' '+n;
    persist([...profiles,{...item,name}],selected);
    notice('已匯入「'+name+'」，請從個人預設選取。');
  });
  // The dry take and all its renders stay in the engine. Only parameter
  // changes travel over IPC. Never retune or restart a live output here.
  const auditionLabels={raw:'原音',live:'目前音色',trial:'試調音色',a:'音色 A',b:'音色 B',solo:'齒音頻段'};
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
      if (ready) b.title=key==='raw'?'未套用音色的人聲':(key==='live'?live:editingTone(key)).name;
    }
    const action=el('take');
    action.disabled=busy || (!preview && (locked || dry));
    action.setAttribute('aria-pressed',String(!!preview));
    action.firstChild.nodeValue=recording?'取消錄音':playing?'停止試聽':ready?'重錄 5 秒':'錄音試聽 5 秒';
    el('clear').hidden=!ready;
    el('clear').disabled=busy;
    const status=recording?'正在錄音 · '+previewSeconds+' 秒':
      playing?('正在播放 · '+auditionLabels[audition]+' · '+previewSeconds+' 秒'):
      ready?'選擇音色回放，調整時只改試聽效果。':
      dry?(draft?'先結束試調，再按「恢復效果」即可錄音。':'請先按「恢復效果」，再錄音試聽。'):
      '錄一次乾聲，反覆比較同一句。';
    const note=el('take-note');
    if (note.textContent!==status) note.textContent=status;
    const hint=el('preview-note');
    const message=ready?(exclusive?'只回放到獨佔耳機。':'OBS 擷取桌面音訊時可能收到回放。')+
      (editableReplay?'':'更新人聲引擎後可循環與切換。'):'';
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
      if (id===take && err.code!=='invalid_state') notice('試聽更新失敗。'+err.message,true);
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
      if (hadAudio) notice('錄音已清除，保留音色 A 和 B。');
    } finally {render();}
  }
  async function recordTake() {
    if (audition) return endPreview();
    if (!el('mic').value) {
      notice('請先選擇麥克風。');
      return el('mic').focus();
    }
    if (held) {
      const previous=draft, activeSlot=slot, trial=scenes.trialTone();
      await clearTake();
      if (!desk.open) return;
      scenes.resetTrial(trial);
      draft=previous;
      switchSlot(activeSlot);
    }
    const id=++take;
    try {
      if (!running) await startShared(true);
      if (id!==take || !desk.open) return clearTake();
      const status=await call('status');
      if (id!==take || !desk.open) return clearTake();
      if (typeof status.previewTake!=='boolean') throw Error('請更新人聲引擎後再錄音。');
      editableReplay=typeof status.previewLoop==='boolean';
      await call('start_preview',{retain:true});
      if (id!==take || !desk.open) {
        await call('clear_preview').catch(()=>{});
        return clearTake();
      }
      audition='record';
      showPreview('recording',5);
      notice('請唱一句，錄完後自行選擇試聽音色。');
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
        if (!args.output) throw Error('請選擇試聽輸出裝置。');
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
    notice('試聽中 · '+auditionLabels[which]+'，直播音色不變。');
  }
  function endPreview() {
    if (audition==='record') return clearTake().then(()=>notice('已取消錄音，保留音色 A 和 B。'));
    ++take;
    audition='';
    showPreview('idle',0);
    return call('stop_preview').then(()=>notice('已停止回放，可繼續比較音色。'));
  }
  el('take').onclick=()=>run(recordTake);
  el('clear').onclick=()=>run(clearTake);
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
    notice(loop?'循環播放中，按「停止試聽」即可停止。':'播完這一輪後停止。');
  });

  const preflight = window.VocalPreflight.create();
  let healthAt = -Infinity, healthSession, healthPending = false;
  function collectLevels(m) { preflight.levels(session,m); }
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
    startError = error ? {mic,message:(mode ? '獨佔啟動失敗' : '啟動失敗')+' · '+
      (error.message || '請確認裝置與麥克風權限。')} : null;
  }
  el('mic').addEventListener('change',() => { startError = null; });
  function guideMode(isExclusive) {
    el('guide-exclusive').setAttribute('aria-pressed',String(isExclusive));
    el('guide-shared').setAttribute('aria-pressed',String(!isExclusive));
    el('guide-route').textContent = isExclusive
      ? '獨佔時，人聲與伴奏一起傳送。請另選備援，再到「耳機監聽」開啟獨佔。'
      : '一般監聽只送人聲。請分開擷取伴奏，用原麥克風備援。';
    el('backup-title').textContent = isExclusive ? '釋放主麥克風，另選備援' : '用原本的 OBS 麥克風備援';
    el('backup-how').textContent = isExclusive
      ? '先讓 OBS 釋放主麥克風，靜音仍會占用裝置。全域麥克風可在「設定 → 音訊」停用。有第二支麥克風，請用「來源 → ＋ → 音訊輸入擷取」加入並解除靜音，再到「聲嶼人聲 → 屬性 → 備援麥克風」選它。'
      : '在「備援麥克風」選原本的麥克風來源，保留濾鏡並解除靜音。若清單裡沒有，先在「來源 → ＋ → 音訊輸入擷取」加入麥克風，再回到「聲嶼人聲 → 屬性」選它。';
    el('backup-alert').textContent = isExclusive
      ? '第二支麥克風只能接替人聲。未設備援時，引擎中斷會讓人聲和伴奏都無聲。'
      : '聲嶼中斷時會自動切回原麥克風。待命時請勿手動勾回麥克風音軌，以免人聲重複。';
    el('arm-how').textContent = isExclusive
      ? '先停止一般引擎、關閉雙路輸出。選好麥克風和耳機，確認「獨佔低延遲監聽」後按「送混音到 OBS」。'
      : '選好麥克風，按「啟動引擎」。確認已連上 OBS 並設好備援後，按「送到 OBS」。';
    el('music-how').textContent = isExclusive
      ? '這一路已含伴奏，不必再擷取聲嶼的音樂。其他程式在這副耳機上會暫時無聲。'
      : '伴奏可用「來源 → ＋ → 應用程式音訊擷取」選聲嶼，或沿用桌面音訊，兩者擇一。直播前請確認沒有重複收到耳機監聽。';
    el('backup-check').textContent = isExclusive
      ? '有第二支麥克風時，按「停止傳送」測備援。未設備援時，停止傳送會讓這一路無聲。'
      : '直播前按「切回備援」，確認原本的麥克風接手，再按「送到 OBS」。切換前請等待引擎穩定並短暫停頓。';
  }
  const wireNotes = {
    restored: '接線已還原，原有來源已保留。',
    no_restore: '這個場景沒有可還原的接線紀錄。',
    outdated: '請先關閉 OBS，再安裝新版外掛。',
    offline: '請開啟已安裝外掛的 OBS，再讀取場景。',
    multiple: '開啟了多個支援接線的 OBS，請只保留一個再試。',
    live: '請先停止直播、錄影、重播緩衝和虛擬攝影機，再設定來源。',
    no_scene: '請先在 OBS 選好直播場景。',
    changed: '請按「重新檢查」確認新場景。',
    occupied: 'OBS 正占用主麥克風，獨佔模式需先釋放它。靜音無法釋放裝置。',
    other_mic: 'OBS 正在使用另一支麥克風。請核對選擇，以免重複收音。',
    check_mic: '已有同裝置來源。請確認它只有一個、正在收音、未靜音且未開 OBS 監聽。',
    conflict: '已有其他人聲接線，已保留原設定。請展開手動接線說明。',
    device: '找不到麥克風。請關閉檢查視窗，重新整理裝置。',
    uncertain: 'OBS 沒有回覆。請重新讀取場景並核對來源。',
    solo: '已設定人聲，不使用備援。引擎中斷時會無聲。',
    busy: '正在讀取 OBS，請稍後再試。',
    created: '已新增專用備援麥克風並接好人聲，備援不會單獨輸出。',
    linked: '已接好人聲，沿用 OBS 原有的麥克風和濾鏡。',
    already: '來源和備援已設定，無需重複新增。'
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
    const failure = !running && startError?.mic === mic ? startError.message : '';
    const checkMode=checkExclusive();
    const report = preflight.snapshot({key:session,active:running && !temporary,mic,obs:target,
      exclusive:checkMode,
      dry,armed,recovery,startError:failure});
    el('signal-engine').textContent = running && temporary ? '試聽中 · 未傳送' : report.signal.engine;
    el('signal-plugin').textContent = report.signal.plugin;
    const summary = el('check-summary');
    if (summary.textContent !== report.summary) summary.textContent = report.summary;
    summary.toggleAttribute('data-alert',!!report.issues);
    for (const [id,row] of Object.entries(report.rows)) {
      const node = el('check-'+id);
      node.dataset.state = row.state;
      node.dataset.label = {ok:'正常',warn:'注意',wait:'待測'}[row.state];
      node.textContent = row.text;
    }
    const start = el('check-start'), retry = el('check-retry'), go = el('check-go');
    start.hidden = running || !mic || checkMode || !!recovery.action;
    start.textContent = failure ? '重試麥克風' : '啟動引擎檢查收音';
    start.disabled = busy || wiring || installing;
    go.hidden = running || !!recovery.action || (!!mic && !checkMode && !failure);
    go.disabled = start.disabled;
    go.textContent = mic && checkMode ? '前往耳機監聽' : '選擇麥克風';
    retry.hidden = !recovery.action;
    retry.textContent = recovery.action || '';
    retry.disabled = busy || wiring;
    el('check-actions').hidden = start.hidden && retry.hidden && go.hidden;
    const c = report.counts;
    el('stats').hidden = !c;
    if (c) {
      el('stats-audio').textContent = '引擎缺樣或溢位 '+c.audio+' · 監聽異常 '+c.monitor+' · OBS 缺樣 '+c.obs+' · 備援缺樣 '+c.backup+' · 備援切換 '+c.swaps;
      el('stats-music').textContent = 'OBS 中斷 '+c.recovery+' · 引擎重啟 '+c.restarts+' · 檢查中斷 '+c.gaps+
        (exclusive && report.musicCorrection != null ? ' · 伴奏校正 '+report.musicCorrection+' ppm'
          : report.drift == null ? '' : ' · 時鐘偏差 '+report.drift+' ppm')+
        (exclusive ? ' · 伴奏重緩衝 '+c.rebuffers+' · 裁切 '+c.trims : '')+
        (c.skipped ? ' · 忙碌略過 '+c.skipped+' 包伴奏' : '');
    }
    return report;
  }
  function canSetUp(info) {
    // An unbound manual source may accept a new backup. A previous automatic
    // setup must first be undone, so its original receipt isn't overwritten.
    return info?.code === 'ready' && !info.live && (info.bridge === 'missing' ||
      (info.bridge === 'ok' && info.backup === 'none' && !info.canRestore));
  }
  function renderSetup() {
    const {stopping} = paintChecks();
    const mode = exclusiveGuide(), mic = el('mic'), ready = target?.code === 'ready';
    const solo = mode && spare.value === 'none';
    const done = ['created','linked','already','solo','restored'].includes(note);
    const show = ready || installed || ['live','multiple','changed'].includes(target?.code);
    el('wiring').hidden = !show;
    el('plugin-row').hidden = ready || target?.code === 'unsupported' || (show && !installed);
    el('guide-exclusive').disabled = el('guide-shared').disabled = wiring;
    el('recheck').disabled = wiring || installing;
    el('scene').textContent = ready ? 'OBS 場景「'+target.scene+'」' : 'OBS 來源與備援';
    const undo = el('restore'), explain = el('restore-note');
    undo.hidden = !ready || !target.canRestore || target.live;
    undo.disabled = wiring || armed || stopping || busy || installing;
    explain.hidden = undo.hidden;
    explain.toggleAttribute('data-alert',armed);
    explain.textContent = armed ? '請先回混音台按「'+el('arm').textContent+'」，再還原接線。'
      : stopping ? '外掛正在切換，完成後即可還原。'
      : '移除聲嶼自動新增的來源，保留原有來源並還原音軌。';
    if (!show) return;
    const btn = el('wire');
    const writable = canSetUp(target);
    const connected = ready && !writable;
    const hint = !mic.value ? '請先關閉檢查視窗，選擇主麥克風。'
      : running && !!exclusive !== mode ? '請切回使用中的監聽模式，或先停止引擎。'
      : mode && !spare.value ? '請選擇第二支麥克風，或明確選擇不使用備援。' : '';
    spare.hidden = !writable || !mode || !mic.value;
    spare.disabled = wiring;
    btn.disabled = wiring || busy || !!hint || (solo && target?.bridge === 'ok');
    btn.hidden = !writable;
    el('wire-label').textContent = wiring ? '設定中…' : solo ? '只設定人聲'
      : target?.bridge === 'ok' ? '設定備援' : '設定來源與備援';
    const name = Array.from(mic.options).find(opt => opt.value && opt.value.toLowerCase() === target?.backupDevice?.toLowerCase());
    const label = connected ? name?.textContent : !mode && writable && mic.value ? mic.selectedOptions[0]?.textContent : '';
    el('target').textContent = label ? (connected ? '目前備援 · ' : '預定備援 · ')+label : '';
    const message = el('wire-note');
    message.toggleAttribute('data-alert',!!note && !done);
    message.textContent = wiring ? '正在核對 OBS 場景…'
      : !ready ? wireNotes[target?.code] || wireNotes.offline : target.live ? 'OBS 輸出中，僅檢查，不更改接線。'
      : note ? wireNotes[note] || '設定未完成，請確認 OBS 外掛與來源。'
      : connected ? (undo.hidden ? '已有接線，保留目前設定。' : '') : hint ||
        (solo ? '只建立人聲來源，不會自動切回麥克風。' : '會啟用選定的麥克風收音。沿用現有來源，若沒有就新增一個。');
  }
  // The dialog follows levels, never a different write target. A scene or PID
  // change requires an explicit refresh before setup or undo becomes available.
  async function probeScene() {
    if (!guide.open || installing || wiring || probing) return;
    const read = guideRead;
    probing = true;
    let info;
    try { info = await call('check_obs_scene'); }
    catch (e) { info = {code:e.code === 'unsupported' ? 'unsupported' : 'offline'}; }
    if (read !== guideRead) return;
    probing = false;
    if (info.code === 'ready') {
      if (!pinned) pinned = info.target;
      if (pinned !== info.target) info = {code:'changed'};
    }
    if (info.code !== 'ready' || target?.bridge !== info.bridge) note = '';
    target = info;
    if (running && !temporary) preflight.updateRoute(session,info);
    renderSetup();
  }
  function resetRead() {
    ++guideRead;
    probing = false;
    target = null;
    note = pinned = '';
  }
  guide.onclose = () => {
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
  async function changeScene(event,restore) {
    if (!event.isTrusted || !guide.open || wiring || installing || busy || target?.code !== 'ready' || target.live) return;
    const input = el('mic').value, mode = exclusiveGuide();
    if (restore ? !target.canRestore || armed : !canSetUp(target) || !input ||
        (running && !!exclusive !== mode) || (mode && !spare.value)) return;
    const backup = !mode ? input : spare.value === 'none' ? '' : spare.value;
    const read = ++guideRead;
    probing = false;
    wiring = true;
    renderSetup();
    const scene = target.target;
    const finishRestore = restore ? preflight.beginRestore(session,scene) : null;
    let code;
    try {
      const response = restore ? await call('restore_obs_scene',{target:target.target})
        : await call('setup_obs_scene',{input,backup,exclusive:mode,target:target.target});
      code = response.code;
    } catch { code = 'uncertain'; }
    finishRestore?.(code === 'restored');
    if (code === 'restored') {
      configuredGuide = null;
      notice('已還原 OBS 接線，原有來源已保留。');
    }
    if (['linked','created','already','solo'].includes(code)) {
      preferredGuide = configuredGuide = {mic:input,mode,target:scene};
    }
    wiring = false;
    if (read !== guideRead) return probeScene();
    target = null;
    await probeScene();
    if (read !== guideRead) return;
    note = code;
    renderSetup();
  }
  el('wire').onclick = event => changeScene(event,false);
  el('restore').onclick = event => changeScene(event,true);
  const pluginNotes = {
    absent: '先關閉 OBS。適用 Windows 標準安裝版。',
    different: '版本或檔案不同。請先關閉 OBS，安裝前會備份舊版。',
    installed: '已安裝聲嶼人聲外掛。',
    installing: '正在安裝並核對外掛檔案…',
    busy: '正在安裝，請稍後重新開啟教學確認。',
    outdated: '請完整退出並重新開啟聲嶼，或使用下方的手動安裝。',
    obs_open: '請完全關閉 OBS（包含系統匣），再按一次安裝。',
    missing: '此版本未附安裝檔，請使用含聲嶼人聲外掛的 Windows 版。',
    unavailable: '沒有外掛資料夾的存取權限，請改用下方的手動安裝。',
    verify_failed: '外掛檔案核對失敗，請重新安裝。',
    install_failed: '無法完成安裝，請改用下方的手動安裝。'
  };
  let installing = false, guideRead = 0;
  function pluginStatus(key) {
    installed = key === 'installed';
    renderSetup();
    const button = el('install-obs');
    button.hidden = ['installed','missing','unavailable','checking','outdated','busy'].includes(key);
    button.disabled = key === 'installing';
    el('install-label').textContent = key === 'installing' ? '安裝中…'
      : key === 'different' ? '重新安裝外掛' : '安裝 OBS 外掛';
    el('kit-note').textContent = key === 'checking' ? '正在檢查外掛…' : pluginNotes[key] || pluginNotes.install_failed;
    el('kit-note').toggleAttribute('data-alert',['obs_open','unavailable','verify_failed','install_failed'].includes(key));
  }
  el('install-obs').onclick = async event => {
    if (!event.isTrusted || installing || !guide.open) return;
    installing = true;
    pluginStatus('installing');
    try {
      const result = await call('install_obs_plugin');
      pluginStatus(result.pluginState);
    } catch (e) {
      pluginStatus('install_failed');
      el('kit-note').textContent = e.message;
    } finally { installing = false; }
  };
  el('guide-close').onclick = () => guide.close();
  for (const mode of [false,true]) el(mode ? 'guide-exclusive' : 'guide-shared').onclick = () => {
    note = '';
    preferredGuide = {mic:el('mic').value,mode};
    guideMode(mode);
    renderSetup();
  };
  el('how').onclick = async () => {
    resetRead();
    el('stats').open = false;
    el('manual').open = false;
    spare.replaceChildren(new Option('選擇另一支備援麥克風',''));
    for (const opt of el('mic').options) {
      if (opt.value && opt.value !== el('mic').value) spare.add(new Option(opt.text, opt.value));
    }
    spare.add(new Option('不使用備援（中斷時無聲）','none'));
    guideMode(running ? !!exclusive : preferredGuide?.mic === el('mic').value ? preferredGuide.mode : false);
    el('copy').textContent = '複製頻道';
    el('copy').disabled = true;
    const read = ++guideRead;
    el('install').hidden = true;
    pluginStatus(installing ? 'installing' : 'checking');
    guide.showModal();
    guideTimer = setInterval(() => { if (guide.open) void probeScene(); },1000);
    guide.querySelector('.vx-guide-body').scrollTop=0;
    try {
      const info = await call('obs_guide');
      if (read !== guideRead) return;
      guideChannel = info.channel;
      el('channel').textContent = guideChannel;
      el('copy').disabled = !guideChannel;
      el('install').hidden = !info.installer;
      if (!installing) {
        pluginStatus(info.pluginState || (info.installer ? 'outdated' : 'missing'));
        void probeScene();
      }
    } catch (_) {
      if (read !== guideRead) return;
      el('channel').textContent = '讀取失敗，請重新開啟桌面版';
      if (!installing) pluginStatus('missing');
    }
  };
  el('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(guideChannel); el('copy').textContent = '已複製'; }
    catch (_) { el('copy').textContent = '請選取頻道名稱複製'; }
  };
  el('install').onclick = async () => {
    try { await call('reveal_obs_plugin'); }
    catch (e) { el('kit-note').textContent = e.message; }
  };
  entry.onclick = () => {
    showHotkeys();
    el('quick-label').hidden=false;
    desk.showModal();
    if (!running) run(refresh);
  };
  el('close').onclick = () => desk.close();
  desk.onclose = () => {
    if (held || audition || draft) clearTake().catch(()=>{}).finally(sync);
    else if (preview) endPreview().catch(()=>{}).finally(sync);
    resetCalibration();
    analysis.reset();
    if (exclusive && !running) exclusive.error = '已取消獨佔監聽。';
    if (!running) call('shutdown').catch(()=>{});
  };
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || '[]');
    profiles.push(...saved.slice(0,80).map(lib.clean));
  } catch { notice('無法讀取個人預設。',true); }
  balance(null);
  render();
})();
