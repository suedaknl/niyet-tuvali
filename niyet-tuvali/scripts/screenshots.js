// =====================================================================
// scripts/screenshots.js — README için ekran görüntülerini üretir
// Kullanım: npm run screenshots   (docs/screenshots/ içine yazar)
// Yapay zekâ cevapları sahte (tests/mock-api.js) -> her seferinde aynı.
// =====================================================================
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { mockApi, login, create } from '../tests/mock-api.js';

const PORT = 3200;
const server = spawn(process.execPath, ['scripts/dev-server.js'], { env: { ...process.env, PORT: String(PORT), GEMINI_API_KEY: '' } });
await new Promise((r) => server.stdout.once('data', r));

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, baseURL: `http://localhost:${PORT}`, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
await page.clock.setFixedTime(new Date('2026-12-18T16:00:00+03:00'));
await mockApi(page);
const out = (n) => `docs/screenshots/${n}.png`;
const still = () => page.addStyleTag({ content: '*{transition:none!important;animation:none!important;caret-color:transparent!important}' });

await page.goto('/');
await page.screenshot({ path: out('0-giris') });

await login(page, 'sueda', '1234');
await page.waitForTimeout(4500); // hoş geldin bildirimi kaybolsun
await still();
await page.screenshot({ path: out('1-bos-tuval') });

await page.fill('#intent', 'Final sınavıma geri sayım koy, 15 Ocak saat 09:00');
await page.click('#send');
await page.waitForSelector('.card.preview');
await page.screenshot({ path: out('2-saklayayim-mi') });
await page.click('.card.preview [data-action=accept]');

for (const i of [
  'Bugünkü yapılacaklarım: çamaşır, nümerik çalış, annemi ara',
  'İstanbul hava durumu',
  "Tokyo'da saat kaç onu göster",
  'Bu haftaki çalışma saatlerim: pazartesi 2, salı 3, çarşamba 1, perşembe 4, cuma 2',
  'Bana bir not bırak: su içmeyi unutma',
  'GitHub profilime kısayol: github.com/suedaknl',
]) await create(page, i);

// Düzenleme: geri sayıma ilerleme çubuğu
await page.locator('.card[data-type=countdown] [data-action=edit]').click();
await page.fill('#intent', 'geri sayıma ilerleme çubuğu ekle');
await page.click('#send');
await page.waitForSelector('.card.preview');
await page.screenshot({ path: out('3-duzenleme-onizleme') });
await page.click('.card.preview [data-action=accept]');
await page.locator('.card[data-type=todo] input[type=checkbox]').first().check();
await page.waitForTimeout(4500);
await page.screenshot({ path: out('4-dolu-tuval') });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await page.screenshot({ path: out('5-mobil') });

await browser.close();
server.kill();
console.log('Ekran görüntüleri docs/screenshots/ içinde.');
