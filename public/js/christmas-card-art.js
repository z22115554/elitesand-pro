(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChristmasCardArt = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  const palettes = {
    classic: { paper: '#f6e1bc', light: '#fff7e3', ink: '#592527', edge: '#9c3038', ribbon: '#234b3d', foil: '#dfb76c', slot: 'star' },
    snow: { paper: '#132338', light: '#314e6a', ink: '#fff6df', edge: '#8eaccb', ribbon: '#253c56', foil: '#c1d4ea', slot: 'snowflake' },
    kraft: { paper: '#d2aa78', light: '#f7e4bf', ink: '#463025', edge: '#825339', ribbon: '#783d34', foil: '#ffdf99', slot: 'star' },
  };
  const escape = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const graphemes = (value) => Array.from(segmenter.segment(value), ({ segment }) => segment);
  const font = 'Georgia, "Noto Serif CJK TC", "Yu Mincho", Batang, serif';
  const fallbackMeasure = (value, size) => graphemes(value).reduce((width, char) => width + (/^[\x00-\x7f]$/.test(char) ? size * 0.72 : size * 1.1), 0);

  function fitText(value, { width, maxLines, maxSize, minSize, height = Infinity, measure = fallbackMeasure }) {
    const words = String(value ?? '').trim().split(/\s+/u);
    function wrap(size) {
      const lines = [];
      let line = '';
      for (const word of words) {
        const joined = line ? `${line} ${word}` : word;
        if (measure(joined, size) <= width) { line = joined; continue; }
        if (line) lines.push(line);
        line = '';
        for (const char of graphemes(word)) {
          if (line && measure(line + char, size) > width) { lines.push(line); line = ''; }
          line += char;
        }
      }
      if (line) lines.push(line);
      return lines;
    }
    for (let size = maxSize; size >= minSize; size -= 2) {
      const lines = wrap(size);
      if (lines.length <= maxLines && lines.length * size * 1.32 <= height) return { size, lines };
    }
    const lines = wrap(minSize).slice(0, maxLines);
    const last = graphemes(lines.pop() || '');
    while (last.length && measure(last.join('') + '…', minSize) > width) last.pop();
    return { size: minSize, lines: [...lines, last.join('') + '…'] };
  }

  function block(value, middle, options, measure) {
    const { size, lines } = fitText(value, { ...options, measure });
    const step = size * 1.32;
    return lines.map((line, i) => `<text x="600" y="${middle + (i - (lines.length - 1) / 2) * step}" font-size="${size}">${escape(line)}</text>`).join('');
  }

  function imageData(value) {
    return typeof value === 'string' && /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value) ? value : '';
  }

  function sprig(x, y, angle, palette) {
    return `<g transform="translate(${x} ${y}) rotate(${angle})">
      <path d="M0 0 Q70 43 180 22 M34 19L68 -22 M57 24L101 71 M83 29L124 -15 M110 30L151 59 M140 28L173 -4" fill="none" stroke="${palette.ribbon}" stroke-width="8" stroke-linecap="round"/>
      <path d="M26 19 Q39 -28 88 -48 Q88 0 47 25 M62 27 Q118 39 118 85 Q71 63 62 27 M94 28 Q103 -17 148 -38 Q145 5 115 30 M127 29 Q168 33 173 67 Q134 59 127 29" fill="${palette.ribbon}"/>
      <g fill="${palette.edge}" stroke="${palette.foil}" stroke-width="2"><circle cx="47" cy="39" r="11"/><circle cx="33" cy="48" r="9"/><circle cx="62" cy="45" r="7"/></g>
    </g>`;
  }

  function svg(card, { heading, number, signature, art, measure } = {}) {
    const p = Object.hasOwn(palettes, card.style) ? palettes[card.style] : palettes.classic;
    const decoration = imageData(art);
    const signed = imageData(signature);
    const branches = card.style === 'snow'
      ? `<g stroke="${p.foil}" fill="none" stroke-width="3">${[[185,143,24],[1022,176,30],[237,208,12],[968,108,13],[186,1398,25],[1001,1394,25]].map(([x,y,r]) =>
        `<path d="M${x-r} ${y}h${r*2}m-${r} -${r}v${r*2}m-${r*0.7} -${r*0.3}l${r*1.4} -${r*1.4}m-${r*1.4} 0l${r*1.4} ${r*1.4}"/>`).join('')}</g>`
      : sprig(95, 142, -12, p) + sprig(1105, 1450, 168, p);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600" viewBox="0 0 1200 1600">
      <defs>
        <linearGradient id="paper" x2="0.88" y2="1"><stop stop-color="${p.light}"/><stop offset="1" stop-color="${p.paper}"/></linearGradient>
        <pattern id="grain" width="47" height="41" patternUnits="userSpaceOnUse"><path d="M2 9h5M34 33h3M18 24h1M44 7h1" stroke="${p.ink}" stroke-opacity=".09" stroke-width="2"/><path d="M13 4h4M24 37h6M34 15h2" stroke="#fff" stroke-opacity=".22" stroke-width="2"/></pattern>
        <linearGradient id="crease" x2="0" y2="1"><stop stop-color="${p.edge}" stop-opacity=".32"/><stop offset="1" stop-color="${p.edge}" stop-opacity=".05"/></linearGradient>
      </defs>
      <path d="M52 75H1022L1160 211V1555H52Z" fill="${p.ribbon}" stroke="${p.foil}" stroke-width="4"/>
      <path d="M33 38H1017L1142 166V1532H33Z" fill="url(#paper)" stroke="${p.edge}" stroke-width="6"/>
      <path d="M33 38H1017L1142 166V1532H33Z" fill="url(#grain)"/>
      <path d="M76 201V82H989L1098 197V1488H76V201Z" fill="none" stroke="${p.edge}" stroke-width="3"/>
      <path d="M87 199V94H980L1086 203V1476H87V199Z" fill="none" stroke="${p.foil}" stroke-width="3"/>
      <path d="M1017 39V167H1140Z" fill="${p.edge}" stroke="${p.foil}" stroke-width="3"/>
      <path d="M34 1176L600 1422 1141 1176V1531H34Z" fill="url(#crease)"/>
      <path d="M88 1216L600 1440 1085 1216 M88 1466L434 1368 M1085 1466L764 1367" fill="none" stroke="${p.edge}" stroke-opacity=".42" stroke-width="3"/>
      ${branches}
      <path d="M418 265H782L748 300 782 335H418L452 300Z" fill="${p.ribbon}" stroke="${p.foil}" stroke-width="3"/>
      <path d="M520 68H680V238L600 218 520 238Z" fill="${p.ribbon}" stroke="${p.foil}" stroke-width="3"/>
      <circle cx="600" cy="149" r="60" fill="${p.edge}" stroke="${p.foil}" stroke-width="3"/>
      <path d="M600 103L612 135 646 149 612 161 600 195 587 161 554 149 587 135Z" fill="${p.foil}"/>
      ${decoration ? `<image x="555" y="104" width="90" height="90" href="${decoration}"/>` : ''}
      <g fill="${p.ink}" font-family="${escape(font)}" text-anchor="middle">
        <g fill="#fff6e4">${block(heading, 312, { width: 276, maxLines: 1, maxSize: 35, minSize: 19 }, measure)}</g>
        ${block(card.name, 458, { width: 910, maxLines: 2, maxSize: 94, minSize: 32 }, measure)}
        <path d="M179 585H523M677 585H1021 M575 585L600 572 625 585 600 598Z" fill="${p.foil}" stroke="${p.edge}" stroke-width="2"/>
        ${block(card.line, 801, { width: 903, maxLines: 8, height: 360, maxSize: 79, minSize: 26 }, measure)}
        <path d="M359 1021H841" stroke="${p.edge}" stroke-width="2"/>
        ${card.title ? block(card.title, 1104, { width: 860, maxLines: 2, maxSize: 45, minSize: 24 }, measure) : ''}
        ${block(number ? `${card.date}   ·   ${number}` : card.date, card.title ? 1200 : 1140, { width: 740, maxLines: 1, maxSize: 30, minSize: 20 }, measure)}
      </g>
      ${signed ? `<rect x="375" y="1258" width="450" height="135" rx="8" fill="#fff7e5" opacity=".86"/><image x="390" y="1262" width="420" height="126" href="${signed}"/>` : ''}
      <circle cx="600" cy="1440" r="41" fill="${p.edge}" stroke="${p.foil}" stroke-width="3"/>
      <circle cx="600" cy="1440" r="31" fill="none" stroke="${p.foil}" stroke-width="2"/>
      <path d="M600 1418v44M578 1440h44M585 1425l30 30m-30 0l30-30" stroke="${p.foil}" stroke-width="3"/>
    </svg>`;
  }

  const assets = new Map();
  function getArt(slot) {
    if (!assets.has(slot)) assets.set(slot, fetch(`/assets/christmas/card/${slot}.webp`).then((res) => {
      if (!res.ok) return '';
      return res.blob().then((blob) => new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve('');
        reader.readAsDataURL(new Blob([blob], { type: 'image/webp' }));
      }));
    }).catch(() => ''));
    return assets.get(slot);
  }

  async function picture(card, { signature, t }) {
    const palette = Object.hasOwn(palettes, card.style) ? palettes[card.style] : palettes.classic;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const image = new Image();
    image.alt = `${t('dedication', { name: card.name })} — ${card.line}`;
    const source = svg(card, {
      heading: t('for'), number: card.number ? t('number', { n: card.number }) : '', signature, art: await getArt(palette.slot),
      measure: (value, size) => { context.font = `${size}px ${font}`; return context.measureText(value).width * 1.06; },
    });
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
    image.src = url;
    try { await image.decode(); } finally { URL.revokeObjectURL(url); }
    return image;
  }

  async function png(card, options) {
    const image = await picture(card, options);
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  return { svg, fitText, picture, png };
});
