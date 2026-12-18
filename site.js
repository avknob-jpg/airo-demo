/* «Айро» — интерактив лендинга: меню, появление секций, галерея и встроенная запись.
   Без библиотек. Без JS весь контент и ссылки остаются на месте. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ─── мобильное меню ─── */
  function initMenu() {
    var button = $('#menu-btn');
    var nav = $('#main-nav');
    if (!button || !nav) return;

    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      button.textContent = open ? 'Закрыть' : 'Меню';
      document.body.classList.toggle('nav-open', open);
    }

    button.addEventListener('click', function () {
      setOpen(!nav.classList.contains('is-open'));
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
        button.focus();
      }
    });
    document.addEventListener('click', function (event) {
      if (!nav.classList.contains('is-open')) return;
      if (nav.contains(event.target) || button.contains(event.target)) return;
      setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1159) setOpen(false);
    });
  }

  /* ─── появление частей секций ─── */
  function initReveal() {
    var nodes = $$('[data-reveal]');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window) || reduceMotion.matches) {
      nodes.forEach(function (node) { node.classList.add('is-in'); });
      return;
    }

    /* Задержка внутри одной секции: заголовок → текст → фото/строки. */
    $$('section, .closing').forEach(function (section) {
      var items = $$('[data-reveal]', section);
      items.forEach(function (item, index) {
        item.style.setProperty('--reveal-delay', Math.min(index, 4) * 70 + 'ms');
      });
    });

    document.documentElement.classList.add('reveal-ready');
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });
    nodes.forEach(function (node) { observer.observe(node); });

    /* Страховка: если наблюдатель не сработал, видимое содержимое не остаётся скрытым. */
    window.setTimeout(function () {
      nodes.forEach(function (node) {
        if (node.classList.contains('is-in')) return;
        var rect = node.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) node.classList.add('is-in');
      });
    }, 1400);
    window.setTimeout(function () {
      nodes.forEach(function (node) { node.classList.add('is-in'); });
    }, 5000);
  }

  /* ─── галерея: поднимающийся триптих по прогрессу скролла ─── */
  function initGallery() {
    var gallery = $('#gallery');
    if (!gallery) return;

    function measure() {
      if (reduceMotion.matches) {
        gallery.style.setProperty('--p', '1');
        return;
      }
      var rect = gallery.getBoundingClientRect();
      var total = gallery.offsetHeight - window.innerHeight;
      var progress = total > 0 ? -rect.top / total : 1;
      progress = Math.max(0, Math.min(1, progress));
      gallery.style.setProperty('--p', progress.toFixed(4));
    }

    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        measure();
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', onScroll);
    measure();
  }

  /* ─── встроенная запись: iframe на том же домене ───
     iframe сообщает высоту и шаг. Страница подстраивает высоту, возвращает
     к мастеру при смене шага и открывает «Мои записи» без перехода. */
  function initBookingEmbed() {
    var frame = document.getElementById('booking-frame');
    var panel = document.getElementById('booking-panel');
    var section = document.getElementById('booking');
    if (!frame || !panel || !section) return;

    var origin = window.location.origin;
    var queue = [];
    var loaded = false;
    var seen = false;
    var view = null;
    var step = null;
    var revealTimer = 0;
    var pendingReveal = false;

    function send(message) {
      if (!loaded) { queue.push(message); return; }
      frame.contentWindow.postMessage(message, origin);
    }
    function flush() {
      while (loaded && queue.length) frame.contentWindow.postMessage(queue.shift(), origin);
    }
    function revealPanel(focusFrame) {
      window.clearTimeout(revealTimer);
      revealTimer = 0;
      pendingReveal = false;
      /* offsetTop не зависит от reveal-сдвига translateY, поэтому цель
         прокрутки одинакова и до, и после появления панели — в том числе
         на телефоне, где панель стоит под вводным текстом. */
      var top = 0;
      for (var node = panel; node; node = node.offsetParent) top += node.offsetTop;
      top -= 16;
      window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      if (focusFrame) {
        window.setTimeout(function () {
          try { frame.focus({ preventScroll: true }); } catch (error) {
            try { frame.focus(); } catch (other) { /* без фокуса */ }
          }
        }, 450);
      }
    }
    function scheduleReveal(delay) {
      pendingReveal = true;
      window.clearTimeout(revealTimer);
      revealTimer = window.setTimeout(function () { revealPanel(false); }, delay);
    }
    function frameReady() {
      send({ type: 'airo:sync' });
    }

    frame.addEventListener('load', function () {
      loaded = true;
      flush();
      frameReady();
    });
    try {
      if (frame.contentDocument && frame.contentDocument.readyState === 'complete') {
        loaded = true;
        frameReady();
      }
    } catch (error) { /* до загрузки iframe остаётся очередь */ }

    window.addEventListener('message', function (event) {
      if (event.source !== frame.contentWindow || event.origin !== origin) return;
      var data = event.data || {};
      if (data.source !== 'airo-embed') return;

      if (data.type === 'embed:height') {
        var height = Math.ceil(Number(data.height));
        if (!isFinite(height) || height <= 0) return;
        frame.style.height = Math.max(200, Math.min(9000, height)) + 'px';
        if (pendingReveal) scheduleReveal(90);
        return;
      }

      if (data.type === 'embed:state') {
        var wasSeen = seen;
        var previousView = view;
        var previousStep = step;
        seen = true;
        loaded = true;
        view = data.view;
        step = typeof data.step === 'number' ? data.step : null;
        flush();
        if (wasSeen && (previousView !== view || previousStep !== step)) scheduleReveal(300);
        return;
      }

      if (data.type === 'embed:top') {
        section.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
      }
    });

    document.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var link = event.target.closest ? event.target.closest('a') : null;
      if (!link) return;

      if (link.hasAttribute('data-book-tab')) {
        event.preventDefault();
        send({ type: 'airo:mine' });
        revealPanel(true);
        return;
      }

      if (link.hasAttribute('data-book-cat') || link.hasAttribute('data-book') || link.hash === '#booking') {
        event.preventDefault();
        var cat = link.getAttribute('data-book-cat') || 'all';
        if (cat !== 'all' || view !== 'book' || step === null || step >= 5) {
          send({ type: 'airo:open', cat: cat });
        }
        revealPanel(true);
      }
    });
  }

  function boot() {
    initMenu();
    initReveal();
    initGallery();
    initBookingEmbed();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
