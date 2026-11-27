'use strict';

/**
 * 模板預覽用的示範歌曲（自編歌詞、自編歌名，不是任何真實歌曲）。
 *
 * 一個「循環週期」是 4 句，整首歌就是同樣 4 句重複 REPEAT 次：錄製時先讓第一輪跑完
 * （讓有歷史行、分頁、殘影的模板進入穩定狀態），再錄第二輪，循環接縫處的畫面才會跟開頭一致。
 * 4 句（偶數）是刻意的：左右分散的模板逐句交替左右，奇數句會讓下一輪左右顛倒、接不起來。
 *
 * 每個字都有自己的時間（逐字），句尾留一點空檔給退場動畫。
 */

const TITLE = '星光口袋';
const ARTIST = '聲嶼示範';

// [歌詞, 拼音]；拼音只給經典疊層這種會顯示拼音的模板用，預設不開。
const CYCLE_LINES = [
  ['星光落在窗邊', 'xīng guāng luò zài chuāng biān'],
  ['海風輕輕吹過', 'hǎi fēng qīng qīng chuī guò'],
  ['你說月亮會想念', 'nǐ shuō yuè liàng huì xiǎng niàn'],
  ['這首歌唱給你聽', 'zhè shǒu gē chàng gěi nǐ tīng'],
];

const LINE_MS = 1900;   // 每句佔的時間（含句尾空檔）
const CHAR_MS = 215;    // 每個字的起點間隔
const CHAR_HOLD = 190;  // 每個字的長度
const LEAD_IN_MS = 600; // 第一句之前的前奏
const REPEAT = 4;

const CYCLE_MS = LINE_MS * CYCLE_LINES.length;

function wordsFor(text) {
  // 逐字：每個字一個 word，start 為相對於句首的毫秒（與 karaoke.js 的 words 格式相同）
  return Array.from(text).map((ch, i) => ({ text: ch, start: i * CHAR_MS, duration: CHAR_HOLD }));
}

function buildLyrics(repeat = REPEAT) {
  const lines = [];
  for (let r = 0; r < repeat; r += 1) {
    CYCLE_LINES.forEach(([text, phonetic], i) => {
      lines.push({
        time: LEAD_IN_MS + r * CYCLE_MS + i * LINE_MS,
        text,
        phonetic,
        xieyin: '',
        words: wordsFor(text),
      });
    });
  }
  return lines;
}

// 預覽的靜態首格：第一句唱到大約 2/3 的那一刻（畫面上一定有字、正在唱）
function posterSongMs(cycleIndex = 1) {
  const len = Array.from(CYCLE_LINES[0][0]).length;
  return LEAD_IN_MS + cycleIndex * CYCLE_MS + Math.round(len * CHAR_MS * 0.7);
}

module.exports = { TITLE, ARTIST, CYCLE_LINES, LINE_MS, CYCLE_MS, LEAD_IN_MS, REPEAT, buildLyrics, posterSongMs };
