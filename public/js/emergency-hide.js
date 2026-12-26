/**
 * 緊急隱藏：歌單、練唱、節慶等 OBS 來源共用。只把這一頁自己的內容變透明（鐵則 11），
 * 不蓋遮罩；用 inline !important 才壓得過進場動畫，並關掉 transition 讓它當下就消失。
 * /display 與觀眾演出各自處理，不載入這支。面板裡的預覽（?preview=1、?demo=…）不隱藏。
 */
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (params.get('preview') === '1' || params.has('demo')) return;

  function apply(hidden) {
    const { style } = document.body;
    if (hidden) {
      style.setProperty('transition', 'none', 'important');
      style.setProperty('opacity', '0', 'important');
    } else {
      style.removeProperty('opacity');
      style.removeProperty('transition');
    }
  }

  SocketClient.on('emergency:hide', () => apply(true));
  SocketClient.on('emergency:show', () => apply(false));
  SocketClient.on('state:sync', (state) => {
    if (typeof state?.emergencyHide === 'boolean') apply(state.emergencyHide);
  });
})();
