/* ==========================================================================
   PourCost build script
   - Injects shared header/footer partials
   - Injects the FAQ accordion (rendered server-side from faq.js)
   - Injects FAQPage + WebApplication + BreadcrumbList structured data
   - Injects breadcrumbs and the cookie-consent banner
   - Copies static assets
   - Generates sitemap.xml and robots.txt

   The OUTPUT is plain static HTML with no runtime dependency on this file:
   open docs/index.html straight from disk and it works. This script only
   exists so the header, footer, FAQ, schema and navigation are generated
   from one source and can never drift between pages.
   ========================================================================== */
import { readFile, writeFile, mkdir, readdir, rm, cp } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const SRC = path.join(__dirname, "src");
const OUT = path.join(__dirname, "docs");
const ASSETS = path.join(__dirname, "assets");
const PUBLIC = path.join(__dirname, "public");

const SITE_URL = "https://pourcost.com";
const SITE_NAME = "PourCost";
/* The sitemap's lastmod is the date the site was built. Set SOURCE_DATE_EPOCH
   to pin it for a reproducible build. */
const BUILD_DATE = process.env.SOURCE_DATE_EPOCH
  ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString().slice(0, 10)
  : new Date().toISOString().slice(0, 10);

/* ---------- Load the FAQ data (single source of truth) ----------
   faq.js is written for the browser: it assigns to `window` when present and
   to `this` (module.exports in CommonJS) otherwise. Requiring it directly
   therefore yields the same object the browser gets. */
const Faq = require(path.join(__dirname, "assets/js/faq.js")).PourCostFaq;

if (!Faq || !Faq.faqFor) {
  throw new Error("faq.js did not export PourCostFaq — check the IIFE global binding.");
}

/* ---------- Page metadata registry ----------
   One entry per page. `nav` controls whether the page appears in the
   Calculators dropdown; `group` is the dropdown section label. */
