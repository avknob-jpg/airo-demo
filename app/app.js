/* Приложение клиента — шаблон «Запись».
   Данных клиники здесь нет: они в ../shared/presets/<id>.js и попадают сюда
   через window.CLINIC (см. ../shared/clinic.js). Здесь только логика:
   мастер из пяти шагов, свободные окна, заявка и «Мои записи». */

const CLINIC = window.Clinic.boot();
const LABELS = CLINIC.fields;

const CONFIG = {
  endpoint: '',
  clinic: CLINIC.name,
  phone: CLINIC.phone,
  phoneHref: CLINIC.phoneHref,
  address: CLINIC.address,
  hours: CLINIC.hours,
  timeZone: CLINIC.timezone,
};

const params = new URLSearchParams(location.search);
const EMBED = params.get('embed') === '1';
if (EMBED) document.documentElement.classList.add('is-embed');
if (params.get('endpoint')) CONFIG.endpoint = params.get('endpoint');

const PRICES = CLINIC.catalog;
const HOME_PRICES = CLINIC.homeCatalog;
const DOCTORS = CLINIC.doctors;

function homeBookable() {
  const list = [];
  for (const group of HOME_PRICES) {
    for (const item of group.items) list.push({ ...item, group: group.title, groupId: group.id });
  }
  return list;
}

const HOME_BOOKABLE = homeBookable();

function servicesSource() {
  return state.mode === 'home' ? HOME_BOOKABLE : BOOKABLE;
}

function pricesSource() {
  return state.mode === 'home' ? HOME_PRICES : PRICES;
}

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/* ─────────── утилиты ─────────── */
const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function localISO(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function fmtDay(date) {
  return WEEKDAYS[date.getDay()] + ', ' + date.getDate() + ' ' + MONTHS[date.getMonth()];
}

function parseISO(value) {
  const [y, m, d] = String(value).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function dayDate(offset) {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
}

function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function newId() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  const hash = Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0');
  return CLINIC.idPrefix + '-' + stamp + hash;
}

function bookingText(d, id) {
  return [
    '🐾 Новая заявка — «' + CLINIC.name + '»',
    '',
    d.mode === 'home' ? 'Формат: вызов на дом' : 'Формат: приём в клинике',
    'Услуга: ' + d.service + ' · ' + d.price,
    'Специалист: ' + d.doctor,
    (d.mode === 'home' ? 'Выезд' : 'Когда') + ': ' + d.date + ', ' + d.time,
    d.address ? 'Адрес: ' + d.address : '',
    LABELS.animalWord + ': ' + d.pet + ' (' + d.animal + ')',
    'Клиент: ' + d.owner + ', ' + d.phone,
    d.comment ? 'Комментарий: ' + d.comment : '',
    '',
    'Номер: ' + id,
  ].filter(Boolean).join('\n');
}

/* ─────────── данные приложения ─────────── */
const STEPS = ['Услуга', 'Специалист', 'Когда', 'Данные', 'Проверка'];
const STEP_HINTS = [
  'Выберите услугу — покажем специалистов и свободные окна.',
  'Кто примет. Если не уверены — подойдёт любой.',
  'Свободные окна на ближайшую неделю.',
  LABELS.animalWord + ' и контакт — чтобы клиника подтвердила время.',
  'Проверьте заявку перед отправкой.',
];

const state = {
  tab: 'home',
  mode: 'clinic',
  step: 0,
  service: null,
  doctor: null,
  dayOffset: null,
  time: null,
  serviceCat: 'all',
  serviceQuery: '',
  serviceLimit: 10,
  address: { street: '', house: '', flat: '' },
  form: {
    animal: 'кошка',
    pet: '',
    owner: '',
    phone: '',
    comment: '',
    consent: false,
  },
  last: null,
  rechooseId: null,
};

/* ─────────── услуги для записи ─────────── */
function bookableItems() {
  const list = [];
  for (const group of PRICES) {
    for (const item of group.items) {
      if (item.section) continue;
      list.push({ ...item, group: group.title, groupId: group.id });
    }
  }
  return list;
}

const BOOKABLE = bookableItems();

function medicsFor(item) {
  return item && item.medic ? DOCTORS[item.medic] || [] : [];
}

function slotsFor(doctor, date) {
  const isHome = state.mode === 'home';
  // Окна приёма и выезда — из конфига клиники (у врача могут быть свои).
  const base = Clinic.baseSlots(CLINIC, doctor, date, state.mode);

  // Часть окон «занята» — одинаково в приложении и кабинете, чтобы демо не путало.
  const labMode = !doctor || doctor.name.indexOf('Без выбора') !== -1;
  const busy = (time) => Clinic.demoBusy(labMode ? 'assist' : doctor.name, localISO(date), time, state.mode);

  // Сегодня окна, которые уже прошли (или начнутся в ближайшие 30 минут), не показываем.
  const now = new Date();
  const isToday = localISO(date) === localISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + 30;
  const passed = (time) => {
    if (!isToday) return false;
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes < nowMinutes;
  };

  const free = base.filter((time) => !passed(time) && !busy(time));
  const need = isHome ? 4 : 3;
  for (const time of base) {
    if (free.length >= Math.min(need, base.length)) break;
    if (!passed(time) && !free.includes(time)) free.push(time);
  }
  return free.sort();
}

function displayDoctor() {
  if (!state.doctor) return '—';
  if (state.doctor.name.indexOf('Без выбора') !== -1) return 'ассистент клиники';
  return state.doctor.name + (state.doctor.role ? ' · ' + state.doctor.role : '');
}

/* ─────────── хранилище ─────────── */
/* Демо-база одна на клиента и кабинет: когда оба открыты с одного адреса,
   администратор видит заявку сразу, а клиент — ответ клиники.
   В рабочей версии на этом месте сервер (см. README). */
const STORE = Clinic.key('requests');
const MINE = Clinic.key('mine');
const PROFILE = Clinic.key('profile');

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

function writeStore(list) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch (error) { /* приватный режим — просто не сохраняем */ }
}

function myIds() {
  try {
    const raw = localStorage.getItem(MINE);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    return [];
  }
}

