/**
 * 羅馬拼音轉換器 v2 (Phase 4)
 * 
 * 支援：
 * - 日文假名 → 羅馬拼音（使用 Hepburn 式）
 * - 日文漢字 → 假名（kuromoji 形態素分析）→ 羅馬拼音
 * - 韓文諺文 → 羅馬拼音（使用修訂羅馬法）
 * 
 * 每句歌詞的 phonetic 欄位供前端顯示「原文 / 羅馬拼音 / 原文+拼音」
 * KRC 逐字模式：每個 word 物件含 phonetic 欄位
 */

// kuromoji 採安全載入：套件損毀或未安裝時降級到內建漢字表，不會讓伺服器崩潰
let kuromoji = null;
try {
  kuromoji = require('kuromoji');
} catch (e) {
  // 延後到 logger 初始化後再警告
}
const path = require('path');
const { createLogger } = require('../utils/logger');
const log = createLogger('Romanizer');
const { addXieyin } = require('./xieyin');
const { koreanPronunciation, pronouncedWordTexts } = require('../utils/korean-pronunciation');
const { JapaneseG2PProvider } = require('./japanese-g2p-provider');
const { phonemesToXieyinV2 } = require('./xieyin-v2-mapper');

// 中文漢語拼音（安全載入：套件缺失時降級，不讓伺服器崩潰）
let pinyinPro = null;
try {
  pinyinPro = require('pinyin-pro');
} catch (e) {
  // 延後到 logger 就緒後警告
}

if (!kuromoji) {
  log.warn('kuromoji 套件不可用，漢字讀音將使用內建詞表降級');
}
// pinyin-pro 會把歌詞裡最常見的「慢慢地／輕輕地／靜靜地／默默地…」的「地」唸成 dì（地上的地），
// 這種「疊字＋地」一律是副詞語尾 de。另外補幾個歌詞常見、詞庫讀錯的詞（「還給」huán、「有空」kòng）。
// customPinyin 是 pinyin-pro 的全域詞典，查拼音前會先比對；key 是簡體（查詢前已轉簡體）。
if (pinyinPro && typeof pinyinPro.customPinyin === 'function') {
  try {
    const REDUPLICATED_ADVERBS = '慢轻静悄默深狠紧远好偷傻渐淡暗牢久呆痴缓微重高大早冷浅甜满乖怯死真细长常快稳甜痛狠暖柔匆急乱'.split('');
    // 「重重地」是 zhòng（重重地摔），詞庫預設的 chóng chóng 是「層層疊疊」。
    // 「睡不著／找不著」的著是 zháo（詞庫給 zhe）；「幹嘛」是 gàn má（簡體成「干嘛」後被唸成 gān）。
    const dict = { 还给: 'huán gěi', 有空: 'yǒu kòng', 重重地: 'zhòng zhòng de', 不着: 'bù zháo', 干嘛: 'gàn má', 幹嘛: 'gàn má' };
    for (const ch of REDUPLICATED_ADVERBS) {
      const base = pinyinPro.pinyin(`${ch}${ch}`, { toneType: 'symbol' });
      if (base && !dict[`${ch}${ch}地`]) dict[`${ch}${ch}地`] = `${base} de`;
    }
    pinyinPro.customPinyin(dict);
  } catch (e) {
    log.warn(`拼音自訂詞典載入失敗：${e.message}`);
  }
}

if (!pinyinPro) {
  log.warn('pinyin-pro 套件不可用，中文歌詞將不產生漢語拼音');
}

// pinyin-pro 的破音字（多音字）詞庫是簡體：直接丟繁體進去，「還是」唸 huán shì、「音樂」唸 yīn lè、
// 「長大」唸 cháng dà、「睡覺」唸 shuì jué、「為了」唸 wéi le——台灣歌詞幾乎都是繁體，最常見的詞全錯。
// 先逐字轉簡體再查拼音（OpenCC 的 tw→cn 是逐字對應，不會把詞換成大陸用語，字數也不變）。
let traditionalToSimplified = (text) => text;
try {
  const OpenCC = require('opencc-js');
  traditionalToSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });
} catch (e) {
  log.warn('opencc-js 不可用，繁體歌詞的破音字拼音可能不準');
}
// 有些簡體字是好幾個繁體字合併來的，讀音不同（捨→舍、髮→发、幹／乾→干、隻→只、鬥→斗、
// 捲→卷、瞭→了、儘→尽、彆→别）：轉成簡體後 pinyin-pro 會套另一個字的讀音（捨不得變 shè bù dé），
// 這些字留原樣讓 pinyin-pro 直接讀。
const KEEP_TRADITIONAL_FOR_PINYIN = new Set(Array.from('捨髮幹乾隻鬥捲瞭儘彆'));
function simplifyForPinyin(text) {
  const chars = Array.from(text);
  let simplified;
  try { simplified = traditionalToSimplified(text); } catch (_) { return text; }
  const out = typeof simplified === 'string' ? Array.from(simplified) : null;
  // 只在逐字對應（字數不變）時採用，確保拼音跟原文每個字對得上
  if (!out || out.length !== chars.length) return text;
  return out.map((char, i) => (KEEP_TRADITIONAL_FOR_PINYIN.has(chars[i]) ? chars[i] : char)).join('');
}

// ═══════════════════════════════════════════
// kuromoji tokenizer 單例（延遲初始化）
// ═══════════════════════════════════════════

let _tokenizer = null;
let _tokenizerReady = false;
let _tokenizerPromise = null;

/**
 * 初始化 kuromoji tokenizer（異步，僅執行一次）
 * @returns {Promise<object>} kuromoji tokenizer
 */
function getKuromojiTokenizer() {
  if (_tokenizerReady && _tokenizer) {
    return Promise.resolve(_tokenizer);
  }
  if (_tokenizerPromise) {
    return _tokenizerPromise;
  }
  if (!kuromoji) {
    return Promise.reject(new Error('kuromoji 套件不可用'));
  }

  _tokenizerPromise = new Promise((resolve, reject) => {
    // require.resolve 找的是 kuromoji 套件實際安裝位置，不是這個原始檔案
    // 自己的路徑深度——production build 把 server/**/*.js 打包成單一檔案後
    // __dirname 相對算法會跑掉，這個寫法在 bundle 前後都正確。
    const kuromojiDictPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
    kuromoji.builder({ dicPath: kuromojiDictPath }).build((err, tokenizer) => {
      if (err) {
        log.warn('kuromoji 初始化失敗，將使用內建漢字表降級: ' + err.message);
        _tokenizerPromise = null;
        reject(err);
        return;
      }
      _tokenizer = tokenizer;
      _tokenizerReady = true;
      log.info('✓ kuromoji 形態素分析器已就緒');
      resolve(tokenizer);
    });
  });

  return _tokenizerPromise;
}

// 首次處理含漢字的日文時才初始化；非同步呼叫會等待同一個 tokenizer promise。
// 不在伺服器載入時解壓整份字典，避免爭用啟動 I/O／CPU 與常駐未使用的字典。

