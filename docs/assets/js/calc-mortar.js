/* ==========================================================================
   PourCost — mortar calculator for CMU and brick walls
   Wall area -> units needed, mortar volume, bags of mix, cost band.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  // Courses per foot of height for each unit (8 in and 6 in CMU, brick).
  var COURSES_PER_FT = { cmu8: 1.5, cmu6: 2.0, cmu4: 1.5, brick: 6.86 };

  function render() {
    var length = A.val("m-length", 20);
    var height = A.val("m-height", 8);
    var openings = A.val("m-openings", 0);
    var unitKey = A.str("m-unit", "cmu8");
    var ratioKey = A.str("m-ratio", "1-4");
    var bagSize = A.str("m-bag", "60");
    var waste = A.val("m-waste", 10);

    var gross = length * height;
    var net = Math.max(0, gross - openings);
    var unit = PC.MORTAR_UNITS[unitKey] || PC.MORTAR_UNITS.cmu8;

    var m = PC.mortarForArea(net, unitKey, ratioKey, bagSize, waste);

    // Courses, and the units in the last (partial) course.
    var cpf = COURSES_PER_FT[unitKey] || 1.5;
    var courses = Math.ceil(height * cpf);
    var blockHeight = 8 / cpf; // inches of wall per course

    set("m-area", net > 0 ? A.num(net, 0) + " sq ft" : "—");
    set("m-units", m.units > 0 ? A.num(m.units, 0) + " " + unitLabel(unitKey) : "—");
    set("m-volume", m.cuFt > 0 ? A.num(m.cuFt, 1) + " ft³" : "—");
    set("m-yd", m.cuYd > 0 ? A.num(m.cuYd, 2) + " yd³" : "—");
    set("m-bags", m.bags > 0 ? m.bags + " bags" : "—");
    set("m-cost", m.bags > 0 ? A.money(m.costTyp) : "—");
    set("m-cost-range", m.bags > 0 ? A.money(m.costLow) + " – " + A.money(m.costHigh) + " typical range" : "—");
    set("m-per-sqft", net > 0 && m.bags > 0 ? A.money(m.costTyp / net, 2) + "/sq ft" : "—");
    set("m-rate", net > 0 && m.bags > 0 ? A.num((m.bags / net) * 100, 1) + " bags" : "—");
    set("m-courses", courses > 0 ? courses + " courses" : "—");

    // Notes
    var yn = document.getElementById("m-yield-note");
    if (yn) yn.textContent = A.num(m.yieldFt3, 2) + " ft³ of wet mortar per bag";
    var cn = document.getElementById("m-courses-note");
    if (cn) cn.textContent = courses + " courses of " + A.num(blockHeight, 1) + " in";

    // Verdict
    var vEl = document.getElementById("m-verdict");
    if (vEl) {
      if (net <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the wall size to see the mortar take-off.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + m.units + " " + unitLabel(unitKey) + "</b> to lay <b>" + A.num(net, 0) +
          " sq ft</b> of wall. That takes <b>" + A.num(m.cuFt, 1) + " ft³</b> of mortar — <b>" + m.bags +
          " bags of " + bagSize + " lb mix</b> at <b>" + A.money(m.costTyp) + "</b> (" +
          A.money(m.costTyp / net, 2) + " per sq ft).";
        if (net < 50) {
          cls = "verdict verdict--warn";
          msg += " At this size, a bucket of premixed mortar is usually cheaper than dry mix — the bag cost is dominated by freight, not cement.";
        } else if (openings > 0) {
          msg += " Openings are already deducted (" + A.num(openings, 0) + " sq ft).";
        }
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  function unitLabel(key) {
    if (key === "brick") return "bricks";
    return "blocks";
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("mortar-form");
    if (!form) return;
    form.addEventListener("input", render);
    form.addEventListener("change", render);
    render();
  }

  window.PourCostPages = { init: init };
})();
