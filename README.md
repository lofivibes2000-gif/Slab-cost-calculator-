# PourCost — Concrete Slab Cost Calculator

A static website for **PourCost**, a utility that prices concrete slabs and
answers the questions that sit around a pour: how much concrete, how thick it
should be, how many bags, how many joints, how long to wait before walking on
it.

The whole site is vanilla HTML, CSS and JavaScript — no framework, no build
dependencies, no runtime services. `build.mjs` is a ~700 line Node script that
injects the shared header/footer, renders the FAQ accordion and the JSON-LD
structured data, and writes `docs/`.

**Live site:** https://pourcost.com

---

## Why this exists

Concrete is usually only about 19% of an installed slab's cost — labour is
about 41%. A calculator that returns a volume leaves out the two largest line
items on the bill, and a single figure gives you nothing to plan around.

PourCost prices the whole installed scope in ten lines and returns a
**low / typical / high** band for each, rather than one false-precise number.
Every rate is a 2026 U.S. national average that you can override with your own
local quote.

---

## The eight utilities

These are the site's primary tools. Every one of them has a live
Imperial/Metric toggle, a collapsible **"How this is calculated"** panel, a
Reset button, at least three reserved ad slots, and its own FAQ.

| Path | What it does |
|---|---|
| `/mix-ratio-calculator.html` | Mix design from a volume — cement, sand, gravel and water for a target strength and a target water/cement ratio |
| `/slab-thickness-calculator.html` | Application + design load + subgrade → recommended thickness range, mix strength, reinforcement and base depth |
| `/bag-calculator.html` | Bags at every size (40/50/60/80 lb), by volume or by dimensions, with cost per size |
| `/sonotube-calculator.html` | Round concrete columns — volume, bags or ready-mix, cost, and the bracing the wet pour demands |
| `/control-joint-calculator.html` | Joint spacing and saw-cut length for control and expansion joints, with a panel diagram |
| `/steps-calculator.html` | Concrete steps and landings — volume, bags, cost, with a scaled step profile |
| `/curing-time-calculator.html` | Walk-on, drive-on and full-cure times by thickness and ambient temperature |
| `/rebar-calculator.html` | Bar size, spacing, lap splice and linear footage, with an automatic reinforcement recommendation |

## Supporting calculators

Kept from the original build because they are tested and still useful:

| Path | What it does |
|---|---|
| `/` | Full 10-line installed cost estimate, low/typ/high |
| `/concrete-calculator.html` | 9 pour shapes, metric/imperial, 4 bag sizes, gravel volume |
| `/cost-per-square-foot.html` | Per-sq-ft breakdown and what each figure includes |
| `/ready-mix-vs-bags.html` | Side-by-side comparison and the ~1 yd³ break-even |
| `/driveway-cost.html` | Driveway-specific sizing, thickness, joints, curing |
| `/patio-cost.html` | Patio-specific sizing, reinforcement, decorative finishes |
| `/gravel-calculator.html` | Gravel volume and tonnage for a base course |
| `/mortar-calculator.html` | Mortar and grout volume and bag counts |
| `/concrete-weight-calculator.html` | Weight per slab at any size and thickness |

## Trust and legal

