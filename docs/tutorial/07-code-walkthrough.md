# 07 程式內容導讀

這一章帶你照著一次操作，把主要程式碼讀過一遍。

## 建議的閱讀順序

| 順序 | 檔案                                                          | 為什麼先讀                             |
| ---- | ------------------------------------------------------------- | -------------------------------------- |
| 1    | `src/core/draft/types.ts`                                     | 35 行，整個系統的資料都在這裡          |
| 2    | `src/core/draft/cloth.ts`                                     | 那條最重要的式子如何實作               |
| 3    | `src/core/loom/plan.ts`                                       | 沉綜織機的補集，本專案最關鍵的一行     |
| 4    | `src/state/session.ts`                                        | 編輯、復原、儲存、檢查如何串起來       |
| 5    | `src/ui/editor/EditorCanvas.tsx` 與 `src/ui/editor/stroke.ts` | 手勢如何變成設計                       |
| 6    | `src/ui/weave/Weave.tsx`                                      | 進度如何保證不遺失                     |
| 7    | `src/core/analyze/`、`src/core/raster/raster.ts`              | 演算法，搭配 [08 章](08-algorithms.md) |

## 啟動時發生什麼

`src/main.tsx` 只做兩件事：掛上 React，呼叫 `registerOffline()`。接著 `App`（`src/ui/App.tsx`）依網址決定頁面。

進入專案頁時，`useProject()`（`src/ui/useProject.ts`）先取得這個專案的 Web Lock：

```ts
// src/ui/useProject.ts
// 重新整理時，舊頁面可能晚一點才釋放鎖，稍等再判定為唯讀。
const timer = setTimeout(() => void load(true), 400)
navigator.locks
  .request(`loomdraft:${id}`, { signal: abort.signal }, async () => {
    clearTimeout(timer)
    if (!alive) return
    await load(false)
    await new Promise<void>((resolve) => {
      // ①
      release = resolve
      if (!alive) resolve()
    })
  })
  .catch((e) => {
    if (!abort.signal.aborted) throw e
  })
```

① Web Lock 的規則是「callback 的 Promise 結束就釋放鎖」。所以這裡建立一個不會自己結束的 Promise，把 `resolve` 留到離開頁面時才呼叫。

**值得學的地方**：第二個分頁沒有「輪詢看對方關了沒」。它的鎖要求一直在排隊，先開的分頁關閉後就自動輪到它，重新讀取專案並變成可編輯。

## 走讀一：改一格綁綜

### 第 1 站：手勢變成格子

`EditorCanvas` 直接在 canvas 上監聽 pointer 事件，用 `regionAt()` 判斷在哪一區，用 `cellAt()` 算出是哪一格（都在 `src/ui/editor/layout.ts`）。

滑鼠移動很快時，兩次事件之間可能跳過好幾格，所以用 `lineCells()` 補上中間的格子。

### 第 2 站：一次拖曳是一個 `Stroke`

```ts
// src/ui/editor/stroke.ts
this.cloth = region === 'cloth' ? cloneCloth(computeCloth(base)) : null
// 第一格決定這次是填滿還是清除，之後經過的格子都套用相同動作。
this.on = this.cloth
  ? !clothGet(this.cloth, start.x, start.y)
  : region === 'tieup'
    ? !getTie(base, start.x, start.y)
    : true
```

「第一格決定動作」是繪圖軟體常見的手感設計。若每格都各自反轉，來回拖過同一格就會閃爍。

另一個重點是 `Stroke` 永遠從 `base`（拖曳開始時的設計）計算結果，而不是從上一次的預覽累加。畫布面時每次都要反推綁綜，從固定基準計算才能避免編號越漂越遠。

### 第 3 站：預覽與提交分開

`EditorSession`（`src/state/session.ts`）有兩個入口：

| 方法           | 時機     | 效果                               |
| -------------- | -------- | ---------------------------------- |
| `setPreview()` | 拖曳途中 | 只更新畫面與檢查，不進復原、不存檔 |
| `commit()`     | 放開     | 成為一個復原步驟並存檔             |

