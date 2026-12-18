> 📁 Proje dosyaları `niyet-tuvali/` klasöründe.

# Niyet Tuvali 🧩

**Boş bir tuvalle başla. Ne görmek istediğini yaz ya da söyle, yapay zekâ senin için bir kutu önersin. Beğenirsen sakla.**

Claude'un Home Screen widget'larındaki fikri bir web sayfasına taşıdım: herkese aynı hazır uygulamalar yerine, sayfa kullanıcının niyetleriyle birlikte şekilleniyor. "Final sınavıma geri sayım koy" diyorsun, geri sayım geliyor. "Bugünkü yapılacaklarım" diyorsun, liste geliyor. Zamanla boş tuval sana özel, işe yarar bir sayfaya dönüşüyor.

| | |
|---|---|
| 🔗 **Canlı link** | https://niyet-tuvali-niyet-tuvali.vercel.app |
| 🎬 **Demo videosu** | https://youtu.be/iodFng8jUs8 |
| 👩‍💻 **Geliştiren** | Süeda Kanlı · Samsun Üniversitesi Yazılım Mühendisliği · [github.com/suedaknl](https://github.com/suedaknl) |

---

## Ekran görüntüleri

| Boş tuval (ilk giriş) | "Saklayayım mı?" önizlemesi |
|---|---|
| ![Boş tuval](niyet-tuvali/docs/screenshots/1-bos-tuval.png) | ![Önizleme](niyet-tuvali/docs/screenshots/2-saklayayim-mi.png) |

| Dolu tuval (7 kutu) | Var olan kutuyu iyileştirme |
|---|---|
| ![Dolu tuval](niyet-tuvali/docs/screenshots/4-dolu-tuval.png) | ![Düzenleme](niyet-tuvali/docs/screenshots/3-duzenleme-onizleme.png) |

| Giriş | Telefonda |
|---|---|
| ![Giriş](niyet-tuvali/docs/screenshots/0-giris.png) | ![Mobil](niyet-tuvali/docs/screenshots/5-mobil.png) |

---

## Nasıl çalışıyor? (mimari)

```mermaid
flowchart LR
  U[Kullanıcı<br/>yazar / söyler] --> FE[Tarayıcı<br/>index.html + src/main.js]
  FE -- "POST /api/widget<br/>{intent, current, now}" --> API[Vercel Function<br/>api/widget.js]
  API -- "temperature 0, seed 42<br/>JSON şeması" --> G[Gemini Flash]
  G -- "JSON kutu tanımı" --> API
  API -- "schema.js ile doğrula" --> FE
  FE -- "schema.js ile tekrar doğrula<br/>widgets.js ile çiz" --> C[Tuval]
  C -- "Evet → kaydet" --> LS[(localStorage<br/>nt:canvas:kullanıcı)]
```

**Temel karar: yapay zekâya HTML yazdırmıyorum, JSON tarif ettiriyorum.** Gemini, kataloğumdaki 7 bileşenden birini *seçiyor* ve alanlarını dolduruyor:

```json
{ "type": "countdown", "title": "Final Sınavı", "color": "pink", "w": 3, "h": 2,
  "props": { "target": "2027-01-15T09:00", "showProgress": true } }
```

Kutuyu ekrana çizen kod benim yazdığım hazır bileşenler (`note`, `todo`, `countdown`, `clock`, `link`, `weather`, `chart`). Bunun üç faydası var:

1. **Güvenlik:** Modelin yazdığı metin hiçbir yerde `innerHTML` ile basılmıyor, her şey `textContent`. `javascript:` linkleri şemada reddediliyor. XSS açığı yok.
2. **Test edilebilirlik:** Çıktı bir JSON olduğu için golden set ile karşılaştırılabiliyor.
3. **Hata yönetimi:** Şemaya uymayan çıktı reddediliyor ve kullanıcıya anlaşılır bir mesaj gösteriliyor.

Bu, Ödev 9'daki *"decision, not generate"* ilkesinin devamı.

### Dosyalar

| Dosya | Ne yapar? |
|---|---|
| `index.html`, `style.css` | Sayfa iskeleti ve tasarım |
| `src/main.js` | Akış: giriş, önizleme, Evet/Hayır, sürükle-bırak, düzenle, sil |
| `src/schema.js` | Kutu şeması ve doğrulayıcı (tarayıcı, sunucu ve testler ortak kullanır) |
| `src/widgets.js` | 7 hazır bileşen (kataloğun kendisi) |
| `src/layout.js` | Izgara hesapları: boş yer bulma, çarpışınca aşağı itme (saf fonksiyonlar) |
| `src/store.js` | Giriş (kullanıcı adı + PIN hash'i) ve kullanıcıya özel kayıt |
| `src/llm.js` | Gemini isteği: sabit prompt, sabit şema, zaman aşımı, hata türleri |
| `api/widget.js` | Vercel serverless function. API anahtarı yalnızca burada, sunucuda |
| `tests/` | Birim testleri, golden set, uçtan uca ve ekran görüntüsü testleri |

### Kullanılan teknolojiler

- Düz HTML/CSS/JavaScript (ES modülleri). Framework ve build adımı yok.
- Sürükle-bırak ve boyutlandırma: kütüphane kullanmadan, Pointer Events ile 12 sütunlu ızgara.
- **Gemini Flash** (`gemini-3.5-flash-lite`, `GEMINI_MODEL` ile değiştirilebilir), yapılandırılmış JSON çıktısıyla.
- **Vercel** (statik site + serverless function).
- Hava durumu: **Open-Meteo** (ücretsiz, anahtar gerektirmiyor).
- Sesli giriş: **Web Speech API** (Chrome/Edge'de 🎤 düğmesi).
- Testler: `node:test` (ek paket gerektirmiyor) + **Playwright**.

---

## Zorunlu özellikler (Z1–Z9)

| # | Özellik | Nasıl karşılandı? | Test |
|---|---|---|---|
| Z1 | Giriş | Kullanıcı adı + 4-8 haneli PIN. PIN düz metin saklanmıyor, SHA-256 özeti saklanıyor. Her kullanıcının tuvali ayrı anahtarda (`nt:canvas:<kullanıcı>`) | e2e Z1+Z2 |
| Z2 | Boş tuval | İlk girişte hiç kutu yok. Ortada sadece örnek niyet yazıları var (kutu değil) | e2e Z1+Z2 |
| Z3 | Niyetten kutu | Yazılı ya da sesli istek → `/api/widget` → Gemini → JSON → bileşen | e2e Z3+Z4 |
| Z4 | "Saklayayım mı?" | Kutu kesikli çerçeveli bir önizleme olarak gelir. **Evet** kaydeder, **Hayır** (ya da Esc) atar | e2e Z3+Z4 |
| Z5 | Pin, taşı, boyutlandır | Başlıktan sürükle, sağ alt köşeden boyutlandır. Izgaraya oturur, çarpışan kutular aşağı itilir | e2e Z5, `layout.test.js` |
| Z6 | Düzenle ve sil | ✎ ile kutuyu seç, "ilerleme çubuğu ekle / büyüt / rengini mavi yap" yaz. Önizlemeyi onaylayınca aynı kutu güncellenir. ✕ ile silinir | e2e Z6 |
| Z7 | Kalıcılık | Her değişiklikte localStorage'a yazılır. Yenileyince ve tekrar girişte kutular aynı yerde ve boyutta durur | e2e Z7 |
| Z8 | Canlı yayın | Vercel | (canlı link) |
| Z9 | Güvenli hata yönetimi | Zaman aşımı (sunucu 15 sn, tarayıcı 25 sn), kota (429), servis hatası, ağ kopması, bozuk JSON, şemaya uymayan çıktı, anlaşılamayan niyet, bozulmuş kayıt: hepsinde anlaşılır Türkçe mesaj gösterilir ve sayfa çalışmaya devam eder | `llm.test.js`, e2e Z9 |

**Ek olarak:** sesli giriş, todo kutusunun içinden madde ekleme ve tikleme, telefonda kutuların alt alta dizilmesi, klavyeyle Esc ile iptal.

---

## Test ve değerlendirme (18 Aralık dersi)

AI çıktısını test edilebilir hale getirmek için **tüm girdileri sabitledim**:

| Determinizmi bozan şey | Bu projede ne yaptım? |
|---|---|
| Rastgelelik | `temperature: 0`, `seed: 42` |
| Model değişimi | Model sabit (`gemini-3.5-flash-lite`), sürüm README'de yazıyor |
| Prompt ve şema | `src/llm.js` ve `src/schema.js` içinde sabit, testte hash'i kontrol ediliyor |
| Tarih ve saat | Kod içinde "şimdi"ye bakılmıyor, `now` **parametre** olarak gönderiliyor. Testlerde ve golden set'te sabit: `2026-12-18T16:00:00+03:00` |
| Sırasız nesneler | `stableStringify` anahtarları sıralıyor. Aynı kutu her zaman aynı hash'i veriyor |
| Ağ (canlı API) | Testlerde Gemini ve Open-Meteo cevapları sahte (mock), yani tekrarlanabilir |

Ders slaytlarındaki maliyet sırasına göre **4 katman** var:

### 1) Birim testleri: `npm test` (39 test, ~0,3 sn, ücretsiz)

- **Şema (bilinen-iyi / bilinen-kötü):** 10 golden kutunun hepsi şemaya uyuyor. Katalog dışı tip, bozuk JSON, `javascript:` linki, geçersiz tarih ve saat dilimi reddediliyor.
- **Izgara:** boş yer bulma, satır dolunca alta geçme, çarpışmada aşağı itme, taşmama.
- **LLM çağrısı (mock):** istek `temperature 0 / seed 42 / şema` içeriyor. Aynı girdi aynı istek hash'ini, farklı girdi farklı hash'i veriyor. Zaman aşımı, 429, 500, ağ hatası, bozuk ve boş çıktı doğru hata koduna dönüşüyor.
- **Golden set tekrar oynatma:** `tests/golden.json` içindeki 10 niyet sahte cevapla boru hattından geçiyor. Tip ve kilit alan eşleşiyor, iki çalıştırmanın SHA-256'sı aynı. Kahinin kendisi de test ediliyor: bilerek yanlış verilen çıktı yakalanıyor.

### 2) Golden set, gerçek modelle: `npm run eval`

`tests/golden.json`: 10 sabit niyet ve her biri için beklenen kutu (türetilmiş kahin). Script her niyeti Gemini'ye **iki kez** gönderiyor ve şunlara bakıyor:

- `type` doğru mu? (kesin eşleşme)
- kilit alan doğru mu? (countdown → tarih, clock → saat dilimi, link → alan adı, weather → şehir, todo → madde sayısı, chart → sayılar)
- iki çalıştırmanın hash'i aynı mı? (determinizm)

Başlık ve açıklama gibi serbest metinler her çalıştırmada farklı kelimelerle gelebilir. Onları otomatik testte kıyaslamıyorum, insan kahinine bırakıyorum.

> **Sonuç:** `npm run eval` çıktısı (tests/eval-results.md) buraya yapıştırılacak.

### 3) Uçtan uca testler: `npm run test:visual` (Playwright, 7 test)

Gerçek bir Chrome'da Z1–Z7 ve Z9 senaryoları tek tek oynatılıyor: giriş, yanlış PIN, başka kullanıcının boş tuvali, önizleme, Evet/Hayır, sürükleme ve boyutlandırma (yeni konumun kaydedildiği de kontrol ediliyor), iyileştirme, silme, yenileme, tekrar giriş, API hatası, bozuk cevap, desteklenmeyen niyet ve bozulmuş localStorage.

### 4) Ekran görüntüsü testi: `tests/visual.spec.js`

Sabit bir tuval durumu (6 kutu, saat `page.clock` ile sabit, hava durumu sahte) `toHaveScreenshot` ile altın görüntüyle kıyaslanıyor. Font ve GPU farkları için %1 tolerans var. Altın görüntü: `tests/visual.spec.js-snapshots/`.

**Son çalıştırma:**

```
npm test               ->  39 / 39 geçti
npx playwright test    ->   7 /  7 geçti (art arda 2 kez çalıştırıldı, ikisinde de aynı sonuç)
```

---

## Sorgu başına maliyet

- Bir istek ≈ **950 girdi token'ı** (sistem promptu + şema + niyet) + ≈ **150 çıktı token'ı**.
- **Gemini ücretsiz katman:** 0 TL (dakika ve gün başına istek sınırı var. Sınır aşılırsa sayfa "Çok sık istek gönderildi" der).
- Ücretli katmana geçilirse Flash-Lite fiyatlarıyla istek başına yaklaşık **0,001 $'ın altında** (1000 istek < 1 $).
- Hava durumu (Open-Meteo) ücretsiz.

---

## Kurulum (kendi bilgisayarında çalıştırmak için)

Node.js 20 veya üstü gerekli.

```bash
git clone https://github.com/suedaknl/niyet-tuvali.git
cd niyet-tuvali/niyet-tuvali
copy .env.example .env      # Mac/Linux: cp .env.example .env
# .env dosyasını açıp GEMINI_API_KEY=... satırına kendi anahtarını yaz
npm run dev                 # http://localhost:3000
```

Ücretsiz Gemini anahtarı: https://aistudio.google.com/apikey

Testler:

```bash
npm test                          # birim testleri (paket kurmaya gerek yok)
npm install
npx playwright install chromium   # bir kere
npm run test:visual               # uçtan uca + ekran görüntüsü
npm run eval                      # gerçek modelle golden set (anahtar gerekli)
```

## Vercel'e yayınlama

1. Repoyu GitHub'a gönder.
2. vercel.com → **Add New → Project** → repoyu seç.
3. Framework Preset: **Other**. **Root Directory: `niyet-tuvali`**. Build Command ve Output Directory boş kalsın.
4. **Environment Variables:** `GEMINI_API_KEY` = anahtarın, `GEMINI_MODEL` = `gemini-3.5-flash-lite`.
5. **Deploy**.

> 🔐 API anahtarı **asla** repoda değil. `.env` dosyası `.gitignore`'da. Anahtar sadece Vercel'in ortam değişkeninde duruyor ve tarayıcıya hiç gönderilmiyor.

## Bilinen sınırlar

- Giriş yerel bir oturum: hesaplar ve tuvaller **o tarayıcıda** tutuluyor (ödevin izin verdiği "kullanıcı adı ile yerel oturum"). Başka cihazdan aynı tuvale erişmek için Firebase ya da Supabase'e geçmek gerekir.
- Yapay zekâ bazen "takvim" gibi katalogda olmayan bir istek alırsa kutu üretmiyor, nedenini söylüyor. Bu bilinçli bir tercih.
