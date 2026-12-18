// =====================================================================
// widgets.js — Hazır bileşen kataloğu
// ---------------------------------------------------------------------
// LLM'in seçtiği JSON tanımı, buradaki BİZİM yazdığımız bileşenlerle
// çizilir. Hiçbir yerde innerHTML ile model metni basılmaz; her şey
// textContent ile yazılır -> XSS (zararlı kod çalıştırma) mümkün değil.
//
// Her bileşen: render(def, ctx) -> { el, destroy }
//   ctx.onPropsChange(yeniProps): kullanıcı kutunun içinde bir şeyi
//                                  değiştirince (ör. todo tiki) kaydet
// =====================================================================

// Küçük DOM yardımcısı: h('div', {class:'x'}, 'metin', çocuk...)
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const pad = (n) => String(n).padStart(2, '0');

// ----------------------------- NOT -----------------------------------
function note(def) {
  return { el: h('p', { class: 'w-note' }, def.props.text) };
}

// --------------------------- YAPILACAKLAR ----------------------------
function todo(def, ctx) {
  const items = def.props.items.map((it) => ({ ...it }));
  const list = h('ul', { class: 'w-todo' });
  const save = () => ctx.onPropsChange({ ...def.props, items: items.map((it) => ({ ...it })) });

  function draw() {
    list.replaceChildren(
      ...items.map((it, i) =>
        h(
          'li',
          { class: it.done ? 'done' : '' },
          h('label', {},
            h('input', {
              type: 'checkbox',
              checked: it.done,
              onchange: (e) => {
                items[i].done = e.target.checked;
                save();
                draw();
              },
            }),
            h('span', {}, it.label),
          ),
        ),
      ),
    );
    if (!items.length) list.append(h('li', { class: 'muted' }, 'Henüz madde yok — aşağıdan ekle.'));
  }
  draw();

  // Kutunun içinden yeni madde ekleme (yapay zekâya gerek yok)
  const input = h('input', { type: 'text', placeholder: '+ madde ekle', maxlength: '120', 'aria-label': 'Yeni madde' });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      items.push({ label: input.value.trim(), done: false });
      input.value = '';
      save();
      draw();
    }
  });
  const done = () => items.filter((i) => i.done).length;
  return { el: h('div', { class: 'w-todo-wrap' }, list, input), stats: done };
}

