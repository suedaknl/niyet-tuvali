// Şema doğrulayıcı testleri: bilinen-iyi ve bilinen-kötü girdiler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateWidget, parseAndValidate, isSafeUrl, stableStringify } from '../src/schema.js';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

test('golden.json içindeki 10 beklenen kutunun hepsi şemaya uyar', () => {
  assert.equal(golden.cases.length, 10);
  for (const c of golden.cases) {
    const r = validateWidget(c.expected);
    assert.ok(r.ok, `${c.id}: ${r.errors?.join(', ')}`);
    assert.equal(r.value.type, c.expected.type);
  }
});

test('bilinen-kötü: katalogda olmayan tip reddedilir', () => {
  const r = validateWidget({ type: 'iframe', title: 'x', message: '', color: 'blue', w: 2, h: 2, props: {} });
  assert.equal(r.ok, false);
});

test('bilinen-kötü: bozuk JSON metni çökertmez, hata döner', () => {
  for (const s of ['', 'merhaba', '{"type":', '<div>kutu</div>', 'null', '[]']) {
    const r = parseAndValidate(s);
    assert.equal(r.ok, false, `kabul edilmemeliydi: ${s}`);
  }
});

test('bilinen-kötü: javascript: linki (XSS denemesi) reddedilir', () => {
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>'), false);
  assert.equal(isSafeUrl('https://github.com'), true);
  const r = validateWidget({ type: 'link', title: 'x', message: '', color: 'blue', w: 2, h: 1, props: { url: 'javascript:alert(1)' } });
  assert.equal(r.ok, false);
});

test('bilinen-kötü: geçersiz tarih ve saat dilimi reddedilir', () => {
  const base = { title: 't', message: '', color: 'blue', w: 3, h: 2 };
  assert.equal(validateWidget({ ...base, type: 'countdown', props: { target: 'yarın' } }).ok, false);
  assert.equal(validateWidget({ ...base, type: 'clock', props: { timezone: 'Mars/Olympus' } }).ok, false);
  assert.equal(validateWidget({ ...base, type: 'chart', props: { data: [{ label: 'a', value: 'çok' }] } }).ok, false);
});

test('sınırlar uygulanır: dev boyut kırpılır, uzun başlık kısaltılır, bilinmeyen renk sarı olur', () => {
  const r = validateWidget({ type: 'note', title: 'x'.repeat(200), message: 'm', color: 'neon', w: 99, h: -4, props: { text: 'a' } });
  assert.ok(r.ok);
  assert.equal(r.value.w, 8);
  assert.equal(r.value.h, 1);
  assert.equal(r.value.title.length, 60);
  assert.equal(r.value.color, 'yellow');
});

test('model metni HTML içerse bile olduğu gibi METİN olarak saklanır (çalıştırılmaz)', () => {
  const r = validateWidget({ type: 'note', title: '<img src=x onerror=alert(1)>', message: '', color: 'blue', w: 3, h: 2, props: { text: '<script>alert(1)</script>' } });
  assert.ok(r.ok);
  // widgets.js bunu textContent ile yazar; burada sadece içeriğin bozulmadan taşındığını görüyoruz.
  assert.equal(r.value.props.text, '<script>alert(1)</script>');
});

test('stableStringify anahtar sırasından bağımsızdır (determinizm)', () => {
  assert.equal(stableStringify({ b: 1, a: [{ y: 2, x: 1 }] }), stableStringify({ a: [{ x: 1, y: 2 }], b: 1 }));
});
