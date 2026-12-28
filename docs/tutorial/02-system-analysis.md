# 02 系統分析

這一章說明「織布這件事」如何被拆成系統行為。

## 主要業務流程

這張圖的重點：檢查是設計途中一直在發生的事，不是最後才按的按鈕；而「能不能織」是進入織布模式前的關卡。

```mermaid
flowchart TB
  A["從範例、空白或匯入檔案開始"] --> B["編輯四區"]
  B --> C["背景檢查：浮線、分層、最少片數"]
  C --> D{"檢查結果滿意？"}
  D -- "否" --> B
  D -- "是" --> E["計算用紗、備紗"]
  E --> F{"8 片綜、10 踏板放得下？"}
  F -- "否：標出造成超限的紗" --> B
  F -- "是" --> G["準備：照織布單綁綜、穿綜"]
  G --> H["織布模式：逐緯踩踏"]
  H --> I["已織完"]
```

## 核心使用情境

### 情境一：改一格綁綜

- **前置條件**：專案已開啟，而且沒有被另一個分頁占用。
- **步驟**：
  1. 老師按下綁綜的一格，第一格決定這次是打勾還是清除。
  2. 布面在下一個畫面更新前重畫。
  3. 背景開始檢查；若老師繼續改，舊的檢查結果會被丟棄。
  4. 放開後成為一個復原步驟，並自動儲存。
- **例外**：
  - 儲存失敗：狀態列顯示「未儲存」與原因，設計仍留在畫面上可以匯出。
  - 專案在別的分頁編輯中：只能檢視，提示原因。

### 情境二：直接在布面上畫圖案

- **步驟**：改布面後立刻反推出最少的穿綜、綁綜、踏序，並盡量沿用原本的編號。
- **例外**：圖案需要 9 片綜時，顯示「需要 9 片綜」並標出哪些經紗造成。圖案**完整保留**，可以存檔與匯出，但不能進入織布模式。

這是 FR-06「不可默默捨棄」的具體做法：把「可以設計」與「可以織」分成兩件事。

### 情境三：織到一半

- **前置條件**：設計放得進織機。
- **步驟**：看準備畫面綁綜 → 開始織 → 每踩一緯按「下一緯」或踩藍牙踏板。
- **例外**：

| 狀況               | 處理                                               |
| ------------------ | -------------------------------------------------- |
| 重新整理、關閉分頁 | 回到同一緯                                         |
| 讀不到進度         | 顯示「還不能開始織」與「重試」，**不**當成沒有進度 |
| 設計改過           | 說明已織好的部分是否受影響，由老師選擇繼續或重來   |
| 設計改短           | 停在最後一緯並提示                                 |
| 踩住踏板不放       | 只算一次                                           |

## 領域模型

這張圖的重點：`Draft` 是唯一的設計資料；`Cloth` 與 `WeavingPlan` 都是由它算出來的，箭頭方向不會反過來。唯一的例外是「畫布面」，那時會由 `Cloth` 反推出新的 `Draft`。

```mermaid
classDiagram
  class Draft {
    +threading 每根經紗的綜框
    +treadling 每一緯的踏板
    +tieup 每個踏板的綜框位元
    +warpColors
    +weftColors
    +palette
  }
  class Cloth {
    +warps
    +picks
    +bits 每格一個位元
  }
  class WeavingPlan {
    +threading
    +treadles 要綁的綜框
    +picks
  }
  class Project {
    +id
    +name
    +floatLimit
    +yarn
    +draft
  }
  class ProgressMark {
    +pick 已織好的緯數
    +planPrint
    +wovenPrint
  }
  Project *-- Draft
  Draft ..> Cloth : computeCloth
  Cloth ..> Draft : deriveFromCloth
  Draft ..> WeavingPlan : buildWeavingPlan
  ProgressMark ..> WeavingPlan : 以指紋比對
  Project "1" -- "0..1" ProgressMark : 分開存放
```