// ═══════════════════════════════════════════
// 日文假名 → 羅馬拼音對照表 (Hepburn 式)
// ═══════════════════════════════════════════

const HIRAGANA_ROMAJI = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'wo', 'ん': 'n',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  // 舊版這裡打成「ぱゃ」，ぴゃ（六百 ろっぴゃく、八百 はっぴゃく）被拆成 pi+ya → roppiyaku。
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
  // 小假名
  'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
  'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo',
  'っ': '', // 促音單獨不發音，需結合下一個子音
  'ゎ': 'wa',
};

const KATAKANA_ROMAJI = {};
const hiraKeys = Object.keys(HIRAGANA_ROMAJI);
// \u5C07\u5E73\u5047\u540D\u2192\u7F85\u99AC\u5B57\u8868\u9010\u300C\u5B57\u300D\u8F49\u6210\u7247\u5047\u540D key\u3002
// \u6CE8\u610F\uFF1A\u62D7\u97F3 key\uFF08\u5982\u300C\u306B\u3087\u300D\uFF09\u6709\u5169\u500B\u5B57\u5143\uFF0C\u5FC5\u9808\u6574\u4E32\u9010\u5B57\u8F49\uFF0C
// \u5426\u5247\u53EA\u53D6\u7B2C\u4E00\u5B57 charCodeAt(0) \u6703\u8B93\u300C\u30CB\u300D\u88AB\u300C\u306B\u3087\u300D\u8986\u5BEB\u6210 'nyo'\uFF08\u55AE\u7247\u5047\u540D\u5168\u6BC0\uFF09\u3002
for (const hira of hiraKeys) {
  let kata = '';
  let ok = true;
  for (const ch of hira) {
    const k = String.fromCharCode(ch.charCodeAt(0) + 0x60);
    if (k >= '\u30A0' && k <= '\u30FF') kata += k;
    else { ok = false; break; }
  }
  // \u55AE\u5B57\u5143\u624D\u8986\u5BEB\uFF0C\u907F\u514D\u62D7\u97F3\u6574\u4E32\u82E5\u5DF2\u5B58\u5728\u6642\u610F\u5916\u84CB\u6389\uFF1B\u591A\u5B57\u5143\u53EA\u5728\u4E0D\u5B58\u5728\u6642\u52A0\u5165
  if (ok && kata) {
    if (kata.length === 1 || KATAKANA_ROMAJI[kata] === undefined) {
      KATAKANA_ROMAJI[kata] = HIRAGANA_ROMAJI[hira];
    }
  }
}
KATAKANA_ROMAJI['ー'] = '-';
KATAKANA_ROMAJI['・'] = ' ';
KATAKANA_ROMAJI['ヴ'] = 'vu';
// 外來語用的「假名＋小母音」組合（歌詞裡的英文外來語幾乎都是這些）：沒有這張表時
// ファ 變 fua、ティ 變 tei、シェ 變 shie，諧音也跟著錯（パーティー → 趴 貼伊，而不是 趴 提）。
// xieyin.js 的 XIEYIN_TABLE 早就有 fa／ti／she… 這些音節，只是羅馬拼音從來不會產生它們。
Object.assign(KATAKANA_ROMAJI, {
  'ファ': 'fa', 'フィ': 'fi', 'フェ': 'fe', 'フォ': 'fo', 'フュ': 'fyu',
  'ヴァ': 'va', 'ヴィ': 'vi', 'ヴェ': 've', 'ヴォ': 'vo', 'ヴュ': 'vyu',
  'ティ': 'ti', 'ディ': 'di', 'トゥ': 'tu', 'ドゥ': 'du', 'テュ': 'tyu', 'デュ': 'dyu',
  'ウィ': 'wi', 'ウェ': 'we', 'ウォ': 'wo', 'イェ': 'ye',
  'シェ': 'she', 'チェ': 'che', 'ジェ': 'je',
  'ツァ': 'tsa', 'ツィ': 'tsi', 'ツェ': 'tse', 'ツォ': 'tso',
  'クァ': 'kwa', 'クィ': 'kwi', 'クェ': 'kwe', 'クォ': 'kwo', 'グァ': 'gwa',
});

// ═══════════════════════════════════════════
// 日文漢字讀音對照表（歌詞常見詞彙，降級用）
// ═══════════════════════════════════════════

