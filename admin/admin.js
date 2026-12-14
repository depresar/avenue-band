/* =========================================================
   Админка сайта Avenue Band (свой код, без сторонних систем)
   - «Страница»: сайт во фрейме; текст правится кликом, фото участника — кликом,
     клик по формату / цифре / отзыву — окно с полями, по видео и галерее — вкладка «Фото и видео».
   - Остальные вкладки: участники, форматы, отзывы, фото и видео, все тексты, контакты.
   - «Опубликовать»: content/site.json и новые файлы уходят в GitHub одним коммитом,
     GitHub Pages обновляет сайт за 1–2 минуты.
   ========================================================= */
'use strict';

const REPO = 'depresar/avenue-band';
const BRANCH = 'main';
const API = 'https://api.github.com/repos/' + REPO;
const CONTENT = 'content/site.json';
const TOKEN_KEY = 'ab-admin-token';
const IMG_MAX = 1800;          // максимальная сторона фото после сжатия
const IMG_QUALITY = 0.85;
const VIDEO_MAX_MB = 45;       // GitHub не принимает очень большие файлы через API

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const getPath = (o, p) => p.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const setPath = (o, p, val) => {
  const keys = p.split('.'); const last = keys.pop();
  const parent = keys.reduce((v, k, i) => { if (v[k] == null) v[k] = /^\d+$/.test(keys[i + 1] || last) ? [] : {}; return v[k]; }, o);
  parent[last] = val;
};
const lines = (v) => String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);
const richPreview = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');

let token = '';
let base = {};   // опубликованная версия
let draft = {};  // то, что правим
const pending = new Map();  // путь → Blob (новые файлы, ещё не опубликованные)
const previews = new Map(); // путь → blob: URL

/* ---------- Сообщения ---------- */
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}
function busy(text) { $('#busy').hidden = !text; if (text) $('#busy-text').textContent = text; }

/* =========================================================
   GitHub API
   ========================================================= */
async function gh(path, opts = {}) {
  const r = await fetch(path.startsWith('http') ? path : API + path, {
    method: opts.method || 'GET',
    body: opts.body,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
  if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
  return opts.raw ? r.text() : r.json();
}
const b64text = (s) => {
  const bytes = new TextEncoder().encode(s); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64blob = (blob) => new Promise((res, rej) => {
  const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob);
});

/* Один коммит со всеми файлами: [{ path, text } | { path, blob }] */
async function commitFiles(files, message, onStep) {
  const ref = await gh('/git/ref/heads/' + BRANCH);
  const head = await gh('/git/commits/' + ref.object.sha);
  const tree = [];
  let n = 0;
  for (const f of files) {
    onStep && onStep(++n, files.length, f);
    const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify(f.blob ? { content: await b64blob(f.blob), encoding: 'base64' } : { content: b64text(f.text), encoding: 'base64' }) });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
  const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [ref.object.sha] }) });
  await gh('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
}

/* =========================================================
   Вход и загрузка
   ========================================================= */
async function login(t) {
  token = t;
  const repo = await gh('');
  if (!repo.permissions || !repo.permissions.push) { const e = new Error('no push'); e.status = 403; throw e; }
}
async function boot() {
  let saved = '';
  try { saved = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { /* без хранилища */ }
  if (saved) {
    try { await login(saved); return start(); } catch (e) { /* ключ устарел — покажем форму */ }
  }
  $('#login').hidden = false;
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = $('#token').value.trim(), err = $('#login-err');
  err.hidden = true;
  try {
    await login(t);
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e2) { /* без хранилища */ }
    start();
  } catch (ex) {
    err.textContent = ex.status === 401 ? 'Ключ не подходит. Проверьте, что он скопирован целиком и не истёк.'
      : ex.status === 403 || ex.status === 404 ? 'У этого ключа нет доступа к сайту. Нужен ключ с правом «Contents: Read and write» для репозитория avenue-band.'
      : 'Не удалось связаться с GitHub. Проверьте интернет и попробуйте ещё раз.';
    err.hidden = false;
  }
});

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  setStatus('Загрузка…');
  try {
    base = JSON.parse(await gh('/contents/' + CONTENT + '?ref=' + BRANCH + '&t=' + Date.now(), { raw: true }));
  } catch (e) {
    setStatus('Не удалось загрузить данные сайта'); toast('Ошибка загрузки: ' + e.message, 8000); return;
  }
  draft = clone(base);
  ['texts', 'contacts', 'images', 'settings', 'seo'].forEach((k) => { if (!draft[k]) draft[k] = {}; });
  ['heroTags', 'ticker', 'stats', 'formats', 'reels', 'looks', 'gallery', 'members', 'reviews'].forEach((k) => { if (!Array.isArray(draft[k])) draft[k] = []; });
  loadFrame(); renderAll(); updateDirty();
}

/* Для фрейма: черновик и адреса фото, ещё не опубликованных */
window.__abDraft = () => clone(draft);
window.__abSrc = (p) => previews.get(p) || p;

