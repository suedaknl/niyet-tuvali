// Playwright testleri için sahte /api/widget ve sahte hava durumu.
// Gerçek Gemini'ye gitmeden, her seferinde AYNI cevabı veririz ->
// testler deterministik olur ve kota harcamaz.
import { readFileSync } from 'node:fs';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

export async function mockApi(page, { log } = {}) {
  await page.route('**/api/widget', async (route) => {
    const body = route.request().postDataJSON();
    log?.push(body);
    const intent = body.intent;

    if (/hata/i.test(intent)) {
      return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Yapay zekâ servisi hata verdi (HTTP 503).', code: 'UPSTREAM' }) });
    }
    if (/bozuk/i.test(intent)) {
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>bozuk</html>' });
    }
    // Düzenleme istekleri: mevcut kutuyu temel al
    if (body.current) {
      const cur = body.current;
      let next = { ...cur, message: 'Kutuyu güncelledim.' };
      if (/ilerleme/i.test(intent)) next.props = { ...cur.props, showProgress: true, start: '2026-12-01T09:00' };
      if (/büyüt/i.test(intent)) next = { ...next, w: Math.min(8, cur.w + 1), h: Math.min(6, cur.h + 1) };
      if (/mavi/i.test(intent)) next.color = 'blue';
      return route.fulfill({ json: { widget: next } });
    }
    const hit = golden.cases.find((c) => c.intent.toLowerCase() === intent.toLowerCase());
    const widget = hit ? hit.expected : { type: 'note', title: 'Not', message: 'Not olarak ekledim.', color: 'yellow', w: 3, h: 2, props: { text: intent } };
    return route.fulfill({ json: { widget } });
  });

  // Hava durumu (Open-Meteo) sahte cevapları
  await page.route('**/geocoding-api.open-meteo.com/**', (route) =>
    route.fulfill({ json: { results: [{ name: 'İstanbul', latitude: 41.01, longitude: 28.97 }] } }),
  );
  await page.route('**/api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: { temperature_2m: 9.4, weather_code: 2, wind_speed_10m: 14 },
        daily: { temperature_2m_max: [11.2], temperature_2m_min: [6.1] },
      },
    }),
  );
  return golden;
}

export async function login(page, user = 'sueda', pin = '1234') {
  await page.goto('/');
  await page.fill('#login-user', user);
  await page.fill('#login-pin', pin);
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector('#app-view:not([hidden])');
}

export async function create(page, intent, { accept = true } = {}) {
  await page.fill('#intent', intent);
  await page.click('#send');
  await page.waitForSelector('.card.preview');
  await page.click(`.card.preview [data-action=${accept ? 'accept' : 'reject'}]`);
  await page.waitForSelector('.card.preview', { state: 'detached' });
}
