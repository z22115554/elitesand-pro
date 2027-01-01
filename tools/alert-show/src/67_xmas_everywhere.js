// ======================= The three Christmas donation themes, also on sub / gift sub / raid =======================
// Registered through the generic bridge (66_generic_bridge.js): appended after each tier's own shows, in this order
// (sleigh, tree, globe), so existing indexes stay as they are. Titles are per kind, in six languages; a sub's small line is
// the same Christmas thank-you for all three.
const XMAS_SUB_LINE = {
  'zh-TW': '謝謝你的訂閱！聖誕快樂！', 'zh-CN': '谢谢你的订阅！圣诞快乐！', ja: 'サブスクありがとう！メリークリスマス！',
  ko: '구독 감사합니다! 메리 크리스마스!', en: 'Thanks for subscribing! Merry Christmas!', es: '¡Gracias por suscribirte! ¡Feliz Navidad!',
};
genRegister(8, {
  name: '聖誕雪橇',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物雨!!', 'zh-CN': '礼物雨!!', ja: 'プレゼントの雨!!', ko: '선물 비가 내려요!!', en: 'GIFT DROP!!', es: '¡LLUVIA DE REGALOS!' },
    raid: { 'zh-TW': '聖誕大揪團!!', 'zh-CN': '圣诞大突袭!!', ja: 'クリスマス大レイド!!', ko: '크리스마스 레이드!!', en: 'CHRISTMAS RAID!!', es: '¡RAID NAVIDEÑA!' },
    sub: { 'zh-TW': '歡迎搭上雪橇!!', 'zh-CN': '欢迎坐上雪橇!!', ja: 'ソリへようこそ!!', ko: '썰매에 탑승!!', en: 'ALL ABOARD!!', es: '¡TODOS A BORDO!' },
  },
});
genRegister(9, {
  name: '聖誕樹點燈',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物掛滿樹!!', 'zh-CN': '礼物挂满树!!', ja: 'ツリーにギフト!!', ko: '트리에 선물 가득!!', en: 'GIFTS ON THE TREE!!', es: '¡REGALOS EN EL ÁRBOL!' },
    raid: { 'zh-TW': '大家來點燈!!', 'zh-CN': '大家来点灯!!', ja: 'みんなで点灯!!', ko: '다 함께 점등!!', en: 'LIGHT IT UP TOGETHER!!', es: '¡ENCENDAMOS LAS LUCES!' },
    sub: { 'zh-TW': '點亮新的星星!!', 'zh-CN': '点亮新的星星!!', ja: '新しい星が灯った!!', ko: '새 별이 빛나요!!', en: 'A NEW STAR!!', es: '¡UNA ESTRELLA MÁS!' },
  },
});
genRegister(10, {
  name: '雪花水晶球',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物滿滿!!', 'zh-CN': '礼物满满!!', ja: 'ギフトがいっぱい!!', ko: '선물이 가득!!', en: 'GIFTS GALORE!!', es: '¡MONTONES DE REGALOS!' },
    raid: { 'zh-TW': '水晶球派對!!', 'zh-CN': '水晶球派对!!', ja: 'スノードームに集合!!', ko: '스노볼 파티!!', en: 'SNOW GLOBE PARTY!!', es: '¡FIESTA EN LA NIEVE!' },
    sub: { 'zh-TW': '歡迎來到雪花小鎮!!', 'zh-CN': '欢迎来到雪花小镇!!', ja: '雪の街へようこそ!!', ko: '눈의 마을에 어서 와요!!', en: 'WELCOME TO SNOWTOWN!!', es: '¡BIENVENIDOS A VILLA NIEVE!' },
  },
});