/* ---------- Состояние ---------- */
const used = (path) => JSON.stringify(draft).indexOf(path) !== -1;
function isDirty() { return JSON.stringify(base) !== JSON.stringify(draft) || [...pending.keys()].some(used); }
function setStatus(text, cls) { const s = $('#status'); s.textContent = text; s.className = 'status' + (cls ? ' ' + cls : ''); }
function updateDirty() {
  const d = isDirty();
  $('#publish').disabled = !d;
  setStatus(d ? 'Есть неопубликованные изменения' : 'Всё опубликовано', d ? 'is-dirty' : '');
}
function changed(opts = {}) {
  updateDirty();
  if (!opts.noFrame) refreshFrame();
  if (!opts.noLists) renderLists();
}
window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- Вкладки и меню ---------- */
let frameStale = false;
$$('.tab').forEach((tb) => tb.addEventListener('click', () => {
  $$('.tab').forEach((x) => x.classList.toggle('is-active', x === tb));
  $$('.pane').forEach((p) => (p.hidden = p.dataset.pane !== tb.dataset.tab));
  if (tb.dataset.tab === 'page' && frameStale) refreshFrame();
  if (tb.dataset.tab === 'texts') renderTexts();
  if (tb.dataset.tab === 'settings') renderSettings();
  if (tb.dataset.tab === 'media') renderMedia();
  window.scrollTo(0, 0);
}));
function openTab(name, anchor) {
  $('.tab[data-tab="' + name + '"]').click();
  if (anchor) setTimeout(() => { const el = document.getElementById(anchor); el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
}
$('#menu-btn').addEventListener('click', () => ($('#menu').hidden = !$('#menu').hidden));
document.addEventListener('click', (e) => { if (!e.target.closest('#menu, #menu-btn')) $('#menu').hidden = true; });
$('#logout').addEventListener('click', () => {
  if (isDirty() && !window.confirm('Есть неопубликованные изменения. Выйти без публикации?')) return;
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* без хранилища */ }
  location.reload();
});
$('#discard').addEventListener('click', () => {
  $('#menu').hidden = true;
  if (!isDirty()) return toast('Неопубликованных изменений нет');
  if (!window.confirm('Отменить все неопубликованные изменения?')) return;
  draft = clone(base); pending.clear(); changed(); renderAll(); toast('Изменения отменены');
});

/* =========================================================
   Файлы: выбор, сжатие фото, видео с обложкой
   ========================================================= */
function pickFiles(accept, multiple) {
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.multiple = !!multiple;
    inp.onchange = () => res([...inp.files]); inp.click();
  });
}
const stamp = () => { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 8); };
async function compress(file, max = IMG_MAX) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let blob = await new Promise((r) => c.toBlob(r, 'image/webp', IMG_QUALITY));
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', IMG_QUALITY)); ext = 'jpg'; }
  return { blob, ext };
}
function addBlob(path, blob) { pending.set(path, blob); previews.set(path, URL.createObjectURL(blob)); return path; }
async function addImage(file, max) {
  if (file.type === 'image/svg+xml') return addBlob('assets/img/uploads/' + stamp() + '.svg', file);
  const { blob, ext } = await compress(file, max);
  return addBlob('assets/img/uploads/' + stamp() + '.' + ext, blob);
}
async function addImages(files) {
  const out = [];
  for (const f of files) { if (!f.type.startsWith('image/')) continue; toast('Обрабатываем фото…', 1500); out.push(await addImage(f)); }
  return out;
}
async function pickImage(max) {
  const [f] = await pickFiles('image/*', false); if (!f) return '';
  toast('Обрабатываем фото…', 1500);
  return addImage(f, max);
}
/* кадр из видео → обложка */
function videoPoster(url) {
  return new Promise((res) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const fail = () => res(null);
    v.addEventListener('error', fail);
    v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(1.5, (v.duration || 2) / 3); });
    v.addEventListener('seeked', () => {
      const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => res(b), 'image/jpeg', 0.82);
    }, { once: true });
    setTimeout(fail, 15000);
  });
}
async function pickVideo() {
  const [f] = await pickFiles('video/mp4,video/*', false); if (!f) return null;
  const mb = f.size / 1048576;
  if (mb > VIDEO_MAX_MB) {
    toast(`Видео весит ${mb.toFixed(0)} МБ — это слишком много для сайта. Сожмите его до ${VIDEO_MAX_MB} МБ (например, в HandBrake или любом онлайн-компрессоре, 720p) и загрузите снова.`, 10000);
    return null;
  }
  if (!/mp4|quicktime/.test(f.type) && !/\.(mp4|mov|m4v)$/i.test(f.name)) { toast('Нужен файл .mp4 — он играет во всех браузерах.', 6000); return null; }
  const id = stamp();
  const video = addBlob('assets/video/uploads/' + id + '.mp4', f);
  const pb = await videoPoster(previews.get(video));
  const poster = pb ? addBlob('assets/video/uploads/' + id + '.jpg', pb) : '';
  return { video, poster };
}
const src = (p) => (!p ? '' : previews.get(p) || (/^(https?:|blob:|data:)/.test(p) ? p : '../' + p));

/* =========================================================
   Страница: сайт во фрейме, правка кликом
   ========================================================= */
const frame = $('#frame');
let frameReady = false, frameY = 0;
function loadFrame() {
  frameReady = false; frameStale = false;
  frame.src = '../index.html?edit=1&t=' + Date.now();
}
function refreshFrame() {
  if ($('[data-pane="page"]').hidden) { frameStale = true; return; }
  try { if (frameReady) frameY = frame.contentWindow.scrollY; } catch (e) { /* фрейм ещё грузится */ }
  loadFrame();
}
$$('#device button').forEach((b) => b.addEventListener('click', () => {
  $$('#device button').forEach((x) => x.classList.toggle('is-active', x === b));
  $('#stage').classList.toggle('is-mobile', b.dataset.device === 'mobile');
}));

