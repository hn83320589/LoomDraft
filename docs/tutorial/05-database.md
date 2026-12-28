# 05 資料儲存設計

本專案沒有伺服器資料庫。資料存在瀏覽器的 **IndexedDB**，換裝置時靠 **JSON 專案檔**。

## 儲存結構

這張圖的重點：設計與進度是兩筆獨立的紀錄，用專案 id 關聯，但 IndexedDB 不會幫忙檢查外鍵。

```mermaid
erDiagram
  PROJECTS ||--o| PROGRESS : "同一專案 id"
  PROJECTS ||--o| BACKUPS : "同一專案 id"
  PROJECTS {
    string id PK
    string name
    number createdAt
    number updatedAt
    number floatLimit
    object yarn
    object draft
  }
  PROGRESS {
    string projectId PK
    number pick
    string planPrint
    string wovenPrint
  }
  BACKUPS {
    string key PK
    number value
  }
```

資料庫名稱為 `loomdraft`，版本 1，定義在 `src/storage/db.ts`。

| 物件倉儲   | 主鍵                  | 內容                   | 何時寫入         |
| ---------- | --------------------- | ---------------------- | ---------------- |
| `projects` | `id`（UUID）          | 完整專案，包含 `draft` | 每個編輯步驟之後 |
| `progress` | `projectId`           | 已織好的緯數與兩個指紋 | 每前進或後退一緯 |
| `backups`  | 專案 id（不在值裡面） | 上次匯出 JSON 的時間   | 匯出 JSON 之後   |

沒有建立索引。首頁一次讀出全部專案，再於記憶體中依修改時間排序。專案數量是個人使用的規模，不需要索引。

IndexedDB 使用結構化複製（structured clone），所以 `Uint16Array` 可以直接存，不必轉成一般陣列。

## 為什麼這樣設計

### 進度與設計分開存放

> 📄 依據：`src/storage/db.ts` 註解「織布進度與專案分開存放，自動儲存設計時不會覆蓋進度」

如果進度放在專案裡，編輯器存檔時會把整個專案寫回去，順便寫回**開啟當時**的舊進度。分開後，兩邊各寫各的。

代價是可能不同步：設計改了，進度還停在舊設計的第 50 緯。這正是需要指紋的原因。

### 用指紋判斷「已織好的部分有沒有受影響」

進度記錄兩個指紋，由 `planFingerprint()` 產生（`src/core/loom/plan.ts`）：

| 欄位         | 涵蓋範圍           | 回答的問題                   |
| ------------ | ------------------ | ---------------------------- |
| `planPrint`  | 整張織布單         | 設計有沒有改過？             |
| `wovenPrint` | 只到已織好的那幾緯 | 改的地方影響已經織好的布嗎？ |

第二個指紋讓提示變得有用。只改後半段時，可以告訴老師「已經織好的 9 緯不受影響」，不必讓老師擔心整塊布要重織。

指紋比對的是**織布單**，不是 `Draft`。所以改專案名稱、浮線上限或沒用到的綁綜格，都不會誤報。

### `pick` 的意義：一個數字表達三種狀態

`pick` 是「已經織好的緯數」，同時也是「目前要織第幾緯（從 0 開始）」。設總緯數為 n：

| `pick` | 意義                 |
| ------ | -------------------- |
| 小於 n | 正在織第 pick + 1 緯 |
| 等於 n | 已織完               |
| 大於 n | 設計在織布後被改短   |

「已織完」是後來才加的功能，因為剛好可以用既有欄位表達，所以沒有改資料格式，舊資料直接可用。📄 commit `76deded`

## 交易與寫入順序

```ts
// src/storage/db.ts
/** 交易完成後才回傳；呼叫端據此確定進度已經存好。 */
export async function putProgress(p: Progress): Promise<void> {
  const tx = (await db()).transaction('progress', 'readwrite')
  await Promise.all([tx.store.put(p), tx.done])
}
```

**值得學的地方**：`put()` 成功只代表請求被接受，**交易**完成才算寫入成功。等待 `tx.done` 之後才更新畫面，才能保證「看得到的緯數重新整理後一定還在」。

刪除專案時，`deleteProject()` 在同一個交易中清除三個倉儲，不會留下孤兒資料。

建立專案時則是兩個獨立的交易：`createProject()` 先寫專案、再寫進度。若第二步失敗，專案會存在但沒有進度，使用者會看到錯誤訊息。🔍 這個順序比反過來安全，因為沒有專案的進度沒有意義。

## 連線管理

`db()` 把開啟中的 Promise 快取起來，並處理兩種情況：

- **`terminated`**：瀏覽器異常關閉連線時清掉快取，下次操作重新開啟。
- **`blocking`**：另一個分頁想升級資料庫版本時，主動關閉自己的連線，避免卡住對方。

開啟失敗時也會清掉快取，否則一次失敗會讓後續所有操作都拿到同一個失敗的 Promise。

## Migration 歷程

目前只有版本 1。之後要改結構時，在 `openDB()` 的 `upgrade` 依舊版本號逐步升級，並把版本改為 2。

## JSON 專案檔

電腦與平板的資料不相通，搬移靠專案檔。格式由 `src/core/project/json.ts` 定義：

```json
{
  "format": "loomdraft",
  "version": 1,
  "name": "小斜紋",
  "floatLimit": 5,
  "yarn": {
    "endsPerCm": 8,
    "picksPerCm": 8,
    "warpTakeUp": 10,
    "weftTakeUp": 8,
    "loomWaste": 0.6,
    "warpNm": 10,
    "weftNm": 10
  },
  "palette": [{ "name": "生白", "color": "#f4f1e8" }],
  "shafts": 4,
  "threading": [1, 2, 3, 4],
  "tieup": [[1, 2], [2, 3], [3, 4], [1, 4]],
  "treadling": [1, 2, 3, 4],
  "warpColors": [1, 1, 1, 1],
  "weftColors": [1, 1, 1, 1],
  "pick": 3,
  "planPrint": "",
  "wovenPrint": ""
}
```

| 設計                                       | 理由                                          |
| ------------------------------------------ | --------------------------------------------- |
| 編號從 1 開始                              | 📄 方便人工檢視，與畫面一致                   |
| `pick`、`planPrint`、`wovenPrint` 可以省略 | 沒織過的專案不需要；舊檔案也能匯入            |
| `pick` 允許超過總緯數                      | 📄 設計可能在織到一半後改短，交給織布模式提示 |
| 版本比程式新時拒絕                         | 與其猜測格式，不如請使用者先更新              |

`fromJson()` 會驗證每個欄位，錯誤訊息指出路徑，例如「`threading[3]` 必須是 1 到 4 的整數」。範例檔在 `tests/fixtures/projects/`。

## 風險：瀏覽器可能清除資料

IndexedDB 不是永久儲存。對策有三層：

1. `createProject()` 呼叫 `navigator.storage.persist()` 請求持久儲存，瀏覽器可以拒絕。
2. 首頁顯示「尚未備份」或「備份後又有修改」。
3. 資料庫故障時仍可匯出 JSON。`exportJson()` 讀不到進度也照樣下載設計，並說明檔案裡沒有進度。

第 3 點的想法值得記住：**資料庫失效時，正是使用者最需要匯出的時候**，所以匯出功能不能依賴資料庫正常。
