# 名詞對照表

## 織布術語

| 名詞                   | 說明                                              | 出現位置                              |
| ---------------------- | ------------------------------------------------- | ------------------------------------- |
| 經紗（warp）           | 固定在織機上、直向的紗。第 1 根在畫面最左邊       | `warpColors`、`Cloth.warps`           |
| 緯紗（weft）           | 一趟一趟橫向穿過的紗                              | `weftColors`                          |
| 一緯（pick）           | 緯紗穿過一次。第 1 緯在畫面最下面                 | `Cloth.picks`、`ProgressMark.pick`    |
| 綜框（shaft）          | 帶動一組經紗上下的框，工作室的織機有 8 片         | `shaftCount`                          |
| 踏板（treadle）        | 腳踩的桿子，帶動綁在上面的綜框，共 10 個          | `treadling`                           |
| 穿綜（threading）      | 每根經紗穿在哪一片綜                              | `Draft.threading`                     |
| 綁綜（tie-up）         | 每個踏板綁哪些綜框。**編輯器與織布單的意義相反**  | `Draft.tieup`、`WeavingPlan.treadles` |
| 踏序（treadling）      | 每一緯踩哪個踏板                                  | `Draft.treadling`                     |
| 沉綜（sinking shed）   | 踩下時綁住的綜框往下沉。工作室的織機屬於這種      | `src/core/loom/plan.ts`               |
| 升綜（rising shed）    | 踩下時綁住的綜框往上提。WIF 以 `Rising Shed` 標示 | `src/core/wif/read.ts`                |
| 開口（shed）           | 經紗上下分開形成的空間，緯紗從中間穿過            | `readWif()` 的 `risingShed`           |
| 浮線（float）          | 紗連續浮在同一面、沒有交織的一段。太長容易勾到    | `src/core/analyze/floats.ts`          |
| 分層                   | 布分成兩層，可以整組掀起，也就是「散開」          | `src/core/analyze/layers.ts`          |
| 平紋、斜紋、山形斜紋   | 基本組織；山形斜紋的穿綜來回往復，形成人字形      | `src/core/project/samples.ts`         |
| 循環                   | 圖案重複的最小單位                                | `src/core/draft/edit.ts`              |
| 經密、緯密             | 每公分幾根經紗、幾根緯紗                          | `endsPerCm`、`picksPerCm`             |
| 縮率（take-up）        | 紗因為上下彎曲而縮短的比例                        | `warpTakeUp`、`weftTakeUp`            |
| 機頭損耗（loom waste） | 綁在織機上、無法織成布的經紗長度                  | `loomWaste`                           |
| 公制支數（Nm）         | 1 公克的紗有幾公尺，數字越大越細                  | `warpNm`、`weftNm`                    |

## 專案自訂名稱

| 名稱                 | 說明                                       | 出現位置                       |
| -------------------- | ------------------------------------------ | ------------------------------ |
| `Structure`          | 只有穿綜、綁綜、踏序，不含顏色             | `src/core/draft/types.ts`      |
| `Draft`              | `Structure` 加上顏色，一份完整的設計       | `src/core/draft/types.ts`      |
| `Cloth`              | 算出來的布面，每格一個位元                 | `src/core/draft/cloth.ts`      |
| `Project`            | `Draft` 加上名稱、浮線上限、紗線規格與時間 | `src/core/project/project.ts`  |
| `STUDIO_LOOM`        | 工作室織機的規格：8 片綜、10 踏板          | `src/core/draft/types.ts`      |
| `LoomFit`            | 設計放不放得進織機，以及哪幾根紗超限       | `src/core/loom/fit.ts`         |
| `WeavingPlan`        | 織布單，編號從 1 開始，綁綜已換算          | `src/core/loom/plan.ts`        |
| 指紋（fingerprint）  | 織布單內容的雜湊，用來比對設計是否改過     | `planFingerprint()`            |
| `ProgressMark`       | 已織好的緯數與兩個指紋                     | `src/core/project/project.ts`  |
| `Stroke`             | 一次拖曳的編輯動作                         | `src/ui/editor/stroke.ts`      |
| `EditorSession`      | 編輯器的狀態、復原、儲存與檢查             | `src/state/session.ts`         |
| `Analysis`           | 背景檢查的結果                             | `src/worker/protocol.ts`       |
| `LiftableSet`        | 可以整組掀起的經紗與緯紗                   | `src/core/analyze/layers.ts`   |
| 化簡（`simplify()`） | 合併重複的綜框與踏板並重新編號，布面不變   | `src/core/derive/derive.ts`    |
| 參考實作             | 測試專用、獨立撰寫的簡單版本               | `tests/reference/reference.ts` |

## 技術縮寫

| 名詞                   | 說明                                               | 出現位置                                         |
| ---------------------- | -------------------------------------------------- | ------------------------------------------------ |
| WIF                    | Weaving Information File，織布軟體交換用的文字格式 | `src/core/wif/`                                  |
| LIFTPLAN               | WIF 的區段，直接寫每一緯帶動哪些綜框，不經過踏板   | `src/core/wif/read.ts`                           |
| KMP                    | Knuth–Morris–Pratt 字串比對；這裡只用它的失敗函數  | `src/core/draft/edit.ts`                         |
| B-spline               | 平滑的權重曲線，縮小繪圖時用來分配顏色             | `src/core/raster/raster.ts`                      |
| 線性光（linear light） | 與實際光量成正比的數值，混色前要先轉換             | `src/core/raster/raster.ts`                      |
| 摩爾紋（moiré）        | 縮小時出現、實際不存在的條紋                       | [08 章](08-algorithms.md#五縮小繪圖不產生假條紋) |
| Transferable           | 把記憶體的所有權轉移給另一個執行緒，不必複製       | `src/worker/analysis.worker.ts`                  |
| Web Locks              | 跨分頁的鎖，用來避免同時編輯                       | `src/ui/useProject.ts`                           |
| Service Worker         | 攔截網路請求的背景程式，提供離線支援               | `src/pwa/sw.js`                                  |
| Screen Wake Lock       | 要求螢幕保持常亮的瀏覽器 API                       | `src/ui/weave/useWakeLock.ts`                    |
| BOM                    | 檔案開頭標示編碼的位元組                           | `src/io/decode.ts`                               |
| ADR                    | Architecture Decision Record，記錄決策與理由的短文 | [11 章](11-tradeoffs-pitfalls.md#設計取捨)       |
