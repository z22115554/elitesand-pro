'use strict';
// 歌詞時間軸編輯器的純計算（public/js/lyric-word-timing.js）：切字、改字搬時間、邊聽邊敲、微調、平均分配、原始文字重建。
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../public/js/lyric-word-timing.js');

const words = (...specs) => specs.map(([text, start, duration]) => ({ text, start, duration, phonetic: `p-${text}` }));
const line = (text, ws, extra = {}) => ({ time: 10000, text, phonetic: 'line-p', xieyin: 'line-x', words: ws, ...extra });
const texts = (ws) => ws.map((w) => w.text);
const roundTrip = (text) => assert.equal(W.splitUnits(text).join(''), text, `接回去要等於原文：${text}`);

// ─── 切字 ───
test('切字：中文一字一個，標點黏前一個', () => {
  assert.deepEqual(W.splitUnits('我把名字，寫在沙上。'), ['我', '把', '名', '字，', '寫', '在', '沙', '上。']);
});
test('切字：日文假名＋漢字，小寫假名與長音黏前一個假名', () => {
  assert.deepEqual(W.splitUnits('夜空にひとつ'), ['夜', '空', 'に', 'ひ', 'と', 'つ']);
  assert.deepEqual(W.splitUnits('きゃっとラーメン'), ['きゃっ', 'と', 'ラー', 'メ', 'ン']);
});
test('切字：韓文一個音節一個', () => {
  assert.deepEqual(W.splitUnits('노래가 우리를'), ['노', '래', '가 ', '우', '리', '를']);
});
test('切字：英文一個單字一個，標點與空白黏前面，縮寫與連字號不拆', () => {
  assert.deepEqual(W.splitUnits("Hold on, don't let-go!"), ['Hold ', 'on, ', "don't ", 'let-go!']);
});
test('切字：混合、表情符號、開頭標點、空字串', () => {
  assert.deepEqual(W.splitUnits('Hold on, 等風來'), ['Hold ', 'on, ', '等', '風', '來']);
  assert.deepEqual(W.splitUnits('愛你👍🏽好'), ['愛', '你👍🏽', '好']);
  assert.deepEqual(W.splitUnits('家👨‍👩‍👧'), ['家👨‍👩‍👧']);
  assert.deepEqual(W.splitUnits('「你好」'), ['「你', '好」']);
  assert.deepEqual(W.splitUnits('（Oh）yeah'), ['（Oh）', 'yeah']);
  assert.deepEqual(W.splitUnits(''), []);
  assert.deepEqual(W.splitUnits('……'), ['……']);
  assert.deepEqual(W.splitUnits('éte'), ['éte']);
});
test('切字：任何文字接回去都等於原文', () => {
  ['我把名字寫在沙上', 'Hold on, 等風來', "  leading space", '夜空にひとつ、声が響く', '노래가 우리를 다시 잇는다', '👍🏽👨‍👩‍👧🇹🇼', '- dash -', "rock'n'roll 2024!", 'ｆｕｌｌ ｗｉｄｔｈ', 'á̂b'].forEach(roundTrip);
});

// ─── 改字搬時間 ───
const base = () => line('我把名字寫在沙上', words(['我', 0, 300], ['把', 300, 300], ['名', 600, 300], ['字', 900, 300], ['寫', 1200, 400], ['在', 1600, 300], ['沙', 1900, 300], ['上', 2200, 600]));