const KANJI_READINGS = {
  // ─── 詞組（優先匹配）───
  '存在証明': 'sonzai shoumei',
  '一緒に': 'issho ni',
  '一生': 'isshou',
  '結局': 'kekkyoku',
  '一人': 'hitori',
  '曖昧': 'aimai',
  '勝手': 'katte',
  '大体': 'daitai',
  '自信': 'jishin',
  '味気ない': 'ajikenai',
  '人間': 'ningen',
  '最高': 'saikou',
  '存在': 'sonzai',
  '証明': 'shoumei',
  '過ごし': 'sugoshi',
  '分かり合え': 'wakariae',
  '変わり': 'kawari',
  '並べて': 'narabete',
  '離れ': 'hanare',
  '忘れ': 'wasure',
  '得られ': 'erare',
  '泣かす': 'nakasu',
  '居て': 'ite',
  '食べたい': 'tabetai',
  '頂戴': 'choudai',
  '残って': 'nokotte',
  '残る': 'nokoru',
  '教えて': 'oshiete',
  '会いたく': 'aitaku',
  '言えない': 'ienai',
  '言える': 'ieru',
  '忘れて': 'wasurete',
  '欲しい': 'hoshii',
  '離れないで': 'hanarenaide',
  // ─── 單字 ───
  '愛': 'ai', '君': 'kimi', '夜': 'yoru', '涙': 'namida',
  '傍': 'soba', '胸': 'mune', '心': 'kokoro', '夢': 'yume',
  '空': 'sora', '風': 'kaze', '雨': 'ame', '雪': 'yuki',
  '花': 'hana', '星': 'hoshi', '月': 'tsuki', '日': 'hi',
  '時': 'toki', '声': 'koe', '手': 'te', '目': 'me',
  '顔': 'kao', '足': 'ashi', '口': 'kuchi', '耳': 'mimi',
  '息': 'iki', '命': 'inochi', '魂': 'tamashii', '光': 'hikari',
  '影': 'kage', '闇': 'yami', '色': 'iro', '音': 'oto',
  '歌': 'uta', '詩': 'uta', '物': 'mono', '事': 'koto',
  '人': 'hito', '女': 'onna', '男': 'otoko', '子': 'ko',
  '友': 'tomo', '家族': 'kazoku', '世界': 'sekai', '未来': 'mirai',
  '過去': 'kako', '今日': 'kyou', '明日': 'ashita', '昨日': 'kinou',
  '春': 'haru', '夏': 'natsu', '秋': 'aki', '冬': 'fuyu',
  '朝': 'asa', '夕': 'yuu', '晩': 'ban', '晩餐': 'bansan',
  '水': 'mizu', '海': 'umi', '山': 'yama', '川': 'kawa',
  '道': 'michi', '街': 'machi', '家': 'ie', '部屋': 'heya',
  '窓': 'mado', '扉': 'tobira', '鍵': 'kagi', '橋': 'hashi',
  '痛み': 'itami', '嬉し': 'ureshi', '楽し': 'tanoshi',
  '悲し': 'kanashi', '寂し': 'sabishi', '怖い': 'kowai',
  '強い': 'tsuyoi', '弱い': 'yowai', '美しい': 'utsukushii',
  '優しい': 'yasashii', '激しい': 'hageshii', '大切': 'taisetsu',
  '一番': 'ichiban', '全部': 'zenbu', '何': 'nani', '何も': 'nanimo',
  '誰': 'dare', '誰か': 'dareka', '誰も': 'daremo',
  '私': 'watashi', '僕': 'boku', '俺': 'ore', '自分': 'jibun',
  '行く': 'iku', '来る': 'kuru', '帰る': 'kaeru',
  '見る': 'miru', '聞く': 'kiku', '話す': 'hanasu',
  '読む': 'yomu', '書く': 'kaku', '歌う': 'utau', '踊る': 'odoru',
  '泣く': 'naku', '笑う': 'warau', '叫ぶ': 'sakebu',
  '願う': 'negau', '祈る': 'inoru', '信じる': 'shinjiru',
  '知る': 'shiru', '分かる': 'wakaru', '待つ': 'matsu',
  '探す': 'sagasu', '見つける': 'mitsukeru', '失う': 'ushinau',
  '守る': 'mamoru', '壊す': 'kowasu', '作る': 'tsukuru',
  '生きる': 'ikiru', '死ぬ': 'shinu', '戦う': 'tatakau',
  '始まる': 'hajimaru', '終わる': 'owaru', '続く': 'tsuzuku',
  '変わる': 'kawaru', '消える': 'kieru', '輝く': 'kagayaku',
  '咲く': 'saku', '散る': 'chiru', '落ちる': 'ochiru',
  '流れる': 'nagareru', '抱く': 'daku', '触れる': 'fureru',
  '繋ぐ': 'tsunagu', '切る': 'kiru', '抜く': 'nuku',
  '思う': 'omou', '感じる': 'kanjiru', '考える': 'kangaeru',
  '決める': 'kimeru', '選ぶ': 'erabu', '約束': 'yakusoku',
  '感謝': 'kansha', '許す': 'yurusu', '早く': 'hayaku',
  '違う': 'chigau', '無理': 'muri', '合う': 'au',
  'スパイス': 'supaisu', 'フルコース': 'furu koosu',
  '最': 'sai', '高': 'kou', '高く': 'takaku', '高い': 'takai',
  '生': 'sei', '泣': 'naki', '泣き': 'naki', '餐': 'san',
};

// ═══════════════════════════════════════════
// 韓文諺文 → 羅馬拼音
// ═══════════════════════════════════════════

const KOR_INITIALS = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const KOR_VOWELS = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
// 28 個終聲（收音）對應修訂羅馬法的發音值。舊版陣列只有 27 個且中段錯位，
// 導致 ㅁ→k、ㅂ→m、ㅍ→t 等尾音全錯（사람→sarak、함께→hakkke）。以下為正確 28 項。
//                    ∅   ㄱ   ㄲ   ㄳ   ㄴ   ㄵ   ㄶ   ㄷ   ㄹ   ㄺ   ㄻ   ㄼ   ㄽ   ㄾ   ㄿ   ㅀ   ㅁ   ㅂ   ㅄ   ㅅ   ㅆ   ㅇ    ㅈ   ㅊ   ㅋ   ㅌ   ㅍ   ㅎ
const KOR_FINALS = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

/**
 * 判斷文字是否包含日文假名或漢字
 */
function isJapanese(text) {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(text);
}

/**
 * 判斷文字是否包含韓文諺文
 */
function isKorean(text) {
  return /[\uAC00-\uD7AF]/.test(text);
}

/**
 * \u5224\u65B7\u6587\u5B57\u662F\u5426\u542B\u5047\u540D\uFF08\u5340\u5206\u4E2D\u6587 vs \u65E5\u6587\uFF09
 */
function hasKana(text) {
  return /[\u3040-\u309F\u30A0-\u30FF]/.test(text);
}

/**
 * \u5224\u65B7\u6587\u5B57\u662F\u5426\u70BA\u4E2D\u6587\uFF08\u542B\u6F22\u5B57\u3001\u4F46\u4E0D\u542B\u5047\u540D\uFF09
 */
function isChinese(text) {
  return /[\u4E00-\u9FFF]/.test(text) && !hasKana(text);
}

/**
 * \u6F22\u5B57 \u2192 \u6F22\u8A9E\u62FC\u97F3\uFF08\u5E36\u8072\u8ABF\u7B26\u865F\uFF09\u3002pinyin-pro \u4E0D\u53EF\u7528\u6642\u539F\u6A23\u56DE\u50B3\u3002
 */
function chineseToPinyin(text) {
  if (!text) return '';
  if (!pinyinPro || typeof pinyinPro.pinyin !== 'function') return text;
  try {
    const source = simplifyForPinyin(text);
    return pinyinPro.pinyin(source, { toneType: 'symbol', nonZh: 'consecutive' }).replace(/\s+/g, ' ').trim();
  } catch (e) {
    return text;
  }
}

/**
 * 整句一起查、再按字切開的逐字拼音（KRC 一字一 word）。單獨查一個字沒有上下文，
 * 破音字永遠用預設讀音：「音樂」的樂唸 lè、「覺得」的得唸 dé。回傳每個字元的拼音（非中文為空字串）；
 * 拿不到時回 null，呼叫端退回逐字查。
 */
function chinesePinyinPerChar(text) {
  if (!text || !pinyinPro || typeof pinyinPro.pinyin !== 'function') return null;
  try {
    const chars = Array.from(text);
    const source = simplifyForPinyin(text);
    const syllables = pinyinPro.pinyin(source, { type: 'array', toneType: 'symbol', nonZh: 'spaced' });
    if (!Array.isArray(syllables) || syllables.length !== chars.length) return null;
    return chars.map((char, i) => (/[\u3400-\u9FFF]/u.test(char) ? String(syllables[i] || '').trim() : ''));
  } catch (_) {
    return null;
  }
}

/**
 * \u6574\u9996\u6B4C\u8A9E\u8A00\u5224\u5B9A\uFF1A\u6709\u5047\u540D\u2192ja\uFF1B\u5426\u5247\u6709\u8AFA\u6587\u2192ko\uFF1B\u5426\u5247\u6709\u6F22\u5B57\u2192zh\uFF1B\u90FD\u6C92\u6709\u2192null\u3002
 * \u5728\u6B4C\u8A5E\u300C\u6574\u9996\u300D\u5C64\u7D1A\u5224\u65B7\uFF0C\u907F\u514D\u55AE\u4E00\u6F22\u5B57\u8A5E\u88AB\u8AA4\u5224\uFF08\u65E5\u6587\u6F22\u5B57 vs \u4E2D\u6587\uFF09\u3002
 */
