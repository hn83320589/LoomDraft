# LoomDraft Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 純前端的手織組織圖設計台：設計、檢查、反推、WIF、用紗、離線織布模式。

**Architecture:** `src/core` 是不含 DOM 型別的純運算模組；布面永遠由穿綜、綁綜、踏序計算得出。主執行緒用單一 Canvas 畫四區，完整檢查在 Web Worker 執行。資料存 IndexedDB，進度先寫入再更新畫面。

**Tech Stack:** React 19、Vite 8、TypeScript 7 strict、Vitest 5、Playwright、Biome 2、idb。

**Spec:** `docs/superpowers/specs/2026-12-28-loomdraft-design.md`

## Global Constraints

- `src/core` 不得引用 React、DOM 或 `src` 其他目錄；`tests/reference` 不得引用 `src`。
- 上限 2,000 經 × 5,000 緯；織機 8 片綜、10 踏板、沉綜；綁綜區最多顯示 32 片綜。
- 內部索引從 0 開始；畫面、WIF、織布單從 1 開始。第 1 經在左，第 1 緯在下。
- 綁綜位元 1＝經紗浮在正面；織布單列出的是補集。
- 介面文字為繁體中文。不引入計畫以外的套件。
- commit 不得包含個人信箱；WIF 匯出的 `Developers` 填專案網址。

## Review Focus

- 連續快速點「下一緯」：每點一次剛好前進一緯，重新整理後不倒退（Task 7）。
- WIF 不是 UTF-8 編碼（老軟體常見）：仍可匯入並警告，不可整份失敗（Task 5）。
- IndexedDB 不可用或空間不足：明確顯示未儲存，不可假裝已存（Task 6）。
- 只有 1 根經紗或 1 根緯紗的布：檢查、繪圖、反推都不可當掉（Task 2、3）。
- 匯入的 JSON 被截斷或數值越界：拒絕並說明原因，不影響既有專案（Task 4）。

---

### Task 1: 骨架、布面計算、參考實作

**Files:** 設定檔、`src/core/draft/{types,draft,cloth}.ts`、`tests/reference/reference.ts`、`tests/support/{random,forAll}.ts`、`tests/property/cloth.test.ts`、`.github/workflows/ci.yml`

**Produces:**

- `Draft`（見設計文件第 5 節）；`Cloth { warps; picks; stride; bits: Uint32Array }`
- `computeCloth(d: Draft): Cloth`、`clothGet(c, warp, pick): boolean`、`clothSet(c, warp, pick, up): void`、`flipCloth(c): Cloth`
- `getTie(d, treadle, shaft): boolean`、`withTie(d, treadle, shaft, up): Draft`
- `forAll(name, runs, gen, prop)`：失敗訊息含 `LOOM_SEED=<seed> LOOM_CASE=<i>`

- [x] 測試：1,000 組隨機 Draft，`computeCloth` 與 `refCloth` 逐格相同；`flipCloth` 兩次回原圖；手算 4×4 背面；故意失敗的性質會印出種子
- [x] 實作後 `npm test`、`npm run typecheck`、`npm run lint` 通過並 commit

### Task 2: 反推、浮線、分層、用紗、織布單

**Files:** `src/core/derive/derive.ts`、`src/core/analyze/{floats,layers}.ts`、`src/core/yarn/yarn.ts`、`src/core/loom/{plan,fit}.ts` 與對應測試

**Produces:**

- `deriveFromCloth(c: Cloth, hint?: Draft): Structure`，`Structure = Pick<Draft,'threading'|'treadling'|'tieup'|'shaftCount'>`，片數與踏板數為最小值
- `loomFit(d, loom): { usedShafts; usedTreadles; excessWarps: number[]; excessPicks: number[]; ok }`
- `findFloats(c, limit): FloatReport`；`findLiftable(c): { warps: number[]; picks: number[] } | null`
- `calcYarn(d, p: YarnParams): YarnReport`
- `buildWeavingPlan(d, loom): { ok: true; plan } | { ok: false; problems: string[] }`、`planFingerprint(plan, picks?)`