test('改字：沒改就回傳完全相同的逐字', () => {
  const l = base();
  const r = W.remapWordsForText(l, l.text);
  assert.deepEqual(r.words, l.words);
  assert.equal(r.rewritten, false);
});
test('改字：換一個字只改那個字的文字，其他字時間與拼音完全不動', () => {
  const l = base();
  const r = W.remapWordsForText(l, '我把名字刻在沙上');
  assert.deepEqual(texts(r.words), ['我', '把', '名', '字', '刻', '在', '沙', '上']);
  r.words.forEach((w, i) => {
    assert.equal(w.start, l.words[i].start); assert.equal(w.duration, l.words[i].duration);
    if (i !== 4) assert.deepEqual(w, l.words[i]);
  });
  assert.equal(r.words[4].phonetic, '', '改過的字拼音要重算');
  assert.deepEqual(r.changed, [false, false, false, false, true, false, false, false]);
});
test('改字：取代一段（開頭、中間、結尾）沿用被取代那段的時間', () => {
  const l = base();
  const head = W.remapWordsForText(l, '你們名字寫在沙上');
  assert.deepEqual(texts(head.words), ['你', '們', '名', '字', '寫', '在', '沙', '上']);
  assert.deepEqual(head.words.map((w) => w.start), l.words.map((w) => w.start));
  const tail = W.remapWordsForText(l, '我把名字寫在海邊');
  assert.deepEqual(texts(tail.words), ['我', '把', '名', '字', '寫', '在', '海', '邊']);
  assert.deepEqual(tail.words.map((w) => w.duration), l.words.map((w) => w.duration));
  // 兩個字換成一個字：時間範圍合起來，其他字不動
  const shorter = W.remapWordsForText(l, '我把名字寫在灘');
  assert.deepEqual(texts(shorter.words), ['我', '把', '名', '字', '寫', '在', '灘']);
  assert.equal(shorter.words[6].start, 1900);
  assert.equal(shorter.words[6].start + shorter.words[6].duration, 2800);
});
test('改字：插入的字從前一個字的尾巴切一半時間，其他字不動', () => {
  const l = base();
  const r = W.remapWordsForText(l, '我把名字輕輕寫在沙上');
  assert.deepEqual(texts(r.words), ['我', '把', '名', '字', '輕', '輕', '寫', '在', '沙', '上']);
  assert.equal(r.words[3].start, 900); assert.equal(r.words[3].duration, 150);
  assert.equal(r.words[4].start, 1050); assert.equal(r.words[5].start + r.words[5].duration, 1200);
  assert.deepEqual(r.words.slice(6), l.words.slice(4));
  // 插在最開頭：從後一個字的頭切
  const h = W.remapWordsForText(l, '啊我把名字寫在沙上');
  assert.deepEqual(texts(h.words).slice(0, 2), ['啊', '我']);
  assert.equal(h.words[0].start, 0); assert.equal(h.words[1].start, 150); assert.equal(h.words[1].start + h.words[1].duration, 300);
  assert.deepEqual(h.words.slice(2), l.words.slice(1));
  // 插在最後
  const t = W.remapWordsForText(l, '我把名字寫在沙上了');
  assert.equal(t.words.length, 9);
  assert.equal(t.words[8].text, '了'); assert.equal(t.words[8].start + t.words[8].duration, 2800);
});
test('改字：一個字換成好幾個字，照切字規則拆開並平分原本那個字的時間', () => {
  const l = base();
  const r = W.remapWordsForText(l, '我把名字輕輕刻在沙上');
  assert.deepEqual(texts(r.words), ['我', '把', '名', '字', '輕', '輕', '刻', '在', '沙', '上']);
  assert.deepEqual(r.words.slice(4, 7).map((w) => [w.start, w.duration]), [[1200, 133], [1333, 134], [1467, 133]]);
  assert.deepEqual(r.words.slice(0, 4), l.words.slice(0, 4));
  assert.deepEqual(r.words.slice(7), l.words.slice(5));
  // 英文單字裡多打字仍是同一個字
  const en = W.remapWordsForText(line('Hold on', words(['Hold ', 0, 400], ['on', 400, 300])), 'Hold onnn');
  assert.deepEqual(texts(en.words), ['Hold ', 'onnn']);
});
test('改字：很短的字被切時兩邊都不少於 80ms（太短就對半）', () => {
  const l = line('ab', words(['a', 0, 200], ['b', 200, 100]));
  const r = W.remapWordsForText({ ...l, text: '甲乙' , words: words(['甲', 0, 200], ['乙', 200, 100]) }, '甲丙乙');
  assert.equal(r.words[0].duration, 100); assert.equal(r.words[1].duration, 100);
  const tiny = W.remapWordsForText({ text: '甲乙', words: words(['甲', 0, 100], ['乙', 100, 100]) }, '甲丙乙');
  assert.equal(tiny.words[0].duration, 50); assert.equal(tiny.words[1].duration, 50);
});
test('改字：刪掉整個字，時間讓給前一個字（開頭的讓給後一個）', () => {
  const l = base();
  const r = W.remapWordsForText(l, '我把名字寫沙上');
  assert.deepEqual(texts(r.words), ['我', '把', '名', '字', '寫', '沙', '上']);
  assert.equal(r.words[4].start, 1200); assert.equal(r.words[4].duration, 700);
  assert.deepEqual(r.words.slice(5), l.words.slice(6));
  const h = W.remapWordsForText(l, '把名字寫在沙上');
  assert.equal(h.words[0].text, '把'); assert.equal(h.words[0].start, 0); assert.equal(h.words[0].duration, 600);
});
test('改字：英文單字內改字併在同一個字，空白標點黏前面，新單字從前一個字切時間', () => {
  const l = line('Hold on, 等風來', words(['Hold ', 0, 500], ['on, ', 500, 700], ['等', 1200, 400], ['風', 1600, 400], ['來', 2000, 800]));
  const a = W.remapWordsForText(l, 'Hold only, 等風來');
  assert.deepEqual(texts(a.words), ['Hold ', 'only, ', '等', '風', '來']);
  assert.deepEqual(a.words.map((w) => w.start), [0, 500, 1200, 1600, 2000]);
  const b = W.remapWordsForText(l, 'Hold me on, 等風來');
  assert.deepEqual(texts(b.words), ['Hold ', 'me ', 'on, ', '等', '風', '來']);
  assert.equal(b.words[0].duration + b.words[1].duration, 500);
  assert.deepEqual(b.words.slice(2), l.words.slice(1));
  const c = W.remapWordsForText(l, 'Hold on! 等風來');
  assert.deepEqual(texts(c.words), ['Hold ', 'on! ', '等', '風', '來']);
  const d = W.remapWordsForText(l, 'Hold on, 等風來吧!');
  assert.deepEqual(texts(d.words), ['Hold ', 'on, ', '等', '風', '來', '吧!']);
  const e = W.remapWordsForText(l, 'Hold on, 等風來!');
  assert.deepEqual(texts(e.words), ['Hold ', 'on, ', '等', '風', '來!']);
  assert.deepEqual(e.words.map((w) => w.start), [0, 500, 1200, 1600, 2000]);
});
test('改字：日文假名改字', () => {
  const l = line('夜空にひとつ', words(['夜空', 0, 600], ['に', 600, 200], ['ひとつ', 800, 900]));
  const r = W.remapWordsForText(l, '夜空にふたつ');
  assert.deepEqual(texts(r.words), ['夜空', 'に', 'ふたつ']);
  assert.deepEqual(r.words.map((w) => w.start), [0, 600, 800]);
  assert.deepEqual(r.words[0], l.words[0]);
});
test('改字：幾乎整句重寫就平均分配並標成待重對', () => {
  const l = base();
  const r = W.remapWordsForText(l, '完全不同的另一句');
  assert.equal(r.rewritten, true);
  assert.deepEqual(texts(r.words), W.splitUnits('完全不同的另一句'));
  assert.equal(r.words[0].start, 0);
  const last = r.words[r.words.length - 1];
  assert.equal(last.start + last.duration, 2800);
});
test('改字：來源少了純空白 word 時，沒改的字照舊、不會把空白塞進 word', () => {
  const l = line('Hold on now', words(['Hold', 0, 400], ['on', 500, 300], ['now', 900, 400]));
  const r = W.remapWordsForText(l, 'Hold on now!');
  assert.deepEqual(texts(r.words), ['Hold', 'on', 'now!']);
  assert.deepEqual(r.words[0], l.words[0]);
});
test('改字：applyTextEdit 清掉本行過期的拼音／諧音／振假名與手動諧音，譯文與聲部保留；空字串不接受', () => {
  const l = { ...base(), translation: 'I write my name', singer: 'a', furigana: [{ text: '我' }], xieyinManual: true };
  const r = W.applyTextEdit(l, '我把名字刻在沙上');
  assert.equal(r.ok, true);
  assert.equal(r.line.phonetic, ''); assert.equal(r.line.xieyin, undefined); assert.equal(r.line.furigana, undefined); assert.equal(r.line.xieyinManual, undefined);
  assert.equal(r.line.translation, 'I write my name'); assert.equal(r.line.singer, 'a');
  assert.equal(l.text, '我把名字寫在沙上', '不改原物件');
  assert.deepEqual(W.applyTextEdit(l, '   '), { ok: false, reason: 'empty' });
  const plain = W.applyTextEdit({ time: 0, text: '舊的', phonetic: 'jiu de' }, '新的');
  assert.equal(plain.line.text, '新的'); assert.equal(plain.line.words, undefined);
});

