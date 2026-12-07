'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { isSupportedTemplateWebm, MAX_WEBM_SECONDS } = require('../server/services/custom-template-webm');

// This is the real VP9, 7.6-second picker animation already shipped with the app.
const preview = fs.readFileSync(path.join(__dirname, '../public/assets/template-previews/lightboard.webm'));

// Two real, transparent 16×16 VP8 frames (libvpx, yuva420p, 2 fps); includes
// AlphaMode and BlockGroup/BlockAdditions, unlike the opaque picker animation.
const transparent = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIsEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEXTbuMU6uEHFO7a1OsggIW7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECPQAAAAAAAFlSua8yuAQAAAAAAAEPXgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhB3NZQDglLCBELqBEJqBAlPAgQFVsIRVuYEBElTDZ9Bzc81jwItjxYgAAAAAAAAAAWfImEWjh0VOQ09ERVJEh4tMYXZjIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVApOeBAKDnob2BAAAA8AIAnQEqEAAQAABHCIWFiIWEiAICAnWqA/gD+gINTRgA/v1u8//jmTcwxP+Obf/xYTwOKMj/8VEAdaGlpqPugQGlnhACAJ0BKhAAEAAARwiFhYiFhIgCAgAMDWAA/vhbwKC2oZWBAfQAsQEABRCsABgAGFgv9AAIAAB1oZimlu6BAaWRsQEABRCsABgAGFgv9AAIAAD7gv4MHFO7a5G7j7OBALeK94EB8YIBbPCBAw==',
  'base64'
);

function replace(source, before, after) {
  const original = Buffer.from(before, 'hex');
  const replacement = Buffer.from(after, 'hex');
  assert.equal(replacement.length, original.length);
  const offset = source.indexOf(original);
  assert.ok(offset >= 0, 'Fixture field must exist');
  const changed = Buffer.from(source);
  replacement.copy(changed, offset);
  return changed;
}

function withDuration(ticks) {
  const changed = Buffer.from(preview);
  const offset = changed.indexOf(Buffer.from('448988', 'hex'));
  assert.ok(offset >= 0);
  changed.writeDoubleBE(ticks, offset + 3);
  return changed;
}

test('accepts a bundled VP9 preview and a VP8 video carrying alpha', () => {
  assert.equal(isSupportedTemplateWebm(preview), true);
  assert.equal(isSupportedTemplateWebm(transparent), true);
});

test('requires complete WebM structure, a video track, and a supported codec', () => {
  assert.equal(isSupportedTemplateWebm(preview.subarray(0, 36)), false);
  assert.equal(isSupportedTemplateWebm(preview.subarray(0, preview.length - 4)), false);
  assert.equal(isSupportedTemplateWebm(replace(preview, '7765626d', '66616b65')), false);
  assert.equal(isSupportedTemplateWebm(replace(preview, '83810123e383', '83810223e383')), false);
  assert.equal(isSupportedTemplateWebm(replace(preview, '565f565039', '565f415631')), false);
});

test('rejects multiple TrackEntries, including an additional audio track', () => {
  // Replace the 20-byte Video field with an equivalent shorter one; promote
  // the released bytes to a sibling TrackEntry without changing Segment sizes.
  const dual = replace(preview, 'ae0100000000000041', 'ae010000000000003c');
  const changed = replace(dual, 'e092b0820280ba8201689a810255b08455b98101', 'e08db0820280ba8201689a8102ec80ae83838102');
  assert.equal(isSupportedTemplateWebm(changed), false);
});

test('duration is bounded even when metadata contradicts actual frame timestamps', () => {
  assert.equal(isSupportedTemplateWebm(withDuration(MAX_WEBM_SECONDS * 1000 + 1)), false);
  assert.equal(isSupportedTemplateWebm(withDuration(NaN)), false);
  assert.equal(isSupportedTemplateWebm(withDuration(5)), false);
  // An omitted Duration must not let a long frame timeline pass the limit.
  const noDuration = replace(preview, '448988', '448a88');
  assert.equal(isSupportedTemplateWebm(replace(noDuration, '2ad7b1830f4240', '2ad7b183f42400')), false);
});

test('missing Segment duration is accepted only when final frame duration can be measured', () => {
  const noDuration = replace(preview, '448988', '448a88');
  assert.equal(isSupportedTemplateWebm(noDuration), true);
  assert.equal(isSupportedTemplateWebm(replace(noDuration, '23e38384', '23e38484')), false);
});
