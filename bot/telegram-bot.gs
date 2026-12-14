/**
 * Avenue Band — приём заявок с сайта в Telegram.
 * Google Apps Script (script.google.com). Токен бота хранится в «Свойствах скрипта»,
 * в код сайта он не попадает.
 *
 * Свойства скрипта (Настройки проекта → Свойства скрипта):
 *   BOT_TOKEN — токен от @BotFather
 *   CHAT_IDS  — заполняется автоматически функцией setup()
 */
const PROPS = PropertiesService.getScriptProperties();

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.website) return json_({ ok: true });            // ловушка для спам-ботов
    if (!d.name || !d.phone) return json_({ ok: false, error: 'empty' });

    // не больше 20 заявок в минуту — защита от флуда
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get('rate') || 0);
    if (n > 20) return json_({ ok: false, error: 'rate' });
    cache.put('rate', String(n + 1), 60);

    const f = (v) => esc_(String(v || '—').slice(0, 300));
    const tel = String(d.phone).replace(/[^\d+]/g, '');
    const text =
      '🎸 <b>Новая заявка с сайта Avenue Band</b>\n\n' +
      '👤 <b>Имя:</b> ' + f(d.name) + '\n' +
      '📞 <b>Телефон:</b> <a href="tel:' + tel + '">' + f(d.phone) + '</a>\n' +
      '📅 <b>Дата:</b> ' + f(d.date) + '\n' +
      '📍 <b>Город:</b> ' + f(d.city) + '\n' +
      '🎉 <b>Мероприятие:</b> ' + f(d.event) + '\n' +
      '🎶 <b>Формат:</b> ' + f(d.format);

    const chats = chats_();
    if (!chats.length) throw new Error('Нет получателей — запустите setup()');
    let sent = 0;
    chats.forEach((id) => { if (send_(id, text)) sent++; });
    return json_({ ok: sent > 0 });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function doGet() { return json_({ ok: true, service: 'avenue-band-leads' }); }

/** 1 раз: напишите боту /start (или добавьте его в группу), затем запустите setup(). */
function setup() {
  const res = api_('getUpdates', {});
  const ids = new Set(chats_());
  (res.result || []).forEach((u) => {
    const m = u.message || u.channel_post || (u.my_chat_member && u.my_chat_member);
    const chat = m && m.chat;
    if (chat) ids.add(String(chat.id));
  });
  PROPS.setProperty('CHAT_IDS', Array.from(ids).join(','));
  console.log('Получатели заявок: ' + (Array.from(ids).join(', ') || 'нет — сначала напишите боту /start'));
  test();
}

/** Пробная заявка — проверить, что всё работает. */
function test() {
  chats_().forEach((id) => send_(id, '✅ Бот Avenue Band подключён. Заявки с сайта будут приходить сюда.'));
}

function chats_() { return (PROPS.getProperty('CHAT_IDS') || '').split(',').filter(String); }
function send_(chatId, text) {
  const r = api_('sendMessage', { chat_id: chatId, text: text, parse_mode: 'HTML', disable_web_page_preview: true });
  return r && r.ok;
}
function api_(method, payload) {
  const token = PROPS.getProperty('BOT_TOKEN');
  if (!token) throw new Error('Добавьте BOT_TOKEN в свойства скрипта');
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  return JSON.parse(r.getContentText());
}
function esc_(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
