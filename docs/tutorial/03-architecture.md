# 03 架構設計

## 整體架構

這張圖的重點：主執行緒與 Worker 共用同一份運算核心；核心不知道外面有 React、資料庫或瀏覽器。

```mermaid
flowchart TB
  subgraph Main["主執行緒"]
    UI["React 介面 (src/ui)"] --> State["編輯狀態與復原 (src/state)"]
    UI --> Canvas["Canvas 繪圖 (src/ui/editor)"]
    State --> Client["檢查排程 (src/worker/client.ts)"]
    State --> DB["儲存層 (src/storage)"]
  end
  Client -- "設計" --> Worker["Web Worker"]
  Worker -- "檢查結果" --> Client
  DB --> IDB["IndexedDB"]
  State --> Core["運算核心 (src/core)"]
  Canvas --> Core
  Worker --> Core
  SW["Service Worker (src/pwa)"] -. "離線時提供網頁檔案" .-> UI
```

沒有後端。GitHub Pages 只提供靜態檔案。

## 各層職責

| 層       | 位置           | 負責                                        | 不負責               |
| -------- | -------------- | ------------------------------------------- | -------------------- |
| 運算核心 | `src/core/`    | 布面、反推、檢查、WIF、用紗、把格子算成像素 | 讀時鐘、碰 DOM、存檔 |
| 背景檢查 | `src/worker/`  | 在另一個執行緒跑完整檢查、丟棄過期結果      | 演算法本身           |
| 狀態     | `src/state/`   | 編輯中的專案、復原、觸發儲存與檢查          | 畫面長相             |
| 儲存     | `src/storage/` | IndexedDB 讀寫、把錯誤翻成人話              | 決定何時存           |
| 介面     | `src/ui/`      | React 元件、Canvas 手勢、版面               | 織布規則             |
| 離線     | `src/pwa/`     | 快取網頁檔案、更新流程                      | 使用者資料           |
| 檔案編碼 | `src/io/`      | 判斷 UTF-8、UTF-16、Big5                    | 解讀內容             |

兩個容易忽略的細節：

- **核心連時鐘都不讀。** `writeWif()` 需要日期時由呼叫端傳入，所以同一輸入永遠得到同一輸出，測試不必假造時間。
- **`src/io/decode.ts` 不放在核心**，因為 `TextDecoder` 是瀏覽器提供的，核心的型別設定裡沒有它。

## 目錄導覽

```
src/
├── main.tsx            進入點：掛上 React、註冊離線支援
├── core/               純 TypeScript，可以在 Node 直接測試
│   ├── draft/          資料型別、布面計算、尺寸與選取操作
│   ├── derive/         由布面反推最少的綜框與踏板
│   ├── analyze/        浮線、分層
│   ├── loom/           織機放不放得下、織布單
│   ├── raster/         格子轉像素、縮放與平移的數學
│   ├── wif/            WIF 切詞、解讀、匯出
│   ├── yarn/           用紗計算
│   └── project/        專案型別、JSON 格式、內建範例
├── worker/             檢查的訊息協定、排程與 Worker 本體
├── state/              極小的 store、復原、編輯工作階段
├── storage/            IndexedDB
├── io/                 檔案編碼判斷
├── pwa/                Service Worker 與註冊
└── ui/
    ├── home/           專案清單、WIF 匯入預覽
    ├── editor/         編輯器：版面、手勢、繪圖、側欄
    └── weave/          織布模式、列印、螢幕常亮
tests/
├── reference/          獨立撰寫的參考實作，禁止引用 src
├── support/            亂數、性質測試工具、格式轉換
├── unit/ property/     在 Node 執行
├── e2e/                在真實瀏覽器執行，含效能與截圖
└── fixtures/           WIF 與專案檔
```

## 相依方向與如何強制

```mermaid
flowchart LR
  ui["ui"] --> state["state"]
  ui --> storage["storage"]
  ui --> core["core"]
  state --> storage
  state --> worker["worker"]
  state --> core
  worker --> core
  storage -- "只有型別" --> core
```

沒有循環相依。「核心不得依賴外層」不是靠自律，而是由三道檢查把關：