const PAGES = {
  "index": {
    file: "index.html",
    title: "Concrete Slab Cost Calculator — Installed Price in 2026",
    description:
      "Free concrete slab cost calculator. Get cubic yards, bag counts, and a full installed price breakdown — concrete, base, rebar, labor, and finishing — in seconds. 2026 U.S. pricing.",
    crumbs: [],
    nav: "Concrete Slab Cost",
    navDesc: "The full installed price, low / typical / high",
    scripts: ["assets/js/calc-main.js"]
  },

  /* ---- The eight core utilities ---- */
  "rebar-calculator": {
    file: "rebar-calculator.html",
    title: "Rebar Calculator — Linear Feet, Pieces & Cost for a Slab",
    description:
      "Free rebar calculator with a lap-splice take-off. Get bars in each direction, total linear feet, 20 ft sticks, lap splice length, rebar weight, chairs and cost for a concrete slab.",
    crumbs: [{ name: "Rebar Calculator", slug: "rebar-calculator.html" }],
    nav: "Rebar Calculator",
    navDesc: "Bars, linear feet, lap splice, sticks and cost",
    group: "Reinforcement & structure",
    scripts: ["assets/js/calc-rebar.js"]
  },
  "mix-ratio-calculator": {
    file: "mix-ratio-calculator.html",
    title: "Concrete Mix Ratio Calculator — Cement, Sand & Gravel | PourCost",
    description:
      "Free concrete mix ratio calculator. Enter a volume and design strength and get cement bags, sand and gravel by volume and weight, the water-cement ratio and total water.",
    crumbs: [{ name: "Mix Ratio Calculator", slug: "mix-ratio-calculator.html" }],
    nav: "Mix Ratio Calculator",
    navDesc: "Proportions, w/c ratio, bags, sand and gravel",
    group: "Mixing & materials",
    scripts: ["assets/js/calc-mix-ratio.js"]
  },
  "slab-thickness-calculator": {
    file: "slab-thickness-calculator.html",
    title: "Concrete Slab Thickness Calculator — How Thick Should It Be?",
    description:
      "Free concrete slab thickness calculator. Get the recommended thickness in inches and millimetres for a patio, shed, driveway, RV pad or garage floor, with load and soil warnings.",
    crumbs: [{ name: "Slab Thickness Calculator", slug: "slab-thickness-calculator.html" }],
    nav: "Slab Thickness Calculator",
    navDesc: "Recommended thickness by use, load and soil",
    group: "Design & detailing",
    scripts: ["assets/js/calc-thickness.js"]
  },
  "bag-calculator": {
    file: "bag-calculator.html",
    title: "Concrete Bag Calculator — 40, 50, 60 & 80 lb Bags Compared",
    description:
      "Free concrete bag calculator. Compare 40, 50, 60 and 80 lb bags: how many you need, total weight, cost per bag, cost per cubic yard, and when ready-mix is cheaper.",
    crumbs: [{ name: "Bag Calculator", slug: "bag-calculator.html" }],
    nav: "Bag Calculator",
    navDesc: "Bag counts, weight and cost at every bag size",
    group: "Mixing & materials",
    scripts: ["assets/js/calc-bag.js"]
  },
  "sonotube-calculator": {
    file: "sonotube-calculator.html",
    title: "Sonotube Calculator — Volume, Bags & Cost for Round Columns",
    description:
      "Free sonotube calculator. Get the concrete volume per tube and total, 40/50/60/80 lb bag counts, ready-mix volume, cost comparison and bracing notes for round columns.",
    crumbs: [{ name: "Sonotube Calculator", slug: "sonotube-calculator.html" }],
    nav: "Sonotube Calculator",
    navDesc: "Round column volume, footing, bags and bracing",
    group: "Reinforcement & structure",
    scripts: ["assets/js/calc-sonotube.js"]
  },
  "control-joint-calculator": {
    file: "control-joint-calculator.html",
    title: "Control Joint Spacing Calculator — How Far Apart for a Slab?",
    description:
      "Free control joint spacing calculator. Get the recommended joint spacing, how many joints each direction, a joint layout diagram and the difference between control and expansion joints.",
    crumbs: [{ name: "Control Joint Calculator", slug: "control-joint-calculator.html" }],
    nav: "Control Joint Spacing",
    navDesc: "Joint spacing, count and a layout diagram",
    group: "Design & detailing",
    scripts: ["assets/js/calc-joints.js"]
  },
  "steps-calculator": {
    file: "steps-calculator.html",
    title: "Concrete Steps Calculator — Volume, Bags & Rebar for a Flight",
    description:
      "Free concrete steps calculator. Get the concrete volume per step and total, bag counts, rebar requirement, formwork notes and cost for a flight of steps with a landing.",
    crumbs: [{ name: "Steps Calculator", slug: "steps-calculator.html" }],
    nav: "Steps Calculator",
    navDesc: "Per-step volume, landing, rebar and formwork",
    group: "Design & detailing",
    scripts: ["assets/js/calc-steps.js"]
  },
  "curing-time-calculator": {
    file: "curing-time-calculator.html",
    title: "Concrete Curing Time Calculator — When Can You Walk or Drive On It?",
    description:
      "Free concrete curing time calculator. Get walk-on and drive-on times adjusted for slab thickness and ambient temperature, plus hot and cold weather warnings.",
    crumbs: [{ name: "Curing Time Calculator", slug: "curing-time-calculator.html" }],
    nav: "Curing Time Calculator",
    navDesc: "Walk-on, drive-on and full cure by temperature",
    group: "Mixing & materials",
    scripts: ["assets/js/calc-curing.js"]
  },

  /* ---- Supporting calculators ---- */
  "concrete-calculator": {
    file: "concrete-calculator.html",
    title: "Concrete Calculator — Cubic Yards, Bags & Volume (2026)",
    description:
      "Free concrete calculator for slabs, L-shapes, and round pads. Convert dimensions to cubic yards, cubic feet, and 40/60/80 lb bag counts with a waste allowance.",
    crumbs: [{ name: "Concrete Calculator", slug: "concrete-calculator.html" }],
    nav: "Volume & Bags",
    navDesc: "Cubic yards, cubic feet and bag counts",
    group: "Mixing & materials",
    scripts: ["assets/js/calc-volume.js"]
  },
  "concrete-weight-calculator": {
    file: "concrete-weight-calculator.html",
    title: "Concrete Weight Calculator — Slab Weight, Load & Soil Bearing",
    description:
      "Free concrete weight calculator. Find the weight of your slab in pounds and tons, the load per square foot, and whether your subgrade can carry it.",
    crumbs: [{ name: "Concrete Weight Calculator", slug: "concrete-weight-calculator.html" }],
    nav: "Weight & Ground Load",
    navDesc: "Slab weight, load per sq ft, soil bearing",
    group: "Design & detailing",
    scripts: ["assets/js/calc-weight.js"]
  },
  "gravel-calculator": {
    file: "gravel-calculator.html",
    title: "Gravel Calculator — How Much Gravel, Sand & Mulch Do I Need?",
    description:
      "Free gravel calculator. Get the volume, weight in tons, coverage per ton and 2026 cost for crushed stone, pea gravel, sand, road base, mulch and topsoil.",
    crumbs: [{ name: "Gravel Calculator", slug: "gravel-calculator.html" }],
    nav: "Gravel & Mulch",
    navDesc: "Volume, tons, coverage and price for aggregates",
    group: "Mixing & materials",
    scripts: ["assets/js/calc-gravel.js"]
  },
  "mortar-calculator": {
    file: "mortar-calculator.html",
    title: "Mortar Calculator — How Much Mortar for a Block or Brick Wall?",
    description:
      "Free mortar calculator for CMU and brick walls. Get the number of blocks or bricks, the mortar volume in cubic feet and yards, bags of mortar mix, and 2026 cost.",
    crumbs: [{ name: "Mortar Calculator", slug: "mortar-calculator.html" }],
    nav: "Mortar Calculator",
    navDesc: "Blocks, bricks, mortar volume and bags",
    group: "Masonry",
    scripts: ["assets/js/calc-mortar.js"]
  },

  /* ---- Cost guides ---- */
  "cost-per-square-foot": {
    file: "cost-per-square-foot.html",
    title: "Concrete Cost Per Square Foot in 2026 — Full Breakdown",
    description:
      "What does concrete cost per square foot? 2026 installed pricing broken into concrete, labor, base, forms, rebar and finishing — with per-thickness and per-size tables.",
    crumbs: [{ name: "Cost Per Square Foot", slug: "cost-per-square-foot.html" }],
    nav: "Cost Per Square Foot",
    navDesc: "Installed price broken into every line item",
    group: "Cost guides",
    scripts: ["assets/js/calc-sqft.js"]
  },
  "ready-mix-vs-bags": {
    file: "ready-mix-vs-bags.html",
    title: "Ready-Mix vs Bags of Concrete — Which Is Cheaper?",
    description:
      "Compare ready-mix truck cost against bags of concrete for your pour. See the breakeven point, delivery and short-load fees, and total cost side by side.",
    crumbs: [{ name: "Ready-Mix vs Bags", slug: "ready-mix-vs-bags.html" }],
    nav: "Ready-Mix vs Bags",
    navDesc: "The breakeven point, side by side",
    group: "Cost guides",
    scripts: ["assets/js/calc-compare.js"]
  },
  "driveway-cost": {
    file: "driveway-cost.html",
    title: "Concrete Driveway Cost in 2026 — Per Square Foot & Total",
    description:
      "How much does a concrete driveway cost? 2026 installed pricing per square foot, total cost by driveway size, and what drives a quote up or down.",
    crumbs: [{ name: "Driveway Cost", slug: "driveway-cost.html" }],
    nav: "Driveway Cost",
    navDesc: "Per sq ft and total by driveway size",
    group: "Cost guides",
    scripts: ["assets/js/calc-driveway.js"]
  },
  "patio-cost": {
    file: "patio-cost.html",
    title: "Concrete Patio Cost in 2026 — Per Square Foot & Total",
    description:
      "How much does a concrete patio cost? 2026 pricing per square foot, total cost by patio size, and a line-item breakdown of what you are paying for.",
    crumbs: [{ name: "Patio Cost", slug: "patio-cost.html" }],
    nav: "Patio Cost",
    navDesc: "Per sq ft and total by patio size",
    group: "Cost guides",
    scripts: ["assets/js/calc-patio.js"]
  },

  /* ---- Trust, legal and hub pages ---- */
  "faq": {
    file: "faq.html",
    title: "Concrete Slab Cost FAQ — Every Question Answered (2026)",
    description:
      "Answers to the most-searched concrete questions: how much a slab costs per square foot, how many bags of concrete you need, how thick a slab should be, and what PSI to use.",
    crumbs: [{ name: "FAQ", slug: "faq.html" }],
    scripts: []
  },
  "about": {
    file: "about.html",
    title: "Concrete Pricing & Methodology — Where Our Numbers Come From",
    description:
      "How PourCost builds its 2026 concrete pricing model. Every rate, its source, the method behind the low/typical/high range, and how to make the estimate match your quote.",
    crumbs: [{ name: "About", slug: "about.html" }],
    scripts: []
  },
  "contact": {
    file: "contact.html",
    title: "Contact PourCost — Ask a Question or Report an Error",
    description:
      "Contact the PourCost team. Ask a question about a calculation, report an error or an out-of-date price, or suggest a calculator we should build.",
    crumbs: [{ name: "Contact", slug: "contact.html" }],
    scripts: []
  },
  "privacy": {
    file: "privacy.html",
    title: "Privacy Policy — PourCost",
    description:
      "How PourCost handles your data, what cookies and third-party advertising we use, how to opt out of personalised ads, and how to exercise your GDPR and CCPA rights.",
    crumbs: [{ name: "Privacy Policy", slug: "privacy.html" }],
    scripts: []
  },
  "terms": {
    file: "terms.html",
    title: "Terms of Service — PourCost",
    description:
      "The terms that govern your use of PourCost: acceptable use, the limits of our estimates, intellectual property, disclaimers and liability.",
    crumbs: [{ name: "Terms of Service", slug: "terms.html" }],
    scripts: []
  },
  "disclaimer": {
    file: "disclaimer.html",
    title: "Disclaimer — Estimates, Not Engineering | PourCost",
    description:
      "Every PourCost calculator produces planning estimates only. They are not engineering advice, building code determinations or contractor quotes. Read the full disclaimer.",
    crumbs: [{ name: "Disclaimer", slug: "disclaimer.html" }],
    scripts: []
  }
};

