// =====================================================================
// schema.js — Kutu (widget) tanımının ŞEMASI ve DOĞRULAYICISI
// ---------------------------------------------------------------------
// Bu dosya projenin kalbi. LLM'den (Gemini) HTML ya da JS İSTEMİYORUZ;
// sadece aşağıdaki şemaya uyan bir JSON "kutu tanımı" istiyoruz.
// Kutuyu ekrana çizen kod bizim yazdığımız hazır bileşenler (widgets.js).
// Böylece: XSS yok, çıktı test edilebilir, şemaya uymayan çıktı reddedilir.
//
// Bu dosya HEM tarayıcıda HEM Vercel sunucu fonksiyonunda HEM testlerde
// kullanılıyor (aynı kural her yerde -> tek doğruluk kaynağı).
// =====================================================================

// Kataloğumuzdaki bileşenler. LLM sadece bunlardan birini SEÇEBİLİR
// ("decision, not generate" ilkesi).
export const WIDGET_TYPES = ['note', 'todo', 'countdown', 'clock', 'link', 'weather', 'chart'];

// Niyet anlaşılamazsa ya da kataloğa uymuyorsa LLM bu tipi döner.
export const UNSUPPORTED = 'unsupported';

export const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];

// Kutu boyut sınırları (ızgara birimi). Tuval 12 sütunlu.
export const LIMITS = { minW: 2, maxW: 8, minH: 1, maxH: 6, cols: 12 };

// ---------------------------------------------------------------------
// Gemini'ye gönderilen yapılandırılmış çıktı şeması (responseSchema).
// Gemini bu şemanın dışına çıkan JSON üretemez; yine de biz aşağıda
// validateWidget() ile İKİNCİ kez kontrol ediyoruz (güvenme, doğrula).
// ---------------------------------------------------------------------
export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    type: { type: 'STRING', enum: [...WIDGET_TYPES, UNSUPPORTED] },
    title: { type: 'STRING' },
    message: { type: 'STRING' }, // kullanıcıya kısa Türkçe açıklama
    color: { type: 'STRING', enum: COLORS },
    w: { type: 'INTEGER' },
    h: { type: 'INTEGER' },
    props: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { label: { type: 'STRING' }, done: { type: 'BOOLEAN' } },
            required: ['label', 'done'],
          },
        },
        target: { type: 'STRING' },
        start: { type: 'STRING' },
        showProgress: { type: 'BOOLEAN' },
        timezone: { type: 'STRING' },
        url: { type: 'STRING' },
        city: { type: 'STRING' },
        data: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { label: { type: 'STRING' }, value: { type: 'NUMBER' } },
            required: ['label', 'value'],
          },
        },
      },
    },
  },
  required: ['type', 'title', 'message', 'color', 'w', 'h', 'props'],
};

// ---------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const cleanStr = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// "2027-01-15T09:00" gibi bir tarih geçerli mi?
export function isValidDate(s) {
  if (typeof s !== 'string' || s.length < 10) return false;
  const t = Date.parse(s);
  return Number.isFinite(t);
}

// "Europe/Istanbul" gibi bir saat dilimi gerçekten var mı?
export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('tr-TR', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Sadece http/https linklerine izin ver. "javascript:alert(1)" gibi
// zararlı linkler burada reddedilir (güvenlik!).
export function isSafeUrl(u) {
  if (typeof u !== 'string') return false;
  try {
    const p = new URL(u);
    return p.protocol === 'http:' || p.protocol === 'https:';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
// validateWidget: LLM'den gelen ham nesneyi kontrol eder.
// Dönüş: { ok: true, value }  ya da  { ok: false, errors: [...] }
// value = temizlenmiş, sınırları uygulanmış (normalize edilmiş) kutu.
// ---------------------------------------------------------------------
export function validateWidget(raw) {
  const errors = [];
  if (!isObj(raw)) return { ok: false, errors: ['Çıktı bir JSON nesnesi değil.'] };

  const type = raw.type;
  if (type === UNSUPPORTED) {
    return {
      ok: true,
      value: { type: UNSUPPORTED, message: cleanStr(raw.message, 300) || 'Bu isteği bir kutuya çeviremedim.' },
    };
  }
  if (!WIDGET_TYPES.includes(type)) errors.push(`Bilinmeyen kutu tipi: ${String(type)}`);

  const title = cleanStr(raw.title, 60);
  if (!title) errors.push('Başlık (title) boş.');

  if (!Number.isInteger(raw.w) || !Number.isInteger(raw.h)) errors.push('w ve h tam sayı olmalı.');

  const p = isObj(raw.props) ? raw.props : null;
  if (!p) errors.push('props nesnesi yok.');

  const props = {};
  if (p && WIDGET_TYPES.includes(type)) {
    switch (type) {
      case 'note': {
        props.text = cleanStr(p.text, 1000);
        if (!props.text) errors.push('note için text gerekli.');
        break;
      }
      case 'todo': {
        if (!Array.isArray(p.items)) {
          errors.push('todo için items dizisi gerekli.');
          break;
        }
        props.items = p.items
          .filter((it) => isObj(it) && cleanStr(it.label, 120))
          .slice(0, 20)
          .map((it) => ({ label: cleanStr(it.label, 120), done: it.done === true }));
        break;
      }
      case 'countdown': {
        if (!isValidDate(p.target)) {
          errors.push('countdown için geçerli bir target tarihi gerekli.');
          break;
        }
        props.target = p.target;
        props.showProgress = p.showProgress === true;
        if (p.start !== undefined && p.start !== '') {
          if (!isValidDate(p.start)) errors.push('start tarihi geçersiz.');
          else props.start = p.start;
        }
        break;
      }
      case 'clock': {
        const tz = p.timezone || 'Europe/Istanbul';
        if (!isValidTimezone(tz)) errors.push(`Geçersiz saat dilimi: ${tz}`);
        else props.timezone = tz;
        break;
      }
      case 'link': {
        if (!isSafeUrl(p.url)) errors.push('link için http(s) ile başlayan güvenli bir url gerekli.');
        else props.url = p.url.slice(0, 500);
        break;
      }
      case 'weather': {
        props.city = cleanStr(p.city, 60);
        if (!props.city) errors.push('weather için city gerekli.');
        break;
      }
      case 'chart': {
        const data = Array.isArray(p.data) ? p.data : [];
        props.data = data
          .filter((d) => isObj(d) && cleanStr(d.label, 30) && Number.isFinite(d.value))
          .slice(0, 12)
          .map((d) => ({ label: cleanStr(d.label, 30), value: d.value }));
        if (props.data.length === 0) errors.push('chart için en az bir sayısal veri gerekli.');
        break;
      }
    }
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      type,
      title,
      message: cleanStr(raw.message, 300),
      color: COLORS.includes(raw.color) ? raw.color : 'yellow',
      w: clamp(raw.w, LIMITS.minW, LIMITS.maxW),
      h: clamp(raw.h, LIMITS.minH, LIMITS.maxH),
      props,
    },
  };
}

// LLM'in döndürdüğü METNİ (string) JSON'a çevirip doğrular.
// Bozuk JSON gelirse çökmez, hata döner (Z9).
export function parseAndValidate(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Model bozuk (JSON olmayan) bir çıktı döndü.'] };
  }
  return validateWidget(raw);
}

// Kararlı (deterministik) JSON: anahtarları alfabetik sıralar.
// Aynı kutu -> her zaman aynı metin -> aynı hash. (Derste: sırasız
// map'ler determinizmi bozar, sırala!)
export function stableStringify(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (isObj(v)) {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
