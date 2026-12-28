# 10 部署與環境設定

整個系統只有靜態檔案，部署在 GitHub Pages，沒有伺服器、資料庫或密鑰。

## 環境需求

| 項目              | 需求                     | 用途                           |
| ----------------- | ------------------------ | ------------------------------ |
| Node.js           | 22.12 以上（CI 使用 24） | 建置與測試                     |
| Playwright 瀏覽器 | Chromium、WebKit         | 端對端測試                     |
| ffmpeg            | 選用                     | 只有重新產生 README 動畫時需要 |

## 本機啟動

```bash
git clone https://github.com/hn83320589/LoomDraft.git
cd LoomDraft
npm install
npm run dev
```

| 模式       | 指令                                     | 網址路徑    | 離線支援 |
| ---------- | ---------------------------------------- | ----------- | -------- |
| 開發       | `npm run dev`                            | /           | 無       |
| 預覽正式版 | `npm run build` 後執行 `npm run preview` | /LoomDraft/ | 有       |

要測試離線功能，一定要用第二種。

## 設定項

沒有環境變數檔，也不需要任何環境變數就能執行。可調整的設定都在程式碼裡：

| 設定                     | 位置                          | 說明                               |
| ------------------------ | ----------------------------- | ---------------------------------- |
| `base`                   | `vite.config.ts`              | 部署的子路徑，必須與 repo 名稱相同 |
| `STUDIO_LOOM`            | `src/core/draft/types.ts`     | 織機規格：8 片綜、10 踏板          |
| `MAX_WARPS`、`MAX_PICKS` | `src/core/draft/types.ts`     | 布面上限                           |
| `DEFAULT_FLOAT_LIMIT`    | `src/core/project/project.ts` | 新專案的浮線上限                   |
| `HISTORY_LIMIT`          | `src/state/history.ts`        | 復原步數                           |

以下環境變數只供測試使用：

| 變數                     | 用途                   |
| ------------------------ | ---------------------- |
| `LOOM_SEED`、`LOOM_CASE` | 重現性質測試的失敗案例 |
| `SHOTS_DIR`              | 截圖的輸出目錄         |

## 建置做了什麼

1. `npm run typecheck` 依序檢查三個 tsconfig。`tsconfig.core.json` 不含 DOM 型別，所以 `src/core/` 若誤用瀏覽器 API，建置就會失敗。
2. Vite 打包頁面與 Worker，檔名帶內容雜湊。
3. `offline()` 外掛產生 `sw.js`，填入檔案清單與版本：

```ts
// vite.config.ts
this.emitFile({
  type: 'asset',
  fileName: 'sw.js',
  source: readFileSync('src/pwa/sw.js', 'utf8')
    .replace('__VERSION__', hash.digest('hex').slice(0, 12))
    .replace('__FILES__', JSON.stringify([...new Set(files)])),
})
```

版本取自**全部內容的雜湊**，而不是時間或版本號。內容沒變時重新部署，使用者不會看到多餘的「有新版本」。

## CI/CD

這張圖的重點：部署必須等兩個檢查都通過，而且只有推送到 main 才會執行。

```mermaid
flowchart LR
  P["推送到 main 或開 PR"] --> C["check：lint、型別、單元測試"]
  P --> E["e2e：Chromium 與 WebKit"]
  C --> D{"是推送到 main？"}
  E --> D
  D -- "是" --> B["deploy：建置並發布到 GitHub Pages"]
  D -- "否" --> X["結束"]
```

設定檔是 `.github/workflows/ci.yml`。幾個設計：

- **`check` 與 `e2e` 平行執行**，不必等快的跑完才開始慢的。
- **`concurrency` 取消舊的執行**：連續推送時只跑最新的。
- **權限最小化**：預設只能讀取，只有 `deploy` 能寫入 Pages。
- **e2e 失敗時上傳報告**，可以下載後查看失敗的操作過程。

部署失敗要回復時，在本機 `git revert` 有問題的 commit 再推送即可。

## 更新如何到達使用者

1. 使用者開啟網頁，瀏覽器在背景比對 `sw.js`。
2. 內容不同時，下載全部新檔案，但**不啟用**。
3. 首頁顯示「有新版本」，使用者按下後才切換。

所以部署完成後，使用者第一次開啟看到的仍是舊版，這是正常的。

## 常見的啟動錯誤

| 現象                            | 原因                              | 處理                                     |
| ------------------------------- | --------------------------------- | ---------------------------------------- |
| 安裝或啟動時提示 Node 版本不符  | Node 低於 22.12                   | 升級 Node                                |
| 預覽時開啟 `/` 看不到頁面       | 正式版的路徑是 /LoomDraft/        | 開啟指令印出的完整網址                   |
| fork 後改了 repo 名稱，頁面空白 | `base` 與新名稱不同               | 修改 `vite.config.ts`                    |
| e2e 說找不到瀏覽器              | 沒有安裝 Playwright 瀏覽器        | `npx playwright install chromium webkit` |
| e2e 說連接埠 4319 已被使用      | 上一次的預覽伺服器還在執行        | 關閉該程序再執行                         |
| 開發模式無法離線使用            | Service Worker 只在正式建置中產生 | 改用預覽模式                             |