const FRAME_CSS = `
  html { scroll-behavior: auto !important; }
  .preloader, .cookie, .fab, .grain { display: none !important; }
  .reveal { opacity: 1 !important; transition: none !important; }
  .reveal:not(.is-in) { transform: none !important; }
  [data-c] { outline: 1px dashed transparent; outline-offset: 3px; cursor: text; transition: outline-color .15s, background .15s; border-radius: 3px; }
  [data-c]:hover { outline-color: #ff1414; background: rgba(255,20,20,.1); }
  [data-c]:focus { outline: 2px solid #ff1414; background: rgba(255,20,20,.14); }
  [data-c][data-pop], [data-c][data-pop] * { cursor: pointer; }
  [data-c][data-pop]:empty::before, [data-c][contenteditable]:empty::before { content: '…'; opacity: .4; }
  img[data-img], [data-item], .hero__media, .gallery__main, .clients__marquee { cursor: pointer; }
  img[data-img]:hover, .stat:hover, .fcard__media:hover, .reel:hover, .gallery__main:hover, .clients__marquee:hover { outline: 2px solid #ff1414; outline-offset: -2px; }
  .ab-tip { position: fixed; z-index: 9999; background: #fff; color: #0c0a0d; font: 600 12px/1.3 Inter, Arial, sans-serif; padding: 6px 10px; border-radius: 8px; pointer-events: none; box-shadow: 0 6px 20px rgba(0,0,0,.4); }
`;

frame.addEventListener('load', () => {
  const w = frame.contentWindow, d = frame.contentDocument;
  if (!w || !d || !d.documentElement.classList.contains('ab-edit')) return;
  frameReady = true;
  const st = d.createElement('style'); st.textContent = FRAME_CSS; d.head.appendChild(st);
  setTimeout(() => { $$('.reveal, [data-split]', d).forEach((el) => el.classList.add('is-in')); w.scrollTo(0, frameY); }, 50);
  afterFrameRender(); setupFrame();
});

function afterFrameRender() {
  const d = frame.contentDocument; if (!d) return;
  $$('[data-c]', d).forEach((el) => {
    const inControl = el.closest('a, button, label, summary, svg');
    if (el.hasAttribute('data-rich') || inControl) { el.removeAttribute('contenteditable'); el.dataset.pop = '1'; }
    else el.setAttribute('contenteditable', 'plaintext-only');
  });
}

// где правится то, что нельзя править прямо на странице
const ITEM_OPENERS = {
  members: (i) => openMember(i),
  formats: (i) => openFormat(i),
  reviews: (i) => openReview(i),
  stats: (i) => openStat(i),
  reels: () => openTab('media', 'g-reels'),
  looks: () => openTab('media', 'g-looks')
};
const ITEM_TIPS = { members: 'Редактировать участника', formats: 'Фото и видео формата', reviews: 'Редактировать отзыв', stats: 'Изменить цифру', reels: 'Видео — во вкладке «Фото и видео»', looks: 'Образы — во вкладке «Фото и видео»' };
// элементы сайта, которые в редакторе продолжают работать (листание)
const LIVE = '[data-cf], [data-gal], [data-scroll], #galThumbs button, #burger, .coverflow__dots button, .modal [data-close]';

function setupFrame() {
  const d = frame.contentDocument;
  let tip = null;
  const showTip = (e, text) => {
    if (!tip) { tip = d.createElement('div'); tip.className = 'ab-tip'; d.body.appendChild(tip); }
    tip.textContent = text; tip.style.left = Math.min(e.clientX + 14, d.documentElement.clientWidth - 230) + 'px'; tip.style.top = (e.clientY + 16) + 'px'; tip.hidden = false;
  };
  d.addEventListener('mousemove', (e) => {
    const t = e.target;
    const item = t.closest('[data-item]');
    const label = t.closest(LIVE) ? ''
      : t.closest('[data-c]') ? (t.closest('[data-pop]') ? 'Нажмите, чтобы изменить текст' : 'Кликните и печатайте')
      : t.closest('img[data-img]') ? 'Заменить фото'
      : t.closest('.fcard__media') ? 'Фото и видео формата'
      : item ? ITEM_TIPS[item.dataset.item.split('.')[0]] || ''
      : t.closest('.hero__media') ? 'Главное фото — во вкладке «Фото и видео»'
      : t.closest('.gallery__main') ? 'Галерея — во вкладке «Фото и видео»'
      : t.closest('.clients__marquee') ? 'Логотипы — во вкладке «Фото и видео»'
      : t.closest('.socials, .header__phone, .footer__phone, .nav__phone-mobile') ? 'Телефон и соцсети — во вкладке «Контакты»' : '';
    if (label) showTip(e, label); else if (tip) tip.hidden = true;
  });
  d.addEventListener('mouseleave', () => tip && (tip.hidden = true));

  d.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[contenteditable]')) { e.preventDefault(); return; }
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (t.closest(LIVE)) return;
    const pop = t.closest('[data-pop]');
    if (pop) { stop(); return editTextPopup(pop.dataset.c, pop.hasAttribute('data-rich')); }
    const im = t.closest('img[data-img]');
    if (im) { stop(); return replaceImage(im.dataset.img); }
    const fm = t.closest('.fcard__media');
    if (fm) { stop(); return openFormat(+fm.closest('[data-item]').dataset.item.split('.')[1]); }
    const item = t.closest('[data-item]');
    if (item) { stop(); const [k, i] = item.dataset.item.split('.'); return ITEM_OPENERS[k] && ITEM_OPENERS[k](+i); }
    if (t.closest('.hero__media')) { stop(); return openTab('media', 'g-main'); }
    if (t.closest('.gallery__main')) { stop(); return openTab('media', 'g-gallery'); }
    if (t.closest('.clients__marquee')) { stop(); return openTab('media', 'g-main'); }
    if (t.closest('.socials, .header__phone, .footer__phone, .nav__phone-mobile')) { stop(); return openTab('settings'); }
    const a = t.closest('a');
    if (a) {
      stop();
      const h = a.getAttribute('href') || '';
      if (h.startsWith('#') && h.length > 1) { const el = d.querySelector(h); el && el.scrollIntoView(); }
      return;
    }
    if (t.closest('button')) stop();
  }, true);

  d.addEventListener('input', (e) => {
    const el = e.target.closest && e.target.closest('[data-c]'); if (!el || el.dataset.pop) return;
    let v = el.innerText.replace(/ /g, ' ');
    v = el.hasAttribute('data-multiline') ? v.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') : v.replace(/\s+/g, ' ').trim();
    setPath(draft, el.dataset.c, v);
    updateDirty();
  });
  d.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('[contenteditable]');
    if (el && e.key === 'Enter' && !el.hasAttribute('data-multiline')) { e.preventDefault(); el.blur(); }
    if (el && e.key === 'Escape') el.blur();
  });
  d.addEventListener('focusout', (e) => {
    if (e.target.closest && e.target.closest('[contenteditable]')) renderLists();
  });
}

