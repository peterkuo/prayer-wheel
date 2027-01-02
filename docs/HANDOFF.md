# prayer-wheel 接手紀錄

## 施工前查核與適用條件

- **查核日期與規範基準**：`2026-12-30`｜依據 `webapp-kit/NEW-APP-PLAYBOOK.md`、`docs/TASTE.md`、`docs/KNOWLEDGE-SENSOR-INSTRUMENT.md`、`docs/RULE-DELTA.md`（R227）與 `docs/KNOWLEDGE-LINKS.md`（R223）。
- **核心任務與設備適用矩陣**：[核心任務與設備適用矩陣](../tools/test-profile.json)（`status: confirmed`，`checkedVersion: v002`，`device: general`；主力涵蓋 `390×844` 直向觸控、`844×390` 橫向觸控與 `1280×800` 桌面滑鼠／滾輪／鍵盤）。
- **核准設計定案（見 [知識庫](KNOWLEDGE.md)）**：
  - `immersive-object`（`v001` 創作者拍板核准）：全螢幕 `100dvh` 單一攝影棚級實物舞台，主畫面零圈數計數器、零轉速讀數、零參數滑桿；把玩或閒置時頂列自動淡化隱藏（輕點空白背景、滑鼠移近頂緣或按 `Tab`／`?`／`Esc` 皆可喚回），低頻控制與 `R053` 分享收納於「？」彈窗。
  - `sacred-repousse-motif`（`v001` 創作者拍板核准）：紋飾採用仰覆蓮瓣、藏銀連珠箍、八吉祥寶相花團花（低飽和綠松石／古紅珊瑚微鑲珠）與連珠卷草立體浮雕，刻意不硬刻易筆畫失真的程序化文字。
  - `real-backdrop-framing`（`v002` 創作者拍板核准）：於「？」選單內建實景背景照片匯入（亦支援拖放與貼上圖片，本機 IndexedDB 儲存零外傳）、手工浮雕古黃銅與紫銅甩墜實景環境映照、紫檀木須彌座透明承影桌面與「調整構圖」借位縮放鎖定機制，並同步更新全 18 語系說明。
- **不適用項目與依據**：
  - `Siri 捷徑（R035/R038）`：不適用（純視覺物理互動靜心解壓器物，未提供 `.shortcut` 檔案）。
  - `硬法規地區限定（R130/R254）`：不適用（全球通用互動工藝作品，首版直接內建完整 18 語系 UI）。

## 預覽編號與自動化硬防線紀錄

- **目前預覽版號**：`v002`（由 `node tools/prepare-preview.mjs` 產生，`offline.html` 與 `version.js` 同步一致；接入共用已核准母版 `real-backdrop.js` `R230` 升級實景背景光學映照與構圖鎖定）。
- **自動化硬防線實測（全綠）**：
  - `node --test tools/verify.mjs`：**20 / 20 通過**（18 語系、首繪語言防閃 `R233`、離線單檔 MIT 授權與 `#moreApps` 精確白名單 `R110`/`R174`、SW 快取含 `real-backdrop.js` 隔離、GoatCounter 隱私隔離、無孤兒控件）。
  - `node tools/state-test.mjs`：**通過**（驗證飛輪角動量 15–25 秒單調減速收斂至靜止、離心小銅墜仰角隨 `|ω|` 單調遞增且高速 `> 50°`／靜止收斂 `~0°`、40 輪正反抓撥與背景長時切回零 `NaN`/`Infinity`）。
  - `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`：**通過**（`R219 planned v002 general`）。
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`：**0 error(s), 0 warn(s)**。
  - `node ../webapp-kit/tools/stability-smoke.mjs .`：**8 / 8 gates 全數通過**。
- **獨立唯讀評審團 2.1 審查結果**：
  - **初審分數**：現況體質總分 **`94 / 100`**｜實物擬真度獨立分 **`95 / 100`**｜**零 P0 / 零 P1**｜合規底線 `R105`、`R110`、`R099`、`R053`、`R100`、`R042`/`R155` 全數 **PASS**。
  - **增量精修（R225 / R227 r2）**：已全數採納 `PW-01`～`PW-03` 精修建議——(`PW-01`) `#chrome.is-immersive` 移除 `visibility: hidden` 改以 `opacity: 0; pointer-events: none` 搭配 `#chrome:focus-within` 保留行動端螢幕閱讀器無障礙樹，並於指標點擊開啟說明後關窗自動 `blur()` 恢復 `2.6s` 沉浸淡出；(`PW-02`) 點擊彈窗 `#spinBtn`/`#calmBtn` 自動關窗隱藏頂列以直接觀賞轉輪，新增紫檀立架鏤空區橫向滑動動態接手撥輪，並於 `dialog` 補上 `clip-path: inset(0 round 18px)` 圓角裁切保護；(`PW-03`) 左右垂直紫檀立柱改採縱向順紋木理（消除水平斑馬環紋），並將 `#stage` `aria-label` 設為簡短標題搭配 `aria-describedby="srStageDesc"` 避免螢幕閱讀器重複朗讀。
  - **R227 r2 獨立增量複驗定案分數（`v001`）**：`PW-01`～`PW-03` 全數核簽 **VERIFIED / CLOSED** → 最終評審團 2.1 體質總分 **`96 / 100`**｜實物擬真度獨立分 **`97 / 100`**｜**零 P0 / 零 P1 / 零未解 P2/P3**（准予出廠）。
  - **`v002` 實景背景光學映照融合評審團 2.1 終審（R230）**：現況體質總分 **`96 / 100`**｜實景光學融合獨立分 **`97 / 100`**｜**零 P0 / 零 P1 / 零 P2**（准予直接出廠，並順手採納 `PW-V2-01` `backdrop.isActive()` 縮放倍率保護）。

