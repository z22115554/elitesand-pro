/* 通知圖層與內建文字元件共用歌詞的本機字型清單和 FontFace 載入器。 */
(function () {
  'use strict';
  const D = window.AlertDesign;
  const uploaded = new Map(), resolved = new WeakMap(), retryAfter = new Map();
  let control, fallbackCatalog;

  function quote(name) {
    return '"' + name.replace(/[\x00-\x1f\x7f]/g, '').replace(/["\\]/g, '\\$&') + '"';
  }

  function family(l) {
    const names = [];
    if (l.fontAsset) names.push('design-' + l.fontAsset.slice(0, 16));
    else if (l.systemFont) names.push(...(resolved.get(l)?.names || [l.systemFont]));
    const fallback = D.fonts.includes(l.font) ? l.font : D.fonts[0];
    if (fallback !== 'monospace') names.push(fallback);
    return [...new Set(names)].map(quote).concat(fallback === 'monospace' ? 'monospace' : 'sans-serif').join(', ');
  }

  // 歌詞的 picker 本身有 document / window 監聽器，檢查器重建時沿用同一個實例。
  function makeControl(parent) {
    const api = window.ElitesandFontPicker;
    const row = document.createElement('div'), label = document.createElement('label'), select = document.createElement('select');
    row.className = 'ad-field ad-font-picker';
    select.id = 'ad-prop-font';
    label.htmlFor = select.id;
    row.append(label, select);
    parent.append(row);
    let catalog;
    function adopt(next) {
      catalog = next;
      menu.setFonts([...new Set([...D.fonts, ...next.fonts])]);
    }
    const menu = api.attach(select, 'choose', async () => adopt(await api.refresh(true)), async () => adopt(await api.get()));
    menu.setFonts(D.fonts);
    api.subscribe(adopt);
    const trigger = row.querySelector('.font-picker-trigger');
    // 選單的方向鍵不應同時移動所選圖層。
    row.addEventListener('keydown', e => {
      if (e.key.startsWith('Arrow') || e.key === 'Escape') e.stopPropagation();
    });
    select.addEventListener('change', () => {
      const l = control.layer, name = select.value || D.fonts[0];
      l.fontAsset = '';
      l.systemFont = D.fonts.includes(name) ? '' : name;
      l.systemFontId = l.systemFont ? catalog?.assets?.[name]?.id || '' : '';
      l.font = l.systemFont ? D.fonts[0] : name;
      control.changed(true);
    });
    return { row, label, menu, trigger };
  }

  function picker(parent, layer, changed, label, fileLabel) {
    if (!control) control = makeControl(parent);
    else parent.append(control.row);
    control.layer = layer;
    control.changed = changed;
    control.label.textContent = label;
    control.menu.sync(layer.fontAsset ? fileLabel || label : layer.systemFont || layer.font);
    control.trigger.style.fontFamily = layer.fontAsset ? '' : family(layer);
    return control.row;
  }

  async function uploadedFace(id, onStop) {
    let entry = uploaded.get(id);
    if (!entry) {
      const face = new FontFace('design-' + id.slice(0, 16), 'url("/alert-show/media/' + id + '")');
      entry = { face, ready: face.load(), users: 0 };
      uploaded.set(id, entry);
    }
    entry.users++;
    onStop(() => {
      if (--entry.users) return;
      uploaded.delete(id);
      document.fonts.delete(entry.face);
    });
    const face = await entry.ready;
    if (entry.users) document.fonts.add(face);
    return face;
  }

  async function localFont(l) {
    const assets = window.ElitesandFontAssets;
    const load = async id => {
      if (!assets?.isAssetId(id) || retryAfter.get(id) > Date.now()) return;
      // Collection fonts deliberately use the system family. Don't retry on every slider tick.
      const result = await assets.load(id).catch(() => {
        retryAfter.set(id, Date.now() + 60000);
        return null;
      });
      if (result) return { names: [result.family, l.systemFont], faces: result.faces };
    };
    const local = await load(l.systemFontId);
    if (local) return local;
    // 匯入自其他電腦時 ID 可能不同。集合字型則改用系統登記的家族名稱及別名。
    if (!fallbackCatalog) {
      fallbackCatalog = fetch('/api/fonts').then(r => r.ok ? r.json() : null).catch(() => null);
    }
    const data = await fallbackCatalog;
    if (!data) fallbackCatalog = null;
    const id = data?.assets?.[l.systemFont]?.id;
    const alternate = id && id !== l.systemFontId && await load(id);
    const names = data?.aliases?.[l.systemFont];
    return alternate || { names: [l.systemFont, ...(Array.isArray(names) ? names : [])] };
  }

  async function load(l, values, onStop) {
    const info = l.fontAsset ? { faces: [await uploadedFace(l.fontAsset, onStop)] }
      : l.systemFont ? await localFont(l) : {};
    resolved.set(l, info);
    if (!info.faces && !l.systemFont) {
      info.faces = [...document.fonts].filter(f => f.family.replace(/^["']|["']$/g, '') === l.font && f.status !== 'error');
    }
    if (info.faces?.length) {
      const normal = info.faces.filter(f => f.style === 'normal');
      const weights = (normal.length ? normal : info.faces).map(f => {
        const [min, max = min] = f.weight.split(' ').map(v => v === 'bold' ? 700 : Number(v) || 400);
        return Math.min(max, Math.max(min, l.weight));
      });
      const lighter = weights.filter(w => w <= l.weight);
      info.weight = lighter.length ? Math.max(...lighter) : Math.min(...weights);
      // 離線 Noto 只有 900。把唯一的字面當作基準，避免所有粗細看起來都一樣。
      info.fixedBold = info.weight > 400 && weights.every(w => w === info.weight) &&
        info.faces.every(f => !f.weight.includes(' '));
    } else {
      // 純 CSS 系統字型（含 TTC）的字重不在 document.fonts，保留一般與粗體兩個原生檔位。
      info.weight = l.weight >= 700 ? 700 : 400;
    }
    const glyphs = D.expand([l.text, ...l.frames.map(k => k.caption), l.countUp ? '0123456789' : ''].join(''), values);
    await document.fonts.load(weight(l) + ' ' + l.size + 'px ' + family(l), glyphs);
  }

  // 優先用實際字重。固定字型只有較細的字面時，以同色描邊補足差距，避免瀏覽器重複合成粗體。
  function weight(l) { return resolved.get(l)?.weight || l.weight; }
  function embolden(l, size = l.size) {
    if (resolved.get(l)?.fixedBold || (!l.fontAsset && !l.systemFont && l.font === 'Dela Gothic One')) return Math.max(0, l.weight - 400) * size * 0.00007;
    return Math.max(0, l.weight - weight(l)) * size * 0.00012;
  }
  window.AlertFonts = { picker, family, load, weight, embolden };
})();