function saveBooking(record) {
  const list = readStore();
  list.unshift(record);
  writeStore(list.slice(0, 200));
  try {
    const ids = myIds();
    ids.unshift(record.id);
    localStorage.setItem(MINE, JSON.stringify(ids.slice(0, 50)));
  } catch (error) { /* ignore */ }
}

function myRecords() {
  const ids = myIds();
  return readStore().filter((record) => ids.indexOf(record.id) !== -1);
}

function loadProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE) || '{}') || {};
  } catch (error) {
    return {};
  }
}

function saveProfile() {
  try {
    localStorage.setItem(PROFILE, JSON.stringify({
      owner: state.form.owner.trim(),
      phone: state.form.phone.trim(),
    }));
  } catch (error) { /* ignore */ }
}

/* ─────────── встроенный режим: связь с лендингом ───────────
   iframe сам сообщает странице свою высоту и текущий шаг, а страница
   может открыть запись (в том числе с нужной категорией) и «Мои записи». */
let embedMeasureQueued = false;

function embedPost(message) {
  if (!EMBED) return;
  message.source = 'airo-embed';
  try {
    window.parent.postMessage(message, location.origin);
  } catch (error) { /* остаёмся на месте */ }
}

function embedMeasure() {
  if (!EMBED || embedMeasureQueued) return;
  embedMeasureQueued = true;
  requestAnimationFrame(() => {
    embedMeasureQueued = false;
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height > 0) embedPost({ type: 'embed:height', height });
  });
}

function embedState() {
  if (!EMBED) return;
  embedPost({
    type: 'embed:state',
    view: state.tab,
    step: state.tab === 'book' ? state.step : null,
    mode: state.mode,
  });
  embedMeasure();
}

/* ─────────── навигация ─────────── */
function showTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.view').forEach((view) => {
    view.hidden = view.dataset.view !== tab;
  });
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.setAttribute('aria-current', btn.dataset.tab === tab ? 'page' : 'false');
  });
  $('tabs').hidden = EMBED || tab === 'book';
  if (tab === 'mine') renderMine();
  window.scrollTo({ top: 0, behavior: 'auto' });
  embedState();
}

function renderCats() {
  const box = $('cats');
  box.innerHTML = PRICES.map((group) => {
    const n = group.items.length;
    return '<button class="cat" type="button" data-cat="' + group.id + '">' +
      '<span><span class="cat__t">' + escapeHtml(group.title) + '</span>' +
      '<span class="cat__c">' + n + ' ' + plural(n, 'позиция', 'позиции', 'позиций') + '</span></span>' +
      '<span class="cat__chev" aria-hidden="true">›</span></button>';
  }).join('');
  box.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => openBooking(btn.dataset.cat));
  });
}

/* ─────────── мастер ─────────── */
function openBooking(cat, mode) {
  state.mode = mode === 'home' && CLINIC.modes.home ? 'home' : 'clinic';
  state.rechooseId = null;
  state.step = 0;
  state.service = null;
  state.doctor = null;
  state.dayOffset = null;
  state.time = null;
  state.serviceCat = cat || 'all';
  state.serviceQuery = '';
  state.serviceLimit = 10;
  showTab('book');
  renderWizard();
}

function stepHint(step) {
  if (state.mode === 'home') {
    return [
      'Что нужно на выезде. ' + CLINIC.home.priceNote,
      'Кто приедет. Если не уверены — подойдёт любой специалист.',
      'Когда удобно: специалист приедет в выбранное окно.' + (CLINIC.home.nightNote ? ' ' + CLINIC.home.nightNote : ''),
      'Адрес и контакт — чтобы специалист знал, куда ехать, и чем помочь.',
      'Проверьте вызов перед отправкой.',
    ][step];
  }
  return STEP_HINTS[step];
}

function back() {
  if (state.step === 0) {
    if (EMBED) {
      embedPost({ type: 'embed:top' });
      return;
    }
    showTab('home');
    return;
  }
  state.step -= 1;
  renderWizard();
}

function renderWizard() {
  const view = $('view-book');
  if (state.step >= 5) {
    renderDone(view);
    embedState();
    return;
  }

  const step = state.step;
  view.innerHTML =
    '<div class="wiz">' +
      '<div class="wiz__top">' +
        '<button class="wiz__back" id="wiz-back" type="button" aria-label="' + (step === 0 ? (EMBED ? 'К началу раздела' : 'На главную') : 'Назад') + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>' +
        '</button>' +
        '<div class="wiz__prog" role="progressbar" aria-valuemin="1" aria-valuemax="5" aria-valuenow="' + (step + 1) + '"><span style="width:' + ((step + 1) / 5 * 100) + '%"></span></div>' +
        '<span class="wiz__count">' + (step + 1) + ' / 5</span>' +
      '</div>' +
      '<div class="wiz__head">' +
        '<h1>' + STEPS[step] + '</h1>' +
        '<p>' + stepHint(step) + '</p>' +
      '</div>' +
      '<div class="wiz__body">' + bodyFor(step) + '</div>' +
      '<div class="wiz__foot" id="wiz-foot"></div>' +
    '</div>';

  $('wiz-back').addEventListener('click', back);

  if (step === 2) {
    $('wiz-foot').innerHTML = '<button class="btn btn--primary" id="wiz-next" type="button"' + (state.time ? '' : ' disabled') + '>Далее</button>';
  }
  if (step === 3) {
    $('wiz-foot').innerHTML = '<button class="btn btn--primary" id="wiz-next" type="button">Проверить</button>';
  }
  if (step === 4) {
    $('wiz-foot').innerHTML = '<button class="btn btn--primary" id="wiz-next" type="button">Отправить заявку</button>';
  }

  attach(step);
  window.scrollTo({ top: 0, behavior: 'auto' });
  embedState();
}