// ─── 邊聽邊敲 ───
const plainLine = { time: 5000, text: 'Hold on, 等風來', phonetic: '' };
test('敲：正常流程，第一下移動行首，最後一下是結尾', () => {
  const tap = W.createTap(W.makeDraft(plainLine));
  [5200, 5700, 6500, 7000, 7600].forEach((t) => assert.equal(W.tapStamp(tap, t).accepted, true));
  assert.equal(tap.finished, false);
  assert.equal(W.tapStamp(tap, 8400).finished, true);
  const out = W.commitDraft(plainLine, W.tapResult(tap), 9000);
  assert.equal(out.time, 5200);
  assert.deepEqual(out.words.map((w) => [w.text, w.start, w.duration]), [['Hold ', 0, 500], ['on, ', 500, 800], ['等', 1300, 500], ['風', 1800, 600], ['來', 2400, 800]]);
  assert.deepEqual(W.validateLine(out), []);
});
test('敲：退回、比上一下早的敲擊不算、敲完不再收', () => {
  const tap = W.createTap(W.makeDraft(plainLine));
  W.tapStamp(tap, 5200); W.tapStamp(tap, 5800);
  assert.equal(W.tapStamp(tap, 5700).accepted, false);
  assert.equal(W.tapUndo(tap), true);
  assert.equal(tap.next, 1);
  assert.equal(tap.draft.units[1].start, null);
  W.tapStamp(tap, 5600);
  assert.equal(tap.draft.units[1].start, 5600);
  W.tapUndo(tap); W.tapUndo(tap);
  assert.equal(tap.draft.lineTime, 5000, '退回第一下要連行首一起還原');
  assert.equal(W.tapUndo(tap), false);
});
test('敲：中途離開，沒逐字的行維持逐句；已有逐字的行未敲到的字保留原本時間', () => {
  const tap = W.createTap(W.makeDraft(plainLine));
  W.tapStamp(tap, 5100); W.tapStamp(tap, 5600);
  const out = W.commitDraft(plainLine, W.tapResult(tap), 9000);
  assert.equal(out.words, undefined);
  assert.equal(out.time, 5100, '第一下仍然移動行首');
  const l = base();
  const tap2 = W.createTap(W.makeDraft(l));
  W.tapStamp(tap2, 10100); W.tapStamp(tap2, 10350);
  const out2 = W.commitDraft(l, W.tapResult(tap2), 13000);
  assert.equal(out2.time, 10100);
  assert.deepEqual(out2.words.map((w) => w.start + out2.time), [10100, 10350, 10600, 10900, 11200, 11600, 11900, 12200]);
  assert.equal(out2.words[7].start + out2.words[7].duration + out2.time, 12800, '最後一個字結尾不變');
});
test('敲：沒敲結尾時，最後一個字到下一句開頭，最長 5 秒、最短 120ms', () => {
  const short = { time: 0, text: '甲乙' };
  const t1 = W.createTap(W.makeDraft(short)); W.tapStamp(t1, 0); W.tapStamp(t1, 400);
  assert.equal(W.commitDraft(short, W.tapResult(t1), 1000).words[1].duration, 600);
  const t2 = W.createTap(W.makeDraft(short)); W.tapStamp(t2, 0); W.tapStamp(t2, 400);
  assert.equal(W.commitDraft(short, W.tapResult(t2), 60000).words[1].duration, 5000);
  const t3 = W.createTap(W.makeDraft(short)); W.tapStamp(t3, 0); W.tapStamp(t3, 400);
  assert.equal(W.commitDraft(short, W.tapResult(t3), 420).words[1].duration, 120);
});

