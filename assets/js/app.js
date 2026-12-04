/* ==========================================================================
   PourCost — shared app bootstrap
   Nav, FAQ rendering, FAQPage schema injection, small UI utilities.
   ========================================================================== */
(function () {
  "use strict";

  var SITE_URL = "https://pourcost.com";
  var SITE_NAME = "PourCost";

  /* ---------- Mobile nav ---------- */
  function initNav() {
    var toggle = document.querySelector(".nav-toggle");
    var nav = document.getElementById("main-nav");
    if (!toggle || !nav) return;
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  /* ---------- FAQ: render visible accordion + inject FAQPage schema ---------- */
  function initFaq() {
    var mount = document.getElementById("faq-list");
    if (!mount || !window.PourCostFaq) return;

    var pageKey = document.body.getAttribute("data-page") || "index";
    var items;

    if (pageKey === "faq") {
      // The hub is rendered server-side as grouped sections by build.mjs.
      // Re-rendering it here would flatten the groups, so leave the markup
      // alone and only work out the count.
      items = window.PourCostFaq.faqFor(pageKey);
    } else {
      items = window.PourCostFaq.renderFaq(pageKey, mount);
    }

    // Inject FAQPage structured data, matched to the visible content exactly.
    var schema = window.PourCostFaq.buildFaqSchema(pageKey, SITE_URL);
    var el = document.createElement("script");
    el.type = "application/ld+json";
    el.textContent = JSON.stringify(schema, null, 2);
    document.head.appendChild(el);

    // Mark the FAQ section for the WebApplication schema on the main tool.
    var countEl = document.getElementById("faq-count");
    if (countEl) countEl.textContent = items.length;
  }

  /* ---------- Utility: element by id ---------- */
  function $(id) { return document.getElementById(id); }

  /* ---------- Utility: read a number from an input, falling back ---------- */
  function val(id, fallback) {
    var el = $(id);
    if (!el) return fallback;
    var n = parseFloat(el.value);
    return isFinite(n) ? n : fallback;
  }
  function str(id, fallback) {
    var el = $(id);
    if (!el) return fallback;
    return el.value || fallback;
  }
  function checked(id) {
    var el = $(id);
    return !!(el && el.checked);
  }

  /* ---------- Utility: money ---------- */
  function money(n, dp) {
    var d = dp === undefined ? 0 : dp;
    return "$" + (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString("en-US", {
      minimumFractionDigits: d, maximumFractionDigits: d
    });
  }
  function num(n, dp) {
    var d = dp === undefined ? 2 : dp;
    return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString("en-US", {
      minimumFractionDigits: d, maximumFractionDigits: d
    });
  }

  /* ---------- Utility: copy to clipboard ---------- */
  function copyText(text, btn) {
    var done = function () {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "absolute";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { /* noop */ }
    document.body.removeChild(ta);
  }

  /* ---------- Footer year ---------- */
  function initYear() {
    var y = String(new Date().getFullYear());
    Array.prototype.forEach.call(document.querySelectorAll("[data-year]"), function (el) {
      el.textContent = y;
    });
  }

  /* ---------- Cookie consent ----------
     Stored in localStorage. The banner is inert markup until this runs,
     so a visitor with JS disabled never sees a flash of it. */
  var CONSENT_KEY = "pourcost.cookie-consent";
  function initCookieConsent() {
    var banner = document.getElementById("cookie-banner");
    if (!banner) return;
    var stored = null;
    try { stored = window.localStorage.getItem(CONSENT_KEY); } catch (e) { /* private mode */ }
    if (stored) { banner.setAttribute("hidden", "hidden"); return; }
    banner.removeAttribute("hidden");

    function decide(value) {
      try { window.localStorage.setItem(CONSENT_KEY, value); } catch (e) { /* ignore */ }
      banner.setAttribute("hidden", "hidden");
    }
    var accept = banner.querySelector('[data-consent="accept"]');
    var decline = banner.querySelector('[data-consent="essential"]');
    var settings = banner.querySelector('[data-consent="settings"]');
    if (accept) accept.addEventListener("click", function () { decide("accepted"); });
    if (decline) decline.addEventListener("click", function () { decide("essential"); });
    if (settings) settings.addEventListener("click", function () {
      // Send the reader to the privacy policy section that explains the options.
      var link = document.getElementById("privacy-policy");
      if (link) link.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  /* ---------- Floating tool launcher ----------
     A persistent drawer with every calculator on the site, so the tools are
     one click away from any page instead of buried in the nav dropdown.

     Markup contract (injected by build.mjs on every page):
       .tool-launcher            the fixed wrapper
       .tool-launcher__btn        the round button (aria-expanded, aria-controls)
       .tool-panel               the drawer (hidden until opened)
       .tool-panel__scrim        click-away backdrop
       .tool-panel__search input live filter over .tool-tile
       .tool-tile                one per calculator; text is the search haystack */
  function initToolLauncher() {
    var launcher = document.querySelector(".tool-launcher");
    if (!launcher) return;

    var btn = launcher.querySelector(".tool-launcher__btn");
    var panel = launcher.querySelector(".tool-panel");
    var scrim = launcher.querySelector(".tool-panel__scrim");
    var closeBtn = launcher.querySelector(".tool-panel__close");
    var search = launcher.querySelector(".tool-panel__search input");
    var tiles = Array.prototype.slice.call(launcher.querySelectorAll(".tool-tile"));
    var empty = launcher.querySelector(".tool-panel__empty");
    var groups = Array.prototype.slice.call(launcher.querySelectorAll(".tool-panel__group"));
    if (!btn || !panel) return;

    function isOpen() { return launcher.classList.contains("is-open"); }

    function open() {
      panel.removeAttribute("hidden");
      if (scrim) scrim.removeAttribute("hidden");
      launcher.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
      if (search) { try { search.value = ""; } catch (e) { /* noop */ } filter(""); search.focus(); }
    }

    function close(refocus) {
      panel.setAttribute("hidden", "hidden");
      if (scrim) scrim.setAttribute("hidden", "hidden");
      launcher.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
      if (refocus) btn.focus();
    }

    function filter(q) {
      var needle = String(q || "").trim().toLowerCase();
      var shown = 0;
      tiles.forEach(function (t) {
        var hit = !needle || (t.textContent || "").toLowerCase().indexOf(needle) !== -1;
        if (hit) { t.removeAttribute("hidden"); shown++; }
        else t.setAttribute("hidden", "hidden");
      });
      // Hide a group heading when nothing under it survived the search.
      groups.forEach(function (g) {
        var any = g.querySelector(".tool-tile:not([hidden])");
        if (any) g.removeAttribute("hidden");
        else g.setAttribute("hidden", "hidden");
      });
      if (empty) {
        if (shown === 0) empty.removeAttribute("hidden");
        else empty.setAttribute("hidden", "hidden");
      }
    }

    btn.addEventListener("click", function () {
      if (isOpen()) close(true); else open();
    });
    if (closeBtn) closeBtn.addEventListener("click", function () { close(true); });
    if (scrim) scrim.addEventListener("click", function () { close(true); });
    if (search) search.addEventListener("input", function () { filter(search.value); });

    document.addEventListener("keydown", function (e) {
      if (!isOpen()) return;
      if (e.key === "Escape") { close(true); return; }
      // Keep Tab inside the drawer while it is open.
      if (e.key !== "Tab") return;
      var focusables = panel.querySelectorAll("a[href], button, input");
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  /* Keep the floating launcher above the cookie banner when it is showing. */
  function syncBannerHeight() {
    var banner = document.getElementById("cookie-banner");
    if (!banner || banner.hasAttribute("hidden")) {
      document.documentElement.style.removeProperty("--banner-h");
      return;
    }
    document.documentElement.style.setProperty("--banner-h", banner.offsetHeight + "px");
  }

  /* ---------- Unit system (imperial <-> metric) ----------
     Shared by every calculator so the toggle behaves identically.

     Markup contract:
       <input type="radio" name="usys" value="imperial" data-unit-system>
       <input ... data-dim="len">   length field, value converted ft <-> m
       <input ... data-dim="thick"> thickness field, value converted in <-> cm
       <span data-unit="len">ft</span>   unit label, updated live
     Values are converted in place when the system changes, so the number
     under the cursor never silently changes meaning. */
  var UNITS = {
    M_TO_FT: 3.280839895013123,
    FT_TO_M: 0.3048,
    CM_TO_IN: 0.3937007874015748,
    IN_TO_CM: 2.54,
    CUYD_TO_CUM: 0.7645548578,
    CUFT_TO_CUM: 0.0283168466
  };
  var unitState = { name: "usys", system: "imperial", listeners: [] };

  function unitSystem() {
    var checked = document.querySelector('input[data-unit-system]:checked');
    return checked ? checked.value : unitState.system;
  }
  function unitLabel(kind) {
    var metric = unitSystem() === "metric";
    if (kind === "len") return metric ? "m" : "ft";
    if (kind === "thick") return metric ? "cm" : "in";
    if (kind === "temp") return metric ? "°C" : "°F";
    if (kind === "cuft") return metric ? "m³" : "ft³";
    if (kind === "cuyd") return metric ? "m³" : "yd³";
    if (kind === "sqft") return metric ? "m²" : "sq ft";
    if (kind === "ton") return metric ? "t" : "tons";
    if (kind === "gal") return metric ? "L" : "gal";
    if (kind === "lb") return metric ? "kg" : "lb";
    return metric ? "m" : "ft";
  }
  function applyUnitLabels() {
    var metric = unitSystem() === "metric";
    Array.prototype.forEach.call(document.querySelectorAll("[data-unit]"), function (el) {
      el.textContent = unitLabel(el.getAttribute("data-unit"));
    });
    // The min/max/step attributes are authored in imperial. Keep them in the
    // same unit as the value so the browser's range check still means something.
    Array.prototype.forEach.call(document.querySelectorAll("[data-dim]"), function (el) {
      var kind = el.getAttribute("data-dim");
      ["min", "max", "step"].forEach(function (attr) {
        if (!el.hasAttribute(attr)) return;
        if (!el.hasAttribute("data-" + attr + "-orig")) {
          el.setAttribute("data-" + attr + "-orig", el.getAttribute(attr));
        }
        el.setAttribute(attr, convertBound(el.getAttribute("data-" + attr + "-orig"), kind, metric, attr === "step"));
      });
    });
  }
  /* Convert an imperial-authored bound into the active unit system.
     A step is a delta, so it scales; a min or max is a point, so it shifts. */
  function convertBound(value, kind, metric, isDelta) {
    var v = parseFloat(value);
    if (!isFinite(v)) return value;
    var nv = v;
    if (metric) {
      if (kind === "len") nv = v * UNITS.FT_TO_M;
      else if (kind === "thick") nv = v * UNITS.IN_TO_CM;
      else if (kind === "temp") nv = isDelta ? v * 5 / 9 : (v - 32) * 5 / 9;
      else if (kind === "cuyd") nv = v * UNITS.CUYD_TO_CUM;
      else if (kind === "cuft") nv = v * UNITS.CUFT_TO_CUM;
    }
    return String(Math.round(nv * 1000) / 1000);
  }
  function convertInputs(from, to) {
    if (from === to) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-dim]"), function (el) {
      var kind = el.getAttribute("data-dim");

      // Converting back to the system the field started in restores the exact
      // original value, so a round trip never shifts the result by a rounding
      // error (10 ft -> 3.048 m -> 10.0000 ft, not 10.0041 ft).
      if (el.getAttribute("data-prev-system") === to && el.getAttribute("data-prev-value")) {
        el.value = el.getAttribute("data-prev-value");
        el.removeAttribute("data-prev-system");
        el.removeAttribute("data-prev-value");
        return;
      }

      var v = parseFloat(el.value);
      if (!isFinite(v)) return;
      var nv;
      // Feet -> metres when going metric, metres -> feet when going imperial.
      if (kind === "len") {
        nv = to === "metric" ? v * UNITS.FT_TO_M : v * UNITS.M_TO_FT;
      } else if (kind === "thick") {
        nv = to === "metric" ? v * UNITS.IN_TO_CM : v * UNITS.CM_TO_IN;
      } else if (kind === "temp") {
        nv = to === "metric" ? (v - 32) * 5 / 9 : v * 9 / 5 + 32;
      } else if (kind === "cuyd") {
        nv = to === "metric" ? v * UNITS.CUYD_TO_CUM : v / UNITS.CUYD_TO_CUM;
      } else if (kind === "cuft") {
        nv = to === "metric" ? v * UNITS.CUFT_TO_CUM : v / UNITS.CUFT_TO_CUM;
      } else {
        return;
      }
      el.setAttribute("data-prev-system", from);
      el.setAttribute("data-prev-value", el.value);
      var dp = kind === "len" ? 3 : kind === "temp" ? 0 : kind === "cuyd" ? 4 : kind === "cuft" ? 5 : 2;
      el.value = Math.round(nv * Math.pow(10, dp)) / Math.pow(10, dp);
    });
  }
  /**
   * Wire a unit toggle.
   * @param opts.onChange called after the system changes (re-render)
   * @param opts.name radio group name (default "usys")
   */
  function initUnitSystem(opts) {
    opts = opts || {};
    var name = opts.name || "usys";
    unitState.name = name;
    unitState.system = unitSystem();
    var radios = document.querySelectorAll('input[name="' + name + '"][data-unit-system]');
    if (!radios.length) return;
    radios.forEach(function (r) {
      r.addEventListener("change", function () {
        var from = unitState.system;
        var to = unitSystem();
        convertInputs(from, to);
        unitState.system = to;
        applyUnitLabels();
        if (opts.onChange) opts.onChange(to);
      });
    });
    // If the user edits a field after it was converted, the stored restore
    // value goes stale — drop it so switching back converts the *new* number
    // instead of resurrecting the old one.
    if (!unitState.editWatcher) {
      unitState.editWatcher = true;
      document.addEventListener("input", function (ev) {
        var el = ev.target;
        if (!el || !el.getAttribute) return;
        if (!el.hasAttribute("data-dim")) return;
        el.removeAttribute("data-prev-system");
        el.removeAttribute("data-prev-value");
      }, true);
    }
    applyUnitLabels();
  }
  function onUnitChange(fn) { unitState.listeners.push(fn); }

  /* ---------- Contact form validation (no backend) ---------- */
  function initContactForm() {
    var form = document.getElementById("contact-form");
    if (!form) return;
    var status = document.getElementById("contact-status");

    function fail(field, message) {
      var wrap = field.closest(".form-field");
      if (!wrap) return;
      wrap.classList.add("has-error");
      var err = wrap.querySelector(".form-field__error");
      if (err) err.textContent = message;
      field.setAttribute("aria-invalid", "true");
    }
    function clear(field) {
      var wrap = field.closest(".form-field");
      if (!wrap) return;
      wrap.classList.remove("has-error");
      field.removeAttribute("aria-invalid");
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = true;
      var name = form.querySelector("#c-name");
      var email = form.querySelector("#c-email");
      var message = form.querySelector("#c-message");

      [name, email, message].forEach(clear);
      if (!name || !name.value.trim()) { fail(name, "Please tell us your name."); ok = false; }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) {
        fail(email, "Please enter a valid email address."); ok = false;
      }
      if (!message || message.value.trim().length < 10) {
        fail(message, "Please give us at least a sentence or two."); ok = false;
      }
      if (!ok) {
        var firstErr = form.querySelector(".has-error input, .has-error textarea");
        if (firstErr) firstErr.focus();
        if (status) {
          status.textContent = "Please fix the highlighted fields.";
          status.className = "form-field__error";
        }
        return;
      }
      // No backend on a static host: hand the message to the visitor's mail client.
      var subject = encodeURIComponent("PourCost enquiry — " + name.value.trim());
      var body = encodeURIComponent(name.value.trim() + " (" + email.value.trim() + ") wrote:\n\n" + message.value.trim());
      window.location.href = "mailto:hello@pourcost.com?subject=" + subject + "&body=" + body;
      if (status) {
        status.textContent = "Your email client should now be open with the message filled in. If nothing happened, write to hello@pourcost.com directly.";
        status.className = "form-note";
      }
    });
  }

  /* ---------- Smooth-scroll for in-page links that respect reduced motion ---------- */
  function initAnchors() {
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="#"]'), function (a) {
      a.addEventListener("click", function (e) {
        var id = a.getAttribute("href");
        if (!id || id === "#") return;
        var target = document.querySelector(id);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", id);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initNav();
    initFaq();
    initYear();
    initAnchors();
    initCookieConsent();
    initToolLauncher();
    syncBannerHeight();
    window.addEventListener("resize", syncBannerHeight);
    initContactForm();
    if (window.PourCostPages) window.PourCostPages.init();
  });

  window.PourCostApp = {
    $: $, val: val, str: str, checked: checked,
    money: money, num: num, copyText: copyText,
    UNITS: UNITS,
    unitSystem: unitSystem, unitLabel: unitLabel,
    initUnitSystem: initUnitSystem, applyUnitLabels: applyUnitLabels,
    onUnitChange: onUnitChange,
    SITE_URL: SITE_URL, SITE_NAME: SITE_NAME
  };
})();