/* ---------- Floating tool launcher ----------
   Built from the same PAGES registry as the nav, so the drawer can never
   fall out of step with the site map. */
const TOOL_ICONS = {
  index: "M3 8h18v11H3z|M3 8l3-4h12l3 4|M8 12h8",
  "rebar-calculator": "M4 4v16|M20 4v16|M4 12h16",
  "mix-ratio-calculator": "M5 5h14v6a7 7 0 0 1-14 0z|M12 18v3",
  "slab-thickness-calculator": "M3 18h18|M6 18V8h12v10",
  "bag-calculator": "M7 7h10v10H7z|M10 4h4v3h-4z",
  "sonotube-calculator": "M8 4h8v16H8z|M8 4a4 2 0 0 0 8 0",
  "control-joint-calculator": "M3 3v18|M21 3v18|M3 12h18",
  "steps-calculator": "M3 20h6v-6h6V8h6",
  "curing-time-calculator": "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18|M12 7v5l4 2",
  "concrete-calculator": "M12 2 3 7v10l9 5 9-5V7z|M12 22V12|M3 7l9 5 9-5",
  "concrete-weight-calculator": "M12 3v18|M5 7h14|M8 7l-3 7a3 3 0 0 0 6 0z|M16 7l-3 7a3 3 0 0 0 6 0z",
  "gravel-calculator": "M4 19h16|M7 19l2-6 3 3 2-5 3 8",
  "mortar-calculator": "M4 6h16v12H4z|M4 10h16|M10 6v12",
  "cost-per-square-foot": "M4 5h7l9 9-7 7-9-9z|M11 8h.01",
  "ready-mix-vs-bags": "M3 6h11v10H3z|M14 9h4l3 3v4h-7z|M6 16v2|M11 16v2",
  "driveway-cost": "M4 21 8 3|M20 21 16 3|M12 4v3|M12 11v3|M12 18v3",
  "patio-cost": "M3 14h18|M5 14v7|M9 14v7|M13 14v7|M17 14v7",
  faq: "M9 9a3 3 0 1 1 4 3v2|M12 17h.01|M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18",
  about: "M12 8h.01|M11 12h1v4h1|M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18",
  contact: "M4 6h16v12H4z|M4 7l8 6 8-6"
};