async function replaceImage(path) {
  const p = await pickImage(); if (!p) return;
  setPath(draft, path, p); changed(); toast('Фото заменено. Не забудьте «Опубликовать».');
}

/* =========================================================
   Окно (общий конструктор полей)
   ========================================================= */
let onModalClose = null;
function openModal(title, bodyHtml, footHtml, onClose) {
  $('#m-title').textContent = title; $('#m-body').innerHTML = bodyHtml; $('#m-foot').innerHTML = footHtml || '';
  $('#modal').hidden = false; onModalClose = onClose || null;
  const f = $('#m-body input:not([type=checkbox]), #m-body textarea'); if (f) setTimeout(() => f.focus(), 30);
}
function closeModal() {
  if ($('#modal').hidden) return;
  $('#modal').hidden = true; const cb = onModalClose; onModalClose = null;
  if (cb) cb(); changed();
}
$('#m-close').addEventListener('click', closeModal);
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

const fld = (label, name, val, type = 'text', extra = '') => type === 'textarea'
  ? `<label class="field"><span>${label}</span><textarea data-k="${name}" ${extra}>${esc(val)}</textarea></label>`
  : `<label class="field"><span>${label}</span><input data-k="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`;
const foot = (delLabel) => (delLabel ? `<button class="btn btn--danger" id="m-del">${delLabel}</button>` : '') + '<span class="spacer"></span><button class="btn btn--accent" id="m-ok">Готово</button>';

/* поля → объект: data-k="name" (строка), "name:lines" (список строк), "name:num" */
function bindFields(root, obj) {
  $$('[data-k]', root).forEach((el) => {
    const [key, kind] = el.dataset.k.split(':');
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (kind === 'lines') v = lines(v);
      if (kind === 'num') v = el.value === '' ? 0 : Number(el.value);
      setPath(obj, key, v);
      updateDirty();
    });
  });
}
function coverEditor(root, getP, setP, max) {
  $$('.cover', root).forEach((img) => img.addEventListener('click', async () => {
    const p = await pickImage(max); if (!p) return;
    setP(p, img); img.src = src(p); updateDirty();
  }));
}

/* Список фото: перетаскивание, удаление, добавление */
function photosEditor(box, getList, setList, onChange) {
  function render() {
    box.innerHTML = getList().map((p, i) => `<div class="thumb" draggable="true" data-i="${i}"><img src="${src(p)}" alt="">` +
      `<span class="thumb__tag">${i + 1}</span><button class="thumb__x" data-del="${i}" title="Удалить">✕</button></div>`).join('') +
      '<button class="thumb thumb--add" data-addph>+ Добавить фото<br><small>или перетащите сюда</small></button>';
  }
  const done = () => { render(); updateDirty(); onChange && onChange(); };
  render();
  let dragI = null;
  box.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { const l = getList(); l.splice(+del.dataset.del, 1); setList(l); return done(); }
    if (e.target.closest('[data-addph]')) { const add = await addImages(await pickFiles('image/*', true)); if (add.length) { setList(getList().concat(add)); done(); } }
  });
  box.addEventListener('dragstart', (e) => { const th = e.target.closest('.thumb[data-i]'); if (th) dragI = +th.dataset.i; });
  box.addEventListener('dragover', (e) => {
    e.preventDefault();
    $$('.thumb', box).forEach((x) => x.classList.remove('is-over', 'is-drop'));
    const th = e.target.closest('.thumb'); if (th) th.classList.add(th.dataset.i ? 'is-over' : 'is-drop');
  });
  box.addEventListener('dragleave', () => $$('.thumb', box).forEach((x) => x.classList.remove('is-over', 'is-drop')));
  box.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      const add = await addImages([...e.dataTransfer.files]); if (add.length) { setList(getList().concat(add)); done(); } return;
    }
    const th = e.target.closest('.thumb[data-i]');
    if (dragI != null && th) { const l = getList(); const [m] = l.splice(dragI, 1); l.splice(+th.dataset.i, 0, m); setList(l); done(); }
    dragI = null;
  });
}

/* Перетаскивание карточек в списках */
function dragSort(box, sel, getList) {
  let from = null;
  box.addEventListener('dragstart', (e) => { const c = e.target.closest(sel); if (c) { from = +c.dataset.i; c.classList.add('is-drag'); } });
  box.addEventListener('dragend', () => { $$(sel, box).forEach((x) => x.classList.remove('is-drag', 'is-over')); from = null; });
  box.addEventListener('dragover', (e) => {
    if (from == null) return; e.preventDefault();
    $$(sel, box).forEach((x) => x.classList.remove('is-over'));
    const c = e.target.closest(sel); if (c) c.classList.add('is-over');
  });
  box.addEventListener('drop', (e) => {
    e.preventDefault(); const c = e.target.closest(sel); if (from == null || !c) return;
    const l = getList(); const [m] = l.splice(from, 1); l.splice(+c.dataset.i, 0, m); from = null; changed();
  });
}

