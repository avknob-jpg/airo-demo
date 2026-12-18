/* Кабинет администратора — шаблон «Запись».
   Данные клиники (название, адрес, специалисты, услуги, код доступа) приходят
   из ../shared/clinic.js и пресетов. Здесь — работа с заявками: подтверждение,
   перенос (клиент подтверждает сам), расписание.
   Демо: заявки живут в localStorage этого браузера. Рабочая версия получает те же
   заявки с сервера — клиентское приложение уже умеет отправлять их на endpoint. */

const CLINIC = window.Clinic.boot();
const ACCESS_CODE = CLINIC.adminCode;
/* Демо-база одна на приложение клиента и кабинет: оба открываются с одного адреса.
   Ключ у каждого пресета свой, поэтому клиники не смешивают заявки. */
const STORE = Clinic.key('requests');
const AUTH = Clinic.key('admin');

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/* Расписание собирается из конфига: специалист, который ведёт несколько услуг,
   показывается в списке один раз. Ассистент добавляется всегда. */
const DOCTORS = Clinic.doctorsFlat(CLINIC);

const STATUS = {
  new: { label: 'Новая', pill: 'new' },
  confirmed: { label: 'Подтверждена', pill: 'confirmed' },
  proposed: { label: 'Предложен перенос', pill: 'proposed' },
  moved: { label: 'Перенесена', pill: 'moved' },
  rechoose: { label: 'Нужно выбрать время', pill: 'proposed' },
  done: { label: 'Приём был', pill: 'done' },
  declined: { label: 'Отклонена', pill: 'declined' },
};

/* ─────────── утилиты ─────────── */
const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function pad2(n) { return String(n).padStart(2, '0'); }