## 歷史版本

- 首發 `v001`，`history/index.json` 與 `tools/blocked-versions.json` 均為空陣列 `[]`；未來升版時由 `tools/publish.mjs` 自動透過 `tools/history.mjs` 封存已確認之前一正式版並隔離 `localStorage` 前綴。

## 正式站瀏覽統計

- 使用 `taione` 的 GoatCounter，嚴格限定正式站 `/prayer-wheel/` 及其 `index.html` 頂層可見頁面單次計數，零第三方腳本，不傳網址參數或操作內容；本機預覽與 `offline.html` 完全不觸發連線。

## 共用測試清單與 GitHub 公開目錄（待 GH 發布員單線發布）

- **18 語系公開名稱**：已完整填妥並通過 `tools/directory-names.json` 驗證（繁中：`轉經輪`、簡中：`转经轮`、英文：`Prayer Wheel` 等 18 語）。
- **公開清單 1 行介紹草稿**：
  - 繁中：`全螢幕鏨刻古銅浮雕桌上轉經輪——親手撥轉感受厚重飛輪慣性、二階離心小銅墜飛旋物理與清幽微鈴共鳴，零多餘文字干擾。`
  - 英文：`Full-screen antique repoussé brass and rosewood tabletop prayer wheel with centrifugal copper weight physics and gentle bronze resonance.`

## 雙端模擬、離線與待實機驗收摘要

- **模擬與本機無頭 Chrome（R221 合規）已驗項目**：
  - `1280×800` 桌機（首屏、沉浸高速旋轉甩墜飛起態、沉浸靜止垂墜態、`?` 彈窗）、`390×844` 手機直向（首屏頁首單行 `48px ≤ 56px`、沉浸旋轉態、阿拉伯文 `?lang=ar` 首繪 RTL 彈窗）、`844×390` 手機橫向、以及 `file://` 斷網單檔 `offline.html`（`R224`）全數零錯誤通過。
- **擬真器物對照（R022）**：參考傳統桌上立式紫檀木須彌座承軸古銅鑲銀轉經輪（上下黃銅軸承承托貫穿銅軸，側面附皮繩紫銅離心甩墜）；主畫面不加任何實物沒有的按鈕，僅於「？」內提供數位便利之「順時針輕撥」「讓轉輪靜止」「古銅共鳴音效開關」與「全螢幕切換」。
- **待正式站部署後補驗**：GitHub Pages 線上實機（iOS Safari 主畫面／實體靜音鍵解除後音訊體驗、Android Chrome 安裝與全螢幕切換）。

## 2027-01-02 本機修繕預覽｜`R344` 沉浸頂列淡出期間 `#help` 首擊修復與 `R343`/`R345` 四象限回歸測試（待發布放行）
- **修繕內容**：移除 `style.css` 中提前關閉點擊之 `#chrome.is-immersive * { pointer-events: none !important; }`（`prayer-wheel`／`gilt-steed` 同步補齊 `visibility: visible/hidden` `0.36s` 延遲切換），於 `prefers-reduced-motion: reduce` 補上 `transition-delay: 0ms !important;`；於 `app.js` 補齊 `#help` `pointerdown` 取消淡出與畫布點按喚醒 `140ms` 幽靈觸控 `click` 保護窗，執行 `prepare-preview.mjs` 推進預覽版號並重建 `offline.html`。
- **驗證與發布邊界**：通過 `verify`、`state-test`、`test-profile`、`stability-lint --strict`、`stability-smoke` 與 `tools/smoke.mjs` 四象限淡出與真實遮擋反例測試；依 `START-HERE.md` 維護案停發規範僅保留本機 `git commit`，未執行 `git push` 或發布。
