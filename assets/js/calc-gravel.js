/* ==========================================================================
   PourCost — gravel, aggregate, sand & mulch calculator
   Area + depth -> volume, tons, coverage per ton, order quantity, cost band.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }
  function show(id, vis) {
    var el = document.getElementById(id);
    if (el) el.style.display = vis ? "" : "none";
  }

  /* ---------- Shape ---------- */
  function activeShape() {
    var pressed = document.querySelector('[data-gshape][aria-pressed="true"]');
    return pressed ? pressed.getAttribute("data-gshape") : "rect";
  }

  function dims() {
    var shape = activeShape();
    switch (shape) {
      case "lshape":
        return {
          shape: "lshape",
          length: A.val("g-l-length", 24), width: A.val("g-l-width", 18),
          length2: A.val("g-l-notch-l", 10), width2: A.val("g-l-notch-w", 8),
          thickness: A.val("g-depth", 4)
        };
      case "circle":
        return { shape: "circle", diameter: A.val("g-diameter", 12), thickness: A.val("g-depth", 4) };
      default:
        return {
          shape: "rect",
          length: A.val("g-length", 20), width: A.val("g-width", 20),
          thickness: A.val("g-depth", 4)
        };
    }
  }

  /* ---------- Render ---------- */
  function render() {
    var d = dims();
    var shape = d.shape;

    show("gg-rect", shape === "rect");
    show("gg-lshape", shape === "lshape");
    show("gg-circle", shape === "circle");

    var depth = A.val("g-depth", 4);
    var waste = A.val("g-waste", 10);
    var matKey = A.str("g-material", "crushed-stone");
    var mat = PC.AGGREGATES[matKey] || PC.AGGREGATES["crushed-stone"];

    // Volume of the aggregate bed: area x depth, via the shared engine.
    var v = PC.volume(shape, d);
    var area = v.areaSqFt;
    var cuFt = v.volumeCuFt;
    var cuYd = v.volumeCuYd;

    // Cost band, with the user's own price overriding the typical band.
    var cost = PC.aggregateCost(cuFt, matKey, waste);
    var own = A.val("g-price", 0);
    var priceUsed = own > 0 ? own : cost.material.price[1];
    var orderQty = mat.priceUnit === "ton" ? cost.tons * (1 + waste / 100) : cuYd * (1 + waste / 100);
    var total = orderQty * priceUsed;

    var coverage = PC.aggregateCoverageSqFt(cost.tons, mat.density, depth);
    var trucks = Math.ceil(orderQty / 10);

    set("g-area", area > 0 ? A.num(area, 0) + " sq ft" : "—");
    set("g-volume", cuFt > 0 ? A.num(cuFt, 1) + " ft³" : "—");
    set("g-yd", cuYd > 0 ? A.num(cuYd, 2) + " yd³" : "—");
    set("g-tons", cost.tons > 0 ? A.num(cost.tons, 2) + " tons" : "—");
    set("g-order", orderQty > 0
      ? A.num(orderQty, mat.priceUnit === "ton" ? 2 : 1) + " " + mat.priceUnit
      : "—");
    set("g-coverage", coverage > 0 ? A.num(coverage, 0) + " sq ft/ton" : "—");
    set("g-per-sqft", area > 0 ? A.money(total / area, 2) + "/sq ft" : "—");
    set("g-trucks", orderQty > 0
      ? trucks + (trucks > 1 ? " loads" : " load") + " (10 yd³ each)"
      : "—");

    // Headline: the low/typical/high band, unless the user typed a price.
    if (own > 0) {
      set("g-cost", A.money(total));
      set("g-range", A.num(orderQty, mat.priceUnit === "ton" ? 2 : 1) + " " + mat.priceUnit +
        " at your " + A.money(priceUsed, 2) + "/" + mat.priceUnit + " price");
    } else {
      set("g-cost", A.money(cost.typ));
      set("g-range", A.money(cost.low) + " – " + A.money(cost.high) + " typical range");
    }

    // Notes that follow the selection
    var note = document.getElementById("g-material-note");
    if (note) note.textContent = "Sold by the " + mat.priceUnit;
    var dnote = document.getElementById("g-depth-note");
    if (dnote) dnote.textContent = depth + " in loose, before compaction";

    // Verdict
    var vEl = document.getElementById("g-verdict");
    if (vEl) {
      if (area <= 0 || depth <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the area and depth to see the material take-off.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + A.num(cuYd, 2) + " cubic yards</b> of " + mat.label.toLowerCase() +
          " — about <b>" + A.num(cost.tons, 2) + " tons</b> (" + A.num(cost.tons * 2000, 0) +
          " lb). Order <b>" + A.num(orderQty, mat.priceUnit === "ton" ? 2 : 1) + " " + mat.priceUnit +
          "</b> at <b>" + A.money(priceUsed, 2) + "/" + mat.priceUnit + "</b> for about <b>" +
          A.money(total) + "</b>.";
        if (depth < 3) {
          cls = "verdict verdict--warn";
          msg += " At " + depth + " in this is a decorative layer, not a load-bearing base — it will not support a slab on soft ground.";
        } else if (depth >= 8) {
          msg += " At " + depth + " in, compact in two lifts; a single thick lift never reaches full density.";
        } else {
          msg += " Compact in lifts no deeper than 4 in — a single thick lift never reaches full density.";
        }
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("gravel-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    Array.prototype.forEach.call(document.querySelectorAll("[data-gshape]"), function (btn) {
      btn.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-gshape]"), function (b) {
          b.setAttribute("aria-pressed", "false");
        });
        btn.setAttribute("aria-pressed", "true");
        render();
      });
    });

    render();
  }

  window.PourCostPages = { init: init };
})();