function bodyFor(step) {
  if (step === 0) {
    const note = state.mode === 'home'
      ? '<p class="hint" style="margin:0 2px 12px">' + escapeHtml(CLINIC.home.note) + '</p>'
      : '';
    return note + '<div class="search">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>' +
        '<input id="svc-q" type="text" placeholder="Найти услугу" aria-label="Поиск услуги" autocomplete="off" value="' + escapeHtml(state.serviceQuery) + '">' +
      '</div>' +
      '<div class="chips" id="svc-chips"></div>' +
      '<div class="list" id="svc-list"></div>';
  }

  if (step === 1) {
    const docs = medicsFor(state.service);
    if (!docs.length) {
      return '<div class="empty-state">Для этой услуги специалиста выбирать не нужно — примет администратор клиники.</div>';
    }
    const cards = docs.map((doc) => {
      const lab = doc.name.indexOf('Без выбора') !== -1;
      const sub = lab
        ? 'Специалиста выбирать не нужно'
        : doc.role + ' · ' + doc.days.map((d) => WEEKDAYS[d]).join(', ');
      return '<button class="pick" type="button" data-doctor="' + escapeHtml(doc.name) + '">' +
        (doc.photo
          ? '<img class="pick__ph" src="assets/docs/' + doc.photo + '.jpg" alt="" width="46" height="46" loading="lazy">'
          : '') +
        '<span class="pick__t">' + (lab ? 'Примет ассистент' : escapeHtml(doc.name)) +
        '<small>' + escapeHtml(lab ? sub : sub) + '</small></span>' +
        '<span class="pick__p" aria-hidden="true">›</span></button>';
    }).join('');
    return '<div class="list">' + cards + '</div>' +
      '<p class="hint">Если сомневаетесь — выбирайте любого: администратор подскажет, кто свободен.</p>';
  }

  if (step === 2) {
    const lead = state.mode === 'home'
      ? 'Специалист приедет по адресу. Специалист: '
      : 'Специалист: ';
    return '<p class="hint" style="margin:0 2px 10px">' + escapeHtml(lead) + escapeHtml(displayDoctor()) + '</p>' +
      '<div class="days">' + dayChipsHtml() + '</div>' +
      '<div id="slots-area"></div>';
  }

  if (step === 3) {
    const f = state.form;
    const a = state.address;
    const addr = state.mode === 'home'
      ? '<p class="hint" style="margin:0 2px 14px">' + escapeHtml(CLINIC.home.hint || CLINIC.home.note) + '</p>' +
        '<div class="field"><label for="f-street">' + escapeHtml(LABELS.address.streetLabel) + '</label>' +
          '<input id="f-street" type="text" maxlength="80" placeholder="' + escapeHtml(LABELS.address.streetPlaceholder) + '" autocomplete="street-address" value="' + escapeHtml(a.street) + '"></div>' +
        '<div class="field"><label for="f-house">' + escapeHtml(LABELS.address.houseLabel) + '</label>' +
          '<input id="f-house" type="text" maxlength="10" placeholder="1" value="' + escapeHtml(a.house) + '"></div>' +
        '<div class="field"><label for="f-flat">' + escapeHtml(LABELS.address.flatLabel) + ' <span>(необязательно)</span></label>' +
          '<input id="f-flat" type="text" maxlength="10" placeholder="1" value="' + escapeHtml(a.flat) + '"></div>'
      : '';
    return addr + '<div class="field">' +
        '<span class="field-label">' + escapeHtml(LABELS.animalsLabel) + '</span>' +
        '<div class="seg" id="animal-seg">' +
          LABELS.animals.map((item) =>
            '<button type="button" data-animal="' + escapeHtml(item.id) + '" aria-pressed="' + (f.animal === item.id) + '">' + escapeHtml(item.label) + '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div class="field"><label for="f-pet">' + escapeHtml(LABELS.pet.label) + '</label>' +
        '<input id="f-pet" type="text" maxlength="40" placeholder="' + escapeHtml(LABELS.pet.placeholder) + '" value="' + escapeHtml(f.pet) + '"></div>' +
      '<div class="field"><label for="f-owner">' + escapeHtml(LABELS.person.label) + '</label>' +
        '<input id="f-owner" type="text" maxlength="60" placeholder="' + escapeHtml(LABELS.person.placeholder) + '" autocomplete="name" value="' + escapeHtml(f.owner) + '"></div>' +
      '<div class="field"><label for="f-phone">Телефон</label>' +
        '<input id="f-phone" type="tel" inputmode="tel" maxlength="20" placeholder="+7 900 000-00-00" autocomplete="tel" value="' + escapeHtml(f.phone) + '">' +
        '<p class="hint">Нужен только для подтверждения этой записи.</p></div>' +
      '<div class="field"><label for="f-comment">' + escapeHtml(LABELS.comment.label) + ' <span>(необязательно)</span></label>' +
        '<textarea id="f-comment" maxlength="400" placeholder="' + escapeHtml(LABELS.comment.placeholder) + '">' + escapeHtml(f.comment) + '</textarea></div>' +
      '<label class="consent"><input type="checkbox" id="f-consent"' + (f.consent ? ' checked' : '') + '>' +
        '<span>Согласен на обработку персональных данных: имя и телефон нужны только для этой записи.</span></label>' +
      '<p class="err" id="wiz-err" role="alert"></p>';
  }

  const data = collect();
  const rows = [['Услуга', data.service + ' · ' + data.price]];
  if (data.mode === 'home') rows.push(['Формат', 'выезд по адресу']);
  rows.push(['Специалист', data.doctor]);
  rows.push([data.mode === 'home' ? 'Выезд' : 'Когда', data.date + ', ' + data.time]);
  if (data.address) rows.push(['Адрес', data.address]);
  rows.push([LABELS.animalWord, data.pet + ' (' + data.animal + ')']);
  rows.push(['Контакт', data.owner + ', ' + data.phone]);
  if (data.comment) rows.push(['Комментарий', data.comment]);

  return '<dl class="review">' + rows.map((row) =>
    '<div><dt>' + escapeHtml(row[0]) + '</dt><dd>' + escapeHtml(row[1]) + '</dd></div>'
  ).join('') + '</dl>' +
    '<p class="hint">' + (data.mode === 'home'
      ? 'Выезд не бронирует время сам: администратор подтвердит окно и назовёт стоимость до выезда.'
      : 'Заявка не бронирует время сама: администратор подтвердит его и напишет вам. Если время занято — предложит соседнее.') + '</p>' +
    '<p class="err" id="wiz-err" role="alert"></p>';
}

function dayChipsHtml() {
  const avail = state.mode === 'home'
    ? [0, 1, 2, 3, 4, 5, 6]
    : state.doctor ? state.doctor.days : [0, 1, 2, 3, 4, 5, 6];
  let html = '';
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = dayDate(offset);
    const works = avail.includes(date.getDay());
    const selected = state.dayOffset === offset;
    html += '<button class="day" type="button" data-day="' + offset + '"' +
      (works ? '' : ' disabled aria-disabled="true"') +
      ' aria-current="' + selected + '">' +
      '<span class="day__w">' + WEEKDAYS[date.getDay()] + '</span>' +
      '<span class="day__d">' + date.getDate() + '</span>' +
      '<span class="day__m">' + MONTHS_SHORT[date.getMonth()] + '</span></button>';
  }
  return html;
}

