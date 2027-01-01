'use strict';

const assert = require('node:assert/strict');
const { expect } = require('@playwright/test');

module.exports = function studio(page, scene, mode) {
  const q = selector => page.locator(selector);
  const box = key => q('#ad-' + key);
  const operations = [];
  let count = 0;

  async function click(key) {
    operations.push(['click', key]);
    await q('#alert-designer [data-action="' + key + '"]:visible').first().click();
  }
  async function choose(key, value) {
    operations.push(['select', key, value]);
    await box(key).selectOption(String(value));
  }
  async function field(id, value) {
    const input = box(id);
    if (typeof value === 'boolean') {
      if (await input.isChecked() === value) return;
      operations.push(['check', id, value]);
      await input.setChecked(value);
      return;
    }
    const raw = String(value);
    if (await input.inputValue() === raw) return;
    if (await input.evaluate(el => el.tagName === 'SELECT')) return choose(id, raw);
    operations.push(['fill', id, value]);
    await input.fill(raw);
    await input.blur();
  }
  async function set(fields) {
    for (const [key, value] of Object.entries(fields)) {
      if (key === 'period' && !await box('prop-period').count()) {
        // The color cycle length also drives linked cues. Its field is only
        // exposed when a periodic effect is selected on the base layer.
        const previous = await box('prop-colorFx').inputValue();
        await choose('prop-colorFx', 'rainbow');
        await field('prop-period', value);
        await choose('prop-colorFx', previous);
      } else if (key === 'blend' && value === 'add') {
        // The particle emitter and its parent layer have separate blend menus.
        operations.push(['particle blend', value]);
        await q('#ad-props select:has(option[value="add"])').selectOption(value);
      } else if (key === 'font') {
        operations.push(['font', value]);
        await q('#ad-props .font-picker-trigger').click();
        await q('#ad-props .font-picker-toolbar input').fill(value);
        await q('#ad-props .font-picker-list').getByText(value, { exact: true }).click();
      } else {
        await field((typeof value === 'boolean' ? 'check-' : 'prop-') + key, value);
      }
    }
  }
  async function blank() {
    await choose('library', 'blank');
    await expect(box('preset')).toHaveValue('blank');
    await expect(q('#ad-layers [data-custom]')).toHaveCount(0);
    if (mode === 'GUI') await field('duration', scene.seconds);
    await box('seek').fill('0');
    await field('name', scene.name);
  }

  async function generate(source) {
    assert.equal(mode, 'Code');
    await click('code');
    await click('editSource');
    await q('.ad-generator summary').click();
    const before = JSON.parse(await box('json').inputValue());
    assert.equal(before.layers.length, 0);
    assert.equal(before.base.visible, false);
    await box('generator').fill(source);
    operations.push(['ES5', source.length]);
    await click('alertDesign.studio.run');
    await expect.poll(async () => JSON.parse(await box('json').inputValue()).layers.length, { timeout: 16000 }).toBe(scene.layers);
    await click('useSource');
    await click('style');
  }

  async function begin(kind, label) {
    assert.equal(mode, 'GUI');
    count++;
    console.log(count, kind, label);
    if (Number(await box('seek').inputValue()) > 0) await box('seek').fill('0');
    await choose('insert', kind);
    await field('prop-label', label);
  }

  async function brush(settings, prefix = '') {
    for (const [k, v] of Object.entries(settings)) {
      if (!Array.isArray(v)) {
        await field('br-' + prefix + k, v);
        continue;
      }
      for (const [i, row] of v.entries()) {
        if (!await box('br-' + k + '-' + i + '-' + Object.keys(row)[0]).count()) {
          operations.push(['row', k, i]);
          await box('br-' + k + '-add').click();
        }
        await brush(row, k + '-' + i + '-');
      }
    }
  }

  async function draw(kind, label, parent, x, y, delay, end, origin, beat, params, w, h) {
    await begin('paint:' + kind, label);
    if (parent) await field('prop-inside', parent);
    if (delay) await field('prop-delay', delay);
    if (end && end !== scene.seconds) await field('prop-end', end);
    if (origin) await field('prop-origin', origin);
    if (beat) await field('prop-beat', beat);
    if (x !== 960) await field('prop-x', x);
    if (y !== 540) await field('prop-y', y);
    if (w) await field('prop-w', w);
    if (h) await field('prop-h', h);
    await brush(params);
  }

  async function keys(points) {
    for (const [time, fields, handles] of points) {
      operations.push(['keyframe', time]);
      await box('at').fill(String(time));
      await click('addFrame');
      if ('counter' in fields) await field('check-counter', true);
      await set(fields);
      if (handles) {
        await set({ curve: 'bezier' });
        for (const [index, value] of handles.entries()) await field('curve-' + index, value);
      }
    }
  }

  async function translate(lines) {
    await q('.ad-br-languages summary').click();
    const tags = ['en', 'ja', 'ko', 'zh-CN', 'es'];
    for (const [i, line] of lines.entries()) {
      await choose('br-language', tags[i]);
      const fields = typeof line === 'string' ? { text: line } : line;
      for (const [name, content] of Object.entries(fields)) await field('br-i18n-' + name, content);
    }
  }
  async function add(kind, label, style, motion = {}, points = []) {
    await begin(kind, label);
    await set(kind === 'text' ? { weight: 400, ...style } : style);
    if (kind === 'text' || Object.keys(motion).length || points.length) {
      await click('motion');
      await set(kind === 'text' ? { exit: 'none', ...motion } : motion);
      await keys(points);
    }
  }

  async function polygon(points) {
    await click('style');
    const menu = q('.ad-polybar select');
    const total = await menu.locator('option').count();
    for (let i = total; i < points.length; i++) await click('insertPoint');
    for (let i = total; i > points.length; i--) await click('removePoint');
    for (const [i, [x, y]] of points.entries()) {
      operations.push(['vertex', i, x, y]);
      await menu.selectOption(String(i));
      await field('vertex-0', x);
      await field('vertex-1', y);
    }
  }
  async function stack(...items) {
    await click('stack');
    for (const [kind, settings] of items) {
      await choose('stack-add', kind);
      await set(settings);
    }
  }
  async function cues(items) {
    await click('cues');
    for (const [time, settings] of items) {
      await field('cue-at', time);
      await click('addCue');
      await set(settings);
    }
  }
  async function preview(at) {
    await box('seek').fill(String(at));
    await expect(box('preset')).toHaveValue('blank');
    await expect(q('#ad-layers [data-custom]')).toHaveCount(scene.layers);
    await expect(page.frameLocator('#ad-surface iframe').locator('#design-stage')).toBeVisible();
  }
  async function exportFile(name) {
    await field('name', name);
    await click('save');
    await expect(box('export')).toBeEnabled({ timeout: 15000 });
    const ready = page.waitForEvent('download');
    await box('export').click();
    return ready;
  }
  return { operations, total: () => count, blank, generate, preview, exportFile,
    add, draw, set, keys, click, polygon, cues, stack, translate };
};
