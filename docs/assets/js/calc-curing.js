/* ==========================================================================
   PourCost — concrete curing time calculator
   Thickness + ambient temperature + mix type -> walk-on, drive-on, full cure.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  /* The engine works in inches and degrees Fahrenheit. */
  function thicknessIn() {
    var v = A.val("c-thickness", 4);
    return PC.toInches(v, A.unitSystem());
  }
  function tempF() {
    var v = A.val("c-temp", 70);
    return A.unitSystem() === "metric" ? v * 9 / 5 + 32 : v;
  }

  function render() {
    var thick = thicknessIn();
    var temp = tempF();
    var highEarly = A.str("c-mix", "standard") === "highEarly";
    var metric = A.unitSystem() === "metric";

    var c = PC.curingTimes(thick, temp, highEarly);

    set("c-walk", c.walkHours + " hours");
    set("c-walk-sub", c.walkDays + (c.walkDays > 1 ? " days" : " day") + " — " +
      (c.band === "cold" || c.band === "cool" ? "protect it overnight" : "protect it while it cures"));
    set("c-walk-days", c.walkDays + (c.walkDays > 1 ? " days" : " day"));
    set("c-drive", c.driveDays + (c.driveDays > 1 ? " days" : " day"));
    set("c-full", c.fullDays + " days");
    set("c-band", c.band.charAt(0).toUpperCase() + c.band.slice(1) +
      " (" + (metric ? A.num((temp - 32) * 5 / 9, 0) + " °C" : A.num(temp, 0) + " °F") + ")");
    set("c-factor", "×" + c.factor.toFixed(2));
    set("c-mix-out", highEarly ? "High-early-strength" : "Standard 3000 psi");
    set("c-seal", c.fullDays + "–" + (c.fullDays + 17) + " days");
    set("c-forms", c.walkDays + (c.walkDays > 1 ? " days" : " day"));

    // Notes
    var tn = document.getElementById("c-temp-note");
    if (tn) tn.textContent = metric
      ? A.num((temp - 32) * 5 / 9, 0) + " °C — the engine adjusts the cure rate from this"
      : A.num(temp, 0) + " °F — the engine adjusts the cure rate from this";
    var thn = document.getElementById("c-thickness-note");
    if (thn) thn.textContent = metric
      ? A.num(thick * 25.4, 0) + " mm (" + A.num(thick, 1) + " in)"
      : A.num(thick, 1) + " in (" + A.num(thick * 25.4, 0) + " mm)";

    // Verdict
    var vEl = document.getElementById("c-verdict");
    if (vEl) {
      var cls = "verdict verdict--good";
      var msg = "<b>" + c.walkHours + " hours</b> before foot traffic, <b>" + c.driveDays +
        " days</b> before a vehicle, and <b>" + c.fullDays + " days</b> to full strength at " +
        A.num(temp, 0) + " °F. ";
      if (c.band === "hot" || c.band === "warm") {
        cls = "verdict verdict--warn";
        msg += "<strong>Hot-weather cure:</strong> the surface will dry faster than the concrete can set. " +
          "Work in the shade, keep the forms damp, spray on a curing compound as soon as the surface water is gone, " +
          "and cover the slab if the wind picks up. Do not add water to the surface to slow it down.";
      } else if (c.band === "cold" || c.band === "cool") {
        cls = "verdict verdict--warn";
        msg += "<strong>Cold-weather cure:</strong> the hydration reaction slows sharply below 50 °F and effectively " +
          "stops below 40 °F. Cover the slab with insulating blankets and keep it above 40 °F for three days. " +
          "Never walk on a frozen slab — the surface will scuff permanently.";
      } else {
        msg += "That is a normal cure window. Keep the slab moist for the first three days and leave the forms on " +
          "for at least a day.";
      }
      if (c.band === "cold") {
        msg += " <strong>Consider a high-early-strength mix</strong> for this pour — it sets much faster in cold weather.";
      }
      vEl.className = cls;
      vEl.innerHTML = msg;
    }
  }

  /* The reference table is generated from the engine so it can never drift
     away from the numbers the calculator actually uses. */
  function renderTable() {
    var tbody = document.getElementById("c-table");
    if (!tbody) return;
    var html = "";
    Object.keys(PC.CURING.walkOn).forEach(function (t) {
      html += "<tr><td><strong>" + t + " in</strong></td>" +
        "<td class=\"num\">" + PC.CURING.walkOn[t] + " h</td>" +
        "<td class=\"num\">" + PC.CURING.driveOn[t] + " days</td>" +
        "<td class=\"num\">28 days</td></tr>";
    });
    tbody.innerHTML = html;
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("cure-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    var reset = document.getElementById("c-reset");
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
