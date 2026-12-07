'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateStaticSvg, MAX_STATIC_SVG_BYTES } = require('../server/services/custom-template-svg');

const namespace = 'http://www.w3.org/2000/svg';
function svg(body) {
  return Buffer.from(`<svg xmlns="${namespace}" viewBox="0 0 240 160">${body}</svg>`);
}

test('靜態剪報素材可用漸層、裁切、路徑、文字與行內繪圖樣式', () => {
  const artwork = svg(`
    <title>剪報 &amp; 拼貼</title><desc>紙張與鉛字</desc>
    <g clip-path="url(#edge)" transform="translate(4, 0) rotate(-2)">
      <rect x="0" y="0" width="100%" height="100%" style="fill:url('#paper');stroke:#424242;stroke-width:1.5"/>
      <text x="8" y="36" font-family="serif" font-size="24" xml:space="preserve"><tspan>聲 嶼</tspan></text>
      <circle cx="12" cy="45" r="3" fill="url(#ink)"/>
      <line x1="20" y1="46" x2="150" y2="46" stroke="currentColor" stroke-dasharray="2 1"/>
    </g>
    <defs>
      <clipPath id="edge"><path d="M0 0h200v140l-8-2-6 4-10-3H0Z"/></clipPath>
      <linearGradient id="paper" x1="0%" x2="100%">
        <stop offset="0" stop-color="#fff"/><stop offset="1" style="stop-color:rgb(218, 214, 198)"/>
      </linearGradient>
      <radialGradient id="ink"><stop offset="1" stop-color="black"/></radialGradient>
    </defs>`);
  assert.equal(validateStaticSvg(artwork), true);
});

test('接受常見編輯器的 UTF-8 宣告、註解及命名空間', () => {
  const vector = `<?xml version="1.0" encoding="UTF-8"?>
    <!-- Exported artwork -->
    <svg xmlns="${namespace}" xmlns:xlink="http://www.w3.org/1999/xlink"
         role="img" aria-label="mark" viewBox="0 0 32 32">
      <polygon points="1,1 16,30 31,1" fill="none" stroke="blue"/>
    </svg>`;
  assert.equal(validateStaticSvg(Buffer.from('\uFEFF' + vector)), true);
  assert.equal(validateStaticSvg(svg('')), true);
});

test('只接收 SVG 命名空間的 UTF-8 XML 圖片', () => {
  assert.equal(validateStaticSvg(Buffer.from('<svg/>')), false);
  assert.equal(validateStaticSvg(Buffer.from('<svg xmlns="urn:example"/>')), false);
  assert.equal(validateStaticSvg(svg('<g>')), false);
  assert.equal(validateStaticSvg(Buffer.concat([svg(''), svg('')])), false);
  assert.equal(validateStaticSvg(Buffer.from([0xff, 0xfe, 0x41, 0x00])), false);
  assert.equal(validateStaticSvg(Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?><svg xmlns="${namespace}"/>`)), false);
});

test('只採用靜態子集合與同檔圖形參照', () => {
  for (const body of [
    '<animate/>', '<image/>', '<filter/>', '<style/>', '<foreignObject/>', '<script/>',
    '<rect style="background:none"/>', '<image href="paper.png"/>',
    '<rect fill="url(paper.svg)"/>', '<rect fill="url(#missing)"/>',
    '<rect id="paper"/><rect fill="url(#paper)"/>',
    '<g id="a"/><g id="a"/>',
  ]) {
    assert.equal(validateStaticSvg(svg(body)), false, body);
  }
  assert.equal(validateStaticSvg(Buffer.from(`<!DOCTYPE svg><svg xmlns="${namespace}"/>`)), false);
  assert.equal(validateStaticSvg(Buffer.from(`<?editor test?><svg xmlns="${namespace}"/>`)), false);
});

test('對素材大小、元素數及巢狀深度設上限', () => {
  assert.equal(validateStaticSvg(Buffer.alloc(MAX_STATIC_SVG_BYTES + 1, 0x20)), false);
  assert.equal(validateStaticSvg(svg('<g>'.repeat(64) + '</g>'.repeat(64))), false);
  assert.equal(validateStaticSvg(svg('<path/>'.repeat(10000))), false);
});
