// Izgara (pin / taşı / boyutlandır) hesaplarının testleri.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlaps, findFreeSpot, resolveCollisions, clampRect } from '../src/layout.js';

test('boş tuvalde ilk kutu sol üst köşeye yerleşir', () => {
  assert.deepEqual(findFreeSpot([], 3, 2), { x: 0, y: 0 });
});

test('ikinci kutu ilkinin yanına yerleşir, üst üste binmez', () => {
  const a = { id: 'a', x: 0, y: 0, w: 3, h: 2 };
  const spot = findFreeSpot([a], 3, 2);
  assert.deepEqual(spot, { x: 3, y: 0 });
  assert.equal(overlaps(a, { ...spot, w: 3, h: 2 }), false);
});

test('satır dolunca alta geçer', () => {
  const items = [0, 3, 6, 9].map((x, i) => ({ id: 'k' + i, x, y: 0, w: 3, h: 2 }));
  assert.deepEqual(findFreeSpot(items, 3, 2), { x: 0, y: 2 });
});

test('taşınan kutu başkasının üstüne bırakılırsa diğeri aşağı itilir', () => {
  const items = [
    { id: 'a', x: 0, y: 0, w: 3, h: 2 },
    { id: 'b', x: 0, y: 0, w: 3, h: 2 }, // a'nın üstüne bırakıldı
  ];
  const out = resolveCollisions(items, 'b');
  const a = out.find((i) => i.id === 'a');
  const b = out.find((i) => i.id === 'b');
  assert.deepEqual([b.x, b.y], [0, 0]);
  assert.equal(a.y, 2);
  assert.equal(overlaps(a, b), false);
});

test('büyütülen kutu komşularını iter; hiçbir çift çakışmaz', () => {
  const items = [
    { id: 'a', x: 0, y: 0, w: 6, h: 4 }, // büyütüldü
    { id: 'b', x: 3, y: 0, w: 3, h: 2 },
    { id: 'c', x: 3, y: 2, w: 3, h: 2 },
    { id: 'd', x: 6, y: 0, w: 3, h: 2 },
  ];
  const out = resolveCollisions(items, 'a');
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) assert.equal(overlaps(out[i], out[j]), false, `${out[i].id}-${out[j].id}`);
  assert.deepEqual(out.find((i) => i.id === 'd'), { id: 'd', x: 6, y: 0, w: 3, h: 2 }); // etkilenmeyen yerinde kalır
});

test('kutu ızgaradan taşamaz', () => {
  assert.deepEqual(clampRect({ x: 11, y: -3, w: 4, h: 9 }), { x: 8, y: 0, w: 4, h: 6 });
  assert.deepEqual(clampRect({ x: 0, y: 0, w: 1, h: 0 }), { x: 0, y: 0, w: 2, h: 1 });
});