1. **型別**：`tsconfig.core.json` 只載入 `ES2023`，沒有 DOM。核心裡寫 `document` 會直接編譯失敗。
2. **Lint**：`biome.json` 禁止核心引用 `react`、`react-dom`、`idb`。
3. **測試**：`tests/unit/independence.test.ts` 掃描 import，核心只能引用自己目錄內的檔案。

**值得帶走的做法**：架構規則若能被工具檢查，就不要只寫在文件裡。這三道各自抓不同的違規，成本都很低。

## 使用到的設計模式

| 模式                 | 在哪裡                                    | 為什麼用                                        | 不用會怎樣                                         |
| -------------------- | ----------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| 單一事實來源         | `Draft`，布面永遠由 `computeCloth()` 算出 | 四區不可能矛盾                                  | 要在四區之間同步，漏掉一條路徑就出現難以重現的錯誤 |
| 不可變資料與結構共享 | `withTie()`、`setThreads()`               | 復原只要保存舊物件；未變動的陣列共用記憶體      | 復原要另寫反向操作，每種編輯都要寫一次             |
| 沒變就傳回原物件     | `setThreads()`、`record()`                | 用 `===` 就能判斷有沒有變，不會產生空的復原步驟 | 點一下沒改到東西，也要多按一次復原                 |
| 只保留最新工作       | `AnalysisClient`                          | 連續拖曳時不會排隊檢查幾十個舊版本              | 結果越來越落後，畫面顯示過期的檢查                 |
| 結果以聯集型別表示   | `PlanResult`、`JsonResult`、`Loaded`      | 編譯器強迫呼叫端先處理失敗                      | 容易忘記檢查而拿到不存在的資料                     |
| 計算與顯示分離       | `rasterize()` 只寫入陣列                  | 可以在 Node 逐像素測試                          | 只能靠截圖比對                                     |

## 狀態管理

沒有使用狀態管理套件。`src/state/store.ts` 整個檔案 23 行，核心是 React 內建的 `useSyncExternalStore`：

```ts
// src/state/store.ts
/** select 必須傳回原始值或既有的參考，不可每次建立新物件。 */
export function useStore<T extends object, R>(store: Store<T>, select: (value: T) => R): R {
  return useSyncExternalStore(store.subscribe, () => select(store.get()))
}
```

狀態分成兩個 store，這是刻意的：

- **`EditorSession`**（`src/state/session.ts`）：設計、選取、檢查結果，改變較少。
- **`Viewport`**（`src/ui/editor/viewport.ts`）：捲動與縮放，平移時每一幀都在變。

分開之後，平移只會重畫 Canvas，不會讓側欄的 React 元件重新渲染。

> 📄 依據：`src/ui/editor/viewport.ts` 的類別註解「與編輯狀態分開，平移時不會重新渲染 React 元件」

## 橫切關注點

| 關注點             | 做法                                                           | 位置                                     |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------- |
| 使用者看得到的錯誤 | 說明發生什麼、該怎麼辦；儲存錯誤統一由 `storageMessage()` 翻譯 | `src/storage/db.ts`                      |
| 非致命錯誤         | 記在主控台並說明影響，不中斷操作                               | `src/ui/files.ts`、`src/pwa/register.ts` |
| 程式錯誤           | 直接拋出，例如 `resizeDraft()` 收到超出範圍的數值              | `src/core/draft/edit.ts`                 |
| 輸入驗證           | 在邊界一次驗證完，內部不再重複檢查                             | `fromJson()`、`readWif()`、`NumberField` |
| 多分頁衝突         | Web Locks：先開的可編輯，後開的唯讀，前者關閉後自動接手        | `src/ui/useProject.ts`                   |
| 路由               | 網址雜湊，因為 GitHub Pages 不會轉址                           | `src/ui/route.ts`                        |
| 驗證與授權         | 不適用，沒有帳號                                               |                                          |

## 可以改進的地方

- `src/ui/editor/panels.tsx` 有四百多行，放了檢查、紗色、尺寸、用紗四個分頁。再加功能時值得拆成四個檔案。
- `EditorSession` 同時負責編輯、儲存與檢查。目前還讀得懂，但若加入例如「版本歷史」，建議先把儲存抽出去。
- `STUDIO_LOOM` 是寫死的常數。核心函式都接受 `loom` 參數，但介面沒有讓使用者設定織機。
