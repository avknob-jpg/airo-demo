/* Ядро шаблона «Запись».
   Один конфиг клиники на всё: тема, бренд, контакты, услуги, специалисты, режим работы.
   Приложение клиента и кабинет администратора читают его и не содержат данных клиники.

   Подключение (первым, до app.js / admin.js):
     <script src="../shared/clinic.js"></script>
     <script src="../shared/presets/akuna.js"></script>
   Пресеты сами дописываются в window.CLINICS, после чего страница вызывает
     const CLINIC = window.Clinic.boot();

   Текущий пресет: ?clinic=<id> → запоминается в браузере → иначе первый в списке.
   Смена пресета меняет тему, тексты, услуги, специалистов и хранилище заявок. */

window.CLINICS = window.CLINICS || [];

(function () {
  const LAST_KEY = 'zapis_last_clinic';

  /* ─────────── значения по умолчанию ───────────
     Новый пресет может не заполнять всё: незаполненное берётся отсюда —
     так шаблон выглядит цельно даже на конфиге из пяти строк. */
  const DEFAULTS = {
    id: 'clinic',
    name: 'Клиника',
    letter: 'К',
    tagline: 'онлайн-запись',
    title: ['Запись на приём', 'без звонка'],
    ctaBook: 'Записаться на приём',
    heroMeta: '',
    heroPhoto: '',
    heroAlt: '',
    idPrefix: 'ЗП',
    city: 'Новосибирск',
    address: '',
    addressNote: '',
    phone: '',
    phoneHref: '',
    links: [],
    hours: { open: 9, close: 21, label: 'ежедневно, 09:00–21:00' },
    timezone: 'Asia/Novosibirsk',
    branch: null,
    modes: { clinic: true, home: false },
    home: {
      cta: 'Вызвать специалиста на дом',
      title: 'Вызов на дом',
      note: 'Специалист приедет по адресу',
      hint: '',
      price: 'по договорённости',
      priceNote: 'Стоимость выезда администратор называет до визита.',
      nightNote: '',
    },
    fields: {
      animalsLabel: 'Кто придёт',
      animalWord: 'Питомец',
      pet: { label: 'Кличка', placeholder: 'Например, Мурка' },
      person: { label: 'Ваше имя', placeholder: 'Как к вам обращаться' },
      comment: { label: 'Комментарий', placeholder: 'Что беспокоит, вес питомца, нужна ли переноска' },
      animals: [
        { id: 'кошка', label: 'Кошка' },
        { id: 'собака', label: 'Собака' },
        { id: 'другое', label: 'Другое' },
      ],
      address: {
        enabled: true,
        streetLabel: 'Улица',
        streetPlaceholder: 'Например, Залесского',
        houseLabel: 'Дом',
        flatLabel: 'Квартира или офис',
      },
    },
    catalog: [],
    homeCatalog: [],
    doctors: {},
    roleSlots: {},
    assistant: { name: 'Ассистент клиники', role: 'примет ассистент' },
    slots: {
      clinic: { default: ['09:00', '10:30', '12:00', '14:00', '16:00', '18:00'], 0: [], 6: [] },
      home: [],
    },
    priceNote: '',
    how: [
      { t: 'Выберите услугу и время', s: 'Свободные окна — сразу в приложении.' },
      { t: 'Оставьте имя и телефон', s: 'Без регистрации, поля заполняются один раз.' },
      { t: 'Клиника подтвердит', s: 'Администратор увидит заявку у себя и напишет вам.' },
    ],
    about: '',
    adminCode: '2026',
    theme: {
      bg: '#f4f6f9',
      surface: '#ffffff',
      ink: '#17222e',
      ink2: '#4a5a6b',
      ink3: '#7b8a9a',
      line: '#e2e7ee',
      line2: '#eef2f7',
      'line-strong': '#cfd8e2',
      accent: '#1f4e79',
      'accent-2': '#2a6496',
      'accent-soft': '#e8f0f7',
      deep: '#14344f',
      warn: '#b4542a',
      'warn-soft': '#f9ede6',
      ok: '#74c69d',
      amber: '#e0a53c',
      'amber-soft': '#fdf3e2',
      'amber-ink': '#8a5a16',
      info: '#2b5f86',
      'info-soft': '#e9f0f6',
      page: '#e6ebf1',
      frame: '#e9eef3',
      topbar: 'rgba(255, 255, 255, 0.92)',
    },
    demoPeople: [
      { pet: 'Мурка', animal: 'кошка', owner: 'Ольга Кузнецова', phone: '+7 913 421-18-90', comment: 'Кошка не ест второй день, днём привезу. Буду одна с переноской.' },
      { pet: 'Тимка', animal: 'кот', owner: 'Ирина Соловьёва', phone: '+7 913 204-33-51', comment: 'Ещё взвесить, если можно.' },
      { pet: 'Багира', animal: 'кошка', owner: 'Дмитрий Панов', phone: '+7 903 118-77-24', comment: '' },
      { pet: 'Лея', animal: 'собака', owner: 'Анна Гриценко', phone: '+7 952 660-41-08', comment: 'Плановое обследование перед вакцинацией.' },
      { pet: 'Плюша', animal: 'кошка', owner: 'Наталья Ерёмина', phone: '+7 913 887-20-35', comment: 'Спокойная, в переноске.' },
      { pet: 'Персик', animal: 'кот', owner: 'Елена Морозова', phone: '+7 913 555-72-10', comment: 'Контроль после лечения.' },
      { pet: 'Бим', animal: 'собака', owner: 'Владимир Кац', phone: '+7 923 400-19-64', comment: 'Кобель 14 кг.' },
      { pet: 'Арчи', animal: 'собака', owner: 'Сергей Ильин', phone: '+7 913 602-44-71', comment: 'Пёс боится клиники, 8 кг.' },
      { pet: 'Белка', animal: 'кошка', owner: 'Марина Гусева', phone: ' +7 952 118-90-36', comment: 'Ревакцинация, переносила спокойно.' },
    ],
  };

  function isPlainObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value);
  }

  /* Вложенные объекты (тема, поля, режим работы) дозаполняются, массивы заменяются целиком:
     пресет не должен смешивать свой прайс с чужим. */
  function merge(base, extra) {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    if (!isPlainObject(extra)) return out;
    for (const key of Object.keys(extra)) {
      const value = extra[key];
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = merge(out[key], value);
      else out[key] = value;
    }
    return out;
  }

  let CLINIC = null;

  /* ─────────── тема ─────────── */
  function applyTheme(clinic) {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(clinic.theme || {})) {
      root.style.setProperty('--' + name, value);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', clinic.theme.deep || clinic.theme.accent || '#14344f');
  }

  /* ─────────── выбор пресета и запуск ─────────── */
  function boot() {
    if (CLINIC) return CLINIC;

    const params = new URLSearchParams(location.search);
    const asked = params.get('clinic') || params.get('c') || '';
    let last = '';
    try { last = localStorage.getItem(LAST_KEY) || ''; } catch (error) { /* приватный режим */ }

    const found = window.CLINICS.find((item) => item.id === asked) ||
      window.CLINICS.find((item) => item.id === last) ||
      window.CLINICS[0] || {};

    if (params.get('clinic') || params.get('c')) {
      try { localStorage.setItem(LAST_KEY, found.id); } catch (error) { /* ignore */ }
    }

    CLINIC = merge(DEFAULTS, found);
    CLINIC.storeKey = CLINIC.storeKey || 'zapis:' + CLINIC.id + ':v1';
    window.CLINIC = CLINIC;
    applyTheme(CLINIC);
    return CLINIC;
  }

  /* ─────────── данные для экранов ─────────── */
  function flatten(groups) {
    const list = [];
    for (const group of groups || []) {
      for (const item of group.items || []) {
        list.push({ ...item, group: group.title, groupId: group.id });
      }
    }
    return list;
  }

  function slug(text) {
    return String(text || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, '-').replace(/^-+|-+$/g, '');
  }

  function doctorsFlat(clinic) {
    const source = clinic || boot();
    const byName = new Map();
    for (const list of Object.values(source.doctors || {})) {
      for (const doc of list || []) {
        if (!doc || !doc.name) continue;
        // «Без выбора» — не человек, а признак «примет ассистент»: отдельной карточкой в
        // расписании он не нужен, для него есть общий ассистент клиники.
        if (String(doc.name).indexOf('Без выбора') !== -1) continue;
        const key = doc.name.toLowerCase();
        const seen = byName.get(key);
        if (!seen) {
          byName.set(key, {
            key: doc.key || slug(doc.name),
            name: doc.name,
            role: doc.role || '',
            photo: doc.photo || '',
            days: (doc.days || []).slice(),
            slots: doc.slots || null,
          });
          continue;
        }
        for (const day of doc.days || []) if (!seen.days.includes(day)) seen.days.push(day);
        if (doc.slots && !seen.slots) seen.slots = doc.slots;
        if (doc.role && seen.role.indexOf(doc.role) === -1) {
          seen.role = seen.role ? seen.role + ', ' + doc.role : doc.role;
        }
        if (doc.photo && !seen.photo) seen.photo = doc.photo;
      }
    }
    const list = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const assistant = source.assistant || {};
    list.push({
      key: 'assist',
      name: assistant.name || 'Ассистент клиники',
      role: assistant.role || 'ассистент',
      days: [0, 1, 2, 3, 4, 5, 6],
      assistant: true,
    });
    return list;
  }

  function iso(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  /* Базовые окна специалиста на дату: у него свои (doctor.slots), иначе — по роли,
     затем — выходные/будни из конфига. */
  function baseSlots(clinic, doctor, date, mode) {
    const source = clinic || boot();
    if (mode === 'home') return (source.slots.home || []).slice();
    if (doctor && doctor.slots && doctor.slots.length) return doctor.slots.slice();
    if (doctor && source.roleSlots && doctor.role) {
      for (const [role, slots] of Object.entries(source.roleSlots)) {
        if (doctor.role.indexOf(role) !== -1) return slots.slice();
      }
    }
    const byWeekday = source.slots.clinic || {};
    const slots = byWeekday[String(date.getDay())];
    if (Array.isArray(slots) && slots.length) return slots.slice();
    return (byWeekday.default || []).slice();
  }

  /* Демонстрационная занятость: одинаковая у приложения и кабинета,
     чтобы «свободно здесь — занято там» не путало на показе.
     В рабочей версии на этом месте серверное расписание. */
  function demoBusy(doctorName, dateISO, time, mode) {
    const text = (mode === 'home' ? 'home:' : '') + (doctorName || 'assist') + '|' + dateISO + '|' + time;
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 1009;
    return hash % 10 < 3;
  }

  /* Открыто/закрыто — по режиму работы из конфига. */
  function status(clinic, now) {
    const source = clinic || boot();
    const date = now || new Date();
    const hours = source.hours || {};
    const clock = new Intl.DateTimeFormat('ru-RU', {
      timeZone: source.timezone || 'Asia/Novosibirsk',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(date);
    const night = hours.open === 0 && hours.close >= 24;
    if (night) return { open: true, text: 'Открыто круглосуточно · ' + clock };
    const hour = Number(clock.slice(0, 2));
    const openNow = hour >= hours.open && hour < hours.close;
    const clockOf = (value) => String(value).padStart(2, '0') + ':00';
    return {
      open: openNow,
      text: openNow
        ? 'Открыто до ' + clockOf(hours.close) + ' · ' + clock
        : 'Сейчас закрыто · откроемся в ' + clockOf(hours.open),
    };
  }

  window.Clinic = {
    boot,
    get current() { return boot(); },
    get presets() { return window.CLINICS; },
    applyTheme,
    flatten,
    doctorsFlat,
    baseSlots,
    demoBusy,
    status,
    iso,
    slug,
    merge,
    // общие ключи хранилища: у каждой клиники своя демо-база
    key(suffix) { return boot().storeKey + ':' + suffix; },
    // манифест под текущий пресет (иконки лежат в presets/<id>/)
    manifestHref(prefix) { return (prefix || '') + 'presets/' + boot().id + '/manifest.webmanifest'; },
  };

  // Если пресеты подключены раньше ядра — можно стартовать сразу.
  if (window.CLINICS.length) boot();
})();
