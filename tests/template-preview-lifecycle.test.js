'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/template-picker-previews.js'), 'utf8');

class Node {
  constructor(tag = 'div') {
    this.tag = tag;
    this.parent = null;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.handlers = {};
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name),
    };
    this.currentTime = 0;
    this.plays = this.pauses = 0;
  }
  setAttribute(key, value) { this.attrs[key] = value; }
  getAttribute(key) { return this.attrs[key]; }
  addEventListener(key, callback) { (this.handlers[key] ||= []).push(callback); }
  emit(key) { this.handlers[key]?.forEach((callback) => callback()); }
  insert(node, at) { node.parent = this; this.children.splice(at, 0, node); }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  appendChild(node) { this.insert(node, this.children.length); }
  prepend(node) { this.insert(node, 0); }
  insertBefore(node, sibling) {
    this.insert(node, sibling ? this.children.indexOf(sibling) : this.children.length);
  }
  after(node) { this.parent.insert(node, this.parent.children.indexOf(this) + 1); }
  before(node) { this.parent.insert(node, this.parent.children.indexOf(this)); }
  remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get nextSibling() { return this.parent.children[this.parent.children.indexOf(this) + 1] || null; }
  get nextElementSibling() { return this.nextSibling; }
  contains(node) { return node === this || this.children.some((child) => child.contains(node)); }
  get isConnected() { return !!(this.parent ? this.parent.isConnected : this.root); }
  closest() { return null; }
  querySelector() { return null; }
  querySelectorAll() { return this.children.filter((child) => child.dataset.template); }
  play() { this.plays++; this.emit('playing'); }
  pause() { this.pauses++; }
}

function fixture() {
  const root = new Node();
  root.root = true;
  const picker = new Node();
  root.append(picker);
  const frames = [];
  const targets = new Set();
  let mutation, intersect;
  const document = {
    getElementById: (id) => id === 'template-buttons' ? picker : null,
    createElement: (tag) => new Node(tag),
    addEventListener() {},
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(source, {
    document, window, localStorage: { getItem() {} }, performance,
    requestAnimationFrame: (callback) => frames.push(callback),
    IntersectionObserver: class {
      constructor(callback) { intersect = callback; }
      observe(card) { targets.add(card); }
      unobserve(card) { targets.delete(card); }
    },
    MutationObserver: class {
      constructor(callback) { mutation = callback; }
      observe() {}
    },
  });
  const flush = () => { while (frames.length) frames.shift()(); };
  const change = () => { mutation([{ type: 'childList' }]); flush(); };
  const visible = (card) => { intersect([{ target: card, isIntersecting: true }]); flush(); };
  const add = () => {
    const card = new Node('button');
    card.dataset.template = 'classic';
    picker.append(card);
    change();
    return card;
  };
  const video = (card) => card.children[0].children.find((node) => node.tag === 'video');
  return { add, change, visible, picker, root, targets, video };
}

test('removing or replacing cards stops playback and releases every old observer target', () => {
  const f = fixture();
  for (let i = 0; i < 20; i++) {
    const card = f.add();
    card.emit('pointerenter');
    f.visible(card);
    const video = f.video(card);
    assert.equal(video.plays, 1);
    video.currentTime = 3;
    card.remove();
    f.change();
    assert.equal(video.pauses, 1);
    assert.equal(video.currentTime, 0);
    assert.equal(f.targets.size, 0);
    video.emit('playing'); // delayed native event cannot revive a detached preview
    assert.equal(card.classList.contains('tpl-card--playing'), false);
  }
});

test('moving a card outside the picker then restoring it observes once and reuses its preview', () => {
  const f = fixture();
  const card = f.add();
  card.setAttribute('aria-checked', 'true');
  f.visible(card);
  const video = f.video(card);
  card.remove();
  f.root.append(card);
  f.change();
  assert.equal(card.isConnected, true);
  assert.equal(f.targets.has(card), false);
  assert.equal(video.pauses, 1);
  card.remove();
  f.picker.append(card);
  f.change();
  assert.equal(f.targets.has(card), true);
  assert.equal(video.plays, 1); // must wait for the new intersection
  f.visible(card);
  assert.equal(video.plays, 2);
  assert.equal(f.video(card), video);
  assert.equal(card.children.length, 2);
  assert.equal(card.handlers.pointerenter.length, 1);
});