const PANEL_EXTRA = ["faq", "about", "contact"];

function toolIcon(key) {
  var d = TOOL_ICONS[key] || "M4 6h16v12H4z";
  var paths = d.split("|").map(function (p) { return '<path d="' + p + '"/>'; }).join("");
  var open = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  return open + paths + "</svg>";
}

function toolTile(key, currentKey) {
  var p = PAGES[key];
  var cur = key === currentKey ? ' aria-current="page"' : "";
  var desc = p.navDesc || p.title;
  return (
    '          <a class="tool-tile" href="' + p.file + '"' + cur + '>' +
    '<span class="tool-tile__icon">' + toolIcon(key) + '</span>' +
    '<span class="tool-tile__body"><strong>' + p.nav + '</strong><span>' + desc + '</span></span>' +
    '</a>'
  );
}

function toolLauncherHtml(currentKey) {
  var groups = NAV_GROUPS.map(function (g) {
    var items = navPages().filter(function (k) { return PAGES[k].group === g; });
    if (!items.length) return "";
    var tiles = items.map(function (k) { return toolTile(k, currentKey); }).join("\n");
    return [
      '        <section class="tool-panel__group">',
      '<h3 class="tool-panel__group-title">' + g + "</h3>",
      '<div class="tool-tiles">',
      tiles,
      "</div>",
      "</section>"
    ].join("\n");
  }).filter(Boolean).join("\n");

  var extra = PANEL_EXTRA.map(function (k) { return toolTile(k, currentKey); }).join("\n");

  // The main cost estimator leads the drawer: it is the tool most people
  // arrive for, and it has no group of its own in the nav model.
  var featured = [
    '        <section class="tool-panel__group">',
    '<h3 class="tool-panel__group-title">Start here</h3>',
    '<div class="tool-tiles">',
    toolTile("index", currentKey),
    "</div>",
    "</section>"
  ].join("\n");

  return [
    '<div class="tool-launcher" data-launcher>',
    '  <button class="tool-panel__scrim" type="button" aria-label="Close the calculator menu" hidden></button>',
    '  <div class="tool-panel" id="tool-panel" role="dialog" aria-label="All PourCost calculators" aria-modal="false" hidden>',
    '    <div class="tool-panel__head">',
    '      <div>',
    '        <h2 class="tool-panel__title">All calculators</h2>',
    '        <p class="tool-panel__sub">Every PourCost tool, one click away.</p>',
    '      </div>',
    '      <button class="tool-panel__close" type="button" aria-label="Close the calculator menu">&times;</button>',
    '    </div>',
    '    <div class="tool-panel__search">',
    '      <input type="search" placeholder="Search tools - thickness, bags, joints..." aria-label="Search calculators" autocomplete="off">',
    '    </div>',
    '    <div class="tool-panel__body">',
    featured,
    groups,
    '      <section class="tool-panel__group">',
    '        <h3 class="tool-panel__group-title">Pricing &amp; help</h3>',
    '        <div class="tool-tiles">',
    extra,
    '        </div>',
    '      </section>',
    '      <p class="tool-panel__empty" hidden>No tool matches that search.</p>',
    '    </div>',
    '    <div class="tool-panel__foot">',
    '      <span>Estimates for planning &mdash; not engineering.</span>',
    '      <a href="faq.html">Read the FAQ</a>',
    '      <a href="about.html">Pricing &amp; methodology</a>',
    '    </div>',
    '  </div>',
    '  <span class="tool-launcher__label">All calculators</span>',
    '  <button class="tool-launcher__btn" type="button" aria-expanded="false" aria-controls="tool-panel" aria-label="Open the calculator menu">',
    '    <svg class="icon-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
    '      <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    '    </svg>',
    '    <svg class="icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">',
    '      <path d="M6 6l12 12M18 6L6 18"/>',
    '    </svg>',
    '  </button>',
    '</div>'
  ].join("\n");
}

