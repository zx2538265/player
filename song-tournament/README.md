# Song Tournament

多團體共用的靜態歌曲世界盃。原始碼與部署統一由 player 管理，正式入口為 [RESCENE 歌曲世界盃](https://allenka.com/song-tournament/rescene/)。新增公開資源時請同步更新 ../scripts/prepare_pages.py 的 publish_tournament。目前只開放 [RESCENE](rescene/)。以靜態 HTTP 伺服器提供專案內容，無須建置。部署到 GitHub Pages 專案網站時，首頁位於 /song-tournament/，團體入口位於 /song-tournament/rescene/。單一團體時首頁直接跳轉，兩個以上時顯示團體選單。直接開啟 file:// 無法正常載入模組與 JSON。

## 新增團體

1. 建立以小寫英文、數字或連字號命名的目錄，複製 rescene/index.html 和 theme.css 作為起點。入口從路徑讀取團體 ID，無需改寫 JavaScript。
2. 參考 [config.json](rescene/config.json) 填入與資料夾相同的 id、顯示名稱 name、粉絲名稱 fandom、可選 rounds 與 defaultRound。數字賽制不得超過曲庫大小，all 代表全曲。進度不相容時提高 catalogVersion。
3. 依 [songs.json](rescene/songs.json) 建立曲庫。每首歌的 id 在團體內唯一且固定，提供 title、artist、album 和 sources.audio。官方 MV 放在 sources.mv。videoId 是 YouTube ID，durationSeconds 為秒數，previewStart 留空代表尚未設定試聽剪點。defaultSource 供資料查閱，實際優先順序由 shared/sources.js 決定。
4. 在 [artists.json](artists.json) 加入團體 ID，調整團體自己的 theme.css，執行 node --test，並以瀏覽器確認入口、播放和進度。

## 共用模組

- shared/catalog.js 載入登錄清單與指定團體的資料，檢查設定與來源。
- shared/tournament.js 隨機抽籤，首輪輪空至下一輪湊足二的次方。保存籤表與選擇紀錄，依團體 ID 和曲庫版本隔離 localStorage。
- shared/app.js 和 shared/style.css 提供介面。對決及冠軍頁每首歌直接顯示一個 YouTube 播放器，優先使用 MV，沒有 MV 時使用正式音源。點擊影片才播放，YouTube API 啟用後會暫停另一側。
- shared/sources.js 提供 playbackSources，原本的 sources.mjs 仍可匯入。

## RESCENE 曲庫

31 首歌曲包含 12 支優先播放的官方 MV，另 19 首使用正式音源。全部保留完整 Art Track。YoYo 的 MV 是短版，밤밤밤 採 MUSIC&NEW 的 OST MV。Pretty Girl 的 Special Video、Mood 的 The film、Busy Boy 的粉絲剪輯和表演版均未列為 MV。外語重製、混音、加速版及伴奏不重複參賽。

參考[官方發行清單](https://www.youtube.com/@RESCENE_official/releases)和[官方影片](https://www.youtube.com/@RESCENE_official/videos)。[音源清單](rescene/audio.csv) 與 [YouTube 資料快照](rescene/metadata.json) 供核對，嵌入旗標不保證實際播放。更新 RESCENE 曲庫時同步維護快照與 tests/catalog.test.mjs 的預期數量。

## 冠軍路線圖

shared/bracket.js 從原始籤表和選擇紀錄還原每場對決，首輪輪空不計勝場。shared/result.js 使用 YouTube 縮圖繪製 PNG，載入失敗時保留曲名和音符。桌面預設橫式 3200 × 2160，手機預設直式 2400 × 3000。兩種比例都可以切換和下載，不需要後端服務。