- [x] 測試：平紋 2／2、斜紋 4／4、緞紋 5／5、9 片圖案標出經紗且布面不變；1,000 個隨機布面還原且等於 `refMin*`；浮線與 `refFloats` 完全一致，斜紋最長 2、緞紋最長 4；窮舉分層 2、6、102、906、22730；兩組手算用紗；沉綜模擬器織出的布與正面相同；1×1、1×n、n×1
- [x] 實作、通過、commit

### Task 3: 繪圖取樣

**Files:** `src/core/raster/{view,raster,overlay}.ts`、`tests/unit/raster.test.ts`

**Produces:**

- `View { scale; ox; oy; face: 'front'|'back' }`（scale 為每格裝置像素，≥1 時限整數）、`clampView`、`zoomSteps`
- `rasterize(d, view, mode: 'structure'|'color', w, h, out: Uint8ClampedArray)`、`overlayMask(mask: Cloth, view, w, h, rgba, out)`

- [x] 測試：放大時每個像素屬於正確的格；第 1 緯在最下面；背面鏡射加反相；縮小時一黑一白經紗的低頻起伏 < 0.2%；總亮度守恆；單一標示格在任何縮放都可見
- [x] 實作、通過、commit

### Task 4: 編輯操作、專案格式、範例

**Files:** `src/core/draft/{edit,select}.ts`、`src/core/project/{project,json,samples}.ts`、`src/state/history.ts`

**Produces:**

- `paintCloth`、`resizeDraft`、`simplify`、`applyColorSequence`
- `Selection { region; x0; y0; x1; y1 }`、`copy`、`paste → { draft; clipped }`、`repeat`、`mirror(d, sel, 'horizontal'|'vertical')`
- `Project`、`toJson`、`fromJson → { ok: true; project } | { ok: false; error }`、`SAMPLES`（至少 6 個）
- `History`：至少 100 步

- [x] 測試：每種選取操作；貼上裁切數量；鏡射兩次還原；100 步復原與重做；JSON 往返；截斷與越界的 JSON；範例的分層與浮線性質符合名稱
- [x] 實作、通過、commit

### Task 5: WIF

**Files:** `src/core/wif/{lex,read,write,decode}.ts`、`tests/fixtures/wif/*.wif`

**Produces:** `readWif(text, opts?: { risingShed?: boolean }): WifResult { project | null; diagnostics: Diagnostic[] }`、`Diagnostic { level; section; key?; line?; message }`、`writeWif(p: Project): string`、`decodeWifBytes(bytes): { text; warning? }`

- [x] 測試：至少 7 個檔案（標準、LIFTPLAN、範圍 0–999、順序不同、大小寫不同、缺選用區段、損壞、沉綜）；多踏板先合併再反相；未宣告區段被略過；`Rising Shed` 缺漏視為沉綜並警告；隨機專案匯出再匯入布面、紗色、設定不變；非 UTF-8
- [x] 實作、通過、commit

### Task 6: 儲存、Worker、編輯器介面

**Files:** `src/storage/*`、`src/worker/*`、`src/state/*`、`src/ui/*`

- [x] 單一 Canvas 畫四區與兩條色帶；拖曳為一步；檢查面板、跳轉、用紗、專案清單、匯入預覽
- [x] e2e：開範例、修改、檢查、復原；IndexedDB 寫入失敗時顯示錯誤；commit

### Task 7: 織布模式、列印、離線

**Files:** `src/ui/weave/*`、`src/pwa/*`、`vite.config.ts`

- [x] e2e：完整流程、重新整理回同一緯、連點、縮短設計後的提示、斷網重新整理、由列印頁文字模擬織布；commit

### Task 8: 效能、README、部署、驗收

- [x] `npm run bench` 量測 1,000 × 3,000；截圖；README；LICENSE；CI 綠燈；GitHub Pages 線上可用；逐項核對 16 條驗收標準