/* ---------- Navigation model ---------- */
const NAV_GROUPS = [
  "Mixing & materials",
  "Design & detailing",
  "Reinforcement & structure",
  "Masonry",
  "Cost guides"
];
const navPages = () =>
  Object.keys(PAGES).filter((k) => PAGES[k].nav).sort((a, b) => {
    const ga = NAV_GROUPS.indexOf(PAGES[a].group);
    const gb = NAV_GROUPS.indexOf(PAGES[b].group);
    if (ga !== gb) return ga - gb;
    return PAGES[a].nav.localeCompare(PAGES[b].nav);
  });

function navMenuHtml() {
  // Each group is a heading followed by its links as siblings. Wrapping the
  // links in the heading element instead would apply the heading style to
  // every link and lose the group names.
  return NAV_GROUPS.map((g) => {
    const items = navPages().filter((k) => PAGES[k].group === g);
    if (!items.length) return "";
    const links = items
      .map(
        (k) =>
          `          <a href="/${PAGES[k].file}"><strong>${PAGES[k].nav}</strong><span>${PAGES[k].navDesc}</span></a>`
      )
      .join("\n");
    return `        <div class="nav-group__section">${g}</div>\n${links}`;
  })
    .filter(Boolean)
    .join("\n");
}

const HEADER = `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 8h18v11H3z"/><path d="M3 8l3-4h12l3 4"/><path d="M8 12h8"/>
        </svg>
      </span>
      <span class="brand-name">Pour<span>Cost</span></span>
    </a>
    <button class="nav-toggle" aria-label="Toggle navigation" aria-expanded="false" aria-controls="main-nav">
      <span></span>
    </button>
    <nav class="main-nav" id="main-nav" aria-label="Main">
      <ul>
        <li><a href="/">Home</a></li>
        <li class="nav-group">
          <button type="button" class="nav-group__btn" aria-haspopup="true" aria-expanded="false">Calculators</button>
          <div class="nav-group__menu" role="menu">
${navMenuHtml()}          </div>
        </li>
        <li><a href="/faq.html">FAQ</a></li>
        <li><a href="/about.html">About</a></li>
        <li><a href="/contact.html">Contact</a></li>
      </ul>
    </nav>
  </div>
</header>`;

