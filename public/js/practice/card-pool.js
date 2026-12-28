// The editor only simulates odds. Issuing and viewer inventory live on the server.
(() => {
  'use strict';
  const max = 6;
  const blank = () => ({ id: '', name: '', startAt: '', endAt: '', entries: [] });
  // Keep a draft independent of pause/resume and never send the server's
  // historical cap records back as user-editable settings.
  const editable = pool => pool && ({
    id: pool.id, name: pool.name, startAt: pool.startAt, endAt: pool.endAt, entries: pool.entries,
  });
  const removed = new Map();
  const savedRow = (pool, id) => pool?.entries.find(e => e.profileId === id)
    || pool?.removed?.find(e => e.profileId === id);
  const member = profileId => ({ profileId, weight: 10, minGrade: 'N', series: 'all', limit: 0, hidden: false });
  let saveSequence = 0;
  const editorPools = new WeakMap();
  const sameRevision = (a, b) => a?.id === b?.id && a?.revision === b?.revision;
  let draft, baseline, trialGrade = 'LR', trialSeries = '0';
  // Stock belongs to the account and active event, never to a copied draft.
  const stockLifetime = 60_000;
  let lastStock, expiryTimer;
  // Look up the currently mounted header at delivery time: a long campaign must
  // not retain its old editor, or update a replacement using the old saved dates.
  let periodTimer;
  function schedulePeriod() {
    clearTimeout(periodTimer);
    if (document.hidden) return;
    const next = document.getElementById?.('pc-art-pool-period')?.readPeriod?.(Date.now());
    if (Number.isFinite(next)) periodTimer = setTimeout(schedulePeriod, Math.min(2147483647, Math.max(1, next - Date.now())));
  }
  if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', schedulePeriod);
  const imports = new WeakMap();
  function reusableStock(stock, pool, account, now = Date.now()) {
    return !!stock && !!pool && stock.pool === pool.id && stock.revision === pool.revision &&
      !!account?.bound && !!account.login && account.login === stock.login &&
      now >= stock.checked && now - stock.checked < stockLifetime;
  }
  function hasChanges(value, original) {
    return !!value && JSON.stringify(value) !== (value.id ? original : JSON.stringify(blank()));
  }
  function guardDraft(event) {
    if (!hasChanges(draft, baseline)) return;
    event.preventDefault();
    event.returnValue = true;
  }
  // A native Electron reload can be cancelled silently by beforeunload.
  // Keep only the editable form in this tab, never image bytes or stock.
  if (window.ElitesandShell) {
    const key = 'practice-card-pool-draft-v1';
    try {
      const pending = JSON.parse(sessionStorage.getItem(key) || 'null');
      sessionStorage.removeItem(key);
      if (typeof pending?.baseline === 'string' && Array.isArray(pending.draft?.entries)
          && pending.draft.entries.length <= max && pending.draft.entries.every(r => typeof r?.profileId === 'string')) {
        draft = editable(pending.draft);
        baseline = pending.baseline;
      }
    } catch { /* Session storage may be unavailable. */ }
    window.addEventListener('pagehide', () => {
      try {
        if (hasChanges(draft, baseline)) sessionStorage.setItem(key, JSON.stringify({ draft, baseline }));
        else sessionStorage.removeItem(key);
      } catch { /* The draft stays local to this window. */ }
    });
  }

  function eligible(rows, grades, grade, family) {
    return rows.filter(row => (row.series === 'all' || row.series === family) &&
      grades.indexOf(grade) >= grades.indexOf(row.minGrade));
  }

  function simulate(rows, n, random = Math.random) {
    const counts = new Map(rows.map(row => [row.profileId, 0]));
    for (let i = 0; i < n; i++) {
      const available = rows.filter(row => !row.limit || counts.get(row.profileId) < row.limit);
      if (!available.length) break;
      let roll = random() * available.reduce((sum, row) => sum + row.weight, 0);
      const id = (available.find(row => (roll -= row.weight) < 0) || available.at(-1)).profileId;
      counts.set(id, counts.get(id) + 1);
    }
    return counts;
  }

  // Bake serially to keep peak GPU memory low. Never submit a raw image or an
  // asset identifier. Only the scoped material keys go back to the local panel.
  async function compose(engine, data, asset, progress) {
    const out = {};
    const { entries } = data.artPool;
    let n = 0;
    for (const { portrait, slot } of entries) {
      if (!progress(++n, entries.length)) return null;
      await new Promise(resolve => setTimeout(resolve, 0));
      const variants = data.variants.map(v => ({ ...v, signature: portrait.signature || '' }));
      const prints = await engine.audienceMaterials({ portrait }, variants, asset);
      for (const v of variants) out[slot + ':' + v.seriesId] = prints[v.seriesId];
    }
    return out;
  }

  function render(root, engine, state, helpers) {
    const { el, t, makeBtn, makeSelect, localTimeInput, notify, asset, rpc, upload, reload, edit, openTheatreRecord } = helpers;
    const tr = (k, args) => t('art.' + k, args);
    const profiles = state.profiles || [];
    const saved = state.settings.artPool || null;
    const version = JSON.stringify(editable(saved));
    // A background refresh or a trip to another tab must not erase unsaved input.
    const conflicted = baseline !== version && hasChanges(draft, baseline);
    if (!draft || (baseline !== version && !conflicted)) {
      baseline = version;
      removed.clear();
      draft = saved ? structuredClone(editable(saved)) : blank();
    }
    const meta = engine.getMeta();
    const grades = meta.grades.map(g => g.id);
    const families = meta.series.map(f => [String(f.index), f.title]);
    const field = (label, control) => el('label', 'pc-field', el('span', '', label), control);
    const primary = 'btn btn-sm btn-primary';
    const ghost = 'btn btn-sm btn-ghost';
    const profile = row => profiles.find(p => p.id === row.profileId);
    const input = (type, value, props = {}) => Object.assign(el('input', type === 'checkbox' || type === 'file' ? '' : 'input'), { type, value, ...props });
    const name = input('text', draft.name, { maxLength: 32, required: true, placeholder: tr('placeholder') });
    const start = input('datetime-local', localTimeInput(draft.startAt));
    const end = input('datetime-local', localTimeInput(draft.endAt));
    const iso = node => node.value ? new Date(node.value).toISOString() : '';
    name.oninput = () => { draft.name = name.value; };
    start.oninput = () => { draft.startAt = iso(start); };
    end.oninput = () => { draft.endAt = iso(end); };

    const opens = Date.parse(saved?.startAt), closes = Date.parse(saved?.endAt);
    const fallback = profiles.find(p => p.id === state.settings.profileId)?.name || t('default');
    const status = now => !saved ? tr('inactive') : saved.name + ' · ' +
      (saved.paused ? tr('paused', { name: fallback }) :
        opens > now ? t('periodUpcoming') : closes <= now ? t('periodEnded') : tr('active'));
    const rows = el('div', 'pc-art-rows');
    const actions = el('div','pc-controls-row');
    const group = el('div', 'pc-pool-card pc-art-editor');
    editorPools.set(group, saved);
    const choices = el('div', 'pc-controls-row pc-art-tools');
    const notes = el('span', 'pc-card-sub');
    notes.setAttribute('role', 'status');
    const rates = new Map();
    const trial = el('div', 'pc-art-trial pc-controls-row');
    clearTimeout(expiryTimer);
    if (lastStock && (lastStock.pool !== saved?.id || !draft.id || conflicted)) lastStock = null;
    let inventory = null;
    let needsCheck = !!lastStock;
    const balance = row => {
      const item = inventory?.counts.get(row.profileId);
      return row.limit ? Math.max(0,row.limit - (item?.issued || 0)) : Infinity;
    };
    const matches = () => eligible(draft.entries, grades, trialGrade, trialSeries).filter(row => balance(row) > 0);
    const simulateRemaining = (rows, n) => simulate(rows.map(e => ({...e, limit: e.limit ? balance(e) : 0})), n);
    const inventoryNotice = el('div','pc-section-sub pc-controls-row');
    inventoryNotice.setAttribute('role','status');
    async function call(action, body = {}) {
      const resp = await PinAuth.fetchWithPin('/api/practice-cards/drop/' + action, {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
      });
      const data = await resp.json();
      if(!resp.ok) throw Error(data.error || t('failed'));
      return data;
    }
    function showStock(stock, recheck = false) {
      clearTimeout(expiryTimer);
      inventory = stock;
      lastStock = recheck ? {pool:saved.id} : stock;
      needsCheck = recheck;
      inventoryNotice.replaceChildren();
      if (stock || recheck) {
        inventoryNotice.append(el('span','',stock
          ? tr('asOf',{ login:stock.login, time:new Date(stock.at).toLocaleTimeString() })
          : tr('recheckStock')));
        if (recheck) inventoryNotice.append(makeBtn(t('retry'), loadInventory));
        inventoryNotice.append(makeBtn(tr('resetStock'), () => showStock(null), ghost));
      }
      if (stock) {
        expiryTimer = setTimeout(() => {
          if (group.isConnected && inventory === stock) showStock(null, true);
        }, stock.checked + stockLifetime - Date.now());
      }
      trial.inert = recheck;
      for (const control of trial.querySelectorAll('button, select')) control.disabled = recheck;
      refresh();
    }
    async function loadInventory() {
      const account = await call('status');
      if (!group.isConnected) return;
      if (!account.bound) {
        if (inventory) showStock(null, true);
        return helpers.manageDrop(null);
      }
      if (inventory && inventory.login !== account.login) showStock(null, true);
      const {pool,stock,at} = await call('inventory',{login:account.login, pool:saved.id});
      if (!group.isConnected || draft?.id !== pool) return;
      showStock({ pool, revision:saved.revision, login:account.login, at, checked:Date.now(),
        counts:new Map(stock.map(v=>[v.profileId,v])) });
    }
    async function verifyStock(stock) {
      let account;
      try { account = await call('status'); }
      catch (error) {
        if (group.isConnected && stock === lastStock) showStock(null, true);
        throw error;
      }
      if (!group.isConnected || stock !== lastStock) return false;
      if (!reusableStock(stock, saved, account)) {
        showStock(null, true);
        return false;
      }
      if (!inventory) showStock(stock);
      return true;
    }
    const total = list => list.reduce((s, r) => s + r.weight, 0);
    const fmt = value => Number(value.toFixed(2)) + '%';
    function refresh(n = 0) {
      const list = needsCheck ? [] : matches();
      const sum = total(list);
      const simulated = n ? simulateRemaining(list, n) : null;
      for (const row of draft.entries) {
        const rate = list.includes(row) && sum ? row.weight / sum : 0;
        const { percent, bar, result, stats } = rates.get(row);
        const unit = inventory?.counts.get(row.profileId);
        stats.textContent = !unit ? '' : tr('issued',{ n:unit.issued }) + ' · ' +
          (unit.limit ? (balance(row) ? tr('remaining',{n:balance(row)}) : tr('soldOut')) : tr('infinite'));
        stats.classList.toggle('pc-empty-stock',!!unit && !balance(row));
        percent.textContent = rate ? tr('nextOdds', {rate:fmt(rate * 100)}) : '—';
        bar.style.width = rate * 100 + '%';
        result.textContent = n ? String(simulated.get(row.profileId) || 0) + ' / ' + n : '';
      }
      notes.textContent = needsCheck ? '' : inventory ? (n ? tr('liveSim', {n}) : tr('liveOdds'))
        : n ? tr('simulated', { n }) : tr('oddsHint');
    }

    function valid() {
      if (!draft.entries.length || !draft.entries.some(e => !e.hidden && !e.limit && e.series === 'all' && e.minGrade === 'N')) {
        throw Error(tr('base'));
      }
      for (const f of rows.querySelectorAll('input[type=number]')) if (!f.reportValidity()) return false;
      if (draft.entries.some(e => !profile(e))) throw Error(tr('missing'));
      return true;
    }
    let trialRequest = 0;
    async function tryOne() {
      const ticket = ++trialRequest;
      const ownsTheatre = helpers.captureTrial();
      const current = () => ticket === trialRequest && group.isConnected && ownsTheatre();
      if (!current() || needsCheck || !valid()) return;
      if (inventory) {
        try { if (!await verifyStock(inventory) || !current()) return; }
        catch (err) { if (current()) throw err; return; }
      }
      const list = matches();
      const counts = simulateRemaining(list, 1);
      const row = list.find(e => counts.get(e.profileId));
      const p = profile(row);
      const designs = meta.catalogue.filter(d => String(d.b) === trialSeries);
      const d = designs[Math.floor(Math.random() * designs.length)];
      const score = meta.grades.find(g => g.id === trialGrade).min;
      let portrait;
      try { portrait = await engine.resolvePortrait(p, d.code, asset); }
      catch (err) { if (current()) throw err; return; }
      if (!current()) return;
      const rec = engine.buildPreviewRecord({
        designIdx: d.idx, song: d.song || draft.name, singer: state.settings.singer || p.name, score: Math.max(score, 55),
        sample: true, portrait, signature: p.signature,
      });
      if (row.hidden) rec.spec.variant = { hidden: true };
      notes.textContent = tr('picked', { name: p.name });
      await openTheatreRecord(rec, { play: true, auto: false, drawAgain: () => tryOne().catch(notify) });
    }

    function add(p) {
      if (!p || draft.entries.length >= max || draft.entries.some(r => r.profileId === p.id)) return;
      const prior = removed.get(p.id);
      const original = prior?.row || (draft.id && savedRow(saved, p.id));
      draft.entries.splice(prior?.index ?? draft.entries.length, 0, original ? { ...original } : member(p.id));
      removed.delete(p.id);
    }
    // The header is outside the inert editor. A reopened tab can also share the same draft.
    const owner = draft;
    const canApply = () => group.isConnected && draft === owner && !imports.has(owner);
    function importing(on) {
      group.inert = quickSave.disabled = mainSave.disabled = on;
    }
    async function finishImport() {
      if (draft !== owner || !group.isConnected) return;
      importing(false);
      await reload().catch(notify);
    }
    const files = input('file', '', { multiple: true, hidden: true, accept: 'image/png,image/jpeg,image/webp' });
    const importButton = makeBtn(tr('import'), () => files.click());
    files.addEventListener('change', async () => {
      const selected = Array.from(files.files);
      files.value = '';
      if (!selected.length || !canApply()) return;
      if (selected.length > max - draft.entries.length) return notify(tr('max'));
      const current = draft;
      const batch = { finish: finishImport };
      imports.set(owner, batch);
      importing(true);
      try {
        for (const [i, file] of selected.entries()) {
          if (draft !== current || !group.isConnected) break;
          if (file.size > 15 * 1024 * 1024) throw Error(t('artTooLarge'));
          importButton.textContent = tr('importing', { n: i + 1, total: selected.length });
          await engine.decodePortrait(file);
          // A replacement draft cannot own the remaining writes from this import.
          if (draft !== current) break;
          const { assetId } = await upload(file);
          if (draft !== current) break;
          const p = await rpc('save-profile', { name: file.name.replace(/\.[^.]+$/, '').trim().slice(0,32) || tr('image'), assetId });
          if (draft === current) add(p);
        }
      } catch (err) { if (draft === current) notify(err); }
      finally {
        imports.delete(owner);
        await batch.finish();
      }
    });

    // Keep only the six current row canvases, including any in-flight thumbnails.
    const pictures = new Map();
    function picture(id, p) {
      const assetId = p?.assetId;
      const previous = pictures.get(id);
      if (p && previous && previous.assetId === assetId) return previous.pic;
      const pic = el('canvas','pc-art-picture');
      pic.width = 100;
      pic.height = 120;
      if (!p) { pictures.delete(id); return pic; }
      pictures.set(id, { assetId, pic });
      const owns = () => group.isConnected && pictures.get(id)?.pic === pic;
      asset(assetId).then(async blob => {
        if (!owns()) return;
        const bitmap = await createImageBitmap(blob);
        try {
          if (!owns()) return;
          const scale = Math.max(pic.width / bitmap.width, pic.height / bitmap.height);
          const w = bitmap.width * scale;
          pic.getContext('2d').drawImage(bitmap, (pic.width - w) / 2, 0, w, bitmap.height * scale);
        } finally { bitmap.close(); }
      }).catch(() => {
        if (pictures.get(id)?.pic !== pic) return;
        pictures.delete(id); // A later row edit may retry this thumbnail.
        if (group.isConnected) pic.title = t('loadArtFailed');
      });
      return pic;
    }
    function renderRows() {
      confirm.hidden = true;
      rows.replaceChildren();
      for (const id of pictures.keys()) if (!draft.entries.some(row => row.profileId === id)) pictures.delete(id);
      rates.clear();
      const unused = profiles.filter(p => !draft.entries.some(e => p.id === e.profileId));
      const picker = makeSelect(tr('add'), [['', tr('add')], ...unused.map(p => [p.id, p.name])], '', id => {
        if (!id) return;
        add(profiles.find(p => p.id === id));
        renderRows();
      });
      picker.disabled = !unused.length || draft.entries.length >= max;
      importButton.disabled = draft.entries.length >= max;
      choices.replaceChildren(picker, importButton, files, el('span', 'pc-card-sub', draft.entries.length + ' / ' + max));
      if (draft.entries.length < max && removed.size) {
        const last = Array.from(removed.keys()).reverse().map(id => profiles.find(p => p.id === id)).find(Boolean);
        if (last) choices.append(makeBtn(tr('undo') + ' · ' + last.name, () => { add(last); renderRows(); }, ghost));
      }
      if (!draft.entries.length) rows.append(el('div','pc-art-empty',tr('empty')));
      for (const row of draft.entries) {
        const p = profile(row);
        const pic = picture(row.profileId, p);
        const weight = input('number', row.weight, { min:1, max:1000, required:true });
        const limit = input('number', row.limit, { min:0, max:500, required:true });
        limit.disabled = !!draft.id && !!savedRow(saved, row.profileId);
        if (limit.disabled) limit.title = tr('locked');
        const hidden = input('checkbox', 'yes', { checked:row.hidden });
        weight.oninput = () => { row.weight = weight.valueAsNumber || 0; refresh(); };
        limit.oninput = () => { row.limit = Number.isFinite(limit.valueAsNumber) ? limit.valueAsNumber : ''; refresh(); };
        hidden.onchange = () => { row.hidden = hidden.checked; refresh(); };
        const grade = makeSelect(tr('minGrade'), grades.map(id => [id, id + '+']), row.minGrade,
          value => { row.minGrade = value; refresh(); });
        const family = makeSelect(t('poolSeries'), [['all', t('allSeries')], ...families], row.series,
          value => { row.series = value; refresh(); });
        const percent = el('strong','');
        const bar = el('span','');
        const result = el('small','pc-card-sub');
        const stats = el('small','pc-art-stock');
        rates.set(row, { percent, bar, result, stats });
        const remove = makeBtn(tr('remove'), () => {
          const index = draft.entries.indexOf(row);
          removed.set(row.profileId, { row, index });
          draft.entries.splice(index, 1);
          renderRows();
        }, ghost);
        const title = el('strong','pc-art-name',p?.name || tr('missing'));
        title.title = title.textContent;
        const editButton = p && makeBtn(tr('edit'), () => edit(p.id), ghost);
        if (editButton) editButton.dataset.profileId = p.id;
        const stock = field(tr('limit'), limit);
        stock.append(stats);
        stock.classList.add('pc-art-limit');
        rows.append(el('div','pc-art-row',
          el('div','pc-art-person', pic, el('div','', title, editButton)),
          field(tr('weight'), weight), field(tr('minGrade'), grade), field(t('poolSeries'), family),
          stock, el('label', 'practice-check', hidden, el('span', '', tr('hidden'))),
          el('div','pc-art-rate', percent, el('div','pc-art-meter',bar), result), remove));
      }
      refresh();
      markChanges();
    }
    function showConflict(current) {
      confirm.hidden=false;
      confirm.replaceChildren(el('span','',tr('conflict')),makeBtn(tr('loadLatest'),()=>{
        draft=null;return reload();
      }),makeBtn(tr('preserve'),()=>{
        const copy = structuredClone(draft);
        draft = {...copy,id:'',name:'',startAt:'',endAt:''};
        baseline = JSON.stringify(editable(current || null));
        return reload();
      }));
      confirm.scrollIntoView({block:'nearest'});
    }
    const saving = async patch => {
      if (conflicted) return showConflict(saved);
      const writer = ++saveSequence, submitted = draft;
      group.inert = header.inert = true;
      try {
        const confirmed = await rpc('update', { ...patch, artPoolId:saved?.id || '', artPoolRevision:saved?.revision ?? 0 });
        let refreshHere = group.isConnected;
        if (patch.artPool) {
          // A second editor can share the same object after returning from another tab.
          // Clear only this confirmed snapshot, never a new draft or a newer save.
          const unchanged = writer === saveSequence && draft === submitted &&
            JSON.stringify(draft) === JSON.stringify(patch.artPool);
          const editor = unchanged && (group.isConnected ? group : root.querySelector('.pc-art-editor'));
          const currentPool = editor && editorPools.get(editor);
          const owned = unchanged && (!editor || editor === group || (!editor.inert &&
            (sameRevision(currentPool, saved) || (confirmed?.artPool && sameRevision(currentPool, confirmed.artPool)))));
          if (owned) draft = null;
          // Reread a pristine reopened form instead of guessing its next revision.
          refreshHere = owned && !!editor;
        }
        notify(tr(patch.artPool ? 'saved' : patch.artPoolPaused ? 'off' : 'resumed'), 'success');
        if (refreshHere) await reload();
      } catch (err) {
        const current = (await rpc('summary')).settings.artPool;
        if (current?.id === saved?.id && current?.revision === saved?.revision) throw err;
        showConflict(current);
      } finally { group.inert = header.inert = false; }
    };
    const confirm = el('div','pc-confirm-inline');
    confirm.hidden = true;
    function ask(key, action) {
      confirm.hidden = false;
      confirm.replaceChildren(el('span','',tr(key, { name: fallback })), makeBtn(t('cancel'), () => { confirm.hidden = true; }, ghost),
        makeBtn(window.I18n.t('common.confirm'), action));
      confirm.scrollIntoView({ block: 'nearest' });
    }
    group.addEventListener('input', () => { confirm.hidden = true; });
    const changes = el('span', 'pc-card-sub', tr('draft'));
    const activity = el('p', 'pc-section-sub');
    activity.setAttribute('role', 'status');
    let prefix = '';
    activity.id = 'pc-art-pool-period';
    activity.readPeriod = now => {
      const label = prefix + status(now);
      if (activity.textContent !== label) activity.textContent = label;
      return !saved || saved.paused ? Infinity : opens > now ? opens : closes > now ? closes : Infinity;
    };
    function markChanges() {
      const dirty = hasChanges(draft, baseline);
      changes.hidden = quickSave.hidden = !dirty;
      prefix = dirty || (saved && !draft.id) ? tr('draft') + '　｜　' : '';
      activity.readPeriod(Date.now());
      if (window.ElitesandShell) return;
      if (dirty) window.addEventListener('beforeunload', guardDraft);
      else window.removeEventListener('beforeunload', guardDraft);
    }
    group.addEventListener('input', markChanges);
    group.addEventListener('change', markChanges);
    const reset = () => {
      removed.clear();
      draft = blank();
      const scroller = root.closest('.content');
      if (scroller) scroller.scrollTop = 0;
      reload().catch(notify);
    };
    const saveLabel = saved && draft.id ? tr('apply') : tr('activate');
    const apply = async () => {
      if (!canApply()) return;
      for (const f of [name,start,end]) if (!f.reportValidity()) return;
      if (draft.startAt && draft.endAt && draft.startAt >= draft.endAt) throw Error(t('invalidPeriod'));
      if (!valid()) return;
      const snapshot = { artPool: structuredClone(draft) };
      if (saved && !draft.id) return ask('replace', () => canApply() && saving(snapshot));
      return saving(snapshot);
    };
    const quickSave = makeBtn(saveLabel, apply, primary);
    const mainSave = makeBtn(saveLabel, apply, primary);
    actions.append(mainSave);
    if (saved && draft.id) {
      actions.append(makeBtn(tr(saved.paused ? 'resume' : 'stop'),
        () => ask(saved.paused ? 'resumeCheck' : 'stopCheck',
          () => saving({ artPoolPaused: !saved.paused, artPoolId: saved.id })), ghost));
    }
    actions.append(changes);
    const newPool = makeBtn(tr('new'), () => ask('reset', reset), ghost);
    const duplicate = saved && draft.id && !conflicted ? makeBtn(tr('duplicate'), () => {
      draft = { ...structuredClone(draft), id: '', name: '', startAt: '', endAt: '' };
      return reload();
    }) : null;
    const revert = saved && !draft.id ? makeBtn(tr('discard'),
      () => ask('discardCheck', () => { draft = null; return reload(); }), ghost) : null;
    const sim = async n => {
      if (!needsCheck && valid() && (!inventory || await verifyStock(inventory))) refresh(n);
    };
    trial.append(el('strong','pc-section-title',tr('simulate')),
      makeSelect(t('rarityFilter'), grades.map(g => [g, g]), trialGrade, v => { trialGrade = v; refresh(); }),
      makeSelect(t('poolSeries'), families, trialSeries, v => { trialSeries = v; refresh(); }),
      makeBtn(tr('run', { n: 100 }), () => sim(100)),
      makeBtn(tr('run', { n: 1000 }), () => sim(1000)),
      makeBtn(tr('try'), tryOne));
    group.append(el('div','pc-art-info',field(tr('name'), name),field(t('periodStart'), start),field(t('periodEnd'), end)),
      el('div','pc-card-sub',tr('window')), choices, rows, el('div','pc-card-sub',tr('capHint')),
      trial, notes, el('div', 'pc-art-actions', actions, confirm));
    const query = saved && draft.id && !conflicted ? makeBtn(tr('inventory'),loadInventory) : null;
    if (query) {
      trial.before(inventoryNotice);
    }
    const header = el('div','pc-section-head', el('div','pc-section-title-group',el('h3','pc-section-title',tr('title')),activity),
      el('div','pc-controls-row',quickSave, query, revert, duplicate, newPool));
    root.append(header, group);
    const batch = imports.get(owner);
    if (batch) { batch.finish = finishImport; importing(true); }
    renderRows();
    schedulePeriod();
    if (lastStock) {
      trial.inert = true;
      verifyStock(lastStock).catch(notify);
    }
    if (conflicted) showConflict(saved);
    document.dispatchEvent(new CustomEvent('practice-cards:pool-ready'));
  }
  window.PracticeArtPool = { render, compose, simulate, eligible, reusableStock, hasChanges };
})();