function detectSongLang(lines) {
  if (!Array.isArray(lines)) return null;
  let kana = false, hangul = false, hanzi = false;
  for (const l of lines) {
    const t = (l && l.text) || '';
    if (hasKana(t)) kana = true;
    if (/[\uAC00-\uD7AF]/.test(t)) hangul = true;
    if (/[\u4E00-\u9FFF]/.test(t)) hanzi = true;
  }
  if (kana) return 'ja';
  if (hangul) return 'ko';
  if (hanzi) return 'zh';
  return null;
}

/**
 * \u4F9D\u6307\u5B9A\u8A9E\u8A00\u628A\u4E00\u6BB5\u6587\u5B57\u8F49\u6210\u7F85\u99AC\u62FC\u97F3/\u6F22\u8A9E\u62FC\u97F3\uFF08\u65E5\u6587\u8D70 kuromoji \u975E\u540C\u6B65\u8DEF\u5F91\uFF09
 */
async function romanizeWithLang(text, lang) {
  if (!text) return '';
  if (lang === 'ko') return koreanToRomaja(text);
  if (lang === 'zh') return chineseToPinyin(text);
  if (lang === 'ja') return japaneseToRomajiWithKuromoji(text);
  return text;
}

/**
 * 判斷文字是否包含日文漢字（不含假名也可能需要羅馬化）
 */
function hasKanji(text) {
  return /[\u3400-\u9FFF\u3005]/u.test(text);
}

const KANJI_RUN_RE = /[\u3400-\u9FFF\u3005]+/gu;
const KANA_RE = /[\u3040-\u30FF]/u;

function katakanaToHiragana(text) {
  return Array.from(String(text || ''), (char) => {
    const code = char.codePointAt(0);
    return code >= 0x30A1 && code <= 0x30F6 ? String.fromCodePoint(code - 0x60) : char;
  }).join('');
}

/**
 * Turn one kuromoji token into safe ruby segments. We only annotate a kanji
 * run when its surrounding kana can be aligned with the tokenizer reading;
 * a mismatch leaves the original token untouched instead of guessing.
 */
function furiganaSegmentsForToken(surface, reading) {
  const text = String(surface || '');
  const hiraganaReading = katakanaToHiragana(reading);
  if (!text || !hasKanji(text) || !hiraganaReading) return [{ text }];

  const runs = [...text.matchAll(KANJI_RUN_RE)];
  if (!runs.length) return [{ text }];
  const segments = [];
  let surfaceIndex = 0;
  let readingIndex = 0;

  for (let runIndex = 0; runIndex < runs.length; runIndex += 1) {
    const run = runs[runIndex];
    const runText = run[0];
    const runStart = run.index;
    const before = text.slice(surfaceIndex, runStart);
    const normalizedBefore = katakanaToHiragana(before);
    if (normalizedBefore && KANA_RE.test(normalizedBefore)) {
      if (!hiraganaReading.startsWith(normalizedBefore, readingIndex)) return [{ text }];
      readingIndex += normalizedBefore.length;
    }
    if (before) segments.push({ text: before });

    const runEnd = runStart + runText.length;
    const nextRunStart = runIndex + 1 < runs.length ? runs[runIndex + 1].index : text.length;
    const after = text.slice(runEnd, nextRunStart);
    const normalizedAfter = katakanaToHiragana(after);
    let readingEnd = hiraganaReading.length;
    if (normalizedAfter && KANA_RE.test(normalizedAfter)) {
      const matchAt = hiraganaReading.indexOf(normalizedAfter, readingIndex);
      if (matchAt < 0) return [{ text }];
      readingEnd = matchAt;
    } else if (runIndex + 1 < runs.length) {
      // Adjacent kanji are a single ruby group. kuromoji normally splits words
      // before this point; keeping the group intact is safer than inventing a
      // boundary from an ambiguous reading.
      continue;
    }
    const runReading = hiraganaReading.slice(readingIndex, readingEnd);
    if (!runReading) return [{ text }];
    segments.push({ text: runText, reading: runReading });
    readingIndex = readingEnd;
    surfaceIndex = runEnd;
  }

  const tail = text.slice(surfaceIndex);
  const normalizedTail = katakanaToHiragana(tail);
  if (normalizedTail && KANA_RE.test(normalizedTail)) {
    if (!hiraganaReading.startsWith(normalizedTail, readingIndex)) return [{ text }];
    readingIndex += normalizedTail.length;
  }
  if (tail) segments.push({ text: tail });
  return readingIndex === hiraganaReading.length ? segments : [{ text }];
}

// kuromoji（IPADIC）把「一人／二人」切成「數字＋助數詞人」，讀成 イチ・ニン／ニ・ニン：
// 歌詞裡最常見的「二人（ふたり）」「一人（ひとり）」拼音變成 ni nin、諧音也跟著錯。
// 前面還有數字時（十一人、十二人）才是一般的「いちにん／ににん」，不合併。
const COUNTER_WORD_READINGS = [
  { surfaces: ['一', '人'], reading: 'ヒトリ' },
  { surfaces: ['二', '人'], reading: 'フタリ' },
  { surfaces: ['二', '十', '歳'], reading: 'ハタチ' },
];
function mergeCounterWordTokens(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const prev = out[out.length - 1];
    const afterNumber = prev && prev.pos_detail_1 === '数';
    const rule = !afterNumber && COUNTER_WORD_READINGS.find(({ surfaces }) => surfaces.every((surface, k) => {
      const token = tokens[i + k];
      return token && token.surface_form === surface && (k === 0 || surface !== '人' || token.pos_detail_1 === '接尾');
    }));
    if (rule) {
      out.push({ ...tokens[i], surface_form: rule.surfaces.join(''), reading: rule.reading, pronunciation: rule.reading, pos: '名詞', pos_detail_1: '一般' });
      i += rule.surfaces.length - 1;
      continue;
    }
    out.push(tokens[i]);
  }
  return out;
}

