// Golden set "tekrar oynatma" testi (çevrimdışı, ücretsiz, her commit'te çalışır).
// Modelin cevabı yerine golden.json'daki beklenen çıktıyı veriyoruz ve
// tüm boru hattının (istek -> cevap okuma -> şema -> kıyas) doğru
// çalıştığını kontrol ediyoruz. Gerçek modelle ölçüm: npm run eval
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateWidget } from '../src/llm.js';
import { compareCase, sha256 } from './golden-lib.js';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

const replay = (obj) => async () => ({
  ok: true,
  status: 200,
  json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }),
});

for (const c of golden.cases) {
  test(`golden ${c.id}: "${c.intent}" -> ${c.expected.type}`, async () => {
    const run1 = await generateWidget({ intent: c.intent, now: golden.now, apiKey: 'k', fetchImpl: replay(c.expected) });
    const run2 = await generateWidget({ intent: c.intent, now: golden.now, apiKey: 'k', fetchImpl: replay(c.expected) });
    const cmp = compareCase(c.expected, run1);
    assert.ok(cmp.typeOk, 'type eşleşmedi');
    assert.ok(cmp.keyOk, `kilit alan eşleşmedi: ${cmp.keyField}`);
    assert.equal(sha256(run1), sha256(run2), 'iki çalıştırmanın hash değeri farklı');
  });
}

test('kahin kendini test eder: bilerek bozulan çıktı YAKALANIR (bilinen-kötü)', () => {
  const c = golden.cases.find((x) => x.id === 'g04'); // Tokyo saati
  const wrongType = { ...c.expected, type: 'note', props: { text: 'Tokyo' } };
  const wrongZone = { ...c.expected, props: { timezone: 'Europe/Istanbul' } };
  assert.equal(compareCase(c.expected, wrongType).pass, false);
  assert.equal(compareCase(c.expected, wrongZone).pass, false);
  assert.equal(compareCase(c.expected, c.expected).pass, true);
});
