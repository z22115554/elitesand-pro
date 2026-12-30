'use strict';

// Inspect WebM container metadata synchronously during package/folder validation.
// Skip compressed frame content (including VP8/VP9 alpha BlockAdditions).
const MAX_WEBM_SECONDS = 30;
const NS_PER_SECOND = 1e9;
const MAX_ELEMENTS = 65536;
const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;

function invalid() { throw new RangeError('Invalid template WebM'); }

// IDs retain the marker bit; size and track numbers use its position as a width.
function readVint(bytes, start, end, isId = false) {
  const first = bytes[start];
  if (start >= end || !first) invalid();
  const width = Math.clz32(first) - 23;
  if (start + width > end || (isId && width > 4)) invalid();
  const mask = 0xff >>> width;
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
    for (let offset = parent.start; offset < parent.end;) {
      if (++count > MAX_ELEMENTS) invalid();
      const id = readVint(bytes, offset, parent.end, true);
      const size = readVint(bytes, offset + id.width, parent.end);
      const start = offset + id.width + size.width;
      // A finite asset may have an unknown-size outer Segment. Nested elements
      // need explicit bounds so frame metadata cannot hide sibling elements.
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

  function string(element) { return bytes.toString('latin1', element.start, element.end); }

  try {
    const root = children({ start: 0, end: bytes.length });
    if (root[0]?.id !== EBML || root.some(({ id }) => ![EBML, SEGMENT, 0xec, 0xbf].includes(id))) return false;
    const header = children(field(root, EBML, true));
    if (string(field(header, 0x4282, true)) !== 'webm') return false;
    const segment = children(field(root, SEGMENT, true));
    const info = children(field(segment, 0x1549a966, true));
    const scaleField = field(info, 0x2ad7b1);
    const nsPerTick = scaleField ? uint(scaleField) : 1000000;
    if (nsPerTick <= 0) return false;
    const durationField = field(info, 0x4489);
    const duration = durationField ? decimal(durationField) * nsPerTick : undefined;
    const limit = MAX_WEBM_SECONDS * NS_PER_SECOND;
    if (durationField && !(duration > 0 && duration <= limit)) return false;

    const tracks = children(field(segment, 0x1654ae6b, true));
    const track = children(field(tracks, 0xae, true)); // Exactly one TrackEntry.
    const trackNumber = uint(field(track, 0xd7, true));
    const codec = string(field(track, 0x86, true));
    if (!trackNumber || uint(field(track, 0x83, true)) !== 1 || !['V_VP8', 'V_VP9'].includes(codec)) return false;
    if (field(track, 0xe1) || field(track, 0x6d80)) return false; // Audio or encoded/encrypted content.
    const trackScale = field(track, 0x23314f);
    if (trackScale && decimal(trackScale) !== 1) return false;
    const video = children(field(track, 0xe0, true));
    const width = uint(field(video, 0xb0, true)), height = uint(field(video, 0xba, true));
    if (!width || !height || width > maxSide || height > maxSide) return false;
    const defaultField = field(track, 0x23e383);
    const frameDuration = defaultField ? uint(defaultField) : 0;
    let latestStart = -1;
    let latestKnownEnd = -1;
    let latestUnknownStart = -1;
    for (const item of segment) {
      if (item.id !== CLUSTER) continue;
      const cluster = children(item);
      const clusterTicks = uint(field(cluster, 0xe7, true));
      for (const entry of cluster) {
        let block = entry;
        let blockDuration;
        if (entry.id === 0xa0) {
          const group = children(entry);
          block = field(group, 0xa1, true);
          const explicit = field(group, 0x9b);
          if (explicit) blockDuration = uint(explicit) * nsPerTick;
        } else if (entry.id !== 0xa3) continue;
        const number = readVint(bytes, block.start, block.end);
        const pos = block.start + number.width;
        if (number.value !== trackNumber || pos + 3 >= block.end) return false;
        const time = (clusterTicks + bytes.readInt16BE(pos)) * nsPerTick;
        if (time < 0 || time >= limit) return false;
        latestStart = Math.max(latestStart, time);
        const lacing = bytes[pos + 2] & 0x06;
        if (lacing && pos + 4 >= block.end) return false;
        const frames = lacing ? bytes[pos + 3] + 1 : 1;
        const span = blockDuration ?? (frameDuration * frames);
        if (span) latestKnownEnd = Math.max(latestKnownEnd, time + span);
        else latestUnknownStart = Math.max(latestUnknownStart, time);
      }
    }
    if (latestStart < 0) return false;
    // A missing Segment Duration is usable when the final frame's end is known.
    if (!durationField && latestUnknownStart === latestStart) return false;
    // Frame timestamps are rounded to whole ticks (e.g. 30 fps in a 1 ms clock).
    const rounding = Math.min(nsPerTick / 2, 1000000);
    return latestStart < (duration ?? limit) && latestKnownEnd <= (duration ?? limit) + rounding;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

module.exports = { isSupportedTemplateWebm, MAX_WEBM_SECONDS };