畫面永遠讀取 `draftOf()`：有預覽就用預覽，否則用目前的設計。「一次拖曳算一步」就是這樣得到的，不需要合併多個步驟。

### 第 4 站：復原

```ts
// src/state/history.ts
export function record<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] }
}
```

復原系統不知道什麼是織布，它只保存一串不可變的值。因為 `Draft` 修改時會共用沒變的陣列，保存 200 步也不會複製 200 份完整設計。

`next === h.present` 這一行依賴一個約定：**編輯函式沒有實際改變時，必須傳回原物件**。例如 `withTie()` 開頭就先檢查數值是否相同。

### 第 5 站：畫到畫面上

狀態改變後，`EditorCanvas` 用 `requestAnimationFrame` 排定重畫。同一幀內不論改變幾次，都只畫一次：

```ts
// src/ui/editor/EditorCanvas.tsx
const schedule = () => {
  frame ||= requestAnimationFrame(draw)
}
```

`drawEditor()`（`src/ui/editor/draw.ts`）先由 `ClothPainter` 用 `rasterize()` 算出布面像素，再疊上浮線與分層標示，最後畫穿綜、綁綜、踏序。

### 第 6 站：背景檢查

```ts
// src/worker/client.ts
  private finish(result: Analysis | Error): void {
    const done = this.running?.job.done
    const superseded = this.waiting !== null
    this.running = null
    // 已經有更新的要求時，這份結果對應的是舊設計，直接丟棄。
    if (!superseded) done?.(result)
    this.start()
  }
```

整個排程只有兩個欄位：`running` 與 `waiting`。不需要佇列，因為只有最新的設計值得檢查。

結果回來後，畫面還要確認它對應目前的設計。`isFresh()` 比較的是物件參考（`analysedDraft === draftOf(s)`），這又是不可變資料帶來的好處。

## 走讀二：從設計到織布單

本專案最關鍵的一行在 `buildWeavingPlan()`：

```ts
// src/core/loom/plan.ts
      // 這台織機踩下時綁住的綜框會下沉，所以要綁的是「編輯器沒有打勾」的綜框。
      treadles: treadles.map((t) => ({
        treadle: t + 1,
        tie: shafts.filter((s) => !getTie(d, t, s)).map((s) => s + 1),   // ①
      })),
```

① `!getTie()` 就是補集。注意它是從 `shafts`（實際穿了經紗的綜框）篩選，而不是全部 8 片，所以不會叫老師去綁沒有用到的綜框。

**設計重點**：

- 整個系統只有**這一個地方**處理沉綜。編輯器、檢查、繪圖都用「經紗浮在正面」的語意，不需要知道織機的事。
- 編號在這裡換成從 1 開始。之後畫面與列印都不再加一，避免有的地方忘了加、有的地方加兩次。
- 畫面與 A4 使用同一份 `WeavingPlan`，由 `src/ui/weave/PlanTables.tsx` 的同一組元件呈現，內容不會分歧。

## 走讀三：織下一緯

```ts
// src/ui/weave/Weave.tsx
// 目標緯數立即更新、寫入依序排隊，連續快點時每一下都算數。
const target = useRef(initial.pick)
const queue = useRef<Promise<void>>(Promise.resolve())
```

這裡同時有三個「目前緯數」，各有用途：

| 變數                  | 何時更新   | 用途                 |
| --------------------- | ---------- | -------------------- |
| `target`              | 按下的瞬間 | 連點時以它為基準加一 |
| 資料庫                | 排隊寫入   | 重新整理後的依據     |
| `pick`（React state） | 寫入完成後 | 畫面顯示             |

如果只用 `pick`，連點兩下時第二下讀到的還是舊值，就會少算一緯。

`goTo()` 把每次寫入接在 `queue` 後面，保證順序。寫入失敗時仍會前進，但顯示「進度沒有存好」。因為老師正在織布，停住不動比提示更糟（📄 使用者於 2026-12-29 確認）。

### 鍵盤處理