function iso(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function parseISO(value) {
  const [y, m, d] = String(value).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

function todayISO() { return iso(startOfToday()); }

function fmtLong(date) {
  return WEEKDAYS_LONG[date.getDay()] + ', ' + date.getDate() + ' ' + MONTHS[date.getMonth()];
}

function fmtShort(date) {
  return WEEKDAYS[date.getDay()] + ' ' + date.getDate() + ' ' + MONTHS_SHORT[date.getMonth()];
}

function fmtShortISO(value) { return fmtShort(parseISO(value)); }

function fmtStamp(ts) {
  const d = new Date(ts);
  return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()] + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function resolveDoctor(text) {
  const raw = String(text || '').toLowerCase();
  if (raw.indexOf('ассистент') !== -1) return DOCTORS[DOCTORS.length - 1];
  return DOCTORS.find((doc) => doc.name && raw.indexOf(doc.name.toLowerCase()) === 0) ||
    DOCTORS.find((doc) => doc.name && raw.indexOf(doc.name.toLowerCase()) !== -1) ||
    DOCTORS[DOCTORS.length - 1];
}

function baseSlots(doctor, date) {
  return Clinic.baseSlots(CLINIC, doctor, date, 'clinic');
}

/* Занятость «чужого» расписания — стабильная для пары специалист + дата + время
   и такая же, как в приложении клиента, чтобы демо не путало.
   В рабочей версии на этом месте стоит серверное расписание. */
function demoBusy(doctor, date, time, mode) {
  return Clinic.demoBusy(doctor ? doctor.name : 'assist', iso(date), time, mode || 'clinic');
}

/* ─────────── данные ─────────── */
/* Демо-заявки собираются из прайса клиники: у каждой своё время и статус,
   чтобы в кабинете сразу были видны все состояния. Услуги и цены — из конфига,
   клиенты — демонстрационные. */
function seedRequests() {
  const now = Date.now();
  const day = (offset) => iso(addDays(startOfToday(), offset));
  const hoursAgo = (h) => now - h * 3600 * 1000;
  const people = CLINIC.demoPeople;
  const visits = Clinic.flatten(CLINIC.catalog);
  const home = CLINIC.modes.home ? Clinic.flatten(CLINIC.homeCatalog) : [];
  const suffixes = ['4K7Q2P', '8M2R5T', '6M9A5U', '2Q8D1B', '9L3F7N', '3N6V2H', '5T1C8K', '7H3W9S', '1K8D4M'];
  const fallback = { name: 'Приём', price: CLINIC.home.price, medic: '' };
  const service = (list, index) => list[index % Math.max(list.length, 1)] || fallback;

  const doctorOf = (item, index) => {
    const list = (CLINIC.doctors && CLINIC.doctors[item.medic]) || [];
    const doctors = list.length ? list : [CLINIC.assistant].filter(Boolean);
    const doc = doctors[index % Math.max(doctors.length, 1)] || { name: 'Ассистент клиники', role: 'ассистент' };
    if (String(doc.name).indexOf('Без выбора') !== -1) return 'ассистент клиники';
    return doc.name + (doc.role ? ' · ' + doc.role : '');
  };

  const history = (list) => list.map(([hours, text]) => ({ at: hoursAgo(hours), text }));

  const records = [];
  const add = (index, item, patch) => {
    const who = people[index % people.length];
    records.push({
      id: CLINIC.idPrefix + '-' + suffixes[index % suffixes.length],
      service: item.name,
      price: item.price,
      doctor: doctorOf(item, index),
      animal: who.animal,
      pet: who.pet,
      owner: who.owner,
      phone: who.phone,
      comment: who.comment,
      ...patch,
    });
  };

  add(0, service(visits, 0), {
    dateISO: day(0), time: '16:00', status: 'new',
    createdAt: hoursAgo(5), updatedAt: hoursAgo(5),
    history: history([[5, 'Заявка пришла из приложения клиента']]),
  });

  add(1, service(visits, 2), {
    dateISO: day(0), time: '12:00', status: 'new',
    createdAt: hoursAgo(2), updatedAt: hoursAgo(2),
    history: history([[2, 'Заявка пришла из приложения клиента']]),
  });

  add(2, service(visits, 4), {
    dateISO: day(2), time: '10:00', status: 'confirmed',
    push: 'Клиенту уйдёт подтверждение: ' + fmtShortISO(day(2)) + ', 10:00',
    createdAt: hoursAgo(26), updatedAt: hoursAgo(8),
    history: history([[26, 'Заявка пришла из приложения клиента'], [8, 'Подтверждено администратором']]),
  });

  add(3, service(visits, 6), {
    dateISO: day(0), time: '09:30', status: 'done',
    createdAt: hoursAgo(30), updatedAt: hoursAgo(7),
    history: history([[30, 'Заявка пришла из приложения клиента'], [26, 'Подтверждено администратором'], [7, 'Приём прошёл']]),
  });

  add(4, service(visits, 8), {
    dateISO: day(4), time: '15:00', status: 'moved',
    push: 'Перенос подтверждён клиентом: ' + fmtShortISO(day(4)) + ', 15:00',
    createdAt: hoursAgo(50), updatedAt: hoursAgo(10),
    history: history([
      [50, 'Заявка пришла из приложения клиента'],
      [11, 'Предложен перенос: было ' + fmtShortISO(day(3)) + ', 12:30 → ' + fmtShortISO(day(4)) + ', 15:00'],
      [10, 'Клиент подтвердил перенос'],
    ]),
  });

  add(5, service(visits, 5), {
    dateISO: day(3), time: '11:00', status: 'proposed', prevStatus: 'confirmed',
    proposal: { dateISO: day(4), time: '09:30', at: hoursAgo(1) },
    push: 'Клиенту отправлено предложение: ' + fmtShortISO(day(4)) + ', 09:30',
    createdAt: hoursAgo(40), updatedAt: hoursAgo(1),
    history: history([
      [40, 'Заявка пришла из приложения клиента'],
      [12, 'Подтверждено администратором'],
      [1, 'Предложен перенос: было ' + fmtShortISO(day(3)) + ', 11:00 → ' + fmtShortISO(day(4)) + ', 09:30'],
    ]),
  });

  add(6, service(visits, 3), {
    dateISO: day(2), time: '12:30', status: 'declined',
    createdAt: hoursAgo(20), updatedAt: hoursAgo(16),
    history: history([
      [20, 'Заявка пришла из приложения клиента'],
      [16, 'Отклонено администратором: нужна консультация перед процедурой'],
    ]),
  });

  if (home.length) {
    add(7, service(home, 0), {
      mode: 'home', dateISO: day(0), time: '19:00', address: 'ул. Дуси Ковальчук, 250, кв. 17', status: 'new',
      createdAt: hoursAgo(1), updatedAt: hoursAgo(1),
      history: history([[1, 'Вызов пришёл из приложения клиента']]),
    });
  }

  if (home.length > 1) {
    add(8, service(home, 1), {
      mode: 'home', dateISO: day(1), time: '11:00', address: 'ул. Залесского, 12, кв. 3', status: 'confirmed',
      push: 'Клиенту уйдёт подтверждение: ' + fmtShortISO(day(1)) + ', 11:00 · выезд',
      createdAt: hoursAgo(20), updatedAt: hoursAgo(17),
      history: history([[20, 'Вызов пришёл из приложения клиента'], [17, 'Подтверждено администратором']]),
    });
  }

  return records;
}

function loadRequests() {
  try {
    const raw = localStorage.getItem(STORE);
    const list = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list) && list.length) return list;
  } catch (error) { /* повреждённое хранилище — пересоберём */ }
  const seeded = seedRequests();
  saveRequests(seeded);
  return seeded;
}

function saveRequests(list) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch (error) { /* приватный режим — живём в памяти */ }
}

const params = new URLSearchParams(location.search);

const state = {
  tab: 'requests',
  filter: 'new',
  query: '',
  day: todayISO(),
  requests: loadRequests(),
};

