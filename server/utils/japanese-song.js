'use strict';

/**
 * 整首是不是日文歌：跟 OBS 顯示端（public/js/karaoke.js 的 isJapaneseSong）同一條規則。
 * 只算有漢字或假名的句子（J-pop 的英文副歌不算進分母），有假名的句子佔三分之一以上就算。
 *
 * 用途：日文歌不做簡轉繁。opencc 會把日文漢字換成中文繁體字形（千本桜→千本櫻、会→會），
 * 只看「這一句有沒有假名」擋不住全是漢字的句子與歌名，所以要整首判斷。
 */
const KANA_RE = /[぀-ゟ゠-ヿㇰ-ㇿｦ-ﾟ]/;
const CJK_RE = /[぀-ヿ㐀-鿿]/;

function isJapaneseSong(lines) {
  if (!Array.isArray(lines)) return false;
  let total = 0;
  let kana = 0;
  for (const line of lines) {
    const text = line && typeof line.text === 'string' ? line.text : '';
    const hasKana = KANA_RE.test(text);
    if (!hasKana && !CJK_RE.test(text)) continue;
    total += 1;
    if (hasKana) kana += 1;
  }
  return kana > 0 && kana * 3 >= total;
}

module.exports = { isJapaneseSong, KANA_RE };
