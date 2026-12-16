/* SC tweaks — Squiddy 4.0 site. Five tabs, one static page. No network, no storage, no inline anything. */
(function () {
  'use strict';

  var SCALE_TIERS = { 4: { lt: 420, mo: 140 }, 5: { lt: 480, mo: 160 }, 6: { lt: 545, mo: 182 }, 7: { lt: 610, mo: 204 }, 8: { lt: 670, mo: 225 }, 9: { lt: 730, mo: 247 }, 10: { lt: 790, mo: 269 } };
  var PLANS = { 1: { lt: 199, mo: 69, regular: null }, 2: { lt: 295, mo: 99, regular: { lt: 398, mo: 138 } }, 3: { lt: 349, mo: 119, regular: { lt: 597, mo: 207 } } };
  var proUnitFor = function (n) { return n >= 10 ? 6 : (n >= 4 ? 8 : (n >= 2 ? 10 : 15)); };
  var ENTERPRISE_FROM = 11;
  var TAB_IDS = ['overview', 'pricing', 'jailbreak', 'app', 'contacts'];
  var HASH_ALIASES = { plans: 'pricing', desktop: 'app', download: 'app', results: 'overview' };

  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- promo video overlay ---------- */
  var promo = (function () {
    var video = $('#promo-video');
    var overlay = $('#promo-overlay');
    if (!video || !overlay) return { reset: function () {} };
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
    /* the big play button comes back when the visitor leaves the tab with the video paused */
    return { reset: function () { if (video.paused) show(); } };
  })();

  /* ---------- tabs: five panels, hash deep links, back/forward ---------- */
  (function tabs() {
    var nav = $('#tabs');
    var links = $$('[data-tab]', nav);
    var panels = {};
    TAB_IDS.forEach(function (id) { panels[id] = document.getElementById(id); });
    if (!nav || !links.length || !panels.overview) return;
    var current = 'overview';

    var pauseVideos = function (root) {
      $$('video', root).forEach(function (v) {
        if (!v.paused && !v.ended) { try { v.pause(); } catch (e) { /* no-op */ } }
      });
    };

    var show = function (id) {
      if (!panels[id] || id === current) return false;
      var from = panels[current];
      pauseVideos(from);
      if (current === 'overview') promo.reset();
      TAB_IDS.forEach(function (key) {
        var on = key === id;
        if (panels[key]) panels[key].setAttribute('data-active', on ? 'true' : 'false');
      });
      links.forEach(function (a) {
        var on = a.getAttribute('data-tab') === id;
        a.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) a.setAttribute('tabindex', '0'); else a.removeAttribute('tabindex');
      });
      nav.setAttribute('data-active', id);
      current = id;
      return true;
    };

    /* a hash is a tab, an alias of a tab, or an element inside one */
    var resolve = function (hash) {
      var id = (hash || '').replace(/^#/, '');
      if (!id) return { tab: 'overview', target: null };
      if (HASH_ALIASES[id]) id = HASH_ALIASES[id];
      if (panels[id]) return { tab: id, target: null };
      var el = null;
      try { el = document.getElementById(id); } catch (e) { el = null; }
      if (!el) return null;
      var panel = el.closest ? el.closest('.tab-panel') : null;
      if (!panel || !panels[panel.id]) return null;
      return { tab: panel.id, target: el };
    };

    var scrollTo = function (top) {
      try { window.scrollTo({ top: top, left: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
      catch (e) { window.scrollTo(0, top); }
    };

    var apply = function (hash, byUser) {
      var r = resolve(hash);
      if (!r) return;
      var switched = show(r.tab);
      if (r.target) {
        var header = $('#site-header');
        var pad = (header ? header.offsetHeight : 0) + 12;
        var top = r.target.getBoundingClientRect().top + window.pageYOffset - pad;
        if (switched) window.scrollTo(0, Math.max(0, top)); else scrollTo(Math.max(0, top));
      } else if (switched || byUser) {
        window.scrollTo(0, 0);
        if (byUser && panels[r.tab] && typeof panels[r.tab].focus === 'function') {
          try { panels[r.tab].focus({ preventScroll: true }); } catch (e) { /* no-op */ }
        }
      }
    };

    /* every in-page link goes through the router, so #pricing from the hero switches the tab instead of jumping */
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      var hash = a.getAttribute('href');
      if (!hash || hash === '#' || !resolve(hash)) return;
      e.preventDefault();
      var r = resolve(hash);
      var clean = r.target ? hash : '#' + r.tab;
      if (window.location.hash !== clean) {
        try { window.history.pushState(null, '', clean); }
        catch (err) { window.location.hash = clean; }
      }
      apply(clean, true);
    });

    window.addEventListener('hashchange', function () { apply(window.location.hash, false); });
    window.addEventListener('popstate', function () { apply(window.location.hash, false); });

    /* keyboard: arrows move between tabs like a native tablist */
    nav.addEventListener('keydown', function (e) {
      var i = links.indexOf(document.activeElement);
      if (i < 0) return;
      var next = null;
      if (e.key === 'ArrowRight') next = links[(i + 1) % links.length];
      else if (e.key === 'ArrowLeft') next = links[(i - 1 + links.length) % links.length];
      else if (e.key === 'Home') next = links[0];
      else if (e.key === 'End') next = links[links.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.click();
    });

    apply(window.location.hash, false);
    links.forEach(function (a) { if (a.getAttribute('aria-selected') !== 'true') a.removeAttribute('tabindex'); });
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

    /* the orbit never runs while the browser tab is hidden */
    document.addEventListener('visibilitychange', function () {
      offscreen = document.hidden || outOfView;
      setPaused();
    });
  })();

  /* ---------- pricing: billing + Pro toggles, fixed cards, scale slider ---------- */
  (function pricing() {
    var section = $('#pricing');
    if (!section) return;
    var billingBtns = $$('[data-billing]', $('#billing-toggle'));
    var proBtns = $$('[data-pro]', $('#pro-toggle'));
    var range = $('#scale-range');
    var count = $('#scale-count');
    var price = $('#scale-price');
    var period = $('#scale-period');
    var per = $('#scale-per');
    var proLine = $('#scale-pro');
    var proMix = $('#scale-pro-picker');
    var proDec = $('#scale-pro-dec');
    var proInc = $('#scale-pro-inc');
    var proCountEl = $('#scale-pro-count');
    var cta = $('#scale-cta');
    var rangeWrap = range ? range.closest('.range') : null;
    var fixed = $$('.plan[data-n]', section).filter(function (p) { return PLANS[p.getAttribute('data-n')]; });

    var billing = section.getAttribute('data-billing') === 'monthly' ? 'monthly' : 'lifetime';
    var pro = section.getAttribute('data-pro') === 'on';
    var lastScaleN = range ? (parseInt(range.value, 10) || 4) : 4;
    var scaleProCount = lastScaleN;
    var monthly = function () { return billing === 'monthly'; };
    var money = function (n) { return '$' + n; };

    var proText = function (n, base, proN) {
      var p = typeof proN === 'number' ? proN : n;
      var unit = proUnitFor(p);
      var add = unit * p;
      var rate = p >= 2 ? ' (' + money(unit) + '/phone)' : '';
      var scope = p < n ? ' on ' + p + ' of ' + n : '';
      if (monthly()) return '+ ' + money(add) + '/mo Pro' + scope + rate + ' · ' + money(base + add) + '/mo total';
      return '+ ' + money(add) + '/mo Squiddy Pro' + scope + rate;
    };

    var renderFixed = function () {
      fixed.forEach(function (card) {
        var n = parseInt(card.getAttribute('data-n'), 10);
        var plan = PLANS[n];
        var base = monthly() ? plan.mo : plan.lt;
        var amount = $('.plan__amount', card);
        var per = $('.plan__period', card);
        var regular = $('.plan__regular', card);
        var alt = $('.plan__alt', card);
        var proEl = $('.plan__pro-text', card);
        var btn = $('.plan__cta', card);
        if (amount) amount.textContent = money(base);
        if (per) per.textContent = monthly() ? '/ month' : 'once';
        if (regular && plan.regular) regular.textContent = money(monthly() ? plan.regular.mo : plan.regular.lt);
        if (alt) alt.textContent = (regular ? '· ' : '') + (monthly() ? 'or ' + money(plan.lt) + ' once, lifetime' : 'or ' + money(plan.mo) + ' / month');
        if (proEl) proEl.textContent = proText(n, base);
        if (btn) btn.textContent = 'Get ' + n + (n === 1 ? ' iPhone' : ' iPhones') + (pro ? ' + Pro' : '') + ' ↗';
      });
    };

    var renderScale = function (fromSlider) {
      if (!range) return;
      var n = parseInt(range.value, 10);
      if (rangeWrap) rangeWrap.setAttribute('data-n', String(n));
      if (n >= ENTERPRISE_FROM || !SCALE_TIERS[n]) {
        if (count) count.textContent = '11+';
        if (price) price.textContent = 'Custom';
        if (period) period.textContent = 'Enterprise';
        if (per) per.textContent = 'Tailored pricing, onboarding and support';
        if (proLine) proLine.textContent = 'Squiddy Pro just $6/mo per iPhone';
        if (proMix) proMix.hidden = true;
        if (cta) { cta.textContent = 'Talk to @sctweaksinfo ↗'; cta.href = 'https://t.me/sctweaksinfo'; }
        range.setAttribute('aria-valuetext', '11 or more iPhones, custom Enterprise pricing');
        return;
      }
      if (fromSlider) {
        if (scaleProCount === lastScaleN || scaleProCount > n) scaleProCount = n;
        scaleProCount = Math.max(1, Math.min(n, scaleProCount));
        lastScaleN = n;
      } else {
        scaleProCount = Math.max(1, Math.min(n, scaleProCount));
      }
      var tier = SCALE_TIERS[n];
      var amount = monthly() ? tier.mo : tier.lt;
      if (count) count.textContent = String(n);
      if (price) price.textContent = money(amount);
      if (period) period.textContent = monthly() ? '/ month' : 'once';
      if (per) per.textContent = '≈ ' + money(Math.round(amount / n)) + ' per iPhone' + (monthly() ? ' / month · or ' + money(tier.lt) + ' lifetime' : ' · or ' + money(tier.mo) + ' / mo');
      if (proLine) proLine.textContent = proText(n, amount, scaleProCount);
      if (proMix) proMix.hidden = false;
      if (proCountEl) proCountEl.textContent = scaleProCount + ' of ' + n;
      if (proDec) proDec.disabled = scaleProCount <= 1;
      if (proInc) proInc.disabled = scaleProCount >= n;
      var proSuffix = pro ? (scaleProCount < n ? ' + ' + scaleProCount + ' Pro' : ' + Pro') : '';
      if (cta) { cta.textContent = 'Get ' + n + ' iPhones' + proSuffix + ' ↗'; cta.href = 'https://t.me/sctweaksbot'; }
      range.setAttribute('aria-valuetext', n + ' iPhones, ' + money(amount) + (monthly() ? ' per month' : ' once') + (pro ? ', plus ' + money(proUnitFor(scaleProCount) * scaleProCount) + ' per month for Pro on ' + scaleProCount + ' phones' : ''));
    };

    var render = function () {
      section.setAttribute('data-billing', billing);
      section.setAttribute('data-pro', pro ? 'on' : 'off');
      billingBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-billing') === billing ? 'true' : 'false'); });
      proBtns.forEach(function (b) { b.setAttribute('aria-pressed', (b.getAttribute('data-pro') === 'on') === pro ? 'true' : 'false'); });
      renderFixed();
      renderScale(false);
    };

    billingBtns.forEach(function (b) {
      b.addEventListener('click', function () { billing = b.getAttribute('data-billing') === 'monthly' ? 'monthly' : 'lifetime'; render(); });
    });
    proBtns.forEach(function (b) {
      b.addEventListener('click', function () { pro = b.getAttribute('data-pro') === 'on'; render(); });
    });
    if (proDec) {
      proDec.addEventListener('click', function () {
        if (scaleProCount > 1) { scaleProCount -= 1; renderScale(false); }
      });
    }
    if (proInc) {
      proInc.addEventListener('click', function () {
        var maxN = range ? Math.min(10, parseInt(range.value, 10) || 4) : 10;
        if (scaleProCount < maxN) { scaleProCount += 1; renderScale(false); }
      });
    }
    if (range) {
      range.addEventListener('input', function () { renderScale(true); });
      range.addEventListener('change', function () { renderScale(true); });
    }
    render();
  })();

  /* ---------- jailbreak: device + iOS picker, verdict, tutorial highlight ---------- */
  (function jailbreak() {
    var picker = $('#jb-picker');
    var verdict = $('#jb-verdict');
    if (!picker || !verdict) return;
    var deviceBtns = $$('[data-device]', picker);
    var iosBtns = $$('[data-ios]', picker);
    var tuts = { palera1n: $('#tut-palera1n'), dopamine: $('#tut-dopamine') };
    var DEVICE_LABEL = { a11: 'iPhone 8 · 8 Plus · X', a12: 'iPhone XS → 14 Pro Max', 'new': 'iPhone 15 · 16' };
    var IOS_LABEL = { 15: 'iOS 15', '16a': 'iOS 16.0 – 16.6.1', '16b': 'iOS 16.7.x', 17: 'iOS 17 or newer' };
    var device = 'a11';
    var ios = '16a';

    var decide = function () {
      if (device === 'new') return 'unsupported';
      if (ios === '15' || ios === '17') return 'unsupported';
      if (device === 'a11') return 'palera1n';
      return ios === '16a' ? 'dopamine' : 'unsupported';
    };

    var render = function () {
      var v = decide();
      deviceBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-device') === device ? 'true' : 'false'); });
      iosBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-ios') === ios ? 'true' : 'false'); });
      verdict.setAttribute('data-verdict', v);
      var summary = DEVICE_LABEL[device] + ' on ' + IOS_LABEL[ios];
      $$('.jb-summary', verdict).forEach(function (s) { s.textContent = summary; });
      Object.keys(tuts).forEach(function (key) {
        if (tuts[key]) tuts[key].setAttribute('data-highlight', key === v ? 'true' : 'false');
      });
    };

    deviceBtns.forEach(function (b) { b.addEventListener('click', function () { device = b.getAttribute('data-device'); render(); }); });
    iosBtns.forEach(function (b) { b.addEventListener('click', function () { ios = b.getAttribute('data-ios'); render(); }); });
    render();
  })();

  /* ---------- tutorials: chapter pills, current chapter, copy buttons ---------- */
  (function tutorials() {
    $$('.tut').forEach(function (tut) {
      var video = $('video', tut);
      var chapters = $$('.chapter[data-seek]', tut);
      if (video && chapters.length) {
        var starts = chapters.map(function (c) { return parseFloat(c.getAttribute('data-seek')) || 0; });
        var mark = function (t) {
          var idx = 0;
          for (var i = 0; i < starts.length; i++) { if (t >= starts[i] - 0.25) idx = i; }
          chapters.forEach(function (c, i) {
            if (i === idx) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
          });
        };
        chapters.forEach(function (c, i) {
          c.addEventListener('click', function () {
            var seek = function () {
              try { video.currentTime = starts[i]; } catch (e) { /* metadata not ready yet */ }
              var p;
              try { p = video.play(); } catch (e) { p = null; }
              if (p && typeof p.catch === 'function') p.catch(function () { /* autoplay refused: the visitor presses play */ });
              mark(starts[i]);
            };
            if (video.readyState >= 1) seek();
            else {
              video.addEventListener('loadedmetadata', seek, { once: true });
              try { video.load(); } catch (e) { /* no-op */ }
            }
            var frame = video.closest('.tut__frame') || video;
            var r = frame.getBoundingClientRect();
            var header = $('#site-header');
            var pad = (header ? header.offsetHeight : 0) + 8;
            if (r.top < pad || r.bottom > window.innerHeight) {
              try { window.scrollTo({ top: r.top + window.pageYOffset - pad, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
              catch (e) { window.scrollTo(0, r.top + window.pageYOffset - pad); }
            }
          });
        });
        video.addEventListener('timeupdate', function () { mark(video.currentTime || 0); });
        mark(0);
      }

      $$('[data-copy]', tut).forEach(function (btn) {
        var row = btn.closest('.cmd__row');
        var code = row ? $('code', row) : null;
        if (!code) return;
        var original = btn.textContent;
        var timer = 0;
        var done = function (ok) {
          btn.textContent = ok ? 'Copied' : 'Select & copy';
          btn.setAttribute('data-state', ok ? 'done' : 'fail');
          window.clearTimeout(timer);
          timer = window.setTimeout(function () { btn.textContent = original; btn.removeAttribute('data-state'); }, 1800);
        };
        var selectCode = function () {
          try {
            var range = document.createRange();
            range.selectNodeContents(code);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            return true;
          } catch (e) { return false; }
        };
        btn.addEventListener('click', function () {
          var text = code.textContent;
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(selectCode()); });
          } else {
            done(selectCode());
          }
        });
      });
    });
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

  /* ---------- FAQ: one open at a time per group ---------- */
  (function faq() {
    $$('.faq').forEach(function (group) {
      var items = $$('details.faq-item', group);
      items.forEach(function (d) {
        d.addEventListener('toggle', function () {
          if (!d.open) return;
          items.forEach(function (o) { if (o !== d && o.open) o.open = false; });
        });
      });
    });
  })();
})();
