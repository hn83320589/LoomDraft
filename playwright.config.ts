import { defineConfig, devices } from '@playwright/test'

const PORT = 4319

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/LoomDraft/`,
    trace: 'retain-on-failure',
    locale: 'zh-TW',
    // 找不到元素時盡早失敗，不必等到整個測試逾時。
    actionTimeout: 5_000,
  },
  // 測試正式建置的版本，離線支援才會啟用。
  webServer: {
    command: `npx vite build --logLevel warn && npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testMatch: /.*\.e2e\.ts/ },
    { name: 'webkit', use: { ...devices['iPad Pro 11 landscape'] }, testMatch: /.*\.e2e\.ts/ },
    {
      name: 'bench',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
      testMatch: /bench\.ts/,
    },
    {
      name: 'shots',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
      testMatch: /shots\.ts/,
    },
  ],
})
