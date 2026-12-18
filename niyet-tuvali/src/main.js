// =====================================================================
// main.js — Sayfanın beyni (tarayıcı tarafı)
// ---------------------------------------------------------------------
// Akış:
//   1) Giriş (Z1) -> kullanıcının tuvali localStorage'dan okunur (Z7)
//   2) İlk girişte tuval BOŞ (Z2)
//   3) Kullanıcı niyet yazar/söyler -> /api/widget -> JSON kutu (Z3)
//   4) Kutu ÖNİZLEME olarak gelir: "Saklayayım mı?" Evet/Hayır (Z4)
//   5) Evet -> ızgaraya sabitlenir; sürükle/boyutlandır (Z5)
//   6) ✎ ile seçip yeni istekle iyileştir, ✕ ile sil (Z6)
//   7) Her hata anlaşılır bir mesajla gösterilir, sayfa çökmez (Z9)
// =====================================================================

import { validateWidget, UNSUPPORTED } from './schema.js';
import { findFreeSpot, resolveCollisions, clampRect } from './layout.js';
import { renderWidget, TYPE_LABELS, h } from './widgets.js';
import * as store from './store.js';

// ---- Izgara ölçüleri (style.css'teki --row ve --gap ile aynı) ----
const COLS = 12;
const ROW = 84;
const GAP = 12;
const CLIENT_TIMEOUT_MS = 25000;
const CONFIRM_BAR_PX = 80; // önizlemede "Saklayayım mı?" şeridi için ek yükseklik

// ---- Uygulama durumu ----
const state = {
  user: null,
  items: [],        // [{ id, x, y, w, h, def, createdAt }]
  preview: null,    // { mode: 'create'|'update', def, rect, targetId? }
  editingId: null,  // ✎ ile seçilen kutu
  busy: false,
};
const mounted = new Map(); // id -> { card, destroy }

// ---- DOM referansları ----
const $ = (id) => document.getElementById(id);
const els = {
  loginView: $('login-view'), loginForm: $('login-form'), loginUser: $('login-user'), loginPin: $('login-pin'),
  loginError: $('login-error'), appView: $('app-view'), who: $('who'), logout: $('logout'), count: $('box-count'),
  canvas: $('canvas'), wrap: $('canvas-wrap'), emptyHint: $('empty-hint'), chips: $('chips'),
  composer: $('composer'), intent: $('intent'), send: $('send'), mic: $('mic'),
  editChip: $('edit-chip'), editChipText: $('edit-chip-text'), editCancel: $('edit-cancel'), toast: $('toast'),
};

// =====================================================================
// Yardımcılar
// =====================================================================
let toastTimer = null;
function toast(msg, kind = 'info', ms = 4000) {
  els.toast.textContent = msg;
  els.toast.className = 'toast' + (kind === 'error' ? ' error' : '');
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), ms);
}

const newId = () => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Yapay zekâya "şu an"ı parametre olarak veriyoruz (determinizm: zaman
// koda gömülü değil, dışarıdan geliyor). Örn: 2026-12-18T16:40:00+03:00 (Cuma, Europe/Istanbul)
function localNow() {
  const d = new Date();
  const p = (n) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const iso = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off >= 0 ? '+' : '-'}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
  const day = d.toLocaleDateString('tr-TR', { weekday: 'long' });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'yerel';
  return `${iso} (${day}, ${tz})`;
}

function colWidth() {
  return (els.canvas.clientWidth + GAP) / COLS;
}
function rectToPx(r) {
  const cw = colWidth();
  return { left: r.x * cw, top: r.y * ROW, width: r.w * cw - GAP, height: r.h * ROW - GAP };
}
function applyPx(el, r) {
  const px = rectToPx(r);
  el.style.left = px.left + 'px';
  el.style.top = px.top + 'px';
  el.style.width = px.width + 'px';
  el.style.height = px.height + 'px';
  el.dataset.w = r.w; // küçük kutularda CSS daha sade bir görünüm seçer
  el.dataset.h = r.h;
}

// Önizleme kartı, onay şeridi kutunun içeriğini ezmesin diye biraz daha uzun.
function applyPreviewPx(el, r) {
  applyPx(el, r);
  el.style.height = rectToPx(r).height + CONFIRM_BAR_PX + 'px';
}

