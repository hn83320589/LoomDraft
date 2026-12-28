# 09 測試

這個專案的錯誤代價很高：綁綜寫反，老師會花好幾天織出一塊錯的布。所以測試的重點不是覆蓋率，而是**如何知道答案是對的**。

## 策略：三種判斷答案的方法

| 方法           | 做法                                   | 用在哪裡               |
| -------------- | -------------------------------------- | ---------------------- |
| 獨立的參考實作 | 用最笨但最直接的寫法再寫一次，兩邊比對 | 布面、反推、浮線、分層 |
| 窮舉           | 小尺寸的所有情況全部跑過               | 分層、最少綜框數       |
| 模擬真實世界   | 照著輸出操作一台虛擬織機               | 織布單                 |

參考實作在 `tests/reference/reference.ts`，只用巢狀迴圈與布林陣列。它不引用 `src` 的任何程式碼，這一點由 `tests/unit/independence.test.ts` 把關。如果共用了同一個函式，兩邊會一起錯，測試卻是綠的。

## 層級與工具

| 層級           | 工具                           | 位置                             | 數量                   |
| -------------- | ------------------------------ | -------------------------------- | ---------------------- |
| 單元與性質測試 | Vitest                         | `tests/unit/`、`tests/property/` | 165                    |
| 端對端         | Playwright（Chromium、WebKit） | `tests/e2e/`                     | 39 個情境 × 2 個瀏覽器 |
| 效能量測       | Playwright                     | `tests/e2e/bench.ts`             | 不在 CI 執行           |

## 指令

```bash
npm test                                 # 單元與性質測試
npm run test:watch                       # 存檔後自動重跑
npx vitest run tests/property             # 只跑一個目錄
npx playwright install chromium webkit   # 第一次執行 e2e 之前
npm run e2e                              # 兩個瀏覽器都跑
npx playwright test --project=webkit -g "斷網"   # 只跑一個情境
npm run bench                            # 效能量測
```

端對端測試會先**正式建置**再以預覽伺服器執行，因為 Service Worker 只有建置後才存在。

## 性質測試與重現

性質測試不寫死輸入，而是隨機產生上千組，檢查「不論輸入是什麼都該成立」的規則。`forAll()` 是自己寫的小工具，全長不到 30 行：

```ts
// tests/support/forAll.ts
// 每個案例用獨立種子，單獨重跑時不必先跑前面的案例。
const value = generate(new Rng((Math.imul(seed, 31) + Math.imul(i, 0x9e3779b1)) >>> 0))
try {
  check(value)
} catch (cause) {
  const reason = cause instanceof Error ? cause.message : String(cause)
  throw new Error(`性質測試失敗，重現方式：LOOM_SEED=${seed} LOOM_CASE=${i}\n${reason}`, { cause })
}
```

失敗時照訊息執行就能重現同一個輸入：

```bash
LOOM_SEED=20261228 LOOM_CASE=417 npm test
```

種子預設固定，所以 CI 不會時好時壞。代價是每次都測同一批案例；想擴大範圍時，換一個 `LOOM_SEED` 再跑。

與 fast-check 這類套件相比，少了**自動縮小失敗案例**（shrinking）。這裡改用較小的隨機尺寸，讓失敗案例本身就不大。

## 代表性測試一：窮舉所有小布面

```ts
// tests/property/analyze.test.ts
  it.each([
    [2, 2, 2],
    [2, 3, 6],
    [3, 3, 102],
    [3, 4, 906],
    [4, 4, 22730],
  ])('%i×%i 窮舉：不會散開的有 %i 種，且列出的紗都能掀起', (warps, picks, expected) => {
```

4 × 4 的布面共有 2^16 = 65,536 種，五種尺寸合計 70,224 種，全部跑過。

這個測試從兩個方向夾住答案：

- 演算法說**會散開**時，用參考實作逐點確認列出的紗真的能掀起。
- 演算法說**不會散開**時，數量必須等於已知的數字。

前者抓「誤報」，後者抓「漏報」。只做其中一項，都有錯誤的實作能通過。

## 代表性測試二：模擬老師照著織

```ts
// tests/reference/reference.ts
export function weaveOnSinkingLoom(sheet: PaperSheet): Grid {
  const cloth: Grid = []
  for (const step of sheet.steps) {
    const tied = sheet.tie.get(step)
    if (!tied) throw new Error(`織布單沒有寫踏板 ${step} 要綁什麼`)
    const height = new Map<number, 'up' | 'down'>()
    for (let shaft = 1; shaft <= 8; shaft++) height.set(shaft, 'up')
    for (const shaft of tied) {
      if (!height.has(shaft)) throw new Error(`織機沒有第 ${shaft} 片綜`)
      height.set(shaft, 'down')
    }
    // ...
  }
  return cloth
}
```

函式只收 `PaperSheet`，也就是**紙上看得到的內容**。它不知道 `Draft`，也不知道編輯器的綁綜，只知道「綁住的會下沉」。

它用在兩個層級：

1. `tests/property/plan.test.ts`：1,500 組隨機設計，織出來的布必須與畫面正面逐格相同。
2. `tests/e2e/flow.e2e.ts`：從**列印頁面的文字**讀出表格，再拿去織。

第 2 項連「資料正確但畫面印錯」都能抓到，例如漏加一、欄位排錯。

**為什麼這個測試特別有價值**：一般的寫法是檢查「綁綜等於補集」，但那只是把程式再寫一次，若對沉綜的理解本身錯了，兩邊會一起錯。模擬織機檢查的是最終目的：布對不對。

## 值得注意的測試技巧

- **先確認前提成立。** 斷網測試會先發一個必定失敗的請求，確認真的斷網；否則測試可能在有網路的情況下通過。
- **壞檔案也是測試資料。** `tests/fixtures/wif/` 收錄順序錯亂、大小寫不同、色盤範圍 0–999、刻意寫壞的 WIF。
- **測試規則也要測試。** `tests/unit/forAll.test.ts` 確認失敗訊息裡的種子真的能重現同一個輸入。

## 覆蓋範圍與缺口

`src/core/` 的運算幾乎都有直接測試。下列部分沒有或只有間接測試：

| 缺口                                                | 現況                                               |
| --------------------------------------------------- | -------------------------------------------------- |
| 實體 iPad                                           | 只用 WebKit 與 iPad 尺寸模擬，效能與觸控手感未驗證 |
| 雙指縮放                                            | 沒有自動測試                                       |
| 實體藍牙踏板                                        | 只模擬鍵盤事件，假設它送出 `PageDown` 或 `PageUp`  |
| 實際印表機                                          | 只驗證列印頁內容，沒有驗證分頁與邊界               |
| `src/ui/editor/draw.ts`、`src/ui/editor/panels.tsx` | 只由端對端測試間接經過                             |
| 螢幕常亮                                            | 瀏覽器的核准規則由測試自行模擬，不是真實行為       |
| 覆蓋率數字                                          | 沒有設定覆蓋率工具，因此沒有數字                   |

## 建議補強（尚未實作）

1. **建議**在實體 iPad 上走一次完整流程，並記錄改一格綁綜的反應時間。
2. **建議**為雙指縮放加上端對端測試，或把手勢計算抽成純函式後做單元測試。
3. **建議**定期用隨機的 `LOOM_SEED` 跑性質測試，擴大涵蓋的案例。
4. **建議**用實際的織布軟體匯出幾份 WIF 當測試檔，目前的檔案是依規格自行撰寫的。
