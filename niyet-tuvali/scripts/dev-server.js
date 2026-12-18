// =====================================================================
// scripts/dev-server.js — Bilgisayarında denemek için küçük sunucu
// ---------------------------------------------------------------------
// Kullanım:  npm run dev   ->  http://localhost:3000
// Vercel'deki gibi davranır: dosyaları sunar, /api/widget isteklerini
// api/widget.js'e yollar. .env dosyasındaki GEMINI_API_KEY'i okur.
// Hiçbir ek paket gerektirmez.
// =====================================================================

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;

// .env dosyasını oku (dotenv paketine gerek yok)
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { default: handler } = await import('../api/widget.js');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/widget') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      let body = raw;
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        /* handler kendisi 400 döner */
      }
      // Vercel'in res.status().json() arayüzünü taklit et
      const shim = {
        setHeader: (k, v) => res.setHeader(k, v),
        status(code) {
          res.statusCode = code;
          return shim;
        },
        json(obj) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
          return shim;
        },
      };
      return handler({ method: req.method, body }, shim);
    }

    let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (!file.startsWith(ROOT)) {
      res.statusCode = 403;
      return res.end('yasak');
    }
    if (url.pathname === '/') file = path.join(ROOT, 'index.html');
    try {
      const data = await readFile(file);
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end('Bulunamadı');
    }
  })
  .listen(PORT, () => {
    console.log(`Niyet Tuvali çalışıyor: http://localhost:${PORT}`);
    if (!process.env.GEMINI_API_KEY) console.log('UYARI: GEMINI_API_KEY yok. .env dosyası oluştur (bkz. .env.example).');
  });