`Draft` 定義在 `src/core/draft/types.ts`，`Project` 與 `ProgressMark` 在 `src/core/project/project.ts`，`WeavingPlan` 在 `src/core/loom/plan.ts`。

### 四區的關係只有一條式子

```
布面(經 w, 緯 p) = 綁綜[踏序[p]] 是否包含 穿綜[w]
```

第 p 緯踩下 `踏序[p]` 這個踏板，如果它的綁綜包含第 w 根經紗所在的綜框，這一格就看到經紗。整個系統都建立在這條式子上。

## 織布模式的狀態

這張圖的重點：「讀取失敗」與「沒有進度」是兩個不同的狀態，不能混在一起。

```mermaid
stateDiagram-v2
  [*] --> 讀取進度
  讀取進度 --> 讀取失敗: 資料庫錯誤
  讀取失敗 --> 讀取進度: 重試
  讀取進度 --> 準備: 沒有進度
  讀取進度 --> 設計已修改: 指紋不同或布面變短
  讀取進度 --> 織布中: 指紋相同
  讀取進度 --> 已織完: 進度等於總緯數
  準備 --> 織布中: 開始織
  設計已修改 --> 織布中: 繼續
  設計已修改 --> 準備: 從頭開始
  織布中 --> 準備: 查看穿綜與綁綜
  織布中 --> 已織完: 最後一緯織好
  已織完 --> 織布中: 上一緯
```

對應的程式在 `src/ui/weave/Weave.tsx`：`Weave` 負責讀取，`compare()` 決定要不要提示，`WeaveSession` 負責其餘狀態。圖中省略一個分支：在「設計已修改」時若進度剛好等於總緯數，會回到「已織完」。

## 需求追溯表

| 需求   | 主要實作                                                                             |
| ------ | ------------------------------------------------------------------------------------ |
| FR-01  | `src/core/draft/cloth.ts`、`src/ui/editor/EditorCanvas.tsx`、`src/ui/editor/draw.ts` |
| FR-02  | `src/ui/editor/stroke.ts`、`src/core/draft/select.ts`                                |
| FR-03  | `src/core/draft/edit.ts`、`src/ui/editor/panels.tsx`                                 |
| FR-04  | `src/state/history.ts`、`src/state/session.ts`                                       |
| FR-05  | `src/core/derive/derive.ts`                                                          |
| FR-06  | `src/core/loom/fit.ts`、`src/ui/editor/panels.tsx`                                   |
| FR-07  | `src/core/analyze/floats.ts`                                                         |
| FR-08  | `src/core/analyze/layers.ts`                                                         |
| FR-09  | `src/core/raster/raster.ts`、`src/core/raster/view.ts`、`src/core/raster/overlay.ts` |
| FR-10  | `src/core/wif/lex.ts`、`src/core/wif/read.ts`、`src/core/wif/write.ts`               |
| FR-11  | `src/core/yarn/yarn.ts`                                                              |
| FR-12  | `src/ui/weave/Weave.tsx`、`src/storage/db.ts`                                        |
| FR-13  | `src/core/loom/plan.ts`、`src/ui/weave/PlanTables.tsx`                               |
| FR-14  | `src/storage/db.ts`、`src/core/project/json.ts`、`src/core/project/samples.ts`       |
| FR-15  | `src/pwa/sw.js`、`src/pwa/register.ts`、`vite.config.ts`                             |
| FR-16  | `src/core/raster/view.ts` 的 `rowToPick()`                                           |
| FR-17  | `src/ui/weave/useWakeLock.ts`                                                        |
| FR-18  | `src/ui/weave/Weave.tsx`                                                             |
| FR-19  | `src/core/draft/edit.ts` 的 `resizeDraft()`、`guessedFields()`                       |
| NFR-01 | `src/worker/client.ts`、`src/core/raster/raster.ts`；以 `tests/e2e/bench.ts` 量測    |
| NFR-02 | `tsconfig.core.json`、`tests/unit/independence.test.ts`                              |
