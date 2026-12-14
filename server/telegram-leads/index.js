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
/* Запрос к Telegram: принудительно IPv4 и свой таймаут (в облаке IPv6 к Telegram часто «висит») */
const https = require('https');
function tgSend(token, payload) {
  const body = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: process.env.TELEGRAM_API_HOST || 'api.telegram.org', family: 4, method: 'POST',
      path: '/bot' + token + '/sendMessage',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 7000
    }, (res) => {
      let buf = ''; res.on('data', (c) => (buf += c));
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad_response ' + res.statusCode)); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body);
  });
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
  let sent = 0, lastErr = '';
  for (const chat of chats) {
    try {
      const j = await tgSend(token, { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
      if (j.ok) sent++; else { lastErr = j.description || 'telegram'; console.error('telegram error', chat, lastErr); }
    } catch (e) {
      lastErr = e && e.message; console.error('send failed', chat, lastErr);
    }
  }
  return sent > 0 ? reply(200, cors.headers, { ok: true }) : reply(502, cors.headers, { ok: false, error: 'telegram', detail: lastErr });
};

module.exports._formatMessage = formatMessage;
module.exports._validate = validate;