/* ─────────── вход ─────────── */
function isAuthed() {
  try { return sessionStorage.getItem(AUTH) === '1'; } catch (error) { return false; }
}

function setAuthed(on) {
  try {
    if (on) sessionStorage.setItem(AUTH, '1');
    else sessionStorage.removeItem(AUTH);
  } catch (error) { /* ignore */ }
}

function showApp() {
  $('gate').hidden = true;
  $('app').hidden = false;
  $('bar-date').textContent = fmtLong(startOfToday());
  render();
}

function showGate() {
  $('app').hidden = true;
  $('gate').hidden = false;
  $('gate-code').value = '';
  $('gate-err').hidden = true;
  setTimeout(() => $('gate-code').focus(), 30);
}

function gateError(text) {
  const err = $('gate-err');
  err.textContent = text;
  err.hidden = false;
  const card = document.querySelector('.gate__card');
  card.classList.remove('gate__shake');
  void card.offsetWidth;
  card.classList.add('gate__shake');
}

$('gate-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = $('gate-code').value.replace(/\s/g, '');
  if (!code) {
    gateError('Введите код доступа — он у администратора клиники.');
    return;
  }
  if (code !== ACCESS_CODE) {
    gateError('Код не подошёл. Уточните его у клиники или у разработчика.');
    return;
  }
  setAuthed(true);
  showApp();
});

$('btn-logout').addEventListener('click', () => {
  setAuthed(false);
  showGate();
  toast('Вы вышли из кабинета');
});

$('help-logout').addEventListener('click', () => {
  setAuthed(false);
  state.tab = 'requests';
  showGate();
  toast('Вы вышли из кабинета');
});

/* ─────────── тост ─────────── */
let toastTimer = 0;
function toast(text) {
  const box = $('toast');
  box.innerHTML = text;
  box.hidden = false;
  box.style.animation = 'none';
  void box.offsetWidth;
  box.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}

/* ─────────── модель заявок ─────────── */
function activeHolds(record) {
  return record.status === 'new' || record.status === 'confirmed' ||
    record.status === 'proposed' || record.status === 'moved';
}

function occupiedBy(doctorKey, dateISO, time, exceptId) {
  return state.requests.find((r) => r.id !== exceptId &&
    activeHolds(r) &&
    r.time === time &&
    r.dateISO === dateISO &&
    resolveDoctor(r.doctor).key === doctorKey);
}

function slotPassed(date, time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  const slot = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours || 0, minutes || 0);
  return slot.getTime() < Date.now();
}

function freeSlots(doctor, date, exceptId) {
  return baseSlots(doctor, date).filter((time) =>
    !slotPassed(date, time) &&
    !demoBusy(doctor, date, time) &&
    !occupiedBy(doctor.key, iso(date), time, exceptId));
}

function slotOwner(doctor, date, time) {
  return state.requests.find((r) => activeHolds(r) && r.time === time &&
    r.dateISO === iso(date) && resolveDoctor(r.doctor).key === doctor.key);
}

function updateRequest(id, patch, historyText) {
  // Перечитываем хранилище: заявку мог подтвердить клиент в другом окне.
  state.requests = loadRequests();
  const record = state.requests.find((r) => r.id === id);
  if (!record) return false;
  Object.assign(record, patch);
  record.updatedAt = Date.now();
  if (historyText) {
    record.history = record.history || [];
    record.history.push({ at: record.updatedAt, text: historyText });
  }
  saveRequests(state.requests);
  return true;
}

/* ─────────── рендер: сводка и список ─────────── */
function counts() {
  const today = todayISO();
  return {
    new: state.requests.filter((r) => r.status === 'new').length,
    today: state.requests.filter((r) => activeHolds(r) && r.dateISO === today).length,
    all: state.requests.length,
    home: state.requests.filter((r) => r.mode === 'home' && activeHolds(r)).length,
  };
}

/* Свободные окна на сегодня; если день уже прошёл — на завтра, и так это подписано. */
function freeWindows() {
  const windowsFor = (date) => DOCTORS
    .filter((doc) => doc.days.includes(date.getDay()))
    .reduce((sum, doc) => sum + freeSlots(doc, date, null).length, 0);

  const today = startOfToday();
  const todayCount = windowsFor(today);
  if (todayCount > 0) return { n: todayCount, when: 'сегодня' };
  return { n: windowsFor(addDays(today, 1)), when: 'завтра' };
}

function renderStats() {
  const c = counts();
  const free = freeWindows();
  $('stats').innerHTML =
    '<div class="stat stat--warn"><b>' + c.new + '</b><span>' + (c.new === 1 ? 'ждёт решения' : 'ждут решения') + '</span></div>' +
    '<div class="stat"><b>' + c.today + '</b><span>' + plural(c.today, 'приём на сегодня', 'приёма на сегодня', 'приёмов на сегодня') + '</span></div>' +
    '<div class="stat"><b>' + free.n + '</b><span>' + plural(free.n, 'окно свободно ', 'окна свободно ', 'окон свободно ') + free.when + '</span></div>';
}

