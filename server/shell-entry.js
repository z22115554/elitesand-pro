'use strict';

/**
 * 桌面殼專用的伺服器入口（electron/shell.js 只在這個檔案存在時 fork 它，否則照舊 fork index.js）。
 * `node server/index.js`、`npm start`、免安裝版都不經過這裡。
 *
 * 只多做一件事：開機前先把保存的登入（Twitch、NekoLive）讀好。Windows 上它們可能是加密檔，
 * 要問桌面殼才解得開，而問殼是非同步的；伺服器裡讀登入的地方卻是同步的（建立服務時就讀）。
 * 所以先在這裡問完、把結果放在記憶體，再載入 index.js。
 *
 * 不管準備得怎樣，一定會載入 index.js：出錯、殼沒回話，最多等約 3 秒（utils/shell-boot.js 的 HARD_CAP_MS）就照常開機
 * （沒等到的登入之後在背景補上，見 credential-vault.js）。
 *
 * 等的期間殼送來的其他訊息（例如請伺服器結束）先收著，index.js 載入、掛好自己的監聽之後再原樣送一次，
 * 不會漏掉。
 */

require('./utils/shell-boot').startShellEntry();
