/*
 * Приёмщик заявок с сайта Avenue Band → Telegram.
 * Платформа: Yandex Cloud Functions, Node.js 18+ (точка входа: index.handler).
 *
 * Переменные окружения функции (задаются в консоли Yandex Cloud, НЕ в коде сайта):
 *   TELEGRAM_TOKEN   — токен бота от @BotFather
 *   TELEGRAM_CHAT_ID — куда слать (id чата или группы; несколько — через запятую)
 *   ALLOWED_ORIGINS  — с каких сайтов принимать (через запятую)
 */

const MAX = { name: 80, phone: 40, date: 20, city: 120, event: 200, format: 40 };

function clip(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function corsHeaders(origin) {
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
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
function reply(statusCode, headers, obj) { return { statusCode, headers, body: JSON.stringify(obj) }; }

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
  if (d.website) return 'spam';                       /* скрытое поле-ловушка для ботов */
  if (d.consent !== true) return 'no_consent';
  if (!clip(d.name, MAX.name)) return 'no_name';
  if (clip(d.phone, MAX.phone).replace(/\D/g, '').length < 10) return 'no_phone';
  return null;
}

module.exports.handler = async function (event) {
  const hdrs = event.headers || {};
  const origin = hdrs.Origin || hdrs.origin || '';
  const cors = corsHeaders(origin);

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors.headers, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, cors.headers, { ok: false, error: 'method' });
  if (!cors.ok) return reply(403, cors.headers, { ok: false, error: 'origin' });

  let data;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
    if (raw.length > 10000) return reply(413, cors.headers, { ok: false, error: 'too_large' });
    data = JSON.parse(raw);
  } catch (e) {
    return reply(400, cors.headers, { ok: false, error: 'bad_json' });
  }

  const problem = validate(data);
  if (problem === 'spam') return reply(200, cors.headers, { ok: true });   /* ботам — «ок», заявку молча выбрасываем */
  if (problem) return reply(400, cors.headers, { ok: false, error: problem });

  const token = process.env.TELEGRAM_TOKEN;
  const chats = (process.env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!token || chats.length === 0) return reply(500, cors.headers, { ok: false, error: 'not_configured' });

  const text = formatMessage(data);
  let sent = 0;
  for (const chat of chats) {
    try {
      const r = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      const j = await r.json();
      if (j.ok) sent++; else console.error('telegram error', chat, j.description);
    } catch (e) {
      console.error('send failed', chat, e && e.message);
    }
  }
  return sent > 0 ? reply(200, cors.headers, { ok: true }) : reply(502, cors.headers, { ok: false, error: 'telegram' });
};

module.exports._formatMessage = formatMessage;
module.exports._validate = validate;