function persist() {
  const plain = state.items.map(({ id, x, y, w, h, def, createdAt }) => ({ id, x, y, w, h, def, createdAt }));
  if (!store.saveCanvas(state.user, plain)) toast('Tuval kaydedilemedi (tarayıcı depolaması dolu ya da kapalı).', 'error');
}

// =====================================================================
// Giriş / çıkış (Z1)
// =====================================================================
function showLogin() {
  els.appView.hidden = true;
  els.loginView.hidden = false;
  els.loginUser.focus();
}

function showApp() {
  els.loginView.hidden = true;
  els.appView.hidden = false;
  els.who.textContent = state.user;

  const { items, corrupted } = store.loadCanvas(state.user);
  // Kayıtlı kutuları da şemadan geçir: elle bozulmuş veri sayfayı çökertmesin.
  let dropped = 0;
  state.items = [];
  for (const it of items) {
    const v = it && it.def ? validateWidget({ ...it.def, w: it.w, h: it.h }) : { ok: false };
    if (v.ok && v.value.type !== UNSUPPORTED && typeof it.id === 'string') {
      state.items.push({ ...clampRect({ x: it.x, y: it.y, w: it.w, h: it.h }), id: it.id, def: v.value, createdAt: it.createdAt });
    } else dropped++;
  }
  if (corrupted || dropped) toast('Kayıtlı tuvalde bozuk veri vardı, o kısım atlandı.', 'error');
  state.preview = null;
  setEditing(null);
  renderAll();
  els.intent.focus();
}

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.loginError.textContent = '';
  try {
    const r = await store.login(els.loginUser.value, els.loginPin.value);
    if (!r.ok) {
      els.loginError.textContent = r.error;
      return;
    }
    state.user = r.username;
    els.loginPin.value = '';
    showApp();
    if (r.created) toast(`Hoş geldin ${r.username}! Tuvalin hazır — bomboş.`);
  } catch {
    els.loginError.textContent = 'Giriş yapılamadı. Sayfayı https üzerinden açtığından emin ol.';
  }
});

els.logout.addEventListener('click', () => {
  unmountAll();
  store.logout();
  state.user = null;
  state.items = [];
  state.preview = null;
  showLogin();
});

// =====================================================================
// Çizim
// =====================================================================
function unmountAll() {
  for (const m of mounted.values()) m.destroy();
  mounted.clear();
  els.canvas.replaceChildren();
}

function buildCard(item, { preview = false } = {}) {
  const def = item.def;
  const card = h('article', {
    class: 'card' + (preview ? ' preview' : '') + (state.editingId === item.id && !preview ? ' editing' : ''),
    'data-color': def.color,
    'data-id': item.id,
    'data-type': def.type,
  });

  const head = h('header', { class: 'card-head' },
    h('span', { class: 'card-title', title: def.title }, def.title),
    h('span', { class: 'card-type' }, TYPE_LABELS[def.type] || def.type),
  );
  card.append(head);

  const ctx = {
    now: () => Date.now(),
    createdAt: item.createdAt,
    onPropsChange: (props) => {
      if (preview) return;
      const it = state.items.find((x) => x.id === item.id);
      if (it) {
        it.def = { ...it.def, props };
        persist();
      }
    },
  };
  const w = renderWidget(def, ctx);
  card.append(h('div', { class: 'card-body' }, w.el));

  if (preview) {
    const p = state.preview;
    card.append(
      h('div', { class: 'confirm-bar' },
        def.message ? h('div', { class: 'msg' }, def.message) : null,
        h('span', { class: 'q' }, p.mode === 'update' ? 'Bu hâliyle güncelleyeyim mi?' : 'Saklayayım mı?'),
        h('button', { class: 'btn small', type: 'button', 'data-action': 'reject', onclick: rejectPreview }, 'Hayır'),
        h('button', { class: 'btn small primary', type: 'button', 'data-action': 'accept', onclick: acceptPreview }, 'Evet'),
      ),
    );
  } else {
    // Düzenle ve sil düğmeleri (Z6)
    const editBtn = h('button', { class: 'card-btn', type: 'button', title: 'Yapay zekâyla düzenle', 'aria-label': 'Düzenle', 'data-action': 'edit' }, '✎');
    const delBtn = h('button', { class: 'card-btn', type: 'button', title: 'Sil', 'aria-label': 'Sil', 'data-action': 'delete' }, '✕');
    for (const b of [editBtn, delBtn]) b.addEventListener('pointerdown', (e) => e.stopPropagation());
    editBtn.addEventListener('click', () => setEditing(state.editingId === item.id ? null : item.id));
    delBtn.addEventListener('click', () => deleteItem(item.id));
    head.append(editBtn, delBtn);

    // Taşı ve boyutlandır (Z5)
    head.addEventListener('pointerdown', (e) => startPointer(e, item.id, 'move'));
    const grip = h('div', { class: 'card-resize', title: 'Boyutlandır', 'aria-hidden': 'true' });
    grip.addEventListener('pointerdown', (e) => startPointer(e, item.id, 'resize'));
    card.append(grip);
  }
  return { card, destroy: w.destroy };
}