function renderSlotsArea() {
  const area = $('slots-area');
  if (!area) return;

  if (!state.dayOffset) {
    area.innerHTML = '<p class="hint">Выберите день — покажем свободные окна.</p>';
    return;
  }

  const date = dayDate(state.dayOffset);
  const free = slotsFor(state.doctor, date);
  if (!free.length) {
    area.innerHTML = '<p class="hint">На этот день окон нет. Выберите другой.</p>';
    return;
  }

  area.innerHTML = '<div class="slots">' + free.map((time) =>
    '<button class="slot" type="button" data-time="' + time + '" aria-current="' + (state.time === time) + '">' + time + '</button>'
  ).join('') + '</div>' +
    '<p class="hint">' + free.length + ' свободных ' +
      plural(free.length, 'окно', 'окна', 'окон') + (state.mode === 'home' ? ' выезда.' : '.') +
      ' Время — местное.' + (state.mode === 'home' && CLINIC.home.nightNote ? ' ' + CLINIC.home.nightNote : '') + '</p>';

  area.querySelectorAll('[data-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.time = btn.dataset.time;
      area.querySelectorAll('.slot').forEach((slot) => {
        slot.setAttribute('aria-current', slot === btn ? 'true' : 'false');
      });
      const next = $('wiz-next');
      if (next) next.disabled = false;
    });
  });
}

function attach(step) {
  if (step === 0) {
    const input = $('svc-q');
    input.addEventListener('input', () => {
      state.serviceQuery = input.value;
      state.serviceLimit = 10;
      renderServiceList();
    });

    const chipDefs = [{ id: 'all', title: 'Все' }].concat(pricesSource().map((group) => ({ id: group.id, title: group.title })));
    $('svc-chips').innerHTML = chipDefs.map((chip) =>
      '<button class="chip" type="button" data-chip="' + chip.id + '" aria-current="' + (chip.id === state.serviceCat) + '">' + escapeHtml(chip.title) + '</button>'
    ).join('');
    $('svc-chips').querySelectorAll('[data-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.serviceCat = btn.dataset.chip;
        state.serviceLimit = 10;
        $('svc-chips').querySelectorAll('[data-chip]').forEach((chip) => {
          chip.setAttribute('aria-current', chip === btn ? 'true' : 'false');
        });
        renderServiceList();
      });
    });

    renderServiceList();
  }

  if (step === 1) {
    document.querySelectorAll('[data-doctor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const docs = medicsFor(state.service);
        state.doctor = docs.find((doc) => doc.name === btn.dataset.doctor) || null;
        state.dayOffset = null;
        state.time = null;
        state.step = 2;
        renderWizard();
      });
    });
  }

  if (step === 2) {
    document.querySelectorAll('[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.dayOffset = Number(btn.dataset.day);
        state.time = null;
        renderWizard();
      });
    });
    renderSlotsArea();
    const next = $('wiz-next');
    if (next) {
      next.addEventListener('click', () => {
        if (!state.time) return;
        state.step = 3;
        renderWizard();
      });
    }
  }

  if (step === 3) {
    if (state.mode === 'home') {
      $('f-street').addEventListener('input', (event) => { state.address.street = event.target.value; });
      $('f-house').addEventListener('input', (event) => { state.address.house = event.target.value; });
      $('f-flat').addEventListener('input', (event) => { state.address.flat = event.target.value; });
    }
    $('f-pet').addEventListener('input', (event) => { state.form.pet = event.target.value; });
    $('f-owner').addEventListener('input', (event) => { state.form.owner = event.target.value; });
    $('f-phone').addEventListener('input', (event) => { state.form.phone = event.target.value; });
    $('f-comment').addEventListener('input', (event) => { state.form.comment = event.target.value; });
    $('f-consent').addEventListener('change', (event) => { state.form.consent = event.target.checked; });
    $('animal-seg').querySelectorAll('[data-animal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.form.animal = btn.dataset.animal;
        $('animal-seg').querySelectorAll('[data-animal]').forEach((chip) => {
          chip.setAttribute('aria-pressed', chip === btn ? 'true' : 'false');
        });
      });
    });
    $('wiz-next').addEventListener('click', () => {
      const error = validateForm();
      if (error) {
        $('wiz-err').textContent = error;
        return;
      }
      state.step = 4;
      renderWizard();
    });
  }

  if (step === 4) {
    $('wiz-next').addEventListener('click', submitBooking);
  }
}

