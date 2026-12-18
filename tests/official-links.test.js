'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { isOfficialLink } = require('../public/js/official-links');

const script = fs.readFileSync(path.join(__dirname, '../public/js/official-links.js'), 'utf8');
const paths = [
  'https://github.com/z22115554/elitesand-pro/releases',
  'https://www.threads.com/@elitesand.pro',
  'https://x.com/ElitesandPro',
];

test('only fixed official destinations are added to the desktop external-link policy', () => {
  paths.forEach(url => assert.equal(isOfficialLink(url), true));
  [
    '',
    'https://github.com/z22115554/elitesand-pro-feedback',
    'https://www.threads.com/@another-account',
    'https://x.com/ElitesandPro/example',
    'https://x.com/ElitesandPro?tracking=on',
    'https://x.com.example.test/ElitesandPro',
    'http://x.com/ElitesandPro',
  ].forEach(url => assert.equal(isOfficialLink(url), false));
});

test('settings and help show the same safe links and existing report button', () => {
  const rows = [[], []];
  vm.runInNewContext(script, { document: {
    querySelectorAll(selector) {
      assert.equal(selector, '[data-official-links]');
      return rows.map(row => ({ appendChild: (node) => row.push(node) }));
    },
    createElement(tagName) {
      return {
        tagName,
        dataset: {},
        attributes: {},
        setAttribute(key, value) { this.attributes[key] = value; },
      };
    },
  } });
  for (const row of rows) {
    assert.deepEqual(row.map(node => node.tagName), ['a', 'a', 'a', 'button']);
    assert.deepEqual(row.slice(0, 3).map(link => link.href), paths);
    for (const link of row.slice(0, 3)) {
      assert.equal(link.target, '_blank');
      assert.equal(link.rel, 'noopener noreferrer');
      assert.equal(isOfficialLink(link.href), true);
    }
    assert.equal(row[0].dataset.i18n, 'officialLinks.download');
    assert.equal(row[1].textContent, 'Threads');
    assert.equal(row[2].textContent, 'X');
    assert.equal(row[3].type, 'button');
    assert.equal(row[3].attributes['aria-controls'], 'feedback-modal');
    assert.equal(row[3].dataset.i18n, 'feedback.launchBtn');
    assert.equal(row[3].dataset.officialFeedback, '');
  }
});
