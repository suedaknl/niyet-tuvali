// =====================================================================
// llm.js — Niyeti (kullanıcının cümlesini) Gemini'ye gönderip
// doğrulanmış bir kutu tanımı (JSON) geri alan kod.
// ---------------------------------------------------------------------
// Sadece SUNUCU tarafında (api/widget.js) ve testlerde çalışır.
// API anahtarı tarayıcıya hiç gitmez.
//
// DETERMİNİZM (18 Aralık dersi):
//   - temperature: 0  -> model en olası cevabı seçer
//   - seed: 42        -> rastgelelik tohumu sabit
//   - model sabit     -> GEMINI_MODEL (varsayılan aşağıda)
//   - sistem istemi ve şema sabit (bu dosyada)
//   - "şu an" (now) dışarıdan PARAMETRE olarak geliyor; kod içinde
//     Date.now() çağırmıyoruz. Böylece testte tarihi sabitleyebiliyoruz.
// =====================================================================

import { GEMINI_RESPONSE_SCHEMA, parseAndValidate, stableStringify } from './schema.js';

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // 2.5-flash yeni kullanıcılara kapandı
export const TIMEOUT_MS = 15000;

// Hata türleri: kullanıcıya gösterilecek anlaşılır Türkçe mesajlarla.
export class WidgetError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---------------------------------------------------------------------
// Sistem istemi: modele "sen bir seçicisin, üretici değilsin" diyoruz.
// ---------------------------------------------------------------------
export const SYSTEM_PROMPT = `Sen "Niyet Tuvali" adlı bir web sayfasının kutu seçicisisin.
Kullanıcı Türkçe bir niyet yazar. Sen HTML veya kod ÜRETMEZSİN; aşağıdaki katalogdan
TEK bir kutu tipi SEÇER ve alanlarını doldurursun. Sadece şemaya uyan JSON döndür.

Katalog (type -> props):
- note: { text } — not, hatırlatma, alıntı, motivasyon cümlesi.
- todo: { items: [{label, done}] } — yapılacaklar, alışveriş listesi, kontrol listesi. Kullanıcı madde vermediyse items boş dizi olabilir.
- countdown: { target, start?, showProgress } — bir tarihe geri sayım. target ISO formatında "YYYY-MM-DDTHH:mm". Saat verilmediyse 09:00 kullan. Yıl verilmediyse "şu an"dan sonraki ilk uygun tarihi seç. İlerleme çubuğu istenirse showProgress=true ve start="şu an".
- clock: { timezone } — saat. IANA saat dilimi (ör. Europe/Istanbul, Asia/Tokyo, America/New_York).
- link: { url } — bir siteye kısayol. url mutlaka https:// ile başlar.
- weather: { city } — hava durumu. city sadece şehir adı.
- chart: { data: [{label, value}] } — kullanıcının verdiği sayılarla çubuk grafik.

Kurallar:
- title: kısa Türkçe başlık (en fazla 40 karakter).
- message: kullanıcıya tek cümlelik Türkçe açıklama ("Final sınavına geri sayım hazırladım." gibi).
- color: yellow | blue | green | pink | purple | gray. Kullanıcı renk söylemediyse tipe uygun birini seç.
- w (genişlik) 2-8, h (yükseklik) 1-6 ızgara birimi. Varsayılanlar: note 3x2, todo 3x3, countdown 3x2, clock 2x1, link 2x1, weather 3x2, chart 4x3.
- Niyet hiçbir kutu tipine uymuyorsa (sipariş vermek, mesaj göndermek gibi) type="unsupported" seç; message'da kısaca nedenini söyle; title "", color "gray", w 2, h 1, props {} yaz ve hemen bitir.
- "Yılbaşı" bir sonraki yılın 1 Ocak 00:00'ıdır (ör. 2027-01-01T00:00).
- MEVCUT KUTU verilmişse bu bir DÜZENLEME isteğidir: mevcut kutuyu temel al, sadece istenen değişikliği yap, aynı tipi koru (kullanıcı açıkça başka tip istemedikçe). "büyüt/küçült" w ve h'yi değiştirir.`;