function renderServiceList() {
  const box = $('svc-list');
  if (!box) return;

  const q = state.serviceQuery.trim().toLowerCase();
  const source = servicesSource();
  const items = source.filter((item) => {
    if (state.serviceCat !== 'all' && item.groupId !== state.serviceCat) return false;
    if (!q) return true;
    return (item.name + ' ' + (item.note || '') + ' ' + item.group).toLowerCase().indexOf(q) !== -1;
  });

  if (!items.length) {
    box.innerHTML = '<div class="empty-state">Ничего не нашлось. Попробуйте «УЗИ», «кровь» или «стрижка».</div>';
    return;
  }

  /* Встроенная запись не растягивает страницу на все 32 услуги: сначала 10,
     остальные — по кнопке. На отдельной странице список по-прежнему полный. */
  const shown = EMBED && items.length > state.serviceLimit ? items.slice(0, state.serviceLimit) : items;

  let html = '';
  let lastGroup = '';
  for (const item of shown) {
    if (state.serviceCat === 'all' && item.group !== lastGroup) {
      html += '<p class="group-label">' + escapeHtml(item.group) + '</p>';
      lastGroup = item.group;
    }
    html += '<button class="pick" type="button" data-service="' + escapeHtml(item.name) + '">' +
      '<span class="pick__t">' + escapeHtml(item.name) +
      (item.note ? '<small>' + escapeHtml(item.note) + '</small>' : '') +
      '</span><span class="pick__p">' + escapeHtml(item.price) + '</span></button>';
  }
  const rest = items.length - shown.length;
  if (rest > 0) {
    html += '<button class="btn btn--soft btn--wide" type="button" data-more>Показать ещё ' +
      rest + ' ' + plural(rest, 'услугу', 'услуги', 'услуг') + '</button>';
  }
  box.innerHTML = html;

  box.querySelectorAll('[data-service]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const service = source.find((item) => item.name === btn.dataset.service);
      if (!service) return;
      state.service = service;
      state.doctor = null;
      state.dayOffset = null;
      state.time = null;
      state.step = 1;
      renderWizard();
    });
  });
  const more = box.querySelector('[data-more]');
  if (more) {
    more.addEventListener('click', () => {
      state.serviceLimit += 10;
      renderServiceList();
    });
  }
}

function validateForm() {
  const f = state.form;
  if (state.mode === 'home') {
    if (!state.address.street.trim()) return 'Укажите ' + LABELS.address.streetLabel.toLowerCase() + ' — специалист должен знать, куда ехать.';
    if (!state.address.house.trim()) return 'Добавьте ' + LABELS.address.houseLabel.toLowerCase() + '.';
  }
  if (!f.pet.trim()) return 'Укажите ' + LABELS.pet.label.toLowerCase() + ' — так проще найти вашу запись.';
  if (!f.owner.trim()) return 'Как к вам обращаться?';
  if (!/^\d{10,15}$/.test(f.phone.replace(/\D/g, ''))) return 'Телефон — 10–15 цифр, например +7 900 000-00-00.';
  if (!f.consent) return 'Без согласия на обработку данных клиника не сможет подтвердить запись.';
  return '';
}

function collect() {
  const date = state.dayOffset ? dayDate(state.dayOffset) : null;
  const addr = state.address;
  return {
    mode: state.mode,
    service: state.service ? state.service.name : '',
    price: state.service ? state.service.price : '',
    doctor: displayDoctor(),
    date: date ? fmtDay(date) : '',
    dateISO: date ? localISO(date) : '',
    time: state.time || '',
    address: state.mode === 'home' && addr.street.trim()
      ? addr.street.trim() + ', ' + addr.house.trim() + (addr.flat.trim() ? ', кв. ' + addr.flat.trim() : '')
      : '',
    animal: state.form.animal,
    pet: state.form.pet.trim(),
    owner: state.form.owner.trim(),
    phone: state.form.phone.trim(),
    comment: state.form.comment.trim(),
  };
}

async function sendBooking(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) throw new Error(result.error || 'HTTP ' + response.status);
    return { ok: true, id: result.id || payload.id };
  } finally {
    clearTimeout(timer);
  }
}

function makeRecord(data, id) {
  const at = Date.now();
  return {
    ...data,
    id,
    status: 'new',
    createdAt: at,
    updatedAt: at,
    history: [{ at, text: 'Заявка создана' }],
    source: 'app',
  };
}

async function submitBooking() {
  const data = collect();

  /* Клиент выбирает новое время по просьбе администратора: обновляем ту же заявку,
     а не создаём вторую. До выбора нового окна заявка не держала ни одного слота. */
  if (state.rechooseId) {
    const list = readStore();
    const record = list.find((item) => item.id === state.rechooseId);
    if (record) {
      const at = Date.now();
      const was = record.date + ', ' + record.time;
      Object.assign(record, data, {
        status: 'new',
        proposal: null,
        prevStatus: null,
        push: '',
        updatedAt: at,
      });
      record.history = record.history || [];
      record.history.push({ at, text: 'Клиент выбрал новое время: ' + was + ' → ' + data.date + ', ' + data.time });
      writeStore(list);
      saveProfile();
      state.last = { id: record.id, demo: true, rechoose: true, text: bookingText(data, record.id), data };
      state.form.consent = false;
      state.rechooseId = null;
      state.step = 5;
      renderWizard();
      return;
    }
    state.rechooseId = null;
  }

  const id = newId();
  const payload = { ...data, id, source: 'app', sentAt: new Date().toISOString() };

  if (!CONFIG.endpoint) {
    state.last = { id, demo: true, text: bookingText(data, id), data };
    saveBooking(makeRecord(data, id));
    saveProfile();
    state.form.consent = false;
    state.step = 5;
    renderWizard();
    return;
  }

  const next = $('wiz-next');
  next.disabled = true;
  next.textContent = 'Отправляем…';
  try {
    const result = await sendBooking(payload);
    const realId = result.id || id;
    state.last = { id: realId, demo: false, text: bookingText(data, realId), data };
    saveBooking(makeRecord(data, realId));
    saveProfile();
    state.form.consent = false;
    state.step = 5;
    renderWizard();
  } catch (error) {
    $('wiz-err').textContent = 'Не получилось отправить: ' +
      (error.name === 'AbortError' ? 'нет ответа за 12 секунд' : error.message) +
      '. Позвоните, пожалуйста: ' + CONFIG.phone + ' — время не потеряется.';
    next.disabled = false;
    next.textContent = 'Отправить заявку';
  }
}