function renderAll() {
  unmountAll();
  for (const item of state.items) {
    if (state.preview?.mode === 'update' && state.preview.targetId === item.id) continue; // önizleme yerini aldı
    const m = buildCard(item);
    applyPx(m.card, item);
    els.canvas.append(m.card);
    mounted.set(item.id, m);
  }
  if (state.preview) {
    const p = state.preview;
    const m = buildCard({ id: '__preview', def: p.def, createdAt: new Date().toISOString() }, { preview: true });
    applyPreviewPx(m.card, p.rect);
    els.canvas.append(m.card);
    mounted.set('__preview', m);
    requestAnimationFrame(() => m.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  updateChrome();
}

function positionAll() {
  for (const item of state.items) {
    const m = mounted.get(item.id);
    if (m) applyPx(m.card, item);
  }
  if (state.preview) {
    const m = mounted.get('__preview');
    if (m) applyPreviewPx(m.card, state.preview.rect);
  }
  updateChrome();
}

// Dar ekranda (telefon) 12 sütun çok sıkışık: kutuları alt alta diziyoruz.
// Sıra yine kayıtlı konuma (y, x) göre; masaüstüne dönünce ızgara aynen geri gelir.
const isStacked = () => els.wrap.clientWidth < 640;

function updateChrome() {
  const stacked = isStacked();
  els.canvas.classList.toggle('stacked', stacked);
  if (stacked) {
    for (const item of state.items) {
      const m = mounted.get(item.id);
      if (m) m.card.style.order = item.y * 100 + item.x;
    }
    const pm = mounted.get('__preview');
    if (pm) pm.card.style.order = -1;
  }
  const all = [...state.items, ...(state.preview ? [state.preview.rect] : [])];
  const bottom = all.reduce((mx, r) => Math.max(mx, r.y + r.h), 0);
  els.canvas.style.height = Math.max(bottom * ROW + ROW * 2, els.wrap.clientHeight - 140) + 'px';
  els.emptyHint.hidden = !(state.items.length === 0 && !state.preview && !state.busy);
  els.count.textContent = state.items.length ? `${state.items.length} kutu` : '';
}

window.addEventListener('resize', () => state.user && positionAll());

// =====================================================================
// Sürükle-bırak ve boyutlandırma (Z5) — kütüphanesiz, Pointer Events
// =====================================================================
function startPointer(e, id, mode) {
  if (e.button !== 0 || isStacked()) return; // telefonda sürükleme kapalı
  const item = state.items.find((x) => x.id === id);
  const m = mounted.get(id);
  if (!item || !m) return;
  e.preventDefault();
  const card = m.card;
  const start = { cx: e.clientX, cy: e.clientY, ...rectToPx(item) };
  card.classList.add('dragging');
  card.setPointerCapture(e.pointerId);

  const onMove = (ev) => {
    const dx = ev.clientX - start.cx;
    const dy = ev.clientY - start.cy;
    if (mode === 'move') {
      card.style.left = Math.max(0, start.left + dx) + 'px';
      card.style.top = Math.max(0, start.top + dy) + 'px';
    } else {
      card.style.width = Math.max(60, start.width + dx) + 'px';
      card.style.height = Math.max(50, start.height + dy) + 'px';
    }
  };
  const onUp = (ev) => {
    card.removeEventListener('pointermove', onMove);
    card.removeEventListener('pointerup', onUp);
    card.removeEventListener('pointercancel', onUp);
    card.classList.remove('dragging');
    const dx = ev.clientX - start.cx;
    const dy = ev.clientY - start.cy;
    const cw = colWidth();
    let next;
    if (mode === 'move') {
      next = { ...item, x: Math.round((start.left + dx) / cw), y: Math.round((start.top + dy) / ROW) };
    } else {
      next = { ...item, w: Math.round((start.width + dx + GAP) / cw), h: Math.round((start.height + dy + GAP) / ROW) };
    }
    next = clampRect(next, COLS);
    const changed = next.x !== item.x || next.y !== item.y || next.w !== item.w || next.h !== item.h;
    Object.assign(item, next);
    state.items = resolveCollisions(state.items, id, COLS).map((r) => ({ ...state.items.find((o) => o.id === r.id), ...r }));
    if (changed) persist();
    positionAll();
  };
  card.addEventListener('pointermove', onMove);
  card.addEventListener('pointerup', onUp);
  card.addEventListener('pointercancel', onUp);
}

// =====================================================================
// Düzenleme modu ve silme (Z6)
// =====================================================================
function setEditing(id) {
  state.editingId = id;
  const item = state.items.find((x) => x.id === id);
  if (item) {
    els.editChip.hidden = false;
    els.editChipText.textContent = `Düzenleniyor: “${item.def.title}”`;
    els.intent.placeholder = 'Nasıl değiştireyim? ör. “ilerleme çubuğu ekle”, “büyüt”, “rengini mavi yap”';
    els.send.textContent = 'İyileştir';
    els.intent.focus();
  } else {
    state.editingId = null;
    els.editChip.hidden = true;
    els.intent.placeholder = 'Ne görmek istersin? ör. “Final sınavıma geri sayım koy”';
    els.send.textContent = 'Oluştur';
  }
  for (const [mid, m] of mounted) m.card.classList.toggle('editing', mid === state.editingId);
}
els.editCancel.addEventListener('click', () => setEditing(null));

function deleteItem(id) {
  const item = state.items.find((x) => x.id === id);
  if (!item) return;
  if (!window.confirm(`“${item.def.title}” kutusu silinsin mi?`)) return;
  state.items = state.items.filter((x) => x.id !== id);
  if (state.editingId === id) setEditing(null);
  persist();
  renderAll();
  toast('Kutu silindi.');
}

// =====================================================================
// Niyetten kutu (Z3) + önizleme/onay (Z4)
// =====================================================================
async function requestWidget(intent, current) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
  let resp;
  try {
    resp = await fetch('/api/widget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent, current, now: localNow() }),
      signal: ctl.signal,
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'İstek zaman aşımına uğradı. Tekrar dener misin?' : 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  } finally {
    clearTimeout(timer);
  }
  let data;
  try {
    data = await resp.json();
  } catch {
    throw new Error(`Sunucudan beklenmedik bir cevap geldi (HTTP ${resp.status}).`);
  }
  if (!resp.ok) throw new Error(data?.error || `Bir hata oluştu (HTTP ${resp.status}).`);
  // İstemci de doğrular: sunucuya bile körü körüne güvenmiyoruz.
  const v = validateWidget(data?.widget);
  if (!v.ok) throw new Error('Gelen kutu geçersizdi: ' + v.errors.join(' '));
  return v.value;
}

function setBusy(b) {
  state.busy = b;
  els.send.disabled = b;
  els.intent.disabled = b;
  els.send.textContent = b ? 'Düşünüyor…' : state.editingId ? 'İyileştir' : 'Oluştur';
}

let loadingCard = null;
function showLoading(rect) {
  loadingCard = h('div', { class: 'card loading' }, 'Kutun hazırlanıyor');
  applyPx(loadingCard, rect);
  els.canvas.append(loadingCard);
  updateChrome();
}
function hideLoading() {
  loadingCard?.remove();
  loadingCard = null;
}

els.composer.addEventListener('submit', async (e) => {
  e.preventDefault();
  const intent = els.intent.value.trim();
  if (!intent || state.busy) return;
  if (state.preview) {
    toast('Önce önizlemedeki kutuya “Evet” ya da “Hayır” de.');
    return;
  }

  const target = state.items.find((x) => x.id === state.editingId) || null;
  const current = target ? { ...target.def, w: target.w, h: target.h } : null;

  setBusy(true);
  if (!target) showLoading({ ...findFreeSpot(state.items, 3, 2, COLS), w: 3, h: 2 });
  else mounted.get(target.id)?.card.classList.add('loading-dim');

  try {
    const def = await requestWidget(intent, current);
    if (def.type === UNSUPPORTED) {
      toast(def.message, 'info', 6000);
      return;
    }
    if (target) {
      state.preview = { mode: 'update', targetId: target.id, def, rect: clampRect({ x: target.x, y: target.y, w: def.w, h: def.h }) };
    } else {
      state.preview = { mode: 'create', def, rect: { ...findFreeSpot(state.items, def.w, def.h, COLS), w: def.w, h: def.h } };
    }
    els.intent.value = '';
  } catch (err) {
    toast(err.message || 'Bir şeyler ters gitti.', 'error', 7000);
  } finally {
    hideLoading();
    setBusy(false);
    renderAll();
  }
});

function acceptPreview() {
  const p = state.preview;
  if (!p) return;
  const def = p.def;
  let id;
  if (p.mode === 'create') {
    id = newId();
    state.items.push({ id, ...p.rect, def, createdAt: new Date().toISOString() });
  } else {
    id = p.targetId;
    const it = state.items.find((x) => x.id === id);
    if (it) Object.assign(it, { def, w: p.rect.w, h: p.rect.h });
  }
  state.items = resolveCollisions(state.items, id, COLS).map((r) => ({ ...state.items.find((o) => o.id === r.id), ...r }));
  state.preview = null;
  setEditing(null);
  persist();
  renderAll();
  toast(p.mode === 'create' ? 'Kutu tuvale sabitlendi 📌' : 'Kutu güncellendi ✨');
  els.intent.focus();
}

function rejectPreview() {
  const p = state.preview;
  state.preview = null;
  renderAll();
  toast(p?.mode === 'update' ? 'Değişiklik uygulanmadı, eski hâli duruyor.' : 'Tamam, saklamadım.');
  els.intent.focus();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.preview) rejectPreview();
    else if (state.editingId) setEditing(null);
  }
});

