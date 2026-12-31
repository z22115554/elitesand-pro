'use strict';

// node tools/register-alert-template.js <id> <檔案.esalert> [顯示名稱]
// 用通知編輯器匯出的檔案新增或更新官方模板，舊版演出清單由 tools/alert-show/build.js 維護。
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const D = require('../public/js/alert-design');
const catalog = require('../public/alert-show/catalog.json');
const { MAX_JSON } = require('../server/services/alert-designs');
const { atomicWriteRaw } = require('../server/services/atomic-store-file');

const official = path.join(__dirname, '../public/alert-show/official.json');
const sounds = new Set([...catalog.tiers, ...catalog.donation].flatMap(t =>
  t.variants.map(v => t.id + ':' + v.index)));

function template(id, name, source) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new Error('請用小寫英文字母開頭的模板代號');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new Error('模板名稱須為 1 至 80 字');
  }
  const design = D.normalize(source, catalog);
  if (design.base.visible || !design.layers.some(l => l.visible && !['beat','transition'].includes(l.brush?.kind))) throw new Error('請隱藏原版演出，改用可見的編輯器圖層');
  const { enabled, html, css, js, draw, params } = design.code;
  if (enabled || html || css || js || draw || Object.keys(params || {}).length) throw new Error('官方模板不可含自訂程式碼');
  const layers = [...design.layers, ...(design.components || []).flatMap(c => c.layers)];
  if (D.assets(design).length || layers.some(l => l.systemFont || l.systemFontId ||
    (l.brush?.params.family && !D.fonts.includes(l.brush.params.family)))) throw new Error('官方模板只能使用內建素材和字型');
  if ([design.sound, ...(design.audio || [])].some(s => s.source && !sounds.has(s.source))) throw new Error('找不到指定的內建音效');
  const item = { id, name: name.trim(), design };
  // 複製到個人模板庫時 id 會改為 UUID。
  if (Buffer.byteLength(JSON.stringify({ ...item, id: '0'.repeat(36) })) > MAX_JSON) throw new Error('模板超過儲存上限');
  return item;
}

function register(id, file, name, output = official) {
  if (!file || !/\.esalert$/i.test(file)) throw new Error('用法：node tools/register-alert-template.js <id> <檔案.esalert> [顯示名稱]');
  if (fs.statSync(file).size > MAX_JSON + 1024 * 1024) throw new Error('模板檔案太大');
  const zip = new AdmZip(file);
  const entry = zip.getEntry('design.json');
  if (zip.getEntryCount() !== 1 || !entry || entry.isDirectory || entry.header.size > MAX_JSON) {
    throw new Error('官方模板的 .esalert 只能包含 design.json');
  }
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(entry.getData()));
  if (doc.version !== 1) throw new Error('不支援的模板版本');
  const item = template(id, name ?? doc.name, doc.design);
  const list = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : [];
  const index = list.findIndex(t => t.id === id);
  list[index < 0 ? list.length : index] = item;
  atomicWriteRaw(output, JSON.stringify(list, null, 2) + '\n');
  return item;
}

if (require.main === module) {
  try {
    const [, , id, file, name] = process.argv;
    const item = register(id, file, name);
    console.log('已登錄 ' + item.id + ' ' + item.name);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { register, template };