function renderDone(view) {
  const last = state.last || { id: '—', demo: true, text: '' };
  const data = last.data || {};
  const home = data.mode === 'home';
  const rechoose = Boolean(last.rechoose);
  const when = data.date ? data.date + ', ' + data.time : '';
  view.innerHTML = '<div class="done">' +
    '<div class="done__mark" aria-hidden="true">✓</div>' +
    '<h1>' + (rechoose ? 'Новое время выбрано' : last.demo ? (home ? 'Вызов сохранён' : 'Заявка сохранена') : (home ? 'Вызов отправлен' : 'Заявка отправлена')) + '</h1>' +
    '<p class="done__num">Заявка ' + escapeHtml(last.id) + '</p>' +
    (home && data.address
      ? '<p class="done__when">' + escapeHtml(data.address) + (when ? '<br>' + escapeHtml(when) : '') + '</p>'
      : '') +
    '<p class="done__text">' + (rechoose
      ? 'Вы выбрали новое время. Заявка снова ждёт подтверждения администратора; статус появится в «Моих записях». Это демо-режим: данные хранятся в браузере.'
      : last.demo
      ? 'Это демо-режим: заявка сохранена в браузере. Кабинет клиники на этом же адресе видит её сразу; на другом устройстве — только после подключения сервера.'
      : home
        ? 'Администратор клиники увидит вызов и подтвердит окно. Стоимость выезда он назовёт до визита. Если окно занято — предложит соседнее.'
        : 'Администратор клиники увидит заявку у себя и подтвердит время. Если время уже занято — предложит соседнее.') + '</p>' +
    '<div class="done__actions">' +
      '<button class="btn btn--primary btn--wide" id="done-mine" type="button">Мои записи</button>' +
      '<button class="btn btn--ghost btn--wide" id="done-home" type="button">' + (EMBED ? 'Записаться ещё' : 'На главную') + '</button>' +
    '</div>' +
    '<button class="done__copy" id="done-copy" type="button">Скопировать заявку</button>' +
  '</div>';

  $('done-mine').addEventListener('click', () => { state.step = 0; showTab('mine'); });
  $('done-home').addEventListener('click', () => {
    if (EMBED) {
      openBooking('all');
      return;
    }
    state.step = 0;
    showTab('home');
  });
  $('done-copy').addEventListener('click', copyLastBooking);
}

async function copyLastBooking() {
  const text = state.last ? state.last.text : '';
  if (!text) return;
  const button = $('done-copy');
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  button.textContent = 'Скопировано';
  setTimeout(() => { button.textContent = 'Скопировать заявку'; }, 1800);
}

/* ─────────── мои записи ─────────── */
const MINE_STATUS = {
  new: { text: 'Ждёт подтверждения', cls: 'is-wait' },
  confirmed: { text: 'Подтверждена', cls: 'is-ok' },
  proposed: { text: 'Нужно ваше решение', cls: 'is-ask' },
  rechoose: { text: 'Нужно выбрать новое время', cls: 'is-ask' },
  moved: { text: 'Перенесена', cls: 'is-ok' },
  done: { text: 'Приём был', cls: 'is-off' },
  declined: { text: 'Отклонена', cls: 'is-off' },
};

function proposalHTML(record) {
  if (record.status !== 'proposed' || !record.proposal) return '';
  return '<div class="proposal">' +
    '<p class="proposal__t">Клиника предлагает другое время</p>' +
    '<p class="proposal__when">' + escapeHtml(fmtDay(parseISO(record.proposal.dateISO))) + ', ' +
      escapeHtml(record.proposal.time) + '</p>' +
    '<p class="proposal__old">Ваше время: ' + escapeHtml(record.date) + ', ' + escapeHtml(record.time) + '</p>' +
    '<div class="proposal__acts">' +
      '<button class="btn btn--primary btn--sm" type="button" data-move="ok" data-id="' + escapeHtml(record.id) + '">Подтвердить</button>' +
      '<button class="btn btn--ghost btn--sm" type="button" data-move="keep" data-id="' + escapeHtml(record.id) + '">Оставить прежнее</button>' +
    '</div>' +
  '</div>';
}

function rechooseHTML(record) {
  if (record.status !== 'rechoose') return '';
  return '<div class="proposal">' +
    '<p class="proposal__t">Нужно выбрать новое время</p>' +
    '<p class="proposal__old">Прежнее время ' + escapeHtml(record.date) + ', ' + escapeHtml(record.time) +
      ' освобождено. Выберите другое свободное окно — заявка сохранится.</p>' +
    '<div class="proposal__acts">' +
      '<button class="btn btn--primary btn--sm" type="button" data-rechoose="' + escapeHtml(record.id) + '">Выбрать новое время</button>' +
    '</div>' +
  '</div>';
}

function startRechoose(id) {
  const record = readStore().find((item) => item.id === id);
  if (!record || record.status !== 'rechoose') return;
  const item = BOOKABLE.find((entry) => entry.name === record.service) ||
    BOOKABLE.find((entry) => entry.name === record.service.replace(/ · (птицы|грызуны и кролики|рептилии)$/, ''));
  if (!item) {
    openBooking('all');
    return;
  }
  const docs = medicsFor(item);
  const doctor = docs.find((doc) => String(record.doctor || '').indexOf(doc.name) === 0) || null;
  state.mode = 'clinic';
  state.rechooseId = id;
  state.service = item;
  state.doctor = doctor;
  state.dayOffset = null;
  state.time = null;
  state.serviceCat = item.groupId;
  state.serviceQuery = '';
  state.form.animal = record.animal || 'кошка';
  state.form.pet = record.pet || '';
  state.form.owner = record.owner || '';
  state.form.phone = record.phone || '';
  state.form.comment = record.comment || '';
  state.form.consent = false;
  state.step = doctor ? 2 : 1;
  showTab('book');
  renderWizard();
}

function answerProposal(id, agree) {
  const list = readStore();
  const record = list.find((item) => item.id === id);
  if (!record || record.status !== 'proposed' || !record.proposal) return;

  const at = Date.now();
  record.history = record.history || [];

  if (agree) {
    const was = record.date + ', ' + record.time;
    record.dateISO = record.proposal.dateISO;
    record.time = record.proposal.time;
    record.date = fmtDay(parseISO(record.proposal.dateISO));
    record.status = 'moved';
    record.push = 'Перенос подтверждён клиентом: ' + record.date + ', ' + record.time;
    record.history.push({ at, text: 'Клиент подтвердил перенос: ' + was + ' → ' + record.date + ', ' + record.time });
  } else {
    record.status = record.prevStatus || 'confirmed';
    record.push = 'Клиент оставил прежнее время: ' + record.date + ', ' + record.time;
    record.history.push({ at, text: 'Клиент оставил прежнее время' });
  }

  delete record.proposal;
  delete record.prevStatus;
  record.updatedAt = at;
  writeStore(list);
  renderMine();
}

