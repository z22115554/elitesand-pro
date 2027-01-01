(function() {
  "use strict";
  function mediaTools() {
    class Buffer extends Uint8Array {
      static isBuffer(bytes) {
        return bytes instanceof Buffer;
      }
      get view() {
        return this._view ||= new DataView(this.buffer, this.byteOffset, this.byteLength);
      }
      readUInt16BE(pos) {
        return this.view.getUint16(pos);
      }
      readUInt16LE(pos) {
        return this.view.getUint16(pos, true);
      }
      readUInt32BE(pos) {
        return this.view.getUint32(pos);
      }
      readUInt32LE(pos) {
        return this.view.getUint32(pos, true);
      }
      readInt16BE(pos) {
        return this.view.getInt16(pos);
      }
      readFloatBE(pos) {
        return this.view.getFloat32(pos);
      }
      readDoubleBE(pos) {
        return this.view.getFloat64(pos);
      }
      readUIntLE(pos, size) {
        let result = 0;
        while (size) result = result * 256 + this[pos + --size];
        return result;
      }
      toString(encoding, start, end) {
        if (end - start > 64) return "";
        let value = "";
        const mask = encoding === "ascii" ? 127 : 255;
        for (let i = start; i < Math.min(this.length, end); i++) value += String.fromCharCode(this[i] & mask);
        return value;
      }
      indexOf(value, start = 0) {
        if (typeof value === "number") return super.indexOf(value, start);
        const pattern = Uint8Array.from(value, (c) => c.charCodeAt(0));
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
    const MAX_WEBM_SECONDS = 30;
    const NS_PER_SECOND = 1e9;
    const MAX_ELEMENTS = 65536;
    const EBML = 440786851;
    const SEGMENT = 408125543;
    const CLUSTER = 524531317;
    function invalid() {
      throw new RangeError("Invalid template WebM");
    }
    function readVint(bytes, start, end, isId = false) {
      const first = bytes[start];
      if (start >= end || !first) invalid();
      const width = Math.clz32(first) - 23;
      if (start + width > end || isId && width > 4) invalid();
      const mask = 255 >>> width;
      let value = isId ? first : first & mask;
      let unknown = !isId && value === mask;
      for (let i = 1; i < width; i++) {
        value = value * 256 + bytes[start + i];
        unknown = unknown && bytes[start + i] === 255;
      }
      if (!unknown && !Number.isSafeInteger(value)) invalid();
      return { value: unknown ? -1 : value, width };
    }
    function field(elements, id, required = false) {
      let match;
      for (const element of elements) {
        if (element.id !== id) continue;
        if (match) invalid();
        match = element;
      }
      if (!match && required) invalid();
      return match;
    }
    function isSupportedTemplateWebm(bytes, { maxSide = Infinity } = {}) {
      if (!Buffer.isBuffer(bytes) || !bytes.length) return false;
      let count = 0;
      function children(parent) {
        const result = [];
        for (let offset = parent.start; offset < parent.end; ) {
          if (++count > MAX_ELEMENTS) invalid();
          const id = readVint(bytes, offset, parent.end, true);
          const size = readVint(bytes, offset + id.width, parent.end);
          const start = offset + id.width + size.width;
          if (size.value < 0 && id.value !== SEGMENT) invalid();
          const end = size.value < 0 ? parent.end : start + size.value;
          if (end > parent.end) invalid();
          result.push({ id: id.value, start, end });
          offset = end;
        }
        return result;
      }
      function uint(element) {
        const length = element.end - element.start;
        if (length < 1 || length > 8) invalid();
        let value = 0;
        for (let i = element.start; i < element.end; i++) value = value * 256 + bytes[i];
        if (!Number.isSafeInteger(value)) invalid();
        return value;
      }
      function decimal(element) {
        const length = element.end - element.start;
        if (length === 4) return bytes.readFloatBE(element.start);
        if (length === 8) return bytes.readDoubleBE(element.start);
        invalid();
      }
      function string(element) {
        return bytes.toString("latin1", element.start, element.end);
      }
      try {
        const root = children({ start: 0, end: bytes.length });
        if (root[0]?.id !== EBML || root.some(({ id }) => ![EBML, SEGMENT, 236, 191].includes(id))) return false;
        const header = children(field(root, EBML, true));
        if (string(field(header, 17026, true)) !== "webm") return false;
        const segment = children(field(root, SEGMENT, true));
        const info = children(field(segment, 357149030, true));
        const scaleField = field(info, 2807729);
        const nsPerTick = scaleField ? uint(scaleField) : 1e6;
        if (nsPerTick <= 0) return false;
        const durationField = field(info, 17545);
        const duration = durationField ? decimal(durationField) * nsPerTick : void 0;
        const limit = MAX_WEBM_SECONDS * NS_PER_SECOND;
        if (durationField && !(duration > 0 && duration <= limit)) return false;
        const tracks = children(field(segment, 374648427, true));
        const track = children(field(tracks, 174, true));
        const trackNumber = uint(field(track, 215, true));
        const codec = string(field(track, 134, true));
        if (!trackNumber || uint(field(track, 131, true)) !== 1 || !["V_VP8", "V_VP9"].includes(codec)) return false;
        if (field(track, 225) || field(track, 28032)) return false;
        const trackScale = field(track, 2306383);
        if (trackScale && decimal(trackScale) !== 1) return false;
        const video = children(field(track, 224, true));
        const width = uint(field(video, 176, true)), height = uint(field(video, 186, true));
        if (!width || !height || width > maxSide || height > maxSide) return false;
        const defaultField = field(track, 2352003);
        const frameDuration = defaultField ? uint(defaultField) : 0;
        let latestStart = -1;
        let latestKnownEnd = -1;
        let latestUnknownStart = -1;
        for (const item of segment) {
          if (item.id !== CLUSTER) continue;
          const cluster = children(item);
          const clusterTicks = uint(field(cluster, 231, true));
          for (const entry of cluster) {
            let block = entry;
            let blockDuration;
            if (entry.id === 160) {
              const group = children(entry);
              block = field(group, 161, true);
              const explicit = field(group, 155);
              if (explicit) blockDuration = uint(explicit) * nsPerTick;
            } else if (entry.id !== 163) continue;
            const number = readVint(bytes, block.start, block.end);
            const pos = block.start + number.width;
            if (number.value !== trackNumber || pos + 3 >= block.end) return false;
            const time = (clusterTicks + bytes.readInt16BE(pos)) * nsPerTick;
            if (time < 0 || time >= limit) return false;
            latestStart = Math.max(latestStart, time);
            const lacing = bytes[pos + 2] & 6;
            if (lacing && pos + 4 >= block.end) return false;
            const frames = lacing ? bytes[pos + 3] + 1 : 1;
            const span = blockDuration ?? frameDuration * frames;
            if (span) latestKnownEnd = Math.max(latestKnownEnd, time + span);
            else latestUnknownStart = Math.max(latestUnknownStart, time);
          }
        }
        if (latestStart < 0) return false;
        if (!durationField && latestUnknownStart === latestStart) return false;
        const rounding = Math.min(nsPerTick / 2, 1e6);
        return latestStart < (duration ?? limit) && latestKnownEnd <= (duration ?? limit) + rounding;
      } catch (error) {
        if (error instanceof RangeError) return false;
        throw error;
      }
    }
    const MAX_FILE2 = 12 * 1024 * 1024;
    const MAX_SIDE = 4096;
    const TYPES = {
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
      jpg: "image/jpeg",
      webm: "video/webm",
      ogg: "audio/ogg",
      mp3: "audio/mpeg",
      wav: "audio/wav",
      woff2: "font/woff2",
      ttf: "font/ttf"
    };
    function mediaType2(asset) {
      const match = typeof asset === "string" && /^[a-f0-9]{64}\.([a-z0-9]+)$/.exec(asset);
      return match && Object.hasOwn(TYPES, match[1]) ? TYPES[match[1]] : null;
    }
    function sniffImage(buffer) {
      if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
      if (buffer.readUInt32BE(0) === 2303741511 && buffer.readUInt32BE(4) === 218765834 && buffer.toString("ascii", 12, 16) === "IHDR") {
        return { ext: ".png", width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
      }
      if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
        const chunk = buffer.toString("ascii", 12, 16);
        if (chunk === "VP8X") return { ext: ".webp", width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
        if (chunk === "VP8L" && buffer[20] === 47) {
          const bits = buffer.readUInt32LE(21);
          return { ext: ".webp", width: 1 + (bits & 16383), height: 1 + (bits >> 14 & 16383) };
        }
        if (chunk === "VP8 " && buffer.length >= 30) {
          return { ext: ".webp", width: buffer.readUInt16LE(26) & 16383, height: buffer.readUInt16LE(28) & 16383 };
        }
      }
      return null;
    }
    function jpegSize(data) {
      let i = 2;
      while (i + 9 < data.length && data[i] === 255) {
        while (data[i] === 255) i++;
        const marker = data[i++];
        if (i + 2 > data.length || marker === 218) break;
        const size = data.readUInt16BE(i);
        if (size < 2 || i + size > data.length) break;
        if (marker >= 192 && marker <= 195 && size >= 8) {
          return { ext: ".jpg", width: data.readUInt16BE(i + 5), height: data.readUInt16BE(i + 3) };
        }
        i += size;
      }
      return null;
    }
    function isMp3(data) {
      let offset = 0;
      if (data.toString("latin1", 0, 3) === "ID3") {
        for (const n of data.subarray(6, 10)) {
          if (n > 127) return false;
          offset = offset * 128 + n;
        }
        offset += 10;
      }
      if (offset + 4 >= data.length) return false;
      const header = data.readUInt32BE(offset);
      return header >>> 21 === 2047 && (header >>> 19 & 3) !== 1 && (header >>> 17 & 3) === 1 && (header >>> 12 & 15) !== 15 && (header >>> 10 & 3) !== 3;
    }
    function sniffFormat(data) {
      if (!Buffer.isBuffer(data) || data.length < 24 || data.length > MAX_FILE2) return null;
      const signature = data.toString("latin1", 0, 4);
      let image = sniffImage(data);
      if (image?.ext === ".png" && (data.readUInt32BE(8) !== 13 || data.indexOf("IDAT", 33) < 0 || data.indexOf("IEND", 41) < 0)) return null;
      if (image?.ext === ".webp" && data.readUInt32LE(4) + 8 !== data.length) return null;
      if (data.readUInt16BE(0) === 65496 && data.lastIndexOf(Buffer.from([255, 217])) > 8) image = jpegSize(data);
      if (/^GIF8[79]a$/.test(data.toString("latin1", 0, 6)) && data.indexOf(44, 13) >= 0 && data.includes(59, 23)) {
        image = { ext: ".gif", width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
      }
      if (image) return image.width > 0 && image.width <= MAX_SIDE && image.height > 0 && image.height <= MAX_SIDE ? image.ext.slice(1) : null;
      if (data.readUInt32BE(0) === 440786851 && isSupportedTemplateWebm(data, { maxSide: MAX_SIDE })) return "webm";
      if (signature === "RIFF" && data.toString("latin1", 8, 12) === "WAVE" && data.length > 44 && data.indexOf("fmt ", 12) >= 0 && data.indexOf("data", 20) >= 0) return "wav";
      if (signature === "OggS" && data[4] === 0 && data[26] > 0) {
        const start = 27 + data[26];
        if (/^(?:OpusHead|\x01vorbis)/.test(data.toString("latin1", start, start + 8))) return "ogg";
      }
      if (isMp3(data)) return "mp3";
      if (data.length > 4 * 1024 * 1024) return null;
      if (signature === "wOF2" && data.length > 48 && data.readUInt32BE(8) === data.length && data.readUInt16BE(12) && data.readUInt32BE(16) <= 32 * 1024 * 1024) return "woff2";
      if (data.readUInt32BE(0) === 65536 || signature === "true") {
        const count = data.readUInt16BE(4);
        if (!count || count > 256 || 12 + 16 * count > data.length) return null;
        for (let i = 0; i < count; i++) {
          const p = 12 + i * 16;
          if (data.readUInt32BE(p + 8) + data.readUInt32BE(p + 12) > data.length) return null;
        }
        return "ttf";
      }
      return null;
    }
    return { MAX_FILE: MAX_FILE2, mediaType: mediaType2, detect: (bytes) => sniffFormat(new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength)) };
  }
  const { MAX_FILE, mediaType, detect } = mediaTools();
  const MiB = 1024 * 1024;
  const MAX_JSON = 4 * MiB;
  const MAX_LIBRARY = 16 * MiB;
  const MAX_MEDIA = 48 * MiB;
  const MAX_ARCHIVE = MAX_MEDIA + MAX_JSON + MiB;
  const MAX_ITEMS = 64;
  const MAX_ASSETS = 1024;
  const MAX_DISK = 512 * MiB;
  const LIMIT = "LIMIT_EXCEEDED", PACKAGE = "BAD_PACKAGE", UNAVAILABLE = "STORE_UNAVAILABLE";
  const encoder = new TextEncoder();
  const urls = /* @__PURE__ */ new Map();
  let catalog, db, opening;
  class StoreError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }
  function check(ok, code = "INVALID_DESIGN") {
    if (!ok) throw new StoreError(code);
  }
  function failure(error) {
    if (error instanceof StoreError) return error;
    return new StoreError(error?.name === "QuotaExceededError" ? LIMIT : UNAVAILABLE);
  }
  function json(value, limit) {
    const text = JSON.stringify(value);
    check(typeof text === "string");
    check(text.length <= limit && encoder.encode(text).length <= limit, LIMIT);
    return text;
  }
  function cleanItem({ id, name, design, revision } = {}) {
    const label = typeof name === "string" ? name.replace(/[\0-\x1f\x7f]/g, "").trim() : "";
    check(label && label.length <= 80 && window.AlertDesign.events.includes(design?.event));
    let normalized;
    try {
      normalized = window.AlertDesign.normalize(design, catalog);
    } catch (_) {
      throw new StoreError("INVALID_DESIGN");
    }
    const item = { id, name: label, design: normalized };
    if (revision != null) {
      check(typeof revision === "string" && /^[a-f0-9-]{36}$/.test(revision));
      item.revision = revision;
    }
    json(item, MAX_JSON);
    return item;
  }
  function refs(design) {
    const assets = [...new Set(window.AlertDesign.assets(design))];
    check(assets.length <= MAX_ASSETS, LIMIT);
    check(assets.every(mediaType), "BAD_ASSET");
    return assets;
  }
  function requireFiles(design, files) {
    const assets = refs(design);
    let total = 0;
    for (const asset of assets) {
      const file = files.get(asset);
      check(file, "MISSING_ASSET");
      total += file.size;
    }
    check(total <= MAX_MEDIA, LIMIT);
    return assets;
  }
  function describe(asset, file) {
    return { asset, kind: mediaType(asset).split("/")[0], bytes: file.size };
  }
  async function identify(bytes) {
    check(bytes.length <= MAX_FILE, LIMIT);
    const format = detect(bytes);
    check(format, "BAD_ASSET");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") + "." + format;
  }
  async function upload(body, archive2) {
    const code = archive2 ? PACKAGE : "BAD_ASSET";
    check(body instanceof FormData && [...body.keys()].length === 1, code);
    const file = body.get("file");
    check(file instanceof Blob && file.size, code);
    check(file.size <= (archive2 ? MAX_ARCHIVE : MAX_FILE), LIMIT);
    return new Uint8Array(await file.arrayBuffer());
  }
  function directory(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.length);
    const u16 = (i) => view.getUint16(i, true), u32 = (i) => view.getUint32(i, true);
    const nameAt = (pos, n) => {
      check(n > 0 && n <= 80 && pos + n <= data.length, PACKAGE);
      return String.fromCharCode(...data.subarray(pos, pos + n));
    };
    const start = Math.max(0, data.length - 22 - 65535);
    let end = data.length - 22;
    while (end >= start && (u32(end) !== 101010256 || end + 22 + u16(end + 20) !== data.length)) end--;
    check(end >= start && u32(end + 4) === 0, PACKAGE);
    const count = u16(end + 10), offset = u32(end + 16);
    check(count && count <= MAX_ASSETS + 1 && count === u16(end + 8) && offset + u32(end + 12) === end, PACKAGE);
    let cursor = offset, total = 0;
    const entries = [], names = /* @__PURE__ */ new Set();
    for (let i = 0; i < count; i++) {
      check(cursor + 46 <= end && u32(cursor) === 33639248 && !u16(cursor + 34), PACKAGE);
      const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
      const compressed = u32(cursor + 20), size = u32(cursor + 24);
      const name = nameAt(cursor + 46, u16(cursor + 28)), manifest = name === "design.json";
      const attributes = u32(cursor + 38), local = u32(cursor + 42);
      check((manifest || mediaType(name)) && !names.has(name) && !(attributes & 16) && attributes >>> 28 !== 10 && !(flags & ~2062) && (method === 0 || method === 8), PACKAGE);
      names.add(name);
      if (!manifest) total += size;
      check(size && size <= (manifest ? MAX_JSON : MAX_FILE) && total <= MAX_MEDIA, LIMIT);
      check(local + 30 <= offset && u32(local) === 67324752 && u16(local + 6) === flags && u16(local + 8) === method && nameAt(local + 30, u16(local + 26)) === name, PACKAGE);
      const from = local + 30 + name.length + u16(local + 28);
      const to = from + compressed;
      check(compressed && to <= offset && (method || compressed === size), PACKAGE);
      let header = local + 14;
      if (flags & 8) header = to + (u32(to) === 134695760 ? 4 : 0);
      check(header + 12 <= offset && u32(header) === crc && u32(header + 4) === compressed && u32(header + 8) === size, PACKAGE);
      entries.push({ name, local, from, to, next: flags & 8 ? header + 12 : to, size, crc, method });
      cursor += 46 + name.length + u16(cursor + 30) + u16(cursor + 32);
    }
    check(cursor === end && names.has("design.json"), PACKAGE);
    entries.sort((a, b) => a.local - b.local);
    for (let i = 1; i < entries.length; i++) check(entries[i].local >= entries[i - 1].next, PACKAGE);
    return entries;
  }
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n >>> 1 ^ (n & 1 ? 3988292384 : 0);
    return n;
  });
  function extract(data, { from, to, method, size, crc }) {
    let bytes = data.subarray(from, to);
    if (method === 8) {
      bytes = new Uint8Array(size);
      let used = 0, stalled = 0;
      const inflater = new window.fflate.Inflate((chunk) => {
        check(used + chunk.length <= size, LIMIT);
        bytes.set(chunk, used);
        used += chunk.length;
      });
      for (let p = from; p < to; p += 4096) {
        const end = Math.min(to, p + 4096), before = used;
        inflater.push(data.subarray(p, end), end === to);
        stalled = used === before ? stalled + end - p : 0;
        check(stalled <= 131072, PACKAGE);
      }
      check(used === size, PACKAGE);
    }
    let sum = -1;
    for (let i = 0; i < bytes.length; i++) sum = sum >>> 8 ^ crcTable[(sum ^ bytes[i]) & 255];
    check(~sum >>> 0 === crc, PACKAGE);
    return bytes;
  }
  async function unpack(data) {
    try {
      const entries = directory(data);
      const manifest = entries.find((entry) => entry.name === "design.json");
      const doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(extract(data, manifest)));
      check(doc.version === 1, PACKAGE);
      const item = cleanItem({ name: doc.name, design: doc.design });
      const expected = new Set(refs(item.design));
      check(expected.size + 1 === entries.length, PACKAGE);
      const files = /* @__PURE__ */ new Map();
      for (const entry of entries) {
        if (entry === manifest) continue;
        check(expected.has(entry.name), PACKAGE);
        const bytes = extract(data, entry);
        check(await identify(bytes) === entry.name, PACKAGE);
        files.set(entry.name, new Blob([bytes], { type: mediaType(entry.name) }));
      }
      if (item.design.code) item.design.code.enabled = false;
      return { item, files };
    } catch (error) {
      if (error instanceof StoreError && error.code === LIMIT) throw error;
      throw new StoreError(PACKAGE);
    }
  }
  async function archive(item, files) {
    check(item, "NOT_FOUND");
    const manifest = json({ version: 1, name: item.name, design: item.design }, MAX_JSON);
    const entries = { "design.json": [encoder.encode(manifest), { level: 6 }] };
    for (const asset of requireFiles(item.design, files)) {
      const bytes2 = new Uint8Array(await files.get(asset).arrayBuffer());
      check(await identify(bytes2) === asset, "MISSING_ASSET");
      entries[asset] = bytes2;
    }
    const bytes = window.fflate.zipSync(entries, { level: 0 });
    check(bytes.length <= MAX_ARCHIVE, LIMIT);
    return new Blob([bytes], { type: "application/zip" });
  }
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request2 = indexedDB.open("elitesand-alert-demo-v1", 1);
      request2.onupgradeneeded = () => {
        request2.result.createObjectStore("library");
        request2.result.createObjectStore("media", { keyPath: "asset" });
      };
      request2.onerror = () => reject(request2.error);
      request2.onsuccess = () => {
        const handle = request2.result;
        handle.onversionchange = () => {
          handle.close();
          if (db === handle) {
            db = null;
            opening = null;
          }
        };
        resolve(handle);
      };
    });
  }
  function restore(raw) {
    if (raw === void 0) return { version: 1, items: [], active: {}, rules: [] };
    try {
      const { version, items, active, rules = [] } = raw;
      check(version === 1 && Array.isArray(items) && items.length <= MAX_ITEMS);
      check(active && typeof active === "object" && !Array.isArray(active));
      const records = items.map(cleanItem);
      const ids = /* @__PURE__ */ new Map();
      for (const { id, design } of records) {
        check(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id) && !ids.has(id));
        ids.set(id, design.event);
      }
      for (const [event, id] of Object.entries(active)) check(ids.get(id) === event);
      const state = { version, items: records, active };
      const restored = window.AlertRules.normalize(rules, records);
      if (restored.length) state.rules = restored;
      window.AlertPublication.validate(state, raw.published, (d) => window.AlertDesign.normalize(d, catalog), check);
      json(state, MAX_LIBRARY);
      state.rules = restored;
      return state;
    } catch (_) {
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
      const tx = db.transaction(["library", "media"], write ? "readwrite" : "readonly");
      const index = tx.objectStore("library"), media = tx.objectStore("media");
      const raw = index.get("index"), rows = media.getAll();
      let error, value, files;
      tx.onabort = () => reject(error || tx.error);
      tx.oncomplete = () => resolve({ value, files });
      rows.onsuccess = () => {
        try {
          const state = restore(raw.result);
          files = new Map(rows.result.map((row) => [row.asset, row.file]));
          capacity(files);
          value = action(state, files);
          if (!write) return;
          if (!state.rules.length) delete state.rules;
          json(state, MAX_LIBRARY);
          capacity(files);
          const previous = new Set(rows.result.map((row) => row.asset));
          for (const asset of previous) if (!files.has(asset)) media.delete(asset);
          for (const [asset, file] of files) if (!previous.has(asset)) media.add({ asset, file });
          index.put(state, "index");
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
    });
  }
  function list(state, files) {
    const { items, active, rules } = state;
    const used = new Set([...items, ...state.published || []].flatMap((item) => refs(item.design)));
    const media = Array.from(files, ([asset, file]) => ({ ...describe(asset, file), used: used.has(asset) }));
    return { items, active, media, rules, ...window.AlertPublication.status(state) };
  }
  function save(state, files, body) {
    const { items, active } = state;
    const id = body?.id || crypto.randomUUID();
    const index = items.findIndex((item2) => item2.id === id);
    if (body?.id) check(index >= 0, "NOT_FOUND");
    if (index < 0) check(items.length < MAX_ITEMS, LIMIT);
    const item = cleanItem({ id, name: body?.name, design: body?.design, revision: crypto.randomUUID() });
    const pub = window.AlertPublication;
    const live = pub.update(state, item, body, pub.linked(state).has(id), check);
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
    if (method === "POST") {
      if (path === "") return save(state, files, body);
      if (path === "/asset") {
        if (!files.has(body.asset)) files.set(body.asset, body.file);
        return describe(body.asset, body.file);
      }
      if (path === "/import") {
        for (const [asset, file] of body.files) if (!files.has(asset)) files.set(asset, file);
        return save(state, files, body.item);
      }
      if (path === "/rules") {
        state.rules = window.AlertRules.replace(state.rules, body.event, body.rules, items);
        const ids = new Set(state.rules.filter((r) => r.enabled && r.event === body.event).flatMap((r) => r.targets));
        for (const item of items) if (ids.has(item.id)) requireFiles(item.design, files);
        return list(state, files);
      }
      if (path === "/activate") {
        const { event, id } = body;
        check(window.AlertDesign.events.includes(event) && typeof id === "string");
        if (id === "") delete active[event];
        else {
          const item = items.find((entry) => entry.id === id);
          check(item, "NOT_FOUND");
          check(item.design.event === event);
          requireFiles(item.design, files);
          active[event] = id;
          if (state.published) state.published = state.published.filter((row) => row.id !== id);
        }
        return list(state, files);
      }
    }
    if (method === "DELETE" && path.startsWith("/")) {
      if (path.startsWith("/asset/")) {
        const asset = path.slice(7);
        check(files.has(asset), "NOT_FOUND");
        check(![...items, ...state.published || []].some((item) => refs(item.design).includes(asset)), "ASSET_IN_USE");
        files.delete(asset);
      } else {
        const id = path.slice(1);
        const index = items.findIndex((entry) => entry.id === id);
        check(index >= 0, "NOT_FOUND");
        items.splice(index, 1);
        if (state.published) state.published = state.published.filter((row) => row.id !== id);
        state.rules = window.AlertRules.prune(state.rules, items);
        for (const event of Object.keys(active)) if (active[event] === id) delete active[event];
      }
      return list(state, files);
    }
    throw new StoreError("NOT_FOUND");
  }
  async function reconcile(files, fresh) {
    for (const [asset, data] of urls) {
      if (files.has(asset)) continue;
      URL.revokeObjectURL(data.url);
      urls.delete(asset);
    }
    for (const [asset, file] of files) {
      if (urls.has(asset)) continue;
      if (fresh?.get(asset) !== file) {
        check(await identify(new Uint8Array(await file.arrayBuffer())) === asset, "BAD_ASSET");
      }
      urls.set(asset, { file, url: URL.createObjectURL(file) });
    }
  }
  async function initialize() {
    try {
      const response = await fetch("alert-show/catalog.json");
      check(response.ok, UNAVAILABLE);
      catalog = await response.json();
      check(catalog && Array.isArray(catalog.tiers) && Array.isArray(catalog.donation), UNAVAILABLE);
      db = await openDatabase();
      const { files } = await transaction(false, () => {
      });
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
    if (method === "GET" && path === "") {
      const { value: value2, files: files2 } = await transaction(false, list);
      await reconcile(files2);
      return { ...value2, pieceEditing: true, keyframes: true, composition: true, animationTools: true, studio: true };
    }
    if (method === "GET" && (binary || path.endsWith("/export"))) {
      const match = /^\/([a-f0-9-]{36})\/export$/.exec(path);
      check(match, "NOT_FOUND");
      const { value: value2, files: files2 } = await transaction(false, (state) => state.items.find((item) => item.id === match[1]));
      return archive(value2, files2);
    }
    let fresh;
    if (method === "POST") {
      if (path === "/asset") {
        const bytes = await upload(body, false);
        const asset = await identify(bytes);
        body = { asset, file: new Blob([bytes], { type: mediaType(asset) }) };
        fresh = /* @__PURE__ */ new Map([[asset, body.file]]);
      } else if (path === "/import") {
        body = await unpack(await upload(body, true));
        fresh = body.files;
      } else {
        body = JSON.parse(json(body, MAX_JSON + 1024));
        check(body && typeof body === "object");
      }
    }
    const { value, files } = await transaction(true, (state, files2) => edit(path, method, state, files2, body));
    await reconcile(files, fresh);
    return value;
  }
  let queue = Promise.resolve(), pending = 0;
  async function request(path, method = "GET", body, binary = false) {
    check(pending < 2, "BUSY");
    pending++;
    const result = queue.then(() => dispatch(path, method, body, binary));
    queue = result.catch(() => {
    });
    try {
      return await result;
    } catch (error) {
      throw failure(error);
    } finally {
      pending--;
    }
  }
  async function blob(asset) {
    if (!mediaType(asset)) return null;
    await ready();
    return urls.get(asset)?.file || null;
  }
  function url(asset) {
    return urls.get(asset)?.url || "";
  }
  window.AlertDemoStore = { ready, request, blob, url };
})();
