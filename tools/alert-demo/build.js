'use strict';

// npm ci --prefix tools/alert-demo && node tools/alert-demo/build.js
// Build only the editor. Never copy public/ wholesale or publish the app shell.
const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const demo = name => read('tools/alert-demo/' + name);
const panel = name => read('public/' + name);
const stage = name => panel('alert-show/' + name);
const js = source => transformSync(source, { charset:'utf8', target:'esnext', legalComments:'inline' }).code;

// Fail on a change in an integration point. A stale demo must not quietly switch
// back to desktop fetch/socket calls or issue requests against the site root.
function edit(source, pairs) {
  for (const [before, after] of pairs) {
    const next = source.replace(before, () => after);
    if (next === source) throw new Error('Review demo integration: ' + String(before).slice(0, 100));
    source = next;
  }
  return source;
}
function editor(source) {
  return edit(source, [
    ["  const root = '/api/alert-designs';",
      "  window.addEventListener('beforeunload', event => { if (dialog.open && dirty) { event.preventDefault(); event.returnValue = true; } });"],
    [/  async function request\([\s\S]*?(?=  async function work\()/,
      '  const request = window.AlertDemoStore.request;\n'],
    [/    const values = testValues\(\);\n    SocketClient\.sendWithCallback\('overlay-show:test'[\s\S]*?\n    \}\);/,
      "    window.AlertDemo.preview(design, testValues(), el('name').value);"],
    [/    SocketClient\.sendWithCallback\('overlay-show:settings:get'[\s\S]*?\n    \}\);/,
      '    settings = { alerts: { volume: 70, character: {} } };'],
    ["'/alert-show/media/' + file.asset", 'window.AlertDemoMedia(file.asset)'],
    ["'/alert-show/media/' + s.asset", 'window.AlertDemoMedia(s.asset)'],
    [/'\/alert-show\//g, "'alert-show/"],
    ["      loadActive('sub');",
      "      const initial = window.AlertDemo.initial(official);\n      if (initial) load(initial); else loadActive(window.AlertDemo.event());"],
  ]);
}
function browserFonts(source) {
  return edit(source, [
    [/  async function localFont\(l\) \{[\s\S]*?(?=  async function load\()/,
      '  async function localFont(l) { return window.AlertDemoFonts.local(l.systemFont); }\n'],
    ["'url(\"/alert-show/media/' + id + '\")'", "'url(\"' + window.parent.AlertDemoMedia(id) + '\")'"],
  ]);
}
function fontPicker(source) {
  return edit(source, [
    [/  const CACHE_KEY[\s\S]*?(?=  const t = )/, '  let catalog;\n'],
    [/  function clean\(data\)[\s\S]*?(?=  function normalizeName\()/, ''],
    [/  window\.ElitesandFontPicker = \{ get, refresh, attach,[^\n]+/, '  window.ElitesandFontPicker = { attach };'],
  ]);
}
function stageSource(name, source) {
  if (name === 'stage-boot.js') return edit(source, [
    [/  \['girl', 'mascot'\][\s\S]*?  var keep = .*?;/, "  var keep = ['mute'];"],
    [/  var online = \[[\s\S]*?\n  \];/, '  var online = [];'],
  ]);
  if (name === 'engine.js') return edit(source, [
    ['i.src = assetUrl(src);', 'const key = assetUrl(src); i.src = window.AlertDemoArt?.[key] || key;'],
  ]);
  if (name === 'design-draw.js') source = edit(source, [
    ['img.src = url;', 'img.src = window.AlertDemoArt?.[url] || url;'],
  ]);
  if (name === 'stage.js') return edit(source, [
    ['img.src = src;', 'img.src = window.AlertDemoArt?.[src] || src;'],
    [/  function customUrl\(kind, rev\) [^\n]+/,
      "  function customUrl(kind) { return kind === 'girl' ? DEFAULT_GIRL : DEFAULT_MASCOT; }"],
  ]);
  if (name === 'design-stage.js') source = edit(source, [
    ["const media = key => '/alert-show/media/' + key;", 'const media = key => window.parent.AlertDemoMedia(key);'],
    ['el.src = src;', 'el.src = window.AlertDemoArt?.[src] || src;'],
    ["error: error.message || 'MEDIA'", "error: error.name === 'NotAllowedError' ? 'AUTOPLAY' : error.message || 'MEDIA'"],
  ]);
  return source.replaceAll("'/alert-show/", "'").replaceAll("'/vendor/", "'../vendor/");
}
const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; " +
  "script-src 'self'; worker-src 'self'; frame-src 'self'; connect-src 'self' blob:; " +
  "img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'";
function html(source) {
  return edit(source, [['<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">']]);
}
function languages() {
  const { catalogs } = require('../../public/js/i18n');
  const data = {};
  for (const [lang, dict] of Object.entries(catalogs)) {
    data[lang] = Object.fromEntries(Object.entries(dict).filter(([key]) =>
      /^(?:alertDesign|common|fonts|donation\.v)\.|^alertShow\.(?:sim|v\.|followTitle)/.test(key)));
  }
  return 'window.AlertDemoCatalogs = ' + JSON.stringify(data, null, 2) + ';\n';
}

function build() {
  const base = path.join(root, '.local', 'alert-pages');
  fs.mkdirSync(base, { recursive: true });
  const dest = path.join(fs.mkdtempSync(path.join(base, 'site-')), 'alert-designer');
  const files = [];
  function put(name, content) {
    if (!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*(?:\.[a-z0-9_-]+)*$/i.test(name) || files.includes(name)) throw Error(name);
    if (/\.(?:js|html|css)$/.test(name) &&
        /(?:PinAuth|SocketClient|\/api\/|["']\/(?:js|vendor|fonts|alert-show)\/|[A-Z]:[\\/]Users[\\/]|sourceMappingURL=)/.test(content))
      throw Error('Unexpected desktop reference in ' + name);
    const target = path.join(dest, name);
    fs.mkdirSync(path.dirname(target), { recursive:true });
    fs.writeFileSync(target, content);
    files.push(name);
  }
  function copy(name, from = 'public/' + name) { put(name, fs.readFileSync(path.join(root, from))); }
  function group(dir, allowed) {
    for (const f of fs.readdirSync(path.join(root, 'public', dir), { withFileTypes:true })) {
      if (f.isFile() && allowed.test(f.name)) copy(dir + '/' + f.name);
    }
  }
  group('fonts', /^ibm-plex-.*\.woff2$|^OFL-IBM-Plex\.txt$/);
  group('alert-show/fonts', /\.woff2$|^OFL\.txt$/);
  group('alert-show/assets', /\.webp$/);
  group('alert-show/sfx', /\.ogg$/);
  for (const f of ['catalog.json', 'official.json', 'fonts.css', 'stage.css']) copy('alert-show/' + f);
  put('vendor/js-interpreter.min.js', panel('vendor/js-interpreter.min.js').replace(/^\/\/# sourceMappingURL=.*$/m, ''));
  for (const f of ['js-interpreter.min.js.LICENSE.txt',
    'licenses/js-interpreter-Apache-2.0.txt', 'licenses/js-interpreter-acorn-MIT.txt']) copy('vendor/' + f);
  copy('vendor/fflate.js', 'tools/alert-demo/node_modules/fflate/umd/index.js');
  copy('vendor/licenses/fflate-MIT.txt', 'tools/alert-demo/node_modules/fflate/LICENSE');
  for (const f of ['base', 'font-picker', 'alert-designer']) {
    const css = panel('css/' + f + '.css').replaceAll("url('/fonts/", "url('../fonts/");
    put('css/' + f + '.css', transformSync(css, { loader:'css', charset:'utf8' }).code);
  }
  put('demo.css', demo('demo.css'));
  put('js/languages.js', languages());
  put('js/demo.js', js(demo('demo.js')));
  put('js/preview.js', js(demo('preview.js')));
  put('js/fonts.js', js(demo('fonts.js')));
  put('js/storage.js', require('./build-storage')());
  put('js/font-picker.js', js(fontPicker(panel('js/font-picker.js'))));
  // Consume the ordered production includes, independent of desktop page layout.
  const shared = [...panel('index.html').matchAll(/<script src="\/(js\/alert-[a-z-]+\.js)"><\/script>/g)].map(m => m[1]);
  if (!shared.includes('js/alert-design.js') || !shared.includes('js/alert-brush-controls.js')) throw Error('Missing editor includes');
  for (const name of shared) put(name, js(name === 'js/alert-fonts.js' ? browserFonts(panel(name)) : panel(name)));
  put('js/app-alert-designer.js', js(editor(panel('js/app-alert-designer.js'))));
  // Keep the editable individual sources next to the concatenated scripts.
  // Never include vendor code or the three sandbox workers in a page bundle.
  function bundle(name, parts) {
    put(name, parts.map(file => {
      if (!files.includes(file) || !file.endsWith('.js')) throw Error('Unknown script ' + file);
      return '// ' + file + '\n' + fs.readFileSync(path.join(dest, file), 'utf8');
    }).join('\n;\n'));
  }
  function tags(scripts) {
    return scripts.map(src => '<script src="' + src + '"></script>').join('\n  ');
  }
  // The engine waits for the entire prop library before it signals ready.
  // Send the original WebP bytes in one cacheable request. Keep individual
  // URLs for compatibility and fallback if a browser blocks the bundle.
  const art = {};
  for (const file of files.filter(name => name.startsWith('alert-show/assets/'))) {
    art[file.slice('alert-show/'.length)] = 'data:image/webp;base64,' + fs.readFileSync(path.join(dest, file)).toString('base64');
  }
  put('alert-show/art.js', 'window.AlertDemoArt = ' + JSON.stringify(art, null, 2) + ';\n');
  const preload = [
    ...['art.js', 'engine.js', 'player.js'].map(src => '  <link rel="preload" as="script" href="' + src + '">'),
    ...files.filter(name => name.startsWith('alert-show/fonts/') && name.endsWith('.woff2')).map(name =>
      '  <link rel="preload" as="font" crossorigin href="' + name.slice('alert-show/'.length) + '">'),
  ].join('\n');
  const stagePage = edit(stage('stage.html'), [
    ['</head>', preload + '\n</head>'],
    ['  <script src="/js/font-assets.js"></script>\n', ''],
    ['<script src="/js/alert-fonts.js"></script>', '<script src="/js/alert-fonts.js"></script>\n  <script src="/js/fonts.js"></script>'],
    [/src="\/js\//g, 'src="../js/'],
  ]);
  const playback = [...stagePage.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g)].map(m => m[1]);
  for (const name of [...playback, 'design-draw-worker.js', 'design-script.js', 'design-generate.js']) {
    put('alert-show/' + name, js(stageSource(name, stage(name))));
  }
  const stageScripts = [...stagePage.matchAll(/<script src="([^"]+)"><\/script>/g)]
    .map(m => path.posix.join('alert-show', m[1]));
  const common = shared.slice(0, shared.indexOf('js/alert-fonts.js') + 1);
  if (!common.length || !common.every((id, i) => stageScripts[i + 2] === id) ||
      stageScripts.slice(0, 2).join() !== 'alert-show/stage-boot.js,alert-show/engine.js') {
    throw Error('Review editor and renderer load order');
  }
  bundle('js/model.js', common);
  bundle('js/editor.js', [...shared.slice(common.length), 'js/font-picker.js', 'js/fonts.js', 'js/storage.js', 'js/app-alert-designer.js']);
  bundle('alert-show/player.js', stageScripts.slice(common.length + 2));
  const scripts = ['js/languages.js', 'vendor/fflate.js', 'js/demo.js', 'js/model.js', 'js/editor.js'];
  put('index.html', html(edit(demo('index.html'), [['<!-- EDITOR -->', tags(scripts)]])));
  put('alert-show/stage.html', html(edit(stagePage, [
    [/<script src="stage-boot\.js">[\s\S]*?<script src="stage\.js"><\/script>/,
      tags(['stage-boot.js', 'art.js', 'engine.js', '../js/model.js', 'player.js'])],
  ])));
  for (const page of ['index.html', 'alert-show/stage.html']) {
    const content = fs.readFileSync(path.join(dest, page), 'utf8');
    for (const match of content.matchAll(/<(?:script src|link [^>]*href)="([^"]+)"/g)) {
      if (match[1].startsWith('data:')) continue;
      if (!files.includes(path.posix.join(path.posix.dirname(page), match[1]))) throw Error('Missing file ' + match[1]);
    }
  }
  const notices = read('THIRD-PARTY-NOTICES.txt');
  const clip = (from, to) => {
    const start = notices.indexOf(from), end = notices.indexOf(to, start + 1);
    if (start < 0 || end <= start) throw Error('Review third-party notice: ' + from);
    return notices.slice(start, end).trim().replaceAll('public/', '');
  };
  copy('LICENSE.txt','LICENSE');
  put('notices.txt', [
    'Elitesand Pro — Alert editor demo\nMozilla Public License 2.0 · LICENSE.txt',
    'The editable source of this web demo is served directly. Files are relative to this directory.\n' +
      files.filter(f => !f.startsWith('vendor/') && /\.(?:html|css|js|json)$/.test(f)).sort().join('\n'),
    'fflate 0.8.2 · MIT · vendor/licenses/fflate-MIT.txt\nhttps://github.com/101arrowz/fflate',
    clip('JS-Interpreter 6.', 'js-interpreter-acorn-MIT.txt.') + 'js-interpreter-acorn-MIT.txt.',
    clip('IBM Plex Sans and IBM Plex Mono', 'OFL-IBM-Plex.txt.') + 'OFL-IBM-Plex.txt.',
    clip('Subscription / gift / raid shows', 'npm dependencies'),
  ].join('\n\n') + '\n');
  return {dest, files: files.sort()};
}

if (require.main === module) {
  const result = build();
  fs.writeFileSync(path.join(root, '.local', 'demo-manifest.json'), JSON.stringify(result, null, 2));
  console.log(result.dest, result.files.length, 'files');
}
module.exports = build;