/* ---------- Текст во всплывающем окне (кнопки, имена с выделением) ---------- */
function editTextPopup(path, isRich) {
  const v = getPath(draft, path) || '';
  openModal('Текст', fld('Текст', '_v', v, 'textarea', 'rows="3"') +
    (isRich || /\*/.test(v) ? '<p class="hint">Слово в *звёздочках* выделяется: в имени — серым (прозвище), в остальных местах — жирным. Например: Олеся *Remizotta* Ремизова</p>' : ''),
    foot());
  const ta = $('#m-body textarea');
  ta.addEventListener('input', () => { setPath(draft, path, ta.value.replace(/\s*\n\s*/g, ' ')); updateDirty(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeModal(); } });
  $('#m-ok').onclick = closeModal;
}

/* =========================================================
   Участники
   ========================================================= */
function renderMembers() {
  $('#mb-grid').innerHTML = draft.members.map((m, i) => `<div class="pcard" draggable="true" data-i="${i}"><img src="${src(m.photo)}" alt="" loading="lazy">
    <div class="pcard__body"><span class="pcard__name">${richPreview(m.name)}</span><span class="pcard__meta">${esc(m.role)}</span></div></div>`).join('');
}
$('#mb-grid').addEventListener('click', (e) => { const c = e.target.closest('.pcard'); if (c) openMember(+c.dataset.i); });
dragSort($('#mb-grid'), '.pcard', () => draft.members);
$('#mb-add').addEventListener('click', () => {
  draft.members.push({ photo: '', name: 'Новый участник', role: '', text: '', motto: '' });
  changed(); openMember(draft.members.length - 1);
});
function openMember(i) {
  const m = draft.members[i]; if (!m) return;
  openModal(m.name.replace(/\*/g, '') || 'Участник', `
    <div class="row"><div class="cover-wrap">Фото — нажмите, чтобы заменить<img class="cover" src="${src(m.photo)}" alt=""></div>
    <div style="display:grid;gap:12px;align-content:start">
      ${fld('Имя', 'name', m.name)}
      <p class="hint">Прозвище в *звёздочках* будет серым: Олеся *Remizotta* Ремизова</p>
      ${fld('Роль в группе', 'role', m.role)}
    </div></div>
    ${fld('Описание', 'text', m.text, 'textarea', 'rows="4"')}
    ${fld('Девиз / подпись курсивом (можно оставить пустым)', 'motto', m.motto || '')}`,
    foot('Удалить участника'));
  const body = $('#m-body'); bindFields(body, m); coverEditor(body, () => m.photo, (p) => (m.photo = p));
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить участника «' + m.name.replace(/\*/g, '') + '»?')) return; draft.members.splice(i, 1); closeModal(); };
}

/* =========================================================
   Форматы
   ========================================================= */
function renderFormats() {
  $('#f-grid').innerHTML = draft.formats.map((f, i) => `<div class="pcard" draggable="true" data-i="${i}">${f.video ? '<span class="tag">▶ есть видео</span>' : ''}<img src="${src(f.img)}" alt="" loading="lazy">
    <div class="pcard__body"><span class="pcard__name">${esc(f.title)}</span><span class="pcard__meta">${esc(f.lead)}</span></div></div>`).join('');
}
$('#f-grid').addEventListener('click', (e) => { const c = e.target.closest('.pcard'); if (c) openFormat(+c.dataset.i); });
dragSort($('#f-grid'), '.pcard', () => draft.formats);
$('#f-add').addEventListener('click', () => {
  draft.formats.push({ title: 'Новый формат', lead: '', text: '', inc: '', img: '', video: '', start: 0 });
  changed(); openFormat(draft.formats.length - 1);
});
function openFormat(i) {
  const f = draft.formats[i]; if (!f) return;
  const vhtml = () => f.video
    ? `<video src="${src(f.video)}" muted controls preload="metadata"></video><div style="display:grid;gap:8px"><button class="btn btn--ghost btn--sm" data-vrep>Заменить видео</button><button class="btn btn--danger btn--sm" data-vdel>Убрать видео</button></div>`
    : '<button class="btn btn--ghost btn--sm" data-vrep>+ Загрузить видео (.mp4)</button>';
  openModal(f.title || 'Формат', `
    <div class="row"><div class="cover-wrap">Фото карточки — нажмите, чтобы заменить<img class="cover cover--wide" src="${src(f.img)}" alt=""></div>
    <div style="display:grid;gap:12px;align-content:start">${fld('Название', 'title', f.title)}${fld('Подзаголовок', 'lead', f.lead)}</div></div>
    ${fld('Описание', 'text', f.text, 'textarea', 'rows="3"')}
    ${fld('«Включает:» — что входит', 'inc', f.inc, 'textarea', 'rows="2"')}
    <div class="field"><span>Видео по клику на фото</span><div class="vbox" id="vbox">${vhtml()}</div></div>
    ${fld('С какой секунды начинать видео', 'start:num', f.start || 0, 'number', 'min="0" step="1"')}`,
    foot('Удалить формат'));
  const body = $('#m-body'); bindFields(body, f); coverEditor(body, () => f.img, (p) => (f.img = p));
  $('#vbox').addEventListener('click', async (e) => {
    if (e.target.closest('[data-vdel]')) { f.video = ''; $('#vbox').innerHTML = vhtml(); updateDirty(); }
    if (e.target.closest('[data-vrep]')) { const v = await pickVideo(); if (v) { f.video = v.video; $('#vbox').innerHTML = vhtml(); updateDirty(); } }
  });
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить формат «' + f.title + '»?')) return; draft.formats.splice(i, 1); closeModal(); };
}

