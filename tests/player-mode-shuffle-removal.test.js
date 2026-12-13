'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPlayerQueue } = require('../server/services/player-mode-queue');

function setup({ shuffle = true } = {}) {
  let draws = 0;
  const queue = createPlayerQueue({ random: () => { draws += 1; return 0.99; } });
  queue.setItems(['A', 'B', 'C', 'D', 'E'].map((key) => ({ key })), 'B');
  queue.setShuffle(shuffle);
  return { queue, draws: () => draws };
}

test('隨機播放：移除不相關歌曲時，上一首與下一首仍照原播放順序', () => {
  const { queue, draws } = setup();
  assert.equal(queue.next().key, 'A');
  assert.equal(queue.upNext().key, 'C');
  const previousDraws = draws();
  assert.equal(queue.removeKey('D'), true);
  assert.equal(queue.currentIndex(), 0);
  assert.equal(queue.current().key, 'A');
  assert.equal(queue.upNext().key, 'C');
  assert.equal(queue.playDistance('C'), 1);
  assert.equal(queue.playDistance('D'), -1);
  assert.equal(queue.prev().key, 'B');
  assert.equal(queue.next().key, 'A');
  assert.equal(queue.next({ auto: true }).key, 'C');
  assert.equal(queue.next({ auto: true }).key, 'E');
  assert.equal(queue.next({ auto: true }), null);
  assert.equal(draws(), previousDraws);
});

test('隨機播放：移除目前歌曲前的實體索引，再插歌仍接在目前歌曲後', () => {
  const { queue } = setup();
  assert.equal(queue.removeKey('A'), true);
  assert.equal(queue.currentIndex(), 0);
  assert.equal(queue.current().key, 'B');
  assert.equal(queue.upNext().key, 'C');
  assert.equal(queue.removeKey('C'), true);
  queue.markBlocked('D', 'blocked');
  assert.equal(queue.upNext().key, 'E');
  queue.insertAfterCurrent({ key: 'R', request: true });
  assert.equal(queue.playDistance('R'), 1);
  assert.equal(queue.next().key, 'R');
  assert.equal(queue.next().key, 'E');
  queue.setRepeat('all');
  assert.equal(queue.next().key, 'B');
});

test('依序播放：移除前面的歌曲後索引仍正確，移除現播則清空目前歌曲', () => {
  const { queue } = setup({ shuffle: false });
  assert.equal(queue.removeKey('missing'), false);
  assert.equal(queue.removeKey('A'), true);
  assert.equal(queue.currentIndex(), 0);
  assert.equal(queue.current().key, 'B');
  assert.equal(queue.upNext().key, 'C');
  assert.equal(queue.removeKey('B'), true);
  assert.equal(queue.current(), null);
  assert.equal(queue.next().key, 'C');
});
