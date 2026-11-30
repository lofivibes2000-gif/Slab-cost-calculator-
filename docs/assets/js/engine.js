/* ==========================================================================
   PourCost Engine — concrete slab volume, materials and cost modelling
   Pure functions, no DOM. Exposed as window.PourCost.

   Pricing basis: 2026 U.S. national averages compiled from published
   ready-mix supplier price lists, RSMeans-style cost guides, and NRMCA
   benchmark ranges. Every rate is a planning band, not a quote.
   ========================================================================== */
(function (global) {
  "use strict";

  /* ---------- Constants: material yields ---------- */
  // Bag yields are published finished cubic-foot yields per bag.
  var BAG_YIELD = { 40: 0.30, 50: 0.375, 60: 0.45, 80: 0.60 }; // ft^3 per bag
  var CU_FT_PER_YD = 27;

  /* ---------- Shape registry ---------- */
  // Each entry describes one pour shape. `dims` lists the inputs the UI must
  // collect, and drives both the form and the volume model.
  var SHAPES = {
    rect:     { label: "Rectangular slab", dims: ["length", "width", "thickness"],
                desc: "Patios, driveways, garage floors, shed and equipment pads" },
    lshape:   { label: "L-shape", dims: ["length", "width", "length2", "width2", "thickness"],
                desc: "Notched slabs, porches and L-shaped pads" },
    circle:   { label: "Round pad", dims: ["diameter", "thickness"],
                desc: "Round patios, tree rings, circular pads" },
    footing:  { label: "Footing", dims: ["length", "width", "thickness"],
                desc: "Strip footings and spread footings" },
    column:   { label: "Column / sonotube", dims: ["diameter", "thickness"],
                desc: "Round columns, piers and pilings" },
    wall:     { label: "Wall", dims: ["length", "thickness", "thickness2"],
                desc: "Retaining walls and block wall footings" },
    stairs:   { label: "Stairs", dims: ["run", "rise", "width", "platform", "platformt", "risers", "thickness"],
                desc: "Concrete steps and stair flights" },
    triangle: { label: "Triangle", dims: ["base", "height", "tritype", "thickness"],
                desc: "Triangular slabs, wedges and angled pads" },
    custom:   { label: "Custom (multiple shapes)", dims: ["components", "thickness"],
                desc: "Combine several rectangles, circles and triangles" }
  };

  /* ---------- Unit conversion ----------
     Full-precision constants: a truncated one makes 10.16 cm come back as
     3.99999999 in, which then misses an "at least 4 inches" bucket. */
  var M_TO_FT = 3.280839895013123;
  var CM_TO_IN = 0.3937007874015748;

  /** Convert a length/dimension value into feet for the given unit system. */
  function toFeet(value, system) {
    // Rounded to kill the float noise: 6.096 m comes back as 20.000000000000004
    // without it, and a ceil() downstream then adds a phantom joint.
    return system === "metric" ? round(value * M_TO_FT, 6) : value;
  }
  /** Convert a thickness/depth value into inches for the given unit system. */
  function toInches(value, system) {
    return system === "metric" ? round(value * CM_TO_IN, 6) : value;
  }
  /** Format a dimension for display in the active unit system. */
  function formatDim(valueFt, system) {
    if (system === "metric") return (valueFt / M_TO_FT).toFixed(2) + " m";
    return round(valueFt, 2) + " ft";
  }

  /* ---------- Constants: 2026 national price bands ---------- */
  // Each rate is {low, typ, high} in USD. Source notes live in /about.html.
  var PRICES = {
    readyMix: {
      2500: { low: 131, typ: 145, high: 160 },
      3000: { low: 135, typ: 155, high: 175 },
      3500: { low: 139, typ: 160, high: 180 },
      4000: { low: 143, typ: 168, high: 190 },
      4500: { low: 147, typ: 175, high: 200 },
      5000: { low: 151, typ: 185, high: 215 }
    },
    bag80:        { low: 5.50, typ: 6.50, high: 7.75 },
    bag60:        { low: 4.25, typ: 5.25, high: 6.25 },
    bag40:        { low: 3.25, typ: 4.00, high: 4.90 },
    delivery:     { low: 80,  typ: 120, high: 180 },   // per load
    shortLoad:    { low: 60,  typ: 120, high: 200 },   // flat, under plant minimum
    pumpTruck:    { low: 450, typ: 650, high: 900 },   // flat
    labor:        { low: 3.00, typ: 4.50, high: 8.00 },// per sq ft
    sitePrep:     { low: 0.00, typ: 0.85, high: 2.50 },// per sq ft
    gravelBase:   { low: 0.75, typ: 1.25, high: 1.90 },// per sq ft, 4in compacted
    forms:        { low: 1.50, typ: 2.25, high: 3.00 },// per linear ft
    vaporBarrier: { low: 0.10, typ: 0.20, high: 0.32 },// per sq ft
    fiberMesh:    { low: 0.10, typ: 0.20, high: 0.32 },// per sq ft
    wireMesh:     { low: 0.20, typ: 0.45, high: 0.90 },// per sq ft
    rebar:        { low: 0.70, typ: 1.10, high: 2.00 },// per sq ft
    finish: {
      broom:     { low: 0.00, typ: 0.00, high: 0.00 },
      trowel:    { low: 0.75, typ: 1.25, high: 2.00 },
      stamped:   { low: 5.00, typ: 7.00, high: 10.00 },
      exposed:   { low: 2.50, typ: 3.75, high: 5.50 },
      polished:  { low: 6.00, typ: 9.00, high: 14.00 }
    },
    sawCut:       { low: 1.60, typ: 2.40, high: 3.60 }, // per linear ft of joint
    sawCutMin:    { low: 150, typ: 175, high: 225 },    // flat minimum
    cureSeal:     { low: 0.25, typ: 0.50, high: 1.00 }   // per sq ft
  };

  /* ---------- Regional multipliers on ready-mix + labor ---------- */
  var REGIONS = {
    national: { label: "National average", readyMix: 1.00, labor: 1.00 },
    southeast:{ label: "Southeast (FL, GA, AL)", readyMix: 0.90, labor: 0.90 },
    midwest:  { label: "Midwest (OH, IN, IL)", readyMix: 0.96, labor: 0.94 },
    southwest:{ label: "Southwest (TX, AZ, NM)", readyMix: 1.00, labor: 0.96 },
    northeast:{ label: "Northeast (NY, MA, PA)", readyMix: 1.10, labor: 1.15 },
    west:     { label: "West Coast (CA, WA, OR)", readyMix: 1.16, labor: 1.25 },
    hawaii:   { label: "Hawaii & remote/island", readyMix: 1.55, labor: 1.40 }
  };

  /* ---------- Project presets: thickness, PSI, reinforcement, finish ---------- */
  var PRESETS = {
    patio:      { label: "Patio", thickness: 4, psi: 3000, reinf: "wire", finish: "broom", base: 4 },
    walkway:    { label: "Walkway / sidewalk", thickness: 4, psi: 3000, reinf: "wire", finish: "broom", base: 4 },
    driveway:   { label: "Driveway (cars)", thickness: 5, psi: 4000, reinf: "rebar", finish: "broom", base: 6 },
    drivewayHvy:{ label: "Driveway (trucks/RV)", thickness: 6, psi: 4000, reinf: "rebar", finish: "broom", base: 6 },
    garage:     { label: "Garage floor", thickness: 5, psi: 4000, reinf: "rebar", finish: "broom", base: 6 },
    shed:       { label: "Shed / AC pad", thickness: 4, psi: 3000, reinf: "wire", finish: "broom", base: 4 },
    pool:       { label: "Pool deck", thickness: 4, psi: 3500, reinf: "rebar", finish: "broom", base: 4 },
    sidewalk:   { label: "Sidewalk", thickness: 4, psi: 3000, reinf: "wire", finish: "broom", base: 4 },
    stamped:    { label: "Decorative / stamped", thickness: 4, psi: 3500, reinf: "wire", finish: "stamped", base: 4 },
    commercial: { label: "Commercial / warehouse", thickness: 6, psi: 4000, reinf: "rebar", finish: "trowel", base: 6 }
  };

  var REINFORCEMENT = {
    none:  { label: "None", rate: 0 },
    fiber: { label: "Fiber mesh (in mix)", rate: "fiberMesh" },
    wire:  { label: "Welded wire mesh", rate: "wireMesh" },
    rebar: { label: "Rebar grid", rate: "rebar" }
  };

  var FINISHES = {
    broom:   "Broom (standard)",
    trowel:  "Smooth trowel",
    stamped: "Stamped / decorative",
    exposed: "Exposed aggregate",
    polished:"Polished / ground"
  };

  /* ---------- Small helpers ---------- */
  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) && n >= 0 ? n : (fallback || 0);
  }
  function round(n, dp) {
    var f = Math.pow(10, dp || 0);
    return Math.round((n + Number.EPSILON) * f) / f;
  }
  function money(n) { return Math.round(n); }
  function band(rate, mult) {
    return { low: rate.low * (mult || 1), typ: rate.typ * (mult || 1), high: rate.high * (mult || 1) };
  }

  /* ---------- Volume ---------- */
  /**
   * shape: one of SHAPES keys.
   * dims: dimensions in FEET and INCHES (call toFeet/toInches first when
   *       the UI is in metric).
   *   rect / footing : length, width, thickness
   *   lshape         : length, width, length2, width2, thickness
   *   circle/column  : diameter, thickness (thickness = height for a column)
   *   wall           : length, thickness (wall width), thickness2 (height)
   *   stairs         : run, rise, width, platform, platformt, risers, thickness
   * Returns { areaSqFt, volumeCuFt, volumeCuYd, perimeterFt, linearFt }
   */
  function volume(shape, d) {
    var t = num(d.thickness) / 12; // feet
    var area = 0, cf = 0, perim = 0, linear = 0;

    if (shape === "circle" || shape === "column") {
      var dia = num(d.diameter);
      var r = dia / 2;
      area = Math.PI * r * r;
      // For a column, "thickness" is the height of the pour.
      cf = area * t;
      perim = Math.PI * dia;
      linear = dia;

    } else if (shape === "lshape") {
      // Full rectangle L1 x W1 with a rectangular notch L2 x W2 removed
      // from one corner. A corner notch preserves the outer perimeter.
      var L1 = num(d.length), W1 = num(d.width);
      var L2 = num(d.length2), W2 = num(d.width2);
      area = Math.max(0, L1 * W1 - L2 * W2);
      cf = area * t;
      perim = 2 * (L1 + W1);

    } else if (shape === "wall") {
      // length x thickness (wall width) x height. Length and height in feet,
      // wall thickness in inches.
      var wl = num(d.length), wt = num(d.thickness) / 12, wh = num(d.thickness2);
      area = wl * wh;               // face area, useful for formwork estimates
      cf = wl * wt * wh;
      perim = 2 * (wl + wh);
      linear = wl;

    } else if (shape === "triangle") {
      // base x height, split into two triangles by the altitude.
      // tritype: "iso" = apex centred over the base (symmetric),
      //          "right" = 90 degrees at one corner.
      var tb = num(d.base), th = num(d.height);
      area = (tb * th) / 2;
      if (d.tritype === "right") {
        perim = tb + th + Math.sqrt(tb * tb + th * th);
      } else {
        var half = tb / 2;
        perim = tb + 2 * Math.sqrt(half * half + th * th);
      }
      cf = area * t;
      linear = tb + th;

    } else if (shape === "stairs") {
      // Solid stepped flight modelled as a triangular prism (run/2 x rise)
      // plus a landing block. For N risers this equals the exact solid-step
      // volume w * d * h * N(N-1)/2, so no approximation is introduced.
      var run = num(d.run), rise = num(d.rise), sw = num(d.width);
      var plat = num(d.platform), platT = num(d.platformt) / 12;
      var flight = sw * (run / 2) * rise;
      var landing = sw * plat * platT;
      cf = flight + landing;
      area = sw * (run + plat);
      perim = 2 * (run + sw);
      linear = run + plat;

    } else {
      // rect and footing share the same geometry
      var L = num(d.length), W = num(d.width);
      area = L * W;
      cf = area * t;
      perim = 2 * (L + W);
      linear = L + W;
    }

    return {
      areaSqFt: area,
      volumeCuFt: cf,
      volumeCuYd: cf / CU_FT_PER_YD,
      perimeterFt: perim,
      linearFt: linear
    };
  }

  /**
   * Sum a list of components into one plan area.
   * Each component is { shape, dims } where dims uses the same units as
   * volume(). Perimeter is the SUM of component perimeters — shared edges
   * between adjacent components are counted twice, because each component
   * still needs its own form on that edge unless it is cast in place.
   */
  function volumeCustom(components) {
    var area = 0, cf = 0, perim = 0, linear = 0;
    (components || []).forEach(function (c) {
      if (!c || !c.shape) return;
      var v = volume(c.shape, c.dims || {});
      area += v.areaSqFt;
      cf += v.volumeCuFt;
      perim += v.perimeterFt;
      linear += v.linearFt;
    });
    return {
      areaSqFt: area,
      volumeCuFt: cf,
      volumeCuYd: cf / CU_FT_PER_YD,
      perimeterFt: perim,
      linearFt: linear
    };
  }

  /**
   * Gravel base volume for a given plan area and base depth.
   * @param areaSqFt plan area in square feet
   * @param depthIn  compacted base depth in inches
   */
  function gravelVolume(areaSqFt, depthIn) {
    var cuFt = areaSqFt * (num(depthIn) / 12);
    return { volumeCuFt: cuFt, volumeCuYd: cuFt / CU_FT_PER_YD };
  }

  /* ---------- Aggregates: bulk density, 2026 pricing, coverage ----------
     Density is pounds per cubic foot of loose, placed material. Price is
     either per ton (stone, sand) or per cubic yard (mulch, topsoil), which
     is how each material is actually sold. */
  var AGGREGATES = {
    "crushed-stone": { label: "Crushed stone (3/4 in)", density: 100, priceUnit: "ton", price: [34, 48, 68] },
    "pea-gravel": { label: "Pea gravel (3/8 in)", density: 105, priceUnit: "ton", price: [52, 72, 98] },
    "sand": { label: "Sand (masonry or fill)", density: 100, priceUnit: "ton", price: [24, 34, 50] },
    "road-base": { label: "Road base / crushed rock", density: 100, priceUnit: "ton", price: [28, 40, 58] },
    "slate": { label: "Flagstone / slate", density: 120, priceUnit: "ton", price: [180, 320, 520] },
    "mulch": { label: "Bark mulch", density: 38, priceUnit: "yd3", price: [28, 38, 55] },
    "topsoil": { label: "Topsoil", density: 90, priceUnit: "yd3", price: [30, 42, 62] }
  };

  /** Loose aggregate weight in tons from a volume in cubic feet. */
  function aggregateTons(cuFt, density) {
    return (num(cuFt) * num(density)) / 2000;
  }
  /** Square feet one ton of aggregate covers at a given depth. */
  function aggregateCoverageSqFt(tons, density, depthIn) {
    var t = num(depthIn);
    if (t <= 0) return 0;
    return (num(tons) * 2000) / num(density) / (t / 12);
  }
  /** Material cost band for a volume of aggregate. */
  function aggregateCost(cuFt, key, wastePct) {
    var mat = AGGREGATES[key] || AGGREGATES["crushed-stone"];
    var w = 1 + num(wastePct) / 100;
    var tons = aggregateTons(cuFt, mat.density);
    var yd3 = num(cuFt) / CU_FT_PER_YD;
    var qty = mat.priceUnit === "ton" ? tons : yd3 * w;
    return {
      material: mat,
      tons: tons,
      yd3: yd3,
      qty: qty,
      unit: mat.priceUnit,
      low: mat.price[0] * qty,
      typ: mat.price[1] * qty,
      high: mat.price[2] * qty
    };
  }

  /* ---------- Masonry: mortar mix, units, bag yields ---------- */
  var MORTAR_UNITS = {
    cmu8: { label: "Standard CMU 8x8x16", ft3: 0.5, perSqFt: 1.125 },
    cmu6: { label: "6x6x16 CMU", ft3: 0.42, perSqFt: 1.5 },
    cmu4: { label: "4x8x16 CMU", ft3: 0.29, perSqFt: 2.25 },
    brick: { label: "Modular brick 3-5/8 x 2-1/4 x 8", ft3: 0.0227, perSqFt: 6.75 }
  };
  // Wet mortar volume yielded by one bag of dry mix.
  var MORTAR_BAGS = { 40: 0.4, 50: 0.5, 60: 0.6, 80: 0.8 };
  var MORTAR_BAG_PRICE = {
    40: [5.5, 7.0, 9.5],
    50: [6.5, 8.25, 11.0],
    60: [7.5, 9.5, 13.0],
    80: [9.5, 12.5, 16.0]
  };
  // Ratio of cement to sand. A richer mix yields slightly less per bag.
  var MORTAR_RATIOS = {
    "1-3": { label: "1:3 — rich, Type S / N", yield: 0.95 },
    "1-4": { label: "1:4 — standard Type N", yield: 1.0 },
    "1-5": { label: "1:5 — leaner, more sand", yield: 1.04 },
    "1-6": { label: "1:6 — very lean, bedding only", yield: 1.07 },
    premixed: { label: "Premixed bagged mortar", yield: 1.0 }
  };
  /** Mortar needed for a wall area, and the units it will bed. */
  function mortarForArea(areaSqFt, unitKey, ratioKey, bagSize, wastePct) {
    var unit = MORTAR_UNITS[unitKey] || MORTAR_UNITS.cmu8;
    var ratio = MORTAR_RATIOS[ratioKey] || MORTAR_RATIOS["1-4"];
    var w = 1 + num(wastePct) / 100;
    var units = Math.ceil(areaSqFt * unit.perSqFt * w);
    var cuFt = units * unit.ft3;
    var yieldFt3 = MORTAR_BAGS[bagSize] * ratio.yield;
    var bags = Math.ceil(cuFt / yieldFt3);
    var price = MORTAR_BAG_PRICE[bagSize];
    return {
      unit: unit,
      ratio: ratio,
      units: units,
      cuFt: cuFt,
      cuYd: cuFt / CU_FT_PER_YD,
      bags: bags,
      yieldFt3: yieldFt3,
      costLow: price[0] * bags,
      costTyp: price[1] * bags,
      costHigh: price[2] * bags
    };
  }

  /* ---------- Mix design: material per cubic yard of concrete ----------
     Standard proportions by design strength, from published mix-design
     tables (ACI 211.1 / PCA). Cement is in 94 lb bags; sand and coarse
     aggregate are LOOSE measured cubic yards — what you actually buy and
     what a shovel measures; water in gallons; w/c by weight. */
  var MIX_DESIGN = {
    2000: { bags: 4.1, sand: 0.56, coarse: 0.60, wc: 0.58, ratio: "1:3:3", name: "4-bag mix", use: "Footings, steps, light residential work" },
    2500: { bags: 4.6, sand: 0.54, coarse: 0.58, wc: 0.53, ratio: "1:2:4", name: "5-bag mix", use: "Blast walls, block walls, general slabs" },
    3000: { bags: 6.0, sand: 0.52, coarse: 0.57, wc: 0.48, ratio: "1:2:3", name: "6-bag mix", use: "Slabs, footings, driveways — the default" },
    3500: { bags: 6.6, sand: 0.50, coarse: 0.55, wc: 0.46, ratio: "1:1.8:2.5", name: "6.5-bag mix", use: "Structural slabs, columns, walls" },
    4000: { bags: 7.4, sand: 0.49, coarse: 0.53, wc: 0.44, ratio: "1:1:2", name: "7.5-bag mix", use: "Heavy structural, high load" },
    5000: { bags: 8.7, sand: 0.46, coarse: 0.50, wc: 0.42, ratio: "1:1:1.5", name: "8.5-bag mix", use: "Precast, special structural work" },
    6000: { bags: 10.2, sand: 0.42, coarse: 0.47, wc: 0.39, ratio: "1:1:1", name: "10-bag mix", use: "High-performance structural concrete" }
  };
  var CEMENT_BAG_PRICE = [9.5, 12.5, 16.0];
  var CEMENT_BAG_CUFT = 0.60;      // 94 lb bag of Portland cement
  var SAND_LB_PER_YD3 = 2700;      // loose
  var GRAVEL_LB_PER_YD3 = 2800;    // loose
  var LB_PER_GAL = 8.34;
  /** Materials for a volume of concrete at a design strength. */
  function mixDesign(cuYd, psi, wastePct) {
    var d = MIX_DESIGN[psi] || MIX_DESIGN[3000];
    var w = 1 + num(wastePct) / 100;
    var yd = num(cuYd) * w;
    var bags = Math.ceil(yd * d.bags);
    var sandYd = yd * d.sand;
    var coarseYd = yd * d.coarse;
    var cementLb = bags * 94;
    // Water is derived from the ACTUAL cement weight so the mix always lands
    // on the target water-cement ratio, even once the bag count is rounded
    // up to a whole bag.
    var water = (d.wc * cementLb) / LB_PER_GAL;
    var sandLb = sandYd * SAND_LB_PER_YD3;
    var gravelLb = coarseYd * GRAVEL_LB_PER_YD3;
    // Volume ratio, normalised so the cement term is 1.
    var cementCuFt = bags * CEMENT_BAG_CUFT;
    var sandCuFt = sandYd * 27;
    var gravelCuFt = coarseYd * 27;
    var costLow = bags * CEMENT_BAG_PRICE[0] + (sandLb / 2000) * AGGREGATES.sand.price[0] + (gravelLb / 2000) * AGGREGATES["road-base"].price[0];
    var costTyp = bags * CEMENT_BAG_PRICE[1] + (sandLb / 2000) * AGGREGATES.sand.price[1] + (gravelLb / 2000) * AGGREGATES["road-base"].price[1];
    var costHigh = bags * CEMENT_BAG_PRICE[2] + (sandLb / 2000) * AGGREGATES.sand.price[2] + (gravelLb / 2000) * AGGREGATES["road-base"].price[2];
    return {
      design: d,
      psi: psi,
      yd: yd,
      bags: bags,
      sandYd: sandYd,
      coarseYd: coarseYd,
      water: water,
      cementLb: cementLb,
      sandLb: sandLb,
      gravelLb: gravelLb,
      cementCuFt: cementCuFt,
      sandCuFt: sandCuFt,
      gravelCuFt: gravelCuFt,
      volRatio: [1, sandCuFt / cementCuFt, gravelCuFt / cementCuFt],
      weightRatio: [cementLb, sandLb, gravelLb],
      wc: (water * LB_PER_GAL) / cementLb,
      costLow: costLow,
      costTyp: costTyp,
      costHigh: costHigh
    };
  }

  /* ---------- Slab thickness rules of thumb ----------
     Minimum and maximum recommended thickness in inches by application,
     before load and soil adjustments. */
  var THICKNESS_RULES = {
    sidewalk: { label: "Sidewalk / walkway", min: 4, max: 4, rebar: "#3 @ 18 in o.c. or 6x6 mesh", psi: 3000 },
    patio: { label: "Patio / terrace", min: 4, max: 5, rebar: "#3 @ 18 in o.c. or 6x6 mesh", psi: 3000 },
    shed: { label: "Shed / AC pad", min: 4, max: 5, rebar: "6x6 welded wire mesh", psi: 3000 },
    steps: { label: "Steps / stoop", min: 4, max: 4, rebar: "#3 @ 18 in o.c.", psi: 3000 },
    garage: { label: "Garage floor slab", min: 5, max: 6, rebar: "#3 @ 18 in o.c.", psi: 4000 },
    driveway: { label: "Driveway (cars)", min: 5, max: 6, rebar: "#3 @ 18 in o.c.", psi: 4000 },
    drivewayHeavy: { label: "Driveway (trucks, RV, boat)", min: 6, max: 8, rebar: "#4 @ 12 in o.c.", psi: 4000 },
    rv: { label: "RV / trailer pad", min: 6, max: 8, rebar: "#4 @ 12 in o.c.", psi: 4000 },
    commercial: { label: "Commercial / warehouse floor", min: 6, max: 8, rebar: "#5 @ 12 in o.c.", psi: 4000 },
    post: { label: "Post / pole footing", min: 8, max: 12, rebar: "#4 @ 12 in o.c.", psi: 3000 }
  };
  // Soil bearing capacity in psf, used to flag thin slabs on weak ground.
  var THICKNESS_SOILS = {
    poor: { label: "Poor — fill, clay, or recently disturbed", psf: 1500 },
    fair: { label: "Fair — firm loam, some compaction", psf: 2000 },
    good: { label: "Good — compacted sand or gravel", psf: 3000 },
    rock: { label: "Excellent — competent rock", psf: 4000 }
  };
  /**
   * Recommend a slab thickness.
   * @param appKey  one of THICKNESS_RULES
   * @param loadPsf extra design load in psf (vehicles, equipment)
   * @param soilKey one of THICKNESS_SOILS
   */
  function recommendThickness(appKey, loadPsf, soilKey) {
    var rule = THICKNESS_RULES[appKey] || THICKNESS_RULES.patio;
    var soil = THICKNESS_SOILS[soilKey] || THICKNESS_SOILS.fair;
    var min = rule.min, max = rule.max;
    var warnings = [];
    var consult = false;

    if (loadPsf > 0) {
      if (loadPsf > 150) {
        min = Math.max(min, 6);
        max = Math.max(max, 8);
        warnings.push("A design load of " + Math.round(loadPsf) + " psf is above what a residential slab is normally detailed for. A thicker slab helps, but a concentrated load of this size belongs to a structural engineer.");
        consult = true;
      } else if (loadPsf > 100) {
        min = Math.max(min, 6);
        max = Math.max(max, 8);
        warnings.push("Heavier loads (" + Math.round(loadPsf) + " psf) want the thicker end of the range and closer reinforcement spacing.");
      } else if (loadPsf > 50) {
        min = Math.max(min, 5);
        max = Math.max(max, 6);
      }
    }
    if (soil.psf < 2000) {
      min = Math.max(min, 5);
      max = Math.max(max, 7);
      warnings.push("On " + soil.label.toLowerCase() + " the subgrade only carries about " + soil.psf + " psf. Add a compacted gravel base, or thicken the slab to spread the load.");
    }
    if (min > max) max = min;
    return {
      rule: rule, soil: soil, min: min, max: max,
      warnings: warnings, consult: consult,
      rebar: rule.rebar, psi: rule.psi
    };
  }

  /* ---------- Rebar: lap splice and stick count ---------- */
  var BAR_DIAMETER = { 3: 0.375, 4: 0.5, 5: 0.625, 6: 0.75, 8: 1.0 };
  /** Development length = 40 x bar diameter, in inches (ACI bar lap splice). */
  function lapSplice(barSize, multiple) {
    var d = BAR_DIAMETER[barSize] || BAR_DIAMETER[4];
    var m = num(multiple, 40) || 40;
    return { inches: d * m, feet: (d * m) / 12, diameter: d, multiple: m };
  }
  /** How many splices a run of a given length needs at a given lap length. */
  function spliceCount(runFt, lapFt, stickFt) {
    var stick = num(stickFt, 20);
    if (stick <= 0) return 0;
    var perStick = Math.max(0, Math.floor((stick - lapFt) / stick) + 1);
    return Math.max(0, Math.ceil(num(runFt) / stick) - 1) + (num(runFt) > stick ? perStick - 1 : 0);
  }

  /* ---------- Sonotube (cardboard concrete form) ---------- */
  var SONOTUBE_SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 30, 36];
  /** Volume of one cylinder in cubic feet and cubic yards. */
  function sonotubeVolume(diameterIn, heightFt) {
    var r = num(diameterIn) / 2 / 12; // feet
    var cuFt = Math.PI * r * r * num(heightFt);
    return { cuFt: cuFt, cuYd: cuFt / CU_FT_PER_YD };
  }

  /* ---------- Curing time ----------
     Base times at 70 F. Temperature scales the rate: below 60 F concrete
     gains strength slowly, above 80 F it sets faster but cures slower in
     the shade. */
  var CURING = {
    walkOn: { 3: 24, 4: 36, 5: 48, 6: 60, 8: 84, 10: 108 },   // hours at 70 F
    driveOn: { 3: 7, 4: 7, 5: 10, 6: 10, 8: 14, 10: 14 },        // days at 70 F
    full: 28,                                                    // days to full strength
    highEarly: { walkOn: 18, driveOn: 5 }
  };
  /** Temperature multiplier on curing times. */
  function curingTempFactor(tempF) {
    // Round to the nearest degree F before banding. The bands are coarse, and
    // a temperature that has been round-tripped through Celsius (70 F ->
    // 21 C -> 69.8 F) has to land in the same band as the original.
    var t = Math.round(num(tempF, 70));
    if (t >= 95) return 1.35;   // hot weather: set fast, cure slow
    if (t >= 85) return 1.12;
    if (t >= 70) return 1.0;
    if (t >= 60) return 1.12;
    if (t >= 50) return 1.28;
    if (t >= 40) return 1.6;
    return 2.2;                 // below 40 F: not curing properly at all
  }
  /** Walk-on, drive-on and full-cure times adjusted for thickness and heat. */
  function curingTimes(thicknessIn, tempF, highEarly) {
    var t = num(thicknessIn, 4);
    var keys = Object.keys(CURING.walkOn).map(Number).sort(function (a, b) { return a - b; });
    var base = 4;
    for (var i = 0; i < keys.length; i++) {
      // A hair of tolerance so a value that round-tripped through centimetres
      // (4 in -> 10.16 cm -> 4.000000000000001 in) still lands in its bucket.
      if (t >= keys[i] - 1e-6) base = keys[i];
    }
    var factor = curingTempFactor(tempF);
    var walkH = CURING.walkOn[base] * factor;
    var driveD = CURING.driveOn[base] * (factor >= 1 ? factor : 1 + (factor - 1) * 0.4);
    var fullD = CURING.full * (factor >= 1 ? 1 + (factor - 1) * 0.25 : 1 + (factor - 1) * 0.5);
    if (highEarly) {
      walkH = CURING.highEarly.walkOn * factor;
      driveD = CURING.highEarly.driveOn * (factor >= 1 ? factor : 1 + (factor - 1) * 0.4);
    }
    var temp = Math.round(num(tempF, 70));
    var band = temp >= 95 ? "hot" : temp >= 85 ? "warm" : temp >= 50 ? "normal" : temp >= 40 ? "cool" : "cold";
    return {
      walkHours: Math.round(walkH),
      walkDays: Math.max(1, Math.ceil(walkH / 24)),
      driveDays: Math.ceil(driveD),
      fullDays: Math.ceil(fullD),
      factor: factor,
      band: band,
      base: base,
      highEarly: !!highEarly,
      temp: temp
    };
  }

  /* ---------- Steps ---------- */
  /**
   * Volume of a flight of steps. Each step i is i x rise deep, so the
   * profile is a stack of wedges: run x width x rise x (1 + 2 + ... + n).
   */
  function stepsVolume(steps, riseIn, runIn, widthFt, landingLenFt, landingWidFt, landingThickIn) {
    var n = Math.max(0, Math.round(num(steps)));
    var r = num(riseIn) / 12;   // feet
    var t = num(runIn) / 12;
    var w = num(widthFt);
    var perStep = r * t * w;
    var flight = perStep * (n * (n + 1)) / 2;
    var landing = num(landingLenFt) * num(landingWidFt) * (num(landingThickIn) / 12);
    return {
      perStep: perStep,
      flight: flight,
      landing: landing,
      total: flight + landing,
      cuYd: (flight + landing) / CU_FT_PER_YD
    };
  }

  /* ---------- Weight and load ---------- */
  var CONCRETE_DENSITY = 150;   // lb per cubic foot, normal weight
  var CONCRETE_WEIGHTS = {
    lightweight: { label: "Lightweight (110 pcf)", density: 110 },
    normal: { label: "Normal weight (150 pcf)", density: 150 },
    heavy: { label: "Heavy weight (240 pcf)", density: 240 }
  };
  // Allowable bearing capacity of the subgrade, pounds per square foot.
  var SOILS = {
    clay: { label: "Soft clay or silt", psf: 1500 },
    loam: { label: "Firm loam / fill", psf: 2000 },
    sand: { label: "Well-compacted sand", psf: 2500 },
    gravel: { label: "Compacted gravel", psf: 3000 },
    rock: { label: "Competent rock", psf: 4000 }
  };
  /** Weight of a concrete volume, and the load it puts on the subgrade. */
  function concreteLoad(cuFt, areaSqFt, density) {
    var d = num(density) || CONCRETE_DENSITY;
    var lbs = num(cuFt) * d;
    return {
      lbs: lbs,
      tons: lbs / 2000,
      psf: areaSqFt > 0 ? lbs / areaSqFt : 0
    };
  }

  /* ---------- Metric output helpers ---------- */
  var SQFT_PER_SQM = 10.763910417;
  var CUM_PER_CUFT = 0.0283168466;

  /** Square feet -> square metres. */
  function sqFtToSqM(sqft) { return num(sqft) / SQFT_PER_SQM; }
  /** Cubic feet -> cubic metres. */
  function cuFtToCuM(cuft) { return num(cuft) * CUM_PER_CUFT; }
  /** Cubic yards -> cubic metres. */
  function cuYdToCuM(cuyd) { return num(cuyd) * 27 * CUM_PER_CUFT; }

  /* ---------- Bags ---------- */
  function bagCount(cuFt, bagSize, wastePct) {
    var w = 1 + num(wastePct) / 100;
    var yieldFt3 = BAG_YIELD[bagSize];
    if (!yieldFt3) return 0;
    return Math.ceil((cuFt * w) / yieldFt3);
  }
  function bagsForAllSizes(cuFt, wastePct) {
    return {
      40: bagCount(cuFt, 40, wastePct),
      50: bagCount(cuFt, 50, wastePct),
      60: bagCount(cuFt, 60, wastePct),
      80: bagCount(cuFt, 80, wastePct)
    };
  }
  function bagsPerYard(bagSize) {
    return Math.round(CU_FT_PER_YD / BAG_YIELD[bagSize]);
  }

  /* ---------- Coverage ---------- */
  // One cubic yard spreads over 324 / thickness_in sq ft.
  function coveragePerYard(thicknessIn) {
    var t = num(thicknessIn);
    if (t <= 0) return 0;
    return round(CU_FT_PER_YD / (t / 12), 1);
  }

  /* ---------- Control joints ---------- */
  // Joint spacing in feet = thickness in inches x 2 to 3 (ACPA/industry rule),
  // capped at 15 ft. Returns linear feet of joint and number of joints.
  function controlJoints(areaSqFt, lengthFt, widthFt, thicknessIn) {
    var t = num(thicknessIn);
    if (t <= 0 || areaSqFt <= 0) return { jointFt: 0, joints: 0, spacingFt: 0 };
    var spacing = Math.min(t * 2.5, 15); // ~2.5x thickness, 15 ft max
    if (spacing < 5) spacing = 5;
    var joints = Math.max(0, Math.ceil(lengthFt / spacing) + Math.ceil(widthFt / spacing) - 2);
    var jointFt = joints * lengthFt;
    return { jointFt: jointFt, joints: joints, spacingFt: round(spacing, 1) };
  }

  /* ---------- Main cost model ---------- */
  /**
   * input: {
   *   shape, length, width, thickness, length2, width2, diameter,
   *   quantity, wastePct, region, psi, reinforcement, finish,
   *   readyMixPrice (override or null), bagPrice80, deliveryFee, shortLoadFee,
   *   pumpTruck (bool), includeBase, baseDepth, includeSitePrep, includeSealer,
   *   planMinYards (plant minimum, default 4)
   * }
   */
  function estimate(input) {
    var i = input || {};
    var region = REGIONS[i.region] || REGIONS.national;
    var qty = Math.max(1, Math.round(num(i.quantity, 1)));
    var wastePct = num(i.wastePct, 10);
    var thickness = num(i.thickness, 4);

    var v = volume(i.shape || "rect", i);
    var area = v.areaSqFt * qty;
    var cuFt = v.volumeCuFt * qty;
    var cuYd = v.volumeCuYd * qty;
    var perimeter = v.perimeterFt * qty;

    var orderYd = cuYd * (1 + wastePct / 100);
    // Ready-mix is sold in quarter-yard increments.
    var orderYdRounded = Math.ceil(orderYd * 4) / 4;

    // ---- Price selection (auto from PSI + region, overridable) ----
    var psi = num(i.psi, 3000);
    var rmBand = PRICES.readyMix[psi] || PRICES.readyMix[3000];
    var rm = band(rmBand, region.readyMix);
    if (i.readyMixPrice != null && i.readyMixPrice !== "") {
      var ovr = num(i.readyMixPrice);
      rm = { low: ovr * 0.92, typ: ovr, high: ovr * 1.12 };
    }

    var deliveryBand = i.deliveryFee != null && i.deliveryFee !== ""
      ? { low: num(i.deliveryFee) * 0.8, typ: num(i.deliveryFee), high: num(i.deliveryFee) * 1.4 }
      : PRICES.delivery;
    var shortLoadBand = i.shortLoadFee != null && i.shortLoadFee !== ""
      ? { low: num(i.shortLoadFee) * 0.75, typ: num(i.shortLoadFee), high: num(i.shortLoadFee) * 1.5 }
      : PRICES.shortLoad;
    var pumpBand = PRICES.pumpTruck;

    var laborBand = band(PRICES.labor, region.labor);
    var baseBand = PRICES.gravelBase;
    var formsBand = PRICES.forms;
    var vbBand = PRICES.vaporBarrier;
    var reinfKey = REINFORCEMENT[i.reinforcement] ? i.reinforcement : "none";
    var reinfBand = reinfKey === "none" ? { low: 0, typ: 0, high: 0 } : PRICES[REINFORCEMENT[reinfKey].rate];
    var finishKey = FINISHES[i.finish] ? i.finish : "broom";
    var finishBand = PRICES.finish[finishKey];
    var cut = controlJoints(v.areaSqFt, num(i.length), num(i.width), thickness);
    var sawBand = PRICES.sawCut;
    var sawMinBand = PRICES.sawCutMin;
    var sealBand = PRICES.cureSeal;
    var prepBand = PRICES.sitePrep;

    var bagPriceBand = i.bagPrice80 != null && i.bagPrice80 !== ""
      ? { low: num(i.bagPrice80) * 0.85, typ: num(i.bagPrice80), high: num(i.bagPrice80) * 1.15 }
      : PRICES.bag80;

    // ---- Build line items ----
    // Each line: { key, label, detail, low, typ, high, show }
    var lines = [];

    lines.push({
      key: "concrete", label: "Ready-mix concrete",
      detail: round(orderYd, 2) + " yd³ @ $" + round(rm.typ, 2) + "/yd³ (" + psi + " PSI)",
      low: orderYd * rm.low, typ: orderYd * rm.typ, high: orderYd * rm.high, cls: "c1"
    });

    // Delivery: charged per load. A standard truck carries ~10 yd³.
    var truckCapacity = 10;
    var loads = Math.max(1, Math.ceil(orderYd / truckCapacity));
    lines.push({
      key: "delivery", label: "Concrete delivery",
      detail: loads + " load" + (loads > 1 ? "s" : "") + " @ $" + round(deliveryBand.typ) + "/load",
      low: loads * deliveryBand.low, typ: loads * deliveryBand.typ, high: loads * deliveryBand.high, cls: "c2"
    });

    // Short-load fee: applies when the order is under the plant's minimum.
    var planMin = num(i.planMinYards, 4);
    var shortApplies = orderYd < planMin;
    if (shortApplies) {
      lines.push({
        key: "shortload", label: "Short-load fee",
        detail: "order under " + planMin + " yd³ plant minimum",
        low: shortLoadBand.low, typ: shortLoadBand.typ, high: shortLoadBand.high, cls: "c6"
      });
    }

    if (i.pumpTruck) {
      lines.push({
        key: "pump", label: "Pump truck",
        detail: "boom pump for backyard or remote access",
        low: pumpBand.low, typ: pumpBand.typ, high: pumpBand.high, cls: "c6"
      });
    }

    if (i.includeSitePrep !== false) {
      lines.push({
        key: "prep", label: "Site prep & excavation",
        detail: "grading, compaction and minor excavation",
        low: area * prepBand.low, typ: area * prepBand.typ, high: area * prepBand.high, cls: "c2"
      });
    }

    if (i.includeBase !== false) {
      var baseDepth = num(i.baseDepth, 4);
      lines.push({
        key: "base", label: "Gravel sub-base",
        detail: baseDepth + " in compacted crushed stone",
        low: area * baseBand.low, typ: area * baseBand.typ, high: area * baseBand.high, cls: "c3"
      });
    }

    lines.push({
      key: "forms", label: "Forms & edge setup",
      detail: round(perimeter, 0) + " linear ft @ $" + round(formsBand.typ, 2) + "/lf",
      low: perimeter * formsBand.low, typ: perimeter * formsBand.typ, high: perimeter * formsBand.high, cls: "c4"
    });

    if (reinfKey !== "none") {
      lines.push({
        key: "rebar", label: "Reinforcement",
        detail: REINFORCEMENT[reinfKey].label + " @ $" + round(reinfBand.typ, 2) + "/sq ft",
        low: area * reinfBand.low, typ: area * reinfBand.typ, high: area * reinfBand.high, cls: "c3"
      });
    }

    lines.push({
      key: "vapor", label: "Vapor barrier",
      detail: "6 mil poly or 10 mil vapor retarder",
      low: area * vbBand.low, typ: area * vbBand.typ, high: area * vbBand.high, cls: "c4"
    });

    lines.push({
      key: "labor", label: "Placing & finishing labor",
      detail: "form, pour, screed, finish, float @ $" + round(laborBand.typ, 2) + "/sq ft",
      low: area * laborBand.low, typ: area * laborBand.typ, high: area * laborBand.high, cls: "c1"
    });

    if (finishBand.typ > 0) {
      lines.push({
        key: "finish", label: "Decorative finish",
        detail: FINISHES[finishKey] + " @ $" + round(finishBand.typ, 2) + "/sq ft",
        low: area * finishBand.low, typ: area * finishBand.typ, high: area * finishBand.high, cls: "c5"
      });
    }

    if (cut.joints > 0) {
      lines.push({
        key: "sawcut", label: "Control joints (saw cut)",
        detail: cut.joints + " joint" + (cut.joints > 1 ? "s" : "") + ", " + round(cut.spacingFt, 1) + " ft spacing",
        low: Math.max(cut.jointFt * sawBand.low, sawMinBand.low),
        typ: Math.max(cut.jointFt * sawBand.typ, sawMinBand.typ),
        high: Math.max(cut.jointFt * sawBand.high, sawMinBand.high), cls: "c4"
      });
    }

    if (i.includeSealer !== false) {
      lines.push({
        key: "seal", label: "Curing compound & sealer",
        detail: "cure + protective seal @ $" + round(sealBand.typ, 2) + "/sq ft",
        low: area * sealBand.low, typ: area * sealBand.typ, high: area * sealBand.high, cls: "c4"
      });
    }

    // ---- Totals ----
    var total = { low: 0, typ: 0, high: 0 };
    lines.forEach(function (l) { total.low += l.low; total.typ += l.typ; total.high += l.high; });

    var perSqFt = {
      low: area > 0 ? total.low / area : 0,
      typ: area > 0 ? total.typ / area : 0,
      high: area > 0 ? total.high / area : 0
    };

    // ---- Bagged alternative ----
    var bags = bagsForAllSizes(cuFt, wastePct);
    var bagCost = {
      low: bags[80] * bagPriceBand.low,
      typ: bags[80] * bagPriceBand.typ,
      high: bags[80] * bagPriceBand.high
    };
    // Ready-mix material only, for a like-for-like material comparison
    var readyMixMaterial = {
      low: orderYd * rm.low + loads * deliveryBand.low + (shortApplies ? shortLoadBand.low : 0),
      typ: orderYd * rm.typ + loads * deliveryBand.typ + (shortApplies ? shortLoadBand.typ : 0),
      high: orderYd * rm.high + loads * deliveryBand.high + (shortApplies ? shortLoadBand.high : 0)
    };

    // ---- Weight ----
    var weightLbs = cuFt * 150; // normal weight concrete ~150 lb/ft3

    return {
      input: i,
      shape: i.shape || "rect",
      quantity: qty,
      areaSqFt: area,
      perimeterFt: perimeter,
      volumeCuFt: cuFt,
      volumeCuYd: cuYd,
      orderCuYd: orderYd,
      orderCuYdRounded: orderYdRounded,
      wastePct: wastePct,
      thickness: thickness,
      coveragePerYard: coveragePerYard(thickness),
      bags: bags,
      bagsPerYard: { 40: bagsPerYard(40), 60: bagsPerYard(60), 80: bagsPerYard(80) },
      weightLbs: weightLbs,
      loads: loads,
      truckCapacity: truckCapacity,
      shortLoadApplies: shortApplies,
      planMinYards: planMin,
      joints: cut,
      lines: lines,
      totals: total,
      perSqFt: perSqFt,
      bagCost: bagCost,
      readyMixMaterial: readyMixMaterial,
      pricePerYd: rm,
      region: region,
      // Flag: bagged material is cheaper than delivered ready-mix
      bagsCheaper: bagCost.typ < readyMixMaterial.typ
    };
  }

  /* ---------- Comparison helper: ready-mix vs bags ---------- */
  function compareOptions(est) {
    var bagTotal = est.bagCost.typ;
    var rmTotal = est.readyMixMaterial.typ;
    return {
      bags: bagTotal,
      readyMix: rmTotal,
      cheaper: bagTotal < rmTotal ? "bags" : "readyMix",
      difference: Math.abs(bagTotal - rmTotal),
      breakevenYd: (function () {
        // Solve for the yardage where bags and ready-mix material cost match.
        var bagPerYd = est.bagsPerYard[80] * est.pricePerYd.typ; // bags per yd x $/bag approx
        return bagPerYd > 0 ? round(rmTotal / Math.max(0.01, bagPerYd), 2) : null;
      })()
    };
  }

  /* ---------- Reference tables (used by the cost-per-sq-ft page) ---------- */
  function thicknessTable(pricePerYd) {
    var p = pricePerYd || 155;
    var rows = [];
    [3, 4, 5, 6, 8].forEach(function (t) {
      var ydPerSqFt = (t / 12) / 27;
      rows.push({
        thickness: t,
        ydPerSqFt: ydPerSqFt,
        coverage: coveragePerYard(t),
        materialPerSqFt: ydPerSqFt * p,
        materialWithWaste: ydPerSqFt * p * 1.1
      });
    });
    return rows;
  }

  function sizeTable(pricePerSqFt, thickness) {
    var sizes = [
      { label: "8 x 8", l: 8, w: 8 }, { label: "10 x 10", l: 10, w: 10 },
      { label: "12 x 12", l: 12, w: 12 }, { label: "10 x 20", l: 10, w: 20 },
      { label: "20 x 20", l: 20, w: 20 }, { label: "20 x 24", l: 20, w: 24 },
      { label: "24 x 24", l: 24, w: 24 }, { label: "30 x 30", l: 30, w: 30 },
      { label: "30 x 50", l: 30, w: 50 }, { label: "40 x 60", l: 40, w: 60 }
    ];
    return sizes.map(function (s) {
      var area = s.l * s.w;
      var yd = area * (thickness / 12) / 27;
      return {
        label: s.label, area: area, cuYd: yd,
        bags80: Math.ceil(yd * 1.1 * est80PerYard()),
        low: area * pricePerSqFt * 0.75,
        typ: area * pricePerSqFt,
        high: area * pricePerSqFt * 1.25
      };
    });
  }
  function est80PerYard() { return bagsPerYard(80); }

  /* ---------- Export ---------- */
  global.PourCost = {
    PRICES: PRICES,
    SHAPES: SHAPES,
    REGIONS: REGIONS,
    PRESETS: PRESETS,
    REINFORCEMENT: REINFORCEMENT,
    FINISHES: FINISHES,
    BAG_YIELD: BAG_YIELD,
    M_TO_FT: M_TO_FT,
    CM_TO_IN: CM_TO_IN,
    AGGREGATES: AGGREGATES,
    MORTAR_UNITS: MORTAR_UNITS,
    MORTAR_BAGS: MORTAR_BAGS,
    MORTAR_BAG_PRICE: MORTAR_BAG_PRICE,
    MORTAR_RATIOS: MORTAR_RATIOS,
    MIX_DESIGN: MIX_DESIGN,
    CEMENT_BAG_CUFT: CEMENT_BAG_CUFT,
    THICKNESS_RULES: THICKNESS_RULES,
    THICKNESS_SOILS: THICKNESS_SOILS,
    BAR_DIAMETER: BAR_DIAMETER,
    SONOTUBE_SIZES: SONOTUBE_SIZES,
    CURING: CURING,
    CONCRETE_DENSITY: CONCRETE_DENSITY,
    CONCRETE_WEIGHTS: CONCRETE_WEIGHTS,
    SOILS: SOILS,
    volume: volume,
    volumeCustom: volumeCustom,
    gravelVolume: gravelVolume,
    aggregateTons: aggregateTons,
    aggregateCoverageSqFt: aggregateCoverageSqFt,
    aggregateCost: aggregateCost,
    mortarForArea: mortarForArea,
    mixDesign: mixDesign,
    recommendThickness: recommendThickness,
    lapSplice: lapSplice,
    spliceCount: spliceCount,
    sonotubeVolume: sonotubeVolume,
    curingTempFactor: curingTempFactor,
    curingTimes: curingTimes,
    stepsVolume: stepsVolume,
    concreteLoad: concreteLoad,
    sqFtToSqM: sqFtToSqM,
    cuFtToCuM: cuFtToCuM,
    cuYdToCuM: cuYdToCuM,
    toFeet: toFeet,
    toInches: toInches,
    formatDim: formatDim,
    bagCount: bagCount,
    bagsForAllSizes: bagsForAllSizes,
    bagsPerYard: bagsPerYard,
    coveragePerYard: coveragePerYard,
    controlJoints: controlJoints,
    estimate: estimate,
    compareOptions: compareOptions,
    thicknessTable: thicknessTable,
    sizeTable: sizeTable,
    round: round,
    num: num
  };
})(typeof window !== "undefined" ? window : this);