const FOOTER = `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 8h18v11H3z"/><path d="M3 8l3-4h12l3 4"/><path d="M8 12h8"/>
            </svg>
          </span>
          <span class="brand-name">Pour<span>Cost</span></span>
        </a>
        <p>Free concrete calculators with the formula shown. 2026 U.S. pricing benchmarks you can override with your own local quotes.</p>
        <p class="small" style="color:#6b7280">Planning estimates only. Not a quote, contract, structural design, or code determination.</p>
      </div>
      <div>
        <h4>Calculators</h4>
        <ul>
          <li><a href="/">Concrete Slab Cost</a></li>
          <li><a href="/rebar-calculator.html">Rebar Calculator</a></li>
          <li><a href="/mix-ratio-calculator.html">Mix Ratio Calculator</a></li>
          <li><a href="/slab-thickness-calculator.html">Slab Thickness</a></li>
          <li><a href="/bag-calculator.html">Bag Calculator</a></li>
          <li><a href="/sonotube-calculator.html">Sonotube Calculator</a></li>
          <li><a href="/control-joint-calculator.html">Control Joint Spacing</a></li>
          <li><a href="/steps-calculator.html">Steps Calculator</a></li>
          <li><a href="/curing-time-calculator.html">Curing Time</a></li>
        </ul>
      </div>
      <div>
        <h4>More tools</h4>
        <ul>
          <li><a href="/concrete-calculator.html">Volume &amp; Bags</a></li>
          <li><a href="/concrete-weight-calculator.html">Weight &amp; Load</a></li>
          <li><a href="/gravel-calculator.html">Gravel &amp; Mulch</a></li>
          <li><a href="/mortar-calculator.html">Mortar Calculator</a></li>
          <li><a href="/ready-mix-vs-bags.html">Ready-Mix vs Bags</a></li>
        </ul>
      </div>
      <div>
        <h4>Cost guides</h4>
        <ul>
          <li><a href="/cost-per-square-foot.html">Cost Per Square Foot</a></li>
          <li><a href="/driveway-cost.html">Driveway Cost</a></li>
          <li><a href="/patio-cost.html">Patio Cost</a></li>
          <li><a href="/faq.html">Concrete Slab FAQ</a></li>
        </ul>
      </div>
      <div>
        <h4>About</h4>
        <ul>
          <li><a href="/about.html">Pricing &amp; Methodology</a></li>
          <li><a href="/contact.html">Contact</a></li>
          <li><a href="/privacy.html">Privacy Policy</a></li>
          <li><a href="/terms.html">Terms of Service</a></li>
          <li><a href="/disclaimer.html">Disclaimer</a></li>
        </ul>
      </div>
    </div>
    <div class="ad-slot ad-slot--min"><!-- AdSense slot: footer --></div>
    <div class="footer-bottom">
      <span>&copy; <span data-year>2026</span> PourCost. Prices last reviewed November 2026.</span>
      <span>Estimates only — always get 3 local quotes.</span>
    </div>
    <p class="footer-disclaimer">This calculator provides estimates. Always consult a professional for structural requirements.</p>
  </div>
</footer>`;

/* ---------- Cookie consent banner ----------
   Injected into every page. Inert until app.js reads the stored choice,
   so a returning visitor never sees a flash of it. */
const COOKIE_BANNER = `<div class="cookie-banner" id="cookie-banner" role="region" aria-label="Cookie notice" hidden>
  <div class="cookie-banner__inner">
    <p class="cookie-banner__text">We use cookies to measure traffic and to show advertising. You can accept all cookies, keep only the ones needed to run the site, or read the <a href="/privacy.html">privacy policy</a> before deciding.</p>
    <div class="cookie-banner__actions">
      <button type="button" class="btn btn--primary btn--sm" data-consent="accept">Accept all</button>
      <button type="button" class="btn btn--ghost btn--sm" data-consent="essential">Essential only</button>
      <button type="button" class="btn btn--ghost btn--sm" data-consent="settings">Details</button>
    </div>
  </div>
</div>`;

/* ---------- Structured data builders ---------- */
// Both the server-rendered HTML and the client-side renderer call the same
// faqFor() from faq.js, so the two can never disagree.
function faqListFor(pageKey) {
  return Faq.faqFor(pageKey);
}

function faqSchema(pageKey) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqListFor(pageKey).map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: Faq.stripTags(`<p>${it.a}</p>`) }
    }))
  };
}

function webAppSchema(meta) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: meta.name || meta.title,
    url: `${SITE_URL}/${meta.slug === "index" ? "" : meta.slug}`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    description: meta.description,
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL }
  };
}

