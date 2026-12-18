// Uçtan uca testler: Z1–Z9 zorunlu özelliklerini gerçek bir tarayıcıda dener.
// Yapay zekâ cevapları sahte (tests/mock-api.js), geri kalan her şey gerçek.
import { test, expect } from '@playwright/test';
import { mockApi, login, create } from './mock-api.js';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T16:00:00+03:00'));
});

test('Z1+Z2: giriş yapınca boş tuval; yanlış PIN reddedilir; kullanıcılar birbirinin tuvalini görmez', async ({ page }) => {
  await mockApi(page);
  await login(page, 'sueda', '1234');
  await expect(page.locator('.card')).toHaveCount(0);
  await expect(page.locator('#empty-hint')).toBeVisible();
  await create(page, 'Tokyo\'da saat kaç onu göster');
  await expect(page.locator('.card')).toHaveCount(1);

  await page.click('#logout');
  await page.fill('#login-user', 'sueda');
  await page.fill('#login-pin', '9999');
  await page.click('#login-form button[type=submit]');
  await expect(page.locator('#login-error')).toHaveText('PIN yanlış.');

  await page.fill('#login-user', 'baska');
  await page.fill('#login-pin', '5555');
  await page.click('#login-form button[type=submit]');
  await expect(page.locator('.card')).toHaveCount(0); // başka kullanıcının tuvali boş
});

test('Z3+Z4: niyetten kutu önizlemesi, Evet saklar, Hayır atar', async ({ page }) => {
  const log = [];
  await mockApi(page, { log });
  await login(page);

  await page.fill('#intent', 'Final sınavıma geri sayım koy, 15 Ocak saat 09:00');
  await page.click('#send');
  const preview = page.locator('.card.preview');
  await expect(preview).toContainText('Saklayayım mı?');
  await expect(preview).toContainText('27 gün');
  expect(log[0].now).toMatch(/^2026-12-18T16:00:00\+03:00/); // "şu an" parametre olarak gitti
  await preview.locator('[data-action=reject]').click();
  await expect(page.locator('.card')).toHaveCount(0);

  await create(page, 'Final sınavıma geri sayım koy, 15 Ocak saat 09:00');
  await expect(page.locator('.card[data-type=countdown]')).toHaveCount(1);
});

test('Z5: kutu sürüklenir ve boyutlandırılır, yeni konum kaydedilir', async ({ page }) => {
  await mockApi(page);
  await login(page);
  await create(page, 'Bana bir not bırak: su içmeyi unutma');
  const card = page.locator('.card').first();
  const before = await card.boundingBox();

  const head = card.locator('.card-head');
  const hb = await head.boundingBox();
  await page.mouse.move(hb.x + 40, hb.y + 15);
  await page.mouse.down();
  await page.mouse.move(hb.x + 40 + 430, hb.y + 15 + 180, { steps: 8 });
  await page.mouse.up();

  const grip = card.locator('.card-resize');
  const gb = await grip.boundingBox();
  await page.mouse.move(gb.x + 8, gb.y + 8);
  await page.mouse.down();
  await page.mouse.move(gb.x + 8 + 210, gb.y + 8 + 90, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);

  const after = await card.boundingBox();
  expect(after.x).toBeGreaterThan(before.x + 300);
  expect(after.y).toBeGreaterThan(before.y + 100);
  expect(after.width).toBeGreaterThan(before.width + 150);

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nt:canvas:sueda')).items[0]);
  expect(saved.x).toBeGreaterThan(0);
  expect(saved.y).toBeGreaterThan(0);
  expect(saved.w).toBeGreaterThan(3);
});

test('Z6: kutu yeni istekle iyileştirilir ve silinir', async ({ page }) => {
  await mockApi(page);
  await login(page);
  await create(page, 'Final sınavıma geri sayım koy, 15 Ocak saat 09:00');
  await page.locator('.card [data-action=edit]').click();
  await expect(page.locator('#edit-chip')).toContainText('Düzenleniyor');
  await page.fill('#intent', 'geri sayıma ilerleme çubuğu ekle');
  await page.click('#send');
  await expect(page.locator('.card.preview')).toContainText('Bu hâliyle güncelleyeyim mi?');
  await page.locator('.card.preview [data-action=accept]').click();
  await expect(page.locator('.card .w-progress')).toHaveCount(1);
  await expect(page.locator('.card')).toHaveCount(1); // kopya değil, aynı kutu güncellendi

  page.once('dialog', (d) => d.accept());
  await page.locator('.card [data-action=delete]').click();
  await expect(page.locator('.card')).toHaveCount(0);
});

test('Z7: sayfa yenilenince ve tekrar girişte kutular aynı yerde ve boyutta', async ({ page }) => {
  await mockApi(page);
  await login(page);
  for (const i of ['Bana bir not bırak: su içmeyi unutma', 'Tokyo\'da saat kaç onu göster', 'Market listesi yap: süt, ekmek, yumurta']) {
    await create(page, i);
  }
  const snap = async () =>
    page.$$eval('.card', (cs) => cs.map((c) => [c.dataset.type, c.style.left, c.style.top, c.style.width, c.style.height].join('|')));
  const before = await snap();
  await page.reload();
  await page.waitForSelector('.card');
  expect(await snap()).toEqual(before);
  await page.click('#logout');
  await login(page);
  expect(await snap()).toEqual(before);
});

test('Z9: API hatası, bozuk cevap ve bozuk kayıt sayfayı çökertmez', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockApi(page);
  await login(page);

  await page.fill('#intent', 'hata ver');
  await page.click('#send');
  await expect(page.locator('#toast')).toContainText('hata verdi');

  await page.fill('#intent', 'bozuk cevap');
  await page.click('#send');
  await expect(page.locator('#toast')).toContainText('beklenmedik');

  await page.fill('#intent', 'Bana pizza sipariş et');
  await page.click('#send');
  await expect(page.locator('#toast')).toContainText('Sipariş veremiyorum');
  await expect(page.locator('.card.preview')).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('nt:canvas:sueda', '{"items":[{"id":"x","def":{"type":"link","props":{"url":"javascript:alert(1)"}}}]}'));
  await page.reload();
  await expect(page.locator('#toast')).toContainText('bozuk veri');
  await expect(page.locator('.card')).toHaveCount(0);

  // Sayfa hâlâ çalışıyor
  await create(page, 'Tokyo\'da saat kaç onu göster');
  await expect(page.locator('.card')).toHaveCount(1);
  expect(errors).toEqual([]);
});
