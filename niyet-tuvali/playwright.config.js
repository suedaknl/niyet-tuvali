// Playwright ayarları: uçtan uca (e2e) ve ekran görüntüsü testleri.
// İlk kurulum (bir kere):  npm install  &&  npx playwright install chromium
// Çalıştırma:              npm run test:visual
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js/,
  timeout: 30000,
  fullyParallel: false,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } }, // %1 tolerans (font/GPU farkları)
  use: {
    baseURL: 'http://localhost:3100',
    viewport: { width: 1280, height: 800 },
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'node scripts/dev-server.js',
    env: { PORT: '3100', GEMINI_API_KEY: '' }, // gerçek API'ye gitmeyiz, testte sahte cevap veriyoruz
    url: 'http://localhost:3100',
    reuseExistingServer: true,
  },
});
