# 06 輸入輸出介面與資料流

本專案沒有 HTTP API。系統與外界的接觸點是：網址、檔案、鍵盤（含藍牙踏板）與印表機；內部則有主執行緒與 Worker 之間的訊息。

## 網址

| 網址             | 頁面      | 元件         |
| ---------------- | --------- | ------------ |
| `#/`             | 專案清單  | `Home`       |
| `#/p/<id>`       | 編輯器    | `Editor`     |
| `#/p/<id>/weave` | 織布模式  | `Weave`      |
| `#/p/<id>/print` | A4 織布單 | `PrintSheet` |

由 `src/ui/route.ts` 的 `parseRoute()` 解析。使用雜湊是因為 GitHub Pages 沒有伺服器轉址：直接重新整理 `/p/123` 會得到 404，而雜湊不會送到伺服器。

## 檔案

| 格式        | 匯入         | 匯出         | 說明                                                   |
| ----------- | ------------ | ------------ | ------------------------------------------------------ |
| JSON 專案檔 | `fromJson()` | `toJson()`   | 完整，包含進度。見 [05 章](05-database.md#json-專案檔) |
| WIF 1.1     | `readWif()`  | `writeWif()` | 與其他織布軟體交換                                     |

首頁只有一個「匯入 WIF 或 JSON」按鈕，由內容判斷格式：開頭是 `{` 就當成 JSON。

### WIF 是什麼

WIF（Weaving Information File）是類似 INI 的純文字格式：

```ini
[WIF]
Version=1.1
[CONTENTS]
WEAVING=true
THREADING=true
[WEAVING]
Shafts=4
Rising Shed=true
[THREADING]
1=1
2=2
```

它的難處不在切字串，而在**宣告會改變資料的意義**：`[CONTENTS]` 沒宣告的區段要當作不存在；`Rising Shed` 決定綁綜代表提起還是下沉。

### 匯入流程

這張圖的重點：切詞與解讀分開，而且發現錯誤後會繼續讀，讓使用者一次看到所有問題。

```mermaid
flowchart TB
  A["位元組"] -- "decodeText()" --> B["文字"]
  B -- "lexWif()" --> C["區段、鍵、值與行號"]
  C -- "readContents()" --> D["依 CONTENTS 決定採用哪些區段"]
  D --> E["檢查紗數上限"]
  E --> F["讀取穿綜、綁綜、踏序或 LIFTPLAN"]
  F --> G{"有任何錯誤？"}
  G -- "是" --> H["不匯入，列出所有錯誤"]
  G -- "否" --> I["合併被帶動的綜框"]
  I --> J["依開口方向換算"]
  J --> K["預覽：可切換升綜或沉綜"]
```

「檢查紗數上限」刻意排在建立陣列之前。檔案若寫 `Threads=999999999`，會先被拒絕，不會先配置幾 GB 記憶體。

### 診斷訊息

每一則都有嚴重程度、區段，以及可能的鍵與行號（`Diagnostic`，定義在 `src/core/wif/lex.ts`）。判斷標準很一致：

| 等級 | 標準                             | 例子                                             |
| ---- | -------------------------------- | ------------------------------------------------ |
| 錯誤 | 會讓布面變得不確定               | 綜框編號不是數字、缺少穿綜                       |
| 警告 | 布面仍然正確，或規格規定了預設值 | 顏色超出範圍、有不使用的區段、沒寫 `Rising Shed` |

## 藍牙踏板與鍵盤

藍牙踏板對瀏覽器來說就是鍵盤。織布模式的對應：

| 按鍵                    | 動作   |
| ----------------------- | ------ |
| `PageDown`、`→`、空白鍵 | 下一緯 |
| `PageUp`、`←`           | 上一緯 |

兩條附加規則：按住不放的重複訊號只算第一下；焦點在按鈕上時，空白鍵屬於那個按鈕。理由見 [11 章](11-tradeoffs-pitfalls.md#坑一踩住踏板一路跳緯)。

## Worker 訊息

定義在 `src/worker/protocol.ts`。

| 方向              | 內容                               |
| ----------------- | ---------------------------------- |
| 主執行緒 → Worker | `job` 編號、設計結構、浮線上限     |
| Worker → 主執行緒 | `job` 編號，加上檢查結果或錯誤訊息 |

顏色不會傳過去，因為檢查與顏色無關。回傳時以 transfer 轉移遮罩與浮線清單的記憶體，不必複製。

## 核心流程的資料流

### 流程一：改一格綁綜

這張圖的重點：畫面更新走主執行緒，不等檢查；儲存只在放開後發生一次。

```mermaid
sequenceDiagram
  participant U as 老師
  participant C as EditorCanvas
  participant S as EditorSession
  participant W as Worker
  participant D as IndexedDB
  U->>C: 按下綁綜的一格
  C->>S: setPreview(新設計)
  S->>W: 要求檢查
  S-->>C: 通知狀態改變
  C->>C: 下一幀重畫
  U->>C: 放開
  C->>S: commit(新設計)
  S->>D: putProject
  W-->>S: 檢查結果
  S-->>C: 疊上浮線與分層標示
```

### 流程二：檢查期間又改了設計

這張圖的重點：等待區只放一件工作，新的會取代舊的。

```mermaid
sequenceDiagram
  participant S as EditorSession
  participant A as AnalysisClient
  participant W as Worker
  S->>A: 設計 1
  A->>W: 執行 1
  S->>A: 設計 2（等待）
  S->>A: 設計 3（取代 2）
  W-->>A: 結果 1
  Note over A: 已有更新的要求，丟棄結果 1
  A->>W: 執行 3
  W-->>A: 結果 3
  A-->>S: 結果 3
```

### 流程三：織下一緯

這張圖的重點：畫面更新在資料庫交易完成之後。

```mermaid
sequenceDiagram
  participant U as 老師
  participant W as WeaveSession
  participant D as IndexedDB
  U->>W: 踩踏板（PageDown）
  W->>W: 目標緯數立即加一
  W->>D: 排隊寫入進度與指紋
  D-->>W: 交易完成
  W-->>U: 顯示新的緯數
```

### 流程四：從電腦搬到平板

```mermaid
sequenceDiagram
  participant P as 電腦瀏覽器
  participant F as JSON 檔案
  participant T as 平板瀏覽器
  P->>F: 匯出（設計、進度、指紋）
  F->>T: 老師自行傳檔並匯入
  T->>T: 驗證後建立新的專案 id
  T->>T: 進入織布模式時以指紋比對
```

匯入一律建立**新的** id，不會覆蓋平板上既有的專案。
