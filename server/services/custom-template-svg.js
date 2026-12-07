'use strict';

const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
const XML = 'http://www.w3.org/XML/1998/namespace';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const MAX_STATIC_SVG_BYTES = 1024 * 1024;
const MAX_DEPTH = 64;
const MAX_ELEMENTS = 10000;
const ID = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const FRAGMENT_PAINT = /^url\(\s*(['"]?)#([A-Za-z_][A-Za-z0-9_.-]*)\1\s*\)$/;
const COLOR = /^(?:#[a-f\d]{3,4}|#[a-f\d]{6}(?:[a-f\d]{2})?|[a-z]+|(?:rgba?|hsla?)\([+\d.,%\s/-]+\))$/i;
const LENGTH = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:px|em|ex|pt|pc|cm|mm|in|%)?$/i;
const NUMBER_LIST = /^[+\d.eE,\s-]+$/;
const TRANSFORM = /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([+\d.eE,\s-]+\)[,\s]*)+$/;
const WORD = /^[a-z][a-z-]*$/i;

// Attributes with no resource-loading semantics. The renderer handles geometry syntax.
const elements = new Map(Object.entries({
  svg: 'x y width height viewBox preserveAspectRatio version',
  g: '', defs: '', title: '', desc: '',
  path: 'd pathLength', rect: 'x y width height rx ry pathLength',
  circle: 'cx cy r pathLength', ellipse: 'cx cy rx ry pathLength', line: 'x1 x2 y1 y2 pathLength',
  polyline: 'points pathLength', polygon: 'points pathLength',
  text: 'x y dx dy rotate textLength lengthAdjust', tspan: 'x y dx dy rotate textLength lengthAdjust',
  linearGradient: 'x1 x2 y1 y2 gradientUnits gradientTransform spreadMethod',
  radialGradient: 'cx cy r fx fy fr gradientUnits gradientTransform spreadMethod',
  stop: 'offset', clipPath: 'clipPathUnits',
}).map(([name, attrs]) => [name, new Set(attrs.split(' ').filter(Boolean))]));

const presentation = new Map(Object.entries({
  color: COLOR, 'stop-color': COLOR, opacity: LENGTH, 'stop-opacity': LENGTH,
  'fill-opacity': LENGTH, 'stroke-opacity': LENGTH, 'stroke-width': LENGTH,
  'stroke-miterlimit': LENGTH, 'stroke-dashoffset': LENGTH,
  'stroke-dasharray': /^(?:none|[+\d.eE,\s%-]+)$/,
  'fill-rule': WORD, 'clip-rule': WORD, 'stroke-linecap': WORD, 'stroke-linejoin': WORD,
  'vector-effect': WORD, 'shape-rendering': WORD, 'paint-order': /^[a-z -]+$/,
  'text-anchor': WORD, 'dominant-baseline': WORD, 'alignment-baseline': WORD,
  'font-size': LENGTH, 'font-style': WORD, 'font-weight': /^[a-z0-9-]+$/i,
  'font-family': /^[\p{L}\p{N} _,'"-]+$/u, 'letter-spacing': LENGTH,
  transform: TRANSFORM, visibility: WORD, display: WORD,
}));

function passivePaint(name, value, references, inClip) {
  if (name === 'clip-path' && value === 'none') return true;
  if (name !== 'clip-path' && COLOR.test(value)) return true;
  const match = FRAGMENT_PAINT.exec(value);
  if (!match || (name === 'clip-path' && inClip)) return false;
  references.push({ id: match[2], clip: name === 'clip-path' });
  return true;
}

function presentationValue(name, value, references, inClip) {
  if (name === 'fill' || name === 'stroke' || name === 'clip-path') {
    return passivePaint(name, value, references, inClip);
  }
  return presentation.get(name)?.test(value) === true;
}

// Inline styles use the same value checks as presentation attributes. No stylesheets,
// CSS imports, custom properties, expressions or arbitrary resource references.
function validStyle(style, references, inClip) {
  for (const declaration of style.split(';')) {
    if (!declaration.trim()) continue;
    const colon = declaration.indexOf(':');
    if (colon === -1) return false;
    const name = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (!presentationValue(name, value, references, inClip)) return false;
  }
  return true;
}

function geometryValue(name, value) {
  switch (name) {
    case 'd': return /^[MmLlHhVvCcSsQqTtAaZz+\d.eE,\s-]*$/.test(value);
    case 'points': case 'viewBox': case 'rotate': return NUMBER_LIST.test(value);
    case 'gradientTransform': return TRANSFORM.test(value);
    case 'preserveAspectRatio': return /^[a-zA-Z\s]+$/.test(value);
    case 'version': return /^(?:1\.0|1\.1|1\.2|2\.0)$/.test(value);
    case 'gradientUnits': case 'clipPathUnits': case 'spreadMethod': case 'lengthAdjust': return WORD.test(value);
    default: return LENGTH.test(value);
  }
}

function reject() { throw new Error('Invalid static SVG'); }

function validateStaticSvg(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_STATIC_SVG_BYTES) return false;
  const ids = new Map();
  const references = [];
  let depth = 0;
  let elementCount = 0;
  let clipDepth = 0;
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    const { SaxesParser } = require('saxes');
    const parser = new SaxesParser({ xmlns: true });
    parser.on('error', reject);
    parser.on('doctype', reject);
    parser.on('processinginstruction', reject);
    parser.on('xmldecl', ({ version, encoding }) => {
      if (version !== '1.0' || (encoding && !/^utf-8$/i.test(encoding))) reject();
    });
    parser.on('opentag', (node) => {
      const type = node.local;
      if (++depth > MAX_DEPTH || ++elementCount > MAX_ELEMENTS) reject();
      if (node.uri !== SVG || !elements.has(type) || (depth === 1 && type !== 'svg')) reject();
      if (type === 'clipPath') clipDepth++;
      const inClip = clipDepth > 0;
      for (const attr of Object.values(node.attributes)) {
        const { local: name, uri, value } = attr;
        if (uri === XMLNS && (value === SVG || value === XLINK)) continue;
        if (uri === XML && name === 'space' && /^(?:preserve|default)$/.test(value)) continue;
        if (uri) reject();
        if (name === 'id' && ID.test(value) && !ids.has(value)) {
          ids.set(value, type);
          continue;
        }
        if (name === 'class' || name === 'role' || name === 'focusable' || /^aria-[a-z-]+$/.test(name)) continue;
        if (name === 'style' && validStyle(value, references, inClip)) continue;
        const trimmed = value.trim();
        if (presentationValue(name, trimmed, references, inClip)) continue;
        if (elements.get(type).has(name) && geometryValue(name, trimmed)) continue;
        reject();
      }
    });
    parser.on('closetag', (node) => {
      if (node.local === 'clipPath') clipDepth--;
      depth--;
    });
    parser.write(source).close();
    // Paint servers are gradients only. Clip paths cannot recursively reference another clip.
    return references.every(({ id, clip }) => {
      const type = ids.get(id);
      return clip ? type === 'clipPath' : type === 'linearGradient' || type === 'radialGradient';
    });
  } catch { return false; }
}

module.exports = { validateStaticSvg, MAX_STATIC_SVG_BYTES };