// kuromoji 遇到沒看過的擬聲詞（ひゅるひゅる）會把「ひ」切成一個詞、「ゅる…」切成下一個，
// 拗音被拆開就變成 hi + yuru。小假名開頭的詞一律併回前一個詞再轉。
const SMALL_KANA_START = /^[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/u;
function toKatakana(text) {
  return String(text || '').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
function mergeSmallKanaTokens(tokens) {
  const merged = [];
  for (const token of tokens) {
    const prev = merged[merged.length - 1];
    if (prev && SMALL_KANA_START.test(token.surface_form || '')) {
      merged[merged.length - 1] = {
        ...prev,
        surface_form: (prev.surface_form || '') + (token.surface_form || ''),
        reading: (prev.reading || toKatakana(prev.surface_form)) + (token.reading || toKatakana(token.surface_form)),
        pronunciation: undefined,
      };
      continue;
    }
    merged.push(token);
  }
  return merged;
}

async function japaneseReadingAnalysis(text) {
  // 純假名的句子也要交給 kuromoji 分詞：舊版沒有漢字就直接走 japaneseToRomaji()，
  // 那條降級路徑把每個 は／が／な／か 都當助詞切開，「ありがとう」變 ari ga tou、
  // 「はなび」變 ha nabi、「あなたへ」變 a nata he。
  if (!text || !/[\u3040-\u30FF\u4E00-\u9FFF]/u.test(text)) return { phonetic: japaneseToRomaji(text || ''), furigana: [] };
  try {
    const tokenizer = await getKuromojiTokenizer();
    const tokens = mergeSmallKanaTokens(mergeCounterWordTokens(tokenizer.tokenize(text)));
    let phonetic = '';
    let prevPos = 1;
    const furigana = [];
    // 促音「っ」落在詞尾（待っ／て、降っ／て、言っ／た、ホッ／と）：kuromoji 把て形切成兩個詞，
    // 單獨轉「マッ」時後面沒有子音可以重複，っ 就整個消失——「待って」變 mate、「行ってきます」
    // 變 ite kimasu。把詞尾的 ッ 帶到下一個詞的開頭再轉。
    let carrySokuon = false;

    for (const token of tokens) {
      const surface = token.surface_form || '';
      const reading = token.reading || '';
      if (reading && /[\u30A0-\u30FF]/u.test(reading)) {
        if (phonetic.length > 0 && shouldAddSpace(prevPos, token.pos)) phonetic += ' ';
        // 助詞「は」唸 wa、「へ」唸 e：reading 是字面讀音（ハ／ヘ），唱的時候要看 pronunciation。
        // 舊版每句「君は」「僕は」的拼音都顯示成 ha，諧音也跟著變成「哈」。
        let spoken = token.pos === '助詞' && (surface === 'は' || surface === 'へ') && token.pronunciation
          ? token.pronunciation
          : reading;
        // 詞尾含助詞的固定用語（こんにちは、こんばんは、では、それでは）同理：最後那個は／へ
        // 唸 wa／e。只換最後一個字，不整個改用 pronunciation（那會把長音寫成 ー：arigato-）。
        const pron = token.pronunciation || '';
        if (spoken === reading && reading.length > 1 && /[はへ]$/u.test(surface)) {
          if (reading.endsWith('ハ') && pron.endsWith('ワ')) spoken = `${reading.slice(0, -1)}ワ`;
          else if (reading.endsWith('ヘ') && pron.endsWith('エ')) spoken = `${reading.slice(0, -1)}エ`;
        }
        if (carrySokuon) spoken = `ッ${spoken}`;
        carrySokuon = spoken.length > 1 && spoken.endsWith('ッ');
        if (carrySokuon) spoken = spoken.slice(0, -1);
        phonetic += katakanaToRomaji(spoken);
        furigana.push(...furiganaSegmentsForToken(surface, reading));
      } else {
        carrySokuon = false;
        const fallback = japaneseToRomaji(surface);
        if (fallback && fallback.trim()) phonetic += fallback;
        furigana.push({ text: surface });
      }
      prevPos = token.pos;
    }
    // 振假名只對漢字有意義；純假名句子維持舊行為（不帶 furigana 欄位）。
    const result = { phonetic: phonetic.replace(/\s+/g, ' ').trim(), furigana: hasKanji(text) ? furigana : [] };
    // 逐字歌詞的字塊常切在促音後面（「触んなっ」／「て」）：交給呼叫端用下一個字塊的子音補上。
    if (carrySokuon) result.trailingSokuon = true;
    return result;
  } catch (e) {
    log.warn('kuromoji 處理失敗，振假名將安全停用: ' + e.message);
    return { phonetic: japaneseToRomaji(text), furigana: [] };
  }
}

// ═══════════════════════════════════════════
// kuromoji 形態素分析 → 羅馬拼音
// ═══════════════════════════════════════════

/**
 * 使用 kuromoji 將含漢字的文字轉為羅馬拼音
 * @param {string} text - 包含漢字/假名的文字
 * @returns {Promise<string>} 羅馬拼音
 */
async function japaneseToRomajiWithKuromoji(text) {
  return (await japaneseReadingAnalysis(text)).phonetic;
}

/**
 * 片假名轉羅馬拼音
 */
// 撥音「ん／ン」後面接母音或 や／ゆ／よ 時要寫成 n'（Hepburn 慣例）：否則 こんや 會變 konya，
// 被讀成 ko-nya（諧音「摳妮呀」），恋愛 れんあい 變 renai（勒拿伊）、原因 げんいん 變 genin。
const N_APOSTROPHE_NEXT = new Set([...'あいうえおやゆよアイウエオヤユヨ']);
function syllabicN(char, next) {
  return (char === 'ん' || char === 'ン') && N_APOSTROPHE_NEXT.has(next) ? "n'" : null;
}

function katakanaToRomaji(text) {
  let result = '';
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const next = text[i + 1] || '';

    const nApostrophe = syllabicN(char, next);
    if (nApostrophe) {
      result += nApostrophe;
      i++;
      continue;
    }

    // 促音
    if (char === 'ッ') {
      const nextRomaji = KATAKANA_ROMAJI[next] || '';
      if (nextRomaji.length > 0) {
        result += nextRomaji[0];
      }
      i++;
      continue;
    }

    // 拗音
    const twoChar = char + next;
    if (KATAKANA_ROMAJI[twoChar]) {
      result += KATAKANA_ROMAJI[twoChar];
      i += 2;
      continue;
    }

    // 單字元
    if (KATAKANA_ROMAJI[char]) {
      result += KATAKANA_ROMAJI[char];
      i++;
      continue;
    }

    // 非片假名字元
    result += char;
    i++;
  }

  return result;
}

/**
 * 根據詞性判斷是否需要加空格
 */
function shouldAddSpace(prevPos, currentPos) {
  // 「附著型」詞性接在前一個詞後面，前面不加空格：助詞(に/を/は)、助動詞(た/ない)、接尾詞、記号
  if (currentPos === '助詞' || currentPos === '助動詞' || currentPos === '接尾詞' || currentPos === '記号') {
    return false;
  }
  // 接頭詞(お/ご…)附著到「後面」的詞，所以它後面那個詞不加空格
  if (prevPos === '接頭詞') return false;
  // 其餘（名詞/動詞/形容詞/副詞…）視為新的詞，前面加空格
  return true;
}

// ═══════════════════════════════════════════
// 日文假名 → 羅馬拼音（內建漢字表，降級用）
// ═══════════════════════════════════════════

function japaneseToRomaji(text) {
  let result = '';
  let i = 0;

  const maxKanjiLen = Object.keys(KANJI_READINGS).reduce((max, k) => Math.max(max, k.length), 0);

  const particles = new Set(['は', 'が', 'を', 'に', 'で', 'の', 'と', 'も', 'か', 'よ', 'ね', 'な', 'さ', 'や', 'へ', 'まで', 'から', 'けど', 'より', 'しか', 'だけ', 'ほど', 'など', 'つつ', 'ながら']);

  function addSpace() {
    if (result.length > 0 && result[result.length - 1] !== ' ') {
      result += ' ';
    }
  }

  function lastIsSpace() {
    return result.length === 0 || result[result.length - 1] === ' ';
  }

  while (i < text.length) {
    const char = text[i];
    const next = text[i + 1] || '';

    // 助詞前加空格。沒有分詞器時無從得知平假名串裡哪個字是助詞：只在「前一個字不是平假名」
    // （漢字、片假名、標點之後）才當助詞處理。舊版每個 は／が／な／か 都切開，
    // 「ありがとう」變 ari ga tou、「はなび」變 ha nabi。
    const prevChar = i > 0 ? text[i - 1] : '';
    const particleBoundary = !!prevChar && !/[\u3040-\u309F]/u.test(prevChar);
    const twoCharParticle = char + next;
    if (particleBoundary && next && particles.has(twoCharParticle)) {
      addSpace();
      result += HIRAGANA_ROMAJI[twoCharParticle] || (HIRAGANA_ROMAJI[char] + HIRAGANA_ROMAJI[next]);
      i += 2;
      continue;
    }
    if (particleBoundary && particles.has(char) && HIRAGANA_ROMAJI[char]) {
      addSpace();
      // 助詞「は」唸 wa、「へ」唸 e
      result += char === 'は' ? 'wa' : char === 'へ' ? 'e' : HIRAGANA_ROMAJI[char];
      i++;
      continue;
    }

    // 漢字詞組最長匹配
    let kanjiMatched = false;
    for (let len = Math.min(maxKanjiLen, text.length - i); len >= 1; len--) {
      const substr = text.substring(i, i + len);
      if (KANJI_READINGS[substr]) {
        if (!lastIsSpace()) addSpace();
        result += KANJI_READINGS[substr];
        i += len;
        kanjiMatched = true;
        break;
      }
    }
    if (kanjiMatched) continue;

    const nApostrophe = syllabicN(char, next);
    if (nApostrophe) {
      result += nApostrophe;
      i++;
      continue;
    }

    // 促音
    if (char === 'っ' || char === 'ッ') {
      const nextRomaji = HIRAGANA_ROMAJI[next] || KATAKANA_ROMAJI[next] || '';
      if (nextRomaji.length > 0) {
        result += nextRomaji[0];
      }
      i++;
      continue;
    }

    // 拗音
    const twoChar = char + next;
    if (HIRAGANA_ROMAJI[twoChar]) {
      result += HIRAGANA_ROMAJI[twoChar];
      i += 2;
      continue;
    }
    if (KATAKANA_ROMAJI[twoChar]) {
      result += KATAKANA_ROMAJI[twoChar];
      i += 2;
      continue;
    }

    // 單字元假名
    if (HIRAGANA_ROMAJI[char]) {
      result += HIRAGANA_ROMAJI[char];
      i++;
      continue;
    }
    if (KATAKANA_ROMAJI[char]) {
      result += KATAKANA_ROMAJI[char];
      i++;
      continue;
    }

    // 標點符號替換為空格
    if (/[、。！？,.!?〜~　]/.test(char)) {
      addSpace();
      i++;
      continue;
    }

    // 非假名字元保留原樣（漢字不在對照表中）
    result += char;
    i++;
  }

  return result.replace(/\s+/g, ' ').trim();
}

// ═══════════════════════════════════════════
// 韓文諺文 → 羅馬拼音
// ═══════════════════════════════════════════

function koreanToRomaja(text, { pronounced = false } = {}) {
  let result = '';
  // 先轉成實際唸法（連音、鼻音化、ㅎ 脫落…）再逐字查表，見 utils/korean-pronunciation.js。
  const source = pronounced ? String(text || '') : koreanPronunciation(text);
  let previousFinal = -1;

  for (const char of source) {
    const code = char.charCodeAt(0);

    if (code >= 0xAC00 && code <= 0xD7A3) {
      const syllableIndex = code - 0xAC00;
      const initialIndex = Math.floor(syllableIndex / 588);
      const vowelIndex = Math.floor((syllableIndex % 588) / 28);
      const finalIndex = syllableIndex % 28;

      // 收音 ㄹ 後面接初聲 ㄹ 寫成 ll（몰라 → molla，不是 molra）
      const initial = previousFinal === 8 && initialIndex === 5 ? 'l' : (KOR_INITIALS[initialIndex] || '');
      const vowel = KOR_VOWELS[vowelIndex] || '';
      const final_ = KOR_FINALS[finalIndex] || '';

      result += initial + vowel + final_;
      previousFinal = finalIndex;
    } else {
      result += char;
      previousFinal = -1;
    }
  }

  return result;
}

// ═══════════════════════════════════════════
// 主羅馬化函數
// ═══════════════════════════════════════════

/**
 * 同步版本（降級用，不含 kuromoji）
 */
function romanize(text) {
  if (!text) return '';

  if (isKorean(text)) {
    return koreanToRomaja(text);
  }

  // 中文（漢字無假名）→ 漢語拼音；需在 isJapanese 之前判斷（isJapanese 也含漢字範圍）
  if (isChinese(text)) {
    return chineseToPinyin(text);
  }

  if (isJapanese(text)) {
    return japaneseToRomaji(text);
  }

  return text;
}

// ═══════════════════════════════════════════
// 歌詞羅馬化（批量處理）
// ═══════════════════════════════════════════

/**
 * 為歌詞行生成羅馬拼音（異步，含 kuromoji）
 * @param {Array} lyricsLines - 解析後的歌詞行 [{ time, text, words?, phonetic }]
 * @returns {Promise<Array>} 帶有 phonetic 欄位的歌詞行
 */
async function addRomanization(lyricsLines) {
  if (!lyricsLines || !Array.isArray(lyricsLines)) return [];

  // 整首一次判定語言，避免單一漢字詞被誤判（日文漢字 vs 中文）
  let lang = null;

  const results = [];
  // A song repeats chorus lines and KRC words. Reuse exact-text readings only
  // within this invocation; subsequent songs retry unavailable language engines.
  const readings = new Map();
  const read = async (text) => {
    if (!lang) return text || '';
    const cacheKey = `${lang}:${text}`;
    if (readings.has(cacheKey)) return readings.get(cacheKey);
    const reading = lang === 'ja'
      ? await japaneseReadingAnalysis(text)
      : await romanizeWithLang(text, lang);
    readings.set(cacheKey, reading);
    return reading;
  };

  // 整首的預設語言：含漢字／假名的行裡，超過一半有假名才算日文歌（真實歌曲：日文歌 93% 以上、誤判過的中文歌 8% 以下）。只看「有沒有出現過
  // 假名」會讓夾一個「の」的中文歌整首走日文；逐行各自判斷則會把日文歌裡只有漢字的行
  // （「最低界隈」「日々日々困惑」）誤判成中文。所以：有假名／諺文的行照該行，只有漢字
  // 或沒有中日韓文字的行跟著整首的判定。
  const cjkLines = lyricsLines.filter((l) => /[぀-ヿ㐀-鿿々가-힯]/.test((l && l.text) || ''));
  const kanaLines = cjkLines.filter((l) => hasKana(l.text)).length;
  const hangulLines = cjkLines.filter((l) => /[가-힯]/.test(l.text)).length;
  const songLang = !cjkLines.length ? detectSongLang(lyricsLines)
    : kanaLines * 2 > cjkLines.length ? 'ja'
      : hangulLines * 2 > cjkLines.length ? 'ko'
        : cjkLines.some((l) => /[㐀-鿿]/.test(l.text)) ? 'zh' : detectSongLang(lyricsLines);
  const lineLang = (line) => {
    const text = (line && line.text) || '';
    if (hasKana(text)) return 'ja';
    if (/[가-힯]/.test(text)) return 'ko';
    return songLang;
  };

  const resultLang = new Map();
  for (const line of lyricsLines) {
    lang = lineLang(line);
    const reading = await read(line.text);

    const result = {
      ...line,
      phonetic: lang === 'ja' ? reading.phonetic : reading,
    };
    if (lang === 'ja' && reading.furigana.length > 0) {
      result.furigana = reading.furigana.map(segment => ({ ...segment }));
    }

    // KRC 逐字模式：為每個 word 也加上 phonetic
    if (line.words && Array.isArray(line.words)) {
      result.words = [];
      // 韓文：整句一起算音變再切回每個 word，否則一字一 word 的逐字歌詞永遠不會連音。
      const koreanWords = lang === 'ko' ? pronouncedWordTexts(line.words.map((word) => word && word.text)) : null;
      // 中文：同理，整句查拼音再切回每個 word，破音字才有上下文（音樂的樂、覺得的得）。
      const wordTexts = line.words.map((word) => String((word && word.text) || ''));
      const linePinyin = lang === 'zh' && wordTexts.join('') === String(line.text || '') ? chinesePinyinPerChar(line.text) : null;
      const sokuonWordIndexes = [];
      let charCursor = 0;
      for (let index = 0; index < line.words.length; index += 1) {
        const word = line.words[index];
        if (koreanWords) {
          result.words.push({ ...word, phonetic: koreanToRomaja(koreanWords[index], { pronounced: true }) });
          continue;
        }
        if (linePinyin) {
          const length = Array.from(wordTexts[index]).length;
          const syllables = linePinyin.slice(charCursor, charCursor + length).filter(Boolean);
          charCursor += length;
          if (syllables.length) {
            result.words.push({ ...word, phonetic: syllables.join(' ') });
            continue;
          }
        }
        const wordReading = await read(word.text);
        result.words.push({
          ...word,
          phonetic: lang === 'ja' ? wordReading.phonetic : wordReading,
        });
        if (lang === 'ja' && wordReading.trailingSokuon) sokuonWordIndexes.push(result.words.length - 1);
      }
      // 字塊結尾是促音（「待っ」／「て」）：補上下一個字塊開頭的子音（matte），不然っ會不見。
      for (const index of sokuonWordIndexes) {
        const next = result.words[index + 1];
        const consonant = (String(next?.phonetic || '').match(/^[bcdfghjkmpqrstvwxyz]/i) || [])[0];
        if (consonant) result.words[index] = { ...result.words[index], phonetic: `${result.words[index].phonetic}${consonant.toLowerCase()}` };
      }
    }

    resultLang.set(result, lang);
    results.push(result);
  }

  // 諧音只對日文/韓文做（中文用拼音、不需諧音）——先跑舊版，保證每一行
  // 都有一個能用的 xieyin 當底線，再讓 v2 有機會的話去蓋掉日文行。
  // 只處理語言是日文／韓文的那幾行：中文歌夾一行假名時，其他中文行不可拿拼音當羅馬字
  // 去轉諧音（會出現「wǒ 咩恩」「nǐ 爹」）。兩個函式都是就地改行物件，傳子集即可。
  const xieyinLines = results.filter((line) => ['ja', 'ko'].includes(resultLang.get(line)));
  if (xieyinLines.length) addXieyin(xieyinLines);
  const japaneseLines = results.filter((line) => resultLang.get(line) === 'ja');
  if (japaneseLines.length) await upgradeJapaneseXieyinWithV2(japaneseLines);

  return withJamoReadings(lyricsLines, results);
}

// 跟 ai-separation 的 supervisor 同一個道理：process 內只維持一個常駐
// sidecar，不要每首歌、每次 addRomanization 都重新 spawn 一次 python.exe。
let sharedG2PProvider = null;
function getSharedG2PProvider() {
  if (!sharedG2PProvider) sharedG2PProvider = new JapaneseG2PProvider();
  return sharedG2PProvider;
}

/**
 * 日文諧音 v2（docs/JAPANESE-XIEYIN-V2-PLAN.md）：用 Haqumei G2P 取代羅馬字，
 * 覆蓋 line.xieyin 跟 KRC 逐字模式的 word.xieyin（不動 phonetic／furigana，
 * 那兩個仍是舊版羅馬化的職責）。
 *
 * 刻意設計成「失敗了就當沒發生過」：G2P sidecar 不存在／逾時／crash，或單一
 * 句子算不出結果，都只是保留上面 addXieyin() 已經算好的羅馬字諧音，不會
 * 讓歌詞載入失敗、也不會拋錯到呼叫端——這是計畫書 Phase 5 對 fallback 的
 * 硬性要求。整首歌一次 IPC 送完，不逐字呼叫 sidecar。
 *
 * 逐字（KRC word）用「整句一起做，再依字元數切回逐字」，不是每個 word
 * 各自獨立呼叫——is 是 2026-09 使用者實機測試後的要求：KRC 的逐字切法是
 * 排時間軸用的人工字塊（例如「満員電」／「車」／「触んなっ」／「て」，
 * 見 data/library.json 實際歌單資料），常常切在日文詞的中間，跟 Haqumei
 * 自己的分詞結果對不上。ai/haqumei_sidecar.py 的 `wordLengths` 機制解決了
 * 這個問題：整句只送一次給 Haqumei（拿到的是有整句上下文的正確讀音，
 * は／へ／を 這類助詞不會因為被拆進某個 word 而讀錯），伺服端再依每個
 * word 的字元數貪婪切回逐字、絕不把同一個 Haqumei 詞的 phoneme 攔腰拆開。
 * 唯一殘留的取捨：KRC 邊界切在 Haqumei 詞中間時，交界處的那個 word 有機率
 * 分到空結果（例如整個「電車」被算進「満員電」，讓「車」那格拿不到任何
 * phoneme）——這種情況下面的迴圈不會覆蓋掉、直接維持 addXieyin() 算好的
 * 羅馬字版本，不會顯示空白。
 *
 * @param {Array} results - addRomanization 產出、已經跑過 addXieyin 的歌詞行
 */
async function upgradeJapaneseXieyinWithV2(results) {
  const lineTargets = results.filter((line) => typeof line.text === 'string' && line.text.trim());
  if (!lineTargets.length) return;
  try {
    const provider = getSharedG2PProvider();
    const texts = lineTargets.map((line) => line.text);
    const wordLengths = lineTargets.map((line) => (
      Array.isArray(line.words) && line.words.length
        ? line.words.map((word) => Array.from(String(word.text || '')).length)
        : null
    ));
    const rows = await provider.g2pBatch(texts, { timeoutMs: 15000, wordLengths });
    for (let i = 0; i < lineTargets.length; i += 1) {
      const row = rows[i];
      if (!row || !Array.isArray(row.phonemes)) continue;
      // 使用者手動修正過的諧音永遠優先（docs/JAPANESE-XIEYIN-V2-PLAN.md Phase 6）：
      // 整句還是要送進 Haqumei（同一行裡沒被改過的其他 word 仍要靠整句上下文才讀得對），
      // 只是算完之後不能拿 v2 結果去蓋掉使用者自己改過的那一行/那個字。
      const v2Xieyin = phonemesToXieyinV2(row.phonemes);
      if (v2Xieyin && !lineTargets[i].xieyinManual) lineTargets[i].xieyin = v2Xieyin;

      const words = lineTargets[i].words;
      if (Array.isArray(words) && Array.isArray(row.words)) {
        for (let j = 0; j < words.length && j < row.words.length; j += 1) {
          if (words[j].xieyinManual) continue;
          const wordXieyin = phonemesToXieyinV2(row.words[j]);
          if (wordXieyin) words[j].xieyin = wordXieyin;
        }
      }
    }
  } catch (error) {
    log.warn(`日文諧音 v2 升級失敗（${error.code || error.message}），維持既有羅馬字諧音`);
  }
}

/**
 * 同步版本（降級用）
 */
function addRomanizationSync(lyricsLines) {
  if (!lyricsLines || !Array.isArray(lyricsLines)) return [];
  return withJamoReadings(lyricsLines, romanizeSyncRows(lyricsLines));
}

// 只合成諺文區段；例如同一句的 e + 重音與相容字母（ㄱ、ㅏ）不做正規化。
function hangulForReading(text) {
  return String(text || '').replace(/[\u1100-\u11FF\uAC00-\uD7A3]+/g, (run) => run.normalize('NFC'));
}

function hasReadingJamo(line) {
  const text = line.text;
  if (!/[\u1100-\u11FF]/.test(text) || hasKana(text) || hasKanji(text)) return false;
  // 補充漢字、相容符號與半形假名沿用舊流程；韓文也常用的共通標點（。、）除外。
  const mixedScript = /(?!\p{Script_Extensions=Hangul})[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u;
  if (mixedScript.test(text)) return false;
  return hangulForReading(text) !== text;
}

// 分解的韓文只補該行，不能算進整首的語言票，否則可能把別行原有的中文拼音改掉。
// 含假名或漢字的同一句保留原判定。每詞各自合成，不把跨時碼的字母併成一個字。
function withJamoReadings(lines, results) {
  if (!lines.some(hasReadingJamo)) return results;
  const hadReadings = lines.some((line) => isJapanese(line.text) || isKorean(line.text));
  return lines.map((line, index) => {
    if (!hasReadingJamo(line)) {
      if (hadReadings) return results[index];
      // 原本完全不走拼音流程的歌，不能把英文等其他行再複製成一排讀音。
      return Array.isArray(line.words) ? { ...line, words: line.words.map((word) => ({ ...word })) } : { ...line };
    }
    const input = { ...line, text: hangulForReading(line.text) };
    if (Array.isArray(line.words)) {
      input.words = line.words.map((word) => ({ ...word, text: hangulForReading(word.text) }));
    }
    const [spoken] = romanizeSyncRows([input]);
    spoken.text = line.text;
    if (Array.isArray(spoken.words)) spoken.words.forEach((word, i) => { word.text = line.words[i].text; });
    return spoken;
  });
}

function romanizeSyncRows(lyricsLines) {

  const lang = detectSongLang(lyricsLines);
  const calculate = (text) => {
    if (!text) return '';
    if (lang === 'ko') return koreanToRomaja(text);
    if (lang === 'zh') return chineseToPinyin(text);
    if (lang === 'ja') return japaneseToRomaji(text);
    return text;
  };
  const readings = new Map();
  const romanizeSync = (text) => {
    if (!lang) return calculate(text);
    if (!readings.has(text)) readings.set(text, calculate(text));
    return readings.get(text);
  };

  const results = lyricsLines.map((line) => {
    const result = {
      ...line,
      phonetic: romanizeSync(line.text),
    };

    if (line.words && Array.isArray(line.words)) {
      const koreanWords = lang === 'ko' ? pronouncedWordTexts(line.words.map((word) => word && word.text)) : null;
      result.words = line.words.map((word, index) => ({
        ...word,
        phonetic: koreanWords ? koreanToRomaja(koreanWords[index], { pronounced: true }) : romanizeSync(word.text),
      }));
    }

    return result;
  });

  // 諧音只對日文/韓文做
  if (lang === 'ja' || lang === 'ko') addXieyin(results);

  return results;
}

/**
 * 檢查歌詞是否需要羅馬化（含日文或韓文）
 */
function needsRomanization(lyricsLines) {
  if (!lyricsLines || !Array.isArray(lyricsLines)) return false;
  return lyricsLines.some(line => isJapanese(line.text) || isKorean(line.text) || hasReadingJamo(line));
}

/**
 * 日文歌詞中有漢字行尚未取得振假名時，讓既有歌曲在下次播放補齊。
 * 只接受整首歌已有假名的日文判定，避免純中文歌詞重複進入 kuromoji。
 */
function needsFurigana(lyricsLines) {
  if (detectSongLang(lyricsLines) !== 'ja') return false;
  return lyricsLines.some(line => (
    line && hasKanji(line.text || '') && !Array.isArray(line.furigana)
  ));
}

module.exports = {
  romanize,
  addRomanization,
  addRomanizationSync,
  needsRomanization,
  needsFurigana,
  isJapanese,
  isKorean,
  japaneseToRomaji,
  japaneseReadingAnalysis,
  furiganaSegmentsForToken,
  koreanToRomaja,
  getKuromojiTokenizer,
  upgradeJapaneseXieyinWithV2,
  getSharedG2PProvider,
};
