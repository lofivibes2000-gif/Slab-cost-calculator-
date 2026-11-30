/* ==========================================================================
   PourCost — concrete bag calculator
   Volume -> bag counts for 40/50/60/80 lb, weight, cost, ready-mix breakeven.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  var BAG_SIZES = [40, 50, 60, 80];

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }
  function show(id, vis) {
    var el = document.getElementById(id);
    if (el) el.style.display = vis ? "" : "none";
  }

  function activeShape() {
    var pressed = document.querySelector('[data-bshape][aria-pressed="true"]');
    return pressed ? pressed.getAttribute("data-bshape") : "rect";
  }
  function mode() {
    var el = document.querySelector('input[name="bmode"]:checked');
    return el ? el.value : "dims";
  }

  /* Length inputs arrive in feet (imperial) or metres (metric); the model
     always works in feet. */
  function toFt(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toFeet(v, A.unitSystem());
  }
  function toIn(id, fallback) {
    var v = A.val(id, fallback);
    return PC.toInches(v, A.unitSystem());
  }

  function render() {
    var dimsMode = mode() === "dims";
    show("bg-dims", dimsMode);
    show("bg-vol", !dimsMode);

    var waste = A.val("b-waste", 10);
    var cuFt = 0;
    var area = 0;
    var cuYd = 0;

    if (dimsMode) {
      var shape = activeShape();
      show("bb-rect", shape === "rect");
      show("bb-circle", shape === "circle");
      var thick = toIn("b-thickness", 4);
      var d = shape === "circle"
        ? { shape: "circle", diameter: toFt("b-diameter", 12), thickness: thick }
        : { shape: "rect", length: toFt("b-length", 10), width: toFt("b-width", 10), thickness: thick };
      var v = PC.volume(shape, d);
      cuFt = v.volumeCuFt;
      area = v.areaSqFt;
      cuYd = v.volumeCuYd;
    } else {
      var raw = A.val("b-volume", 1.23);
      cuYd = A.unitSystem() === "metric" ? raw / PC.cuYdToCuM(1) : raw;
      cuFt = cuYd * 27;
    }

    // Bag counts at every size, including the waste allowance.
    var counts = {};
    BAG_SIZES.forEach(function (size) {
      counts[size] = PC.bagCount(cuFt, size, waste);
    });

    // Prices
    var prices = {
      40: A.val("b-price40", 7),
      50: A.val("b-price50", 8.25),
      60: A.val("b-price60", 9.5),
      80: A.val("b-price80", 12.5)
    };

    // Totals
    var rows = [];
    var cheapest = null;
    BAG_SIZES.forEach(function (size) {
      var n = counts[size];
      var cost = n * prices[size];
      var perYd = cuYd > 0 ? cost / cuYd : 0;
      var weightLb = n * size;
      rows.push({ size: size, bags: n, cost: cost, perYd: perYd, weightLb: weightLb });
      if (!cheapest || (perYd > 0 && perYd < cheapest.perYd)) cheapest = rows[rows.length - 1];
    });

    var totalWeight = cuFt * 150;   // normal-weight concrete

    set("b-bags80", counts[80] > 0 ? counts[80] + " bags" : "—");
    set("b-sub", cuYd > 0
      ? "or " + counts[60] + " of 60 lb · " + counts[50] + " of 50 lb · " + counts[40] + " of 40 lb"
      : "—");
    set("b-volume-out", cuYd > 0
      ? (A.unitSystem() === "metric" ? A.num(PC.cuYdToCuM(cuYd), 2) + " m³" : A.num(cuYd, 2) + " yd³")
      : "—");
    set("b-cuft", cuFt > 0 ? A.num(cuFt, 1) + " ft³" : "—");
    set("b-weight", totalWeight > 0
      ? (A.unitSystem() === "metric" ? A.num(totalWeight / 2.20462, 0) + " kg" : A.num(totalWeight, 0) + " lb")
      : "—");
    set("b-tons", totalWeight > 0 ? A.num(totalWeight / 2000, 2) + " tons" : "—");
    set("b-area", area > 0
      ? (A.unitSystem() === "metric" ? A.num(PC.sqFtToSqM(area), 1) + " m²" : A.num(area, 0) + " sq ft")
      : "—");
    set("b-cheapest", cheapest && cheapest.perYd > 0 ? cheapest.size + " lb" : "—");
    set("b-per-yd", cheapest && cheapest.perYd > 0 ? A.money(cheapest.perYd, 2) + "/yd³" : "—");
    set("b-trucks", cuYd > 0
      ? Math.max(1, Math.ceil(cuYd / 10)) + (cuYd > 10 ? " loads" : " load")
      : "—");

    var vn = document.getElementById("b-volume-note");
    if (vn) vn.textContent = A.num(cuFt, 1) + " ft³ of concrete";

    // Comparison table
    var tbody = document.getElementById("b-table");
    if (tbody) {
      var html = "";
      rows.forEach(function (r) {
        var isBest = cheapest && r.size === cheapest.size && r.perYd > 0;
        html += "<tr" + (isBest ? ' style="background:var(--orange-soft)"' : "") + ">" +
          "<td><strong>" + r.size + " lb</strong></td>" +
          "<td class=\"num\">" + r.bags + "</td>" +
          "<td class=\"num\">" + A.num(r.weightLb, 0) + " lb</td>" +
          "<td class=\"num\">" + A.money(r.cost) + "</td>" +
          "<td class=\"num\">" + A.money(r.perYd, 2) + "</td></tr>";
      });
      tbody.innerHTML = html;
    }

    // Ready-mix comparison
    var rmCost = 0;
    if (cuYd > 0) {
      var p = PC.PRICES;
      var rmPrice = (p.readyMix[3000] && p.readyMix[3000].typ) || 155;
      var delivery = (p.delivery && p.delivery.typ) || 120;
      rmCost = cuYd * rmPrice + delivery;
    }

    // Verdict
    var vEl = document.getElementById("b-verdict");
    if (vEl) {
      if (cuYd <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter your pour to see the bag counts.";
      } else if (cuYd < 1) {
        var cheapestCost = cheapest ? cheapest.cost : 0;
        vEl.className = "verdict verdict--good";
        vEl.innerHTML = "<b>" + A.num(cuYd, 2) + " cubic yards</b> is under the one-yard mark where a truck stops making sense. " +
          "<b>" + counts[80] + " bags of 80 lb mix</b> (" + A.money(cheapestCost) + " at the " +
          cheapest.size + " lb size) is the sensible purchase — and this is a project you can mix in a wheelbarrow " +
          "over a weekend. Expect to lift about " + A.num(totalWeight, 0) + " lb of concrete in total.";
      } else {
        var saving = rmCost - (cheapest ? cheapest.cost : 0);
        vEl.className = "verdict verdict--warn";
        vEl.innerHTML = "<b>" + A.num(cuYd, 2) + " cubic yards</b> is past the point where bags are cheaper. " +
          "Bags cost about <b>" + A.money(cheapest ? cheapest.cost : 0) + "</b>; the same pour as ready-mix is about " +
          "<b>" + A.money(rmCost) + "</b> delivered, which saves roughly <b>" + A.money(Math.max(0, saving)) +
          "</b> before you count the mixing, hauling and cold joints you avoid.";
      }
    }
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("bag-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    Array.prototype.forEach.call(document.querySelectorAll("[data-bshape]"), function (btn) {
      btn.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-bshape]"), function (b) {
          b.setAttribute("aria-pressed", "false");
        });
        btn.setAttribute("aria-pressed", "true");
        render();
      });
    });

    var reset = document.getElementById("b-reset");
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