// --------------------------- GERİ SAYIM ------------------------------
function countdown(def, ctx) {
  const target = Date.parse(def.props.target);
  const start = def.props.start ? Date.parse(def.props.start) : Date.parse(ctx.createdAt || def.props.target);
  const big = h('div', { class: 'w-count-big' });
  const sub = h('div', { class: 'w-count-sub' });
  const bar = h('div', { class: 'w-progress-fill' });
  const progress = def.props.showProgress
    ? h('div', { class: 'w-progress', role: 'progressbar', 'aria-label': 'İlerleme' }, bar)
    : null;
  const pct = h('div', { class: 'w-count-pct' });

  function tick() {
    const now = ctx.now();
    let diff = Math.max(0, target - now);
    const d = Math.floor(diff / 86400000);
    diff -= d * 86400000;
    const hh = Math.floor(diff / 3600000);
    diff -= hh * 3600000;
    const mm = Math.floor(diff / 60000);
    const ss = Math.floor((diff - mm * 60000) / 1000);
    if (target <= now) {
      big.textContent = 'Zaman geldi! 🎉';
      sub.textContent = '';
    } else {
      big.textContent = `${d} gün`;
      sub.textContent = `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
    }
    if (progress) {
      const total = target - start;
      const p = total > 0 ? Math.min(100, Math.max(0, ((now - start) / total) * 100)) : 100;
      bar.style.width = p.toFixed(1) + '%';
      pct.textContent = `%${Math.floor(p)} tamamlandı`;
    }
  }
  tick();
  const t = setInterval(tick, 1000);
  const dateStr = new Date(target).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' });
  return {
    el: h('div', { class: 'w-count' }, h('div', { class: 'w-count-row' }, big, sub), progress, progress ? pct : null, h('div', { class: 'muted small' }, dateStr)),
    destroy: () => clearInterval(t),
  };
}

// ------------------------------ SAAT ---------------------------------
function clock(def, ctx) {
  const time = h('div', { class: 'w-clock-time' });
  const zone = h('div', { class: 'muted small' }, def.props.timezone.replace('_', ' '));
  const fmt = new Intl.DateTimeFormat('tr-TR', {
    timeZone: def.props.timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const tick = () => (time.textContent = fmt.format(new Date(ctx.now())));
  tick();
  const t = setInterval(tick, 1000);
  return { el: h('div', { class: 'w-clock' }, time, zone), destroy: () => clearInterval(t) };
}

// ------------------------------ LİNK ---------------------------------
function link(def) {
  let host = def.props.url;
  try {
    host = new URL(def.props.url).hostname;
  } catch {
    /* schema zaten kontrol etti */
  }
  return {
    el: h('a', { class: 'w-link', href: def.props.url, target: '_blank', rel: 'noopener noreferrer' }, '↗ ', host),
  };
}

// --------------------------- HAVA DURUMU -----------------------------
// Open-Meteo: ücretsiz, API anahtarı istemiyor. 30 dk önbellek.
const WMO = {
  0: ['Açık', '☀️'], 1: ['Az bulutlu', '🌤️'], 2: ['Parçalı bulutlu', '⛅'], 3: ['Kapalı', '☁️'],
  45: ['Sisli', '🌫️'], 48: ['Sisli', '🌫️'], 51: ['Çisenti', '🌦️'], 53: ['Çisenti', '🌦️'], 55: ['Çisenti', '🌦️'],
  61: ['Yağmurlu', '🌧️'], 63: ['Yağmurlu', '🌧️'], 65: ['Sağanak', '🌧️'], 71: ['Karlı', '🌨️'], 73: ['Karlı', '🌨️'],
  75: ['Yoğun kar', '❄️'], 80: ['Sağanak', '🌦️'], 81: ['Sağanak', '🌧️'], 82: ['Şiddetli sağanak', '⛈️'], 95: ['Fırtına', '⛈️'],
};
const weatherCache = new Map();

async function fetchWeather(city) {
  const hit = weatherCache.get(city);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.data;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const g = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`,
      { signal: ctl.signal },
    ).then((r) => r.json());
    const place = g?.results?.[0];
    if (!place) throw new Error('Şehir bulunamadı');
    const f = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
        '&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1',
      { signal: ctl.signal },
    ).then((r) => r.json());
    const data = {
      name: place.name,
      temp: Math.round(f.current.temperature_2m),
      code: f.current.weather_code,
      wind: Math.round(f.current.wind_speed_10m),
      max: Math.round(f.daily.temperature_2m_max[0]),
      min: Math.round(f.daily.temperature_2m_min[0]),
    };
    weatherCache.set(city, { at: Date.now(), data });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function weather(def) {
  const el = h('div', { class: 'w-weather' }, h('div', { class: 'muted' }, 'Hava durumu yükleniyor…'));
  let alive = true;
  fetchWeather(def.props.city)
    .then((d) => {
      if (!alive) return;
      const [label, icon] = WMO[d.code] || ['—', '🌡️'];
      el.replaceChildren(
        h('div', { class: 'w-weather-main' }, h('span', { class: 'w-weather-icon' }, icon), h('span', { class: 'w-weather-temp' }, `${d.temp}°`)),
        h('div', {}, `${d.name} · ${label}`),
        h('div', { class: 'muted small' }, `En yüksek ${d.max}° · En düşük ${d.min}° · Rüzgâr ${d.wind} km/s`),
      );
    })
    .catch(() => {
      if (!alive) return;
      el.replaceChildren(h('div', { class: 'w-error' }, `“${def.props.city}” için hava durumu alınamadı. Şehir adını kontrol et.`));
    });
  return { el, destroy: () => (alive = false) };
}

// ----------------------------- GRAFİK --------------------------------
function chart(def) {
  const data = def.props.data;
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const NS = 'http://www.w3.org/2000/svg';
  const W = 100, H = 60, gap = 2;
  const bw = (W - gap * (data.length - 1)) / data.length;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 12}`);
  svg.setAttribute('class', 'w-chart');
  svg.setAttribute('preserveAspectRatio', 'none');
  data.forEach((d, i) => {
    const bh = Math.max(0, (d.value / max) * H);
    const x = i * (bw + gap);
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x);
    r.setAttribute('y', H - bh);
    r.setAttribute('width', bw);
    r.setAttribute('height', bh);
    r.setAttribute('rx', 1);
    const tt = document.createElementNS(NS, 'title');
    tt.textContent = `${d.label}: ${d.value}`;
    r.append(tt);
    svg.append(r);
  });
  const labels = h('div', { class: 'w-chart-labels' }, data.map((d) => h('span', { title: `${d.label}: ${d.value}` }, d.label)));
  const values = h('div', { class: 'w-chart-labels values' }, data.map((d) => h('span', {}, String(d.value))));
  return { el: h('div', { class: 'w-chart-wrap' }, values, svg, labels) };
}

export const RENDERERS = { note, todo, countdown, clock, link, weather, chart };

export const TYPE_LABELS = {
  note: 'Not', todo: 'Yapılacaklar', countdown: 'Geri sayım', clock: 'Saat',
  link: 'Bağlantı', weather: 'Hava durumu', chart: 'Grafik',
};

// Tek giriş noktası. Bileşen hata fırlatırsa kutu kırmızı bir hata
// mesajı gösterir ama sayfanın geri kalanı çalışmaya devam eder (Z9).
export function renderWidget(def, ctx) {
  const fn = RENDERERS[def.type];
  try {
    if (!fn) throw new Error('bilinmeyen tip');
    const out = fn(def, ctx);
    return { el: out.el, destroy: out.destroy || (() => {}) };
  } catch (e) {
    console.error(e);
    return { el: h('div', { class: 'w-error' }, 'Bu kutu çizilemedi.'), destroy: () => {} };
  }
}

export { h };
