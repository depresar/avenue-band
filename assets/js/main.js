(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const body = document.body;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const D = window.__AB || {}, T = D.texts || {}, C = D.contacts || {};
  const EDIT = document.documentElement.classList.contains('ab-edit'); // правка в админке

  /* ---------- Прелоадер ---------- */
  const ready = () => {
    body.classList.remove('is-loading');
    requestAnimationFrame(() => body.classList.add('is-ready'));
    // после анимации появления снимаем обрезку строк — чтобы свечение BAND было мягким пятном
    setTimeout(() => body.classList.add('is-revealed'), 1700);
  };
  if (document.readyState === 'complete') setTimeout(ready, 300);
  else window.addEventListener('load', () => setTimeout(ready, 300));
  setTimeout(ready, 3500); // страховка

  /* ---------- Шапка ---------- */
  const header = $('#header');
  let lastY = 0;
  const onScroll = () => {
    const y = scrollY;
    header.classList.toggle('is-scrolled', y > 40);
    header.classList.toggle('is-hidden', y > 600 && y > lastY && !$('#nav').classList.contains('is-open'));
    lastY = y;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* бургер */
  const burger = $('#burger'), nav = $('#nav');
  const toggleNav = (open) => {
    nav.classList.toggle('is-open', open);
    burger.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', open);
    body.classList.toggle('is-locked', open);
    body.classList.toggle('nav-open', open);
  };
  burger.addEventListener('click', () => toggleNav(!nav.classList.contains('is-open')));
  $$('a', nav).forEach(a => a.addEventListener('click', () => toggleNav(false)));

  /* подсветка активного пункта меню */
  const sections = $$('#about, #format, #gallery, #reviews, #contact');
  const navLinks = $$('.nav a[href^="#"]');
  const secObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) navLinks.forEach(l => l.classList.toggle('is-active', l.getAttribute('href') === '#' + e.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach(s => secObs.observe(s));

  /* ---------- Разбивка заголовков на буквы ---------- */
  if (!EDIT) $$('[data-split]').forEach(el => {
    const words = el.textContent.trim().split(/\s+/);
    let i = 0;
    el.innerHTML = words.map(w => '<span class="word">' + [...w].map(ch => `<span class="char" style="--i:${i++}">${ch}</span>`).join('') + '</span>').join(' ');
  });

  /* ---------- Появление при скролле ---------- */
  const revObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      revObs.unobserve(e.target);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
  // ступенчатая задержка для соседних элементов
  $$('.formats__grid, .band__grid, .reviews__grid, .stats').forEach(g => $$('.reveal', g).forEach((el, i) => el.style.setProperty('--d', (i % 4) * 0.1 + 's')));
  $$('.reveal, [data-split], .footer__mega').forEach(el => revObs.observe(el));

  /* ---------- Счётчики ---------- */
  const cntObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      cntObs.unobserve(e.target);
      const el = e.target, to = +el.dataset.to, pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
      if (reduce) return;
      const dur = 2000, t0 = performance.now();
      const tick = (t) => {
        const p = Math.min((t - t0) / dur, 1), v = Math.floor((1 - Math.pow(1 - p, 3)) * to);
        el.textContent = pre + v + suf;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.6 });
  $$('.counter').forEach(c => { if (!reduce) c.textContent = (c.dataset.prefix || '') + '0' + (c.dataset.suffix || ''); cntObs.observe(c); });

  /* ---------- Параллакс hero ---------- */
  const heroImg = $('.hero__img');
  if (!reduce && heroImg) {
    let mx = 0, my = 0, sy = 0, raf;
    const apply = () => { raf = null; heroImg.style.translate = `${mx * -14}px ${my * -10 + sy * 0.25}px`; };
    const req = () => { if (!raf) raf = requestAnimationFrame(apply); };
    if (canHover) addEventListener('mousemove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; req(); }, { passive: true });
    addEventListener('scroll', () => { sy = innerWidth > 767 ? Math.min(scrollY, innerHeight) : 0; req(); }, { passive: true });
  }

  /* ---------- Красные пятна двигаются при скролле ---------- */
  const glows = $$('.glow');
  if (!reduce && glows.length) {
    let graf;
    const moveGlows = () => {
      graf = null;
      const vh = innerHeight;
      glows.forEach((g, i) => {
        const sec = g.parentElement.getBoundingClientRect();
        if (sec.bottom < -200 || sec.top > vh + 200) return;
        const raw = (sec.top + sec.height / 2 - vh / 2) * (i % 2 ? 0.22 : -0.18);
        const k = Math.max(-140, Math.min(140, raw));
        g.style.translate = (k * 0.25).toFixed(1) + 'px ' + k.toFixed(1) + 'px';
      });
    };
    addEventListener('scroll', () => { if (!graf) graf = requestAnimationFrame(moveGlows); }, { passive: true });
    moveGlows();
  }

  /* ---------- 3D-наклон карточек форматов ---------- */
  if (canHover && !reduce) {
    $$('[data-tilt]').forEach(card => {
      card.addEventListener('mousemove', e => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        card.style.transform = `perspective(1000px) rotateY(${x * 8}deg) rotateX(${y * -8}deg) translateY(-6px)`;
      });
      card.addEventListener('mouseleave', () => { card.style.transform = ''; });
    });
  }

  /* ---------- Модалки ---------- */
  let lastFocus = null;
  const openModal = (id) => {
    const m = document.getElementById(id);
    if (!m) return;
    lastFocus = document.activeElement;
    m.classList.add('is-open');
    body.classList.add('is-locked');
    setTimeout(() => { const f = m.querySelector('input, .modal__close'); f && f.focus({ preventScroll: true }); }, 200);
  };
  const closeModal = (m) => {
    m.classList.remove('is-open');
    if (!$('.modal.is-open')) body.classList.remove('is-locked');
    if (m.id === 'videoModal') { const v = $('#videoPlayer'); v.pause(); setTimeout(() => { v.removeAttribute('src'); v.load(); }, 400); }
    lastFocus && lastFocus.focus({ preventScroll: true });
  };
  $$('[data-open]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.format) { const r = $(`#bookingForm input[name="format"][value="${b.dataset.format}"]`); r && (r.checked = true); }
    openModal(b.dataset.open);
  }));
  $$('.modal').forEach(m => $$('[data-close]', m).forEach(c => c.addEventListener('click', () => closeModal(m))));
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { const m = $('.modal.is-open'); m && closeModal(m); toggleNav(false); }
  });

  /* ---------- Видео ---------- */
  const player = $('#videoPlayer');
  $$('[data-video]').forEach(b => b.addEventListener('click', () => {
    player.src = b.dataset.video;
    const start = +b.dataset.start || 0;
    if (b.dataset.poster) player.poster = b.dataset.poster; else player.removeAttribute('poster');
    player.addEventListener('loadedmetadata', () => { if (start) player.currentTime = start; player.play().catch(() => {}); }, { once: true });
    openModal('videoModal');
  }));

  /* превью рилсов: на десктопе играют при наведении */
  $$('.reel').forEach(r => {
    const v = $('video', r);
    const load = () => { if (!v.src) v.src = v.dataset.src; };
    if (canHover) {
      r.addEventListener('mouseenter', () => { load(); v.play().then(() => r.classList.add('is-playing')).catch(() => {}); });
      r.addEventListener('mouseleave', () => { v.pause(); r.classList.remove('is-playing'); });
    }
  });
  $$('[data-scroll]').forEach(b => b.addEventListener('click', () => {
    const t = $('#reels'); t.scrollBy({ left: (+b.dataset.scroll) * (t.querySelector('.reel').offsetWidth + 18) * 2, behavior: 'smooth' });
  }));

  /* ---------- Coverflow «Наши образы» ---------- */
  const cf = $('#coverflow');
  if (cf) {
    const items = $$('.coverflow__stage img', cf), dots = $('.coverflow__dots', cf);
    let cur = Math.floor(items.length / 2), timer;
    items.forEach((_, i) => {
      const d = document.createElement('button');
      d.setAttribute('aria-label', 'Образ ' + (i + 1));
      d.addEventListener('click', () => go(i));
      dots.appendChild(d);
    });
    const layout = () => {
      const w = innerWidth, step = w < 600 ? 0.55 : w < 1000 ? 0.62 : 0.72;
      items.forEach((img, i) => {
        let o = i - cur;
        const n = items.length;
        if (o > n / 2) o -= n; if (o < -n / 2) o += n; // бесконечная лента
        const abs = Math.abs(o);
        img.style.transform = `translateX(calc(-50% + ${o * step * 100}%)) translateZ(${-abs * 160}px) rotateY(${o * -28}deg) scale(${1 - abs * 0.04})`;
        img.style.opacity = abs > 3 ? 0 : 1 - abs * 0.18;
        img.style.filter = abs ? `brightness(${1 - abs * 0.22}) grayscale(${Math.min(abs * 0.3, 0.8)})` : 'none';
        img.style.zIndex = 10 - abs;
      });
      $$('button', dots).forEach((d, i) => d.classList.toggle('is-active', i === cur));
    };
    const go = (i) => { cur = (i + items.length) % items.length; layout(); restart(); };
    const restart = () => { clearInterval(timer); if (!reduce) timer = setInterval(() => go(cur + 1), 4200); };
    $$('[data-cf]', cf).forEach(b => b.addEventListener('click', () => go(cur + +b.dataset.cf)));
    items.forEach((img, i) => img.addEventListener('click', () => { if (moved) return; i === cur ? openLight(img.src) : go(i); }));
    // свайп/драг
    let sx = null, moved = false;
    const stage = $('.coverflow__stage', cf);
    stage.addEventListener('pointerdown', e => { sx = e.clientX; moved = false; });
    addEventListener('pointerup', e => {
      if (sx === null) return;
      const dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 40) { moved = true; go(cur + (dx < 0 ? 1 : -1)); setTimeout(() => moved = false, 50); }
    });
    new IntersectionObserver(([e]) => e.isIntersecting ? restart() : clearInterval(timer)).observe(cf);
    addEventListener('resize', layout);
    layout();
  }

  /* ---------- Галерея ---------- */
  const galImgs = (D.gallery && D.gallery.length ? D.gallery.map(p => EDIT && window.parent.__abSrc ? window.parent.__abSrc(p) : p) : Array.from({ length: 11 }, (_, i) => `assets/img/gal-${i + 1}.webp`));
  const main = $('#galMain'), thumbs = $('#galThumbs'), count = $('#galCount');
  let gi = 0;
  galImgs.forEach((src, i) => {
    const b = document.createElement('button');
    b.setAttribute('aria-label', 'Фото ' + (i + 1));
    b.innerHTML = `<img src="${src}" alt="" loading="lazy">`;
    b.addEventListener('click', () => showGal(i));
    thumbs.appendChild(b);
  });
  const showGal = (i) => {
    gi = (i + galImgs.length) % galImgs.length;
    main.classList.add('is-fading');
    const pre = new Image();
    pre.onload = () => { main.src = galImgs[gi]; requestAnimationFrame(() => main.classList.remove('is-fading')); };
    setTimeout(() => { pre.src = galImgs[gi]; }, 220);
    $$('button', thumbs).forEach((b, k) => b.classList.toggle('is-active', k === gi));
    const act = thumbs.children[gi];
    thumbs.scrollTo({ left: act.offsetLeft - thumbs.offsetWidth / 2 + act.offsetWidth / 2, behavior: 'smooth' });
    count.textContent = String(gi + 1).padStart(2, '0') + ' / ' + String(galImgs.length).padStart(2, '0');
  };
  $$('[data-gal]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); showGal(gi + +b.dataset.gal); }));
  $('.gallery__main').addEventListener('click', () => openLight(galImgs[gi]));
  // свайп по галерее
  let gx = null;
  $('.gallery__main').addEventListener('touchstart', e => gx = e.touches[0].clientX, { passive: true });
  $('.gallery__main').addEventListener('touchend', e => { if (gx === null) return; const dx = e.changedTouches[0].clientX - gx; gx = null; if (Math.abs(dx) > 40) showGal(gi + (dx < 0 ? 1 : -1)); });
  thumbs.children[0].classList.add('is-active');
  count.textContent = '01 / ' + String(galImgs.length).padStart(2, '0');

  /* ---------- Лайтбокс ---------- */
  function openLight(src) { $('#lightboxImg').src = src; openModal('lightbox'); }
  $('#lightboxImg').addEventListener('click', () => closeModal($('#lightbox')));

  /* ---------- Плавающая кнопка ---------- */
  const fab = $('#fab');
  $('.fab__toggle', fab).addEventListener('click', () => {
    const o = fab.classList.toggle('is-open');
    $('.fab__toggle', fab).setAttribute('aria-expanded', o);
  });

  /* ---------- Форма заявки ---------- */
  // ссылка на Cloudflare Worker (server/cloudflare-worker), который пересылает заявку в Telegram-бота
  const FORM_ENDPOINT = (D.settings && D.settings.formEndpoint) || 'https://avenue-leads.faev98.workers.dev/';
  const SUBMIT = T.form_submit || 'Отправить заявку';
  let syncDate = null;
  const form = $('#bookingForm');
  const phone = $('#f-phone');
  phone.addEventListener('input', () => {
    let d = phone.value.replace(/\D/g, '');
    if (!d) { phone.value = ''; return; }
    if (d[0] === '8') d = '7' + d.slice(1);
    if (d[0] !== '7') d = '7' + d;
    d = d.slice(0, 11);
    const p = ['+7'];
    if (d.length > 1) p.push(' (' + d.slice(1, 4));
    if (d.length >= 4) p[1] += ')';
    if (d.length > 4) p.push(' ' + d.slice(4, 7));
    if (d.length > 7) p.push('-' + d.slice(7, 9));
    if (d.length > 9) p.push('-' + d.slice(9, 11));
    phone.value = p.join('');
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    let ok = true;
    $$('.field', form).forEach(f => {
      const i = $('input', f);
      const bad = !i.value.trim() || (i === phone && i.value.replace(/\D/g, '').length < 11);
      f.classList.toggle('is-error', bad);
      if (bad) ok = false;
    });
    const agreeBox = form.agree.closest('.check');
    agreeBox.classList.toggle('is-error', !form.agree.checked);
    if (!form.agree.checked) ok = false;
    if (!ok) { const f = $('.field.is-error input', form); if (f) f.focus(); else agreeBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const d = form.date.value ? form.date.value.split('-').reverse().join('.') : '';
    const data = { name: form.name.value.trim(), phone: form.phone.value, date: d, city: form.city.value.trim(), event: form.event.value.trim(), format: form.format.value, consent: form.agree.checked, website: form.website.value };
    const text = `Заявка с сайта Avenue Band\nИмя: ${data.name}\nТелефон: ${data.phone}\nДата: ${d}\nГород: ${data.city}\nМероприятие: ${data.event}\nФормат: ${data.format}`;
    const btn = $('button[type="submit"]', form);
    const fail = () => {
      $('#sendWa').href = 'https://wa.me/' + (C.whatsapp || '79053244422') + '?text=' + encodeURIComponent(text);
      $('.booking__done', form).hidden = false;
      $('.booking__done', form).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = 'Отправить ещё раз';
    };
    if (!FORM_ENDPOINT) { fail(); return; }
    btn.disabled = true; btn.classList.add('is-loading'); btn.textContent = 'Отправляем…';
    $('.booking__done', form).hidden = true;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
    fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: ctrl.signal })
      .then(r => r.json())
      .then(res => {
        clearTimeout(t);
        if (!res.ok) throw new Error(res.error || 'fail');
        $('#thanksName').textContent = data.name ? ', ' + data.name.split(' ')[0] : '';
        form.hidden = true; $('#bookingThanks').hidden = false;
        $('#booking .modal__box').classList.add('is-thanks');
        form.reset(); syncDate && syncDate();
        btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = SUBMIT;
      })
      .catch(() => { clearTimeout(t); fail(); });
  });
  // при следующем открытии — снова форма
  $$('#booking [data-close]').forEach(c => c.addEventListener('click', () => setTimeout(() => {
    if (form.hidden) { form.hidden = false; $('#bookingThanks').hidden = true; $('#booking .modal__box').classList.remove('is-thanks'); }
  }, 450)));
  $$('.field input', form).forEach(i => i.addEventListener('input', () => i.closest('.field').classList.remove('is-error')));
  form.agree.addEventListener('change', () => form.agree.closest('.check').classList.remove('is-error'));
  const dateIn = $('#f-date');
  syncDate = () => dateIn.closest('.field').classList.toggle('has-value', !!dateIn.value);
  ['input', 'change', 'blur'].forEach(ev => dateIn.addEventListener(ev, syncDate));
  syncDate();

  /* ---------- Большая надпись в подвале по ширине экрана ---------- */
  const mega = $('.footer__mega'), megaTxt = $('.footer__mega span');
  const fitMega = () => {
    megaTxt.style.setProperty('--mega', '100px');
    const w = megaTxt.offsetWidth;
    if (w) mega.style.setProperty('--mega', (100 * mega.clientWidth * 0.96 / w) + 'px');
    megaTxt.style.removeProperty('--mega');
  };
  document.fonts ? document.fonts.ready.then(fitMega) : fitMega();
  addEventListener('resize', fitMega);

  /* ---------- Живой звук ---------- */
  const sound = $('#sound'), audio = $('#liveAudio');
  let fadeT, resumeAfterVideo = false;
  const fadeTo = (target, done) => {
    clearInterval(fadeT);
    fadeT = setInterval(() => {
      const v = audio.volume + (target > audio.volume ? 0.05 : -0.05);
      audio.volume = Math.max(0, Math.min(1, v));
      if (Math.abs(audio.volume - target) < 0.05) { audio.volume = target; clearInterval(fadeT); done && done(); }
    }, 40);
  };
  const setPlaying = (on) => {
    sound.classList.toggle('is-playing', on);
    sound.setAttribute('aria-pressed', on);
    sound.setAttribute('aria-label', on ? 'Выключить живой звук' : 'Включить живой звук группы');
    $('.sound__text small', sound).textContent = on ? 'Нажмите, чтобы выключить' : (T.sound_sub || 'Avenue Band — live');
  };
  const playLive = () => { audio.volume = 0; audio.play().then(() => { setPlaying(true); fadeTo(0.85); }).catch(() => setPlaying(false)); };
  const pauseLive = () => { setPlaying(false); fadeTo(0, () => audio.pause()); };
  sound.addEventListener('click', () => audio.paused || !sound.classList.contains('is-playing') ? playLive() : pauseLive());
  // на время просмотра видео музыка замолкает, потом продолжает играть
  $$('[data-video]').forEach(b => b.addEventListener('click', () => {
    resumeAfterVideo = sound.classList.contains('is-playing');
    if (resumeAfterVideo) { clearInterval(fadeT); audio.pause(); setPlaying(false); }
  }));
  $$('#videoModal [data-close]').forEach(c => c.addEventListener('click', () => { if (resumeAfterVideo) { resumeAfterVideo = false; playLive(); } }));
  addEventListener('keydown', e => { if (e.key === 'Escape' && resumeAfterVideo) { resumeAfterVideo = false; playLive(); } });

  /* ---------- Cookie ---------- */
  const cookie = $('#cookie');
  let seen = false;
  try { seen = localStorage.getItem('cookieOk') === '1'; } catch (_) {}
  if (!seen) setTimeout(() => { cookie.hidden = false; }, 2500);
  $('#cookieOk').addEventListener('click', () => { cookie.hidden = true; try { localStorage.setItem('cookieOk', '1'); } catch (_) {} });
})();