/* =========================================================
   Отзывы
   ========================================================= */
function renderReviews() {
  $('#r-list').innerHTML = draft.reviews.map((r, i) => `<div class="rcard" draggable="true" data-i="${i}">
    <p>${esc(r.text)}</p><span class="stars">${'★'.repeat(+r.stars || 5)}</span><span>${esc(r.name)} · ${esc(r.role)}</span></div>`).join('') ||
    '<p class="hint">Отзывов пока нет.</p>';
}
$('#r-list').addEventListener('click', (e) => { const c = e.target.closest('.rcard'); if (c) openReview(+c.dataset.i); });
dragSort($('#r-list'), '.rcard', () => draft.reviews);
$('#r-add').addEventListener('click', () => {
  draft.reviews.unshift({ stars: 5, text: '', name: '', role: '' });
  changed(); openReview(0);
});
function openReview(i) {
  const r = draft.reviews[i]; if (!r) return;
  openModal('Отзыв', `
    ${fld('Текст отзыва', 'text', r.text, 'textarea', 'rows="5"')}
    <div class="row3">${fld('Имя', 'name', r.name)}${fld('Подпись (событие)', 'role', r.role)}
    <label class="field"><span>Звёзды</span><select data-k="stars:num">${[5, 4, 3].map((n) => `<option value="${n}" ${+r.stars === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label></div>`,
    foot('Удалить отзыв'));
  bindFields($('#m-body'), r);
  $('#m-ok').onclick = closeModal;
  $('#m-del').onclick = () => { if (!window.confirm('Удалить этот отзыв?')) return; draft.reviews.splice(i, 1); closeModal(); };
}

/* =========================================================
   Цифры (блок под главным экраном)
   ========================================================= */
function openStat(i) {
  const s = draft.stats[i]; if (!s) return;
  openModal('Цифра', `
    <div class="row"><div class="cover-wrap">Фото — нажмите, чтобы заменить<img class="cover" src="${src(s.img)}" alt=""></div>
    <div style="display:grid;gap:12px;align-content:start">
      <div class="row3">${fld('Перед числом', 'prefix', s.prefix || '', 'text', 'placeholder="например, >"')}${fld('Число', 'value:num', s.value, 'number', 'min="0"')}${fld('После числа', 'suffix', s.suffix || '', 'text', 'placeholder="+ или %"')}</div>
      ${fld('Подпись (Enter — перенос строки)', 'label', s.label, 'textarea', 'rows="2"')}
      <p class="hint">Число на сайте «набегает» от нуля — поэтому сюда пишется только цифра.</p>
    </div></div>`, foot());
  const body = $('#m-body'); bindFields(body, s); coverEditor(body, () => s.img, (p) => (s.img = p));
  $('#m-ok').onclick = closeModal;
}

/* =========================================================
   Фото и видео
   ========================================================= */
function renderMedia() {
  const I = draft.images;
  $('#media-form').innerHTML = `
    <section class="group" id="g-main"><h3>Главные фото</h3>
      <p class="hint">Нажмите на фото, чтобы заменить.</p>
      <div class="covers">
        <div class="cover-wrap">Главный экран — компьютер<img class="cover cover--wide" data-img="hero" src="${src(I.hero)}" alt=""></div>
        <div class="cover-wrap">Главный экран — телефон<img class="cover" data-img="heroMobile" src="${src(I.heroMobile)}" alt=""></div>
        <div class="cover-wrap">Блок «Оставить заявку» внизу<img class="cover cover--wide" data-img="cta" src="${src(I.cta)}" alt=""></div>
        <div class="cover-wrap">Окно заявки (сбоку)<img class="cover" data-img="booking" src="${src(I.booking)}" alt=""></div>
      </div>
      <div class="cover-wrap">«Нам доверяют» — лента логотипов (одна длинная картинка, лучше SVG или PNG)<img class="cover cover--strip" data-img="clients" data-max="4000" src="${src(I.clients)}" alt=""></div>
      <label class="field"><span>Названия компаний на ленте (для поисковиков и незрячих)</span><input data-k="images.clientsAlt" value="${esc(I.clientsAlt || '')}"></label>
    </section>
    <section class="group" id="g-reels"><h3>Видео «Живьём»</h3>
      <p class="hint">Перетаскивайте, чтобы поменять порядок. Обложка делается из кадра видео автоматически, её можно заменить кнопкой ▣. Видео — файл .mp4 до ${VIDEO_MAX_MB} МБ, лучше вертикальное.</p>
      <div class="thumbs thumbs--video" id="reels-box"></div>
    </section>
    <section class="group" id="g-looks"><h3>Наши образы</h3><p class="hint">Карусель с образами. Порядок — перетаскиванием.</p><div class="thumbs" id="looks-box"></div></section>
    <section class="group" id="g-gallery"><h3>Галерея</h3><p class="hint">Фото с выступлений. Первое показывается крупно.</p><div class="thumbs" id="gal-box"></div></section>
    <section class="group" id="g-stats"><h3>Цифры под главным экраном</h3><p class="hint">Нажмите на карточку, чтобы изменить число, подпись или фото.</p><div class="thumbs" id="stats-box"></div></section>`;
  const root = $('#media-form');
  $$('img[data-img]', root).forEach((img) => img.addEventListener('click', async () => {
    const p = await pickImage(+img.dataset.max || undefined); if (!p) return;
    I[img.dataset.img] = p; img.src = src(p); changed({ noLists: true });
  }));
  bindFields(root, draft);
  $('[data-k="images.clientsAlt"]', root).addEventListener('change', () => changed({ noLists: true }));
  photosEditor($('#looks-box'), () => draft.looks, (l) => (draft.looks = l), () => changed({ noLists: true }));
  photosEditor($('#gal-box'), () => draft.gallery, (l) => (draft.gallery = l), () => changed({ noLists: true }));
  renderReelsBox(); renderStatsBox();
}
function renderStatsBox() {
  const box = $('#stats-box');
  box.innerHTML = draft.stats.map((s, i) => `<div class="thumb" data-stat="${i}" style="cursor:pointer"><img src="${src(s.img)}" alt=""><span class="thumb__tag">${esc((s.prefix || '') + s.value + (s.suffix || ''))}</span></div>`).join('');
  box.onclick = (e) => { const c = e.target.closest('[data-stat]'); if (c) openStat(+c.dataset.stat); };
}
function renderReelsBox() {
  const box = $('#reels-box');
  box.innerHTML = draft.reels.map((r, i) => `<div class="thumb" draggable="true" data-i="${i}">${r.poster ? `<img src="${src(r.poster)}" alt="">` : `<video src="${src(r.video)}" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`}
    <span class="thumb__tag">${i + 1}</span><button class="thumb__x" data-del="${i}" title="Удалить">✕</button>
    <button class="thumb__x" style="top:32px" data-poster="${i}" title="Заменить обложку">▣</button></div>`).join('') +
    '<button class="thumb thumb--add" data-addv>+ Добавить видео<br><small>.mp4</small></button>';
}
document.addEventListener('click', async (e) => {
  const box = e.target.closest('#reels-box'); if (!box) return;
  const del = e.target.closest('[data-del]'), pst = e.target.closest('[data-poster]');
  if (del) { if (!window.confirm('Убрать это видео с сайта?')) return; draft.reels.splice(+del.dataset.del, 1); renderReelsBox(); return changed({ noLists: true }); }
  if (pst) { const p = await pickImage(1000); if (!p) return; draft.reels[+pst.dataset.poster].poster = p; renderReelsBox(); return changed({ noLists: true }); }
  if (e.target.closest('[data-addv]')) {
    const v = await pickVideo(); if (!v) return;
    draft.reels.unshift({ video: v.video, poster: v.poster }); renderReelsBox(); changed({ noLists: true });
    toast('Видео добавлено первым. Не забудьте «Опубликовать».');
  }
});
(() => {
  let from = null;
  document.addEventListener('dragstart', (e) => { const th = e.target.closest && e.target.closest('#reels-box .thumb[data-i]'); if (th) from = +th.dataset.i; });
  document.addEventListener('dragover', (e) => { if (from != null && e.target.closest && e.target.closest('#reels-box')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    const th = e.target.closest && e.target.closest('#reels-box .thumb[data-i]'); if (from == null || !th) return;
    e.preventDefault(); const [m] = draft.reels.splice(from, 1); draft.reels.splice(+th.dataset.i, 0, m); from = null; renderReelsBox(); changed({ noLists: true });
  });
  document.addEventListener('dragend', () => (from = null));
})();

/* =========================================================
   Все тексты
   ========================================================= */
const TEXT_GROUPS = [
  ['Меню и шапка', [['nav_about', 'Пункт меню «О группе»'], ['nav_format', 'Пункт меню «Форматы»'], ['nav_gallery', 'Пункт меню «Галерея»'], ['nav_reviews', 'Пункт меню «Отзывы»'], ['nav_contact', 'Пункт меню «Контакты»'], ['header_btn', 'Кнопка в шапке']]],
  ['Главный экран', [['hero_eyebrow', 'Надпись над названием'], ['@heroTags', 'Строки под названием — каждая с новой строки'], ['hero_btn', 'Кнопка «Забронировать»'], ['hero_btn2', 'Вторая кнопка'], ['badge_core', 'Круглый значок — слово в центре'], ['badge_ring', 'Круглый значок — текст по кругу']]],
  ['Бегущая строка', [['@ticker', 'Слова — каждое с новой строки']]],
  ['Форматы', [['formats_title', 'Заголовок'], ['formats_sub', 'Подзаголовок'], ['formats_inc_label', 'Слово перед составом («Включает:»)'], ['formats_btn', 'Кнопка на карточке']]],
  ['Видео, образы, о группе', [['video_title', 'Заголовок видео'], ['looks_title', 'Заголовок «Наши образы»'], ['looks_sub', 'Подзаголовок образов'], ['about_title', 'Заголовок «О группе»'], ['about_sub', 'Подзаголовок «О группе»'], ['clients_title', 'Заголовок логотипов']]],
  ['Отзывы', [['reviews_title', 'Заголовок'], ['reviews_sub', 'Подзаголовок']]],
  ['Блок заявки и подвал', [['cta_title', 'Большой заголовок'], ['cta_text', 'Текст', 'textarea'], ['cta_btn', 'Кнопка'], ['footer_nav', 'Колонка «Навигация»'], ['footer_formats', 'Колонка «Форматы»'], ['footer_contacts', 'Колонка «Контакты»'], ['copyright', 'Копирайт'], ['policy_link', 'Ссылка на политику'], ['consent_link', 'Ссылка на согласие']]],
  ['Окно заявки', [['form_title', 'Заголовок'], ['form_hint', 'Подсказка', 'textarea'], ['form_name', 'Поле «Имя»'], ['form_phone', 'Поле «Телефон»'], ['form_date', 'Поле «Дата»'], ['form_city', 'Поле «Город»'], ['form_event', 'Поле «Тип мероприятия»'], ['form_format', 'Подпись «Формат»'], ['form_submit', 'Кнопка отправки'], ['form_fail', 'Если заявка не отправилась', 'textarea']]],
  ['Окно «Спасибо»', [['thanks_title', 'Заголовок (к нему добавится имя)'], ['thanks_lead', 'Текст', 'textarea'], ['thanks_note', 'Послание от команды', 'textarea'], ['thanks_sign', 'Подпись'], ['thanks_btn', 'Кнопка']]],
  ['Прочее', [['sound_title', 'Кнопка музыки — заголовок'], ['sound_sub', 'Кнопка музыки — подпись'], ['cookie_text', 'Плашка cookie — текст', 'textarea'], ['cookie_more', 'Плашка cookie — ссылка'], ['cookie_btn', 'Плашка cookie — кнопка']]]
];
function renderTexts() {
  const T = draft.texts;
  $('#t-form').innerHTML = TEXT_GROUPS.map(([title, fields]) => `<section class="group"><h3>${title}</h3>${fields.map(([k, label, type]) => {
    if (k[0] === '@') { const key = k.slice(1); return fld(label, key + ':lines', (draft[key] || []).join('\n'), 'textarea', 'rows="' + Math.max(2, (draft[key] || []).length) + '"'); }
    const v = T[k] || '';
    return fld(label, 'texts.' + k, v, type === 'textarea' || v.length > 70 ? 'textarea' : 'text', 'rows="2"');
  }).join('')}</section>`).join('');
  bindFields($('#t-form'), draft);
  $$('#t-form [data-k]').forEach((el) => el.addEventListener('change', () => changed({ noLists: true })));
}

/* =========================================================
   Контакты и настройки
   ========================================================= */
function renderSettings() {
  const C = draft.contacts, S = draft.settings, M = draft.seo;
  $('#s-form').innerHTML = `
    <section class="group"><h3>Контакты</h3>
      <div class="row">${fld('Телефон для звонка (только цифры с +7)', 'contacts.phone', C.phone, 'tel')}${fld('Телефон — как написать на сайте', 'contacts.phoneLabel', C.phoneLabel)}</div>
      <div class="row">${fld('WhatsApp — номер без «+» (7905…)', 'contacts.whatsapp', C.whatsapp)}${fld('Telegram — ссылка', 'contacts.telegram', C.telegram, 'url')}</div>
      ${fld('ВКонтакте — ссылка', 'contacts.vk', C.vk, 'url')}
    </section>
    <section class="group"><h3>Для поисковиков (Яндекс, Google)</h3>
      ${fld('Заголовок страницы (видно во вкладке браузера и в поиске)', 'seo.title', M.title)}
      ${fld('Описание в поиске', 'seo.description', M.description, 'textarea', 'rows="3"')}
    </section>
    <section class="group"><h3>Заявки</h3>
      <p class="hint">Заявки с сайта приходят в Telegram-бота через Cloudflare Worker. Менять адрес нужно, только если бот переезжает.</p>
      ${fld('Адрес приёма заявок', 'settings.formEndpoint', S.formEndpoint, 'url')}
    </section>
    <section class="group"><h3>Ключ доступа</h3>
      <p class="hint">Вход в эту панель — по ключу GitHub. Он хранится только в этом браузере. Если ключ истёк — создайте новый по инструкции из файла ADMIN.md и войдите заново (меню ⋯ → Выйти).</p>
    </section>`;
  bindFields($('#s-form'), draft);
  $$('#s-form [data-k]').forEach((el) => el.addEventListener('change', () => changed({ noLists: true })));
}

/* =========================================================
   Общая перерисовка
   ========================================================= */
function renderLists() { renderMembers(); renderFormats(); renderReviews(); }
function renderAll() {
  renderLists();
  const tab = ($('.tab.is-active') || {}).dataset || {};
  if (tab.tab === 'texts') renderTexts();
  if (tab.tab === 'settings') renderSettings();
  if (tab.tab === 'media') renderMedia();
}

/* =========================================================
   Публикация
   ========================================================= */
$('#publish').addEventListener('click', async () => {
  try { const ae = frame.contentDocument && frame.contentDocument.activeElement; ae && ae.blur && ae.blur(); } catch (e) { /* нет фрейма */ }
  const files = [];
  if (JSON.stringify(base) !== JSON.stringify(draft)) files.push({ path: CONTENT, text: JSON.stringify(draft, null, 2) + '\n' });
  for (const [p, blob] of pending) if (used(p)) files.push({ path: p, blob });
  if (!files.length) return updateDirty();
  const btn = $('#publish'); btn.disabled = true; setStatus('Публикуем…');
  const big = files.some((f) => f.blob && f.blob.size > 5 * 1048576);
  busy(big ? 'Загружаем видео — это может занять пару минут, не закрывайте вкладку…' : 'Публикуем…');
  try {
    await commitFiles(files, 'Админка: ' + files.map((f) => f.path.replace('content/', '').replace(/assets\/(img|video)\/uploads\//, (m, t) => (t === 'img' ? 'фото ' : 'видео '))).join(', '),
      (n, all, f) => { if (f.blob && all > 1) busy(`Загружаем файлы: ${n} из ${all}…`); });
    base = clone(draft); pending.clear();
    setStatus('Опубликовано — на сайте через 1–2 минуты', 'is-ok'); btn.disabled = true;
    toast('Готово! Изменения появятся на сайте через 1–2 минуты.', 6000);
  } catch (e) {
    updateDirty();
    toast(e.status === 409 || e.status === 422 ? 'Сайт только что изменили в другом месте. Обновите страницу админки и повторите правку.'
      : e.status === 413 ? 'Файл слишком большой для загрузки. Сожмите видео и попробуйте ещё раз.'
      : 'Не удалось опубликовать (' + e.message + '). Проверьте интернет и попробуйте ещё раз.', 9000);
  } finally { busy(''); }
});

boot();