// ─── 微調、平均分配 ───
test('微調：夾在前後字之間，第一個字不早於行首', () => {
  const d = W.makeDraft(base());
  assert.equal(W.nudgeWord(d, 4, 50).value, 11250);
  const clamped = W.nudgeWord(d, 4, 5000);
  assert.equal(clamped.value, 11600); assert.equal(clamped.clamped, true);
  assert.equal(W.nudgeWord(d, 0, -50).value, 10000);
  assert.equal(W.nudgeWord(d, 7, 5000).value, 12800, '最後一個字不超過結尾');
  assert.equal(W.nudgeWord(W.makeDraft(plainLine), 1, 50).value, null, '還沒設時間的字不能微調');
});
test('平均分配：每個字平均，寫回後成為合法逐字', () => {
  const d = W.distributeEvenly(W.makeDraft(plainLine), 5000, 7500);
  const out = W.commitDraft(plainLine, d, 9000);
  assert.deepEqual(out.words.map((w) => w.start), [0, 500, 1000, 1500, 2000]);
  assert.equal(out.words[4].duration, 500);
  assert.deepEqual(W.validateLine(out), []);
});
test('套用前整理：逐字遞增不重疊，行依時間排序，行長涵蓋最後一個字', () => {
  const lines = [
    { time: 3000, text: 'b', duration: 500, words: [{ text: 'b', start: 0, duration: 900 }] },
    { time: 1000, text: 'a', words: [{ text: 'x', start: 300, duration: 500 }, { text: 'y', start: 200, duration: 100 }] },
  ];
  const out = W.prepareLinesForApply(lines);
  assert.deepEqual(out.map((l) => l.time), [1000, 3000]);
  assert.deepEqual(out[0].words.map((w) => [w.start, w.duration]), [[300, 0], [300, 100]]);
  assert.equal(out[1].duration, 900);
  out.forEach((l) => assert.deepEqual(W.validateLine(l), []));
});

