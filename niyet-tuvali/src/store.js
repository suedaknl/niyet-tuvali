// =====================================================================
// store.js — Giriş (Z1) ve kalıcılık (Z7)
// ---------------------------------------------------------------------
// Ödev "kullanıcı adı ile yerel oturum"a izin veriyor. Biz bir adım
// ileri gidip kullanıcı adı + PIN kullanıyoruz. PIN düz metin olarak
// SAKLANMAZ; SHA-256 özeti (hash) saklanır.
//
// localStorage anahtarları:
//   nt:users           -> { kullaniciAdi: pinHash }
//   nt:session         -> giriş yapmış kullanıcı adı
//   nt:canvas:<kullanıcı> -> o kullanıcının tuvali (her kullanıcı
//                          SADECE kendi anahtarını okur)
// =====================================================================

const USERS_KEY = 'nt:users';
const SESSION_KEY = 'nt:session';
const canvasKey = (u) => `nt:canvas:${u}`;

// localStorage bazı tarayıcılarda (gizli mod vb.) hata fırlatabilir.
// Hata olursa sayfa çökmesin diye hepsini try/catch içine alıyoruz.
function readJSON(key, fallback) {
  try {
    const s = localStorage.getItem(key);
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function normalizeUsername(u) {
  return String(u || '').trim().toLowerCase();
}
export function isValidUsername(u) {
  return /^[a-z0-9_.ğüşıöç-]{3,24}$/.test(u);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Giriş: kullanıcı yoksa oluşturur, varsa PIN'i kontrol eder.
// Dönüş: { ok, created?, error? }
export async function login(usernameRaw, pin) {
  const username = normalizeUsername(usernameRaw);
  if (!isValidUsername(username)) {
    return { ok: false, error: 'Kullanıcı adı 3-24 karakter olmalı (harf, rakam, _ . -).' };
  }
  if (!/^\d{4,8}$/.test(String(pin || ''))) {
    return { ok: false, error: 'PIN 4-8 haneli bir sayı olmalı.' };
  }
  const users = readJSON(USERS_KEY, {});
  const hash = await sha256(`niyet-tuvali:${username}:${pin}`);
  let created = false;
  if (users[username]) {
    if (users[username] !== hash) return { ok: false, error: 'PIN yanlış.' };
  } else {
    users[username] = hash;
    if (!writeJSON(USERS_KEY, users)) return { ok: false, error: 'Tarayıcı depolamasına yazılamadı.' };
    created = true;
  }
  writeJSON(SESSION_KEY, username);
  return { ok: true, created, username };
}

export function currentUser() {
  const u = readJSON(SESSION_KEY, null);
  const users = readJSON(USERS_KEY, {});
  return u && users[u] ? u : null;
}

export function logout() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* önemsiz */
  }
}

// Tuvali oku. Bozuk veri varsa boş tuval döner + uyarı bayrağı.
export function loadCanvas(username) {
  const data = readJSON(canvasKey(username), null);
  if (data === null) return { items: [], corrupted: false };
  if (!data || !Array.isArray(data.items)) return { items: [], corrupted: true };
  return { items: data.items, corrupted: false };
}

export function saveCanvas(username, items) {
  return writeJSON(canvasKey(username), { version: 1, items });
}