function renderChips() {
  const c = counts();
  const items = [
    { id: 'new', label: 'Новые', n: c.new },
    { id: 'today', label: 'Сегодня', n: c.today },
  ];
  if (CLINIC.modes.home) items.push({ id: 'home', label: 'Выезды', n: c.home });
  items.push({ id: 'all', label: 'Все', n: c.all });
  $('chips').innerHTML = items.map((item) =>
    '<button class="chip' + (state.filter === item.id ? ' is-on' : '') + '" type="button" data-filter="' +
      item.id + '">' + item.label + ' <span class="chip__n">' + item.n + '</span></button>').join('');
  const badge = $('badge-new');
  badge.textContent = c.new;
  badge.hidden = c.new === 0;
}

function visibleRequests() {
  const today = todayISO();
  const query = state.query.trim().toLowerCase();
  let list = state.requests.slice();

  if (state.filter === 'new') list = list.filter((r) => r.status === 'new');
  if (state.filter === 'today') list = list.filter((r) => activeHolds(r) && r.dateISO === today);
  if (state.filter === 'home') list = list.filter((r) => r.mode === 'home');

  if (query) {
    list = list.filter((r) => [r.pet, r.owner, r.phone, r.id, r.service, r.doctor]
      .join(' ').toLowerCase().indexOf(query) !== -1);
  }

  const weight = { new: 0, proposed: 1, confirmed: 2, moved: 3, rechoose: 3.5, done: 4, declined: 5 };
  return list.sort((a, b) =>
    (weight[a.status] - weight[b.status]) ||
    (a.dateISO + a.time).localeCompare(b.dateISO + b.time));
}

function actionsHTML(record) {
  const call = record.phone
    ? '<a class="req__call" href="tel:' + escapeHtml(record.phone.replace(/[^\d+]/g, '')) + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
      '<path d="M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4 5.2 2 2 0 0 1 6 3Z"></path></svg>' +
      escapeHtml(record.phone) + '</a>'
    : '';

  const primary = [];
  let secondary = '';

  if (record.status === 'new') {
    primary.push('<button class="btn btn--primary btn--sm" type="button" data-act="confirm" data-id="' + record.id + '">Подтвердить</button>');
    primary.push('<button class="btn btn--ghost btn--sm" type="button" data-act="move" data-id="' + record.id + '">Предложить время</button>');
    primary.push(call);
    secondary = '<button class="btn--link" type="button" data-act="rechoose" data-id="' + record.id + '">Попросить выбрать время</button>' +
      '<button class="btn--link" type="button" data-act="decline" data-id="' + record.id + '">Отклонить</button>';
  } else if (record.status === 'proposed') {
    primary.push('<span class="req__wait">Ждём ответа клиента</span>');
    primary.push(call);
    secondary = '<button class="btn--link" type="button" data-act="unpropose" data-id="' + record.id + '">Снять предложение</button>';
  } else if (record.status === 'confirmed' || record.status === 'moved') {
    primary.push('<button class="btn btn--ghost btn--sm" type="button" data-act="move" data-id="' + record.id + '">Предложить время</button>');
    primary.push('<button class="btn btn--ghost btn--sm" type="button" data-act="done" data-id="' + record.id + '">' +
      (record.mode === 'home' ? 'Выезд состоялся' : 'Приём прошёл') + '</button>');
    primary.push(call);
    secondary = '<button class="btn--link" type="button" data-act="rechoose" data-id="' + record.id + '">Попросить выбрать время</button>' +
      '<button class="btn--link" type="button" data-act="decline" data-id="' + record.id + '">Отменить</button>';
  } else {
    primary.push('<button class="btn btn--ghost btn--sm" type="button" data-act="reopen" data-id="' + record.id + '">Вернуть в новые</button>');
    primary.push(call);
  }

  return {
    acts: '<div class="req__acts">' + primary.filter(Boolean).join('') + '</div>',
    secondary,
  };
}

