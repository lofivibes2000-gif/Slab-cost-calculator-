/* ==========================================================================
   PourCost — control joint spacing calculator
   Slab -> spacing range, joint count each way, cut length, cost and a
   CSS-drawn layout diagram scaled to the slab.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  var MIN_SPACING_FT = 5;
  var MAX_SPACING_FT = 15;
  var EXPANSION_SPACING_FT = 25;   // expansion joints are spaced much further apart

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  function toFt(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toFeet(v, A.unitSystem());
  }
  function toIn(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toInches(v, A.unitSystem());
  }

  /* ---------- Layout drawing ---------- */
  function drawGrid(el, lengthFt, widthFt, vLines, hLines, spacingFt, kind) {
    if (!el) return;
    el.innerHTML = "";

    // The slab is drawn with its length horizontal, so the drawing is scaled
    // to the real aspect ratio of the slab.
    var aspect = widthFt > 0 ? Math.min(1.8, Math.max(0.5, widthFt / lengthFt)) : 1;
    el.style.aspectRatio = "16 / 9";
    var drawH = 16 / 9 * aspect;   // visual height for this aspect

    function vPct(ft) { return (ft / lengthFt) * 100; }
    function hPct(ft) { return (ft / widthFt) * 100; }

    vLines.forEach(function (ft, i) {
      var d = document.createElement("div");
      d.className = "joint-grid__line joint-grid__line--v";
      d.style.left = vPct(ft) + "%";
      el.appendChild(d);
      if (i < vLines.length) {
        var lv = document.createElement("span");
        lv.className = "joint-grid__label";
        lv.style.left = "calc(" + vPct(ft) + "% + 3px)";
        lv.style.top = "2px";
        lv.textContent = A.num(ft, 0) + " ft";
        el.appendChild(lv);
      }
    });

    hLines.forEach(function (ft) {
      var d = document.createElement("div");
      d.className = "joint-grid__line joint-grid__line--h";
      d.style.top = hPct(ft) + "%";
      el.appendChild(d);
    });

    // Overall dimension labels
    var lw = document.createElement("span");
    lw.className = "joint-grid__label";
    lw.style.left = "50%";
    lw.style.transform = "translateX(-50%)";
    lw.style.bottom = "2px";
    lw.textContent = A.num(lengthFt, 0) + " ft";
    el.appendChild(lw);

    var ww = document.createElement("span");
    ww.className = "joint-grid__label";
    ww.style.right = "2px";
    ww.style.top = "50%";
    ww.textContent = A.num(widthFt, 0) + " ft";
    el.appendChild(ww);

    el.setAttribute(
      "aria-label",
      "Diagram of a " + A.num(lengthFt, 0) + " by " + A.num(widthFt, 0) +
        " foot slab with " + vLines.length + " joints running across the width and " +
        hLines.length + " joints running along the length, spaced at " +
        A.num(spacingFt, 1) + " feet."
    );
  }

  function render() {
    var length = toFt("j-length", 20);
    var width = toFt("j-width", 20);
    var thick = toIn("j-thickness", 4);
    var kind = A.str("j-type", "control");
    var rate = A.val("j-rate", 2.4);
    var metric = A.unitSystem() === "metric";

    // Spacing: 2x to 3x the thickness in inches, expressed in feet.
    var lo = thick * 2;
    var hi = thick * 3;
    var spacing = (lo + hi) / 2;
    if (kind === "expansion") {
      lo = EXPANSION_SPACING_FT;
      hi = EXPANSION_SPACING_FT * 1.2;
      spacing = EXPANSION_SPACING_FT;
    } else {
      if (spacing < MIN_SPACING_FT) spacing = MIN_SPACING_FT;
      if (spacing > MAX_SPACING_FT) spacing = MAX_SPACING_FT;
    }

    var area = length * width;
    var nAlongLength = length > 0 ? Math.max(0, Math.ceil(length / spacing) - 1) : 0;
    var nAlongWidth = width > 0 ? Math.max(0, Math.ceil(width / spacing) - 1) : 0;

    // Cut length: each joint across the width is as long as the width, and
    // each joint along the length is as long as the length.
    var cutFt = nAlongLength * width + nAlongWidth * length;
    var cost = cutFt * rate;

    // Positions of the joint lines, for the drawing.
    var vLines = [], hLines = [], i;
    for (i = 1; i <= nAlongLength; i++) vLines.push(i * spacing);
    for (i = 1; i <= nAlongWidth; i++) hLines.push(i * spacing);

    var panels = (nAlongLength + 1) * (nAlongWidth + 1);

    var spacingText = metric
      ? A.num(spacing * 0.3048, 2) + " m"
      : A.num(spacing, 1) + " ft";

    set("j-spacing", spacingText);
    set("j-spacing-range", kind === "expansion"
      ? "Expansion joints every " + A.num(spacing, 0) + " ft, plus the perimeter"
      : "Range " + A.num(lo, 0) + "–" + A.num(hi, 0) + " ft (" + A.num(lo * 0.3048, 1) + "–" + A.num(hi * 0.3048, 1) + " m)");
    set("j-nol", nAlongLength + (nAlongLength === 1 ? " joint" : " joints"));
    set("j-now", nAlongWidth + (nAlongWidth === 1 ? " joint" : " joints"));
    set("j-total", nAlongLength + nAlongWidth);
    set("j-cut", metric
      ? A.num(cutFt * 0.3048, 1) + " m (" + A.num(cutFt, 0) + " ft)"
      : A.num(cutFt, 0) + " ft");
    set("j-cost", A.money(cost));
    set("j-area", area > 0
      ? (metric ? A.num(PC.sqFtToSqM(area), 1) + " m²" : A.num(area, 0) + " sq ft")
      : "—");
    set("j-panels", panels);
    set("j-kind", kind === "expansion" ? "Expansion joint" : "Control joint");

    var tn = document.getElementById("j-type-note");
    if (tn) {
      tn.textContent = kind === "expansion"
        ? "Filler that allows movement in all directions — perimeter and long runs"
        : "A groove or saw cut that gives the slab a planned place to crack";
    }

    // Drawing
    drawGrid(document.getElementById("j-grid"), length, width, vLines, hLines, spacing, kind);

    var cap = document.getElementById("j-caption");
    if (cap) {
      cap.textContent =
        "A " + A.num(length, 0) + " × " + A.num(width, 0) + " ft slab with " +
        (nAlongLength + nAlongWidth) + " " + (kind === "expansion" ? "expansion" : "control") +
        " joints at " + A.num(spacing, 1) + " ft, creating " + panels +
        " panel" + (panels === 1 ? "" : "s") + ". Each panel is about " +
        A.num(area / Math.max(1, panels), 0) + " sq ft. Diagram not to scale in the vertical axis.";
    }

    // Verdict
    var vEl = document.getElementById("j-verdict");
    if (vEl) {
      if (area <= 0 || thick <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the slab size to see the layout.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + (nAlongLength + nAlongWidth) + " joints</b> every <b>" +
          A.num(spacing, 1) + " ft</b>, giving " + panels + " panels of about " +
          A.num(area / Math.max(1, panels), 0) + " sq ft. That is " +
          A.num(cutFt, 0) + " ft of cutting — about <b>" + A.money(cost) +
          "</b> at " + A.money(rate, 2) + " per linear foot.";
        if (kind === "expansion") {
          msg += " Remember that expansion joints are not a substitute for control joints in the middle of the slab — you want both if the slab is long.";
        } else if (spacing <= MIN_SPACING_FT && thick * 2.5 <= MIN_SPACING_FT) {
          cls = "verdict verdict--warn";
          msg += " At this thickness the rule wants joints closer than " + MIN_SPACING_FT +
            " ft, so the minimum applies. Do not cut them closer — a joint that tight weakens the slab instead of controlling the crack.";
        } else {
          msg += " Saw them within 4–8 hours of finishing, and take each joint all the way across the slab.";
        }
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* The reference table is generated from the same rule the calculator uses. */
  function renderTable() {
    var tbody = document.getElementById("j-table");
    if (!tbody) return;
    var html = "";
    [3, 4, 5, 6, 8, 10].forEach(function (t) {
      var lo = t * 2, hi = t * 3;
      var typical = (lo + hi) / 2;
      if (typical < MIN_SPACING_FT) typical = MIN_SPACING_FT;
      if (typical > MAX_SPACING_FT) typical = MAX_SPACING_FT;
      html += "<tr><td><strong>" + t + " in</strong></td>" +
        "<td class=\"num\">" + lo + " ft</td>" +
        "<td class=\"num\">" + hi + " ft</td>" +
        "<td class=\"num\">" + A.num(typical, 1) + " ft</td></tr>";
    });
    tbody.innerHTML = html;
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("joint-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    var reset = document.getElementById("j-reset");
    if (reset) {
      reset.addEventListener("click", function () {
        form.reset();
        render();
      });
    }

    A.initUnitSystem({ onChange: function () { render(); } });
    renderTable();
    render();
  }

  window.PourCostPages = { init: init };
})();
