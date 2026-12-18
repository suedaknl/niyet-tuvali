// =====================================================================
// layout.js — Tuval ızgarası hesapları (SAF fonksiyonlar)
// ---------------------------------------------------------------------
// Ekrana hiç dokunmaz; sadece {x, y, w, h} sayılarıyla çalışır.
// Bu yüzden testi çok kolay (tests/layout.test.js).
// Izgara: 12 sütun, satır sayısı sınırsız (aşağı doğru uzar).
// =====================================================================

import { LIMITS } from './schema.js';

// İki kutu üst üste biniyor mu?
export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Kutuyu ızgaranın içinde tut (sağdan taşmasın, eksiye gitmesin).
export function clampRect(r, cols = LIMITS.cols) {
  const w = Math.min(Math.max(r.w, LIMITS.minW), Math.min(LIMITS.maxW, cols));
  const h = Math.min(Math.max(r.h, LIMITS.minH), LIMITS.maxH);
  const x = Math.min(Math.max(0, Math.round(r.x)), cols - w);
  const y = Math.max(0, Math.round(r.y));
  return { ...r, x, y, w, h };
}

// Yeni bir w x h kutu için ilk boş yeri bul (yukarıdan aşağı, soldan sağa).
export function findFreeSpot(items, w, h, cols = LIMITS.cols) {
  w = Math.min(w, cols);
  for (let y = 0; y < 1000; y++) {
    for (let x = 0; x <= cols - w; x++) {
      const cand = { x, y, w, h };
      if (!items.some((it) => overlaps(it, cand))) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

// Bir kutu taşındı/boyutlandı: ona çarpan diğer kutuları aşağı it.
// Taşınan kutu yerinde kalır. Yeni bir dizi döner (orijinal bozulmaz).
export function resolveCollisions(items, movedId, cols = LIMITS.cols) {
  const moved = items.find((it) => it.id === movedId);
  if (!moved) return items.map((it) => ({ ...it }));
  const placed = [clampRect({ ...moved }, cols)];
  const others = items
    .filter((it) => it.id !== movedId)
    .map((it) => clampRect({ ...it }, cols))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const o of others) {
    while (placed.some((p) => overlaps(p, o))) o.y += 1;
    placed.push(o);
  }
  // Orijinal sırayı koru (kaydedilen veri kararlı kalsın).
  return items.map((it) => placed.find((p) => p.id === it.id));
}