function cardHTML(record) {
  const date = parseISO(record.dateISO);
  const status = STATUS[record.status] || STATUS.new;
  const today = record.dateISO === todayISO();
  const soon = record.dateISO === iso(addDays(startOfToday(), 1));

  const history = (record.history || []).slice(-3).map((item) =>
    '<li>' + fmtStamp(item.at) + ' — ' + escapeHtml(item.text) + '</li>').join('');

  const more =
    '<div class="req__more" hidden>' +
      '<p><b>Телефон</b><a href="' + escapeHtml(record.phone.replace(/[^\d+]/g, '')) + '">' + escapeHtml(record.phone) + '</a></p>' +
      '<p><b>Номер</b>' + escapeHtml(record.id) + '</p>' +
      (record.comment ? '<p><b>Комментарий</b>' + escapeHtml(record.comment) + '</p>' : '') +
      (history ? '<ul class="req__history">' + history + '</ul>' : '') +
    '</div>';

  const acts = actionsHTML(record);

  return '<article class="req req--' + record.status + '" data-card="' + record.id + '">' +
    '<div class="req__time">' +
      '<b>' + escapeHtml(record.time) + '</b>' +
      '<span>' + fmtShort(date) + '</span>' +
      (today || soon ? '<em>' + (today ? 'сегодня' : 'завтра') + '</em>' : '') +
    '</div>' +
    '<div class="req__body">' +
      '<div class="req__top">' +
        '<span class="pill pill--' + status.pill + '">' + status.label + '</span>' +
        '<span class="req__num">' + escapeHtml(record.id) + (record.mode === 'home' ? ' · выезд' : '') + '</span>' +
      '</div>' +
      '<h3>' + escapeHtml(record.pet) + ' · ' + escapeHtml(record.owner) + '</h3>' +
      '<p class="req__svc">' + escapeHtml(record.service) + ' · ' + escapeHtml(record.price) + '</p>' +
      '<p class="req__doc">' + escapeHtml(record.doctor) + '</p>' +
      (record.mode === 'home' && record.address
        ? '<p class="req__addr">Выезд: ' + escapeHtml(record.address) + '</p>'
        : '') +
      (record.status === 'proposed' && record.proposal
        ? '<p class="req__propose">Предложено: ' + fmtShortISO(record.proposal.dateISO) + ', ' +
          escapeHtml(record.proposal.time) + ' · ждём ответа клиента</p>'
        : '') +
      (record.push ? '<p class="req__push">' + escapeHtml(record.push) + '</p>' : '') +
      acts.acts +
      '<div class="req__foot">' +
        '<button class="btn btn--link" type="button" data-act="more" data-id="' + record.id + '">Подробнее</button>' +
        acts.secondary +
      '</div>' +
      more +
    '</div>' +
  '</article>';
}

function renderList() {
  const list = visibleRequests();
  const box = $('list');

  if (!list.length) {
    const hint = state.query
      ? 'По запросу «' + escapeHtml(state.query) + '» ничего нет. Проверьте телефон или ' + CLINIC.fields.pet.label.toLowerCase() + '.'
      : state.filter === 'new'
        ? 'Все новые заявки разобраны. Ниже — то, что уже в работе.'
        : 'На этот день заявок нет.';
    box.innerHTML = '<div class="empty"><b>' +
      (state.filter === 'new' && !state.query ? 'Новых заявок нет' : 'Ничего не нашлось') +
      '</b>' + hint +
      (state.filter !== 'all' ? '<div style="margin-top:14px"><button class="btn btn--ghost btn--sm" type="button" data-filter="all">Показать все заявки</button></div>' : '') +
      '</div>';
    return;
  }

  box.innerHTML = list.map(cardHTML).join('');
}

/* ─────────── расписание ─────────── */
function renderDays() {
  const strip = $('days');
  const days = Array.from({ length: 7 }, (_, i) => addDays(startOfToday(), i));
  strip.innerHTML = days.map((date) => {
    const key = iso(date);
    const n = state.requests.filter((r) => activeHolds(r) && r.dateISO === key).length;
    return '<button class="day' + (key === state.day ? ' is-on' : '') +
      (key === todayISO() ? ' is-today' : '') + '" type="button" data-day="' + key + '">' +
      '<span>' + WEEKDAYS[date.getDay()] + '</span>' +
      '<b>' + date.getDate() + '</b>' +
      '<i>' + (n ? n + ' ' + plural(n, 'приём', 'приёма', 'приёмов') : '—') + '</i>' +
      '</button>';
  }).join('');
}

