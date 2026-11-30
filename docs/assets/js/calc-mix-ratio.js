/* ==========================================================================
   PourCost — concrete mix ratio calculator
   Volume + design strength -> cement bags, sand, gravel, water, w/c ratio.
   All proportions come from PC.MIX_DESIGN (published mix design tables).
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  // Cubic feet per batch option in the select.
  var BATCH_CUFT = { "0.5": 2, "0.75": 3, "1": 4, "2": 8 };

  // Application -> design strength.
  var USE_CASE_PSI = { footing: 2500, slab: 3000, driveway: 4000, structural: 4000 };

  /* The volume field is in cubic yards (imperial) or cubic metres (metric).
     The engine works in cubic yards, so convert on the way in. */
  function volumeCuYd() {
    var v = A.val("x-volume", 1);
    return A.unitSystem() === "metric" ? v / PC.cuYdToCuM(1) : v;
  }
  function volumeOut(yd) {
    return A.unitSystem() === "metric" ? A.num(PC.cuYdToCuM(yd), 2) + " m³" : A.num(yd, 2) + " yd³";
  }

  function render() {
    var psi = A.str("x-psi", "3000");
    var waste = A.val("x-waste", 10);
    var batchKey = A.str("x-batch", "0.75");
    var yd = volumeCuYd();

    var m = PC.mixDesign(yd, psi, waste);
    var metric = A.unitSystem() === "metric";

    // Weight conversions for the metric display.
    var cementLb = m.cementLb;
    var sandLb = m.sandLb;
    var gravelLb = m.gravelLb;
    var cementText = metric ? A.num(cementLb / 2.20462, 0) + " kg" : A.num(cementLb, 0) + " lb";
    var sandText = metric
      ? A.num(PC.cuYdToCuM(m.sandYd), 2) + " m³ (" + A.num(sandLb / 2.20462, 0) + " kg)"
      : A.num(m.sandYd, 2) + " yd³ (" + A.num(sandLb, 0) + " lb)";
    var gravelText = metric
      ? A.num(PC.cuYdToCuM(m.coarseYd), 2) + " m³ (" + A.num(gravelLb / 2.20462, 0) + " kg)"
      : A.num(m.coarseYd, 2) + " yd³ (" + A.num(gravelLb, 0) + " lb)";
    var waterText = metric ? A.num(m.water * 3.78541, 0) + " L" : A.num(m.water, 0) + " gal";

    var bags60 = Math.ceil(m.yd * 27 / 0.5);   // 60 lb bag yields 0.5 ft³
    var batches = Math.ceil(m.yd * 27 / (BATCH_CUFT[batchKey] || 3));

    set("x-bags", m.bags > 0 ? m.bags + " bags" : "—");
    set("x-volume-out", m.yd > 0 ? volumeOut(m.yd) : "—");
    set("x-cement-lb", m.bags > 0 ? cementText : "—");
    set("x-sand", m.sandYd > 0 ? sandText : "—");
    set("x-gravel", m.coarseYd > 0 ? gravelText : "—");
    set("x-water", m.water > 0 ? waterText : "—");
    set("x-wc", m.wc > 0 ? m.wc.toFixed(2) + " (target " + m.design.wc.toFixed(2) + ")" : "—");
    set("x-volratio", m.bags > 0
      ? "1 : " + m.volRatio[1].toFixed(1) + " : " + m.volRatio[2].toFixed(1)
      : "—");
    set("x-wtratio", m.bags > 0
      ? "1 : " + (m.weightRatio[1] / m.weightRatio[0]).toFixed(1) + " : " + (m.weightRatio[2] / m.weightRatio[0]).toFixed(1)
      : "—");
    set("x-cost", m.bags > 0 ? A.money(m.costTyp) : "—");
    set("x-cost-range", m.bags > 0 ? A.money(m.costLow) + " – " + A.money(m.costHigh) + " typical range" : "—");
    set("x-per-yd", m.yd > 0 ? A.money(m.costTyp / m.yd, 2) + "/yd³" : "—");
    set("x-batches", batches > 0 ? batches + (batches > 1 ? " batches" : " batch") : "—");
    set("x-bags60", m.yd > 0 ? bags60 + " bags" : "—");

    // Notes
    var pn = document.getElementById("x-psi-note");
    if (pn) pn.textContent = m.design.ratio + " ratio · " + m.design.name + " · " + m.design.use;
    var un = document.getElementById("x-usecase-note");
    if (un) un.textContent = m.design.use;
    var vn = document.getElementById("x-volume-note");
    if (vn) vn.textContent = A.num(yd * 27, 0) + " ft³ of wet concrete";
    var bn = document.getElementById("x-batch-note");
    if (bn) bn.textContent = (BATCH_CUFT[batchKey] || 3) + " cu ft per batch";

    // Verdict
    var vEl = document.getElementById("x-verdict");
    if (vEl) {
      if (m.yd <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter a volume and strength to see the batch.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + m.bags + " bags of cement</b> (" + cementText + "), <b>" +
          A.num(m.sandYd, 2) + " yd³ of sand</b>, <b>" + A.num(m.coarseYd, 2) +
          " yd³ of gravel</b> and <b>" + A.num(m.water, 0) +
          " gallons of water</b> make about <b>" + A.num(m.yd, 2) +
          " yd³</b> of " + psi + " psi concrete at a water-cement ratio of <b>" +
          m.wc.toFixed(2) + "</b> — roughly <b>" + A.money(m.costTyp) + "</b> of material.";
        if (m.yd >= 1) {
          cls = "verdict verdict--warn";
          msg += " At this volume you are mixing " + batches +
            " batches by hand and moving several tons of material. Ready-mix is almost always cheaper — run the comparison before you start.";
        } else {
          msg += " That is " + batches + (batches > 1 ? " batches" : " batch") + " — a realistic weekend project.";
        }
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* The proportions table is generated from the engine so it can never drift
     away from the numbers the calculator actually uses. */
  function renderTable() {
    var tbody = document.getElementById("mx-table");
    if (!tbody) return;
    var html = "";
    Object.keys(PC.MIX_DESIGN).forEach(function (psi) {
      var d = PC.MIX_DESIGN[psi];
      // Water for one cubic yard follows from the target water-cement ratio
      // and the cement weight, exactly as the calculator does.
      var water = (d.wc * (d.bags * 94)) / 8.34;
      html += "<tr><td><strong>" + psi + " psi</strong></td>" +
        "<td class=\"num\">" + d.bags.toFixed(1) + " bags</td>" +
        "<td class=\"num\">" + d.sand.toFixed(2) + " yd³</td>" +
        "<td class=\"num\">" + d.coarse.toFixed(2) + " yd³</td>" +
        "<td class=\"num\">" + water.toFixed(0) + " gal</td>" +
        "<td class=\"num\">" + d.wc.toFixed(2) + "</td></tr>";
    });
    tbody.innerHTML = html;
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("mix-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    // Application preset drives the design strength.
    var usecase = document.getElementById("x-usecase");
    if (usecase) {
      usecase.addEventListener("change", function () {
        var psi = USE_CASE_PSI[usecase.value];
        var sel = document.getElementById("x-psi");
        if (psi && sel) sel.value = String(psi);
        render();
      });
    }

    var reset = document.getElementById("x-reset");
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
