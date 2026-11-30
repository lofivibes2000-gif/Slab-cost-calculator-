/* ==========================================================================
   PourCost — concrete steps calculator
   Flight + landing -> per-step volume, total, bags, rebar, formwork, cost.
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

  /* ---------- Step profile drawing ----------
     An SVG cross-section of the flight, scaled to the entered rise and run. */
  function drawProfile(steps, riseIn, runIn, widthFt) {
    var host = document.getElementById("s-diagram");
    if (!host) return;

    var n = Math.max(1, Math.round(steps));
    var run = runIn / 10;       // arbitrary drawing units
    var rise = riseIn / 10;
    var w = 260;               // drawing width for the whole flight
    var flightW = n * run;
    var scale = w / flightW;
    var flightH = n * rise * scale;
    var pad = 18;
    var svgH = flightH + pad * 2 + 16;
    var svgW = flightW * scale + pad * 2 + 40;

    // The stepped profile: start at the bottom-left, go up the risers.
    var d = "M " + pad + " " + (pad + flightH);
    var x = pad, y = pad + flightH;
    for (var i = 0; i < n; i++) {
      d += " L " + x + " " + (y - rise * scale);       // riser up
      x += run * scale;
      d += " L " + x + " " + (y - rise * scale);       // tread across
      y -= rise * scale;
    }
    d += " L " + (pad + flightW * scale) + " " + (pad + flightH); // down the far side
    d += " Z";

    var svg =
      '<svg class="step-profile" viewBox="0 0 ' + svgW.toFixed(0) + " " + svgH.toFixed(0) +
      '" role="img" aria-label="Side profile of ' + n + ' concrete steps, each ' + riseIn +
      ' inch rise and ' + runIn + ' inch run, ' + widthFt + ' feet wide.">' +
      '<path class="sp-fill" d="' + d + '"/>' +
      // rise dimension
      '<line class="sp-dim" x1="' + (pad - 10) + '" y1="' + (pad + flightH) +
      '" x2="' + (pad - 10) + '" y2="' + (pad + flightH - rise * scale) + '"/>' +
      '<text class="sp-label" x="' + (pad - 14) + '" y="' + (pad + flightH - rise * scale / 2) +
      '" text-anchor="end">' + riseIn + '" rise</text>' +
      // run dimension
      '<line class="sp-dim" x1="' + pad + '" y1="' + (pad + flightH + 9) +
      '" x2="' + (pad + run * scale) + '" y2="' + (pad + flightH + 9) + '"/>' +
      '<text class="sp-label" x="' + (pad + run * scale / 2) + '" y="' + (pad + flightH + 22) +
      '" text-anchor="middle">' + runIn + '" run</text>' +
      "</svg>";

    host.innerHTML = svg;
  }

  function render() {
    var steps = Math.max(1, Math.round(A.val("s-steps", 3)));
    var rise = toIn("s-rise", 7);
    var run = toIn("s-run", 10);
    var width = toFt("s-width", 4);
    var waste = A.val("s-waste", 10);
    var hasLanding = A.checked("s-haslanding");
    var withRebar = A.checked("s-rebar");
    var barSize = A.str("s-barsize", "4");
    var metric = A.unitSystem() === "metric";

    var landLen = hasLanding ? toFt("s-landlen", 4) : 0;
    var landWid = hasLanding ? toFt("s-landwid", 4) : 0;
    var landThick = hasLanding ? toIn("s-landthick", 4) : 0;

    var v = PC.stepsVolume(steps, rise, run, width, landLen, landWid, landThick);
    var cuFt = v.total;
    var cuYd = v.cuYd;

    var bags80 = PC.bagCount(cuFt, 80, waste);
    var bags60 = PC.bagCount(cuFt, 60, waste);
    var weightLb = cuFt * 150;

    // Formwork: the stepped profile on both sides plus the front risers.
    var profileLen = steps * (rise / 12 + run / 12);   // one side, in feet
    var formFt = profileLen * 2 + steps * (rise / 12);

    // Rebar: one continuous bar running the length of the flight, plus
    // a bar across the landing if there is one.
    var lap = PC.lapSplice(barSize, 40);
    var barLenFt = steps * (run / 12);
    var barCount = withRebar ? Math.max(1, Math.ceil(barLenFt / 20)) : 0;
    var splices = withRebar ? PC.spliceCount(barLenFt, lap.feet, 20) : 0;
    var rebarLb = withRebar ? barCount * 20 * (PC.BAR_DIAMETER[barSize] ? 0.85 : 0.85) : 0;
    var rebarText = withRebar
      ? barCount + " bars × 20 ft (" + A.num(barLenFt, 0) + " ft) · lap " + A.num(lap.inches, 0) + " in"
      : "Not included";

    // Cost band for the material
    var p = PC.PRICES;
    var rmPrice = p.readyMix[3000].typ;
    var delivery = p.delivery.typ;
    var bagsCost = bags80 * p.bag80.typ;
    var rmCost = cuYd * rmPrice + delivery;

    set("s-volume", metric ? A.num(PC.cuYdToCuM(cuYd), 2) + " m³" : A.num(cuYd, 2) + " yd³");
    set("s-sub", A.num(cuFt, 1) + " ft³" + (hasLanding ? " including the landing" : ""));
    set("s-perstep", A.num(v.perStep, 1) + " ft³");
    set("s-flight", A.num(v.flight, 1) + " ft³");
    set("s-landing", hasLanding ? A.num(v.landing, 1) + " ft³" : "—");
    set("s-bags80", bags80 > 0 ? bags80 + " bags" : "—");
    set("s-bags60", bags60 > 0 ? bags60 + " bags" : "—");
    set("s-weight", weightLb > 0
      ? (metric ? A.num(weightLb / 2.20462, 0) + " kg" : A.num(weightLb, 0) + " lb")
      : "—");
    set("s-rebar-out", rebarText);
    set("s-form", A.num(formFt, 0) + " ft of form");
    set("s-cost", A.money(Math.min(bagsCost, rmCost)));
    set("s-height", A.num(steps * rise, 0) + " in total rise");

    // Drawing
    drawProfile(steps, rise, run, width);

    var cap = document.getElementById("s-caption");
    if (cap) {
      cap.textContent = "Profile of " + steps + " steps at a " + rise +
        ' in rise and ' + run + ' in run. The wedge under the bottom step is why the ' +
        "volume is not simply the top step times the number of steps.";
    }

    // Per-step table
    var tbody = document.getElementById("s-table");
    if (tbody) {
      var html = "";
      for (var i = 1; i <= steps; i++) {
        var depth = i * rise;
        var stepCuFt = (rise / 12) * (run / 12) * width * i;
        html += "<tr><td><strong>" + i + "</strong></td>" +
          "<td class=\"num\">" + A.num(depth, 1) + " in</td>" +
          "<td class=\"num\">" + A.num(stepCuFt, 1) + " ft³</td></tr>";
      }
      tbody.innerHTML = html;
    }

    // Verdict
    var vEl = document.getElementById("s-verdict");
    if (vEl) {
      if (cuFt <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the flight dimensions to see the take-off.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + steps + " steps</b> at a " + rise + " in rise and " + run +
          " in run, " + A.num(width, 1) + " ft wide, need <b>" + A.num(cuYd, 2) +
          " cubic yards</b>" + (hasLanding ? " including the landing" : "") + " — about <b>" +
          bags80 + " bags of 80 lb mix</b>. Build about <b>" + A.num(formFt, 0) +
          " ft of formwork</b>, and pour from the bottom of the flight upward.";
        if (cuYd >= 1) {
          cls = "verdict verdict--warn";
          msg += " At " + A.num(cuYd, 2) + " yd³ this is a short-load order rather than a bag job. Ready-mix comes to about <b>" +
            A.money(rmCost) + "</b> against <b>" + A.money(bagsCost) + "</b> in bags, and it arrives already mixed.";
        }
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("steps-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    var landing = document.getElementById("s-haslanding");
    if (landing) {
      landing.addEventListener("change", function () {
        var fields = document.querySelectorAll("#s-landlen, #s-landwid, #s-landthick");
        Array.prototype.forEach.call(fields, function (el) {
          el.disabled = !landing.checked;
        });
        render();
      });
    }

    var reset = document.getElementById("s-reset");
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