```ts
// src/ui/weave/Weave.tsx
      // 焦點在按鈕或連結上時，空白鍵與 Enter 屬於那個按鈕。
      const onControl = at.closest('button, a') !== null
      // 藍牙踏板通常送出 PageDown 與 PageUp。
      const forward = ['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !onControl)
      const back = ['ArrowLeft', 'PageUp'].includes(e.key)
      if (!forward && !back && !(e.repeat && e.key === 'Enter' && onControl)) return
      e.preventDefault()
      // 踩住不放會一直送出重複訊號，只算第一下，否則一次就跳過很多緯。
      if (!e.repeat) goTo(target.current + (forward ? 1 : -1))
```

注意重複訊號仍會呼叫 `preventDefault()`。若直接忽略，按住 `PageDown` 時瀏覽器會捲動頁面。

## 走讀四：匯入 WIF

WIF 解讀最容易錯的是順序。`buildStructure()` 的註解寫得很清楚：

```ts
// src/core/wif/read.ts
/**
 * 組成穿綜、綁綜、踏序。先決定哪些綜框被踏板帶動，全部合併完之後才依開口方向換算；
 * 順序顛倒的話，沉綜檔案一緯踩多個踏板時會算錯。
 */
```

舉例：沉綜、4 片綜，一緯同時踩兩個踏板，踏板 A 綁第 1 片，踏板 B 綁第 2 片。

- **正確**：先合併，1、2 下沉 → 浮起的是 3、4。
- **錯誤**：先各自反相，A 浮起 2、3、4，B 浮起 1、3、4，再合併 → 全部浮起。

補集的聯集不等於聯集的補集（De Morgan 定律），所以順序不能換。

### 錯誤處理的寫法

`Reader` 有兩種回報方式：`error()` 記錄後繼續讀，`fatal()` 記錄後拋出內部的 `Fatal`。最外層的 `readWif()` 只攔截 `Fatal`，其他例外照樣往外拋：

```ts
// src/core/wif/read.ts
  } catch (e) {
    if (!(e instanceof Fatal)) throw e
    return { content: null, diagnostics: r.diagnostics, shed }
  }
```

**值得學的地方**：用專屬的例外類別區分「檔案有問題」與「程式有 bug」。如果直接 `catch` 全部，程式錯誤會偽裝成「檔案格式不正確」，很難發現。`fromJson()` 也用同樣手法。

## 走讀五：螢幕常亮

`useWakeLock()`（`src/ui/weave/useWakeLock.ts`）看起來只是要求一個鎖，難處在它**隨時會被收回**：

```ts
// src/ui/weave/useWakeLock.ts
void acquire()
document.addEventListener('visibilitychange', acquire)
window.addEventListener('click', acquire)
window.addEventListener('keydown', acquire)
```

`acquire()` 可以重複呼叫：已經有鎖、正在要求或頁面隱藏時，會直接返回。把它設計成「重複執行也安全」之後，就能掛在任何可能的時機，不必精確判斷何時該恢復。

## 走讀六：離線與更新

`src/pwa/sw.js` 採快取優先，所有檔案在安裝時一次下載。`vite.config.ts` 的 `offline()` 外掛在建置時填入檔案清單，並以全部內容的雜湊當版本，所以內容沒變就不會觸發更新。

更新有三個刻意的安排：

1. **不自動套用。** 只在首頁顯示「有新版本」，避免織到一半重新載入。
2. **保留前一版快取。** 其他分頁可能還開著舊版，稍後才會載入舊版的 Worker 檔案。
3. **安裝時跳過 HTTP 快取**（`cache: 'reload'`），避免把舊檔案存進新版本。

## 可以改進的地方

- `EditorCanvas` 用一個大的 `useEffect` 處理所有手勢。若再加手勢，建議抽成獨立的類別，像 `Stroke` 那樣單獨測試。
- 每次畫布面都會重新反推整塊布。一般尺寸很快，但在上限 2,000 × 5,000 的布上拖曳沒有量測過。
- `WeaveSession` 把準備、織布、已織完、設計已修改四種畫面寫在同一個元件，靠提早 `return` 區分。狀態再增加時，改成明確的狀態型別會更好讀。
- 進度寫入失敗後不會自動重試，要等下一次前進才會再寫。
