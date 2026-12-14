/*
 * Приёмщик заявок с сайта Avenue Band → Telegram.
 * Платформа: Cloudflare Workers (бесплатный тариф).
 *
 * Переменные (Settings → Variables and Secrets), в код сайта НЕ попадают:
 *   TELEGRAM_TOKEN   — токен бота от @BotFather (тип Secret)
 *   TELEGRAM_CHAT_ID — куда слать (id чата; несколько — через запятую)
 *   ALLOWED_ORIGINS  — с каких сайтов принимать (через запятую)
 */

const MAX = { name: 80, phone: 40, date: 20, city: 120, event: 200, format: 40 };

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function cors(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.length === 0 || allowed.includes(origin);
  return {
    ok,
    headers: {
      'Access-Control-Allow-Origin': ok ? (origin || '*') : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
      'Content-Type': 'application/json; charset=utf-8'
    }
  };
}
const reply = (status, headers, obj) => new Response(JSON.stringify(obj), { status, headers });

function formatMessage(d) {
  const v = (k) => esc(clip(d[k], MAX[k]) || '—');
  const tel = clip(d.phone, MAX.phone).replace(/[^\d+]/g, '');
  return [
    '🎸 <b>Новая заявка с сайта Avenue Band</b>',
    '',
    '👤 <b>Имя:</b> ' + v('name'),
    '📞 <b>Телефон:</b> <a href="tel:' + tel + '">' + v('phone') + '</a>',
    '📅 <b>Дата:</b> ' + v('date'),
    '📍 <b>Город:</b> ' + v('city'),
    '🎉 <b>Мероприятие:</b> ' + v('event'),
    '🎶 <b>Формат:</b> ' + v('format'),
    '',
    '<i>Согласие на обработку ПД: да</i>'
  ].join('\n');
}

function validate(d) {
  if (!d || typeof d !== 'object') return 'bad_json';
  if (d.website) return 'spam';                       // скрытое поле-ловушка для ботов
  if (d.consent !== true) return 'no_consent';
  if (!clip(d.name, MAX.name)) return 'no_name';
  if (clip(d.phone, MAX.phone).replace(/\D/g, '').length < 10) return 'no_phone';
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const c = cors(origin, env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: c.headers });
    if (request.method === 'GET') return reply(200, c.headers, { ok: true, service: 'avenue-band-leads' });
    if (request.method !== 'POST') return reply(405, c.headers, { ok: false, error: 'method' });
    if (!c.ok) return reply(403, c.headers, { ok: false, error: 'origin' });

    let data;
    try {
      const raw = await request.text();
      if (raw.length > 10000) return reply(413, c.headers, { ok: false, error: 'too_large' });
      data = JSON.parse(raw);
    } catch (e) {
      return reply(400, c.headers, { ok: false, error: 'bad_json' });
    }

    const problem = validate(data);
    if (problem === 'spam') return reply(200, c.headers, { ok: true });   // ботам — «ок», заявку выбрасываем
    if (problem) return reply(400, c.headers, { ok: false, error: problem });

    const token = env.TELEGRAM_TOKEN;
    const chats = (env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!token || chats.length === 0) return reply(500, c.headers, { ok: false, error: 'not_configured' });

    const text = formatMessage(data);
    let sent = 0, lastErr = '';
    for (const chat of chats) {
      try {
        const r = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true })
        });
        const j = await r.json();
        if (j.ok) sent++; else lastErr = j.description || 'telegram';
      } catch (e) {
        lastErr = (e && e.message) || 'fetch';
      }
    }
    return sent > 0 ? reply(200, c.headers, { ok: true }) : reply(502, c.headers, { ok: false, error: 'telegram', detail: lastErr });
  }
};