// Boş tuvaldeki örnek niyetler (kutu değil, sadece öneri yazısı)
const EXAMPLES = ['Final sınavıma geri sayım koy', 'Bugünkü yapılacaklarım', 'Samsun hava durumu', 'Tokyo saati'];
els.chips.replaceChildren(
  ...EXAMPLES.map((t) =>
    h('button', { type: 'button', class: 'chip', onclick: () => { els.intent.value = t; els.intent.focus(); } }, t),
  ),
);

// =====================================================================
// Sesli giriş (artı değer) — Web Speech API (Chrome/Edge)
// =====================================================================
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  els.mic.hidden = false;
  let rec = null;
  els.mic.addEventListener('click', () => {
    if (rec) {
      rec.stop();
      return;
    }
    rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    rec.onresult = (ev) => {
      els.intent.value = [...ev.results].map((r) => r[0].transcript).join('');
    };
    rec.onerror = (ev) => toast(ev.error === 'not-allowed' ? 'Mikrofon izni verilmedi.' : 'Ses anlaşılamadı, tekrar dene.', 'error');
    rec.onend = () => {
      els.mic.classList.remove('listening');
      rec = null;
      if (els.intent.value.trim()) els.composer.requestSubmit();
    };
    els.mic.classList.add('listening');
    rec.start();
  });
}

// =====================================================================
// Başlangıç
// =====================================================================
window.addEventListener('error', () => toast('Beklenmeyen bir hata oldu ama sayfa çalışmaya devam ediyor.', 'error'));
window.addEventListener('unhandledrejection', () => toast('Beklenmeyen bir hata oldu ama sayfa çalışmaya devam ediyor.', 'error'));

state.user = store.currentUser();
if (state.user) showApp();
else showLogin();
