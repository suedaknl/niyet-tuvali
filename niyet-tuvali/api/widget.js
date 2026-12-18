// =====================================================================
// api/widget.js — Vercel Serverless Function (POST /api/widget)
// ---------------------------------------------------------------------
// Tarayıcı buraya { intent, current, now } gönderir.
// Bu fonksiyon Gemini'yi ÇAĞIRIR (API anahtarı burada, gizli kalır),
// gelen JSON'u doğrular ve { widget } döner.
// Hata olursa { error, code } döner; sayfa çökmez (Z9).
//
// GEMINI_API_KEY ortam değişkeni Vercel panelinden girilir,
// ASLA repoya yazılmaz.
// =====================================================================

import { generateWidget, WidgetError, DEFAULT_MODEL } from '../src/llm.js';
import { isObj } from '../src/util.js';

const MAX_INTENT = 300;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Sadece POST kabul edilir.', code: 'METHOD' });
  }

  // Vercel JSON gövdeyi genelde kendisi çözer; string gelirse biz çözeriz.
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'İstek gövdesi geçerli JSON değil.', code: 'BAD_REQUEST' });
    }
  }
  if (!isObj(body)) return res.status(400).json({ error: 'İstek gövdesi eksik.', code: 'BAD_REQUEST' });

  const intent = typeof body.intent === 'string' ? body.intent.trim() : '';
  if (!intent) return res.status(400).json({ error: 'Bir şey yazmalısın.', code: 'EMPTY_INTENT' });
  if (intent.length > MAX_INTENT) {
    return res.status(400).json({ error: `İstek en fazla ${MAX_INTENT} karakter olabilir.`, code: 'TOO_LONG' });
  }
  const now = typeof body.now === 'string' && body.now ? body.now : new Date().toISOString();
  const current = isObj(body.current) ? body.current : null;

  try {
    const widget = await generateWidget({
      intent,
      current,
      now,
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    });
    return res.status(200).json({ widget });
  } catch (e) {
    if (e instanceof WidgetError) {
      return res.status(e.status).json({ error: e.message, code: e.code });
    }
    console.error(e);
    return res.status(500).json({ error: 'Beklenmeyen bir sunucu hatası oldu.', code: 'INTERNAL' });
  }
}
