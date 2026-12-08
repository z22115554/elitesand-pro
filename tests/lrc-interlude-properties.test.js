'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseLrc, msToLrcTime } = require('../server/services/lrc-parser');

test('instrumental gaps end every same-time line at the first eligible marker in source order', () => {
  let seed = 0x4c5243;
  const random = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * limit);
  };
  const tag = (time) => '[' + msToLrcTime(time) + ']';

  for (let trial = 0; trial < 500; trial++) {
    const rows = Array.from({ length: random(80) }, (_, row) => ({
      times: Array.from({ length: 1 + random(3) }, () => random(60) * 250),
      text: random(3) ? '第 ' + row + ' 句（試唱）' : '',
    }));
    const offset = random(1201) - 600;
    const input = [
      '[ar:測試歌手]',
      '[offset:100]',
      ...rows.map(({ times, text }) => times.map(tag).join('') + text),
      '[offset:' + offset + ']',
    ].join(trial % 2 ? '\n' : '\r\n');

    const words = rows.filter((row) => row.text)
      .flatMap(({ times, text }) => times.map((time) => ({ time, text })))
      .sort((a, b) => a.time - b.time);
    const stops = rows.filter((row) => !row.text).flatMap((row) => row.times);
    const nextStart = new Map();
    for (let index = words.length - 1, nextTime = Infinity; index >= 0; index--) {
      const { time } = words[index];
      if (!nextStart.has(time)) {
        nextStart.set(time, nextTime);
        nextTime = time;
      }
    }

    const expected = words.map(({ time, text }) => {
      const stop = stops.find((end) => time < end && end <= nextStart.get(time));
      return {
        time, text, translation: '', phonetic: '',
        ...(stop !== undefined ? { duration: stop - time } : {}),
      };
    });
    assert.deepEqual(parseLrc(input), { lines: expected, offset }, 'trial ' + trial);
  }
});

test('an earlier marker timestamp does not override the first marker written for a time group', () => {
  const { lines } = parseLrc([
    '[00:01]Original',
    '[00:04.5]',
    '[00:01]譯文',
    '[00:05]Next',
    '[00:03][00:02]',
    '[00:01]',
  ].join('\n'));
  assert.deepEqual(lines.map(({ time, duration }) => [time, duration]), [
    [1000, 3500], [1000, 3500], [5000, undefined],
  ]);
});
