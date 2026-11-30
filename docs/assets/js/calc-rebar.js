/* ==========================================================================
   PourCost — rebar calculator
   Slab -> bars each way, linear feet, 20 ft sticks, lap splices, weight,
   chairs, tie wire, cost. Includes a detail recommendation by application.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  // Bar sizes: weight per linear foot and typical 2026 material price.
  var BARS = {
    3: { label: "#3 (3/8 in)", ftPerLb: 0.667, pricePerFt: 0.85 },
    4: { label: "#4 (1/2 in)", ftPerLb: 0.85, pricePerFt: 1.05 },
    5: { label: "#5 (5/8 in)", ftPerLb: 1.043, pricePerFt: 1.28 },
    6: { label: "#6 (3/4 in)", ftPerLb: 1.248, pricePerFt: 1.55 },
    8: { label: "#8 (1 in)", ftPerLb: 1.67, pricePerFt: 2.35 }
  };

  // Recommended detail by application and thickness.
  var RECOMMEND = {
    patio: { thickness: 4, spacing: 18, bar: 3, why: "A 4 in patio on grade does not need structural steel under the IRC — 6x6 mesh or fibre is enough. The joint layout matters more than the steel." },
    shed: { thickness: 4, spacing: 18, bar: 3, why: "A shed pad carries no vehicle load. Welded wire mesh at the mid-depth controls shrinkage cracking; structural rebar is overkill." },
    driveway: { thickness: 5, spacing: 18, bar: 3, why: "#3 rebar at 18 in on center is the standard residential driveway detail — close enough to control shrinkage cracks across the slab." },
    garage: { thickness: 5, spacing: 18, bar: 3, why: "A garage floor carries a car, so #3 rebar at 18 in on center in both directions is the usual residential detail." },
    heavy: { thickness: 6, spacing: 12, bar: 4, why: "For trucks, an RV or a boat, tighten up: #4 rebar at 12 in on center is the standard heavy-vehicle detail." }
  };

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }

  function toFt(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toFeet(v, A.unitSystem());
  }
  function toIn(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toInches(v, A.unitSystem());
  }

  function render() {
    var l = toFt("r-length", 20);
    var w = toFt("r-width", 20);
    var thickness = toIn("r-thickness", 4);
    var spacing = toIn("r-spacing", 18);   // inches on center
    var barSize = A.str("r-barsize", "4");
    var embed = toIn("r-embed", 6);         // inches of embedment each end
    var bothWays = A.checked("r-bothways");
    var wastePct = A.val("r-waste", 5);
    var appKey = A.str("r-app", "driveway");
    var bar = BARS[barSize] || BARS[4];
    var metric = A.unitSystem() === "metric";

    var spacingFt = spacing / 12;
    var embedFt = embed / 12;

    // Bars running along the width, spaced along the length
    var barsLong = Math.ceil(l / spacingFt) + 1;
    var lenLong = w + embedFt * 2;
    var ftLong = barsLong * lenLong;

    // Bars running along the length, spaced along the width
    var barsShort = Math.ceil(w / spacingFt) + 1;
    var lenShort = l + embedFt * 2;
    var ftShort = barsShort * lenShort;

    var ftOneWay = ftLong;
    var ftTotal = bothWays ? ftLong + ftShort : ftLong;
    var pieces = bothWays ? barsLong + barsShort : barsLong;

    // Lap splice and the 20 ft sticks it actually costs you.
    var lap = PC.lapSplice(parseInt(barSize, 10), 40);
    var usableStick = Math.max(1, 20 - lap.feet);
    var sticksLong = Math.ceil(lenLong / usableStick);
    var sticksShort = Math.ceil(lenShort / usableStick);
    var sticks = bothWays ? sticksLong + sticksShort : sticksLong;
    var splices = bothWays
      ? PC.spliceCount(lenLong, lap.feet, 20) * barsLong + PC.spliceCount(lenShort, lap.feet, 20) * barsShort
      : PC.spliceCount(lenLong, lap.feet, 20) * barsLong;

    // Tie wire: ~5 lbs per 100 ties
    var ties = bothWays ? barsLong * barsShort : barsLong;
    var tieWireLb = Math.max(1, Math.round((ties * 5) / 100));

    // Chairs / dobies: 1 per 4 ft² of slab
    var chairs = Math.max(1, Math.round((l * w) / 4));

    var waste = 1 + wastePct / 100;
    var ftWithWaste = ftTotal * waste;
    var materialCost = ftWithWaste * bar.pricePerFt;
    var chairsCost = chairs * 0.85;   // ~$0.85 per chair
    var tieCost = tieWireLb * 3.2;
    var totalMaterial = materialCost + chairsCost + tieCost;

    // Installed cost view: rebar typically runs $0.70–$2.00/sq ft
    var area = l * w;
    var installedLow = area * 0.7;
    var installedHigh = area * 2.0;

    // Recommendation for the chosen application
    var rec = RECOMMEND[appKey] || RECOMMEND.driveway;
    var recThickness = rec.thickness;
    var thicknessNote = thickness >= recThickness
      ? "your " + A.num(thickness, 1) + " in slab meets the recommended thickness"
      : "your " + A.num(thickness, 1) + " in slab is thinner than the recommended " + rec.thickness + " in";

    set("r-area", area > 0
      ? (metric ? A.num(PC.sqFtToSqM(area), 1) + " m²" : A.num(area, 0) + " sq ft")
      : "—");
    set("r-pieces", pieces + " bars");
    set("r-ft", A.num(ftWithWaste, 0) + (metric ? " m" : " linear ft"));
    set("r-ft-oneway", A.num(ftOneWay, 0) + " linear ft");
    set("r-bars-each", barsLong + " / " + barsShort);
    set("r-sticks", sticks + " × 20 ft");
    set("r-lap", A.num(lap.inches, 0) + " in (" + A.num(lap.feet, 1) + " ft)");
    set("r-splices", splices + " splices");
    set("r-material", A.money(materialCost));
    set("r-chairs", chairs + " chairs (" + A.money(chairsCost) + ")");
    set("r-ties", tieWireLb + " lb tie wire (" + A.money(tieCost) + ")");
    set("r-total", A.money(totalMaterial));
    set("r-per-sqft", A.money(totalMaterial / area, 2) + "/sq ft material");
    set("r-installed", A.money(installedLow, 2) + " – " + A.money(installedHigh, 2) + "/sq ft installed");
    set("r-weight", A.num((ftWithWaste / bar.ftPerLb) / 20, 2) + " tons");
    set("r-recommend", "#" + rec.bar + " @ " + rec.spacing + " in");

    var sn = document.getElementById("r-spacing-note");
    if (sn) {
      sn.textContent = "every " + (metric ? A.num(spacing * 25.4, 0) + " mm" : A.num(spacing, 0) + " in") +
        " on center = every " + A.num(spacingFt, 2) + " ft";
    }
    var an = document.getElementById("r-app-note");
    if (an) an.textContent = rec.why;

    // Verdict
    var vEl = document.getElementById("r-verdict");
    if (vEl) {
      if (area <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter your slab dimensions to see the rebar take-off.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + pieces + " " + bar.label + " bars</b> — <b>" + A.num(ftWithWaste, 0) +
          " linear feet</b> including " + wastePct + "% waste, at " + A.num(spacing, 0) +
          " in on center. That is <b>" + sticks + " twenty-foot sticks</b> once the " +
          A.num(lap.inches, 0) + " inch lap splice is taken out of each one, and <b>" +
          splices + " splices</b> to tie. Material is about <b>" + A.money(totalMaterial) +
          "</b> (" + A.money(totalMaterial / area, 2) + " per sq ft) before the crew sets it.";
        if (thickness < rec.thickness) {
          cls = "verdict verdict--warn";
          msg += " <strong>Note:</strong> for a " + (appKey === "driveway" || appKey === "garage" || appKey === "heavy" ? "vehicle-bearing" : "residential") +
            " slab, " + rec.thickness + " inches is the usual thickness — " + thicknessNote + ".";
        }
        msg += " Do not forget chairs — rebar lying on the sub-base does nothing.";
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("rebar-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    // Changing the application sets the recommended bar size and spacing.
    var app = document.getElementById("r-app");
    if (app) {
      app.addEventListener("change", function () {
        var rec = RECOMMEND[app.value] || RECOMMEND.driveway;
        var bar = document.getElementById("r-barsize");
        var spacing = document.getElementById("r-spacing");
        var thick = document.getElementById("r-thickness");
        if (bar) bar.value = String(rec.bar);
        if (spacing) spacing.value = String(rec.spacing);
        if (thick) thick.value = String(rec.thickness);
        render();
      });
    }

    var reset = document.getElementById("r-reset");
    if (reset) {
      reset.addEventListener("click", function () {
        form.reset();
        render();
      });
    }

    A.initUnitSystem({ onChange: function () { render(); } });
    render();
  }

  window.PourCostPages = { init: init };
})();
