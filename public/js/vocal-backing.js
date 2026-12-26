// Pitch correction sends the voice to viewers a little late. The singer's
// headphones must not wait, so only the audience's copy of the backing is held
// back: inside the app when it has its own output, otherwise through the sync
// offset of the OBS source that captures it.
(function(root, factory) {
  'use strict';
  if (typeof module === 'object') module.exports = factory();
  else if (root.electronVocal) root.VocalBacking = factory();
})(globalThis, function() {
  'use strict';
  // The record of what was changed lives in OBS, next to the change itself. The
  // browser's own storage reaches the disk minutes later, too late for a crash.
  const slot = {realm:'OBS_WEBSOCKET_DATA_REALM_GLOBAL',slotName:'elitesand.vocal.backing.1'};
  const holdMs = 2500;      // an engine restart must not move the backing twice
  const recheckMs = 15000;  // sources can be added, muted or swapped while live
  const lowest = -950, highest = 20000; // OBS rejects anything outside

  // OBS stores "title:class:exe" with ':' and '#' escaped.
  function isPanel(window) {
    const part = String(window || '').split(':').map(v => v.replace(/#3A/gi,':').replace(/#22/g,'#'));
    if (part.length !== 3) return false;
    return /^elitesand pro\.exe$/i.test(part[2]) || (/^electron\.exe$/i.test(part[2]) && /Elitesand Pro/i.test(part[0]));
  }

  // Sources holding the backing. One that captures only this app is certain;
  // whole-device captures are used when there is none.
  function candidates(sources) {
    const pick = list => {
      const app = list.filter(s => s.app);
      return app.length ? app : list;
    };
    const heard = sources.filter(s => !s.muted);
    return pick(heard.length ? heard : sources);
  }

  function create({request, connected, dual, changed = () => {},
    pause = ms => new Promise(done => setTimeout(done,ms)),
    later = (fn,ms) => setTimeout(fn,ms), cancel = id => clearTimeout(id)}) {
    // Written before each change: {id,name,ms,base,applied,confirmed,undo}
    let journal = [], choice = '', loaded = false, chosen = null;
    let delay = 0, target = 0, live = false, route = '', hold = null, recheck = null;
    let busy = false, again = false, fresh = false, failed = false, leaving = false;
    let view = {way:'none',names:[],shared:false,options:[],choice:'',ms:0,live:false};

    async function load() {
      const saved = (await request('GetPersistentData',slot)).slotValue || {};
      journal = Array.isArray(saved.journal)
        ? saved.journal.filter(e => e?.id && Number.isFinite(e.base) && Number.isFinite(e.applied)) : [];
      choice = typeof saved.choice === 'string' ? saved.choice : '';
      loaded = true;
    }
    const save = () => request('SetPersistentData',{...slot,slotValue:{journal,choice}});
    function drop(entry) { journal.splice(journal.indexOf(entry),1); return save(); }
    function show(next) {
      const full = {names:[],shared:false,options:[],choice,ms:delay,live,...next};
      if (JSON.stringify(full) === JSON.stringify(view)) return;
      view = full;
      changed();
    }
    const seen = new Map(); // last value read back from OBS
    const offset = async id => (await request('GetInputAudioSyncOffset',{inputUuid:id})).inputAudioSyncOffset;
    const set = (id,ms) => request('SetInputAudioSyncOffset',{inputUuid:id,inputAudioSyncOffset:ms});
    async function write(id,ms) {
      if (leaving) throw Error('closing');
      await set(id,ms);
    }

    // OBS shows a change away from zero but keeps playing the source unshifted
    // (measured on 32.2). Once it has played a little at 1 ms, changes are heard.
    async function move(id,from,to) {
      if (from === 0 && to !== 0) { await write(id,1); await pause(250); }
      await write(id,to);
    }

    async function sources() {
      const {inputs = []} = await request('GetInputList');
      const found = [];
      for (const i of inputs) {
        const kind = i.unversionedInputKind || i.inputKind;
        if (!i.inputUuid || !['wasapi_output_capture','wasapi_process_output_capture'].includes(kind)) continue;
        const app = kind === 'wasapi_process_output_capture';
        try {
          if (app && !isPanel((await request('GetInputSettings',{inputUuid:i.inputUuid})).inputSettings?.window)) continue;
          const {inputMuted} = await request('GetInputMute',{inputUuid:i.inputUuid});
          found.push({id:i.inputUuid,name:i.inputName,app,muted:!!inputMuted});
        } catch (e) { if (!e?.code) throw e; /* Removed meanwhile. */ }
      }
      return {found,all:new Set(inputs.map(i => i.inputUuid))};
    }

    // An interrupted write either happened or it did not; the value tells which.
    async function settle(entry) {
      const now = await offset(entry.id);
      seen.set(entry.id,now);
      if (entry.undo !== undefined) {
        if (now === entry.undo) { await drop(entry); return null; }
        delete entry.undo;
      } else if (!entry.confirmed) {
        if (now !== entry.base + entry.applied) {
          if (entry.base === 0 && now === 1) await write(entry.id,0); // stopped halfway in move()
          await drop(entry);
          return null;
        }
        entry.confirmed = true;
      } else return now;
      await save();
      return now;
    }
    async function undo(entry) {
      const now = await settle(entry);
      if (now === null) return;
      // Back at the original or at zero: someone already took it out by hand.
      if (now !== entry.base + entry.applied && (now === entry.base || now === 0)) return drop(entry);
      entry.undo = Math.max(lowest,now - entry.applied);
      await save();
      await move(entry.id,now,entry.undo);
      await drop(entry);
    }
    async function apply(source,ms) {
      const base = await offset(source.id);
      const applied = Math.min(ms,highest - base);
      if (!(applied > 0)) return;
      const entry = {id:source.id,name:source.name,ms,base,applied,confirmed:false};
      journal.push(entry);
      journal.splice(0,journal.length - 20); // records of sources deleted long ago
      await save(); // no record, no way back: a failure here leaves OBS alone
      await move(source.id,base,applied + base);
      entry.confirmed = true;
      seen.set(entry.id,base + applied);
      await save();
    }

    async function pass() {
      const own = dual.enabled();
      dual.set(own ? target : 0);
      const wanted = own ? 0 : target;
      if (own && delay) show({way:dual.active() ? 'dual' : 'manual'});
      else if (!delay) show({way:'none'});
      if (!connected()) {
        if (delay && !own) show({way:'offline'});
        return;
      }
      if (!loaded) await load();
      if (chosen !== null) { choice = chosen; await save(); chosen = null; }
      if (!journal.length && (own || !(delay || target))) return;
      const {found,all} = await sources();
      let use = own || !(delay || target) ? [] : candidates(found), options = [];
      if (use[0]?.app === false && (use.length > 1 || choice === 'none')) {
        options = use.map(({id,name}) => ({id,name}));
        use = use.filter(s => s.id === choice);
      }
      const ids = wanted ? use.map(s => s.id) : [];
      for (const entry of [...journal]) {
        // Another scene collection may be loaded; its turn comes later.
        if (!all.has(entry.id)) continue;
        if (!ids.includes(entry.id) || entry.ms !== wanted) { await undo(entry); continue; }
        // OBS closed without saving, so the source came back unshifted. While
        // connected the same reading means the user took it out: leave it.
        if (await settle(entry) === entry.base && fresh) await drop(entry);
      }
      for (const s of use) if (wanted && !journal.some(e => e.id === s.id)) await apply(s,wanted);
      fresh = false;
      if (own || !delay) return;
      const known = use.filter(s => !wanted || journal.some(e => e.id === s.id && seen.get(e.id) !== e.base));
      show({way:known.length ? 'obs' : options.length && choice !== 'none' ? 'choose' : 'manual',
        names:known.map(s => s.name),shared:known.some(s => !s.app),options});
    }
    async function run() {
      if (leaving) return;
      if (busy) { again = true; return; }
      busy = true;
      do {
        again = false;
        try { await pass(); failed = false; }
        catch { failed = true; loaded = false; if (delay && !dual.enabled()) show({way:connected() ? 'manual' : 'offline'}); }
      } while (again && !leaving);
      busy = false;
      cancel(recheck);
      recheck = delay || failed ? later(run,recheckMs) : null;
    }

    return {
      state:() => view,
      // ms: how late the voice is. onAir: viewers are hearing that voice now.
      // Called about once a second, so a switched output is noticed here too.
      update(ms,onAir) {
        const need = onAir ? ms : 0;
        const now = dual.enabled() ? 'own '+dual.active() : '';
        if (ms === delay && onAir === live && (now === route || !(delay || target))) return;
        route = now;
        delay = ms;
        live = onAir;
        if (need) { cancel(hold); hold = null; target = need; }
        else if (target && !hold) hold = later(() => { hold = null; target = 0; run(); },holdMs);
        run();
      },
      // OBS connected or dropped.
      refresh(reconnected = false) {
        if (reconnected) { fresh = true; loaded = false; }
        if (reconnected || delay || target) run();
      },
      choose(id) {
        chosen = String(id || '');
        run();
      },
      // Last chance while the page closes. Nothing can be awaited here; the
      // next start finds the source back at its base and drops the record.
      leave() {
        if (!connected()) return;
        // The engine stopping must not start another pass that shifts it again.
        leaving = true;
        later(() => { leaving = false; fresh = true; run(); },recheckMs); // it stayed open after all
        for (const entry of journal) {
          // Edited by hand: the next start works out what to keep.
          if (!entry.confirmed || entry.undo !== undefined || seen.get(entry.id) !== entry.base + entry.applied) continue;
          Promise.resolve(set(entry.id,entry.base)).catch(() => {});
        }
      },
    };
  }
  return {create,candidates,isPanel};
});