function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/assets/img/favicon.svg`,
    description:
      "PourCost publishes free, formula-transparent concrete and construction calculators with 2026 U.S. pricing benchmarks.",
    foundingDate: "2026",
    sameAs: []
  };
}

function breadcrumbSchema(meta) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      ...(meta.crumbs || []).map((c, i) => ({
        "@type": "ListItem",
        position: i + 2,
        name: c.name,
        item: `${SITE_URL}/${c.slug}`
      }))
    ]
  };
}

function faqListHtml(pageKey) {
  return faqListFor(pageKey)
    .map(
      (it) => `        <details class="faq-item" id="faq-${it.id}">
          <summary class="faq-q">${it.q}</summary>
          <div class="faq-a">${it.a
            .split(/\n\n/)
            .map((p) => `<p>${p}</p>`)
            .join("\n            ")}</div>
        </details>`
    )
    .join("\n");
}

/* Jump-nav pills, generated from the same list as the accordion so the two
   can never drift. The label is the question trimmed to a readable length.
   The hub groups its pills by topic, because 100+ flat pills is a wall. */
const FAQ_GROUP_LABELS = {
  index: "Slab cost calculator",
  "rebar-calculator": "Reinforcement",
  "mix-ratio-calculator": "Mix design",
  "slab-thickness-calculator": "Slab design",
  "bag-calculator": "Bags and volume",
  "sonotube-calculator": "Round columns",
  "control-joint-calculator": "Control joints",
  "steps-calculator": "Steps",
  "curing-time-calculator": "Curing",
  "concrete-calculator": "Volume, bags &amp; metric",
  "concrete-weight-calculator": "Weight &amp; load",
  "gravel-calculator": "Gravel &amp; aggregate",
  "mortar-calculator": "Mortar &amp; masonry",
  "cost-per-square-foot": "Cost per square foot",
  "ready-mix-vs-bags": "Ready-mix vs bags",
  "driveway-cost": "Driveways",
  "patio-cost": "Patios"
};

function faqPills(items) {
  return items
    .map((it) => {
      const label = it.q.length > 42 ? it.q.slice(0, 42).replace(/[\s,?.]+$/, "") + "…" : it.q;
      return `        <a href="#faq-${it.id}">${label}</a>`;
    })
    .join("\n");
}

function faqHubGroups() {
  // The 18 published global questions first, then any shared question they do
  // not already cover, then one group per page.
  const global = Faq.globalFaq();
  const globalIds = {};
  global.forEach((i) => { globalIds[i.id] = true; });
  const shared = Faq.CORE.filter((i) => !globalIds[i.id]);

  const groups = [["The 18 most-searched questions", global]];
  if (shared.length) groups.push(["More about what a slab costs", shared]);
  Object.keys(Faq.PAGE_FAQ).forEach((key) => {
    groups.push([FAQ_GROUP_LABELS[key] || key, Faq.PAGE_FAQ[key]]);
  });
  return groups;
}

function faqNavHtml(pageKey) {
  if (pageKey === "faq") {
    // Grouped: shared core first, then one group per topic page.
    return faqHubGroups()
      .map(
        ([label, items]) =>
          `        <div class="faq-nav__group">\n` +
          `          <span class="faq-nav__label">${label}</span>\n` +
          `          <div class="faq-nav__pills">\n${faqPills(items)}\n          </div>\n` +
          `        </div>`
      )
      .join("\n");
  }
  const items = faqListFor(pageKey);
  if (!items.length) return "";
  return faqPills(items);
}

/* The hub renders grouped accordions: the global set first, then one group
   per page. Same records, same ids as the per-page pages. */
function faqHubHtml() {
  return faqHubGroups()
    .map(
      ([label, items]) => `      <h3 class="faq-group__title" id="faq-group-${slugify(label)}">${label}</h3>
      <div class="faq" data-faq-group="${slugify(label)}">