function renderMine() {
  const list = myRecords();
  const box = $('mine-list');
  // Кнопка «Записаться ещё» нужна только когда записи уже есть: в пустом состоянии своя кнопка.
  $('mine-new').hidden = list.length === 0;
  const badge = $('mine-badge');
  const asks = list.filter((item) => item.status === 'proposed' || item.status === 'rechoose').length;
  badge.hidden = list.length === 0;
  badge.textContent = String(list.length);
  badge.classList.toggle('tab__badge--ask', asks > 0);

  if (!list.length) {
    box.innerHTML = '<div class="mine-empty">' +
      '<p class="mine-empty__t">Пока пусто</p>' +
      '<p class="mine-empty__s">Здесь появятся ваши заявки: услуга, специалист, время и номер.</p>' +
      '<button class="btn btn--primary" id="mine-empty-cta" type="button">Записаться</button>' +
    '</div>';
    const cta = $('mine-empty-cta');
    if (cta) cta.addEventListener('click', () => openBooking('all'));
    return;
  }

  box.innerHTML = list.map((item) => {
    const status = MINE_STATUS[item.status] || MINE_STATUS.new;
    const home = item.mode === 'home';
    return '<article class="bcard' + ((item.status === 'proposed' || item.status === 'rechoose') ? ' bcard--ask' : '') + '">' +
      '<div class="bcard__top"><span class="bcard__num">' + escapeHtml(item.id) +
        (home ? '<i class="bcard__tag">на дом</i>' : '') + '</span>' +
      '<span class="bcard__status ' + status.cls + '">' + status.text + '</span></div>' +
      '<p class="bcard__t">' + escapeHtml(item.service) + '</p>' +
      '<p class="bcard__m">' + escapeHtml(item.date) + ', ' + escapeHtml(item.time) + ' · ' + escapeHtml(item.doctor) + '</p>' +
      (home && item.address ? '<p class="bcard__addr">' + escapeHtml(item.address) + '</p>' : '') +
      '<p class="bcard__p">' + escapeHtml(item.pet) + ' (' + escapeHtml(item.animal) + ') · ' + escapeHtml(item.price) + '</p>' +
      proposalHTML(item) +
      rechooseHTML(item) +
      '</article>';
  }).join('');

  box.querySelectorAll('[data-move]').forEach((btn) => {
    btn.addEventListener('click', () => answerProposal(btn.dataset.id, btn.dataset.move === 'ok'));
  });
  box.querySelectorAll('[data-rechoose]').forEach((btn) => {
    btn.addEventListener('click', () => startRechoose(btn.dataset.rechoose));
  });
}

/* ─────────── установка (PWA) ─────────── */
let deferredPrompt = null;
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function updateInstall() {
  if (standalone) {
    $('install-top').hidden = true;
    $('install-btn').hidden = true;
    $('install-state').hidden = false;
    return;
  }
  $('install-btn').hidden = false;
  $('install-state').hidden = true;
  $('install-top').hidden = !deferredPrompt;
}

function openSheet() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('sheet-in').innerHTML = '<h2>Установить приложение</h2>' +
    '<p>Иконка на экране «Домой» — запись открывается в один тап, без адресной строки. Бесплатно, без App Store.</p>' +
    (ios
      ? '<ol><li>Нажмите «Поделиться» <b>↗</b> внизу Safari.</li><li>Выберите «На экран Домой».</li><li>Нажмите «Добавить».</li></ol>'
      : '<ol><li>Откройте меню браузера <b>⋮</b>.</li><li>Выберите «Установить приложение» или «Добавить на главный экран».</li><li>Подтвердите установку.</li></ol>') +
    '<button class="btn btn--primary" type="button" data-close-sheet>Понятно</button>';
  $('sheet-in').querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', closeSheet);
  });
  $('install-sheet').hidden = false;
}

function closeSheet() {
  $('install-sheet').hidden = true;
}

async function installApp() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (error) { /* ignore */ }
    deferredPrompt = null;
    updateInstall();
    return;
  }
  openSheet();
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  updateInstall();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  updateInstall();
});

/* ─────────── статус клиники ─────────── */
function setStatus() {
  try {
    const info = Clinic.status(CLINIC);
    $('status').dataset.open = info.open ? 'true' : 'false';
    $('status-text').textContent = info.text;
  } catch (error) {
    $('status-text').textContent = CLINIC.hours.label || 'Режим работы';
  }
}

/* ─────────── оболочка: бренд, герой, панель клиники ───────────
   Всё, что отличается от клиники к клинике, приходит из конфига и рисуется здесь. */
function renderBrand() {
  $('brand-mark').textContent = CLINIC.letter || CLINIC.name.slice(0, 1);
  $('brand-name').innerHTML = escapeHtml(CLINIC.name) + '<small>' + escapeHtml(CLINIC.tagline) + '</small>';
  $('brand-home').setAttribute('aria-label', CLINIC.name + ' — на главную');
  $('price-note').textContent = CLINIC.priceNote || '';
  document.title = CLINIC.pageTitle || (CLINIC.name + ' — запись на приём');

  $('manifest-link').href = '../presets/' + CLINIC.id + '/manifest.webmanifest';
  $('apple-icon').href = '../presets/' + CLINIC.id + '/icons/apple-touch-icon.png';
  $('favicon').href = '../presets/' + CLINIC.id + '/icons/favicon.svg';
  const appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appTitle) appTitle.setAttribute('content', CLINIC.name);
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', CLINIC.name + ' — онлайн-запись: услуги, цены и свободные окна.');
}

