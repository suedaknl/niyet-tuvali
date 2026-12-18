// =====================================================================
// golden-lib.js — Golden set karşılaştırma kuralları (test kahini)
// ---------------------------------------------------------------------
// Bu, derste anlatılan "türetilmiş kahin (golden file)". Beklenen çıktı
// golden.json'da; burada gerçek çıktıyı onunla kıyaslıyoruz.
//
// Kural seviyeleri:
//   - type        : KESİN eşleşmeli (yanlış kutu = başarısız)
//   - kilit alan  : tipe göre en önemli alan eşleşmeli
//                   (countdown -> tarih, clock -> saat dilimi, link -> alan adı,
//                    weather -> şehir, todo -> madde sayısı, chart -> sayılar)
//   - title/message/color: model her seferinde farklı kelime seçebilir;
//                   bunları insan kahini yargılar, otomatik testte bakmıyoruz.
// =====================================================================

import { createHash } from 'node:crypto';
import { stableStringify } from '../src/schema.js';

export const sha256 = (obj) => createHash('sha256').update(stableStringify(obj)).digest('hex');

const lower = (s) => String(s || '').toLocaleLowerCase('tr-TR').trim();

export function keyFieldCheck(expected, actual) {
  const e = expected.props || {};
  const a = actual.props || {};
  switch (expected.type) {
    case 'countdown':
      return { field: 'target(tarih)', ok: String(a.target || '').slice(0, 10) === e.target.slice(0, 10) };
    case 'clock':
      return { field: 'timezone', ok: a.timezone === e.timezone };
    case 'link': {
      const host = (u) => {
        try {
          return new URL(u).hostname.replace(/^www\./, '');
        } catch {
          return null;
        }
      };
      return { field: 'url(alan adı)', ok: host(a.url) === host(e.url) };
    }
    case 'weather':
      return { field: 'city', ok: lower(a.city) === lower(e.city) };
    case 'todo':
      return { field: 'items.length', ok: (a.items || []).length === e.items.length };
    case 'chart':
      return {
        field: 'data.values',
        ok: JSON.stringify((a.data || []).map((d) => d.value)) === JSON.stringify(e.data.map((d) => d.value)),
      };
    case 'note':
      return { field: 'text(boş değil)', ok: !!a.text };
    default:
      return { field: '-', ok: true };
  }
}

export function compareCase(expected, actual) {
  const typeOk = actual?.type === expected.type;
  const key = typeOk ? keyFieldCheck(expected, actual) : { field: '-', ok: false };
  return { typeOk, keyOk: key.ok, keyField: key.field, pass: typeOk && key.ok };
}