${faqPillsToItems(items)}      </div>`
    )
    .join("\n");
}
function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/&amp;/g, "-and-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
function faqPillsToItems(items) {
  return items
    .map(
      (it) => `        <details class="faq-item" id="faq-${it.id}">
          <summary class="faq-q">${it.q}</summary>
          <div class="faq-a">${it.a
            .split(/\n\n/)
            .map((p) => `<p>${p}</p>`)
            .join("\n            ")}</div>
        </details>`
    )
    .join("\n");
}

/* ---------- Relative internal links ----------
   The built site has to work when it is served from a domain root
   (pourcost.com) and from a sub-path (github.io/<repo>/). An absolute
   "/assets/site.css" resolves against the domain root, so on a sub-path it
   404s — which silently kills the stylesheet and every calculator script.
   Every internal href/src is therefore made relative to the page.

   Protocol-relative URLs ("//cdn.example.com/x") and absolute URLs
   ("https://…") are left alone. */
function relativize(html) {
  return html.replace(/(href|src)="\/([^"]*)"/g, function (whole, attr, rest) {
    if (rest.charAt(0) === "/") return whole;   // protocol-relative
    if (rest === "") return attr + '="./"';     // site root -> this directory
    return attr + '="' + rest + '"';
  });
}

function breadcrumbsHtml(meta) {
  if (!meta.crumbs || !meta.crumbs.length) return "";
  const items = [
    `<li><a href="./">Home</a></li>`,
    ...meta.crumbs.map(
      (c, i) =>
        `<li>${
          i === meta.crumbs.length - 1
            ? `<span aria-current="page">${c.name}</span>`
            : `<a href="/${c.slug}">${c.name}</a>`
        }</li>`
    )
  ].join("\n            ");
  return `  <nav class="crumbs" aria-label="Breadcrumb"><div class="wrap"><ol>\n            ${items}\n          </ol></div></nav>\n`;
}

/* ---------- Build ---------- */
async function build() {
  if (existsSync(OUT)) await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const files = await readdir(SRC);
  const htmlFiles = files.filter((f) => f.endsWith(".html"));

  for (const file of htmlFiles) {
    const key = Object.keys(PAGES).find((k) => PAGES[k].file === file);
    if (!key) {
      console.warn(`  ! no metadata for ${file}, skipping`);
      continue;
    }
    const meta = PAGES[key];
    let html = await readFile(path.join(SRC, file), "utf8");

    // Partials
    html = html.replace("{{HEADER}}", HEADER);
    html = html.replace("{{FOOTER}}", FOOTER);

    // FAQ accordion. The hub renders its own grouped markup.
    if (key === "faq") {
      html = html.replace(/<!--\s*FAQ_LIST\s*-->/g, faqHubHtml());
    } else {
      html = html.replace(/<!--\s*FAQ_LIST\s*-->/g, faqListHtml(key));
    }

    // FAQ jump-nav, generated from the same list as the accordion
    html = html.replace(/<!--\s*FAQ_NAV\s*-->/g, faqNavHtml(key));

    // FAQ count badge, so the number can never disagree with the list
    html = html.replace(/<!--\s*FAQ_COUNT\s*-->/g, String(faqListFor(key).length));

    // Structured data
    const schemas = [
      webAppSchema({ ...meta, slug: key }),
      breadcrumbSchema(meta),
      faqSchema(key)
    ];
    if (key === "index") schemas.splice(1, 0, organizationSchema());
    const ld = schemas
      .map((s) => `<script type="application/ld+json">\n${JSON.stringify(s, null, 2)}\n</script>`)
      .join("\n");
    html = html.replace("<!--SCHEMA-->", ld);

    // Breadcrumbs, injected right after the opening <body> tag
    html = html.replace(/(<body[^>]*>)/, `$1\n${breadcrumbsHtml(meta)}`);

    // Cookie banner + floating tool launcher, injected before </body>
    html = html.replace("</body>", COOKIE_BANNER + "\n" + toolLauncherHtml(key) + "\n</body>");

    // Year
    html = html.replace(/\{\{YEAR\}\}/g, BUILD_DATE.slice(0, 4));

    // Canonical + OG tags. Use global replaces — OG_TITLE / OG_DESC each appear
    // twice (Open Graph + Twitter card), so a single-shot replace would leak
    // the raw placeholder into the Twitter meta tags.
    const url = `${SITE_URL}/${key === "index" ? "" : meta.file}`;
    html = html.replace(/\{\{CANONICAL\}\}/g, url);
    html = html.replace(/\{\{OG_URL\}\}/g, url);
    html = html.replace(/\{\{OG_TITLE\}\}/g, meta.title);
    html = html.replace(/\{\{OG_DESC\}\}/g, meta.description);

    // Make every internal reference relative. The built site has to work when
    // it is served from a domain root (pourcost.com) AND from a sub-path
    // (github.io/<repo>/). An absolute "/assets/site.css" resolves to the
    // domain root, so on a sub-path it 404s and silently kills the
    // stylesheet and every calculator script on the page.
    html = relativize(html);

    await writeFile(path.join(OUT, file), html, "utf8");
    console.log(`  ✓ ${file}  (${(html.length / 1024).toFixed(1)} KB)`);
  }

  // Assets
  await cp(ASSETS, path.join(OUT, "assets"), { recursive: true });
  await cp(PUBLIC, OUT, { recursive: true });

  // Sitemap
  const urls = Object.entries(PAGES)
    .map(([key, meta]) => {
      const url = `${SITE_URL}/${key === "index" ? "" : meta.file}`;
      const priority =
        key === "index" ? "1.0" : key === "faq" ? "0.8" : meta.nav ? "0.9" : "0.5";
      const changefreq = key === "index" ? "weekly" : "monthly";
      return `  <url>
    <loc>${url}</loc>
    <lastmod>${BUILD_DATE}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
    })
    .join("\n");

  await writeFile(
    path.join(OUT, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`,
    "utf8"
  );

  console.log("  ✓ sitemap.xml");
  console.log(`\nBuild complete → ${OUT} (${Object.keys(PAGES).length} pages)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