// ─── 整行新增／刪除 ───
const docLines = () => [
  { time: 2000, text: '第一句', duration: 1800 },
  { time: 6000, text: '第二句', words: [{ text: '第', start: 0, duration: 300 }, { text: '二', start: 300, duration: 300 }, { text: '句', start: 600, duration: 900 }] },
  { time: 9000, text: '第三句' },
];
test('加行：中間取前後兩行的中點、最上面早 2 秒（不小於 0）、最下面加上一行的長度或 3 秒', () => {
  let rows = W.createRows(docLines());
  let r = W.insertRow(rows, 1, 'above', 100);
  assert.equal(r.row.line.time, 4000);
  assert.deepEqual(r.rows.map((x) => x.id), [0, 100, 1, 2]);
  assert.equal(r.row.isNew, true); assert.equal(r.row.orig, null);
  assert.deepEqual(r.row.line, { time: 4000, text: '', phonetic: '' }, '新行沒有譯文、拼音、聲部');
  assert.equal(W.insertRow(rows, 0, 'above', 101).row.line.time, 0);
  assert.equal(W.insertRow(W.createRows([{ time: 5000, text: 'a' }]), 0, 'above', 1).row.line.time, 3000);
  assert.equal(W.insertRow(rows, 2, 'below', 102).row.line.time, 12000);
  assert.equal(W.insertRow(rows, 1, 'below', 103).row.line.time, 7500);
  assert.equal(W.insertRow(W.createRows([{ time: 1000, text: 'a', words: [{ text: 'a', start: 0, duration: 1200 }] }]), 0, 'below', 9).row.line.time, 2200);
  // 鄰居只算沒被刪的列
  rows = W.deleteRow(rows, 1);
  assert.equal(W.insertRow(rows, 2, 'above', 104).row.line.time, 5500);
});
test('刪行：先標記，可以復原；套用時拿掉；全部刪光不能套用', () => {
  let rows = W.createRows(docLines());
  rows = W.deleteRow(rows, 1);
  assert.equal(rows.length, 3); assert.equal(rows[1].deleted, true);
  assert.deepEqual(W.rowsForApply(rows).lines.map((l) => l.text), ['第一句', '第三句']);
  rows = W.restoreRow(rows, 1);
  assert.deepEqual(W.rowsForApply(rows).lines.map((l) => l.text), ['第一句', '第二句', '第三句']);
  assert.equal(W.rowsChanged(rows), false);
  [0, 1, 2].forEach((id) => { rows = W.deleteRow(rows, id); });
  assert.deepEqual(W.rowsForApply(rows), { ok: false, reason: 'all-deleted' });
});
test('加行後沒打字就離開：那一列拿掉；打了字就照時間排進去', () => {
  const rows = W.createRows(docLines());
  const { rows: withNew, row } = W.insertRow(rows, 0, 'below', 50);
  assert.equal(W.deleteRow(withNew, 50).length, 3, '空的新列直接拿掉');
  assert.deepEqual(W.rowsForApply(withNew).lines.map((l) => l.text), ['第一句', '第二句', '第三句'], '空的新列不會被套用');
  row.line = W.applyTextEdit(row.line, '新的一句').line;
  const out = W.rowsForApply(withNew);
  assert.deepEqual(out.lines.map((l) => [l.time, l.text]), [[2000, '第一句'], [4000, '新的一句'], [6000, '第二句'], [9000, '第三句']]);
  assert.deepEqual(out.lines[2].words, docLines()[1].words, '逐字的鄰居時間不變');
  assert.equal(W.rowsChanged(withNew), true);
  assert.equal(W.rowsNeedRawRebuild(withNew), true);
});
test('只改行首時間：算改過（標成手動），但不必重建原始文字', () => {
  const rows = W.createRows(docLines());
  rows[0] = { ...rows[0], line: { ...rows[0].line, time: 2100 } };
  assert.equal(W.rowsChanged(rows), true);
  assert.equal(W.rowsNeedRawRebuild(rows), false);
});

test('只調一個字的開頭：其他字原本的停頓不會被填滿；原本連著的字照舊跟著走', () => {
  // 「to」唱完後停了 1.5 秒才接下一個字；「be」和「here」原本是連著的
  const line = { time: 10000, duration: 4000, text: 'to be here now', words: [
    { text: 'to ', start: 0, duration: 450, phonetic: '' },
    { text: 'be ', start: 1990, duration: 300, phonetic: '' },
    { text: 'here ', start: 2290, duration: 400, phonetic: '' },
    { text: 'now', start: 2700, duration: 900, phonetic: '' },
  ] };
  const shape = (l) => l.words.map((w) => [w.text.trim(), w.start, w.duration]);
  // 沒動任何字：寫回去和原本一樣
  assert.deepEqual(shape(W.commitDraft(line, W.makeDraft(line), 15000)), shape(line));
  // 把 here 往後 60ms：to 的長度不變（停頓還在）；be 原本連著 here，跟著拉長
  const later = W.commitDraft(line, W.nudgeWord(W.makeDraft(line), 2, 60).draft, 15000);
  assert.deepEqual(shape(later), [['to', 0, 450], ['be', 1990, 360], ['here', 2350, 340], ['now', 2700, 900]]);
  // 把 be 往前拉到 to 還沒唱完的地方：to 被截短，不重疊
  const early = W.commitDraft(line, W.setWordStart(W.makeDraft(line), 1, 10300).draft, 15000);
  assert.deepEqual(shape(early).slice(0, 2), [['to', 0, 300], ['be', 300, 1990]]);
  // 整句平移：停頓跟著一起移
  const moved = W.commitDraft(line, W.shiftDraft(W.makeDraft(line), 500), 15000);
  assert.equal(moved.time, 10500); assert.deepEqual(shape(moved), shape(line));
  // 重新敲過的字：結尾重新算到下一個字
  const tap = W.createTap(W.makeDraft(line));
  [10000, 11000, 12000, 13000, 13800].forEach((t) => W.tapStamp(tap, t));
  assert.deepEqual(shape(W.commitDraft(line, W.tapResult(tap), 15000)), [['to', 0, 1000], ['be', 1000, 1000], ['here', 2000, 1000], ['now', 3000, 800]]);
  // 寫回去的字不帶內部欄位
  assert.ok(later.words.every((w) => !('endAbs' in w) && !('tailGap' in w)));
});

