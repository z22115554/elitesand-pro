/* Browser-only template library for the standalone editor. Compile with build-storage.js. */
(function () {
  'use strict';

  // The validators read only these Buffer operations. Views share the original
  // bytes, including when the asset is one slice of an uncompressed ZIP.
  function mediaTools() {
    class Buffer extends Uint8Array {
      static isBuffer(bytes) { return bytes instanceof Buffer; }
      get view() { return this._view ||= new DataView(this.buffer, this.byteOffset, this.byteLength); }
      readUInt16BE(pos) { return this.view.getUint16(pos); }
      readUInt16LE(pos) { return this.view.getUint16(pos, true); }
      readUInt32BE(pos) { return this.view.getUint32(pos); }
      readUInt32LE(pos) { return this.view.getUint32(pos, true); }
      readInt16BE(pos) { return this.view.getInt16(pos); }
      readFloatBE(pos) { return this.view.getFloat32(pos); }
      readDoubleBE(pos) { return this.view.getFloat64(pos); }
      readUIntLE(pos, size) {
        let result = 0;
        while (size) result = result * 256 + this[pos + --size];
        return result;
      }
      toString(encoding, start, end) {
        // All expected identifiers are short ASCII strings.
        if (end - start > 64) return '';
        let value = '';
        const mask = encoding === 'ascii' ? 127 : 255;
        for (let i = start; i < Math.min(this.length, end); i++) value += String.fromCharCode(this[i] & mask);
        return value;
      }
      indexOf(value, start = 0) {
        if (typeof value === 'number') return super.indexOf(value, start);
        const pattern = Uint8Array.from(value, c => c.charCodeAt(0));
        next: for (let i = start; i <= this.length - pattern.length; i++) {
          for (let j = 0; j < pattern.length; j++) if (this[i + j] !== pattern[j]) continue next;
          return i;
        }
        return -1;
      }
      lastIndexOf(pattern) {
        next: for (let i = this.length - pattern.length; i >= 0; i--) {
          for (let j = 0; j < pattern.length; j++) if (this[i + j] !== pattern[j]) continue next;
          return i;
        }
        return -1;
      }
    }
    /* ALERT_MEDIA_VALIDATORS */
    return { MAX_FILE, mediaType, detect: bytes =>
      sniffFormat(new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength)) };
  }

  const { MAX_FILE, mediaType, detect } = mediaTools();
  /* ALERT_LIBRARY_LIMITS */
  const LIMIT = 'LIMIT_EXCEEDED', PACKAGE = 'BAD_PACKAGE', UNAVAILABLE = 'STORE_UNAVAILABLE';
  const encoder = new TextEncoder();
  const urls = new Map();
  let catalog, db, opening;

  class StoreError extends Error {
    constructor(code) { super(code); this.code = code; }
  }
  function check(ok, code = 'INVALID_DESIGN') {
    if (!ok) throw new StoreError(code);
  }
  function failure(error) {
    if (error instanceof StoreError) return error;
    return new StoreError(error?.name === 'QuotaExceededError' ? LIMIT : UNAVAILABLE);
  }
  function json(value, limit) {
    const text = JSON.stringify(value);
    check(typeof text === 'string');
    check(text.length <= limit && encoder.encode(text).length <= limit, LIMIT);
    return text;
  }
  function cleanItem({ id, name, design, revision } = {}) {
    const label = typeof name === 'string' ? name.replace(/[\0-\x1f\x7f]/g, '').trim() : '';
    check(label && label.length <= 80 && window.AlertDesign.events.includes(design?.event));
    let normalized;
    try { normalized = window.AlertDesign.normalize(design, catalog); }
    catch (_) { throw new StoreError('INVALID_DESIGN'); }
    const item = { id, name: label, design: normalized };
    if (revision != null) {
      check(typeof revision === 'string' && /^[a-f0-9-]{36}$/.test(revision));
      item.revision = revision;
    }
    json(item, MAX_JSON);
    return item;
  }
  function refs(design) {
    const assets = [...new Set(window.AlertDesign.assets(design))];
    check(assets.length <= MAX_ASSETS, LIMIT);
    check(assets.every(mediaType), 'BAD_ASSET');
    return assets;
  }
  function requireFiles(design, files) {
    const assets = refs(design);
    let total = 0;
    for (const asset of assets) {
      const file = files.get(asset);
      check(file, 'MISSING_ASSET');
      total += file.size;
    }
    check(total <= MAX_MEDIA, LIMIT);
    return assets;
  }
  function describe(asset, file) {
    return { asset, kind: mediaType(asset).split('/')[0], bytes: file.size };
  }
  async function identify(bytes) {
    check(bytes.length <= MAX_FILE, LIMIT);
    const format = detect(bytes);
    check(format, 'BAD_ASSET');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') + '.' + format;
  }
  async function upload(body, archive) {
    const code = archive ? PACKAGE : 'BAD_ASSET';
    check(body instanceof FormData && [...body.keys()].length === 1, code);
    const file = body.get('file');
    check(file instanceof Blob && file.size, code);
    check(file.size <= (archive ? MAX_ARCHIVE : MAX_FILE), LIMIT);
    return new Uint8Array(await file.arrayBuffer());
  }

  // Parse the directory before inflating anything. The package format only uses
  // regular ASCII file names, a single disk and small ZIP32 entries.
  function directory(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.length);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    const nameAt = (pos, n) => {
      check(n > 0 && n <= 80 && pos + n <= data.length, PACKAGE);
      return String.fromCharCode(...data.subarray(pos, pos + n));
    };
    const start = Math.max(0, data.length - 22 - 65535);
    let end = data.length - 22;
    while (end >= start && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--;
    check(end >= start && u32(end + 4) === 0, PACKAGE);
    const count = u16(end + 10), offset = u32(end + 16);
    check(count && count <= MAX_ASSETS + 1 && count === u16(end + 8) && offset + u32(end + 12) === end, PACKAGE);
    let cursor = offset, total = 0;
    const entries = [], names = new Set();
    for (let i = 0; i < count; i++) {
      check(cursor + 46 <= end && u32(cursor) === 0x02014b50 && !u16(cursor + 34), PACKAGE);
      const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
      const compressed = u32(cursor + 20), size = u32(cursor + 24);
      const name = nameAt(cursor + 46, u16(cursor + 28)), manifest = name === 'design.json';
      const attributes = u32(cursor + 38), local = u32(cursor + 42);
      check((manifest || mediaType(name)) && !names.has(name) && !(attributes & 16)
        && (attributes >>> 28) !== 10 && !(flags & ~0x80e) && (method === 0 || method === 8), PACKAGE);
      names.add(name);
      if (!manifest) total += size;
      check(size && size <= (manifest ? MAX_JSON : MAX_FILE) && total <= MAX_MEDIA, LIMIT);
      check(local + 30 <= offset && u32(local) === 0x04034b50 && u16(local + 6) === flags
        && u16(local + 8) === method && nameAt(local + 30, u16(local + 26)) === name, PACKAGE);
      const from = local + 30 + name.length + u16(local + 28);
      const to = from + compressed;
      check(compressed && to <= offset && (method || compressed === size), PACKAGE);
      let header = local + 14;
      if (flags & 8) header = to + (u32(to) === 0x08074b50 ? 4 : 0);
      check(header + 12 <= offset && u32(header) === crc && u32(header + 4) === compressed
        && u32(header + 8) === size, PACKAGE);
      entries.push({ name, local, from, to, next: flags & 8 ? header + 12 : to, size, crc, method });
      cursor += 46 + name.length + u16(cursor + 30) + u16(cursor + 32);
    }
    check(cursor === end && names.has('design.json'), PACKAGE);
    entries.sort((a, b) => a.local - b.local);
    for (let i = 1; i < entries.length; i++) check(entries[i].local >= entries[i - 1].next, PACKAGE);
    return entries;
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function extract(data, { from, to, method, size, crc }) {
    let bytes = data.subarray(from, to);
    if (method === 8) {
      // A forged size must not cause unbounded allocation or decompression.
      // Feed small chunks, stopping as soon as the declared size is exceeded.
      bytes = new Uint8Array(size);
      let used = 0, stalled = 0;
      const inflater = new window.fflate.Inflate(chunk => {
        check(used + chunk.length <= size, LIMIT);
        bytes.set(chunk, used);
        used += chunk.length;
      });
      for (let p = from; p < to; p += 4096) {
        const end = Math.min(to, p + 4096), before = used;
        inflater.push(data.subarray(p, end), end === to);
        // Bound retained input after premature end markers. Allow a full
        // 64 KiB stored block to arrive before requiring output.
        stalled = used === before ? stalled + end - p : 0;
        check(stalled <= 131072, PACKAGE);
      }
      check(used === size, PACKAGE);
    }
    let sum = -1;
    for (let i = 0; i < bytes.length; i++) sum = (sum >>> 8) ^ crcTable[(sum ^ bytes[i]) & 255];
    check((~sum >>> 0) === crc, PACKAGE);
    return bytes;
  }
  async function unpack(data) {
    try {
      const entries = directory(data);
      const manifest = entries.find(entry => entry.name === 'design.json');
      const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(extract(data, manifest)));
      check(doc.version === 1, PACKAGE);
      const item = cleanItem({ name: doc.name, design: doc.design });
      const expected = new Set(refs(item.design));
      check(expected.size + 1 === entries.length, PACKAGE);
      const files = new Map();
      for (const entry of entries) {
        if (entry === manifest) continue;
        check(expected.has(entry.name), PACKAGE);
        const bytes = extract(data, entry);
        check(await identify(bytes) === entry.name, PACKAGE);
        files.set(entry.name, new Blob([bytes], { type: mediaType(entry.name) }));
      }
      // Import as a new inactive copy. Never run someone else's script on open.
      if (item.design.code) item.design.code.enabled = false;
      return { item, files };
    } catch (error) {
      if (error instanceof StoreError && error.code === LIMIT) throw error;
      throw new StoreError(PACKAGE);
    }
  }
  async function archive(item, files) {
    check(item, 'NOT_FOUND');
    const manifest = json({ version: 1, name: item.name, design: item.design }, MAX_JSON);
    const entries = { 'design.json': [encoder.encode(manifest), { level: 6 }] };
    for (const asset of requireFiles(item.design, files)) {
      const bytes = new Uint8Array(await files.get(asset).arrayBuffer());
      check(await identify(bytes) === asset, 'MISSING_ASSET');
      entries[asset] = bytes;
    }
    // Media is usually already compressed. Store it verbatim on the UI thread.
    const bytes = window.fflate.zipSync(entries, { level: 0 });
    check(bytes.length <= MAX_ARCHIVE, LIMIT);
    return new Blob([bytes], { type: 'application/zip' });
  }

  // Keep the index and content-addressed blobs in separate stores. All writes,
  // including imported files, commit together against the latest index, even
  // when two tabs are using the same browser profile.
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('elitesand-alert-demo-v1', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('library');
        request.result.createObjectStore('media', { keyPath: 'asset' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const handle = request.result;
        handle.onversionchange = () => {
          handle.close();
          if (db === handle) { db = null; opening = null; }
        };
        resolve(handle);
      };
    });
  }
  function restore(raw) {
    if (raw === undefined) return { version: 1, items: [], active: {}, rules: [] };
    try {
      const { version, items, active, rules = [] } = raw;
      check(version === 1 && Array.isArray(items) && items.length <= MAX_ITEMS);
      check(active && typeof active === 'object' && !Array.isArray(active));
      const records = items.map(cleanItem);
      const ids = new Map();
      for (const { id, design } of records) {
        check(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) && !ids.has(id));
        ids.set(id, design.event);
      }
      for (const [event, id] of Object.entries(active)) check(ids.get(id) === event);
      const state = { version, items: records, active };
      const restored = window.AlertRules.normalize(rules, records);
      if (restored.length) state.rules = restored;
      window.AlertPublication.validate(state,raw.published,d => window.AlertDesign.normalize(d,catalog),check);
      json(state, MAX_LIBRARY);
      state.rules = restored;
      return state;
    } catch (_) {
      // Never replace a damaged library with an empty one.
      throw new StoreError(UNAVAILABLE);
    }
  }
  function capacity(files) {
    let total = 0;
    for (const [asset, file] of files) {
      check(file instanceof Blob && file.type === mediaType(asset) && file.size && file.size <= MAX_FILE, UNAVAILABLE);
      total += file.size;
    }
    check(files.size <= MAX_ASSETS && total <= MAX_DISK, LIMIT);
  }
  function transaction(write, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['library', 'media'], write ? 'readwrite' : 'readonly');
      const index = tx.objectStore('library'), media = tx.objectStore('media');
      const raw = index.get('index'), rows = media.getAll();
      let error, value, files;
      tx.onabort = () => reject(error || tx.error);
      tx.oncomplete = () => resolve({ value, files });
      // IDB services these reads in order. Do not await hashing, fetching or
      // compression inside the transaction, since it could auto-commit.
      rows.onsuccess = () => {
        try {
          const state = restore(raw.result);
          files = new Map(rows.result.map(row => [row.asset, row.file]));
          capacity(files);
          value = action(state, files);
          if (!write) return;
          if (!state.rules.length) delete state.rules;
          json(state, MAX_LIBRARY);
          capacity(files);
          const previous = new Set(rows.result.map(row => row.asset));
          for (const asset of previous) if (!files.has(asset)) media.delete(asset);
          for (const [asset, file] of files) if (!previous.has(asset)) media.add({ asset, file });
          index.put(state, 'index');
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
    });
  }
  function list(state, files) {
    const { items, active, rules } = state;
    const used = new Set([...items,...(state.published||[])].flatMap(item => refs(item.design)));
    const media = Array.from(files, ([asset, file]) => ({ ...describe(asset, file), used: used.has(asset) }));
    return { items, active, media, rules, ...window.AlertPublication.status(state) };
  }
  function save(state, files, body) {
    const { items, active } = state;
    const id = body?.id || crypto.randomUUID();
    const index = items.findIndex(item => item.id === id);
    if (body?.id) check(index >= 0, 'NOT_FOUND');
    if (index < 0) check(items.length < MAX_ITEMS, LIMIT);
    const item = cleanItem({ id, name: body?.name, design: body?.design, revision:crypto.randomUUID() });
    const pub = window.AlertPublication;
    const live = pub.update(state,item,body,pub.linked(state).has(id),check);
    if (live.length) state.published = live;
    else delete state.published;
    requireFiles(item.design, files);
    const old = items[index]?.design.event;
    if (old && old !== item.design.event && active[old] === id) delete active[old];
    items[index < 0 ? items.length : index] = item;
    state.rules = window.AlertRules.prune(state.rules, items);
    if (body.apply === true && !body.publishOnly) active[item.design.event] = id;
    return { item, ...list(state, files) };
  }
  function edit(path, method, state, files, body) {
    const { items, active } = state;
    if (method === 'POST') {
      if (path === '') return save(state, files, body);
      if (path === '/asset') {
        if (!files.has(body.asset)) files.set(body.asset, body.file);
        return describe(body.asset, body.file);
      }
      if (path === '/import') {
        for (const [asset, file] of body.files) if (!files.has(asset)) files.set(asset, file);
        return save(state, files, body.item);
      }
      if (path === '/rules') {
        state.rules = window.AlertRules.replace(state.rules, body.event, body.rules, items);
        const ids = new Set(state.rules.filter(r => r.enabled && r.event === body.event).flatMap(r => r.targets));
        for (const item of items) if (ids.has(item.id)) requireFiles(item.design, files);
        return list(state, files);
      }
      if (path === '/activate') {
        const { event, id } = body;
        check(window.AlertDesign.events.includes(event) && typeof id === 'string');
        if (id === '') delete active[event];
        else {
          const item = items.find(entry => entry.id === id);
          check(item, 'NOT_FOUND');
          check(item.design.event === event);
          requireFiles(item.design, files);
          active[event] = id;
          if (state.published) state.published = state.published.filter(row => row.id !== id);
        }
        return list(state, files);
      }
    }
    if (method === 'DELETE' && path.startsWith('/')) {
      if (path.startsWith('/asset/')) {
        const asset = path.slice(7);
        check(files.has(asset), 'NOT_FOUND');
        check(![...items,...(state.published||[])].some(item => refs(item.design).includes(asset)), 'ASSET_IN_USE');
        files.delete(asset);
      } else {
        const id = path.slice(1);
        const index = items.findIndex(entry => entry.id === id);
        check(index >= 0, 'NOT_FOUND');
        items.splice(index, 1);
        if (state.published) state.published = state.published.filter(row => row.id !== id);
        state.rules = window.AlertRules.prune(state.rules, items);
        for (const event of Object.keys(active)) if (active[event] === id) delete active[event];
      }
      return list(state, files);
    }
    throw new StoreError('NOT_FOUND');
  }

  // Blob URLs are page-local. Recreate them after a reload and revoke only
  // removed files so active editor previews retain stable URLs across saves.
  async function reconcile(files, fresh) {
    for (const [asset, data] of urls) {
      if (files.has(asset)) continue;
      URL.revokeObjectURL(data.url);
      urls.delete(asset);
    }
    for (const [asset, file] of files) {
      if (urls.has(asset)) continue;
      if (fresh?.get(asset) !== file) {
        check(await identify(new Uint8Array(await file.arrayBuffer())) === asset, 'BAD_ASSET');
      }
      urls.set(asset, { file, url: URL.createObjectURL(file) });
    }
  }
  async function initialize() {
    try {
      const response = await fetch('alert-show/catalog.json');
      check(response.ok, UNAVAILABLE);
      catalog = await response.json();
      check(catalog && Array.isArray(catalog.tiers) && Array.isArray(catalog.donation), UNAVAILABLE);
      db = await openDatabase();
      const { files } = await transaction(false, () => {});
      await reconcile(files);
    } catch (error) {
      db?.close();
      db = null;
      opening = null;
      throw failure(error);
    }
  }
  function ready() {
    return opening ||= initialize();
  }
  async function dispatch(path, method, body, binary) {
    await ready();
    if (method === 'GET' && path === '') {
      const { value, files } = await transaction(false, list);
      await reconcile(files);
      return { ...value, pieceEditing: true, keyframes: true, composition: true, animationTools: true, studio: true };
    }
    if (method === 'GET' && (binary || path.endsWith('/export'))) {
      const match = /^\/([a-f0-9-]{36})\/export$/.exec(path);
      check(match, 'NOT_FOUND');
      const { value, files } = await transaction(false, state => state.items.find(item => item.id === match[1]));
      return archive(value, files);
    }
    let fresh;
    if (method === 'POST') {
      if (path === '/asset') {
        const bytes = await upload(body, false);
        const asset = await identify(bytes);
        body = { asset, file: new Blob([bytes], { type: mediaType(asset) }) };
        fresh = new Map([[asset, body.file]]);
      } else if (path === '/import') {
        body = await unpack(await upload(body, true));
        fresh = body.files;
      } else {
        body = JSON.parse(json(body, MAX_JSON + 1024));
        check(body && typeof body === 'object');
      }
    }
    const { value, files } = await transaction(true, (state, files) => edit(path, method, state, files, body));
    await reconcile(files, fresh);
    return value;
  }

  // Serialize heavy archive work and URL updates within this page.
  let queue = Promise.resolve(), pending = 0;
  async function request(path, method = 'GET', body, binary = false) {
    check(pending < 2, 'BUSY');
    pending++;
    const result = queue.then(() => dispatch(path, method, body, binary));
    queue = result.catch(() => {});
    try { return await result; }
    catch (error) { throw failure(error); }
    finally { pending--; }
  }
  async function blob(asset) {
    if (!mediaType(asset)) return null;
    await ready();
    return urls.get(asset)?.file || null;
  }
  function url(asset) {
    return urls.get(asset)?.url || '';
  }

  window.AlertDemoStore = { ready, request, blob, url };
})();
