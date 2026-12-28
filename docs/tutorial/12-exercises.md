# 12 延伸練習與自我檢核

## 理解檢核

先自己回答，再展開答案。

**1. 編輯器的某個踏板打勾 1、3，布上只用到第 1～4 片綜。織布單會叫老師綁哪幾片？為什麼不是 2、4、5、6、7、8？**

<details>
<summary>答案</summary>

綁 2、4。這台織機綁住的綜框會下沉，所以要綁沒打勾的。第 5～8 片沒有穿經紗，綁了也沒有作用，因此只從實際使用的綜框中取補集。

見 `src/core/loom/plan.ts` 的 `buildWeavingPlan()` 與 [07 章](07-code-walkthrough.md#走讀二從設計到織布單)。
</details>

**2. 為什麼「不同的直行有幾種，就需要幾片綜」是最小值，不需要搜尋？**

<details>
<summary>答案</summary>

同一片綜上的經紗永遠一起動，直行必然相同，所以不可能更少；每種直行分配一片又一定做得到。上下界相等。

見 [08 章](08-algorithms.md#一反推最少的綜框與踏板)。
</details>

**3. 分層判斷中，為什麼每組 (a, b) 只需要檢查分數最高的紗？**

<details>
<summary>答案</summary>

a 與 b 固定時，上限 `a·n + b·m − a·b` 是定值，而只有可以掀起的紗組會達到上限。分數最高的 a 根與 b 根都達不到，其他組合更不可能。

見 [08 章](08-algorithms.md#二判斷布會不會散開)。
</details>

**4. 把 `Weave.tsx` 的 `target` 拿掉，改用 `pick + 1` 計算下一緯，會發生什麼事？**

<details>
<summary>答案</summary>

快速連按兩下時，第二下可能在第一次寫入完成前觸發，此時 `pick` 還是舊值，兩下只前進一緯。

見 `src/ui/weave/Weave.tsx` 的 `goTo()`。
</details>

**5. 沉綜的 WIF 檔案一緯踩兩個踏板時，為什麼必須先合併再反相？**

<details>
<summary>答案</summary>

補集的聯集不等於聯集的補集。先反相再合併，只要有任一踏板沒綁到某片綜，它就會被當成浮起。

見 `src/core/wif/read.ts` 的 `buildStructure()`。測試檔是 `tests/fixtures/wif/sinking-multi-treadle.wif`。
</details>

**6. 進度為什麼要存兩個指紋？只存一個會失去什麼？**

<details>
<summary>答案</summary>

`planPrint` 判斷設計有沒有改過，`wovenPrint` 判斷改的地方是否影響已織好的部分。只有前者，就無法告訴老師「已經織好的部分不受影響」；只有後者，就不會提醒後面的內容已經改過。

見 [05 章](05-database.md#用指紋判斷已織好的部分有沒有受影響)。
</details>

**7. 參考實作為什麼不能引用 `src` 的任何程式碼？**

<details>
<summary>答案</summary>

共用的函式如果有錯，兩邊會得到相同的錯誤答案，測試仍然通過。`tests/unit/independence.test.ts` 會檢查這件事。
</details>

## 動手練習

### 練習一：改成升綜織機（約 30 分鐘）

假設工作室換了踩下會**提起**綜框的織機。需要改哪些地方？

- **提示 1**：先猜一下要改幾個檔案，再用 `getTie` 搜尋驗證。
- **提示 2**：先改 `tests/reference/reference.ts` 的模擬織機，看哪些測試失敗，再改產品程式碼。
- **想一想**：WIF 的匯入匯出需要改嗎？介面上有哪些說明文字要改？

### 練習二：加上「整塊布左右鏡射」（約 1 小時）

- **先看現況**：`src/core/draft/select.ts` 的 `mirror()` 已經能翻轉「選取範圍」。這個練習是一次翻轉整份設計。
- **提示 1**：左右鏡射只需要反轉穿綜與經紗顏色，不必動綁綜。先想清楚為什麼。
- **提示 2**：放在 `src/core/draft/edit.ts`，寫成 `Draft → Draft` 的純函式。
- **提示 3**：好的性質測試：鏡射兩次等於原本；鏡射後的布面等於原布面每一列反轉。

### 練習三：改寫分層演算法（約 2 小時）

用有向圖的強連通分量重新實作 `findLiftable()`，再與現有版本比對。

- **提示 1**：每根紗是節點；交叉點上「甲壓住乙」就加一條邊，由乙指向甲，代表「掀起乙就必須一起掀起甲」。
- **提示 2**：沒有邊離開的強連通分量，就是可以掀起的一組。
- **提示 3**：`tests/property/analyze.test.ts` 的窮舉測試可以直接拿來驗證。
- **想一想**：兩種做法找到的那一組紗一定相同嗎？比對時該比什麼？

### 練習四：重現一次性質測試失敗（約 15 分鐘）

故意把 `src/core/analyze/floats.ts` 中的 `length <= limit` 改成 `length < limit`，執行 `npm test`，再用訊息中的 `LOOM_SEED` 與 `LOOM_CASE` 單獨重現。完成後記得還原。

- **預期結果**：浮線相關的測試會失敗，其中只有性質測試會印出種子與案例。
- **想一想**：失敗訊息足夠讓你找到原因嗎？還缺什麼資訊？

## 延伸學習

| 主題               | 搜尋關鍵字                                                                       |
| ------------------ | -------------------------------------------------------------------------------- |
| 分層判斷的理論     | `Clapham when a fabric hangs together`、`isonemal fabrics`                       |
| 失敗函數與字串週期 | `KMP failure function`、`border and period of a string`                          |
| 位元技巧           | `Hacker's Delight`、`bit-parallel algorithms`                                    |
| 影像縮小與假條紋   | `aliasing moire downsampling`、`cubic B-spline filter`、`gamma-correct resizing` |
| 性質測試           | `property-based testing`、`test oracle problem`、`fast-check`                    |
| 離線網頁           | `service worker lifecycle`、`Cache API ignoreVary`                               |
| 瀏覽器儲存         | `IndexedDB transaction durability`、`storage eviction`                           |
| 織物結構           | `weaving draft tie-up threading treadling`、`WIF 1.1 specification`              |