// ─── 拆開／跟下一個合併 ───
// 兩個字（我們、一起）是來源給的「一格」；其間有停頓與緊接兩種結尾
const pairLine = () => ({
  time: 10000, text: '我們一起唱 好', phonetic: 'line-p', xieyin: 'line-x',
  words: [
    { text: '我們', start: 0, duration: 800, phonetic: 'women', xieyin: '我悶', xieyinManual: true },
    { text: '一起', start: 1000, duration: 600, phonetic: 'yiqi' },          // 前面有停頓（我們 唱完 200ms 後才開始）
    { text: '唱', start: 1620, duration: 380, phonetic: 'chang' },          // 一起 和 唱 之間 20ms：算緊接
    { text: ' 好', start: 2000, duration: 500, phonetic: 'hao' },
  ],
});
const commitWords = (l, d, next = 20000) => W.commitDraft(l, d, next).words.map((w) => [w.text, w.start, w.duration]);

test('拆開：有時間的字，幾段平分它自己的時間，第一段維持原本開頭，其他字的開頭與長度不動', () => {
  const l = pairLine();
  const d = W.makeDraft(l);
  const r = W.splitDraftUnit(d, 0);
  assert.equal(r.ok, true);
  assert.equal(r.select, 0);
  assert.deepEqual(r.draft.units.map((u) => u.text), ['我', '們', '一起', '唱', ' 好']);
  assert.deepEqual(r.draft.units.map((u) => u.start), [10000, 10400, 11000, 11620, 12000]);
  // 我們原本結尾（10800）後有停頓：最後一段接手 endAbs，停頓還在
  assert.deepEqual(commitWords(l, r.draft), [['我', 0, 400], ['們', 400, 400], ['一起', 1000, 600], ['唱', 1620, 380], [' 好', 2000, 500]]);
  assert.equal(r.draft.units[0].endAbs, undefined, '前面的段彼此緊接，不帶 endAbs');
  assert.equal(r.draft.units[1].endAbs, 10800);
});
test('拆開：最後一段接手 tailGap；中間的字拆開後前後字不動', () => {
  const l = pairLine();
  const r = W.splitDraftUnit(W.makeDraft(l), 1);
  assert.deepEqual(r.draft.units.map((u) => [u.text, u.start]), [['我們', 10000], ['一', 11000], ['起', 11300], ['唱', 11620], [' 好', 12000]]);
  assert.equal(r.draft.units[2].tailGap, 20, '一起 本來緊接 唱（留 20ms）：最後一段 起 接手');
  assert.equal(r.draft.units[1].tailGap, undefined);
  assert.equal(r.draft.units[2].endAbs, undefined);
  const glued = { ...l, words: [{ text: '甲乙', start: 0, duration: 580, phonetic: '' }, { text: '丙', start: 600, duration: 300, phonetic: '' }] };
  const g = W.splitDraftUnit(W.makeDraft(glued), 0);
  assert.equal(g.draft.units[1].tailGap, 20);
  assert.equal(g.draft.units[0].tailGap, undefined);
  assert.deepEqual(commitWords(glued, g.draft), [['甲', 0, 290], ['乙', 290, 290], ['丙', 600, 300]], '最後一段的結尾＝原本的結尾（跟著下一個字，留 20ms）');
});
test('拆開：英文照切字規則（Hold on → Hold ／on ），單一個字或單一個英文單字不能拆', () => {
  const l = { time: 0, text: 'Hold on ', words: [{ text: 'Hold on ', start: 0, duration: 1000, phonetic: '' }] };
  const r = W.splitDraftUnit(W.makeDraft(l), 0);
  assert.deepEqual(r.draft.units.map((u) => u.text), ['Hold ', 'on ']);
  assert.deepEqual(r.draft.units.map((u) => u.start), [0, 500]);
  assert.equal(W.canSplitUnit(W.makeDraft(l), 0), true);
  for (const t of ['我', 'Hold ', '、', 'きゃ', '👍🏽']) {
    const d = W.makeDraft({ time: 0, text: t, words: [{ text: t, start: 0, duration: 500, phonetic: '' }] });
    assert.equal(W.canSplitUnit(d, 0), false, t);
    const res = W.splitDraftUnit(d, 0);
    assert.equal(res.ok, false);
    assert.deepEqual(res.draft.units, d.units, '不能拆時草稿不動');
  }
});
test('拆開：還沒有時間的字，幾段都沒有時間，也不憑空多出結尾欄位', () => {
  const d = W.makeDraft({ time: 5000, text: '我們一起' });   // 逐句歌：每個字一格，沒有時間
  const merged = W.mergeDraftUnits(d, 0).draft;
  assert.deepEqual(merged.units.map((u) => [u.text, u.start]), [['我們', null], ['一', null], ['起', null]]);
  const back = W.splitDraftUnit(merged, 0);
  assert.deepEqual(back.draft.units.map((u) => [u.text, u.start]), [['我', null], ['們', null], ['一', null], ['起', null]]);
  assert.ok(back.draft.units.every((u) => !('endAbs' in u) && !('tailGap' in u)));
});
test('拆開：最後一個字沒有任何結尾資訊時，用跟寫回時一樣的備用結尾，且把結尾釘住', () => {
  const l = { time: 1000, text: '甲乙', duration: 0 };
  const d = { lineTime: 1000, units: [{ text: '甲乙', phonetic: '', start: 1000 }], end: null, hadWords: false };
  const r = W.splitDraftUnit(d, 0, { line: l, nextLineTime: 2000 });
  assert.deepEqual(r.draft.units.map((u) => u.start), [1000, 1500]);
  assert.equal(r.draft.end, 2000);
  const back = W.commitDraft(l, W.mergeDraftUnits(r.draft, 0).draft, 2000);
  const direct = W.commitDraft(l, d, 2000);
  assert.deepEqual(back.words.map((w) => [w.start, w.duration]), direct.words.map((w) => [w.start, w.duration]));
});
test('合併：文字接起來、開頭用前一個、結尾欄位用後一個；最後一格不能合併', () => {
  const l = pairLine();
  const d = W.makeDraft(l);
  assert.equal(W.canMergeUnit(d, 3), false);
  assert.equal(W.mergeDraftUnits(d, 3).ok, false);
  const r = W.mergeDraftUnits(d, 1);
  assert.equal(r.ok, true);
  assert.equal(r.select, 1);
  assert.deepEqual(r.draft.units.map((u) => [u.text, u.start]), [['我們', 10000], ['一起唱', 11000], [' 好', 12000]]);
  assert.equal(r.draft.units[1].endAbs, undefined);
  assert.deepEqual(commitWords(l, r.draft), [['我們', 0, 800], ['一起唱', 1000, 1000], [' 好', 2000, 500]]);
  // 前一個字的停頓（endAbs）併進去後被吸收，不會留在合併的字上
  const first = W.mergeDraftUnits(d, 0).draft.units[0];
  assert.equal(first.text, '我們一起');
  assert.equal(first.endAbs, undefined);
  assert.equal(first.tailGap, 20);
});
test('合併：只有一邊有開頭——前一個沒有就沒有（不拿後一個的時間冒充），前一個有就用前一個', () => {
  const mk = (a, b) => ({ lineTime: 0, end: null, hadWords: false, units: [{ text: '甲', phonetic: '', start: a }, { text: '乙', phonetic: '', start: b, endAbs: 900, tailGap: 10 }, { text: '丙', phonetic: '', start: null }] });
  const second = W.mergeDraftUnits(mk(null, 500), 0).draft.units[0];
  assert.equal(second.start, null);
  assert.ok(!('endAbs' in second) && !('tailGap' in second), '沒有開頭的字不留結尾欄位');
  assert.equal(W.mergeDraftUnits(mk(100, null), 0).draft.units[0].start, 100);
  assert.equal(W.mergeDraftUnits(mk(null, null), 0).draft.units[0].start, null);
});
test('拆開與合併的字資料：拼音清掉讓伺服器重算、手動諧音丟掉，沒動的字原樣，跟改字一致', () => {
  const l = pairLine();
  const d = W.makeDraft(l);
  const s = W.splitDraftUnit(d, 0).draft;
  assert.deepEqual(s.units.slice(0, 2).map((u) => [u.phonetic, 'xieyin' in u, 'xieyinManual' in u]), [['', false, false], ['', false, false]]);
  assert.equal(s.units[2].phonetic, 'yiqi');
  const m = W.mergeDraftUnits(d, 1).draft;
  assert.equal(m.units[1].phonetic, '');
  assert.equal(m.units[0].phonetic, 'women');
  assert.equal(m.units[0].xieyinManual, true, '沒碰到的字，手動諧音留著');
  const edited = W.applyTextEdit(l, '我一起唱 好').line.words[0];
  assert.deepEqual([edited.phonetic, 'xieyin' in edited, 'xieyinManual' in edited], [s.units[0].phonetic, 'xieyin' in s.units[0], 'xieyinManual' in s.units[0]]);
});

