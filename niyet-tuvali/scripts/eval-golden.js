// =====================================================================
// scripts/eval-golden.js — GERÇEK modelle golden set ölçümü
// ---------------------------------------------------------------------
// Kullanım:  npm run eval     (.env içinde GEMINI_API_KEY olmalı)
//
// Her niyet için Gemini'yi İKİ KEZ çağırır:
//   1) type doğru mu?        (golden'daki beklenen tip)
//   2) kilit alan doğru mu?  (tarih, saat dilimi, şehir...)
//   3) iki çalıştırmanın SHA-256 hash'i aynı mı? (determinizm)
// Sonucu tests/eval-results.md dosyasına yazar -> README'ye kopyala.
// Ücretsiz kota dakikada sınırlı olduğu için çağrılar arasında bekler.
// =====================================================================

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { generateWidget, DEFAULT_MODEL } from '../src/llm.js';
import { compareCase, sha256 } from '../tests/golden-lib.js';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
if (!apiKey) {
  console.error('GEMINI_API_KEY yok. .env dosyası oluştur (bkz. .env.example).');
  process.exit(1);
}

const golden = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = [];
let typeOk = 0, keyOk = 0, detOk = 0, totalMs = 0, calls = 0;

for (const c of golden.cases) {
  const runs = [];
  for (let i = 0; i < 2; i++) {
    const t0 = Date.now();
    try {
      runs.push(await generateWidget({ intent: c.intent, now: golden.now, apiKey, model }));
    } catch (e) {
      runs.push({ error: `${e.code || 'ERR'}: ${e.message}` });
    }
    totalMs += Date.now() - t0;
    calls++;
    await sleep(4500); // ücretsiz katman: dakikada ~15 istek
  }
  const [a, b] = runs;
  const cmp = a.error ? { typeOk: false, keyOk: false, keyField: '-' } : compareCase(c.expected, a);
  const det = !a.error && !b.error && sha256(a) === sha256(b);
  typeOk += cmp.typeOk ? 1 : 0;
  keyOk += cmp.keyOk ? 1 : 0;
  detOk += det ? 1 : 0;
  rows.push(
    `| ${c.id} | ${c.intent} | ${c.expected.type} | ${a.error ? a.error : a.type} | ${cmp.typeOk ? '✅' : '❌'} | ${cmp.keyField} ${cmp.keyOk ? '✅' : '❌'} | ${det ? '✅' : '❌'} |`,
  );
  console.log(rows.at(-1));
}

const n = golden.cases.length;
const md = `# Golden set ölçümü (gerçek model)

- Tarih: ${new Date().toISOString()}
- Model: \`${model}\`, temperature 0, seed 42
- Sabit "şu an": \`${golden.now}\`

| id | niyet | beklenen | gelen | type | kilit alan | 2 çalıştırma aynı hash |
|---|---|---|---|---|---|---|
${rows.join('\n')}

**Özet:** type doğruluğu **${typeOk}/${n}**, kilit alan **${keyOk}/${n}**, determinizm (aynı hash) **${detOk}/${n}**.
Ortalama yanıt süresi: ${Math.round(totalMs / calls)} ms (${calls} çağrı).
`;
writeFileSync(new URL('../tests/eval-results.md', import.meta.url), md);
console.log('\n' + md);
console.log('Sonuç tests/eval-results.md dosyasına yazıldı.');
