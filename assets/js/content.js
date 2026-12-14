/* =========================================================
   Контент сайта из content/site.json (его правит админка /admin/).
   1) загружаем JSON, 2) раскладываем тексты/фото/списки по странице,
   3) подключаем main.js (анимации, слайдеры, форма).
   Если JSON не загрузился — остаётся текст, вшитый в index.html.
   В режиме правки (?edit=1, внутри админки) данные берутся из черновика админки.
   ========================================================= */
(() => {
  const EDIT = /[?&]edit=1/.test(location.search) && window.parent !== window;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = (o, p) => p.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
  // *слово* → выделение (в именах — серым курсивом, в остальных — жирным); перенос строки → <br>
  const rich = (s, tag = 'em') => esc(s).replace(/\*([^*]+)\*/g, `<${tag}>$1</${tag}>`).replace(/\n/g, '<br>');
  const plain = (s) => String(s || '').replace(/\*[^*]*\*/g, '').replace(/\s+/g, ' ').trim();
  const src = (p) => (EDIT && window.parent.__abSrc ? window.parent.__abSrc(p) : p);
  const play = '<span class="play"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>';

  function apply(D) {
    window.__AB = D;
    const T = D.texts || {}, C = D.contacts || {}, I = D.images || {};
    if (D.seo) {
      if (D.seo.title) document.title = D.seo.title;
      const md = $('meta[name="description"]'); if (md && D.seo.description) md.content = D.seo.description;
    }

    // одиночные тексты: data-c="texts.ключ"
    $$('[data-c]').forEach((el) => {
      const v = get(D, el.dataset.c); if (v == null) return;
      if (el.hasAttribute('data-rich')) el.innerHTML = rich(v, el.dataset.rich || 'em');
      else el.textContent = v;
    });

    // контакты
    if (C.phone) $$('a[href^="tel:"]').forEach((a) => (a.href = 'tel:' + C.phone));
    if (C.phoneLabel) $$('[data-phone]').forEach((el) => (el.textContent = C.phoneLabel));
    if (C.telegram) $$('a[data-tg]').forEach((a) => (a.href = C.telegram));
    if (C.vk) $$('a[data-vk]').forEach((a) => (a.href = C.vk));

    // фото
    const setImg = (sel, p) => { const el = $(sel); if (el && p) el.src = src(p); };
    setImg('.hero__img', I.hero);
    const hm = $('.hero__media source'); if (hm && I.heroMobile) hm.srcset = src(I.heroMobile);
    setImg('.cta__bg', I.cta);
    setImg('.booking__side img', I.booking);
    $$('.clients__track img').forEach((im) => I.clients && (im.src = src(I.clients)));
    const cm = $('.clients__marquee'); if (cm && I.clientsAlt) cm.setAttribute('aria-label', I.clientsAlt);

    // теги в hero
    const tags = $('.hero__tags');
    if (tags && D.heroTags) tags.innerHTML = D.heroTags.map((t, i) => `<li data-c="heroTags.${i}">${esc(t)}</li>`).join('');

    // бегущая строка (дважды — для бесконечной прокрутки)
    const tr = $('.ticker__track');
    if (tr && D.ticker) {
      const one = D.ticker.map((t) => `<span>${esc(t)}</span><i>✦</i>`).join('');
      tr.innerHTML = one + one;
    }

    // цифры
    const st = $('.stats');
    if (st && D.stats) st.innerHTML = D.stats.map((s, i) => `<div class="stat reveal" data-item="stats.${i}">
      <img src="${esc(src(s.img))}" alt="" loading="lazy" data-img="stats.${i}.img">
      <div class="stat__body"><b class="counter" data-to="${+s.value || 0}" data-prefix="${esc(s.prefix || '')}" data-suffix="${esc(s.suffix || '')}">${esc((s.prefix || '') + (s.value || 0) + (s.suffix || ''))}</b><span data-c="stats.${i}.label" data-multiline>${rich(s.label)}</span></div>
    </div>`).join('');

    // форматы
    const fg = $('.formats__grid');
    if (fg && D.formats) fg.innerHTML = D.formats.map((f, i) => `<article class="fcard reveal" data-tilt data-item="formats.${i}">
      <button class="fcard__media" data-video="${esc(src(f.video || ''))}"${f.start ? ` data-start="${+f.start}"` : ''} data-poster="${esc(src(f.img))}" aria-label="Смотреть видео: ${esc(f.title)}">
        <img src="${esc(src(f.img))}" alt="${esc(f.title)} — Avenue Band" loading="lazy">${f.video ? play : ''}
      </button>
      <h3 class="fcard__title" data-c="formats.${i}.title">${esc(f.title)}</h3>
      <p class="fcard__lead" data-c="formats.${i}.lead">${esc(f.lead)}</p>
      <p class="fcard__text" data-c="formats.${i}.text">${esc(f.text)}</p>
      ${f.inc ? `<p class="fcard__inc"><b data-c="texts.formats_inc_label">${esc(T.formats_inc_label || 'Включает:')}</b> <span data-c="formats.${i}.inc">${esc(f.inc)}</span></p>` : ''}
      <button class="btn btn--block" data-open="booking" data-format="${esc(f.title)}"><span data-c="texts.formats_btn">${esc(T.formats_btn || 'Забронировать')}</span></button>
    </article>`).join('');
    // форматы в подвале и в форме
    const ff = $('[data-formats-footer]');
    if (ff && D.formats) ff.innerHTML = `<h4 data-c="texts.footer_formats">${esc(T.footer_formats || 'Форматы')}</h4>` + D.formats.map((f) => `<a href="#format">${esc(f.title)}</a>`).join('');
    const chips = $('#bookingForm .chips');
    if (chips && D.formats) chips.innerHTML = D.formats.map((f, i) => `<label><input type="radio" name="format" value="${esc(f.title)}"${i ? '' : ' checked'}><span>${esc(f.title)}</span></label>`).join('');

    // видео
    const rl = $('#reels');
    if (rl && D.reels) rl.innerHTML = D.reels.map((r, i) => `<button class="reel" data-video="${esc(src(r.video))}" data-item="reels.${i}"><video muted loop playsinline preload="none"${r.poster ? ` poster="${esc(src(r.poster))}"` : ''} data-src="${esc(src(r.video))}"></video><span class="play play--sm"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></button>`).join('');

    // образы и галерея (галерею строит main.js из window.__AB.gallery)
    const cf = $('.coverflow__stage');
    if (cf && D.looks) cf.innerHTML = D.looks.map((p, i) => `<img src="${esc(src(p))}" alt="Образ Avenue Band" draggable="false" data-item="looks.${i}">`).join('');
    if (D.gallery && D.gallery.length) { const gm = $('#galMain'); if (gm) gm.src = src(D.gallery[0]); }

    // участники
    const bg = $('.band__grid');
    if (bg && D.members) bg.innerHTML = D.members.map((m, i) => `<article class="member reveal" data-item="members.${i}">
      <div class="member__photo"><img src="${esc(src(m.photo))}" alt="${esc(plain(m.name))}" loading="lazy" data-img="members.${i}.photo"></div>
      <div class="member__info">
        <h3 data-c="members.${i}.name" data-rich>${rich(m.name)}</h3>
        <p class="member__role" data-c="members.${i}.role">${esc(m.role)}</p>
        <p data-c="members.${i}.text">${esc(m.text)}</p>
        ${m.motto || EDIT ? `<p class="member__motto" data-c="members.${i}.motto">${esc(m.motto || '')}</p>` : ''}
      </div>
    </article>`).join('');

    // отзывы
    const rg = $('.reviews__grid');
    if (rg && D.reviews) rg.innerHTML = D.reviews.map((r, i) => {
      const n = Math.max(1, Math.min(5, +r.stars || 5));
      return `<article class="review" data-item="reviews.${i}">
        <div class="stars" aria-label="${n} из 5">${'★'.repeat(n)}</div>
        <p data-c="reviews.${i}.text">${esc(r.text)}</p>
        <footer><b data-c="reviews.${i}.name">${esc(r.name)}</b><span data-c="reviews.${i}.role">${esc(r.role)}</span></footer>
      </article>`;
    }).join('');
  }

  function loadMain() {
    if (window.__abMainLoaded) return; window.__abMainLoaded = true;
    const s = document.createElement('script');
    s.src = (document.currentScript && document.currentScript.dataset.main) || $('script[data-main]').dataset.main;
    document.body.appendChild(s);
  }

  const run = (D) => { try { if (D) apply(D); } catch (e) { console.error('content', e); } loadMain(); };

  if (EDIT) {
    document.documentElement.classList.add('ab-edit');
    let D = null;
    try { D = window.parent.__abDraft && window.parent.__abDraft(); } catch (e) { /* нет доступа */ }
    run(D);
  } else {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
    fetch('content/site.json', { cache: 'no-cache', signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((D) => { clearTimeout(t); run(D); })
      .catch(() => { clearTimeout(t); run(null); });
  }
})();