test('不變條件：任意拆開與合併之後，字接起來＝原文、沒有空字或只剩標點的字、開頭不倒退、內部欄位不寫出去', () => {
  const l = {
    time: 3000, text: 'Hold on, 我們一起唱！「再見」', phonetic: '',
    words: [
      { text: 'Hold on, ', start: 0, duration: 900, phonetic: '' }, { text: '我們一起', start: 1000, duration: 1200, phonetic: '' },
      { text: '唱！', start: 2220, duration: 300, phonetic: '' }, { text: '「再見」', start: 2700, duration: 600, phonetic: '' },
    ],
  };
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const solid = (u) => Array.from(u.text).some((g) => !W.isAttachable(g));
  const checks = (dr) => {
    assert.equal(dr.units.map((u) => u.text).join(''), l.text);
    dr.units.forEach((u) => assert.ok(u.text.length > 0 && solid(u), `空字或只剩標點：${JSON.stringify(u.text)}`));
    const starts = dr.units.map((u) => u.start);
    starts.forEach((s, i) => { if (i) assert.ok(s >= starts[i - 1], '開頭不倒退'); });
    const out = W.commitDraft(l, dr, 20000);
    assert.equal(out.words.map((w) => w.text).join(''), l.text);
    out.words.forEach((w) => { assert.ok(!('endAbs' in w) && !('tailGap' in w)); assert.ok(w.duration >= 0); });
  };
  let d = W.makeDraft(l);
  let splits = 0; let merges = 0;
  for (let n = 0; n < 200; n++) {
    const i = rnd(d.units.length);
    const r = rnd(2) ? W.splitDraftUnit(d, i) : W.mergeDraftUnits(d, i);
    if (r.ok) { d = r.draft; if (r.count) splits++; else merges++; }
    checks(d);
  }
  assert.ok(splits > 5 && merges > 5, `兩種動作都有走到 ${splits}/${merges}`);
  // 沒有時間的逐句行也一樣
  const text = 'Hold on, 我們一起唱！';
  d = W.makeDraft({ time: 0, text });
  for (let n = 0; n < 100; n++) {
    const i = rnd(d.units.length);
    const r = rnd(2) ? W.splitDraftUnit(d, i) : W.mergeDraftUnits(d, i);
    if (r.ok) d = r.draft;
    assert.equal(d.units.map((u) => u.text).join(''), text);
    assert.ok(d.units.every((u) => u.start === null && solid(u)));
  }
});
test('不變條件：逐字歌拆開、合併後寫回，其他字的開頭與長度一個都不動', () => {
  const l = pairLine();
  const keep = (arr, skip) => arr.filter((_, i) => !skip.includes(i));
  const base = commitWords(l, W.makeDraft(l));
  assert.deepEqual(base, l.words.map((w) => [w.text, w.start, w.duration]), '沒動時原樣寫回');
  const s = commitWords(l, W.splitDraftUnit(W.makeDraft(l), 1).draft);   // 一起 → 一、起
  assert.deepEqual(keep(s, [1, 2]), keep(base, [1]));
  const m = commitWords(l, W.mergeDraftUnits(W.makeDraft(l), 1).draft);  // 一起＋唱
  assert.deepEqual(keep(m, [1]), keep(base, [1, 2]));
});
test('不變條件：拆開再合併（同一組）回到原本的開頭與結尾；有停頓、緊接、最後一個字都一樣', () => {
  const l = pairLine();
  const base = commitWords(l, W.makeDraft(l));
  for (let i = 0; i < l.words.length; i++) {
    const d = W.makeDraft(l);
    const split = W.splitDraftUnit(d, i);
    let back = split.draft;
    if (split.ok) for (let k = 1; k < split.count; k++) back = W.mergeDraftUnits(back, i).draft;
    assert.deepEqual(commitWords(l, back), base, `第 ${i} 個字拆開再合併`);
    assert.equal(back.units[i].start, d.units[i].start);
    assert.equal(back.units[i].endAbs, d.units[i].endAbs);
    assert.equal(back.units[i].tailGap, d.units[i].tailGap);
    assert.equal(back.end, d.end);
  }
});
test('拆開之後的結果，寫回行的資料照樣通過檢查', () => {
  const l = pairLine();
  const out = W.commitDraft(l, W.splitDraftUnit(W.splitDraftUnit(W.makeDraft(l), 0).draft, 2).draft, 20000);
  assert.deepEqual(W.validateLine(out), []);
  assert.equal(out.words.map((w) => w.text).join(''), l.text);
});
