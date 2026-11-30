/* ==========================================================================
   PourCost — concrete weight & ground load calculator
   Slab -> weight in lb and tons, load per sq ft, subgrade bearing check.
   ========================================================================== */
(function () {
  "use strict";
  var A = window.PourCostApp, PC = window.PourCost;

  function set(id, t) { var el = document.getElementById(id); if (el) el.textContent = t; }
  function show(id, vis) {
    var el = document.getElementById(id);
    if (el) el.style.display = vis ? "" : "none";
  }

  function activeShape() {
    var pressed = document.querySelector('[data-wshape][aria-pressed="true"]');
    return pressed ? pressed.getAttribute("data-wshape") : "rect";
  }

  function dims() {
    var shape = activeShape();
    var thickness = A.val("w-thickness", 4);
    switch (shape) {
      case "lshape":
        return {
          shape: "lshape",
          length: A.val("w-l-length", 24), width: A.val("w-l-width", 18),
          length2: A.val("w-l-notch-l", 10), width2: A.val("w-l-notch-w", 8),
          thickness: thickness
        };
      case "circle":
        return { shape: "circle", diameter: A.val("w-diameter", 12), thickness: thickness };
      default:
        return {
          shape: "rect",
          length: A.val("w-length", 20), width: A.val("w-width", 20),
          thickness: thickness
        };
    }
  }

  function render() {
    var d = dims();
    var shape = d.shape;

    show("wg-rect", shape === "rect");
    show("wg-lshape", shape === "lshape");
    show("wg-circle", shape === "circle");

    var typeKey = A.str("w-type", "normal");
    var type = PC.CONCRETE_WEIGHTS[typeKey] || PC.CONCRETE_WEIGHTS.normal;
    var soilKey = A.str("w-soil", "loam");
    var soil = PC.SOILS[soilKey] || PC.SOILS.loam;

    var v = PC.volume(shape, d);
    var area = v.areaSqFt;
    var cuFt = v.volumeCuFt;

    var load = PC.concreteLoad(cuFt, area, type.density);
    var psf = load.psf;
    var margin = soil.psf - psf;

    set("w-weight", load.lbs > 0 ? A.num(load.lbs, 0) + " lb" : "—");
    set("w-tons", load.tons > 0 ? A.num(load.tons, 2) + " tons" : "—");
    set("w-area", area > 0 ? A.num(area, 0) + " sq ft" : "—");
    set("w-volume", cuFt > 0 ? A.num(cuFt, 1) + " ft³" : "—");
    set("w-psf", psf > 0 ? A.num(psf, 1) + " psf" : "—");
    set("w-capacity", soil.psf > 0 ? A.num(soil.psf, 0) + " psf" : "—");
    set("w-margin", margin > 0 ? "+" + A.num(margin, 0) + " psf" : A.num(margin, 0) + " psf");
    set("w-trucks", cuFt > 0 ? Math.ceil(v.volumeCuYd / 10) + " loads" : "—");
    set("w-bags", cuFt > 0 ? PC.bagCount(cuFt, 80, 10) + " bags" : "—");
    set("w-psf-note", psf > 0
      ? A.num(psf / soil.psf * 100, 0) + "% of soil capacity"
      : "—");

    // Verdict
    var vEl = document.getElementById("w-verdict");
    if (vEl) {
      if (area <= 0) {
        vEl.className = "verdict verdict--info";
        vEl.innerHTML = "Enter the slab size to see the weight and ground load.";
      } else {
        var cls = "verdict verdict--good";
        var msg = "<b>" + A.num(load.lbs, 0) + " lb</b> (" + A.num(load.tons, 2) +
          " tons) over <b>" + A.num(area, 0) + " sq ft</b> — that is <b>" + A.num(psf, 1) +
          " psf</b> on the ground, against <b>" + A.num(soil.psf, 0) + " psf</b> of capacity in " +
          soil.label.toLowerCase() + ".";
        if (margin < 0) {
          cls = "verdict verdict--warn";
          msg = "<b>" + A.num(load.lbs, 0) + " lb</b> on <b>" + A.num(area, 0) +
            " sq ft</b> puts <b>" + A.num(psf, 1) + " psf</b> on the ground — <b>more than " +
            soil.label.toLowerCase() + " can take</b> (" + A.num(soil.psf, 0) +
            " psf). Add a compacted gravel base, deepen the footing, or thicken the slab.";
        } else if (margin < soil.psf * 0.25) {
          cls = "verdict verdict--warn";
          msg += " The margin is thin — " + A.num(margin, 0) +
            " psf of spare capacity. A compacted gravel base under the slab will spread the load.";
        } else {
          msg += " That leaves <b>" + A.num(margin, 0) + " psf</b> of spare capacity, so the subgrade is not the limiting factor.";
        }
        msg += " Vehicle loads are separate — add them on top of this figure.";
        vEl.className = cls;
        vEl.innerHTML = msg;
      }
    }
  }

  /* ---------- Init ---------- */
  function init() {
    var form = document.getElementById("weight-form");
    if (!form) return;

    form.addEventListener("input", render);
    form.addEventListener("change", render);

    Array.prototype.forEach.call(document.querySelectorAll("[data-wshape]"), function (btn) {
      btn.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-wshape]"), function (b) {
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
