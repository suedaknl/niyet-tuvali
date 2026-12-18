// Ekran görüntüsü (snapshot) testi: sabit bir tuval durumu her seferinde
// piksel olarak aynı görünmeli. Saat sabit, hava durumu sahte, kutular
// localStorage'a doğrudan yazılıyor -> girdi tamamen sabit (determinizm).
// İlk çalıştırmada "altın" görüntü oluşur (tests/visual.spec.js-snapshots/),
// sonraki çalıştırmalar onunla kıyaslanır.
import { test, expect } from '@playwright/test';
import { mockApi } from './mock-api.js';

const FIXED_CANVAS = {
  version: 1,
  items: [
    { id: 'a', x: 0, y: 0, w: 3, h: 2, createdAt: '2026-12-01T09:00:00+03:00', def: { type: 'countdown', title: 'Final Sınavı', message: '', color: 'pink', w: 3, h: 2, props: { target: '2027-01-15T09:00', showProgress: true, start: '2026-12-01T09:00' } } },
    { id: 'b', x: 3, y: 0, w: 3, h: 3, def: { type: 'todo', title: 'Bugün Yapılacaklar', message: '', color: 'green', w: 3, h: 3, props: { items: [{ label: 'Çamaşır', done: true }, { label: 'Nümerik çalış', done: false }, { label: 'Annemi ara', done: false }] } } },
    { id: 'c', x: 6, y: 0, w: 2, h: 1, def: { type: 'clock', title: 'Tokyo Saati', message: '', color: 'purple', w: 2, h: 1, props: { timezone: 'Asia/Tokyo' } } },
    { id: 'd', x: 8, y: 0, w: 4, h: 3, def: { type: 'chart', title: 'Haftalık Çalışma', message: '', color: 'blue', w: 4, h: 3, props: { data: [{ label: 'Pzt', value: 2 }, { label: 'Sal', value: 3 }, { label: 'Çar', value: 1 }, { label: 'Per', value: 4 }, { label: 'Cum', value: 2 }] } } },
    { id: 'e', x: 0, y: 2, w: 3, h: 2, def: { type: 'note', title: 'Hatırlatma', message: '', color: 'yellow', w: 3, h: 2, props: { text: 'Su içmeyi unutma!' } } },
    { id: 'f', x: 6, y: 1, w: 2, h: 1, def: { type: 'link', title: 'GitHub', message: '', color: 'gray', w: 2, h: 1, props: { url: 'https://github.com/suedaknl' } } },
  ],
};

test('sabit tuval durumu altın ekran görüntüsüyle aynı', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T16:00:00+03:00'));
  await mockApi(page);
  await page.goto('/');
  // Kullanıcıyı ve tuvali doğrudan yaz (giriş ekranını atla)
  await page.evaluate((canvas) => {
    localStorage.setItem('nt:users', JSON.stringify({ sueda: 'x' }));
    localStorage.setItem('nt:session', JSON.stringify('sueda'));
    localStorage.setItem('nt:canvas:sueda', JSON.stringify(canvas));
  }, FIXED_CANVAS);
  await page.reload();
  await page.waitForSelector('.card[data-type=countdown]');
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important;caret-color:transparent!important}' });
  await expect(page).toHaveScreenshot('dolu-tuval.png');
});

export { FIXED_CANVAS };