function renderSchedule() {
  renderDays();
  const date = parseISO(state.day);
  const weekday = date.getDay();
  const cards = [];

  for (const doctor of DOCTORS) {
    const works = doctor.days.includes(weekday);
    const booked = state.requests
      .filter((r) => activeHolds(r) && r.dateISO === iso(date) && resolveDoctor(r.doctor).key === doctor.key)
      .map((r) => r.time);
    const slots = Array.from(new Set(baseSlots(doctor, date).concat(booked))).sort();
    const chips = slots.map((time) => {
      const owner = slotOwner(doctor, date, time);
      if (owner) {
        return '<span class="slot slot--busy" title="' + escapeHtml(owner.service) + '">' + time +
          ' <small>' + escapeHtml(owner.pet) + ' · ' + escapeHtml(owner.owner.split(' ')[0]) + '</small></span>';
      }
      if (!works || demoBusy(doctor, date, time)) {
        return '<span class="slot slot--busy">' + time + '</span>';
      }
      return '<span class="slot">' + time + '</span>';
    }).join('');

    const busyCount = slots.filter((time) => slotOwner(doctor, date, time)).length;

    cards.push('<section class="doc-card' + (works ? '' : ' doc-card--off') + '">' +
      '<div class="doc-card__head">' +
        '<h3>' + escapeHtml(doctor.name) + '</h3>' +
        '<span>' + escapeHtml(doctor.role) + '</span>' +
        '<em>' + (works ? busyCount + ' из ' + slots.length + ' занято' : 'не принимает') + '</em>' +
      '</div>' +
      '<div class="slots">' + chips + '</div>' +
    '</section>');
  }

  // Выезды на дом не привязаны к окну приёма: показываем их отдельным блоком,
  // чтобы администратор видел, кого и когда врач ждёт вне клиники.
  const trips = state.requests
    .filter((r) => activeHolds(r) && r.mode === 'home' && r.dateISO === iso(date))
    .sort((a, b) => a.time.localeCompare(b.time));
  if (CLINIC.modes.home && trips.length) {
    cards.push('<section class="doc-card doc-card--home">' +
      '<div class="doc-card__head">' +
        '<h3>Выезды на дом</h3>' +
        '<span>специалист едет к клиенту</span>' +
        '<em>' + trips.length + ' ' + plural(trips.length, 'выезд', 'выезда', 'выездов') + '</em>' +
      '</div>' +
      '<div class="trips">' + trips.map((r) =>
        '<p class="trip"><b>' + escapeHtml(r.time) + '</b><span>' + escapeHtml(r.pet) + ' · ' + escapeHtml(r.owner) +
        '<small>' + escapeHtml(r.address) + ' · ' + escapeHtml(resolveDoctor(r.doctor).name) + '</small></span></p>'
      ).join('') + '</div>' +
    '</section>');
  }

  $('grid').innerHTML = cards.join('');
}

/* ─────────── лист переноса ─────────── */
const sheet = {
  id: null,
  doctor: null,
  day: null,
  time: null,
};

function sheetDays(doctor) {
  const days = [];
  for (let offset = 0; offset < 21 && days.length < 10; offset += 1) {
    const date = addDays(startOfToday(), offset);
    if (!doctor.days.includes(date.getDay())) continue;
    days.push(date);
  }
  return days;
}

// Выезд — круглосуточно, поэтому подсказываем не окна приёма, а окна выезда.
function sheetDaysFor(record) {
  if (record.mode === 'home') {
    return Array.from({ length: 10 }, (_, offset) => addDays(startOfToday(), offset));
  }
  return sheetDays(resolveDoctor(record.doctor));
}

const HOME_SLOTS = CLINIC.slots.home;

function freeHomeSlots(doctor, date, exceptId) {
  return HOME_SLOTS.filter((time) =>
    !slotPassed(date, time) &&
    !demoBusy(doctor, date, time, 'home') &&
    !occupiedBy(doctor.key, iso(date), time, exceptId));
}

function renderSheetBody() {
  const record = state.requests.find((r) => r.id === sheet.id);
  if (!record) return;

  const doctor = sheet.doctor;
  const isHome = record.mode === 'home';
  const days = sheetDaysFor(record);
  const slotsForSheet = (date) => isHome
    ? freeHomeSlots(doctor, date, record.id)
    : freeSlots(doctor, date, record.id);
  const slots = sheet.day ? slotsForSheet(parseISO(sheet.day)) : [];

  const daysHTML = days.map((date) => {
    const key = iso(date);
    const count = slotsForSheet(date).length;
    return '<button class="day' + (key === sheet.day ? ' is-on' : '') + '" type="button" data-slot-day="' + key + '">' +
      '<span>' + WEEKDAYS[date.getDay()] + '</span>' +
      '<b>' + date.getDate() + '</b>' +
      '<i>' + (count ? count + ' окн.' : 'занято') + '</i></button>';
  }).join('');

  const slotsHTML = slots.length
    ? slots.map((time) => '<button class="slotbtn' + (time === sheet.time ? ' is-on' : '') +
        '" type="button" data-slot-time="' + time + '">' + time + '</button>').join('')
    : '<p class="sheet__none">На этот день свободных окон нет — выберите другой.</p>';

  $('sheet-body').innerHTML =
    '<p class="sheet__who"><b>' + escapeHtml(record.pet) + '</b> · ' + escapeHtml(record.owner) + ', ' +
      escapeHtml(record.phone) + '</p>' +
    '<p class="sheet__now">Сейчас: ' + fmtShortISO(record.dateISO) + ', ' + escapeHtml(record.time) + ' · ' +
      escapeHtml(record.service) + (isHome && record.address ? ' · ' + escapeHtml(record.address) : '') + '</p>' +
    '<span class="sheet__label">' + (isHome ? 'День выезда' : 'День у специалиста') + '</span>' +
    '<div class="sheet__days">' + daysHTML + '</div>' +
    '<span class="sheet__label">' + (isHome ? 'Свободные окна выезда' : 'Свободные окна') + '</span>' +
    '<div class="sheet__slots">' + slotsHTML + '</div>' +
    '<p class="sheet__hint">Новое время уйдёт клиенту как предложение: он увидит его в «Моих записях» и ' +
      'подтвердит. Пока ответа нет, действует прежнее время — заявка его не освобождает.' +
      (isHome ? ' Выезд круглосуточный — окна есть и ночью.' : '') + '</p>';

  const save = $('sheet-save');
  const changed = Boolean(sheet.day && sheet.time) &&
    !(sheet.day === record.dateISO && sheet.time === record.time);
  save.disabled = !changed;
  save.textContent = !sheet.time
    ? 'Выберите свободное окно'
    : changed
      ? 'Предложить ' + fmtShortISO(sheet.day) + ', ' + sheet.time
      : 'Выберите другое время';
}

