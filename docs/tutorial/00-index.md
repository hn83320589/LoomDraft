# LoomDraft 教學文件

LoomDraft 是給手織工作室使用的純前端網頁：在電腦上設計組織圖，織之前先檢查浮線與分層，再把平板放在織機旁，逐緯照著踩。

- **技術棧**：TypeScript（strict）、React、Vite、Canvas 2D、Web Worker、IndexedDB、Service Worker；以 Vitest 與 Playwright 測試，部署在 GitHub Pages。
- **文件對應版本**：commit `531e14b`（2026-12-28）
- **線上版**：<https://hn83320589.github.io/LoomDraft/>

## 先記住這三件事

整個專案的設計幾乎都圍繞著它們：

1. **布面不儲存，只計算。** 真正保存的只有穿綜、綁綜、踏序，所以畫面上四區不可能互相矛盾。
2. **編輯器的綁綜與織布單的綁綜剛好相反。** 編輯器打勾代表經紗浮在正面；工作室的織機踩下時綜框會下沉，所以要綁的是沒打勾的那些。
3. **看得到的進度一定已經存好。** 織布模式先寫入資料庫，才更新畫面；寫入失敗時會明確提示。

## 閱讀路線

| 目標                   | 建議順序                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| 快速掌握（約 30 分鐘） | 本頁 → [03 架構設計](03-architecture.md) → [07 程式內容導讀](07-code-walkthrough.md)              |
| 完整學習               | 依編號閱讀；不熟織布術語時，先看[名詞對照表](glossary.md)                                         |
| 想學演算法             | [08 核心演算法](08-algorithms.md) → [12 延伸練習](12-exercises.md)                                |
| 想學如何證明程式是對的 | [09 測試](09-testing.md) → [11 的踩坑紀錄](11-tradeoffs-pitfalls.md#踩坑紀錄)                     |
| 想學離線與瀏覽器儲存   | [05 資料儲存設計](05-database.md) → [06 資料流](06-api-dataflow.md) → [10 部署](10-deployment.md) |
| 準備向別人介紹這個專案 | [01 需求分析](01-requirements.md) → [11 設計取捨](11-tradeoffs-pitfalls.md)                       |

## 章節清單

| 章節                    | 檔案                                                 | 狀態                                                          |
| ----------------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| 01 需求分析             | [01-requirements.md](01-requirements.md)             | 已產生                                                        |
| 02 系統分析             | [02-system-analysis.md](02-system-analysis.md)       | 已產生                                                        |
| 03 架構設計             | [03-architecture.md](03-architecture.md)             | 已產生                                                        |
| 04 技術選型             | [04-tech-stack.md](04-tech-stack.md)                 | 已產生                                                        |
| 05 資料儲存設計         | [05-database.md](05-database.md)                     | 已產生（以 IndexedDB 與專案檔格式取代關聯式資料庫）           |
| 06 輸入輸出介面與資料流 | [06-api-dataflow.md](06-api-dataflow.md)             | 已產生（沒有 HTTP API，改寫檔案格式、網址路由與 Worker 訊息） |
| 07 程式內容導讀         | [07-code-walkthrough.md](07-code-walkthrough.md)     | 已產生                                                        |
| 08 核心演算法           | [08-algorithms.md](08-algorithms.md)                 | 已產生                                                        |
| 09 測試                 | [09-testing.md](09-testing.md)                       | 已產生                                                        |
| 10 部署與環境設定       | [10-deployment.md](10-deployment.md)                 | 已產生                                                        |
| 11 設計取捨與踩坑紀錄   | [11-tradeoffs-pitfalls.md](11-tradeoffs-pitfalls.md) | 已產生                                                        |
| 12 延伸練習與自我檢核   | [12-exercises.md](12-exercises.md)                   | 已產生                                                        |
| 名詞對照表              | [glossary.md](glossary.md)                           | 已產生                                                        |

## 標記說明

凡是「為什麼這樣做」或「需求是什麼」的陳述，都標明來源：

> 📄 依據：有文件、commit 訊息、程式碼註解或開發對話可以對照。
> 🔍 推斷：從程式碼或行為推測，當初未必真的這樣想過。

「案件需求」指開發開始時提供的需求全文，它沒有放進 repo；整理後的版本在 `docs/superpowers/specs/2026-12-28-loomdraft-design.md`。

## 與既有文件的分工

| 文件                                                    | 回答的問題                                   |
| ------------------------------------------------------- | -------------------------------------------- |
| `README.md`                                             | 這是什麼、怎麼用、有什麼限制                 |
| `docs/superpowers/specs/2026-12-28-loomdraft-design.md` | 開發前決定了什麼                             |
| `docs/superpowers/plans/2026-12-28-loomdraft.md`        | 當時打算分幾步做                             |
| 本教學                                                  | 最後為什麼長這樣、程式碼怎麼讀、可以學到什麼 |

設計文件寫於開發前，細節可能與最後的程式不同，以程式碼為準。

## 修訂紀錄

| 日期       | 對應 commit | 更新內容       |
| ---------- | ----------- | -------------- |
| 2026-12-28 | `531e14b`   | 初版，全部章節 |

想加上自己的心得時，請用 `## 我的筆記` 當標題，日後更新文件時會原封不動保留。
