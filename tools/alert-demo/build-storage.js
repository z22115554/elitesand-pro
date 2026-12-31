'use strict';

// Compile the same format and WebM checks used by desktop imports. Only the
// byte readers are different: the demo supplies a small Uint8Array adapter.
const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');

module.exports = function buildStorage() {
  const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  const media = read('../../server/services/alert-media.js');
  const webm = read('../../server/services/custom-template-webm.js');
  const designs = read('../../server/services/alert-designs.js');
  function declarations(source, first, after = 'module.exports') {
    const start = source.indexOf(first);
    const end = source.indexOf(after, start);
    if (start < 0 || end <= start) throw new Error('Check the alert media validator entry points');
    return source.slice(start, end);
  }
  // Leave out the Node-only content hash. The site uses Web Crypto instead.
  const validators = [
    declarations(webm, 'const MAX_WEBM_SECONDS'),
    declarations(media, 'const MAX_FILE', 'function mediaId('),
    declarations(media, 'function sniffImage('),
  ].join('\n');
  let source = read('storage.js');
  for (const [slot, code] of [
    ['/* ALERT_MEDIA_VALIDATORS */', validators],
    ['/* ALERT_LIBRARY_LIMITS */', declarations(designs, 'const MiB', 'class DesignError')],
  ]) {
    if (!source.includes(slot) || /\b(require\s*\(|module\.exports|process\.|__dirname|createHash\b)/.test(code)) {
      throw new Error('Check the browser alert media validator dependencies');
    }
    source = source.replace(slot, () => code);
  }
  return transformSync(source, {
    platform: 'browser', target: 'es2021', legalComments: 'none', charset: 'utf8',
  }).code;
};