| Path | What it does |
|---|---|
| `/faq.html` | The FAQ hub — 152 questions, grouped by topic, with jump-nav |
| `/about.html` | Every rate, its source, and the low/typ/high method |
| `/privacy.html` | AdSense, DART cookie, GDPR and CCPA disclosures |
| `/terms.html` | Terms of use and the limits of the estimates |
| `/contact.html` | Validated contact form (opens the visitor's mail client) |
| `/disclaimer.html` | Professional-advice and liability disclaimer |

---

## Finding the tools

Every page carries a floating launcher — the orange grid button in the
bottom-right corner. It opens a drawer with every calculator on the site,
grouped by what you are trying to do, with a search box that filters the
list as you type. It is built from the same `PAGES` registry as the nav, so
the drawer cannot fall out of step with the site map.

## Pricing model

Every rate is a **2026 U.S. national average** with a low / typical / high
band, drawn from four supplier price lists read in October 2026, plus NRMCA,
RSMeans, ACI 332/318/330R, IRC R506.1 and ACPA guidance. Every rate can be
overridden with a real local quote.

Reference point: a 20 × 20 ft slab at 4 inches = **$4,417** typical
($11.04/sq ft) — concrete $842, delivery $120, site prep $340, gravel base
$500, forms $180, reinforcement $180, vapor barrier $80, labour $1,800,
control joints $175, curing compound and sealer $200.

Sources and method: [`/about.html`](src/about.html).

---

## Getting started

```bash
node build.mjs          # writes docs/
```

That is the only build step. No `npm install` is required.

### Serving locally

```bash
node -e "const{createServer}=require('http'),{readFile}=require('fs/promises'),path=require('path');\
createServer(async(q,s)=>{try{let p=q.url.split('?')[0];if(p==='/')p='/index.html';\
let b=await readFile(path.join('docs',p));s.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.xml':'application/xml','.txt':'text/plain'}[path.extname(p)]||'text/plain'});s.end(b)}catch{s.writeHead(404);s.end('nf')}}).listen(8080)"
```

### Tests

Four Playwright suites drive the built site and assert the maths, the live
recalculation, the accordion, the schema/visible parity, the unit toggle and
mobile layout:

```bash
node verify.mjs     # core calculator, price model, FAQ parity, SEO
node verify2.mjs    # shapes, metric toggle, bag sizes, above-the-fold position
node verify3.mjs    # triangle + custom shapes, m³, gravel, rebar table, FAQ overlap
node verify4.mjs    # the eight utilities: formulas, ad slots, depth, diagrams,
                     # trust pages, cookie banner, hub, breadcrumbs, contact form,
                     # floating launcher, sub-path hosting, mobile overflow
node test.mjs       # per-page smoke test
```

They need Chromium at the Playwright path used in the scripts (auto-detected),
and they start their own static server on ports 8125 / 8160 / 8190 / 8199.

---

## Content architecture

The FAQ is a **single source of truth**. Per-page question sets live as JSON in
`content/faq/<slug>.json` and are merged into `assets/js/faq.js` by
`merge-faq.mjs`; the merge fails loudly if two sets reuse an id. The same
`faqFor()` call drives the server-rendered accordion, the client-side render,
the `FAQPage` JSON-LD and the generated jump-nav, so the visible content and
the structured data cannot drift apart.

- **6 shared core questions** appear on every page — the ones that genuinely
  apply to any pour.
- **5 page-owned questions** per utility, each targeting that page's own topic.
- **18 global questions** on the hub, covering the questions people ask about
  concrete in general rather than about one tool.
- The **hub page** unions everything: **152 unique questions**.

This keeps the worst pairwise overlap between two topic pages at 33%, instead
of the 100% that a single shared FAQ block produces.

To edit a FAQ set, change the JSON and re-run:

```bash
node merge-faq.mjs      # regenerates assets/js/faq.js
node build.mjs          # regenerates docs/
```

---

## Project layout

```
src/              HTML templates with {{HEADER}} / {{FOOTER}} / <!--FAQ_LIST--> placeholders
content/faq/      per-page FAQ question sets (JSON)
assets/css/       site.css — the whole design system
assets/js/        engine.js (pricing + geometry), faq.js (content), calc-*.js (one per calculator)
public/           robots.txt
build.mjs         the build: injects partials, FAQ, JSON-LD, canonical/OG tags, sitemap
merge-faq.mjs     merges content/faq/*.json into assets/js/faq.js
verify*.mjs       Playwright test suites
docs/             build output — what GitHub Pages serves
```

## Deployment

The built site lives in **`docs/`**, which is the folder GitHub Pages serves.

**Settings → Pages → Build and deployment**, then pick one:

| Source | Folder | Notes |
|---|---|---|
| **GitHub Actions** | n/a | `.github/workflows/pages.yml` builds `docs/` and publishes it on every push to `main`. |
| **Deploy from a branch** | **`/docs`** | Branch `main`, folder `/docs`. Publishes the committed build straight away — no Actions needed. |

**Do not choose "/ (root)"** — there is no `index.html` at the repository root,
because the root holds the source (`src/`, `assets/`, `build.mjs`) and the
Pages site is the built output in `docs/`.

After switching the source, GitHub serves the site at
`https://<user>.github.io/<repo>/`. For a custom domain, add a `CNAME` file
containing the domain to `docs/`.

> The site hardcodes `pourcost.com` in the canonical and Open Graph tags.
> Change `SITE_URL` in `build.mjs` and rebuild if you publish on a different
> domain, or the tags will point somewhere else.

## Notes

- All maths runs locally in the browser. Nothing a visitor types is sent to a
  server.
- A cookie-consent banner stores its choice in `localStorage`; it does not set
  a tracking cookie. `.ad-slot` elements are reserved space for AdSense units
  — the site ships without an ad script so the publisher can add one and get
  consent right first.
- The domain is hardcoded to `pourcost.com` in `build.mjs`; change `SITE_URL`
  there if the real domain differs.
- `README.md`, the source and `docs/` are committed; `.deploy-keys/`,
  `node_modules/`, the research notes and `AGENT_SPEC.md` are not.