function renderHero() {
  const hero = $('hero');
  const lines = (CLINIC.title || ['Запись на приём']).map((line) => escapeHtml(line)).join('<br>');
  hero.classList.toggle('hero--plain', !CLINIC.heroPhoto);
  hero.innerHTML =
    (CLINIC.heroPhoto
      ? '<img src="' + escapeHtml(CLINIC.heroPhoto) + '" width="440" height="440" alt="' +
        escapeHtml(CLINIC.heroAlt || '') + '" fetchpriority="high">'
      : '') +
    '<div class="hero__shade"></div>' +
    '<div class="hero__in">' +
      '<p class="status" id="status" data-open="true"><span class="status__dot" aria-hidden="true"></span>' +
        '<span id="status-text">' + escapeHtml(CLINIC.hours.label || 'Режим работы') + '</span></p>' +
      '<h1>' + lines + '</h1>' +
      (CLINIC.heroMeta ? '<p class="hero__meta">' + escapeHtml(CLINIC.heroMeta) + '</p>' : '') +
      '<div class="hero__acts">' +
        '<button class="btn btn--primary" id="cta-book" type="button">' + escapeHtml(CLINIC.ctaBook) + '</button>' +
        (CLINIC.modes.home
          ? '<button class="btn btn--ghost" id="cta-home" type="button">' + escapeHtml(CLINIC.home.cta) + '</button>'
          : '') +
      '</div>' +
    '</div>';
}

function renderHow() {
  $('how').innerHTML = (CLINIC.how || []).map((item) =>
    '<li><b>' + escapeHtml(item.t) + '</b><span>' + escapeHtml(item.s) + '</span></li>').join('');
}

function renderClinic() {
  const rows = [];
  if (CLINIC.address) {
    rows.push(['Адрес', escapeHtml(CLINIC.address) +
      (CLINIC.addressNote ? '<br><span class="muted">' + escapeHtml(CLINIC.addressNote) + '</span>' : '')]);
  }
  if (CLINIC.branch) {
    rows.push([CLINIC.branch.label || 'Филиал',
      escapeHtml(CLINIC.branch.text) +
      (CLINIC.branch.note
        ? '<br><span class="muted">' +
          (CLINIC.branch.href
            ? '<a href="' + escapeHtml(CLINIC.branch.href) + '">' + escapeHtml(CLINIC.branch.note) + '</a>'
            : escapeHtml(CLINIC.branch.note)) + '</span>'
        : '')]);
  }
  if (CLINIC.phone) {
    rows.push(['Телефон', '<a href="' + escapeHtml(CLINIC.phoneHref || ('tel:' + CLINIC.phone)) + '">' +
      escapeHtml(CLINIC.phone) + '</a>']);
  }
  rows.push(['Часы', escapeHtml(CLINIC.hours.label || '')]);

  $('clinic-panel').innerHTML = rows.map((row) =>
    '<div class="panel__row"><span class="panel__label">' + escapeHtml(row[0]) + '</span><span>' +
    row[1] + '</span></div>').join('');

  const actions = [];
  if (CLINIC.phone) {
    actions.push('<a class="btn btn--primary btn--wide" href="' +
      escapeHtml(CLINIC.phoneHref || ('tel:' + CLINIC.phone)) + '">Позвонить</a>');
  }
  for (const link of CLINIC.links || []) {
    actions.push('<a class="btn btn--ghost btn--wide" href="' + escapeHtml(link.href) +
      '" target="_blank" rel="noopener">' + escapeHtml(link.label) + '</a>');
  }
  $('clinic-actions').innerHTML = actions.join('');

  $('about-text').innerHTML = (CLINIC.about ? '<p>' + escapeHtml(CLINIC.about) + '</p>' : '') +
    '<p>Демо-версия: заявки сохраняются в браузере. Приёмник заявок включается через CONFIG.endpoint ' +
    'или ?endpoint=https://… — тогда заявка уходит в кабинет администратора.</p>';
}

function renderShell() {
  renderBrand();
  renderHero();
  renderHow();
  renderClinic();
}

/* ─────────── старт ─────────── */
(function init() {
  const profile = loadProfile();
  if (profile.owner) state.form.owner = profile.owner;
  if (profile.phone) state.form.phone = profile.phone;
  if (!LABELS.animals.some((item) => item.id === state.form.animal)) {
    state.form.animal = LABELS.animals[0].id;
  }

  renderShell();
  setStatus();
  renderCats();

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
  });
  $('brand-home').addEventListener('click', (event) => {
    event.preventDefault();
    showTab('home');
  });
  $('cta-book').addEventListener('click', () => openBooking('all', 'clinic'));
  const ctaHome = $('cta-home');
  if (ctaHome) ctaHome.addEventListener('click', () => openBooking('all', 'home'));
  $('mine-new').addEventListener('click', () => openBooking('all', 'clinic'));
  $('install-btn').addEventListener('click', installApp);
  $('install-top').addEventListener('click', installApp);

  document.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', closeSheet);
  });

  updateInstall();

  $('mode-note').textContent = CONFIG.endpoint
    ? 'Заявки уходят в кабинет администратора клиники.'
    : 'Демо-версия: заявки хранятся в браузере.';

  if (!EMBED && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* не критично */ });
  }

  // Кабинет администратора и приложение открыты с одного адреса — общее хранилище.
  window.addEventListener('storage', (event) => {
    if (event.key === STORE && state.tab === 'mine') renderMine();
  });

  // Прямые ссылки для QR и 2ГИС: ?start=book — сразу запись, ?tab=clinic — контакты.
  const tabParam = params.get('tab');
  if (tabParam === 'home' || tabParam === 'mine' || tabParam === 'clinic') {
    showTab(tabParam);
  }
  if (params.get('start') === 'book') {
    openBooking(params.get('cat') || 'all', 'clinic');
  }
  if (params.get('start') === 'home') {
    openBooking('all', 'home');
  }

  /* ─── встроенный режим: высота, шаги и команды лендинга ─── */
  if (EMBED) {
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent || event.origin !== location.origin) return;
      const message = event.data || {};
      if (message.type === 'airo:open') openBooking(message.cat || 'all', 'clinic');
      if (message.type === 'airo:mine') showTab('mine');
      if (message.type === 'airo:sync') embedState();
    });
    if ('ResizeObserver' in window) {
      new ResizeObserver(embedMeasure).observe(document.body);
    }
    window.addEventListener('resize', embedMeasure);
    window.addEventListener('load', embedMeasure);
    document.addEventListener('load', embedMeasure, true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(embedMeasure);
    embedState();
  }
})();
