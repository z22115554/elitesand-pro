<div align="center">

# 聲嶼 Elitesand Pro

中文正式名稱為「聲嶼」，英文名稱為 Elitesand Pro。

**為 VTuber 歌回與直播演出打造的本機歌詞演出系統**
*A local lyric-performance system for VTubers, singing streamers, and live performers*

**最新版本 / Latest：`v1.4.2`**  ·  Windows 專用 / Windows only  ·  [下載 / Download →](../../releases/latest)

繁體中文 · [English](#english) · [日本語](#日本語) · [한국어](#한국어) · [简体中文](#简体中文) · [Español](#español)

</div>

---

## 繁體中文

### 這是什麼

Elitesand Pro 是 Windows 直播唱歌工具，整合歌曲匯入、歌詞搜尋與同步播放、OBS 動態歌詞、直播歌單、Twitch 點歌、觀眾演出和 Live Stage。

程式在你自己的電腦上執行，OBS 透過 Browser Source 載入透明的歌詞與歌單畫面。桌面控制台、手機遙控器與 OBS 顯示來源之間即時同步——改一個設定，三邊同時更新，不需要重新貼網址。

### 快速開始

1. 從 [GitHub Releases](../../releases/latest) 下載 Windows Installer，關閉舊版後執行安裝。
2. 啟動程式並同意條款後，程式會自動檢查音訊元件；若缺少 FFmpeg／ffprobe，按「下載並安裝」即可補齊。也可稍後準備，首次 YouTube 匯入時會再次引導，安裝完成後接續匯入。
3. 貼上 YouTube 連結、播放清單或拖入本機音檔，確認歌名、歌手與歌詞來源。
4. 選一個歌詞模板，調字體、顏色、位置、動畫與預設。
5. 複製「歌詞網址」與「歌單網址」，分別貼進兩個 OBS Browser Source。
6. 需要觀眾點歌時連接 Twitch，設定聊天室指令或忠誠點數獎勵與限制。
7. 直播中用桌面控制台、手機遙控器或 Stream Deck 控制播放、切歌、時間偏移與緊急隱藏。
8. 收播後保存場次、匯出歌單，一鍵複製整場的 YouTube 章節時間戳。

> 第一次使用，建議先用測試場景把「一首歌」的匯入 → 歌詞同步 → OBS 顯示 → Twitch 點歌整條流程走過一遍，再上正式直播。

### 功能

#### 匯入與播放

- YouTube 單曲與播放清單：自動下載音訊、辨識歌手／歌名、搜尋歌詞、抓封面。
- 程式內 YouTube 搜尋：預設優先顯示 YouTube Music 歌曲，歌名先出現、其他資訊逐步補齊；可切換查看其他 YouTube 版本；每次最多搜尋 30 秒，逾時保留已找到的結果，也可繼續找更多。
- 製作 AI 伴奏時會依可用顯示記憶體調整分離工作量，降低直播時的負擔。
- 本機音檔拖放匯入：MP3、FLAC、WAV、M4A、OGG。
- 匯入前檢查時長、類型與重複項，降低誤抓非音樂內容的機率。
- 單一下載佇列、批次工作、取消、重試與工作狀態管理。
- 每首歌獨立保存 ±12 半音變調、0.5×–1.5× 變速與時間偏移，內建 SoundTouch／WSOLA 高品質處理。
- 變調旁顯示這首歌的調；一鍵移到男調、女調，或依練唱紀錄挑「適合我的調」。
- 播放模式：不唱歌時當播放器用，搜 YouTube／YouTube Music 或貼歌單來播，OBS 歌詞照常出現；可登入 YouTube Music 播自己的歌單，也能收觀眾點歌。
- 播放清單拖曳排序、歌曲資訊編輯、清單匯入／匯出。
- 媒體庫自動記住用過的歌曲、播放次數、歌詞、對時與播放設定。
- 收藏歌單：媒體庫破萬首後把常用的歌分組保存，一首歌可以放進多個收藏歌單，手機遙控器也能直接載入整份。
- 可選「統一音量」：兩條播放鏈一起做響度標準化，切歌不忽大忽小。
- 記住每首歌的音量：某首歌調過音量，下次播放自動回到那個音量；沒調過的歌用預設音量。
- 尾奏暫停自動收尾：最後一句唱完後按暫停，停滿設定的秒數（關閉或 3～30 秒，預設 8 秒）就當作唱完，OBS 歌詞清除、歌單不再顯示正在播放。
- 歌曲庫可直接修改歌名／歌手；手動選的歌詞與疑似對錯歌的歌詞會標出來，逐句歌詞可批次升級成逐字。
- 音檔遺失自動補回：YouTube 匯入的歌音檔不見時，按播放會從原本的網址重新下載，歌詞與設定都保留；自己匯入的檔案可以重新選檔或拖進來補回。

#### 歌詞

- 多來源並行搜尋：BetterLyrics、Apple Music、酷狗、QQ音樂、LRCLIB、網易雲、lrc.red 等，自動挑最佳、也可手選。
- 支援逐字、逐句、LRC、KRC、TTML、SRT、WebVTT 與純文字；上傳或貼上酷狗 .krc 與逐字 LRC 也會保留逐字時間。
- 逐字歌詞備援更多：QQ 音樂與網易雲改抓逐字版，另加 AMLL 社群逐字歌詞庫；雙語歌詞的譯文另外保存，不再蓋掉原文。
- 歌詞時間軸編輯器：改錯字、加刪行、調每個字的時間（可邊聽邊敲），一鍵「對齊第一句」整體平移。
- 合唱聲部解析，KTV 模板據此自動上色。
- 每個歌詞來源各自記住時間偏移，換來源不用重新對時。
- 日文／韓文羅馬拼音、中文漢語拼音與部分諧音顯示；韓文照實際唸法（連音、鼻音化等）標音。
- 對時歌詞自動簡轉繁，不破壞拼音與原始時間資料。
- 自動清洗來源裡的製作名單、工作室名稱、版本註記與錯置標題。

#### OBS 動態歌詞

十四種演出模板，各自獨立保存字體／字級／顏色／描邊／透明度、位置／間距／對齊／顯示範圍、動畫強度與具名預設：

| 模板 | 一句話 |
|---|---|
| 經典疊層 | 完整歌詞畫面，支援歷史行、拼音與諧音 |
| 星砂流光 / 折光階梯 / 潮汐心景 | 單句聚焦的三種節奏與氛圍 |
| 霓彩伴唱 | 固定雙行伴唱畫面，間奏與結尾可自訂字樣 |
| 直書句流 | 直行兩側錯落，唱過留殘影，可選四相漂字進場 |
| 紙帶逐字 | 紙帶展開後逐字填入，橫式或直式 |
| 虛實鏡書 | 左實心、右鏡像空心，中央保留人物空間 |
| 對話氣泡 | 訊息對話風逐字打字，長間奏跳貼圖 |
| 跑馬燈牌 | LED 點陣燈牌，唱過的燈亮、沒唱的暗 |
| 風息成字 | 粒子隨風散開，再聚成正在唱的字；字幕尺度，可直書或左右分散 |
| 露珠匯流 | 每個詞是一顆水珠，落下來匯成一句 |
| 撞拍積木 | 每個詞踩著拍子撞上來，咬合成一整塊 |
| 文字PV | 日系文字 PV 風格，依段落自動編排版面與動作，預設在側欄避開主播（實驗性；演出引擎 [JIZURA](https://github.com/852wa/JIZURA)，MIT） |

- OBS 透明背景 Browser Source，改設定即時同步。
- 逐字掃光、逐句切換、間奏倒數與時鐘同步。
- 緊急隱藏只藏 Elitesand Pro 自己的元素，不會用黑幕蓋掉整個直播畫面。
- 本機字型可直接載入使用，支援 `.ttc` 集合字型。
- 提詞機歌詞可加日文假名注音。
- 快捷模板：5～20 個槽位，直播頁一鍵切換或用 Ctrl+Alt+數字；可記住每首歌用哪個模板。
- 跟唱視圖可置頂、可顯示雙語譯文，並可寫只有主播看得到的歌曲筆記（整首與逐句）。
- 文字PV 新增「自選部件」：高耗能、大面積、恐怖風三個開關（預設關），讓你自己評估要不要用。
- 排版模式：在預覽裡直接拖歌詞、拖歌單、拉大小，OBS 會跟著動，拖錯可以復原；模板挑選時有動態預覽。
- 可以匯入作者簽章過的客製歌詞模板（`.estemplate`），模板可帶整套中文字型、靜態 SVG 與無聲 WebM 短動畫。
  如果你是模板作者，可以在 `name` 和 `description` 的多語物件加入 `es`。介面選擇 Español 時，`ctx.locale()` 會回傳 `es`。
- 音波背景：在「歌詞後景」來源畫跟著歌曲起伏的音波，放在角色後面，三種樣式。
- 文字PV 新增華麗度（內斂／華麗／全開）、間奏畫面選項、聲嶼原創部件、濃厚恐怖與閃爍類效果開關；可多開一個「歌詞後景」來源放在角色下面。
- 文字PV 版位：兩側／置中／下半（下半只避開頭臉框）。後景層可選「背後大字」或「置中PV」（角色後面畫一份置中的完整文字PV，間奏畫面可另外設定）；Spout 可同時輸出後景，前後景各一個 Sender。
- 連上 OBS 時，預覽底下看得到目前直播場景的即時畫面；設定分頁並可搜尋。

#### 直播歌單

- 已唱／正在唱／接下來，一目了然。
- 自動記錄場次歌曲與時間戳，可複製成 YouTube 章節。
- 十餘種版型（經典資訊、發車看板、手帳頁、底片邊條、夜間霓虹…），依 OBS Browser Source 尺寸自動排版。
- 長歌名與長歌手名自動分配空間，重要資訊不被擠掉。
- 可建立、保存與切換不同直播場次。
- 極簡歌單：大字顯示正在唱、底部跑馬燈列出已唱，四種外觀，附常駐小動畫與跟著播放狀態動的音波。
- 單曲看板：只顯示正在唱的歌，沒在唱時顯示自訂待機文字，十種外觀。
- 每個歌單版型都能在沒播歌時顯示待機文字。
- 歌單可顯示正在播那首的調（預設關閉）。
- 所有一般歌單版型皆支援「完整清單／單曲」顯示模式與切歌轉場動畫；歌單版型選擇器提供靜態預覽縮圖，歌詞與歌單版型清單保持展開並記住收合狀態。

#### Twitch 點歌

- Device Code Flow 登入，不需要 Client Secret。
- 依 Twitch 實際開台時間自動建立場次。
- 聊天室指令與 YouTube 連結解析；點歌先進待確認區，主播確認後才下載，不直接污染正式歌單。
- 聊天室點歌可直接打歌名（`!點歌 稻香`），自動找正式音源；`!調性` 可查目前這首的調。
- 忠誠點數兌換點歌，含必填文字、完成、拒絕、逾時與自動退款。
- 點歌上限、歌曲長度、重複範圍、使用者名額與公平工作階段。
- 觀眾可自助查詢與取消，管理員可透過聊天室管理。
- 自訂成功／失敗／等待／拒絕回覆。
- 斷線重連、請求持久化、程式重啟後恢復。

#### 觀眾演出

- 在上方「觀眾演出」查看正在播放、排隊中和最近的演出，管理來源、通知、目標、活動與範本。斗內可從 NekoLive 讀取或手動輸入。
- YouTube 會員、贈送會員、超級留言與超級貼圖通知可透過 OneComme、Streamer.bot 或 StreamElements 接收。已安裝 OneComme 的電腦可一鍵安裝外掛。也可用自己的 YouTube Data API 金鑰連接公開直播。
- 核准公開點歌時可勾選「點歌明信片」，歌曲開始播放時就會在 OBS 顯示觀眾留言。明信片和揪團感謝各有五種外觀，可分別設定位置。
- 訂閱、贈訂和揪團可分級設定門檻、開關與全畫面演出，也可換成自己的角色與吉祥物。可設定唱歌時先排隊、演出時降低背景音樂音量，在本機預覽後再決定是否送到 OBS 試播。
- 從空白畫布或官方範例製作通知。想把揪團動畫改成追隨通知，可以轉成副本，重新指定姓名和數量，再用時間軸調整動作與音效。作品可匯出成 `.esalert`。
- 可分別設定 Twitch 新追隨、小奇點和發燒列車的演出，也能累計進度、在達標時播放動畫。部分事件需重新授權。

#### Live Stage、人聲混音與收藏卡

- Live Stage 內建 15 座 3D 舞台。將 VTube Studio 角色帶上舞台，讓燈光與歌詞跟著音樂變化。自動導播依樂句切鏡，專業模式可將全曲轉為 Cue，逐鏡調整。畫面可直接送到 OBS，並用動畫轉場切換自己的場景。
- 在「我的舞台」匯入本機 GLB 場景，調整比例、角色站位和燈光，換場前可先預覽。VTube Studio 影像中斷時可切到舞台空鏡，訊號穩定後可自動回場或手動確認。
- 在 Windows 上可用 Warudo 的多路 Spout2 畫面，依鏡位切換正面、左前、右前和背面。單路也能調整走位，但會保留來源視角。連續環繞需要來源同步提供對應角度的畫面。
- 人聲混音：麥克風在聲嶼裡加效果再送進 OBS，內建 12 種音色並可細調；講話和唱歌可各用一種，打開自動切換後會跟著歌曲換。錄 5 秒就能反覆比較音色，不影響直播。需要安裝 OBS 外掛，僅支援 Windows。 首次設定有四步引導，「快速」可試聽音色與修音，還能一次把混音加入多個 OBS 場景，切到沒加入的場景時會提醒。
- 即時修音：關閉、輕修或重修，跟著歌曲旋律修正送給觀眾的歌聲，耳機仍是原音，伴奏自動對齊。歌曲要先建立旋律，僅支援 Windows。
- 和聲可選上三度或下三度，也可以只在辨識出的副歌加入。
- 演唱收藏卡：用麥克風唱完整首並取得分數就能拆卡包，卡面可用自己的立繪；可把卡片發給觀眾收進卡冊，觀眾用聊天室或頻道點數在直播上秀卡。主播能自訂聊天室秀卡指令。觀眾可在手機卡冊複製指令和秀卡碼。

#### AI 人聲分離（實驗性，預設關閉）

- 離線把歌曲分成純伴奏與純人聲，第一次使用會下載模型。
- NVIDIA 顯卡走 GPU 推論；非 NVIDIA 走 WebGPU 引擎；都不行時降級 CPU（較慢，但不會假裝很快）。
- 首頁「AI 伴奏」分頁可一次把整份歌單做成純伴奏。
- 雙路音訊：伴奏給 OBS、人聲留給自己監聽，或反過來。
- 自動對時：用分離出的人聲比對歌詞，一鍵算出整首的時間偏移；可設定匯入後自動執行。
- 精準對時（中文歌）：聽歌詞內容判斷整首偏移，並逐句校正版本不同的段落；跟 AI 伴奏元件一起安裝，已裝分離的人第一次對中文歌時會在背景補裝。
- 練唱（測試版）：分析原唱音高，邊唱邊看自己的音準與逐句評等，支援升降 Key、A–B 循環與跳到下一段，評分有寬鬆／嚴格兩種模式；唱完列出最需要練的句子、跟上次與最佳成績比較，也能開放觀眾點歌挑戰（預設關閉）。另有 OBS 練唱疊加層 `/practice-overlay`。歌曲庫可以多選批次建立練唱音軌。
- AI 元件存放位置：聲嶼裝在 C 槽以外時，AI 元件下載到同一顆硬碟；設定 › 元件與更新可查看位置、搬到其他硬碟或移除。
- AI 元件可在背景安裝，安裝中照常使用程式。

> 實驗性功能，不建議在正式直播前才第一次啟用。

#### 控制、安全與資料

- 手機遙控器：播放、切歌、進度、變調、歌詞來源、模板與預設。
- Stream Deck HTTP API：`/api/deck/:action`。
- 可選 PIN 保護，避免同區網裝置誤觸；OBS 顯示來源不受影響。
- 唯讀／可寫權限與請求大小限制。
- Windows 版的 Twitch 等連線資料用 Windows 內建加密保存。
- 狀態版本化、損壞自動備份、恢復、資料遷移與回滾。
- 換機本機備份與安全還原：於設定頁一鍵匯出不含登入憑證與密碼的備份檔，並可於下次啟動前自動還原（失敗自動回滾）。
- 媒體檔存在安裝位置旁的「Elitesand Pro Media」資料夾；解除安裝預設保留資料，另提供完整清除。
- 詳細日誌、錯誤提示、yt-dlp／FFmpeg 健康檢查。

#### 多語言介面

繁體中文、English、日本語、한국어、简体中文、Español。桌面操作、Twitch 狀態、錯誤訊息、授權流程與數字格式皆已本地化，缺字串時回退繁體中文。

### 安裝

從 [GitHub Releases](../../releases/latest) 下載 Windows Installer，關閉 Elitesand Pro 後執行安裝精靈。安裝為 per-user，不需要系統管理員權限。

安裝包目前**未做商業程式碼簽章**，Windows SmartScreen 首次執行會顯示藍色警告：

1. 點警告視窗的「**其他資訊**」
2. 再點「**仍要執行**」

請只從官方 GitHub Releases 下載，並核對隨附的 `.sha256`：

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

### OBS 設定

1. 在 Elitesand Pro 複製「歌詞網址」或「歌單網址」。
2. OBS 新增「瀏覽器」來源。
3. 貼上網址，設定尺寸（歌詞建議用直播畫布尺寸，例如 1920×1080）。
4. 設定改動即時同步；若 OBS 仍是舊畫面，對來源按右鍵「重新整理快取」。

| 網址 | 用途 |
|---|---|
| `/` | 桌面控制面板（手機瀏覽器會自動導向 `/controller`） |
| `/controller` | 手機遙控器 |
| `/display` | OBS 動態歌詞 |
| `/setlist` | OBS 直播歌單 |
| `/audience-overlay` | OBS 獨立觀眾演出來源 |

### 更新

Elitesand Pro 會在**啟動時檢查更新**，也可在「連線與系統 → 檢查更新」手動檢查。相容時可直接在程式內套用增量更新（會顯示下載與安裝進度）；不相容時引導你到 GitHub Releases 下載完整 Installer。安裝完整版前請關閉 Elitesand Pro。

更新後第一次打開面板會列出這版新增的功能，可以一鍵帶你到設定位置；之後也能在說明視窗重看。

**升級會保留你的歌曲庫、歌詞修改與設定**；不過升級前仍建議先備份重要資料。

### 隱私

Elitesand Pro 以本機優先。兩項預設開啟、可在設定關閉的匿名回饋：**社群歌詞偏移分享**（幫助其他人少對一次時）與**每日用量彙總**。兩者皆不含歌單、媒體或個人識別資料，並於 [EULA](EULA.txt) 明列。其餘任何上傳都需要你明確開啟。

依 EULA 2.7.0，匿名統計新增四項，分別記錄當天是否儲存過演出作品、收到非測試的 YouTube 直播通知、演唱時使用和聲，或播歌時使用自訂舞台。這四項只記有無，不含內容或素材。可在「設定」關閉「允許匿名活躍統計」。

問題回報最多可附三張圖片。請先遮蔽個資，再預覽並勾選同意送出。圖片另存於私有空間，30 天後到期。這個期限只適用於附圖。

練唱用到的麥克風聲音只在本機即時分析音高，不錄音、不上傳。

### 授權

Elitesand Pro 是開源軟體，採用 **[Mozilla Public License 2.0](LICENSE)**（除另有標示的檔案外，本 repo 全部檔案適用）。

- 可**免費**用於個人與商業直播／演出。
- 可自由使用、修改、散布，也可以拿去做商業產品或代管服務。
- 條件：**你修改過的 MPL 檔案，必須以 MPL 提供其原始碼形式**，並保留授權與著作權標示。MPL 是檔案級 copyleft——你自己新增的檔案不會被傳染。
- MPL-2.0 沒有網路 copyleft：把它做成線上服務不會強制你公開你的伺服器程式碼。

Copyright (c) 2026 Elitesand Pro。[EULA](EULA.txt) 另外規範使用風險、第三方服務與資料處理，與本授權並行。

第三方元件（含 SoundTouch 等 LGPL 元件）依其原授權使用，詳見 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。**歌曲、歌詞、封面及其他媒體的權利不包含在本授權內**——你要為自己匯入、下載與播出的內容負責。

---

## English

### What it is

Elitesand Pro brings song imports, lyric search and sync, animated OBS lyrics, live setlists, Twitch song requests, audience alerts and Live Stage together in one Windows app.

Everything runs on your own machine; OBS loads transparent lyrics and setlist overlays through Browser Sources. The desktop console, phone remote, and OBS sources stay in sync in real time — change one setting and all three update at once, with no need to re-paste URLs.

### Quick start

1. Download the Windows Installer from [GitHub Releases](../../releases/latest), close any old version, and run setup.
2. Launch the app and accept the terms. Audio tools are checked automatically; if FFmpeg or ffprobe is missing, click “Download and install”. You can set up later; YouTube imports will prompt again and continue after setup.
3. Paste a YouTube link or playlist, or drag in a local audio file, then confirm title, artist, and lyrics source.
4. Pick a lyrics template and adjust fonts, colors, position, motion, and presets.
5. Copy the **Lyrics URL** and **Setlist URL** into two separate OBS Browser Sources.
6. Connect Twitch and configure chat commands or Channel Points rewards and limits when viewer requests are needed.
7. During the stream, control playback, skipping, timing offset, and emergency hide from the desktop, phone remote, or Stream Deck.
8. After the stream, save the session, export the setlist, and copy the full YouTube chapter timestamps in one click.

> Before your first production stream, run one song end to end — import → lyrics sync → OBS display → Twitch request — in a test session.

### Features

#### Import & playback

- YouTube single videos and playlists: audio download, artist/title detection, lyrics lookup, cover art.
- In-app search prefers YouTube Music songs, showing titles before the remaining details arrive. Switch to other YouTube versions anytime. Each search is limited to 30 seconds; partial results remain available and you can load more.
- AI backing track generation adjusts the separation workload to available GPU memory to reduce the impact on live streams.
- Local audio drag-and-drop: MP3, FLAC, WAV, M4A, OGG.
- Pre-import checks for duration, type, and duplicates.
- Single download queue, batch jobs, cancel, retry, and job-status management.
- Per-song ±12-semitone transpose, 0.5×–1.5× tempo, and timing offset via built-in SoundTouch/WSOLA.
- Shows each song's key next to the transpose control; one click moves it to a typical male or female key, or to "My key" based on your practice history.
- Player mode: use it as a music player when you are not singing — search YouTube / YouTube Music or paste a playlist, and the OBS lyrics keep working. Sign in to YouTube Music for your own playlists, and take viewer requests too.
- Playlist drag-reorder, song-info editing, list import/export.
- Media library remembers used songs, play counts, lyrics, timing, and playback settings.
- Saved collections: group frequently used songs once your media library grows large; a song can belong to multiple collections, and the mobile remote can load one directly.
- Optional loudness normalization across both playback chains, so tracks don't jump in volume.
- Per-song volume memory: adjust the volume during a song and it comes back the next time that song plays; other songs use the default volume.
- Auto-finish on outro pause: pause after the last lyric line and, once the set time passes (off or 3–30 s, default 8 s), the song counts as finished: OBS lyrics clear and the setlist stops showing it as playing.
- Edit titles and artists right in the song library; manually picked lyrics and lyrics that may belong to another song are flagged, and line-synced lyrics can be batch-upgraded to word-synced.
- Missing audio recovery: if a YouTube-imported song's audio is gone, pressing play downloads it again from the original URL, keeping lyrics and settings; for your own files, pick or drop the file again.

#### Lyrics

- Parallel multi-source search: BetterLyrics, Apple Music, Kugou, QQ Music, LRCLIB, NetEase, lrc.red, and fallbacks — best match auto-selected or chosen manually.
- Word-synced, line-synced, LRC, KRC, TTML, SRT, WebVTT, and plain text; uploaded or pasted Kugou .krc and word-timed LRC keep their per-word timing.
- More word-synced fallbacks: QQ Music and NetEase now fetch word-synced lyrics, plus the AMLL community word-synced library; translations in bilingual lyrics are kept separately instead of replacing the original line.
- Lyrics timeline editor: fix typos, add or remove lines, adjust each word's timing (or tap along while listening), plus a one-click "align first line" global shift.
- Choral-part parsing that drives KTV coloring.
- Per-source timing offset memory — switching sources keeps your sync.
- Japanese/Korean romanization, Mandarin pinyin, and partial phonetic hints; Korean follows actual pronunciation (liaison, nasalization and more).
- Simplified-to-Traditional display conversion that preserves pinyin and original timing.
- Automatic cleanup of credits, studio names, version tags, and swapped titles from source data.

#### Animated OBS lyrics

Fourteen performance templates, each with independent style settings (font, size, color, stroke, opacity, position, spacing, alignment, range, motion intensity) and named presets:

| Template | In one line |
|---|---|
| Classic Overlay | Full lyric view with history lines, pinyin, and phonetic hints |
| Stardust Pulse / Prism Steps / Tidal Mindscape | Three single-line moods and rhythms |
| Neon KTV | Fixed two-line karaoke view with custom interlude/ending text |
| Vertical Verse Flow | Staggered vertical columns, sung lines leave a fading trail |
| Paper Strip | Strip unrolls, then fills in character by character — horizontal or vertical |
| Mirror | Solid original on the left, hollow mirrored text on the right, center kept clear |
| Typewriter | Chat-bubble typing, sticker drop during long interludes |
| Light Board | LED dot-matrix sign — sung dots lit, the rest dark |
| Windborne Particles | Particles scatter in the wind, then gather into the sung line; subtitle scale, vertical or split-sides |
| Lyric PV | Japanese lyric-video style that plans layouts and motion per song section; sits in a side column by default (experimental; engine: [JIZURA](https://github.com/852wa/JIZURA), MIT) |
| Dewdrop Confluence | Each word is a drop that falls and pools into the line |
| Beat Blocks | Each word slams in on the beat and locks into one block |

- Transparent Browser Sources with instant sync on setting changes.
- Word highlighting, line transitions, interlude countdowns, and clock sync.
- Emergency hide only hides Elitesand Pro's own elements — it never blacks out your whole scene.
- Load local font files directly, including `.ttc` collections.
- Optional furigana on prompter lyrics.
- Quick templates: 5–20 slots, switch with one click on the Live page or with Ctrl+Alt+number; optionally remember the template per song.
- The sing-along view can stay on top, show translations of bilingual lyrics, and hold song notes only you can see (whole song and per line).
- Lyric PV gains optional parts: heavy, large-area, and horror switches (all off by default) so you can decide for yourself.
- Layout mode: drag lyrics and the setlist right in the preview and resize them, and OBS follows; mistakes can be undone. Templates show an animated preview when you pick one.
- Import custom lyric templates (`.estemplate`) signed by their author; templates can carry full CJK fonts, static SVG, and silent WebM clips.
  Template authors can add `es` to the localized `name` and `description` objects. When the interface is set to Español, `ctx.locale()` returns `es`.
- Audio visualizer: draws a visualizer that moves with the song on the "Lyrics back" source, behind your avatar, in three styles.
- Lyric PV adds flair levels (restrained / ornate / full), interlude display options, Elitesand original parts, and switches for dense horror and flashing effects; an extra "lyrics back layer" source can sit below your avatar.
- Lyric PV placement: Sides / Centre / Bottom (Bottom only avoids the face box). The back layer can draw a big word behind you or a full centred Lyric PV (with its own interlude display); Spout can also output the back layer as a second sender.
- When connected to OBS, the previews show your live scene underneath; settings are split into tabs with search.

#### Live setlist

- Sung / now playing / up next at a glance.
- Automatic session logging with timestamps, exportable as YouTube chapters.
- A dozen-plus layouts (Classic Info, Departure Board, Notebook Page, Filmstrip, Night Neon, …) that lay themselves out to the OBS Browser Source size.
- Long titles and artist names get their own space so key info isn't squeezed out.
- Create, save, and switch between stream sessions.
- Minimal setlist: big "now singing" text with a ticker of sung songs, four looks, a gentle idle animation, and a waveform that follows playback.
- Now-playing board: shows only the current song, with your own idle text between songs, in ten looks.
- Every setlist layout can show idle text when nothing is playing.
- The setlist can show the key of the song that is playing (off by default).
- All 16 general setlist layouts support Single-song mode with track-switch transitions and idle fallback, plus static preview thumbnails in the picker; lyric and setlist template galleries stay expanded with remembered collapse states.

#### Twitch song requests

- Device Code Flow login — no Client Secret required.
- Sessions created automatically from Twitch's actual stream-start time.
- Chat commands and YouTube link parsing; requests land in an approval queue and download only after the host confirms.
- Viewers can request by song name in chat (`!點歌 song title`) and the best official audio is found automatically; `!調性` reports the current song's key.
- Channel Points requests with required text input, completion, rejection, timeout, and automatic refund.
- Request caps, song length, duplicate scope, per-viewer quotas, and fair sessions.
- Viewers self-query and self-cancel; moderators manage from chat.
- Custom success / failure / waiting / rejection replies.
- Reconnect, request persistence, and recovery across app restarts.

#### Audience alerts

- Open **Audience alerts** in the top bar to see what’s playing, queued or recently shown. Manage sources, alerts, goals, events and templates there. Import donations from NekoLive or enter them manually.
- Receive YouTube membership, gifted membership, Super Chat and Super Sticker alerts through OneComme, Streamer.bot or StreamElements. If you already use OneComme, install its plugin in one click. You can also connect a public stream with your own YouTube Data API key.
- When approving a public song request, choose a postcard to show the viewer’s message in OBS when the song starts. Postcards and raid thank-yous each have five styles and independent placement.
- Choose full-screen animations and thresholds for subscriptions, gift subs and raids by tier. Use your own character and mascot, queue alerts while singing or lower background music during alerts. Preview locally before choosing whether to test in OBS.
- Design an alert from scratch or start with a built-in example. To reuse a raid animation for new followers, convert a copy, map the name and count fields, then time the motion and sound effects on the timeline. Export your design as an `.esalert` file.
- Set up separate alerts for Twitch follows, Bits and Hype Trains, or play an animation when you reach a goal. Some events require you to reconnect your Twitch account.

#### Live Stage, vocal mixer & performance cards

- Live Stage includes 15 built-in 3D stages for your VTube Studio avatar. Lights and lyrics follow the music. Automatic cuts follow the song’s phrasing, or you can convert the song to cues in Pro mode and edit each shot. Send the picture to OBS and use animated transitions to switch to your own scene.
- Import a local GLB scene in My stages, adjust the scale, avatar position and lighting, then preview it before switching. If the VTube Studio feed drops, cut to an empty stage. Return automatically or manually once the signal is stable.
- On Windows, use multiple Spout2 feeds from Warudo to switch between front, front-left, front-right and rear views. You can move an avatar with a single feed, but its viewing angle stays fixed. A continuous orbit requires matching angles from the source in sync with the camera.
- Vocal mixer: add effects to your mic inside Elitesand Pro and send it to OBS. Fine-tune 12 built-in tones, use one for talking and another for singing (turn on auto switch to change with the song), and compare tones on a 5-second take without touching your live sound. Requires the OBS plugin; Windows only. A four-step guide helps you get started. Use Quick to preview tones and pitch correction, add the mix to multiple OBS scenes at once and get a warning if a scene has no mix.
- Live pitch correction: Off, Light or Heavy. It follows the song’s melody and corrects the vocal your viewers hear, while your headphones keep the original sound and the backing is aligned automatically. Build the song’s melody first; Windows only.
- Add a harmony a third above or below your voice, either throughout the song or only during detected choruses.
- Performance cards: finish a scored song with your mic to open a card pack, with your own artwork if you like. Share cards with viewers for their albums, and let them show a card on stream through chat or Channel Points. Set your own chat command for showing cards. Viewers can copy the command and their card code from the mobile album.

#### AI vocal separation (experimental, off by default)

- Offline split into instrumental-only and vocal-only; a model downloads on first use.
- NVIDIA GPUs use GPU inference; other GPUs use a WebGPU engine; otherwise it falls back to CPU (slower, and honest about it).
- The home "AI instrumental" tab can process a whole setlist at once.
- Dual audio routing: instrumental to OBS, vocals to your monitor, or the reverse.
- Auto sync: matches the separated vocal against the lyrics to find the whole-song timing offset in one click; can run automatically after import.
- Precise sync (Chinese songs): listens to the lyric content to find the whole-song offset and corrects individual lines where versions differ; installs together with the AI backing-track component, and is added in the background the first time you sync a Chinese song if separation is already installed.
- Practice (beta): analyzes the original vocal pitch so you can see your own pitch and per-line ratings as you sing, with key shifting, A–B looping, skip-to-next-section, and relaxed or strict scoring. After a take it lists the lines to work on and compares with your previous and best scores; you can also open song challenges to viewers (off by default). Includes an OBS practice overlay at `/practice-overlay`, and practice tracks can be built in bulk from the library.
- AI component location: when Elitesand Pro is installed outside drive C, AI components download to the same drive; Settings › Components & updates shows the location and can move or remove them.
- AI components can install in the background while you keep using the app.

> Experimental — don't enable it for the first time right before a live stream.

#### Control, safety & data

- Phone remote: playback, skip, seek, transpose, lyrics source, template, and presets.
- Stream Deck HTTP API: `/api/deck/:action`.
- Optional PIN protection against stray LAN devices; OBS display sources are exempt.
- Read-only / read-write roles and request size limits.
- On Windows, Twitch and other connection data are stored with Windows' built-in encryption.
- Versioned state, corrupt-backup capture, recovery, migration, and rollback.
- Local machine backup & pre-startup safe restore: export a `.zip` backup (excluding credentials and passwords) from Settings and restore safely on next launch with automatic rollback on failure.
- Media lives in an "Elitesand Pro Media" folder beside the install location; uninstall keeps data by default and offers full cleanup.
- Detailed logs, error hints, yt-dlp/FFmpeg health checks.

#### Multi-language UI

Traditional Chinese, English, Japanese, Korean, Simplified Chinese, and Spanish. Desktop actions, Twitch status, error messages, licensing flow, and number formatting are all localized, falling back to Traditional Chinese for any missing string.

### Installation

Download the Windows Installer from [GitHub Releases](../../releases/latest), close Elitesand Pro, and run the setup wizard. Installation is per-user and does not require Administrator.

The build is **currently unsigned**, so Windows SmartScreen shows a blue warning on first run:

1. Click **More info**
2. Click **Run anyway**

Download only from the official GitHub Releases page and verify the bundled `.sha256`:

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

### OBS setup

1. Copy the Lyrics URL or Setlist URL from Elitesand Pro.
2. Add an OBS **Browser** source.
3. Paste the URL and set the size (lyrics usually match your canvas, e.g. 1920×1080).
4. Changes sync immediately. If OBS shows stale content, right-click the source and refresh its cache.

| URL | Purpose |
|---|---|
| `/` | Desktop control panel (mobile browsers redirect to `/controller`) |
| `/controller` | Phone remote |
| `/display` | Animated lyrics overlay |
| `/setlist` | Live setlist overlay |
| `/audience-overlay` | Dedicated OBS source for audience alerts |

### Updates

Elitesand Pro **checks for updates on startup** and on demand from **Connection & System → Check for updates**. When compatible it applies an incremental update in-app (with download and install progress); otherwise it points you to the full Installer on GitHub Releases. Close Elitesand Pro before running a full installer.

The first time you open the panel after an update, it lists what is new in that version and can take you straight to each setting; you can reopen the list from the help window.

**Upgrading keeps your song library, lyric edits, and settings.** Backing up important data before an upgrade is still recommended.

### Privacy

Elitesand Pro is local-first. Two anonymous, on-by-default contributions can be turned off in settings: **community lyric-offset sharing** (so others sync less often) and **daily usage aggregation**. Neither includes setlists, media, or personal identifiers, and both are disclosed in the [EULA](EULA.txt). Any other upload requires you to opt in explicitly.

Under EULA 2.7.0, four new daily statistics record whether you saved an alert design, received a non-test YouTube live alert, used harmonies while singing or played a song on a custom stage. Each is a yes/no flag without content or assets. You can turn off “Allow anonymous usage statistics” in Settings.

You can attach up to three images to a bug report. Hide personal details before you preview the images and approve sending them. Images expire after 30 days in private storage. This limit applies only to the attachments.

Microphone audio used by Practice is analyzed for pitch on your computer in real time; it is never recorded or uploaded.

### License

Elitesand Pro is open source under the **[Mozilla Public License 2.0](LICENSE)** (every file in this repo unless a file states otherwise).

- **Free** for personal and commercial streaming or performance.
- Free to use, modify, and distribute — including in commercial products or hosted services.
- The condition: **MPL files you modify must be made available in Source Code Form under the MPL**, with license and copyright notices preserved. MPL is file-level copyleft — files you add yourself are not infected.
- MPL-2.0 has no network copyleft: running it as an online service does not force you to publish your server code.

Copyright (c) 2026 Elitesand Pro. The [EULA](EULA.txt) separately covers usage risk, third-party services, and data handling, and applies alongside this license.

Third-party components (including LGPL components such as SoundTouch) remain governed by their own licenses — see [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). **Rights to songs, lyrics, cover art, and other media are not covered by this license** — you are responsible for what you import, download, and broadcast.

---

## 日本語

### 概要

Elitesand Pro は、楽曲の取り込み、歌詞検索と同期再生、OBS 用の動く歌詞、セットリスト、Twitch リクエスト、視聴者演出、Live Stage をまとめた Windows 向けの歌配信アプリです。

処理はすべて自分の PC 上で行われ、OBS は Browser Source で透明な歌詞／セットリストを読み込みます。デスクトップ操作画面・スマホリモコン・OBS ソースはリアルタイムで同期し、設定を一つ変えれば三者が同時に更新されます（URL の貼り直しは不要）。

### クイックスタート

1. [GitHub Releases](../../releases/latest) から Windows Installer をダウンロードし、旧版を終了してからインストールします。
2. アプリを起動して利用規約に同意すると、音声ツールを自動確認します。FFmpeg／ffprobe がない場合は「ダウンロードして設定」を押してください。後で準備することもでき、YouTube 取り込み時に再案内し、準備後に取り込みを続行します。
3. YouTube リンクやプレイリストを貼り付ける、またはローカル音源をドラッグし、曲名・アーティスト・歌詞ソースを確認します。
4. 歌詞テンプレートを選び、フォント・色・位置・動き・プリセットを調整します。
5. 「歌詞 URL」と「セットリスト URL」を別々の OBS Browser Source に追加します。
6. 視聴者リクエストが必要なら Twitch を接続し、チャットコマンドまたはチャンネルポイント報酬と制限を設定します。
7. 配信中はデスクトップ・スマホ・Stream Deck から再生／曲送り／タイミング／緊急非表示を操作します。
8. 配信後はセッションを保存し、セットリストと YouTube チャプターを出力します。

> 初回はテストセッションで「1 曲」を取り込み → 歌詞同期 → OBS 表示 → Twitch リクエストまで通してから本番へ。

### 機能

#### 取り込みと再生

- YouTube 単曲・プレイリストの音源、曲情報、カバー、歌詞の自動取得。
- アプリ内 YouTube 検索：YouTube Music の曲を優先し、曲名から先に表示して情報を追加します。他の YouTube バージョンにも切り替えられます。検索は最大30秒で、時間切れでも取得済みの結果は保持し、追加表示できます。
- AI 伴奏の作成時は GPU メモリの空きに応じて分離の処理量を調整し、配信中の負荷を抑えます。
- ローカル音源のドラッグ取り込み：MP3・FLAC・WAV・M4A・OGG。
- 取り込み前に長さ・種類・重複をチェック。
- ダウンロードキュー、バッチ処理、キャンセル、再試行、ジョブ状態管理。
- 曲ごとに ±12 半音のキー、0.5×–1.5× のテンポ、タイミングを保存（SoundTouch／WSOLA）。
- キー変更の横に曲のキーを表示。ワンクリックで男性キー・女性キー、または練習の記録から「自分に合うキー」に移せます。
- プレイヤーモード：歌わないときは音楽プレイヤーとして使えます。YouTube／YouTube Music を検索するかプレイリストを貼って再生し、OBS の歌詞はそのまま表示。YouTube Music にログインして自分のプレイリストを再生でき、リクエストも受け付けます。
- プレイリストの並べ替え、曲情報編集、リストの入出力。
- メディアライブラリが使用曲・再生回数・歌詞・タイミング・再生設定を記憶。
- コレクション：曲が増えてもよく使う曲をグループ分けして保存。1 曲を複数のコレクションに入れられ、スマホリモコンからも直接読み込める。
- 任意のラウドネス正規化（2 系統の再生チェーンを同時処理）。
- 曲ごとの音量を記憶：再生中に音量を変えた曲は、次回も同じ音量で再生。変えていない曲は既定の音量。
- アウトロ停止で自動終了：最後の歌詞のあとで一時停止し、設定した秒数（オフまたは 3～30 秒、既定 8 秒）が経つと歌い終えたとみなし、OBS の歌詞とセットリストの再生中表示を消します。
- 曲ライブラリで曲名／歌手名を直接編集。手動で選んだ歌詞や別の曲の可能性がある歌詞には印が付き、行同期の歌詞を単語同期へ一括アップグレードできます。
- 音声ファイルの自動復元：YouTube から取り込んだ曲の音声が消えていても、再生すると元の URL から再ダウンロードし、歌詞と設定はそのまま残ります。自分で取り込んだファイルは選び直すかドロップで復元できます。

#### 歌詞

- 複数ソース並行検索：BetterLyrics、Apple Music、Kugou、QQ Music、LRCLIB、NetEase、lrc.red ほか。自動選択・手動選択に対応。
- 単語同期・行同期・LRC・KRC・TTML・SRT・WebVTT・プレーンテキスト。酷狗（Kugou）の .krc や単語単位の LRC をアップロード・貼り付けしても単語ごとのタイミングを保持。
- 単語同期の取得元を拡充：QQ Music と NetEase は単語同期版を取得し、AMLL コミュニティの単語同期ライブラリも追加。対訳付き歌詞の訳は別に保存し、原文の行を置き換えません。
- 歌詞タイムライン編集：誤字の修正、行の追加・削除、単語ごとのタイミング調整（聴きながらタップも可）、「先頭行に合わせる」で全体シフト。
- 合唱パート解析（KTV の色分けに反映）。
- 歌詞ソースごとにタイミングを記憶。
- 日本語・韓国語のローマ字、中国語ピンイン、一部発音ヒント。韓国語は実際の発音（連音化・鼻音化など）で表記。
- 簡体字→繁体字の表示変換（ピンイン・元のタイミングは保持）。
- 制作クレジット・スタジオ名・版表記・入れ替わったタイトルの自動クリーニング。

#### OBS 動く歌詞

14 種類のテンプレート。フォント・サイズ・色・縁取り・不透明度・位置・間隔・整列・表示範囲・動きの強さを個別に保存し、名前付きプリセットも作成できます。

| テンプレート | ひとこと |
|---|---|
| クラシックオーバーレイ | 履歴行・ピンイン・発音ヒント対応の全体表示 |
| 星砂の流光 / 屈折の階段 / 潮汐の心景 | 単行フォーカスの 3 つの雰囲気 |
| ネオン KTV | 固定 2 行のカラオケ表示、間奏・エンディング文言をカスタム可 |
| 縦書き句流 | 左右に縦列が交錯、歌った行は残像を残す |
| ペーパーストリップ | 紙帯が展開してから 1 文字ずつ埋める（横／縦） |
| ミラー | 左に実体、右に中空の鏡像、中央は人物用に確保 |
| タイプライター | メッセージアプリ風タイピング、長間奏にスタンプ |
| ライトボード | LED ドットマトリクス、歌った点は点灯、他は消灯 |
| 風が文字を結ぶ | 風に散った粒子が歌っている行へ集まる。字幕サイズ、縦組みや左右振り分けが可能 |
| 露の合流 | 言葉がしずくになって落ち、集まって一行になる |
| ビートブロック | 言葉が拍に乗ってぶつかり、ひとつの塊に組み上がる |
| 文字PV | 日本の文字PV風に、セクションごとにレイアウトと動きを自動で組み立てる。既定では配信者を避けて端に配置（試験的。演出エンジン [JIZURA](https://github.com/852wa/JIZURA)、MIT） |

- 透明背景の Browser Source、設定変更を即時同期。
- 単語ハイライト、行切り替え、間奏カウントダウン、時計同期。
- 緊急非表示は Elitesand Pro の要素だけを隠し、シーン全体を黒く覆いません。
- ローカルフォントを直接読み込み（`.ttc` コレクション対応）。
- プロンプター歌詞にふりがなを付与可能。
- クイックテンプレート：5～20 スロット、ライブページでワンクリックまたは Ctrl+Alt+数字で切り替え。曲ごとのテンプレートを記憶することもできます。
- 歌唱ビューは最前面表示、対訳表示、配信者だけが見られる曲メモ（曲全体と行ごと）に対応。
- 文字PV に「任意パーツ」を追加：高負荷・広範囲・ホラーの 3 つのスイッチ（既定オフ）。使うかどうかはご自身で判断できます。
- レイアウトモード：プレビューで歌詞やセットリストを直接ドラッグ・サイズ変更でき、OBS も追従します。元に戻すも可能。テンプレート選択時はアニメーションでプレビューできます。
- 作者の署名付きカスタム歌詞テンプレート（`.estemplate`）を取り込めます。テンプレートには日中韓フォント一式、静止 SVG、無音 WebM の短いアニメーションを含められます。
- オーディオビジュアライザー：「歌詞の背景」ソースに曲に合わせて動くビジュアライザーを描き、キャラクターの後ろに置けます。3 スタイル。
- 文字PV に華やかさ（控えめ／華やか／全開）、間奏表示の選択、聲嶼オリジナルパーツ、濃厚ホラーと点滅系エフェクトのスイッチを追加。キャラクターの下に置く「歌詞後景」ソースも追加できます。
- 文字PV の配置：両側／中央／下半分（下半分は顔の枠だけを避けます）。後景レイヤーは「背後の大きな文字」か「中央PV」（キャラクターの後ろに中央構図の文字PV を丸ごと描画、間奏表示は別設定可）を選べ、Spout で後景も 2 つ目の Sender として出力できます。
- OBS に接続すると、プレビューの下に配信中のシーンが表示されます。設定はタブ分けと検索に対応。

#### セットリスト

- 歌った曲／再生中／次の曲がひと目で分かる。
- セッションを自動記録し、YouTube チャプターとして出力。
- 十数種類のレイアウト（定番情報、発車看板、手帳ページ、フィルムストリップ、ナイトネオン…）が OBS Browser Source のサイズに合わせて自動整形。
- 長い曲名・アーティスト名にも領域を確保。
- セッションの作成・保存・切り替え。
- ミニマルセットリスト：歌唱中の曲を大きく表示し、歌い終えた曲を下部のティッカーで流します。外観は 4 種類、常時の小さなアニメーションと再生に合わせて動く波形付き。
- 単曲ボード：歌唱中の曲だけを表示し、歌っていない間は自分で決めた待機文字を表示。外観は 10 種類。
- すべてのセットリスト型で、再生していないときに待機テキストを出せます。
- セットリストに再生中の曲のキーを表示できます（初期値はオフ）。
- 16 種類の通常セットリストすべてで「全体一覧／単曲」表示と曲切り替えアニメーションに対応。セットリスト選択に静的サムネイルを追加し、歌詞・セットリストのテンプレート一覧は常時展開して開閉状態を記憶します。

#### Twitch リクエスト

- Device Code Flow ログイン（Client Secret 不要）。
- Twitch の実際の配信開始時刻からセッションを自動生成。
- チャットコマンドと YouTube リンク解析。リクエストは承認待ちに入り、確認後にダウンロード。
- チャットで曲名だけでリクエストでき（`!點歌 曲名`）、公式音源を自動で探します。`!調性` で今の曲のキーを確認できます。
- チャンネルポイントによるリクエスト（必須入力・完了・拒否・タイムアウト・自動返金）。
- 上限、曲の長さ、重複範囲、視聴者枠、公平セッション。
- 視聴者は自分で照会・キャンセル可能、モデレーターはチャットから管理。
- 成功／失敗／待機／拒否の返信をカスタム。
- 再接続、リクエスト永続化、アプリ再起動後の復元。

#### 視聴者演出

- 上部の「視聴者演出」で、再生中・待機中の演出や履歴を確認できます。受信元、通知、目標、イベント、テンプレートもここで設定します。投げ銭は NekoLive から取得するか、手動で入力できます。
- YouTube のメンバーシップ、メンバーシップ ギフト、Super Chat、Super Stickers の通知を、わんコメ（OneComme）、Streamer.bot、StreamElements 経由で受け取れます。わんコメを導入済みなら、プラグインはワンクリックで追加できます。公開配信には自分の YouTube Data API キーでも接続できます。
- 公開リクエストの承認時にはがきを選ぶと、曲の再生開始時に OBS に視聴者のメッセージが表示されます。はがきとレイドのお礼にはそれぞれ5種類のデザインがあり、表示位置も個別に設定できます。
- サブスク、ギフト、レイドの全画面演出は段階ごとにしきい値や有効・無効を設定できます。キャラクターやマスコットの差し替え、歌唱中の保留、演出中の BGM 音量調整にも対応。手元でプレビューした後、必要に応じて OBS にテスト送信できます。
- 通知は白紙のキャンバスから作ることも、公式サンプルをアレンジすることもできます。レイドの演出をフォロー通知に使うなら、コピーを変換して名前や人数の項目を割り当て、タイムラインで動きと効果音を調整します。作品は `.esalert` 形式で書き出せます。
- Twitch のフォロー、ビッツ、ハイプトレインごとに演出を設定できます。目標を達成したときにアニメーションを流すこともできます。イベントによっては再認証が必要です。

#### Live Stage・ボーカルミックス・歌唱コレクション

- Live Stage には VTube Studio のアバターで使える3Dステージが15種類あります。音楽に合わせて照明や歌詞が変わり、曲のフレーズに合わせてカメラが切り替わります。プロモードでは曲全体をキューに変換してカットごとに調整できます。OBS に直接出力し、自分のシーンとアニメーション付きで切り替えられます。
- 「マイステージ」で手元の GLB シーンを読み込み、縮尺、立ち位置、照明を調整して切り替え前にプレビューできます。VTube Studio の映像が途切れたらステージだけを映し、映像が安定したら自動または手動で元に戻せます。
- Windows では Warudo の複数の Spout2 映像を、正面・左前・右前・背面のカメラに割り当てられます。映像が1つでも立ち位置は動かせますが、映る角度は変わりません。滑らかに回り込むには、カメラに合わせて送信側も角度を変える必要があります。
- ボーカルミックス：マイクの音にエフェクトをかけて OBS へ送れます。12 種類の音色を内蔵し、細かい調整も可能。トークと歌に別の音色を割り当て、自動切替をオンにすると曲に合わせて切り替わります。5 秒録音すれば、配信の音を変えずに聴き比べられます。OBS プラグインが必要です（Windows のみ）。 初回設定は 4 ステップ。「クイック」で音色や音程補正を試聴できます。複数の OBS シーンにまとめて追加でき、未設定のシーンに切り替えると通知します。
- リアルタイム音程補正：オフ・弱め・強め。曲のメロディーに合わせて配信に送る歌声だけを補正し、ヘッドホンは元の音のまま、伴奏のタイミングも自動でそろいます。先に曲のメロディーを作成してください（Windows のみ）。
- 声に 3 度上または 3 度下のハモリを重ねられます。サビと判定された区間だけに入れることもできます。
- 歌唱コレクション：マイクで 1 曲歌い切って採点されるとカードパックを開封。絵柄は自分のイラストに変更できます。視聴者に配ってアルバムに集めてもらい、チャットやチャンネルポイントで配信に表示してもらえます。 カードを配信に表示するチャットコマンドは変更できます。視聴者はスマホのアルバムからコマンドとカードの表示コードをコピーできます。

#### AI ボーカル分離（試験的・既定オフ）

- オフラインで伴奏のみ／ボーカルのみに分離（初回にモデルをダウンロード）。
- NVIDIA GPU は GPU 推論、それ以外は WebGPU エンジン、いずれも不可なら CPU にフォールバック（遅いが正直に表示）。
- ホームの「AI 伴奏」タブでセットリスト全体を一括処理。
- デュアル音声：伴奏を OBS、ボーカルを自分のモニターへ（逆も可）。
- 自動タイミング合わせ：分離したボーカルを歌詞と照合し、曲全体のずれをワンクリックで算出。インポート後に自動実行も可能。
- 精密タイミング合わせ（中国語の曲）：歌詞の内容を聞き取って曲全体のずれを判定し、バージョン違いの行も 1 行ずつ補正します。AI 伴奏コンポーネントと一緒にインストールされ、分離をインストール済みの場合は初めて中国語の曲を合わせるときにバックグラウンドで追加されます。
- 練習（ベータ版）：原曲ボーカルの音程を解析し、歌いながら自分の音程と 1 行ごとの評価を確認できます。キー変更、A–B ループ、次のパートへ移動、ゆるめ／厳しめの採点モードに対応。歌い終わると練習すべき行と前回・ベストとの比較を表示し、視聴者のリクエスト挑戦も受け付けられます（初期設定はオフ）。OBS 用の練習オーバーレイ `/practice-overlay` 付きで、ライブラリから練習トラックをまとめて作成できます。
- AI コンポーネントの保存場所：C ドライブ以外にインストールした場合、AI コンポーネントも同じドライブにダウンロードされます。設定 › コンポーネントと更新で場所の確認、別ドライブへの移動、削除ができます。
- AI コンポーネントはバックグラウンドでインストールでき、その間もアプリを使えます。

> 試験的機能です。本番配信の直前に初めて有効化しないでください。

#### 操作・安全・データ

- スマホリモコン：再生、曲送り、シーク、キー、歌詞ソース、テンプレート、プリセット。
- Stream Deck HTTP API：`/api/deck/:action`。
- 任意の PIN 保護（同一 LAN の誤操作対策、OBS 表示ソースは対象外）。
- 読み取り専用／読み書きの権限とリクエストサイズ制限。
- Windows 版では Twitch などの接続情報を Windows 標準の暗号化で保存します。
- 状態のバージョン管理、破損バックアップ、復旧、移行、ロールバック。
- 機種変更向けローカルバックアップと起動前復元：認証情報やパスワードを除いた `.zip` バックアップを設定画面から書き出し、次回起動前に安全に復元できます（失敗時は自動ロールバック）。
- メディアはインストール先の隣の「Elitesand Pro Media」フォルダーに保存。アンインストールは既定でデータを保持し、完全削除も選べます。
- 詳細ログ、エラー案内、yt-dlp／FFmpeg のヘルスチェック。

#### 多言語 UI

繁体字中国語・英語・日本語・韓国語・簡体字中国語・スペイン語。主要操作、Twitch 状態、エラー、ライセンス手続き、数値の表示に対応しています。未翻訳の項目は繁体字中国語で表示されます。

### インストール

[GitHub Releases](../../releases/latest) から Windows Installer をダウンロードし、Elitesand Pro を終了してからセットアップを実行します。インストールは per-user で、管理者権限は不要です。

現在の配布物は**コード署名されていない**ため、初回起動時に Windows SmartScreen の警告が表示されます：

1. 「**詳細情報**」をクリック
2. 「**実行**」をクリック

配布元は公式 GitHub Releases のみ。同梱の `.sha256` を照合してください：

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

### OBS 設定

1. Elitesand Pro で「歌詞 URL」または「セットリスト URL」をコピー。
2. OBS に「ブラウザ」ソースを追加。
3. URL を貼り付け、サイズを設定（歌詞はキャンバスと同じ、例：1920×1080）。
4. 変更は即時同期。表示が古い場合はソースを右クリックしてキャッシュを更新。

| URL | 用途 |
|---|---|
| `/` | デスクトップ操作画面（スマホのブラウザは `/controller` に転送） |
| `/controller` | スマホリモコン |
| `/display` | 動く歌詞オーバーレイ |
| `/setlist` | セットリストオーバーレイ |
| `/audience-overlay` | 視聴者演出専用の OBS ソース |

### アップデート

Elitesand Pro は**起動時にアップデートを確認**し、「接続とシステム → アップデートを確認」から手動でも確認できます。互換がある場合はアプリ内で差分アップデートを適用（ダウンロードとインストールの進行状況を表示）、互換が無い場合は GitHub Releases の完全版 Installer へ案内します。完全版を実行する前に Elitesand Pro を終了してください。

アップデート後に初めてパネルを開くと、そのバージョンの新機能が一覧表示され、ワンクリックで各設定へ移動できます。ヘルプ画面からいつでも見直せます。

**アップグレードしても曲ライブラリ・歌詞の編集・設定は保持されます。** ただしアップグレード前に重要なデータをバックアップすることをおすすめします。

### プライバシー

Elitesand Pro はローカル優先です。既定でオン・設定でオフにできる匿名の貢献が 2 つあります：**コミュニティ歌詞オフセット共有**（他の人の対時作業を減らす）と**日次使用量集計**。いずれもセットリスト・メディア・個人識別情報を含まず、[EULA](EULA.txt) に明記されています。その他のアップロードは明示的なオプトインが必要です。

EULA 2.7.0 に伴い、演出の保存、テスト以外の YouTube ライブ通知の受信、歌唱時のハモリの使用、曲の再生中のカスタムステージの使用を匿名利用統計に追加します。各項目はその日の有無だけを記録し、内容や素材は含みません。「設定」で「匿名利用統計を許可」をオフにできます。

不具合報告には画像を 3 枚まで添付できます。個人情報を隠し、プレビューを確認してから画像の送信に同意してください。非公開の保存先で 30 日後に期限が切れるのは添付画像のみです。

練習で使うマイク音声は、お使いの PC 上でリアルタイムに音程を解析するだけで、録音もアップロードもしません。

### ライセンス

Elitesand Pro はオープンソースで、**[Mozilla Public License 2.0](LICENSE)** に従います（個別に表示のあるファイルを除き、本 repo の全ファイルが対象）。

- 個人・商用の配信／公演で**無料**。
- 自由に使用・改変・再配布でき、商用製品やホスティングサービスへの利用も可能。
- 条件：**改変した MPL ファイルは MPL のもとでソースコード形式を提供**し、ライセンスと著作権表示を保持すること。MPL はファイル単位の copyleft で、自分で追加したファイルには波及しません。
- MPL-2.0 にネットワーク copyleft はありません。オンラインサービス化してもサーバーコードの公開は強制されません。

Copyright (c) 2026 Elitesand Pro。[EULA](EULA.txt) は利用リスク・第三者サービス・データの取り扱いを別途定めており、本ライセンスと併存します。

サードパーティコンポーネント（SoundTouch などの LGPL を含む）は各自のライセンスに従います — [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) を参照。**楽曲・歌詞・カバー等の権利は本ライセンスの対象外です**——取り込み・ダウンロード・配信する内容の責任はあなたにあります。

---

## 한국어

### 개요

Elitesand Pro는 곡 가져오기, 가사 검색과 동기화 재생, OBS 동적 가사, 라이브 세트리스트, Twitch 신청곡, 시청자 연출, Live Stage를 한곳에서 이용할 수 있는 Windows용 노래 방송 앱입니다.

모든 처리는 내 PC에서 이루어지며, OBS는 Browser Source로 투명한 가사·세트리스트를 불러옵니다. 데스크톱 콘솔·휴대폰 리모컨·OBS 소스는 실시간으로 동기화되어, 설정 하나만 바꿔도 셋이 동시에 갱신됩니다(URL 재입력 불필요).

### 빠른 시작

1. [GitHub Releases](../../releases/latest)에서 Windows Installer를 내려받고, 이전 버전을 종료한 뒤 설치합니다.
2. 앱을 실행하고 약관에 동의하면 오디오 도구를 자동 확인합니다. FFmpeg／ffprobe가 없으면 “다운로드 및 설치”를 누르세요. 나중에 준비할 수도 있으며, YouTube 곡을 가져올 때 다시 안내하고 설치 후 가져오기를 계속합니다.
3. YouTube 링크나 재생목록을 붙여넣거나 로컬 음원을 끌어다 놓고, 제목·아티스트·가사 소스를 확인합니다.
4. 가사 템플릿을 고르고 글꼴·색상·위치·모션·프리셋을 조정합니다.
5. **가사 URL**과 **세트리스트 URL**을 각각 별도의 OBS Browser Source에 추가합니다.
6. 시청자 신청곡이 필요하면 Twitch를 연결하고 채팅 명령 또는 채널 포인트 보상과 제한을 설정합니다.
7. 방송 중에는 데스크톱, 휴대폰, Stream Deck으로 재생·넘기기·타이밍·긴급 숨김을 제어합니다.
8. 방송 후 세션을 저장하고 세트리스트와 YouTube 챕터를 내보냅니다.

> 첫 방송 전에 테스트 세션에서 곡 하나를 가져오기 → 가사 동기화 → OBS 표시 → Twitch 신청곡까지 처음부터 끝까지 돌려 보세요.

### 기능

#### 가져오기와 재생

- YouTube 단일 영상·재생목록의 음원, 메타데이터, 커버, 가사 자동 가져오기.
- 앱 내 YouTube 검색: YouTube Music 곡을 우선 표시하고 곡명부터 보여 준 뒤 나머지 정보를 추가합니다. 다른 YouTube 버전도 확인할 수 있습니다. 검색은 최대 30초이며, 시간 초과 시에도 찾은 결과를 유지하고 더 불러올 수 있습니다.
- AI 반주를 만들 때 남은 GPU 메모리에 맞춰 분리 작업량을 조절해 방송 중 부담을 줄입니다.
- 로컬 음원 끌어다 놓기: MP3, FLAC, WAV, M4A, OGG.
- 가져오기 전 길이·유형·중복 검사.
- 다운로드 대기열, 배치 작업, 취소, 재시도, 작업 상태 관리.
- 곡별 ±12 반음 키, 0.5×–1.5× 속도, 타이밍 저장(SoundTouch/WSOLA).
- 키 변경 옆에 곡의 키를 표시합니다. 한 번에 남성 키·여성 키로, 또는 연습 기록을 바탕으로 "나에게 맞는 키"로 옮길 수 있습니다.
- 플레이어 모드: 노래하지 않을 때 음악 플레이어로 사용합니다. YouTube/YouTube Music을 검색하거나 재생목록을 붙여넣어 재생하고, OBS 가사는 그대로 나옵니다. YouTube Music에 로그인해 내 재생목록을 재생하고 신청곡도 받을 수 있습니다.
- 재생목록 정렬, 곡 정보 편집, 목록 가져오기/내보내기.
- 미디어 라이브러리가 사용 곡, 재생 횟수, 가사, 타이밍, 재생 설정을 기억.
- 컬렉션: 곡이 많아져도 자주 쓰는 곡을 그룹으로 저장. 한 곡을 여러 컬렉션에 넣을 수 있고, 모바일 리모컨에서도 바로 불러올 수 있음.
- 선택형 라우드니스 정규화(두 재생 체인 동시 처리).
- 곡별 음량 기억: 재생 중 음량을 바꾼 곡은 다음에도 같은 음량으로 재생, 바꾸지 않은 곡은 기본 음량.
- 아웃트로 정지 시 자동 종료: 마지막 가사 이후 일시정지한 채 설정한 시간(끄기 또는 3~30초, 기본 8초)이 지나면 다 부른 것으로 보고 OBS 가사와 세트리스트의 재생 중 표시를 지웁니다.
- 곡 라이브러리에서 곡명/가수명을 바로 수정. 직접 고른 가사와 다른 곡일 수 있는 가사는 표시되며, 문장 동기화 가사를 단어 동기화로 일괄 업그레이드할 수 있습니다.
- 없어진 오디오 자동 복구: YouTube에서 가져온 곡의 오디오가 없어지면 재생할 때 원래 주소에서 다시 내려받고, 가사와 설정은 그대로 유지됩니다. 직접 가져온 파일은 다시 선택하거나 끌어다 놓으면 됩니다.

#### 가사

- 다중 소스 병렬 검색: BetterLyrics, Apple Music, Kugou, QQ Music, LRCLIB, NetEase, lrc.red 등. 자동 선택·수동 선택 지원.
- 단어 동기화, 문장 동기화, LRC, KRC, TTML, SRT, WebVTT, 일반 텍스트. 쿠거우(Kugou) .krc와 단어 단위 LRC를 업로드하거나 붙여 넣어도 단어별 타이밍 유지.
- 단어 동기화 예비 소스 확대: QQ Music과 NetEase는 단어 동기화 버전을 가져오고, AMLL 커뮤니티 단어 동기화 라이브러리도 추가. 2개 언어 가사의 번역은 따로 저장해 원문 줄을 덮어쓰지 않습니다.
- 가사 타임라인 편집: 오타 수정, 줄 추가·삭제, 글자별 타이밍 조정(들으며 탭하기 가능), "첫 줄 맞추기"로 전체 이동.
- 합창 파트 분석(KTV 색상에 반영).
- 가사 소스별 타이밍 기억.
- 일본어·한국어 로마자, 중국어 병음, 일부 발음 힌트. 한국어는 실제 발음(연음, 비음화 등)대로 표기.
- 간체→번체 표시 변환(병음·원본 타이밍 보존).
- 소스의 제작 크레딧, 스튜디오명, 버전 표기, 뒤바뀐 제목 자동 정리.

#### OBS 동적 가사

14가지 템플릿. 글꼴·크기·색상·외곽선·불투명도·위치·간격·정렬·표시 범위·모션 강도를 개별 저장하고 이름 있는 프리셋도 만들 수 있습니다.

| 템플릿 | 한 줄 |
|---|---|
| 클래식 오버레이 | 기록 줄·병음·발음 힌트 지원 전체 표시 |
| 스타더스트 펄스 / 굴절 계단 / 조수 심상 | 한 줄 집중형 세 가지 분위기 |
| 네온 KTV | 고정 2줄 노래방 화면, 간주·엔딩 문구 커스텀 |
| 세로쓰기 문장 흐름 | 좌우 세로 열이 교차, 부른 줄은 잔상 |
| 페이퍼 스트립 | 종이 띠가 펼쳐진 뒤 한 글자씩 채움(가로/세로) |
| 미러 | 왼쪽은 실체, 오른쪽은 속 빈 거울상, 가운데는 인물용 |
| 타자기 | 메신저 스타일 타이핑, 긴 간주에 스티커 |
| 라이트보드 | LED 도트 매트릭스, 부른 점은 켜지고 나머지는 꺼짐 |
| 바람 입자 글자 | 바람에 흩어진 입자가 부르는 줄로 모임; 자막 크기, 세로쓰기 또는 좌우 분산 |
| 이슬의 합류 | 낱말이 물방울이 되어 떨어지고 모여 한 줄이 됨 |
| 비트 블록 | 낱말이 박자에 맞춰 부딪혀 하나의 덩어리로 맞물림 |
| 텍스트 PV | 일본식 가사 PV처럼 섹션마다 배치와 움직임을 자동으로 구성. 기본 위치는 방송인을 피한 옆쪽(실험적, 연출 엔진 [JIZURA](https://github.com/852wa/JIZURA), MIT) |

- 투명 배경 Browser Source, 설정 변경 즉시 동기화.
- 단어 하이라이트, 줄 전환, 간주 카운트다운, 시계 동기화.
- 긴급 숨김은 Elitesand Pro 요소만 숨기며 장면 전체를 가리지 않습니다.
- 로컬 글꼴 파일 직접 로드(`.ttc` 컬렉션 지원).
- 프롬프터 가사에 후리가나 표시 가능.
- 빠른 템플릿: 5~20개 슬롯, 라이브 페이지에서 한 번 클릭 또는 Ctrl+Alt+숫자로 전환. 곡마다 템플릿을 기억하게 할 수도 있습니다.
- 따라 부르기 화면은 항상 위에 표시, 번역 표시, 방송인만 보는 곡 메모(곡 전체와 줄별)를 지원합니다.
- 문자 PV에 「선택 부품」 추가: 고부하·넓은 면적·호러 스위치 3개(기본 꺼짐). 사용 여부는 직접 판단할 수 있습니다.
- 레이아웃 모드: 미리보기에서 가사와 세트리스트를 직접 끌어 옮기고 크기를 바꾸면 OBS도 따라 움직이며, 실행 취소도 됩니다. 템플릿을 고를 때 움직이는 미리보기를 볼 수 있습니다.
- 제작자 서명이 있는 커스텀 가사 템플릿(`.estemplate`)을 가져올 수 있습니다. 템플릿에 한중일 폰트 전체, 정적 SVG, 소리 없는 WebM 짧은 애니메이션을 넣을 수 있습니다.
- 오디오 비주얼라이저: "가사 뒷배경" 소스에 곡에 맞춰 움직이는 비주얼라이저를 그려 캐릭터 뒤에 둡니다. 스타일 3종.
- 텍스트 PV에 화려함 단계(절제／화려／전부), 간주 화면 옵션, 성서 오리지널 파츠, 진한 호러와 깜빡임 효과 스위치를 추가했습니다. 캐릭터 아래에 두는 "가사 후경" 소스도 추가할 수 있습니다.
- 텍스트 PV 배치: 양쪽／가운데／아래쪽(아래쪽은 얼굴 틀만 피함). 후경 레이어는 "뒤쪽 큰 글자" 또는 "가운데 PV"(캐릭터 뒤에 가운데 구도의 텍스트 PV 전체, 간주 화면은 따로 설정 가능)를 고를 수 있고, Spout로 후경도 두 번째 Sender로 출력할 수 있습니다.
- OBS에 연결하면 미리보기 아래에 방송 중인 장면이 보입니다. 설정은 탭으로 나뉘고 검색할 수 있습니다.

#### 라이브 세트리스트

- 부른 곡 / 재생 중 / 다음 곡을 한눈에.
- 세션 자동 기록, YouTube 챕터로 내보내기.
- 십여 가지 레이아웃(클래식 정보, 출발 안내판, 다이어리 페이지, 필름 스트립, 나이트 네온…)이 OBS Browser Source 크기에 맞춰 자동 배치.
- 긴 제목·아티스트명에도 공간 확보.
- 세션 생성·저장·전환.
- 미니멀 세트리스트: 지금 부르는 곡을 크게, 부른 곡은 아래 티커로 표시. 외관 4종, 상시 작은 애니메이션과 재생에 맞춰 움직이는 파형 포함.
- 단일 곡 보드: 지금 부르는 곡만 표시하고, 부르지 않을 때는 직접 정한 대기 문구를 표시. 외관 10종.
- 모든 세트리스트 레이아웃에서 재생하지 않을 때 대기 문구를 띄울 수 있습니다.
- 세트리스트에 재생 중인 곡의 키를 표시할 수 있습니다(기본값 끔).
- 일반 세트리스트 16종 모두에서 ‘전체 목록 / 단일 곡’ 모드와 곡 전환 애니메이션을 지원하며, 세트리스트 선택기에 정적 미리보기 썸네일을 추가했습니다. 가사·세트리스트 템플릿 목록은 펼쳐진 상태를 유지하고 접힘 상태를 기억합니다.

#### Twitch 신청곡

- Device Code Flow 로그인(Client Secret 불필요).
- Twitch 실제 방송 시작 시각으로 세션 자동 생성.
- 채팅 명령과 YouTube 링크 파싱. 신청은 승인 대기로 들어가고 확인 후 다운로드.
- 채팅에서 곡 제목만으로 신청할 수 있고(`!點歌 곡 제목`), 공식 음원을 자동으로 찾습니다. `!調性`으로 지금 곡의 키를 확인할 수 있습니다.
- 채널 포인트 신청곡(필수 입력, 완료, 거절, 시간 초과, 자동 환불).
- 상한, 곡 길이, 중복 범위, 시청자 한도, 공정 세션.
- 시청자는 직접 조회·취소, 모더레이터는 채팅에서 관리.
- 성공/실패/대기/거절 응답 커스텀.
- 재연결, 신청 영속화, 앱 재시작 후 복구.

#### 시청자 연출

- 상단의 **시청자 연출**에서 재생 중인 연출과 대기열, 최근 기록을 확인하세요. 수신처, 알림, 목표, 이벤트, 템플릿도 여기서 관리합니다. 후원 내역은 NekoLive에서 가져오거나 직접 입력할 수 있습니다.
- OneComme, Streamer.bot, StreamElements로 YouTube 멤버십, 멤버십 선물, Super Chat, Super Sticker 알림을 받을 수 있습니다. OneComme을 사용 중이라면 클릭 한 번으로 플러그인을 설치하세요. 공개 라이브 방송은 본인의 YouTube Data API 키로도 연결할 수 있습니다.
- 공개 신청곡을 승인할 때 엽서를 선택하면 곡이 시작될 때 시청자 메시지가 OBS에 표시됩니다. 신청곡 엽서와 레이드 감사 인사는 각각 다섯 가지 디자인이 있으며 위치를 따로 지정할 수 있습니다.
- 구독, 구독 선물, 레이드마다 단계별로 기준과 전체 화면 연출을 설정할 수 있습니다. 캐릭터와 마스코트를 바꾸거나 노래하는 동안 알림을 대기시키고 연출 중에 배경음악을 줄일 수도 있습니다. 내 화면에서 먼저 확인하고 필요할 때만 OBS로 테스트하세요.
- 빈 캔버스에서 알림을 만들거나 기본 예시를 편집해 보세요. 레이드 애니메이션을 팔로우 알림으로 쓰려면 복사본의 알림 유형을 바꾸고 이름과 인원수 항목을 연결하세요. 타임라인에서 움직임과 효과음을 맞춘 뒤 작품을 `.esalert` 파일로 내보낼 수 있습니다.
- Twitch 팔로우, 비트, 하이프 트레인마다 다른 연출을 지정하거나 목표를 달성했을 때 애니메이션을 재생할 수 있습니다. 일부 이벤트는 Twitch 계정을 다시 인증해야 합니다.

#### Live Stage·보컬 믹싱·노래 컬렉션 카드

- Live Stage에는 VTube Studio 아바타를 위한 3D 무대가 15개 있습니다. 음악에 맞춰 조명과 가사가 바뀌고 노래의 프레이즈에 따라 카메라가 전환됩니다. 프로 모드에서는 곡 전체를 큐로 변환해 장면별로 조정할 수 있습니다. 화면을 OBS로 보내고 내 장면과 무대 사이에 전환 효과를 넣을 수 있습니다.
- ‘내 무대’에서 로컬 GLB 장면을 불러와 크기와 아바타 위치, 조명을 조정하고 전환 전에 미리 보세요. VTube Studio 영상이 끊기면 빈 무대를 비추고, 신호가 안정되면 자동이나 수동으로 복귀할 수 있어요.
- Windows에서는 Warudo의 Spout2 영상을 여러 개 연결해 정면, 왼쪽 앞, 오른쪽 앞, 뒷모습을 전환할 수 있어요. 영상이 하나여도 위치는 옮길 수 있지만 보이는 각도는 그대로예요. 카메라가 부드럽게 한 바퀴 돌려면 송출 쪽에서도 각도에 맞춰 영상을 보내야 해요.
- 보컬 믹싱: 마이크 소리에 효과를 입혀 OBS로 보냅니다. 기본 음색 12가지를 세밀하게 조정할 수 있고, 토크와 노래에 다른 음색을 지정하고 자동 전환을 켜면 곡에 맞춰 바뀝니다. 5초만 녹음하면 방송 소리를 바꾸지 않고 비교할 수 있습니다. OBS 플러그인이 필요하며 Windows 전용입니다. 첫 설정은 네 단계로 진행합니다. ‘빠른 설정’에서 음색과 음정 보정을 미리 들어 보세요. 여러 OBS 장면에 한 번에 추가할 수 있고, 믹스가 없는 장면으로 전환하면 알려 드립니다.
- 실시간 음정 보정: 끄기, 약하게, 강하게. 곡의 멜로디에 맞춰 시청자에게 보내는 노래만 보정하고, 헤드폰은 원음 그대로이며 반주 타이밍도 자동으로 맞춥니다. 먼저 곡의 멜로디를 만들어야 하며 Windows 전용입니다.
- 목소리에 3도 위 또는 아래 화음을 더할 수 있습니다. 후렴으로 감지된 구간에만 화음을 넣을 수도 있습니다.
- 노래 컬렉션 카드: 마이크로 한 곡을 끝까지 부르고 점수를 받으면 카드 팩을 엽니다. 카드 그림은 내 일러스트로 바꿀 수 있습니다. 시청자에게 나눠 준 카드는 앨범에 모이고, 채팅이나 채널 포인트로 방송에 띄울 수 있습니다. 방송에 카드를 띄우는 채팅 명령어를 직접 정할 수 있습니다. 시청자는 모바일 앨범에서 명령어와 카드 표시 코드를 복사할 수 있습니다.

#### AI 보컬 분리(실험적, 기본 꺼짐)

- 오프라인으로 반주 전용/보컬 전용 분리(최초 사용 시 모델 다운로드).
- NVIDIA GPU는 GPU 추론, 그 외에는 WebGPU 엔진, 둘 다 안 되면 CPU로 폴백(느리지만 정직하게 표시).
- 홈 "AI 반주" 탭에서 세트리스트 전체를 한 번에 처리.
- 듀얼 오디오: 반주는 OBS로, 보컬은 내 모니터로(반대도 가능).
- 자동 싱크: 분리된 보컬을 가사와 비교해 곡 전체의 시간 오차를 한 번에 계산합니다. 가져온 뒤 자동 실행도 가능합니다.
- 정밀 싱크(중국어 곡): 가사 내용을 듣고 곡 전체의 오차를 판단하며, 버전이 다른 줄은 한 줄씩 보정합니다. AI 반주 구성 요소와 함께 설치되며, 분리를 이미 설치했다면 중국어 곡을 처음 맞출 때 백그라운드에서 추가 설치됩니다.
- 연습(베타): 원곡 보컬의 음정을 분석해 부르면서 내 음정과 줄별 평가를 볼 수 있습니다. 키 변경, A–B 반복, 다음 구간 이동, 느슨함/엄격함 채점 모드를 지원합니다. 다 부르면 연습할 줄과 지난번·최고 기록 비교를 보여 주고, 시청자 신청곡 도전도 열 수 있습니다(기본 꺼짐). OBS 연습 오버레이 `/practice-overlay`를 제공하며 라이브러리에서 연습 트랙을 한꺼번에 만들 수 있습니다.
- AI 구성 요소 위치: C 드라이브가 아닌 곳에 설치했다면 AI 구성 요소도 같은 드라이브에 내려받습니다. 설정 › 구성 요소와 업데이트에서 위치 확인, 다른 드라이브로 이동, 제거가 가능합니다.
- AI 구성 요소를 백그라운드에서 설치할 수 있고, 설치 중에도 프로그램을 계속 쓸 수 있습니다.

> 실험적 기능입니다. 실제 방송 직전에 처음 켜지 마세요.

#### 제어·보안·데이터

- 휴대폰 리모컨: 재생, 넘기기, 탐색, 키, 가사 소스, 템플릿, 프리셋.
- Stream Deck HTTP API: `/api/deck/:action`.
- 선택형 PIN 보호(같은 LAN의 오조작 방지, OBS 표시 소스는 예외).
- 읽기 전용/읽기 쓰기 권한과 요청 크기 제한.
- Windows 버전은 Twitch 등의 연결 정보를 Windows 기본 암호화로 저장합니다.
- 상태 버전 관리, 손상 백업, 복구, 마이그레이션, 롤백.
- 기기 이전용 로컬 백업 및 시작 전 안전 복원: 로그인 자격 증명과 비밀번호를 제외한 `.zip` 백업을 설정에서 내보내고 다음 실행 전에 안전하게 복원합니다(실패 시 자동 롤백).
- 미디어는 설치 위치 옆 "Elitesand Pro Media" 폴더에 저장. 제거 시 기본적으로 데이터 유지, 완전 삭제도 선택 가능.
- 상세 로그, 오류 안내, yt-dlp/FFmpeg 상태 점검.

#### 다국어 UI

번체 중국어, 영어, 일본어, 한국어, 간체 중국어, 스페인어. 주요 조작, Twitch 상태, 오류 메시지, 라이선스 절차, 숫자 형식이 현지화되어 있으며 문자열이 없으면 번체 중국어로 폴백합니다.

### 설치

[GitHub Releases](../../releases/latest)에서 Windows Installer를 내려받고 Elitesand Pro를 종료한 뒤 설치 마법사를 실행합니다. 설치는 per-user이며 관리자 권한이 필요 없습니다.

현재 배포 파일은 **코드 서명이 없어** 첫 실행 시 Windows SmartScreen 경고가 표시됩니다:

1. **추가 정보** 클릭
2. **실행** 클릭

공식 GitHub Releases에서만 내려받고 동봉된 `.sha256`을 확인하세요:

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

### OBS 설정

1. Elitesand Pro에서 가사 URL 또는 세트리스트 URL을 복사합니다.
2. OBS에 **브라우저** 소스를 추가합니다.
3. URL을 붙여넣고 크기를 설정합니다(가사는 보통 캔버스와 동일, 예: 1920×1080).
4. 변경은 즉시 동기화됩니다. 화면이 오래된 경우 소스를 우클릭해 캐시를 새로 고칩니다.

| URL | 용도 |
|---|---|
| `/` | 데스크톱 제어판(모바일 브라우저는 `/controller`로 이동) |
| `/controller` | 휴대폰 리모컨 |
| `/display` | 동적 가사 오버레이 |
| `/setlist` | 라이브 세트리스트 오버레이 |
| `/audience-overlay` | 시청자 연출 전용 OBS 소스 |

### 업데이트

Elitesand Pro는 **시작할 때 업데이트를 확인**하며 "연결 및 시스템 → 업데이트 확인"에서 수동으로도 확인할 수 있습니다. 호환되면 앱 내에서 증분 업데이트를 적용하고(다운로드·설치 진행률 표시), 호환되지 않으면 GitHub Releases의 전체 Installer로 안내합니다. 전체 버전을 실행하기 전에 Elitesand Pro를 종료하세요.

업데이트 후 처음 패널을 열면 그 버전의 새 기능 목록이 표시되고, 클릭 한 번으로 각 설정 위치로 이동할 수 있습니다. 도움말 창에서 언제든 다시 볼 수 있습니다.

**업그레이드해도 곡 라이브러리, 가사 편집, 설정은 그대로 유지됩니다.** 다만 업그레이드 전에 중요한 데이터를 백업하는 것을 권장합니다.

### 개인정보

Elitesand Pro는 로컬 우선입니다. 기본으로 켜져 있고 설정에서 끌 수 있는 익명 기여가 두 가지 있습니다: **커뮤니티 가사 오프셋 공유**(다른 사람의 싱크 작업을 줄임)와 **일일 사용량 집계**. 둘 다 세트리스트, 미디어, 개인 식별 정보를 포함하지 않으며 [EULA](EULA.txt)에 명시되어 있습니다. 그 밖의 업로드는 명시적 옵트인이 필요합니다.

EULA 2.7.0에 따라 그날 연출을 저장했는지, 테스트가 아닌 YouTube 라이브 알림을 받았는지, 노래할 때 화음을 사용했는지, 곡 재생 중에 사용자 지정 무대를 사용했는지를 익명 통계에 추가합니다. 각 항목은 여부만 기록하며 콘텐츠나 자료는 포함하지 않습니다. 설정에서 ‘익명 사용 통계 허용’을 끌 수 있습니다.

문제를 신고할 때 이미지를 최대 3장까지 첨부할 수 있습니다. 개인정보를 가린 뒤 미리보기에서 확인하고 이미지 전송에 동의해 주세요. 비공개 저장소에 보관된 첨부 이미지만 30일 후 만료됩니다.

연습에 쓰는 마이크 소리는 내 PC에서 실시간으로 음정만 분석하며, 녹음하거나 업로드하지 않습니다.

### 라이선스

Elitesand Pro는 오픈소스이며 **[Mozilla Public License 2.0](LICENSE)**을 따릅니다(별도 표시가 있는 파일을 제외한 이 repo의 모든 파일).

- 개인 및 상업 방송·공연에 **무료**.
- 자유롭게 사용·수정·배포할 수 있으며, 상업 제품이나 호스팅 서비스에도 사용 가능.
- 조건: **수정한 MPL 파일은 MPL 하에 소스 코드 형태로 제공**하고 라이선스·저작권 고지를 유지해야 합니다. MPL은 파일 단위 copyleft이므로 직접 추가한 파일에는 전파되지 않습니다.
- MPL-2.0에는 네트워크 copyleft가 없습니다. 온라인 서비스로 운영해도 서버 코드 공개가 강제되지 않습니다.

Copyright (c) 2026 Elitesand Pro. [EULA](EULA.txt)는 사용 위험, third-party 서비스, 데이터 처리를 별도로 규정하며 본 라이선스와 함께 적용됩니다.

서드파티 구성 요소(SoundTouch 등 LGPL 포함)는 각자의 라이선스를 따릅니다 — [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) 참고. **곡, 가사, 커버 등 미디어 권리는 이 라이선스에 포함되지 않습니다** — 가져오고 다운로드하고 방송하는 콘텐츠는 본인 책임입니다.

---

## 简体中文

### 这是什么

Elitesand Pro 是 Windows 直播唱歌工具，集歌曲导入、歌词搜索与同步播放、OBS 动态歌词、直播歌单、Twitch 点歌、观众演出和 Live Stage 于一体。

程序在你自己的电脑上运行，OBS 通过 Browser Source 加载透明的歌词与歌单画面。桌面控制台、手机遥控器与 OBS 显示来源之间实时同步——改一个设置，三边同时更新，无需重新粘贴网址。

### 快速开始

1. 从 [GitHub Releases](../../releases/latest) 下载 Windows Installer，关闭旧版后运行安装。
2. 启动程序并同意条款后，程序会自动检查音频组件；如果缺少 FFmpeg／ffprobe，点击“下载并安装”即可补齐。也可稍后准备，首次 YouTube 导入时会再次引导，安装完成后接续导入。
3. 粘贴 YouTube 链接、播放列表或拖入本地音频，确认歌名、歌手与歌词来源。
4. 选一个歌词模板，调字体、颜色、位置、动画与预设。
5. 复制「歌词网址」与「歌单网址」，分别粘贴进两个 OBS Browser Source。
6. 需要观众点歌时连接 Twitch，设置聊天室指令或忠诚点数奖励与限制。
7. 直播中用桌面控制台、手机遥控器或 Stream Deck 控制播放、切歌、时间偏移与紧急隐藏。
8. 收播后保存场次、导出歌单，一键复制整场的 YouTube 章节时间戳。

> 第一次使用，建议先用测试场景把「一首歌」的导入 → 歌词同步 → OBS 显示 → Twitch 点歌整条流程走一遍，再上正式直播。

### 功能

#### 导入与播放

- YouTube 单曲与播放列表：自动下载音频、识别歌手／歌名、搜索歌词、抓封面。
- 程序内 YouTube 搜索：默认优先显示 YouTube Music 歌曲，先显示歌名、其他信息逐步补齐；可切换查看其他 YouTube 版本；每次最多搜索 30 秒，超时保留已找到的结果，也可继续加载更多。
- 制作 AI 伴奏时会根据可用显存调整分离工作量，减轻直播时的负担。
- 本地音频拖放导入：MP3、FLAC、WAV、M4A、OGG。
- 导入前检查时长、类型与重复项。
- 单一下载队列、批量作业、取消、重试与作业状态管理。
- 每首歌独立保存 ±12 半音变调、0.5×–1.5× 变速与时间偏移，内置 SoundTouch／WSOLA。
- 变调旁显示这首歌的调；一键移到男调、女调，或依练唱记录挑“适合我的调”。
- 播放模式：不唱歌时当播放器用，搜索 YouTube／YouTube Music 或粘贴歌单来播，OBS 歌词照常出现；可登录 YouTube Music 播自己的歌单，也能收观众点歌。
- 播放列表拖拽排序、歌曲信息编辑、列表导入／导出。
- 媒体库自动记住用过的歌曲、播放次数、歌词、对时与播放设置。
- 收藏歌单：媒体库破万首后把常用的歌分组保存，一首歌可以放进多个收藏歌单，手机遥控器也能直接加载整份。
- 可选「统一音量」：两条播放链一起做响度标准化。
- 记住每首歌的音量：某首歌调过音量，下次播放自动回到那个音量；没调过的歌用默认音量。
- 尾奏暂停自动收尾：最后一句唱完后按暂停，停满设定的秒数（关闭或 3～30 秒，默认 8 秒）就当作唱完，OBS 歌词清除、歌单不再显示正在播放。
- 歌曲库可直接修改歌名／歌手；手动选的歌词与疑似对错歌的歌词会标出来，逐句歌词可批量升级成逐字。
- 音频丢失自动补回：YouTube 导入的歌曲音频不见时，按播放会从原来的网址重新下载，歌词与设置都保留；自己导入的文件可以重新选择或拖进来补回。

#### 歌词

- 多来源并行搜索：BetterLyrics、Apple Music、酷狗、QQ音乐、LRCLIB、网易云、lrc.red 等，自动挑最佳、也可手选。
- 支持逐字、逐句、LRC、KRC、TTML、SRT、WebVTT 与纯文本；上传或粘贴酷狗 .krc 与逐字 LRC 也会保留逐字时间。
- 逐字歌词备援更多：QQ 音乐与网易云改抓逐字版，另加 AMLL 社区逐字歌词库；双语歌词的译文另外保存，不再盖掉原文。
- 歌词时间轴编辑器：改错字、加删行、调每个字的时间（可边听边敲），一键「对齐第一句」整体平移。
- 合唱声部解析，KTV 模板据此自动上色。
- 每个歌词来源各自记住时间偏移，换来源不用重新对时。
- 日文／韩文罗马音、中文拼音与部分谐音显示；韩文按实际读法（连音、鼻音化等）标音。
- 对时歌词自动简转繁，不破坏拼音与原始时间数据。
- 自动清洗来源里的制作名单、工作室名称、版本注记与错置标题。

#### OBS 动态歌词

十四种演出模板，各自独立保存字体／字级／颜色／描边／透明度、位置／间距／对齐／显示范围、动画强度与具名预设：

| 模板 | 一句话 |
|---|---|
| 经典叠层 | 完整歌词画面，支持历史行、拼音与谐音 |
| 星砂流光 / 折光阶梯 / 潮汐心景 | 单句聚焦的三种节奏与氛围 |
| 霓彩伴唱 | 固定双行伴唱画面，间奏与结尾可自定义字样 |
| 竖排句流 | 竖行两侧错落，唱过留残影，可选四相漂字进场 |
| 纸带逐字 | 纸带展开后逐字填入，横式或竖式 |
| 虚实镜书 | 左实心、右镜像空心，中央保留人物空间 |
| 对话气泡 | 消息对话风逐字打字，长间奏跳贴图 |
| 跑马灯牌 | LED 点阵灯牌，唱过的灯亮、没唱的暗 |
| 风息成字 | 粒子随风散开，再聚成正在唱的字；字幕尺度，可竖排或左右分散 |
| 露珠汇流 | 每个词是一颗水珠，落下来汇成一句 |
| 撞拍积木 | 每个词踩着拍子撞上来，咬合成一整块 |
| 文字PV | 日系文字 PV 风格，按段落自动编排版面与动作，默认在侧栏避开主播（实验性；演出引擎 [JIZURA](https://github.com/852wa/JIZURA)，MIT） |

- OBS 透明背景 Browser Source，改设置即时同步。
- 逐字扫光、逐句切换、间奏倒计时与时钟同步。
- 紧急隐藏只藏 Elitesand Pro 自己的元素，不会用黑幕盖掉整个直播画面。
- 本地字体可直接加载使用，支持 `.ttc` 集合字体。
- 提词机歌词可加日文假名注音。
- 快捷模板：5～20 个槽位，直播页一键切换或用 Ctrl+Alt+数字；可记住每首歌用哪个模板。
- 跟唱视图可置顶、可显示双语译文，并可写只有主播看得到的歌曲笔记（整首与逐句）。
- 文字PV 新增「自选部件」：高耗能、大面积、恐怖风三个开关（默认关），让你自己评估要不要用。
- 排版模式：在预览里直接拖动歌词、歌单并调整大小，OBS 会跟着动，拖错可以撤销；挑选模板时有动态预览。
- 可以导入作者签名过的自定义歌词模板（`.estemplate`），模板可带整套中文字体、静态 SVG 与无声 WebM 短动画。
- 音波背景：在“歌词后景”来源画跟着歌曲起伏的音波，放在角色后面，三种样式。
- 文字PV 新增华丽度（内敛／华丽／全开）、间奏画面选项、声屿原创部件、浓厚恐怖与闪烁类效果开关；可多开一个“歌词后景”来源放在角色下面。
- 文字PV 版位：两侧／置中／下半（下半只避开头脸框）。后景层可选“背后大字”或“置中PV”（角色后面画一份置中的完整文字PV，间奏画面可另外设置）；Spout 可同时输出后景，前后景各一个 Sender。
- 连上 OBS 时，预览下方看得到当前直播场景的实时画面；设置分成标签页并可搜索。

#### 直播歌单

- 已唱／正在唱／接下来，一目了然。
- 自动记录场次歌曲与时间戳，可复制成 YouTube 章节。
- 十余种版型（经典信息、发车看板、手账页、底片边条、夜间霓虹…），依 OBS Browser Source 尺寸自动排版。
- 长歌名与长歌手名自动分配空间，重要信息不被挤掉。
- 可创建、保存与切换不同直播场次。
- 极简歌单：大字显示正在唱、底部跑马灯列出已唱，四种外观，附常驻小动画与跟着播放状态动的音波。
- 单曲看板：只显示正在唱的歌，没在唱时显示自定义待机文字，十种外观。
- 每个歌单版型都能在没播歌时显示待机文字。
- 歌单可显示正在播那首的调（默认关闭）。
- 全部 16 款常规歌单版型均支持“完整列表／单曲”显示模式与切歌转场动画；歌单选择器新增静态预览缩略图，歌词与歌单模板列表保持展开并记住收起状态。

#### Twitch 点歌

- Device Code Flow 登录，不需要 Client Secret。
- 依 Twitch 实际开播时间自动创建场次。
- 聊天室指令与 YouTube 链接解析；点歌先进待确认区，主播确认后才下载，不直接污染正式歌单。
- 聊天室点歌可直接打歌名（`!點歌 稻香`），自动找正式音源；`!調性` 可查目前这首的调。
- 忠诚点数兑换点歌，含必填文字、完成、拒绝、超时与自动退款。
- 点歌上限、歌曲长度、重复范围、用户名额与公平工作阶段。
- 观众可自助查询与取消，管理员可通过聊天室管理。
- 自定义成功／失败／等待／拒绝回复。
- 断线重连、请求持久化、程序重启后恢复。

#### 观众演出

- 在顶部的“观众演出”中查看正在播放、排队中和最近的演出，管理来源、通知、目标、活动与模板。打赏记录可从 NekoLive 获取或手动输入。
- YouTube 会员、赠送会员、超级留言和超级贴图通知可通过 OneComme、Streamer.bot 或 StreamElements 接收。已安装 OneComme 的电脑可以一键安装插件。也可使用自己的 YouTube Data API 密钥连接公开直播。
- 批准公开点歌时可勾选“点歌明信片”，歌曲开始播放时就会在 OBS 显示观众留言。明信片和 Raid 感谢各有五种外观，可分别设置位置。
- 订阅、赠送订阅和 Raid 可分级设置门槛、开关与全屏演出，也可换成自己的角色与吉祥物。可设置演唱时先排队、演出时降低背景音乐音量，在本机预览后再决定是否发送到 OBS 试播。
- 从空白画布或官方示例开始设计通知。想把 Raid 动画改成关注提醒，可以先转换副本，重新指定昵称和人数，再用时间轴调整动作和音效。作品可导出为 `.esalert` 文件。
- 可为 Twitch 新关注、Bits 和热度列车分别设置动画，也可以累计进度，在达成目标时播放动画。部分事件需要重新授权。

#### Live Stage、人声混音与收藏卡

- Live Stage 内置 15 个 3D 舞台。将 VTube Studio 角色带上舞台，让灯光与歌词随音乐变化。自动导播根据乐句切换镜头，专业模式可将全曲转为 Cue，逐个调整镜头。画面可直接发送至 OBS，并通过转场动画切换到自己的场景。
- 在“我的舞台”中导入本地 GLB 场景，调整比例、角色站位和灯光，切换前可先预览。VTube Studio 画面中断时可切换到舞台空镜，信号稳定后可自动返回或手动确认。
- 在 Windows 上可使用 Warudo 的多路 Spout2 画面，按机位切换正面、左前、右前和背面。单路也能调整走位，但会保留来源视角。连续环绕需要来源同步提供相应角度的画面。
- 人声混音：麦克风在声屿里加效果再送进 OBS，内置 12 种音色并可细调；讲话和唱歌可各用一种，打开自动切换后会跟着歌曲换。录 5 秒就能反复比较音色，不影响直播。需要安装 OBS 插件，仅支持 Windows。 首次设置有四步引导，“快速”可试听音色与修音，还能一次把混音添加到多个 OBS 场景，切换到未添加的场景时会提醒。
- 实时修音：关闭、轻修或重修，跟着歌曲旋律修正送给观众的歌声，耳机仍是原声，伴奏自动对齐。歌曲要先建立旋律，仅支持 Windows。
- 可添加高三度或低三度和声，也可以只在识别出的副歌段落加入。
- 演唱收藏卡：用麦克风唱完整首并取得分数就能拆卡包，卡面可用自己的立绘；可把卡片发给观众收进卡册，观众用聊天室或频道点数在直播上秀卡。主播可以自定义直播秀卡的聊天指令。观众能从手机卡册复制指令和秀卡码。

#### AI 人声分离（实验性，默认关闭）

- 离线把歌曲分成纯伴奏与纯人声，第一次使用会下载模型。
- NVIDIA 显卡走 GPU 推理；非 NVIDIA 走 WebGPU 引擎；都不行时降级 CPU（较慢，但不会假装很快）。
- 首页「AI 伴奏」分页可一次把整份歌单做成纯伴奏。
- 双路音频：伴奏给 OBS、人声留给自己监听，或反过来。
- 自动对时：用分离出的人声比对歌词，一键算出整首的时间偏移；可设置导入后自动执行。
- 精准对时（中文歌）：听歌词内容判断整首偏移，并逐句校正版本不同的段落；跟 AI 伴奏组件一起安装，已装分离的人第一次对中文歌时会在后台补装。
- 练唱（测试版）：分析原唱音高，边唱边看自己的音准与逐句评等，支持升降 Key、A–B 循环与跳到下一段，评分有宽松／严格两种模式；唱完列出最需要练的句子、跟上次与最佳成绩比较，也能开放观众点歌挑战（默认关闭）。另有 OBS 练唱叠加层 `/practice-overlay`。歌曲库可以多选批量建立练唱音轨。
- AI 组件存放位置：Elitesand Pro 装在 C 盘以外时，AI 组件下载到同一块硬盘；设置 › 组件与更新可查看位置、移到其他硬盘或移除。
- AI 组件可在后台安装，安装中照常使用程序。

> 实验性功能，不建议在正式直播前才第一次启用。

#### 控制、安全与数据

- 手机遥控器：播放、切歌、进度、变调、歌词来源、模板与预设。
- Stream Deck HTTP API：`/api/deck/:action`。
- 可选 PIN 保护，避免同局域网设备误触；OBS 显示来源不受影响。
- 只读／可写权限与请求大小限制。
- Windows 版的 Twitch 等连接数据用 Windows 内置加密保存。
- 状态版本化、损坏自动备份、恢复、数据迁移与回滚。
- 换机本地备份与安全还原：在设置页一键导出不含登录凭据与密码的备份文件，并可在下次启动前自动还原（失败自动回滚）。
- 媒体文件存在安装位置旁的「Elitesand Pro Media」文件夹；卸载默认保留数据，另提供完整清除。
- 详细日志、错误提示、yt-dlp／FFmpeg 健康检查。

#### 多语言界面

繁体中文、English、日本語、한국어、简体中文、Español。桌面操作、Twitch 状态、错误消息、授权流程与数字格式皆已本地化，缺字符串时回退繁体中文。

### 安装

从 [GitHub Releases](../../releases/latest) 下载 Windows Installer，关闭 Elitesand Pro 后运行安装向导。安装为 per-user，不需要管理员权限。

安装包目前**未做商业代码签名**，Windows SmartScreen 首次运行会显示蓝色警告：

1. 点警告窗口的「**更多信息**」
2. 再点「**仍要运行**」

请只从官方 GitHub Releases 下载，并核对随附的 `.sha256`：

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

### OBS 设置

1. 在 Elitesand Pro 复制「歌词网址」或「歌单网址」。
2. OBS 新增「浏览器」来源。
3. 粘贴网址，设置尺寸（歌词建议用直播画布尺寸，例如 1920×1080）。
4. 设置改动即时同步；若 OBS 仍是旧画面，对来源右键「刷新缓存」。

| 网址 | 用途 |
|---|---|
| `/` | 桌面控制面板（手机浏览器会自动跳转 `/controller`） |
| `/controller` | 手机遥控器 |
| `/display` | OBS 动态歌词 |
| `/setlist` | OBS 直播歌单 |
| `/audience-overlay` | OBS 独立观众演出来源 |

### 更新

Elitesand Pro 会在**启动时检查更新**，也可在「连接与系统 → 检查更新」手动检查。兼容时可直接在程序内应用增量更新（会显示下载与安装进度）；不兼容时引导你到 GitHub Releases 下载完整 Installer。安装完整版前请关闭 Elitesand Pro。

更新后第一次打开面板会列出这版新增的功能，可以一键带你到设置位置；之后也能在说明窗口重看。

**升级会保留你的歌曲库、歌词修改与设置**；不过升级前仍建议先备份重要数据。

### 隐私

Elitesand Pro 以本地优先。两项默认开启、可在设置关闭的匿名反馈：**社区歌词偏移分享**（帮助其他人少对一次时）与**每日用量汇总**。两者皆不含歌单、媒体或个人识别数据，并在 [EULA](EULA.txt) 明列。其余任何上传都需要你明确开启。

根据 EULA 2.7.0，匿名统计新增四项，分别记录当天是否保存过演出作品、收到非测试的 YouTube 直播通知、演唱时使用和声，或播放歌曲时使用自定义舞台。这四项只记录是否发生，不含内容或素材。可在“设置”中关闭“允许匿名活跃统计”。

反馈问题时最多可附三张图片。请先遮挡个人信息，再预览并勾选同意发送。图片单独存放在私有存储空间，30 天后过期。这个期限仅适用于附图。

练唱用到的麦克风声音只在本机实时分析音高，不录音、不上传。

### 授权

Elitesand Pro 是开源软件，采用 **[Mozilla Public License 2.0](LICENSE)**（除另有标示的文件外，本 repo 全部文件适用）。

- 可**免费**用于个人与商业直播／演出。
- 可自由使用、修改、分发，也可以拿去做商业产品或托管服务。
- 条件：**你修改过的 MPL 文件，必须以 MPL 提供其源代码形式**，并保留授权与著作权标示。MPL 是文件级 copyleft——你自己新增的文件不会被传染。
- MPL-2.0 没有网络 copyleft：把它做成在线服务不会强制你公开你的服务器代码。

Copyright (c) 2026 Elitesand Pro。[EULA](EULA.txt) 另外规范使用风险、第三方服务与数据处理，与本授权并行。

第三方组件（含 SoundTouch 等 LGPL 组件）依其原授权使用，详见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。**歌曲、歌词、封面及其他媒体的权利不包含在本授权内**——你要为自己导入、下载与播出的内容负责。

---

## Español

### Qué es Elitesand Pro

Elitesand Pro reúne en una aplicación para Windows la importación de canciones, la búsqueda y sincronización de letras, las letras animadas para OBS, el repertorio en directo, las peticiones de Twitch, las alertas y Live Stage.

El sistema funciona en tu equipo. OBS muestra las letras y el repertorio sobre un fondo transparente mediante fuentes de navegador. El panel de escritorio, el control remoto del móvil y las fuentes de OBS se sincronizan en tiempo real. Cuando cambias un ajuste, los tres se actualizan sin que tengas que volver a pegar las URL.

### Primeros pasos

1. Descarga el instalador para Windows desde [GitHub Releases](../../releases/latest). Cierra la versión anterior si la tienes abierta y ejecuta el instalador.
2. Abre la aplicación y acepta las condiciones de uso. Elitesand Pro comprueba las herramientas de audio automáticamente. Si falta FFmpeg o ffprobe, pulsa «Descargar e instalar». También puedes dejarlo para después. Al importar desde YouTube, la aplicación volverá a ofrecerte la instalación y continuará con la importación cuando termine.
3. Pega un enlace a un video o a una lista de reproducción de YouTube, o arrastra un archivo de audio local. Confirma el título, el artista y la fuente de la letra.
4. Elige una plantilla de letras y ajusta la tipografía, los colores, la posición, las animaciones y los preajustes.
5. Copia la **URL de letras** y la **URL del repertorio**. Pega cada una en una fuente de navegador distinta en OBS.
6. Para aceptar peticiones del público, conecta Twitch y configura los comandos del chat o las recompensas de puntos del canal y sus límites.
7. Durante el directo, controla la reproducción, salta canciones, ajusta la sincronización u oculta los elementos en pantalla desde el escritorio, el móvil o Stream Deck.
8. Al terminar, guarda la sesión, exporta el repertorio y copia con un clic todas las marcas de tiempo para los capítulos de YouTube.

> Antes de tu primer directo, haz una prueba de principio a fin. Importa una canción, sincroniza la letra, comprueba cómo se ve en OBS y prueba una petición de Twitch.

### Funciones

#### Importación y reproducción

- Importa videos sueltos o listas de YouTube. La aplicación descarga el audio, identifica el título y el artista, busca la letra y obtiene la portada.
- La búsqueda integrada da prioridad a las canciones de YouTube Music y muestra los títulos mientras se cargan los detalles. Puedes pasar a otras versiones de YouTube en cualquier momento. Cada búsqueda dura como máximo 30 segundos. Los resultados parciales siguen disponibles y puedes cargar más.
- La creación de pistas instrumentales con IA ajusta la carga de trabajo a la memoria disponible en la GPU para reducir el impacto en el directo.
- Arrastra archivos de audio locales en formato MP3, FLAC, WAV, M4A u OGG.
- Antes de importar, la aplicación comprueba la duración, el tipo de archivo y los posibles duplicados.
- Gestiona las descargas en una sola cola. Puedes procesar lotes, consultar el progreso, cancelar tareas y reintentarlas.
- Ajusta la tonalidad hasta 12 semitonos en ambas direcciones, la velocidad entre 0,5× y 1,5× y el desfase de cada canción con SoundTouch/WSOLA.
- Junto al control de transposición aparece la tonalidad de la canción. Con un clic puedes pasar a un registro habitual de voz masculina o femenina, o elegir «Mi tono» según tu historial de práctica.
- En el modo «Reproductor» puedes escuchar música entre actuaciones. Busca en YouTube o YouTube Music, pega una lista o inicia sesión en YouTube Music para acceder a tus listas. Las letras de OBS y las peticiones del público siguen disponibles.
- Reordena las canciones arrastrándolas, edita sus datos e importa o exporta listas de reproducción.
- La biblioteca multimedia conserva las canciones usadas, el número de reproducciones, las letras, la sincronización y los ajustes de reproducción.
- Agrupa tus canciones habituales en colecciones. Una canción puede pertenecer a varias colecciones y puedes cargarlas directamente desde el móvil.
- La normalización opcional de volumen evita saltos de nivel entre canciones en las dos rutas de reproducción.
- Si ajustas el volumen durante una canción, la aplicación lo recordará para la próxima vez. El resto de las canciones usa el volumen predeterminado.
- Si pausas después del último verso, puedes dar la canción por terminada automáticamente al cabo de 3 a 30 segundos. La espera predeterminada es de 8 segundos y se puede desactivar. Al terminar, desaparece la letra de OBS y el repertorio deja de marcar la canción como activa.
- Edita títulos y artistas en la biblioteca. Las letras elegidas a mano y las que podrían pertenecer a otra canción se señalan por separado. Puedes actualizar varias letras sincronizadas por verso para que se sincronicen palabra por palabra.
- Si falta el audio de una canción importada de YouTube, al pulsar reproducir se vuelve a descargar desde la URL original sin perder la letra ni los ajustes. Para los archivos locales, vuelve a seleccionar o arrastrar el archivo.

#### Letras

- Busca en paralelo en BetterLyrics, Apple Music, Kugou, QQ Music, LRCLIB, NetEase, lrc.red y otras fuentes. Puedes usar la mejor coincidencia automática o elegir a mano.
- Admite sincronización por palabra o verso, LRC, KRC, TTML, SRT, WebVTT y texto sin formato. Al subir o pegar archivos `.krc` de Kugou o LRC con tiempos por palabra, se conservan esos tiempos.
- QQ Music, NetEase y la biblioteca comunitaria AMLL también ofrecen letras sincronizadas por palabra. En las letras bilingües, la traducción se conserva por separado junto al verso original.
- El editor de la línea de tiempo permite corregir erratas, añadir o quitar versos y ajustar cada palabra a mano o marcando el ritmo mientras escuchas. Puedes alinear toda la letra con un clic a partir del primer verso.
- El modo karaoke reconoce las partes de cada voz en las canciones a dúo y las colorea por separado.
- Cada fuente recuerda su propio desfase al cambiar de letra.
- Puedes mostrar la romanización del japonés y el coreano, el pinyin del chino mandarín y algunas ayudas de pronunciación. La transcripción coreana refleja fenómenos como el enlace de sonidos y la nasalización.
- La conversión visual del chino simplificado al tradicional conserva el pinyin y los tiempos originales.
- La aplicación limpia automáticamente los créditos, nombres de estudios y etiquetas de versión, y corrige títulos intercambiados en los datos de origen.

#### Letras animadas para OBS

Cada una de las catorce plantillas guarda sus propios ajustes de fuente, tamaño, color, contorno, opacidad, posición, espaciado, alineación, área visible e intensidad de la animación. También puedes guardar preajustes con nombre.

| Plantilla | Cómo se ve |
|---|---|
| Superposición clásica | Vista completa de la letra con versos anteriores, pinyin y ayudas de pronunciación |
| Pulso estelar / Escalera de prismas / Marea interior | Tres formas de destacar un solo verso, cada una con su propio ritmo y ambiente |
| Karaoke de neón | Dos líneas fijas de karaoke con texto personalizable en los interludios y al final |
| Versos verticales | Columnas verticales escalonadas. Los versos cantados dejan una estela que se desvanece |
| Cinta de papel | Una tira de papel se despliega en horizontal o vertical y se llena letra por letra |
| Espejo | Texto original a la izquierda y reflejo de contorno a la derecha, con el centro libre |
| Burbujas de diálogo | Los versos se escriben en globos de chat y aparecen pegatinas durante los interludios largos |
| Letrero LED | Letrero de puntos LED que se iluminan a medida que cantas |
| Letras al viento | Las partículas se dispersan con el viento y vuelven a reunirse para formar el verso. Admite subtítulos, columnas verticales o ambos lados |
| PV de letras | Estilo de los videos de letras japoneses, con movimientos y composición para cada sección de la canción. Por defecto ocupa una columna lateral. Función experimental basada en [JIZURA](https://github.com/852wa/JIZURA), con licencia MIT |
| Gotas de rocío | Cada palabra cae como una gota de agua y se une a las demás para formar el verso |
| Bloques al ritmo | Las palabras entran al ritmo de la música y encajan en un solo bloque |

- Las fuentes de navegador tienen fondo transparente y reflejan los cambios de ajustes al instante.
- Las letras incluyen resaltado por palabra, transiciones entre versos, cuenta atrás en los interludios y sincronización del reloj.
- «Ocultar todo» solo oculta los elementos de Elitesand Pro. El resto de la escena de OBS sigue visible.
- Carga fuentes tipográficas locales, incluidas las colecciones `.ttc`.
- En el teleprónter puedes mostrar furigana sobre la letra japonesa.
- Guarda de 5 a 20 plantillas de acceso rápido. Cambia de plantilla con un clic en «En directo» o con Ctrl+Alt+número. También puedes recordar la plantilla elegida para cada canción.
- El teleprónter puede mantenerse encima de las demás ventanas y mostrar la traducción de las letras bilingües. Puedes añadir notas privadas para toda la canción o para cada verso.
- En PV de letras puedes activar efectos de mayor carga gráfica, de gran tamaño o de terror. Todos vienen desactivados.
- En el modo de diseño, arrastra las letras y el repertorio en la vista previa para moverlos o cambiar su tamaño. OBS se actualiza al instante y puedes deshacer los cambios. Al elegir una plantilla verás una muestra animada.
- Importa plantillas personalizadas `.estemplate` firmadas por su autor. Pueden incluir fuentes completas para chino, japonés y coreano, imágenes SVG estáticas y clips WebM sin audio.
  Si creas plantillas, puedes añadir `es` a los objetos de traducción de `name` y `description`. Al elegir Español en la interfaz, `ctx.locale()` devuelve `es`.
- El visualizador de audio sigue la música en la capa trasera de letras, detrás de tu avatar. Puedes elegir entre tres estilos.
- PV de letras ofrece tres niveles de intensidad visual, opciones para los interludios, efectos originales de Elitesand Pro y controles para los efectos de terror más intensos y los destellos. Puedes colocar una fuente adicional de letras detrás del avatar.
- Sitúa PV de letras a los lados, en el centro o abajo. La opción inferior solo evita la zona del rostro. La capa trasera puede mostrar una palabra grande o una composición completa centrada con sus propios interludios. Spout también puede enviarla por una segunda salida.
- Cuando conectas OBS, la vista previa muestra tu escena en directo bajo las letras. Los ajustes se organizan en pestañas con buscador.

#### Repertorio en directo

- Consulta de un vistazo lo que ya cantaste, la canción actual y las que vienen después.
- La aplicación registra las sesiones con marcas de tiempo que puedes exportar como capítulos de YouTube.
- Más de una docena de diseños se ajustan automáticamente al tamaño de la fuente de navegador de OBS. Entre ellos están Información clásica, Panel de salidas, Agenda, Tira de película y Neón nocturno.
- Los títulos y nombres de artistas largos tienen su propio espacio para mantener visibles los datos importantes.
- Crea y guarda sesiones de directo y cambia entre ellas.
- El repertorio minimalista destaca la canción actual en grande y desplaza los títulos ya cantados por una franja. Incluye cuatro estilos, una animación suave en reposo y una onda que sigue la reproducción.
- El panel de canción actual muestra solo la canción que suena. Elige entre diez estilos y escribe el texto que quieras mostrar entre canciones.
- Todos los diseños de repertorio permiten mostrar un texto cuando no suena ninguna canción.
- Puedes mostrar la tonalidad de la canción actual en el repertorio. Esta opción viene desactivada.
- Los 16 diseños generales admiten el modo de una sola canción, con transiciones, una vista en reposo y miniaturas estáticas en el selector. Las galerías de letras y repertorios se muestran desplegadas y recuerdan qué secciones plegaste.

#### Peticiones de canciones en Twitch

- Inicia sesión mediante un código de dispositivo sin necesidad de configurar un secreto de cliente.
- Cada sesión se crea automáticamente a partir de la hora real de inicio del directo en Twitch.
- Elitesand Pro reconoce comandos del chat y enlaces de YouTube. Las peticiones entran en una cola de revisión y la descarga empieza cuando las apruebas.
- Los espectadores pueden escribir `!點歌 título de la canción` en el chat para buscar automáticamente la mejor versión oficial del audio. El comando `!調性` muestra la tonalidad de la canción actual.
- Las peticiones con puntos del canal requieren que el espectador escriba su petición. El sistema gestiona la confirmación del canje, el rechazo, el vencimiento del plazo y la devolución automática de puntos.
- Limita el número de peticiones, la duración de las canciones y el cupo por espectador. También puedes definir dónde buscar duplicados y cómo repartir los turnos durante el directo.
- Los espectadores pueden consultar y cancelar sus propias peticiones. Los moderadores pueden gestionarlas desde el chat.
- Personaliza las respuestas para las peticiones aceptadas, fallidas, pendientes o rechazadas.
- Al recuperar la conexión o reiniciar la aplicación, puedes retomar las peticiones pendientes.

#### Alertas

- Abre **Alertas** en la barra superior para ver qué se está reproduciendo, la cola y el historial reciente. Desde ahí puedes gestionar fuentes, alertas, metas, eventos y plantillas. Importa donaciones de NekoLive o regístralas a mano.
- Recibe alertas de membresías, membresías de regalo, Super Chat y Super Stickers de YouTube a través de OneComme, Streamer.bot o StreamElements. Si ya tienes OneComme, instala el complemento con un clic. También puedes conectar un directo público con tu propia clave de YouTube Data API.
- Al aprobar una petición pública, puedes mostrar el mensaje del espectador en una postal de OBS cuando empiece la canción. Las postales y los agradecimientos por las raids tienen cinco estilos cada uno y se colocan por separado.
- Configura por nivel los umbrales y las animaciones a pantalla completa para suscripciones, regalos y raids. Usa tu propio personaje y mascota, pon las alertas en cola mientras cantas o baja el volumen de la música de fondo. Mira la vista previa local antes de decidir si quieres probarla en OBS.
- Diseña una alerta desde cero o parte de un ejemplo. Para usar la animación de una raid cuando alguien te siga, convierte una copia, asigna los campos de nombre y cantidad y ajusta el movimiento y el sonido en la línea de tiempo. Puedes exportar el diseño como archivo `.esalert`.
- Configura alertas distintas para nuevos seguidores, Bits y el Tren del Hype de Twitch. También puedes reproducir una animación al alcanzar una meta. Algunos eventos requieren volver a autorizar el acceso a Twitch.

#### Live Stage, mezclador de voz y cartas de actuación

- **Live Stage** incluye 15 escenarios 3D para tu avatar de VTube Studio. Las luces y las letras siguen la música. La cámara cambia de plano según el fraseo. En modo Pro puedes convertir la canción en cues y ajustar cada plano. Envía la imagen a OBS y usa transiciones animadas para cambiar a tu propia escena.
- Importa una escena GLB local en «Mis escenarios», ajusta la escala, la posición del avatar y la iluminación, y previsualiza el cambio. Si se pierde la señal de VTube Studio, puedes mostrar el escenario vacío. Cuando se estabilice la señal, vuelve de forma automática o manual.
- En Windows, conecta varias señales Spout2 de Warudo para alternar entre vistas de frente, en diagonal desde la izquierda o la derecha y de espaldas. Con una sola señal puedes mover el avatar, pero el ángulo se mantiene. Para una órbita continua, la fuente debe seguir el ángulo de la cámara en tiempo real.
- **El mezclador de voz** aplica efectos al micrófono en Elitesand Pro y envía la mezcla a OBS. Ajusta los 12 timbres incluidos y elige uno para hablar y otro para cantar. Con el cambio automático, el timbre cambia al empezar o terminar la canción. Graba cinco segundos para comparar timbres sin alterar el sonido del directo. Requiere el complemento de OBS y solo está disponible en Windows. La guía inicial consta de cuatro pasos. En «Rápido» puedes probar timbres y corrección de tono, añadir la mezcla a varias escenas de OBS a la vez y recibir un aviso si cambias a una escena sin la mezcla.
- **La corrección de tono en directo** ofrece tres opciones. Puedes desactivarla o elegir entre una corrección suave y una intensa. Sigue la melodía de la canción y corrige la voz que oye el público. Tú sigues oyendo la señal original en los auriculares y el acompañamiento se alinea automáticamente. Primero debes generar la melodía de la canción. Solo está disponible en Windows.
- Añade una segunda voz una tercera por encima o por debajo de la tuya. Si prefieres, puedes activarla solo en los estribillos detectados.
- **Las cartas de actuación** se consiguen al terminar de cantar una canción con el micrófono y obtener una puntuación. Abre el sobre y, si quieres, personaliza las cartas con tus propias ilustraciones. Puedes compartirlas para que el público las guarde en su álbum y las muestre en directo a través del chat o de los puntos del canal. Personaliza el comando de chat para mostrar cartas en directo. Desde el álbum del móvil, cada espectador puede copiar el comando y el código de su carta.

#### Separación de voz con IA (experimental, desactivada de forma predeterminada)

- Separa el audio en una pista instrumental y otra de voz sin conexión a internet. La primera vez se descarga el modelo.
- Con una tarjeta NVIDIA, la inferencia se realiza en la GPU. Con otras tarjetas se usa WebGPU. Si ninguna opción está disponible, se usa la CPU y la aplicación avisa de que el proceso será más lento.
- En Inicio, la pestaña «Instrumental con IA» permite procesar un repertorio completo de una sola vez.
- Las dos rutas de audio permiten enviar la instrumental a OBS y la voz a los auriculares, o hacerlo al revés.
- La sincronización automática compara la voz separada con la letra y calcula el desfase de toda la canción con un clic. También puede ejecutarse al terminar la importación.
- En canciones en chino, la sincronización precisa reconoce las palabras cantadas para calcular el desfase general y corregir versos concretos cuando las versiones difieren. Se instala junto con el componente de instrumentales con IA. Si ya tienes instalada la separación de voz, se añade en segundo plano la primera vez que sincronizas una canción en chino.
- **Práctica** (beta) analiza la afinación de la voz original y te muestra tu tono y la valoración de cada verso mientras cantas. Puedes cambiar la tonalidad, repetir un fragmento en bucle A–B, saltar a la siguiente sección y elegir entre puntuación flexible y estricta. Al terminar una toma, verás los versos que conviene practicar y una comparación con tu toma anterior y tu mejor puntuación. También puedes aceptar retos del público, una opción desactivada de forma predeterminada. Hay una fuente de práctica para OBS en `/practice-overlay`. Desde la biblioteca puedes generar pistas de práctica por lotes.
- Si instalas Elitesand Pro en una unidad distinta de C, los componentes de IA se descargarán en esa misma unidad. En «Ajustes › Componentes y actualizaciones» puedes consultar su ubicación, moverlos o eliminarlos.
- La instalación de los componentes de IA puede continuar en segundo plano mientras usas la aplicación.

> Esta función es experimental. Pruébala con tiempo antes de usarla en un directo.

#### Control, seguridad y datos

- Desde el móvil puedes controlar la reproducción, saltar canciones, avanzar o retroceder, cambiar la tonalidad y elegir la fuente de la letra, la plantilla y los preajustes.
- Stream Deck puede enviar órdenes a la API HTTP en `/api/deck/:action`.
- Puedes activar un PIN para controlar el acceso desde otros dispositivos de la red local. Las fuentes de visualización de OBS están exentas.
- Hay permisos de solo lectura y de lectura y escritura, además de límites de tamaño para las solicitudes.
- Windows protege los datos de conexión de Twitch y de otros servicios con su sistema de cifrado integrado.
- La aplicación conserva versiones del estado, guarda una copia de los datos dañados y permite recuperar, migrar o revertir los datos.
- Desde Ajustes puedes exportar una copia de seguridad local en formato `.zip` sin credenciales ni contraseñas. La restauración se realiza antes del siguiente inicio. Si falla, se recupera automáticamente el estado anterior.
- Los archivos multimedia se guardan en la carpeta `Elitesand Pro Media` junto a la instalación. El desinstalador conserva tus datos de forma predeterminada y ofrece la opción de eliminarlos por completo.
- Puedes consultar registros detallados, indicaciones sobre errores y comprobaciones de yt-dlp y FFmpeg.

#### Idiomas de la interfaz

Puedes elegir entre chino tradicional, inglés, japonés, coreano, chino simplificado y español. La traducción abarca el panel de escritorio, el estado de Twitch, los mensajes de error, el proceso de autorización y el formato de los números. Si falta una traducción, se muestra el texto en chino tradicional.

Selecciona **Español** en la esquina superior derecha del panel. En OBS puedes seguir el idioma del panel o elegir un idioma fijo. Los títulos de las canciones, las letras y los comandos del chat se conservan tal como están.

### Instalación

Descarga el instalador para Windows desde [GitHub Releases](../../releases/latest), cierra Elitesand Pro y sigue los pasos del asistente. La aplicación se instala solo para tu cuenta de usuario y no requiere permisos de administrador.

El instalador **aún no tiene firma digital**. Al ejecutarlo por primera vez, Windows SmartScreen puede mostrar una advertencia azul. Descárgalo únicamente desde la página oficial de GitHub Releases y comprueba que el resultado de este comando coincida con el archivo `.sha256` adjunto.

```powershell
Get-FileHash -Algorithm SHA256 "Elitesand.Pro.Setup.1.4.2.exe"
```

Si ya comprobaste el archivo y aparece el aviso de SmartScreen, sigue estos pasos.

1. Pulsa **Más información**.
2. Pulsa **Ejecutar de todas formas**.

### Configuración de OBS

1. Copia la URL de letras o la URL del repertorio desde Elitesand Pro.
2. En OBS, añade una fuente de tipo **Navegador**.
3. Pega la URL y ajusta el tamaño. Para las letras suele funcionar bien el tamaño del lienzo, por ejemplo, 1920×1080.
4. Los cambios se sincronizan de inmediato. Si OBS sigue mostrando la versión anterior, haz clic derecho en la fuente y actualiza la caché.

| URL | Función |
|---|---|
| `/` | Panel de escritorio. Los navegadores móviles se redirigen a `/controller` |
| `/controller` | Control remoto para el móvil |
| `/display` | Letras animadas |
| `/setlist` | Repertorio en directo |
| `/audience-overlay` | Fuente independiente de alertas para OBS |

### Actualizaciones

Elitesand Pro **busca actualizaciones al iniciarse**. También puedes pulsar **Buscar actualizaciones** en los ajustes de conexión y sistema. Si tu versión es compatible, la aplicación instala una actualización incremental y muestra el progreso de la descarga y la instalación. En los demás casos, te dirige al instalador completo en GitHub Releases. Cierra Elitesand Pro antes de ejecutar el instalador completo.

Al abrir el panel por primera vez tras una actualización, verás las novedades de la versión y podrás ir directamente a los ajustes correspondientes. Puedes volver a consultar la lista desde la ventana de ayuda.

**Al actualizar se conservan tu biblioteca de canciones, los cambios en las letras y tus ajustes.** Te recomendamos hacer una copia de seguridad de los datos importantes antes de actualizar.

### Privacidad

Elitesand Pro da prioridad al procesamiento local. Hay dos aportaciones anónimas activadas de forma predeterminada que puedes desactivar en Ajustes. Una permite **compartir los desfases de las letras con la comunidad** para que otras personas tengan que sincronizarlas menos veces. La otra envía **estadísticas diarias de uso agregadas**. Ninguna incluye repertorios, archivos multimedia ni identificadores personales. Ambas se describen en el [acuerdo de licencia de usuario final](EULA.txt). Cualquier otro envío de datos requiere tu consentimiento expreso.

Según el EULA 2.7.0, las estadísticas anónimas registran si ese día guardaste un diseño de alerta, recibiste una alerta real de YouTube en directo, usaste armonías al cantar o reprodujiste una canción en un escenario personalizado. Estos cuatro datos son de sí o no y no incluyen contenido ni recursos. Puedes desactivar «Permitir estadísticas anónimas de uso» en Ajustes.

Puedes adjuntar hasta tres imágenes al informar de un problema. Oculta los datos personales, revisa la vista previa y marca la casilla para autorizar el envío. Las imágenes se guardan en un espacio privado. Solo los adjuntos caducan a los 30 días.

Práctica analiza en tiempo real el tono de la voz captada por el micrófono en tu equipo. No graba el audio ni lo sube a ningún servidor.

### Licencia

Elitesand Pro es software de código abierto bajo la **[Mozilla Public License 2.0](LICENSE)**. La licencia se aplica a todos los archivos de este repositorio salvo que un archivo indique lo contrario.

- Puedes usarlo **gratis** en directos y actuaciones personales o comerciales.
- Puedes usarlo, modificarlo y distribuirlo, incluso en productos comerciales y servicios alojados.
- **Debes poner a disposición el código fuente de los archivos bajo la MPL que modifiques, con la misma licencia**, y conservar los avisos de licencia y derechos de autor. El copyleft de la MPL se aplica por archivo y no se extiende a los archivos nuevos que añadas por tu cuenta.
- La MPL 2.0 no tiene una cláusula de copyleft de red. Prestar un servicio en línea con el programa no te obliga a publicar el código de tu servidor.

Copyright (c) 2026 Elitesand Pro. El [acuerdo de licencia de usuario final](EULA.txt) regula por separado los riesgos de uso, los servicios de terceros y el tratamiento de datos. Se aplica junto con esta licencia.

Los componentes de terceros, incluidos los que usan la LGPL, como SoundTouch, conservan sus propias licencias. Consulta [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). **Esta licencia no cubre los derechos de las canciones, las letras, las portadas ni otros archivos multimedia.** Eres responsable del contenido que importas, descargas y transmites.
