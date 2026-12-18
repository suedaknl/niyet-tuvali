// LLM çağrısı ve API fonksiyonu testleri — gerçek internete ÇIKMADAN.
// fetch yerine sahte (mock) fonksiyonlar veriyoruz: hata senaryolarını
// (zaman aşımı, kota, bozuk çıktı) her seferinde aynı şekilde üretebiliyoruz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRequestBody, generateWidget, WidgetError } from '../src/llm.js';
import handler from '../api/widget.js';
import { sha256 } from './golden-lib.js';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
const NOW = golden.now;

// Gemini cevabı gibi görünen sahte bir Response
const geminiReply = (text, status = 200) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
});

test('istek deterministik: temperature 0, seed 42, JSON şeması, sabit model', () => {
  const b = buildRequestBody({ intent: 'x', now: NOW });
  assert.equal(b.generationConfig.temperature, 0);
  assert.equal(b.generationConfig.seed, 42);
  assert.equal(b.generationConfig.responseMimeType, 'application/json');
  assert.ok(b.generationConfig.responseSchema.properties.type.enum.includes('countdown'));
});

test('aynı girdi -> birebir aynı istek gövdesi (hash eşit), farklı girdi -> farklı', () => {
  const a = sha256(buildRequestBody({ intent: 'Tokyo saati', now: NOW }));
  const b = sha256(buildRequestBody({ intent: 'Tokyo saati', now: NOW }));
  const c = sha256(buildRequestBody({ intent: 'Tokyo saati', now: '2027-01-01T00:00:00+03:00' }));
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('düzenleme isteğinde mevcut kutu prompta eklenir', () => {
  const current = { type: 'countdown', title: 'Final', props: { target: '2027-01-15T09:00' } };
  const b = buildRequestBody({ intent: 'ilerleme çubuğu ekle', current, now: NOW });
  assert.match(b.contents[0].parts[0].text, /MEVCUT KUTU/);
  assert.match(b.contents[0].parts[0].text, /2027-01-15T09:00/);
});

test('geçerli model cevabı doğrulanıp döner', async () => {
  const exp = golden.cases[0].expected;
  const w = await generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: geminiReply(JSON.stringify(exp)) });
  assert.equal(w.type, 'countdown');
  assert.equal(w.props.target, '2027-01-15T09:00');
});

async function expectCode(promise, code) {
  await assert.rejects(promise, (e) => e instanceof WidgetError && e.code === code);
}

test('Z9: API anahtarı yoksa anlaşılır hata', async () => {
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: '' }), 'NO_KEY');
});

test('Z9: zaman aşımı -> TIMEOUT', async () => {
  const slow = (url, opts) =>
    new Promise((_, rej) => opts.signal.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' }))));
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: slow, timeoutMs: 50 }), 'TIMEOUT');
});

test('Z9: kota aşımı (429) -> RATE_LIMIT', async () => {
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: geminiReply('', 429) }), 'RATE_LIMIT');
});

test('Z9: sunucu hatası (500) -> UPSTREAM', async () => {
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: geminiReply('', 500) }), 'UPSTREAM');
});

test('Z9: ağ kopması -> NETWORK', async () => {
  const boom = async () => {
    throw new TypeError('fetch failed');
  };
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: boom }), 'NETWORK');
});

test('Z9: bozuk / şemaya uymayan çıktı -> SCHEMA', async () => {
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: geminiReply('{"type":"countdown"') }), 'SCHEMA');
  await expectCode(
    generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: geminiReply('{"type":"link","title":"x","message":"","color":"blue","w":2,"h":1,"props":{"url":"javascript:alert(1)"}}') }),
    'SCHEMA',
  );
});

test('Z9: boş cevap -> EMPTY', async () => {
  const empty = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'SAFETY' }] }) });
  await expectCode(generateWidget({ intent: 'x', now: NOW, apiKey: 'k', fetchImpl: empty }), 'EMPTY');
});

// ---- api/widget.js (Vercel fonksiyonu) ----
function fakeRes() {
  const r = { code: 0, body: null, headers: {} };
  r.setHeader = (k, v) => (r.headers[k] = v);
  r.status = (c) => ((r.code = c), r);
  r.json = (b) => ((r.body = b), r);
  return r;
}

test('API: GET reddedilir (405)', async () => {
  const res = fakeRes();
  await handler({ method: 'GET' }, res);
  assert.equal(res.code, 405);
});

test('API: boş niyet 400, çok uzun niyet 400, bozuk gövde 400', async () => {
  for (const body of [{ intent: '   ' }, { intent: 'a'.repeat(301) }, '{bozuk', null]) {
    const res = fakeRes();
    await handler({ method: 'POST', body }, res);
    assert.equal(res.code, 400, JSON.stringify(body));
    assert.ok(res.body.error);
  }
});

test('API: anahtar yoksa 500 ve Türkçe mesaj (sayfa çökmez)', async () => {
  const old = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const res = fakeRes();
  await handler({ method: 'POST', body: { intent: 'Tokyo saati' } }, res);
  assert.equal(res.code, 500);
  assert.equal(res.body.code, 'NO_KEY');
  if (old) process.env.GEMINI_API_KEY = old;
});
