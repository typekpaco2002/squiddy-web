/* SC tweaks — Squiddy 4.0 landing. No network, no storage, no inline anything. */
(function () {
  'use strict';

  var SCALE_TIERS = { 4: { lt: 420, mo: 140 }, 5: { lt: 480, mo: 160 }, 6: { lt: 545, mo: 182 }, 7: { lt: 610, mo: 204 }, 8: { lt: 670, mo: 225 }, 9: { lt: 730, mo: 247 }, 10: { lt: 790, mo: 269 } };
  var ENTERPRISE_FROM = 11;

  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- promo video overlay ---------- */
  (function promo() {
    var video = $('#promo-video');
    var overlay = $('#promo-overlay');
    if (!video || !overlay) return;
    var show = function () { overlay.hidden = false; };
    var hide = function () { overlay.hidden = true; };
    overlay.addEventListener('click', function () {
      hide();
      var p;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && typeof p.then === 'function') {
        p.catch(function () { show(); });
      }
    });
    video.addEventListener('play', hide);
    video.addEventListener('playing', hide);
    video.addEventListener('ended', function () { video.currentTime = 0; show(); });
    video.addEventListener('error', show);
  })();

  /* ---------- showcase: containers, orbit, telemetry ---------- */
  (function showcase() {
    var orbit = $('.orbit');
    var cards = $$('[data-container]');
    var telemetryText = $('#telemetry .telemetry__text');
    if (!orbit || !cards.length) return;

    /* the system never stops for a tap or hover: it only rests off screen or under reduced motion */
    var offscreen = false;
    var outOfView = false;
    var setPaused = function () {
      orbit.setAttribute('data-paused', (offscreen || reduceMotion.matches) ? 'true' : 'false');
    };

    var activate = function (card) {
      cards.forEach(function (c) {
        var on = c === card;
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
        var status = c.querySelector('.ccard__status');
        if (status) status.textContent = on ? 'ACTIVE' : 'ISOLATED';
      });
      orbit.setAttribute('data-active', card.dataset.container || '1');
      if (telemetryText) {
        var d = card.dataset;
        telemetryText.textContent = [
          'Container 0' + d.container, d.model, d.city, d.proxy, d.tz, d.carrier
        ].filter(Boolean).join(' · ');
      }
    };

    cards.forEach(function (card) {
      card.addEventListener('click', function () { activate(card); });
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        outOfView = !entries[0].isIntersecting;
        offscreen = outOfView || document.hidden;
        setPaused();
      }, { rootMargin: '80px 0px' });
      io.observe(orbit);
    }
    if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', setPaused);
    setPaused();

    /* the orbit never runs while the tab is hidden */
    document.addEventListener('visibilitychange', function () {
      offscreen = document.hidden || outOfView;
      setPaused();
    });
  })();

  /* ---------- pricing: billing toggle + scale slider ---------- */
  (function pricing() {
    var plans = $('#plans');
    var toggles = $$('[data-billing]', $('#billing-toggle'));
    var range = $('#scale-range');
    var count = $('#scale-count');
    var price = $('#scale-price');
    var period = $('#scale-period');
    var per = $('#scale-per');
    var cta = $('#scale-cta');
    var rangeWrap = range ? range.closest('.range') : null;
    if (!plans) return;

    var billing = plans.getAttribute('data-billing') === 'monthly' ? 'monthly' : 'lifetime';

    var renderScale = function () {
      if (!range) return;
      var n = parseInt(range.value, 10);
      if (rangeWrap) rangeWrap.setAttribute('data-n', String(n));
      if (n >= ENTERPRISE_FROM || !SCALE_TIERS[n]) {
        if (count) count.textContent = '11+';
        if (price) price.textContent = 'Custom';
        if (period) period.textContent = 'Enterprise';
        if (per) per.textContent = 'Tailored pricing, onboarding and support';
        if (cta) cta.textContent = 'Talk to @sctweaksinfo ↗';
        range.setAttribute('aria-valuetext', '11 or more iPhones, custom Enterprise pricing');
        return;
      }
      var tier = SCALE_TIERS[n];
      var amount = billing === 'monthly' ? tier.mo : tier.lt;
      if (count) count.textContent = String(n);
      if (price) price.textContent = '$' + amount;
      if (period) period.textContent = billing === 'monthly' ? '/ month' : 'once';
      if (per) per.textContent = '≈ $' + Math.round(amount / n) + ' per iPhone' + (billing === 'monthly' ? ' / month · or $' + tier.lt + ' lifetime' : ' · or $' + tier.mo + ' / mo');
      if (cta) cta.textContent = 'Get ' + n + ' iPhones ↗';
      range.setAttribute('aria-valuetext', n + ' iPhones, $' + amount + (billing === 'monthly' ? ' per month' : ' once'));
    };

    var setBilling = function (mode) {
      billing = mode === 'monthly' ? 'monthly' : 'lifetime';
      plans.setAttribute('data-billing', billing);
      toggles.forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-billing') === billing ? 'true' : 'false');
      });
      renderScale();
    };

    toggles.forEach(function (b) {
      b.addEventListener('click', function () { setBilling(b.getAttribute('data-billing')); });
    });
    if (range) {
      range.addEventListener('input', renderScale);
      range.addEventListener('change', renderScale);
    }
    setBilling(billing);
  })();

  /* ---------- architecture: five walls, one layer at a time ---------- */
  (function walls() {
    var arch = $('#architecture');
    var buttons = $$('.layer__btn', arch);
    if (!arch || !buttons.length) return;
    var capTitle = $('#arch-caption-title');
    var capText = $('#arch-caption-text');
    var row = $('#arch-layers');
    var STEP_MS = 3800;
    var step = 1, inView = false, holdUntil = 0;

    var setStep = function (n, byUser) {
      step = n;
      arch.setAttribute('data-step', String(n));
      buttons.forEach(function (b) {
        var on = b.getAttribute('data-layer') === String(n);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) {
          var t = $('.layer__title', b), x = $('.layer__text', b);
          if (capTitle && t) capTitle.textContent = t.textContent;
          if (capText && x) capText.textContent = x.textContent;
          if (row && row.scrollWidth > row.clientWidth + 2 && (byUser || inView)) {
            var left = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
            if (typeof row.scrollTo === 'function') row.scrollTo({ left: left, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
            else row.scrollLeft = left;
          }
        }
      });
    };

    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        var n = parseInt(b.getAttribute('data-layer'), 10) || 1;
        holdUntil = Date.now() + 9000;
        setStep(n, true);
      });
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { inView = e.isIntersecting; });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.2 });
      io.observe(arch);
    } else {
      inView = true;
    }

    window.setInterval(function () {
      if (!inView || document.hidden || reduceMotion.matches || Date.now() < holdUntil) return;
      setStep(step % buttons.length + 1, false);
    }, STEP_MS);

    setStep(1, false);
  })();

  /* ---------- FAQ: one open at a time ---------- */
  (function faq() {
    var items = $$('details.faq-item');
    if (!items.length) return;
    items.forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (!d.open) return;
        items.forEach(function (o) { if (o !== d && o.open) o.open = false; });
      });
    });
  })();
})();