function openSheet(id) {
  const record = state.requests.find((r) => r.id === id);
  if (!record) return;

  sheet.id = id;
  sheet.doctor = resolveDoctor(record.doctor);

  const days = sheetDaysFor(record);
  const preferred = days.find((date) => iso(date) === record.dateISO);
  sheet.day = preferred ? iso(preferred) : (days[0] ? iso(days[0]) : null);
  sheet.time = null;

  renderSheetBody();
  $('sheet').hidden = false;
  document.body.style.overflow = 'hidden';
  $('sheet-save').focus({ preventScroll: true });
}

function closeSheet() {
  $('sheet').hidden = true;
  document.body.style.overflow = '';
  sheet.id = null;
}

$('sheet').addEventListener('click', (event) => {
  if (event.target.closest('[data-sheet-close]')) {
    closeSheet();
    return;
  }

  const dayBtn = event.target.closest('[data-slot-day]');
  if (dayBtn) {
    sheet.day = dayBtn.dataset.slotDay;
    sheet.time = null;
    renderSheetBody();
    return;
  }

  const timeBtn = event.target.closest('[data-slot-time]');
  if (timeBtn) {
    sheet.time = timeBtn.dataset.slotTime;
    renderSheetBody();
  }
});

$('sheet-save').addEventListener('click', () => {
  const record = state.requests.find((r) => r.id === sheet.id);
  if (!record || !sheet.day || !sheet.time) return;
  if (sheet.day === record.dateISO && sheet.time === record.time) return;

  const was = fmtShortISO(record.dateISO) + ', ' + record.time;
  const now = fmtShortISO(sheet.day) + ', ' + sheet.time;
  updateRequest(record.id, {
    status: 'proposed',
    proposal: { dateISO: sheet.day, time: sheet.time, at: Date.now() },
    prevStatus: record.status === 'proposed' ? record.prevStatus : record.status,
    push: 'Клиенту уйдёт предложение: ' + now,
  }, 'Предложен перенос: было ' + was + ' → ' + now);

  closeSheet();
  render();
  toast('Предложено: ' + now + '. Время изменится, когда клиент подтвердит.');
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('sheet').hidden) closeSheet();
});

/* ─────────── обработчики списка ─────────── */
$('list').addEventListener('click', (event) => {
  const filterBtn = event.target.closest('[data-filter]');
  if (filterBtn) {
    state.filter = filterBtn.dataset.filter;
    render();
    return;
  }

  const btn = event.target.closest('[data-act]');
  if (!btn) return;

  const id = btn.dataset.id;
  const record = state.requests.find((r) => r.id === id);
  if (!record) return;
  const when = fmtShortISO(record.dateISO) + ', ' + record.time;

  if (btn.dataset.act === 'more') {
    const more = btn.closest('.req').querySelector('.req__more');
    more.hidden = !more.hidden;
    btn.textContent = more.hidden ? 'Подробнее' : 'Свернуть';
    return;
  }

  if (btn.dataset.act === 'confirm') {
    updateRequest(id, {
      status: 'confirmed',
      push: 'Клиенту уйдёт подтверждение: ' + when,
    }, 'Подтверждено администратором');
    render();
    toast('Подтверждено: ' + when + '. Клиент увидит статус.');
    return;
  }

  if (btn.dataset.act === 'move') {
    openSheet(id);
    return;
  }

  if (btn.dataset.act === 'rechoose') {
    updateRequest(id, {
      status: 'rechoose',
      proposal: null,
      prevStatus: null,
      push: 'Клиенту нужно выбрать новое время',
    }, 'Администратор попросил выбрать новое время; окно освобождено');
    render();
    toast('Клиент увидит «Нужно выбрать новое время». Прежнее окно освобождено.');
    return;
  }

  if (btn.dataset.act === 'unpropose') {
    updateRequest(id, {
      status: record.prevStatus || 'new',
      proposal: null,
      prevStatus: null,
      push: '',
    }, 'Предложение переноса снято');
    render();
    toast('Предложение снято — действует прежнее время.');
    return;
  }

  if (btn.dataset.act === 'done') {
    updateRequest(id, { status: 'done' }, 'Выезд состоялся');
    render();
    toast(record.mode === 'home' ? 'Выезд отмечен — карточка ушла в историю.' : 'Приём отмечен — карточка ушла в историю.');
    return;
  }

  if (btn.dataset.act === 'decline') {
    updateRequest(id, { status: 'declined', push: '' }, 'Отклонено администратором');
    render();
    toast('Заявка отклонена. Вернуть можно кнопкой «Вернуть в новые».');
    return;
  }

  if (btn.dataset.act === 'reopen') {
    updateRequest(id, { status: 'new', push: '' }, 'Возвращено в новые');
    render();
    toast('Заявка снова в новых.');
  }
});

