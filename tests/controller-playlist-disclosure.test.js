'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
const html = read('controller.html');
const source = read('js/controller.js');
const buttonHtml = html.match(/<button\b[^>]*\bid="playlist-toggle"[^>]*>/)?.[0];
const section = (start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
};
const attributes = markup => Object.fromEntries(
  [...markup.matchAll(/\b(aria-[a-z-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]),
);

test('手機播放清單的原生按鈕初始標示收合，並指向唯一的清單', () => {
  assert.ok(buttonHtml);
  assert.match(buttonHtml, /\btype="button"/);
  assert.equal(attributes(buttonHtml)['aria-expanded'], 'false');
  const target = attributes(buttonHtml)['aria-controls'];
  assert.equal(target, 'playlist');
  assert.equal([...html.matchAll(/\bid="playlist"/g)].length, 1);
  assert.match(html, /<div id="playlist" class="ctrl-playlist">/);
  const css = read('css/controller-new.css');
  assert.match(css, /\.ctrl-playlist\s*\{\s*display:\s*none/);
  assert.match(css, /\.ctrl-playlist\.visible\s*\{\s*display:\s*flex/);
});

function node(initialAttrs = {}) {
  const attrs = new Map(Object.entries(initialAttrs));
  const classes = new Set();
  const events = new Map();
  return {
    classList: {
      contains: name => classes.has(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, String(value)),
    removeAttribute: key => attrs.delete(key),
    addEventListener: (name, fn) => events.set(name, fn),
    click() { events.get('click')({ target: this }); },
  };
}

test('展開／收合時按鈕狀態跟畫面一致，切回直播仍保留原狀態', () => {
  const region = node();
  const playlist = node();
  const toggle = node(attributes(buttonHtml));
  const row = {};
  playlist.children = [row];
  const playerNotice = node();
  const listeners = new Map();
  const packet = () => assert.fail('local disclosure must not send a command or request');
  const document = {
    body: node(),
    getElementById: id => id === 'controller-player-mode-notice' ? playerNotice : null,
    querySelectorAll: selector => selector === '[data-live-only]' ? [region] : [],
  };
  const initial = source.match(/^  let playlistVisible = (?:false|true);$/m)?.[0];
  assert.ok(initial);
  vm.runInNewContext([
    initial,
    section("  dom.playlistToggle.addEventListener('click'", '  // Socket 事件處理 - 更新 UI'),
    section('  function applyDesktopMode(', '  // 連線狀態'),
  ].join('\n'), {
    dom: { playlist, playlistToggle: toggle }, document,
    SocketClient: { on: (event, callback) => listeners.set(event, callback), send: packet, sendWithCallback: packet },
  });
  const check = expected => {
    assert.equal(playlist.classList.contains('visible'), expected);
    assert.equal(toggle.classList.contains('open'), expected);
    assert.equal(toggle.getAttribute('aria-expanded'), String(expected));
    assert.deepEqual(playlist.children, [row]);
  };
  toggle.click();
  check(true);
  listeners.get('player:mode')({ mode: 'player' });
  assert.equal(region.getAttribute('inert'), '');
  check(true);
  listeners.get('player:mode')({ mode: 'live' });
  assert.equal(region.getAttribute('inert'), null);
  check(true);
  toggle.click();
  check(false);
});
