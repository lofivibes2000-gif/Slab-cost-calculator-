/* ==========================================================================
   PourCost — sonotube (round concrete column) calculator
   Tube diameter + height + count -> volume, bags, ready-mix, cost, bracing.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  function toFt(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toFeet(v, A.unitSystem());
  }
  function toIn(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toInches(v, A.unitSystem());
  }
  /* Inches expressed in whatever unit system is on screen. */
  function fromIn(inches) {
    return A.unitSystem() === "metric" ? inches * 2.54 : inches;
  }

  /* The chips are authored in inches; label them in the active system. */
  function renderChips() {
    var metric = A.unitSystem() === "metric";
    Array.prototype.forEach.call(document.querySelectorAll("[data-dia]"), function (btn) {
      var inches = parseFloat(btn.getAttribute("data-dia"));
      btn.textContent = metric ? A.num(inches * 2.54, 0) + " cm" : inches + " in";
    });
  }

  function render() {
    renderChips();
    var diameter = toIn("n-diameter", 12);
    var height = toFt("n-height", 4);
    var count = Math.max(1, Math.round(A.val("n-count", 1)));
    var waste = A.val("n-waste", 10);
    var bagSize = A.str("n-bag", "60");
    var hasFooting = A.checked("n-hasfooting");
    var footDia = toIn("n-footdia", 18);
    var footThick = toIn("n-footthick", 8);
    var metric = A.unitSystem() === "metric";

    var tube = PC.sonotubeVolume(diameter, height);
    var perTubeFt3 = tube.cuFt;
    var foot = hasFooting ? PC.sonotubeVolume(footDia, footThick / 12) : { cuFt: 0, cuYd: 0 };
    var totalFt3 = perTubeFt3 * count + foot.cuFt;
    var totalYd3 = totalFt3 / 27;

    // Bag counts at every size, so the comparison is visible.
    var counts = { 40: 0, 50: 0, 60: 0, 80: 0 };
    [40, 50, 60, 80].forEach(function (s) { counts[s] = PC.bagCount(totalFt3, s, waste); });
    var chosen = counts[bagSize] || counts[60];

    var weightLb = totalFt3 * 150;

    // Hydrostatic pressure at the base of the tube.
    var pressurePsi = 0.433 * 150 * height;

    // Costs
    var p = PC.PRICES;
    var bagPrices = { 40: p.bag40.typ, 50: 5.75, 60: p.bag60.typ, 80: p.bag80.typ };
    var bagCost = chosen * (bagPrices[bagSize] || p.bag60.typ);
    var rmCost = totalYd3 * p.readyMix[3000].typ + p.delivery.typ;

    set("n-volume", metric
      ? A.num(PC.cuYdToCuM(totalYd3), 2) + " m³"
      : A.num(totalYd3, 2) + " yd³");
    set("n-sub", A.num(totalFt3, 1) + " ft³" + (hasFooting ? " including the footing" : ""));
    set("n-per-tube", A.num(perTubeFt3, 2) + " ft³");
    set("n-count-out", count + (count > 1 ? " tubes" : " tube"));
    set("n-footvol", hasFooting ? A.num(foot.cuFt, 2) + " ft³" : "—");
    set("n-weight", metric
      ? A.num(weightLb / 2.20462, 0) + " kg"
      : A.num(weightLb, 0) + " lb");
    set("n-tons", A.num(weightLb / 2000, 2) + " tons");
    set("n-bags", chosen + " bags of " + bagSize + " lb");
    set("n-trucks", totalYd3 > 0
      ? Math.max(1, Math.ceil(totalYd3 / 10)) + (totalYd3 > 10 ? " loads" : " load")
      : "—");
    set("n-bagcost", A.money(bagCost));
    set("n-rmcost", A.money(rmCost));
    set("n-pressure", A.num(pressurePsi, 0) + " psi at the base");
    set("n-brace", height > 8 ? "Heavy bracing, 3–4 sides" : height > 4 ? "Brace, 2 sides" : "Usually none");

    var dn = document.getElementById("n-dia-note");
    if (dn) dn.textContent = A.num(diameter, 0) + " in (" + A.num(diameter * 25.4, 0) + " mm)";

    // Verdict
    var vEl = document.getElementById("n-verdict");
    if (vEl) {
      if (totalFt3 <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the tube size and height to see the volume.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + count + " tube" + (count > 1 ? "s" : "") + "</b> at " + A.num(diameter, 0) +
          " in × " + A.num(height, 1) + " ft needs <b>" + A.num(totalFt3, 1) +
          " ft³</b> of concrete" + (hasFooting ? " including the footing" : "") + " — about <b>" +
          chosen + " bags of " + bagSize + " lb mix</b>, or " + A.num(totalYd3, 2) + " yd³ from a truck.";
        if (height > 4) {
          cls = "verdict verdict--warn";
          msg += "<br><br><strong>Brace the tube before you pour.</strong> At " + A.num(height, 1) +
            " ft the wet concrete pushes out with about <b>" + A.num(pressurePsi, 0) +
            " psi</b> at the base — roughly <b>" + A.num(pressurePsi * Math.PI * (diameter / 2), 0) +
            " lb</b> of sideways force on the tube. Use timber cleats on at least two opposite sides.";
        } else {
          msg += "<br><br>At this height the tube can normally be poured unsupported, though it still needs to be held plumb.";
        }
        msg += "<br><br>In bags this costs about <b>" + A.money(bagCost) + "</b>; ready-mix costs about <b>" +
          A.money(rmCost) + "</b> including delivery.";
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* The reference table is generated from the engine so it can never drift. */
  function renderTable() {
    var tbody = document.getElementById("n-table");
    if (!tbody) return;
    var uses = {
      8: "Interior post, light duty",
      10: "Deck post, light duty",
      12: "Deck post, porch column",
      14: "Porch column, pergola",
      16: "Pergola, fence post",
      18: "Structural column",
      20: "Structural column",
      24: "Heavy column",
      30: "Heavy column",
      36: "Large column, pole barn"
    };
    var html = "";
    PC.SONOTUBE_SIZES.forEach(function (d) {
      var perFt = PC.sonotubeVolume(d, 1).cuFt;
      var four = PC.sonotubeVolume(d, 4).cuFt;
      html += "<tr><td><strong>" + d + " in</strong></td>" +
        "<td class=\"num\">" + A.num(perFt, 2) + " ft³</td>" +
        "<td class=\"num\">" + A.num(four, 2) + " ft³</td>" +
        "<td>" + (uses[d] || "Column") + "</td></tr>";
    });
    tbody.innerHTML = html;
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("sono-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    // Diameter chips
    Array.prototype.forEach.call(document.querySelectorAll("[data-dia]"), function (btn) {
      btn.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-dia]"), function (b) {
          b.setAttribute("aria-pressed", "false");
        });
        btn.setAttribute("aria-pressed", "true");
        var input = document.getElementById("n-diameter");
        if (input) input.value = fromIn(parseFloat(btn.getAttribute("data-dia")));
        // Keep the footing a sensible size for the new column.
        var foot = document.getElementById("n-footdia");
        if (foot) foot.value = fromIn(parseInt(btn.getAttribute("data-dia"), 10) + 6);
        render();
      });
    });

    var reset = document.getElementById("n-reset");
    if (reset) {
      reset.addEventListener("click", function () {
        form.reset();
        render();
      });
    }

    A.initUnitSystem({ onChange: function () { render(); } });
    renderChips();
    renderTable();
    render();
  }

  window.PourCostPages = { init: init };
})();