$('chips').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-filter]');
  if (!btn) return;
  state.filter = btn.dataset.filter;
  render();
});

$('search').addEventListener('input', (event) => {
  state.query = event.target.value;
  renderList();
});

$('days').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-day]');
  if (!btn) return;
  state.day = btn.dataset.day;
  renderSchedule();
});

[...document.querySelectorAll('.tabs__b')].forEach((tab) => {
  tab.addEventListener('click', () => {
    state.tab = tab.dataset.tab;
    render();
  });
});

function renderTabs() {
  [...document.querySelectorAll('.tabs__b')].forEach((tab) => {
    const on = tab.dataset.tab === state.tab;
    tab.classList.toggle('is-on', on);
    tab.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('view-requests').hidden = state.tab !== 'requests';
  $('view-schedule').hidden = state.tab !== 'schedule';
  $('view-help').hidden = state.tab !== 'help';
}

function render() {
  renderTabs();
  if (state.tab === 'requests') {
    renderStats();
    renderChips();
    renderList();
  }
  if (state.tab === 'schedule') renderSchedule();
  state.requests.forEach((record) => knownStatus.set(record.id, record.status));
}

/* ─────────── старт ─────────── */
const knownStatus = new Map();

window.addEventListener('storage', (event) => {
  if (event.key !== STORE) return;
  const before = new Map(knownStatus);
  state.requests = loadRequests();
  const agreed = state.requests.find((r) => before.get(r.id) === 'proposed' && r.status === 'moved');
  render();
  if (agreed) toast('Клиент подтвердил перенос: ' + fmtShortISO(agreed.dateISO) + ', ' + agreed.time);
});

/* ─────────── бренд и тексты из конфига ─────────── */
function applyClinicShell() {
  document.title = 'Кабинет клиники — ' + CLINIC.name;
  const gate = document.querySelector('.gate__clinic');
  if (gate) gate.innerHTML = escapeHtml(CLINIC.name) + '<small>' + escapeHtml(CLINIC.tagline) + '</small>';
  document.querySelectorAll('.mark').forEach((el) => {
    el.textContent = CLINIC.letter || CLINIC.name.slice(0, 1);
  });
  const bar = document.querySelector('.bar__name');
  if (bar) {
    const where = CLINIC.address
      ? (CLINIC.city ? CLINIC.city + ', ' : '') + CLINIC.address
      : CLINIC.tagline;
    bar.innerHTML = 'Кабинет клиники<small>' + escapeHtml(where) + '</small>';
  }
  const demo = document.querySelector('.gate__demo');
  if (demo) demo.innerHTML = 'Демо-доступ: код <b>' + escapeHtml(ACCESS_CODE) + '</b>';
  const search = $('search');
  if (search) search.placeholder = CLINIC.fields.pet.label + ', телефон, номер';

  const sources = $('help-sources');
  if (sources) {
    sources.textContent = 'Клиент открывает приложение по ссылке (2ГИС, QR на стойке, мессенджер) ' +
      'и записывается с телефона. Заявка приходит сюда: услуга, специалист, время, ' +
      CLINIC.fields.pet.label.toLowerCase() + ', контакт и комментарий.';
  }

  $('manifest-link').href = '../presets/' + CLINIC.id + '/manifest-admin.webmanifest';
  $('apple-icon').href = '../presets/' + CLINIC.id + '/icons/apple-touch-icon.png';
  $('favicon').href = '../presets/' + CLINIC.id + '/icons/favicon.svg';
}

applyClinicShell();

if (params.get('reset') === '1') {
  try { localStorage.removeItem(STORE); } catch (error) { /* ignore */ }
  state.requests = loadRequests();
}

if (params.get('code') === ACCESS_CODE) setAuthed(true);
if (params.get('gate') === '1') setAuthed(false);

if (isAuthed()) {
  showApp();
  if (params.get('tab') === 'schedule') { state.tab = 'schedule'; render(); }
  if (params.get('reschedule')) {
    const target = params.get('reschedule');
    if (state.requests.some((r) => r.id === target)) openSheet(target);
  }
} else {
  showGate();
}

/* Офлайн-оболочка и установка на телефон администратора. */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
