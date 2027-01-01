'use strict';

// Projects travel without the broadcaster's keys, provider filters or live
// data. A live reference is valid only while a board uses that artwork.
const { randomUUID } = require('node:crypto');
const catalog = require('../../public/alert-show/catalog.json');
const D = require('../../public/js/alert-design');
const R = require('../../public/js/alert-routing');
const { catalogs, DEFAULT_LOCALE } = require('../../public/js/i18n');

function createAudienceArt({ designs, getLocale = () => DEFAULT_LOCALE, examples } = {}) {
  const stock = new Map();
  const versions = new WeakMap();
  const scenes = new Map();
  const builtins = () => examples || require('../../public/alert-show/official.json');
  const language = () => catalogs[getLocale()] || catalogs[DEFAULT_LOCALE];
  const title = type => language()[D.Events.labels[type]] || type;

  function source(id, draft) {
    if (!id) return null;
    if (!id.startsWith('studio:') && !id.startsWith('preset:')) return designs.playbackDesign({ id, draft });
    const key = id.startsWith('studio:') ? getLocale() + ':' + id : id;
    if (stock.has(key)) return stock.get(key);
    let raw;
    if (id.startsWith('studio:')) {
      const item = builtins().find(p => 'studio:' + p.id === id);
      if (item) raw = D.localizeExample(item, catalogs, getLocale()).design;
    } else {
      const [, event, tier, index] = id.split(':');
      const match = D.Events.native.includes(event) && D.choices(event, catalog).find(v => v.tier === tier && String(v.index) === index);
      if (match && id === ['preset',event,tier,index].join(':')) {
        raw = {version:1, event, tier, variant:match.index, duration:match.dur, layers:[]};
      }
    }
    if (!raw) return null;
    const value = D.normalize(raw, catalog);
    stock.set(key, value);
    return value;
  }
  function check(ids) {
    for (const id of ids) {
      if (id && (typeof id !== 'string' || !source(id))) {
        throw Object.assign(new Error('NOT_FOUND'), {status:404, code:'NOT_FOUND'});
      }
    }
  }
  function resolve(id, type, draft = false) {
    let raw = id ? source(id, draft) : designs.playbackDesign({event:type, draft});
    if (!raw && !id) {
      const match = R.example(builtins(),type);
      if (match) raw = source('studio:' + match.id, draft);
    }
    if (!raw || raw.event === type) return raw;
    let memo = versions.get(raw);
    if (!memo) versions.set(raw, memo = new Map());
    const key = getLocale() + ':' + type;
    if (!memo.has(key)) memo.set(key, R.convert(raw, type, title(type), catalog));
    return memo.get(key);
  }

  // Keep the opaque token stable across meter changes. Never send the large
  // layer tree on Socket.IO, or make unpublished artwork retrievable by ID.
  function publish(rows) {
    const live = new Map();
    const ids = new Map();
    for (const [token, project] of scenes) ids.set(project, token);
    const out = [];
    for (const { design, ...row } of rows) {
      if (!design) continue;
      const token = ids.get(design) || randomUUID();
      ids.set(design, token);
      live.set(token, design);
      out.push({ ...row, token });
    }
    scenes.clear();
    for (const [k,v] of live) scenes.set(k,v);
    return out;
  }
  function library() {
    const {items,active,staged,linked} = designs.summary ? designs.summary() : designs.list();
    return {
      items:items.map(r => ({id:r.id, event:r.event || r.design.event, name:r.name, revision:r.revision})),
      active, staged:staged || [], linked:linked || [],
      examples:builtins().map(({id,name,design})=>({id:'studio:'+id,name,event:design.event})),
    };
  }
  return { check, resolve, title, library, publish, scene:token=>scenes.get(token) };
}
module.exports = { createAudienceArt };