// Kullanıcı mesajını hazırla. Aynı girdi -> aynı metin (deterministik).
export function buildUserText({ intent, current, now }) {
  let s = `Şu an: ${now}\nNiyet: ${intent}`;
  if (current) {
    s += `\nMEVCUT KUTU (düzenlenecek): ${stableStringify(current)}`;
  }
  return s;
}

// Gemini REST isteğinin gövdesi. Testler bunu da kontrol ediyor.
export function buildRequestBody({ intent, current, now, model = DEFAULT_MODEL }) {
  const generationConfig = {
    temperature: 0,
    seed: 42,
    maxOutputTokens: 800, // kutu tanımı kısa; model takılırsa uzun beklemeyelim
    responseMimeType: 'application/json',
    responseSchema: GEMINI_RESPONSE_SCHEMA,
  };
  // 2.5 modellerinde "düşünme"yi kapatıyoruz: daha hızlı ve daha kararlı.
  if (model.startsWith('gemini-2.5')) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: buildUserText({ intent, current, now }) }] }],
    generationConfig,
  };
}

// ---------------------------------------------------------------------
// generateWidget: asıl iş. fetchImpl parametresi sayesinde testlerde
// gerçek internete çıkmadan sahte (mock) cevaplar verebiliyoruz.
// ---------------------------------------------------------------------
export async function generateWidget({
  intent,
  current = null,
  now,
  apiKey,
  model = DEFAULT_MODEL,
  fetchImpl = fetch,
  timeoutMs = TIMEOUT_MS,
}) {
  if (!apiKey) throw new WidgetError('NO_KEY', 'Sunucuda GEMINI_API_KEY tanımlı değil.', 500);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let resp;
  try {
    // Google "model çok yoğun" (503) derse bir kez daha dene.
    for (let attempt = 0; attempt < 2; attempt++) {
      resp = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(buildRequestBody({ intent, current, now, model })),
        signal: controller.signal,
      });
      if (resp.status !== 503) break;
      await new Promise((r) => setTimeout(r, 1200));
    }
  } catch (e) {
    if (e && e.name === 'AbortError') {
      throw new WidgetError('TIMEOUT', 'Yapay zekâ zamanında cevap vermedi. Biraz sonra tekrar dene.', 504);
    }
    throw new WidgetError('NETWORK', 'Yapay zekâ servisine ulaşılamadı.', 502);
  } finally {
    clearTimeout(timer);
  }

  if (resp.status === 429) {
    throw new WidgetError('RATE_LIMIT', 'Çok sık istek gönderildi (ücretsiz kota). Bir dakika bekleyip tekrar dene.', 429);
  }
  if (!resp.ok) {
    // Google'ın kendi hata açıklamasını da göster (anahtar içermez):
    // ör. "API key not valid", "API has not been used in project..." gibi.
    let detail = '';
    try {
      const errBody = await resp.json();
      detail = errBody?.error?.message ? ' ' + String(errBody.error.message).slice(0, 300) : '';
    } catch {
      /* gövde okunamadıysa sadece durum kodunu göster */
    }
    console.error('Gemini hata', resp.status, detail);
    throw new WidgetError('UPSTREAM', `Yapay zekâ servisi hata verdi (HTTP ${resp.status}).${detail}`, 502);
  }

  let body;
  try {
    body = await resp.json();
  } catch {
    throw new WidgetError('BAD_OUTPUT', 'Yapay zekâdan okunamayan bir cevap geldi.', 502);
  }

  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) {
    const reason = body?.candidates?.[0]?.finishReason || body?.promptFeedback?.blockReason || 'boş cevap';
    throw new WidgetError('EMPTY', `Yapay zekâ bir kutu üretemedi (${reason}).`, 502);
  }

  const result = parseAndValidate(text);
  if (!result.ok) {
    throw new WidgetError('SCHEMA', 'Yapay zekânın cevabı kutu şemasına uymadı: ' + result.errors.join(' '), 502);
  }
  return result.value;
}
