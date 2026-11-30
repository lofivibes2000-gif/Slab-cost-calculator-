/* ==========================================================================
   PourCost — concrete slab thickness calculator
   Application + design load + subgrade -> recommended thickness range.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  // A concentrated load is compared as an equivalent uniform load spread
  // over a 6 ft x 6 ft patch (36 sq ft) — the conventional simplification.
  var LOAD_PATCH_SQFT = 36;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  function inToMm(inches) { return inches * 25.4; }
  function mmToIn(mm) { return mm / 25.4; }

  function render() {
    var appKey = A.str("t-app", "patio");
    var soilKey = A.str("t-soil", "fair");
    var preset = A.val("t-load", 0);
    var custom = A.val("t-custom", 0);
    var loadLb = custom > 0 ? custom : preset;
    var loadPsf = loadLb > 0 ? loadLb / LOAD_PATCH_SQFT : 0;

    var rec = PC.recommendThickness(appKey, loadPsf, soilKey);
    var metric = A.unitSystem() === "metric";

    /* The visitor's own slab thickness, normalised to inches so it can be
       compared against the recommendation. The field holds centimetres in
       metric mode, so it is converted with CM_TO_IN on the way in. */
    var tVal = A.val("t-thickness", 4);
    var thickness = PC.toInches(tVal, A.unitSystem());

    var minText = metric
      ? A.num(inToMm(rec.min), 0) + " mm (" + rec.min + " in)"
      : rec.min + " in (" + A.num(inToMm(rec.min), 0) + " mm)";
    var maxText = metric
      ? A.num(inToMm(rec.max), 0) + " mm (" + rec.max + " in)"
      : rec.max + " in (" + A.num(inToMm(rec.max), 0) + " mm)";

    var rangeImperial = rec.min + "–" + rec.max + " in";
    var rangeMetric = A.num(inToMm(rec.min), 0) + "–" + A.num(inToMm(rec.max), 0) + " mm";

    // The headline follows the unit system; the line under it carries the other.
    set("t-range", metric ? rangeMetric : rangeImperial);
    set("t-range-metric", metric ? rangeImperial : rangeMetric);
    set("t-min", minText);
    set("t-max", maxText);
    set("t-psf", loadPsf > 0 ? A.num(loadPsf, 0) + " psf (" + A.num(loadLb, 0) + " lb)" : "Pedestrian only");
    set("t-capacity", A.num(rec.soil.psf, 0) + " psf");
    set("t-psi", rec.psi + " psi");
    set("t-rebar", rec.rebar);
    set("t-consult", rec.consult ? "Yes — see below" : "Not usually");

    // Base depth: a thicker slab wants a deeper compacted base.
    var baseIn = rec.min >= 6 ? 8 : rec.min >= 5 ? 6 : 4;
    set("t-base", metric
      ? A.num(inToMm(baseIn), 0) + " mm (" + baseIn + " in)"
      : baseIn + " in (" + A.num(inToMm(baseIn), 0) + " mm)");

    // Notes
    var an = document.getElementById("t-app-note");
    if (an) an.textContent = rec.rule.label;
    var sn = document.getElementById("t-soil-note");
    if (sn) sn.textContent = rec.soil.label + " — about " + A.num(rec.soil.psf, 0) + " psf";

    // How does the visitor's own thickness compare with the recommendation?
    var tooThin = thickness < rec.min - 0.01;
    var overBuilt = thickness > rec.max + 0.01;
    var ownText = metric ? A.num(inToMm(thickness), 0) + " mm" : A.num(thickness, 1) + " in";
    var tn = document.getElementById("t-thickness-note");
    if (tn) {
      if (tooThin) {
        tn.textContent = "Your " + ownText + " slab is below the " + rec.min + " in minimum for this use.";
      } else if (overBuilt) {
        tn.textContent = "Your " + ownText + " slab is thicker than the " + rec.max + " in maximum for this use — you are paying for strength you do not need.";
      } else {
        tn.textContent = "Your " + ownText + " slab is inside the recommended range.";
      }
    }

    // Verdict
    var vEl = document.getElementById("t-verdict");
    if (vEl) {
      var msg = "<b>" + rec.min + " to " + rec.max + " inches</b> for a " +
        rec.rule.label.toLowerCase() + " on " + rec.soil.label.toLowerCase() +
        (loadPsf > 0 ? " carrying " + A.num(loadPsf, 0) + " psf of design load" : "") +
        ". Use <b>" + rec.psi + " psi</b> concrete with <b>" + rec.rebar + "</b>.";
      var cls = rec.consult ? "verdict verdict--warn" : "verdict verdict--good";
      if (rec.warnings.length) {
        msg += "<br><br>" + rec.warnings.join("<br><br>");
      }
      if (tooThin) {
        cls = "verdict verdict--warn";
        msg += "<br><br><strong>Your " + ownText + " slab is thinner than the " + rec.min +
          " inch minimum.</strong> A thinner slab on this soil and load is the detail that cracks first: " +
          "either add " + A.num(rec.min - thickness, 1) + " in of concrete, or reduce the load, improve the base, or add reinforcement.";
      } else if (overBuilt) {
        msg += "<br><br>Your " + ownText + " slab is thicker than this detail needs. That is not a problem — it just means more concrete than the calculation calls for.";
      }
      if (rec.consult) {
        msg += "<br><br><strong>Consult an engineer.</strong> This load is beyond a rules-of-thumb design.";
      } else if (!tooThin) {
        msg += "<br><br>That is a routine residential detail — but check your local code, and remember that the base has to be compacted in lifts no deeper than 4 inches.";
      }
      vEl.className = cls;
      vEl.innerHTML = msg;
    }
  }

  /* The reference table is generated from the engine so it can never drift
     away from the numbers the calculator actually uses. */
  function renderTable() {
    var tbody = document.getElementById("t-table");
    if (!tbody) return;
    var html = "";
    Object.keys(PC.THICKNESS_RULES).forEach(function (key) {
      var r = PC.THICKNESS_RULES[key];
      html += "<tr><td><strong>" + r.label + "</strong></td>" +
        "<td class=\"num\">" + r.min + "–" + r.max + " in</td>" +
        "<td class=\"num\">" + r.psi + " psi</td>" +
        "<td>" + r.rebar + "</td></tr>";
    });
    tbody.innerHTML = html;
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("thick-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    var reset = document.getElementById("t-reset");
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
