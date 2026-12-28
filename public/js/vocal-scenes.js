// Local mixer automation. Only the main player's events participate; the BGM
// source and the transport of the five-second audition are independent.
(function(root, factory) {
  'use strict';
  if (typeof module === 'object') module.exports = factory(require('./vocal-library'));
  else if (root.electronVocal) root.VocalScenes = factory(root.VocalLibrary).create();
})(globalThis, function(lib) {
  'use strict';
  const vx = (key,tw,vars) => globalThis.I18n?.vocal?.(key,tw,vars) ?? tw.replace(/\{(\w+)\}/g,(_,k)=>vars?.[k]??_);
  const clean = lib.clean;
  const modes = ['quick','simple','pro'];
  const roles = ['auto','talk','sing'];
  const key = 'elitesand.vocal.scenes.1';
  const isSlot = id=>id==='a' || id==='b';
  // Roles keep an applied copy, so editing a linked audition never changes a live bus.
  const tone = p=>clean({...p,gain:0});
  const sameTone = (a,b)=>JSON.stringify({...a,gain:0})===JSON.stringify({...b,gain:0});
  function validId(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= 256 && !/[\0-\x1f]/.test(id);
  }
  function create(storage) {
    let track = null, playing = false, auto = false, manual = 'auto', mode = 'simple';
    let global = lib.create('singing'), talk = lib.create('speech'), sing = null;
    let slots = {a:tone(talk),b:tone(global)}, links = {talk:'',sing:''};
    let songs = new Map(), listener, problem = '', writeIssue = null;
    const noSpace = () => vx('scene.noSpace','儲存空間不足，音色變更只在這次有效。');
    const saveFailed = () => vx('scene.saveFailed','混音設定未儲存到此裝置，變更只在本次有效。請檢查儲存空間與寫入權限。');
    function decode(text) {
      const o = JSON.parse(text);
      if (o?.version !== 1 || !modes.includes(o.mode) || typeof o.auto !== 'boolean' ||
          !Array.isArray(o.songs) || o.songs.length > 500) throw Error(vx('scene.badSettings','音色設定格式錯誤'));
      const profiles = [clean(o.global),clean(o.talk),o.sing && clean(o.sing)];
      const table = new Map(o.songs.map(([id, item]) => {
        if (!validId(id)) throw Error(vx('scene.badId','歌曲代碼不正確'));
        return [id,clean(item)];
      }));
      const bank = o.slots === undefined ? {a:tone(profiles[1]),b:tone(profiles[2] || profiles[0])}
        : {a:tone(o.slots.a),b:tone(o.slots.b)};
      const refs = {talk:o.links?.talk ?? '',sing:o.links?.sing ?? ''};
      if (Object.values(refs).some(v=>v!=='' && !isSlot(v)) || (refs.sing && !profiles[2]))
        throw Error(vx('scene.badRouting','音色指派格式錯誤'));
      [global,talk,sing] = profiles;
      slots = bank;
      links = refs;
      songs = table;
      auto = o.auto;
      mode = o.mode;
    }
    let prior, primaryRead = false;
    const storageWarning = () => primaryRead ? '' : vx('scene.readOnly','無法讀取原有混音設定。本次混音設定不會存回，請重新啟動聲嶼再試。');
    try {
      storage ??= globalThis.localStorage;
      prior = storage?.getItem(key);
      primaryRead = true;
      if (prior) decode(prior);
    } catch {
      prior = null;
      problem = ()=> vx('scene.useDefault','無法讀取混音設定，已使用內建音色。');
      try {
        const last = storage.getItem(key+'.good');
        if (last) { decode(last); prior = last; problem = ()=> vx('scene.backup','混音設定損毀，已還原上次備份。'); }
      } catch { /* Keep the safe defaults. */ }
      if (!primaryRead) problem = storageWarning;
    }
    function save() {
      if (!primaryRead) return; // An unread primary may be newer than the fallback.
      try {
        const data = JSON.stringify({version:1,mode,auto,global,talk,sing,slots,links,songs:[...songs]});
        if (prior === data) return;
        if (prior) storage?.setItem(key+'.good',prior);
        storage?.setItem(key,data);
        prior = data;
      } catch (error) {
        return error?.name === 'QuotaExceededError' ? noSpace : saveFailed;
      }
    }
    function saveChanges() {
      // An exact match to the last durable settings is also a successful recovery.
      const previous = writeIssue;
      writeIssue = save() || null;
      if (writeIssue) problem = writeIssue;
      else if (previous && problem === previous) problem = '';
    }
    function role() { return !auto ? 'global' : manual !== 'auto' ? manual : playing ? 'sing' : 'talk'; }
    function scope() {
      const r = role();
      return r === 'sing' && songs.has(track?.id) ? 'song:'+track.id : r;
    }
    function read() {
      if (role() === 'talk') return clean({...talk,gain:global.gain});
      const p = role() === 'sing' ? songs.get(track?.id) || sing || global : global;
      return clean({...p,gain:global.gain});
    }
    function snapshot() {
      return {auto,manual,mode,track,playing,bound:songs.has(track?.id),scope:scope(),role:role(),profile:read()};
    }
    function change(fn) {
      const before = scope();
      fn();
      saveChanges();
      listener?.(snapshot(), before !== scope());
    }
    function choices() {
      const atGain = p=>clean({...p,gain:global.gain});
      return {global:atGain(global),talk:atGain(talk),sing:sing && atGain(sing),
        slots:{a:atGain(slots.a),b:atGain(slots.b)},links:{...links}};
    }
    // History covers tone edits and their bindings, never the microphone gain,
    // transport, device or OBS state. Only snapshot the fields touched by an edit.
    // A recording starts with a private working copy. Never persist it or
    // overwrite either named A/B slot when browsing factory presets.
    let trial=null;
    const histories = Object.fromEntries(['live','a','b','trial'].map(id=>[id,{undo:[],redo:[]}]));
    const historyFor=kind=>histories[isSlot(kind)||kind==='trial'?kind:'live'];
    function capture(keys) {
      return keys.map(k=>{
        if (k==='trial') return [k,trial];
        if (k==='global') return [k,tone(global)];
        if (k==='talk' || k==='sing') {
          const p=k==='talk'?talk:sing;
          return [k,p && tone(p),links[k]];
        }
        if (k.startsWith('slot:')) return [k,slots[k.slice(5)]];
        return [k,songs.get(k.slice(5))];
      });
    }
    function edit(keys,label,fn) {
      const before=capture(keys), previous=scope();
      fn();
      const after=capture(keys);
      if (JSON.stringify(before)!==JSON.stringify(after)) {
        const first=keys[0];
        const h=historyFor(first.startsWith('slot:')?first.slice(5):first);
        h.undo.push({label,before,after});
        if (h.undo.length>40) h.undo.shift();
        h.redo.length=0;
      }
      if (keys[0]!=='trial') {
        saveChanges();
        listener?.(snapshot(),previous!==scope());
      }
    }
    // Resolve history labels when displayed, including edits made in a different UI language.
    function history(kind='live') {
      const h=historyFor(kind);
      return {undo:h.undo.at(-1)?.label(),redo:h.redo.at(-1)?.label()};
    }
    function travel(dir,kind='live') {
      if (dir!=='undo' && dir!=='redo') throw Error(vx('scene.badHistory','無效的復原操作。'));
      const h=historyFor(kind);
      const action=h[dir].at(-1);
      if (!action) return;
      const entries=dir==='undo'?action.before:action.after;
      const restore=()=>{
        for (const [k,p,ref] of entries) {
          if (k==='trial') trial=p;
          else if (k==='global') global={...p,gain:global.gain};
          else if (k==='talk') { talk=p; links.talk=ref; }
          else if (k==='sing') { sing=p; links.sing=ref; }
          else if (k.startsWith('slot:')) slots[k.slice(5)]=p;
          else if (p) songs.set(k.slice(5),p);
          else songs.delete(k.slice(5));
        }
        h[dir].pop();
        h[dir==='undo'?'redo':'undo'].push(action);
      };
      if (kind==='trial') restore(); else change(restore);
      return action.label();
    }
    function setSlot(id, profile) {
      if (!isSlot(id)) throw Error(vx('scene.needSlot','請選擇音色 A 或 B。'));
      edit(['slot:'+id],()=>vx('scene.slot','音色 {slot}',{slot:id.toUpperCase()}),()=>{slots[id]=tone(profile);});
    }
    function pending(id) {
      return ['talk','sing'].filter(r=>links[r]===id && !sameTone(r==='talk'?talk:sing,slots[id]));
    }
    function assign(target, value) {
      if (target!=='talk' && target!=='sing') throw Error(vx('scene.needRole','請選擇講話或唱歌。'));
      const ref=isSlot(value)?value:'';
      const p=ref ? tone(slots[ref]) : target==='sing' && value===null ? null : tone(value);
      edit([target],()=>target==='talk'?vx('scene.talkPreset','講話音色'):vx('scene.singPreset','唱歌音色'),()=>{
        links[target]=ref;
        if (target==='talk') talk=p;
        else sing=p;
      });
    }
    function publish(id) {
      if (!isSlot(id)) throw Error(vx('scene.needSlot','請選擇音色 A 或 B。'));
      const roles=pending(id);
      if (!roles.length) return;
      edit(roles,()=>vx('scene.publish','套用音色 {slot}',{slot:id.toUpperCase()}),()=>{
        if (links.talk===id) talk=tone(slots[id]);
        if (links.sing===id) sing=tone(slots[id]);
      });
    }
    function update(profile, target = scope(), targetTrack = track) {
      const p = clean(profile);
      // A history entry may be shown after playback has moved to another song.
      // Only name the original song when its identity matches this edit.
      const title=target.startsWith('song:') && targetTrack?.id===target.slice(5) ? targetTrack.title : '';
      const label=()=>({
        talk:vx('scene.talkPreset','講話音色'),
        sing:vx('scene.singPreset','唱歌音色'),
        global:vx('scene.globalPreset','全域音色')
      }[target] || (title ? vx('scene.songPresetTitle','單曲「{title}」音色',{title}) : vx('scene.songPreset','單曲音色')));
      if (target.startsWith('song:') && !songs.has(target.slice(5))) return;
      edit([target],label,()=>{
        const changed=target==='sing' && !sameTone(sing || global,p);
        global.gain = p.gain;
        if (target === 'global') global = p;
        else if (target === 'talk' && !sameTone(talk,p)) { links.talk=''; talk=tone(p); }
        else if (changed) { links.sing=''; sing=tone(p); }
        else if (target.startsWith('song:')) songs.set(target.slice(5),tone(p));
      });
    }
    function syncWithPlayback(on, reason, song) {
      const id = String(song?.id ?? '');
      const next = reason === 'end' || !validId(id) ? null : {id,title:String(song.title || id).slice(0,200)};
      const play = !!on && reason !== 'end';
      if (play === playing && track?.id === next?.id && track?.title === next?.title) return;
      const before = scope();
      playing = play;
      track = next;
      listener?.(snapshot(), before !== scope());
    }
    return {
      syncWithPlayback, snapshot, update, choices, setSlot, assign, pending, publish, sameTone, history, travel,
      storageWarning, hasSettings:()=>!!prior,
      resetTrial(profile) {
        trial=profile?tone(profile):null;
        histories.trial.undo.length=histories.trial.redo.length=0;
      },
      trialTone:()=>trial && clean({...trial,gain:global.gain}),
      setTrial(profile) {
        if (trial) edit(['trial'],()=>vx('scene.trialPreset','試調音色'),()=>{trial=tone(profile);});
      },
      setGain(db) {
        const p=clean({...global,gain:db});
        if (global.gain!==p.gain) change(()=>{global=p;});
      },
      songTone() {
        const p=songs.get(track?.id);
        return p && clean({...p,gain:global.gain});
      },
      switchRole(value) {
        if (roles.includes(value)) change(()=>{auto=true;manual=value;});
      },
      subscribe(fn) { listener = fn; },
      saveWarning: () => writeIssue ? writeIssue() : '',
      message() { const issue = problem; problem = ''; return issue ? issue() : ''; },
      mode(value) { if (modes.includes(value)) change(()=>{mode = value;}); },
      enable(value) { change(()=>{ auto = !!value; manual = 'auto'; }); },
      override(value) { if (auto && roles.includes(value)) change(()=>{manual = value;}); },
      bind(profile, activate=true) {
        if (!track) throw Error(vx('scene.needSong','請先載入歌曲。'));
        if (!songs.has(track.id) && songs.size >= 500) throw Error(vx('scene.limit','單曲音色已達 500 首。'));
        const p = tone(profile);
        const title=track.title;
        edit(['song:'+track.id],()=>vx('scene.bindTitle','單曲「{title}」',{title}),()=>{
          songs.set(track.id,p);
          if (activate) auto=true;
        });
      },
      unbind() {
        if (!track) return;
        const title=track.title;
        edit(['song:'+track.id],()=>vx('scene.unbindTitle','解除「{title}」',{title}),()=>songs.delete(track.id));
      },
    };
  }
  return {create,sameTone};
});
