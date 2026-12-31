'use strict';

// The two routes share the same public storyboard. Only the generator route
// enters source, and only in the ES5 generator's own textarea.
const assert = require('node:assert/strict');
const { expect } = require('@playwright/test');

function generator({ kit, duration }) {
  const slots = kit.slots.map(slot => JSON.stringify(slot)).join(', ');
  return [
    'if (project.base.visible || project.layers.length) throw "Start with a blank canvas";',
    'var pattern = ' + JSON.stringify(kit.id) + ';',
    'var parts = [' + slots + '];',
    'project.duration = ' + duration + ';',
    'project.sound.enabled = true;',
    'project.sound.source = ' + JSON.stringify(kit.sound) + ';',
    'for (var i = 0; i < parts.length; i++) {',
    '  project.layers.push({',
    '    type: "effect", effect: "paint",',
    '    brush: { kind: "motif", params: { pattern: pattern, slot: parts[i] } }',
    '  });',
    '}',
    'return project;',
    '',
  ].join('\n');
}

function controls(page, log) {
  const field = selector => page.locator(selector);
  const layers = field('#ad-layers .ad-layer[data-custom]');
  async function click(action) {
    log('click', action);
    await field('button[data-action="' + action + '"]').click();
  }
  async function select(selector, value) {
    log('select', selector, value);
    await field(selector).selectOption(value);
  }
  async function blank(url, event) {
    log('open', event);
    await page.goto(url + '?event=' + encodeURIComponent(event), { waitUntil: 'domcontentloaded' });
    await expect(field('#ad-event')).toHaveValue(event);
    await select('#ad-library', 'blank');
    await expect(field('#ad-preset')).toHaveValue('blank');
    await expect(layers).toHaveCount(0);
    await expect(field('#ad-export')).toBeDisabled();
    log('blank', event);
  }
  async function timing(duration, sound) {
    const seconds = field('#ad-duration');
    log('fill', '#ad-duration', duration);
    await seconds.fill(String(duration));
    await seconds.press('Tab');
    await expect(seconds).toHaveValue(String(duration));
    await click('audio');
    await select('#ad-prop-source', sound);
    await expect(field('#ad-prop-source')).toHaveValue(sound);
    await expect(field('#ad-check-enabled')).toBeChecked();
  }
  async function motifs(kit, proof, slots = kit.slots) {
    const before = await layers.count();
    await select('#ad-insert', 'motifs');
    await select('#ad-motif-kit', kit.id);
    const selector = '.ad-motif-option input[type=checkbox]';
    const labels = field('.ad-motif-option span');
    await expect(labels).toHaveCount(kit.slots.length);
    const names = await labels.allTextContents();
    assert(names.every(name => name.trim() && !name.includes('alertDesign.')), 'Untranslated part label: ' + names);
    log('options', names);
    if (proof) await proof('palette');
    for (const slot of slots) {
      const box = field(selector + '[value=' + JSON.stringify(slot) + ']');
      log('check', kit.id, slot);
      await box.check();
    }
    await expect(field(selector + ':checked')).toHaveCount(slots.length);
    await expect(field('#ad-motif-add')).toBeVisible();
    log('click', '#ad-motif-add');
    await field('#ad-motif-add').click();
    await expect(layers).toHaveCount(before + slots.length);
  }
  async function generate(source, count) {
    await click('code');
    await click('editSource');
    log('expand', '.ad-generator');
    await field('.ad-generator summary').click();
    log('fill', '#ad-generator', source.length);
    await field('#ad-generator').fill(source);
    await click('alertDesign.studio.run');
    const report = field('.ad-generator .ad-row span');
    await expect(report).toHaveText(/\S/);
    assert.match(await report.innerText(), new RegExp('·\\s*' + count + '\\s*$'));
    await click('useSource');
    await expect(field('#ad-generator')).toBeHidden();
    await expect(layers).toHaveCount(count);
    log('generated', count);
  }
  async function saveAndDownload(name) {
    log('fill', '#ad-name', name);
    await field('#ad-name').fill(name);
    await click('save');
    await expect(field('#ad-export')).toBeEnabled();
    log('click', '#ad-export');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      field('#ad-export').click(),
    ]);
    assert.equal(await download.failure(), null);
    log('download', download.suggestedFilename());
    return download;
  }
  return { blank, timing, motifs, generate, saveAndDownload };
}

module.exports = { controls, generator };
