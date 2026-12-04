/* ==========================================================================
   verify4.mjs — the eight spec utilities + the trust pages.

   Checks, per calculator page:
     - renders with zero JavaScript errors
     - every output id referenced by the JS exists in the HTML
     - the live result is a real number (not "—" or empty)
     - the imperial/metric toggle converts the inputs and changes the output
     - the "How this is calculated" formula panel is present and non-empty
     - 400+ words of supporting content below the tool
     - three ad slots are reserved
     - FAQ block, jump-nav and FAQPage schema all agree on the count

   Plus site-wide checks: legal pages exist and are substantial, the global
   FAQ hub exposes the 18 published questions, and no page references a
   missing script.
   ========================================================================== */
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "/usr/local/lib/node_modules/playwright/index.mjs";
import { readdirSync, existsSync } from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, "docs");

function chromiumPath() {
  const base = "/root/.cache/ms-playwright";
  const dirs = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse() : [];
  for (const d of dirs) {
    for (const p of [`${base}/${d}/chrome-linux64/chrome`, `${base}/${d}/chrome-linux/chrome`]) {
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

let pass = 0, fail = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; failures.push(label); console.log("  ✗ " + label); }
}
function eq(actual, expected, label) {
  ok(String(actual) === String(expected), `${label} — expected "${expected}", got "${actual}"`);
}

/* ---------- static server ---------- */
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const body = await readFile(path.join(DIST, p));
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "text/plain" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(8199, r));
const BASE = "http://localhost:8199";

/* ---------- the eight utilities + their key outputs ----------
   metricChanges marks the tools whose headline is a *length or volume* and so
   has to look different in metric. The other three headline a count — bags,
   bags, hours — which is the same physical quantity in either system and must
   NOT change when the toggle is flipped. */

const TOOLS = [
  { slug: "mix-ratio-calculator",        headline: "x-bags",  expect: /^\d+ bags$/ , metricChanges: false },
  { slug: "slab-thickness-calculator",   headline: "t-range", expect: /^\d+–\d+ in$/ , metricChanges: true },
  { slug: "bag-calculator",              headline: "b-bags80", expect: /^\d+ bags$/ , metricChanges: false },
  { slug: "sonotube-calculator",         headline: "n-volume", expect: /^[\d.]+ yd³$/ , metricChanges: true },
  { slug: "control-joint-calculator",    headline: "j-spacing", expect: /^[\d.]+ ft$/ , metricChanges: true },
  { slug: "steps-calculator",            headline: "s-volume", expect: /^[\d.]+ yd³$/ , metricChanges: true },
  { slug: "curing-time-calculator",      headline: "c-walk", expect: /^\d+ hours$/ , metricChanges: false },
  { slug: "rebar-calculator",            headline: "r-ft",    expect: /^[\d,]+ linear ft$/ , metricChanges: true }
];

const browser = await chromium.launch({
  executablePath: chromiumPath(),
  args: ["--no-sandbox", "--disable-dev-shm-usage"]
});

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(String(e.message)));

console.log("\n=== 1. The eight utilities ===");
for (const tool of TOOLS) {
  const errors = [];
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  p.on("pageerror", (e) => errors.push(e.message));
  const resp = await p.goto(`${BASE}/${tool.slug}.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(700);

  ok(resp.status() === 200, `${tool.slug}: HTTP 200 (got ${resp.status()})`);
  ok(errors.length === 0, `${tool.slug}: no JS errors (${errors.join(" | ")})`);

  // Headline output is a real value
  const headline = (await p.textContent(`#${tool.headline}`) || "").trim();
  ok(tool.expect.test(headline), `${tool.slug}: #${tool.headline} = "${headline}"`);

  // The output element exists in the static HTML too (server-rendered check)
  const html = await readFile(path.join(DIST, `${tool.slug}.html`), "utf8");
  ok(html.includes(`id="${tool.headline}"`), `${tool.slug}: #${tool.headline} present in HTML source`);

  // Formula panel
  const formula = await p.$(".formula-box");
  ok(!!formula, `${tool.slug}: "How this is calculated" panel present`);
  if (formula) {
    const body = (await p.$eval(".formula-box__body", (el) => el.textContent || "")).trim();
    ok(body.length > 200, `${tool.slug}: formula panel has content (${body.length} chars)`);
    const hasFormula = await p.$$eval(".formula-box .formula", (els) => els.length > 0);
    ok(hasFormula, `${tool.slug}: formula panel shows a formula block`);
    // The panel must open on click.
    await formula.click();
    await p.waitForTimeout(200);
    const open = await p.$eval(".formula-box", (el) => el.hasAttribute("open"));
    ok(open, `${tool.slug}: formula panel opens when the summary is clicked`);
    await formula.click();
  }

  // Ad slots
  const ads = await p.$$eval(".ad-slot", (els) => els.length);
  ok(ads >= 3, `${tool.slug}: at least 3 ad slots reserved (got ${ads})`);

  // Supporting content word count (body minus nav/footer/scripts)
  const words = await p.evaluate(() => {
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script, style, header, footer, nav, .ad-slot, .faq").forEach((n) => n.remove());
    return (clone.innerText || "").trim().split(/\s+/).filter(Boolean).length;
  });
  ok(words >= 400, `${tool.slug}: 400+ words of supporting content (got ${words})`);

  // FAQ: nav, accordion and schema agree
  const badge = (await p.textContent("#faq-count") || "").trim();
  const details = await p.$$eval(".faq-item", (els) => els.length);
  ok(Number(badge) > 0, `${tool.slug}: FAQ badge shows a count (${badge})`);
  ok(Number(badge) === details, `${tool.slug}: badge (${badge}) matches accordion count (${details})`);
  const schemaQs = await p.evaluate(() => {
    const el = document.querySelector('script[type="application/ld+json"]');
    const all = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    let n = 0;
    for (const s of all) {
      try { const d = JSON.parse(s.textContent); if (d["@type"] === "FAQPage") n = (d.mainEntity || []).length; } catch (e) { /* noop */ }
    }
    return n;
  });
  ok(schemaQs === details, `${tool.slug}: FAQPage schema questions (${schemaQs}) match accordion (${details})`);

  // Metric toggle exists and is wired
  const hasToggle = await p.$('input[data-unit-system][value="metric"]');
  ok(!!hasToggle, `${tool.slug}: imperial/metric toggle present`);

  await p.close();
}

console.log("\n=== 2. Metric toggle actually converts ===");
for (const tool of TOOLS) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${BASE}/${tool.slug}.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);

  const before = (await p.textContent(`#${tool.headline}`) || "").trim();
  const labelBefore = await p.$eval("[data-unit]", (el) => el.textContent.trim()).catch(() => "");
  // Switch to metric
  await p.evaluate(() => {
    const r = document.querySelector('input[data-unit-system][value="metric"]');
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await p.waitForTimeout(700);
  const after = (await p.textContent(`#${tool.headline}`) || "").trim();
  if (tool.metricChanges) {
    ok(before !== after, `${tool.slug}: length/volume output changes on metric switch ("${before}" -> "${after}")`);
  } else {
    // A count is the same physical quantity in either system — it must not move.
    ok(before === after, `${tool.slug}: count output is unchanged by the unit system ("${before}" -> "${after}")`);
  }
  ok(errs.length === 0, `${tool.slug}: no JS errors after metric switch (${errs.join(" | ")})`);

  // The unit labels must have switched, not just the numbers.
  const labelAfter = await p.$eval("[data-unit]", (el) => el.textContent.trim()).catch(() => "");
  ok(labelAfter !== "" && labelAfter !== labelBefore,
    `${tool.slug}: unit label switched to "${labelAfter}" (was "${labelBefore}")`);

  // Switch back — the imperial value must be restored
  await p.evaluate(() => {
    const r = document.querySelector('input[data-unit-system][value="imperial"]');
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await p.waitForTimeout(700);
  const back = (await p.textContent(`#${tool.headline}`) || "").trim();
  ok(back === before, `${tool.slug}: switching back restores the imperial value ("${back}" vs "${before}")`);
  const labelBack = await p.$eval("[data-unit]", (el) => el.textContent.trim()).catch(() => "");
  ok(labelBack === labelBefore, `${tool.slug}: switching back restores the unit label ("${labelBack}")`);
  await p.close();
}

console.log("\n=== 2b. The conversion arithmetic is numerically correct ===");
{
  // The round-trip check above cannot catch an inverted multiplier (it restores
  // the stored value rather than converting), so pin the converted numbers.
  const CONV = [
    { slug: "bag-calculator",            field: "b-length",     expect: 3.05,  label: "10 ft" },
    { slug: "bag-calculator",            field: "b-thickness",  expect: 10.16, label: "4 in" },
    { slug: "bag-calculator",            field: "b-volume",     expect: 0.94,  label: "1.23 yd3" },
    { slug: "curing-time-calculator",    field: "c-thickness",  expect: 10.16, label: "4 in" },
    { slug: "curing-time-calculator",    field: "c-temp",       expect: 21,    label: "70 F" },
    { slug: "control-joint-calculator",  field: "j-length",     expect: 6.096, label: "20 ft" },
    { slug: "mix-ratio-calculator",      field: "x-volume",     expect: 0.765, label: "1 yd3" },
    { slug: "slab-thickness-calculator", field: "t-thickness",  expect: 10.16, label: "4 in" },
    { slug: "sonotube-calculator",       field: "n-diameter",   expect: 30.48, label: "12 in" },
    { slug: "sonotube-calculator",       field: "n-height",     expect: 1.219, label: "4 ft" },
    { slug: "steps-calculator",          field: "s-run",        expect: 25.4,  label: "10 in" },
    { slug: "steps-calculator",          field: "s-width",      expect: 1.219, label: "4 ft" },
    { slug: "rebar-calculator",          field: "r-length",     expect: 6.096, label: "20 ft" }
  ];
  for (const c of CONV) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`${BASE}/${c.slug}.html`, { waitUntil: "networkidle" });
    await p.waitForTimeout(400);
    const before = parseFloat(await p.inputValue(`#${c.field}`));
    await p.evaluate(() => {
      const r = document.querySelector('input[data-unit-system][value="metric"]');
      r.checked = true;
      r.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await p.waitForTimeout(600);
    const v = parseFloat(await p.inputValue(`#${c.field}`));
    ok(Math.abs(v - c.expect) <= 0.011,
      `${c.slug} #${c.field}: ${c.label} -> ${v} (expected ~${c.expect})`);
    ok(errs.length === 0, `${c.slug}: no JS errors during conversion (${errs.join(" | ")})`);
    await p.close();
  }

  // The physical answer must survive the round trip untouched.
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await p.goto(`${BASE}/curing-time-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(400);
  const walkImperial = (await p.textContent("#c-walk") || "").trim();
  await p.evaluate(() => {
    const r = document.querySelector('input[data-unit-system][value="metric"]');
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await p.waitForTimeout(600);
  const walkMetric = (await p.textContent("#c-walk") || "").trim();
  eq(walkMetric, walkImperial, "curing: 4 in at 70 F gives the same cure time in metric");
  eq(walkImperial, "36 hours", "curing: 4 in at 70 F = 36 hours to walk on");
  await p.close();
}

console.log("\n=== 3. Known values ===");
{
  // Mix ratio: 1 yd3 at 3000 psi -> 6 bags
  const p = await browser.newPage();
  await p.goto(`${BASE}/mix-ratio-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  // With no waste allowance, 1 yd3 at 3000 psi is exactly 6 bags.
  await p.selectOption("#x-waste", "0");
  await p.waitForTimeout(400);
  eq((await p.textContent("#x-bags")).trim(), "6 bags", "mix ratio: 1 yd3 @3000psi = 6 bags");
  eq((await p.textContent("#x-wc")).trim().split(" ")[0], "0.48", "mix ratio: w/c = 0.48");
  eq((await p.textContent("#x-water")).trim(), "32 gal", "mix ratio: 1 yd3 = 32 gal of water");
  // With the default 10% waste the bag count rounds up to 7.
  await p.selectOption("#x-waste", "10");
  await p.waitForTimeout(400);
  eq((await p.textContent("#x-bags")).trim(), "7 bags", "mix ratio: 1 yd3 with 10% waste = 7 bags");

  // Bag calculator: 10x10x4 with 10% waste -> 62 bags of 80 lb
  await p.goto(`${BASE}/bag-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  eq((await p.textContent("#b-bags80")).trim(), "62 bags", "bag calc: 10x10x4 @10% waste = 62 x 80lb");

  // Sonotube: 12in x 4ft = 3.14 ft3 -> 0.12 yd3 (plus footing)
  await p.goto(`${BASE}/sonotube-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  const sono = (await p.textContent("#n-per-tube")).trim();
  ok(/^3\.1/.test(sono), `sonotube: 12in x 4ft = ${sono}`);

  // Steps: 3 steps 7in rise 10in run 4ft wide = 0.43 yd3
  await p.goto(`${BASE}/steps-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  ok(/^0\.43/.test((await p.textContent("#s-volume")).trim()), `steps: 3 steps = ${(await p.textContent("#s-volume")).trim()}`);

  // Rebar: 20x20 #4 @18 both ways = 662 lf
  await p.goto(`${BASE}/rebar-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  const ft = (await p.textContent("#r-ft")).trim();
  ok(/^6(6|7)/.test(ft), `rebar: 20x20 #4 @18 = ${ft}`);
  eq((await p.textContent("#r-lap")).trim().split(" in")[0], "20", "rebar: #4 lap splice = 20 in");

  // Curing: 4in @ 70F -> 36 hours walk
  await p.goto(`${BASE}/curing-time-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  eq((await p.textContent("#c-walk")).trim(), "36 hours", "curing: 4in @70F = 36 hours to walk");

  // Joints: 20x20x4 -> 10 ft spacing
  await p.goto(`${BASE}/control-joint-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  eq((await p.textContent("#j-spacing")).trim(), "10.0 ft", "joints: 20x20x4 = 10 ft spacing");

  // Thickness: patio, no load, fair soil -> 4-5 in
  await p.goto(`${BASE}/slab-thickness-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  eq((await p.textContent("#t-range")).trim(), "4–5 in", "thickness: patio/fair soil = 4-5 in");
  await p.close();
}

console.log("\n=== 4. Diagrams render ===");
{
  const p = await browser.newPage();
  await p.goto(`${BASE}/control-joint-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  const vLines = await p.$$eval(".joint-grid__line--v", (e) => e.length);
  const hLines = await p.$$eval(".joint-grid__line--h", (e) => e.length);
  ok(vLines >= 1 && hLines >= 1, `joint diagram: ${vLines} vertical + ${hLines} horizontal joint lines drawn`);
  const aria = await p.getAttribute("#j-grid", "aria-label");
  ok(!!aria && aria.length > 30, "joint diagram: has a descriptive aria-label");

  await p.goto(`${BASE}/steps-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  const svg = await p.$("svg.step-profile");
  ok(!!svg, "steps diagram: SVG profile drawn");
  if (svg) {
    const sa = await p.getAttribute("svg.step-profile", "aria-label");
    ok(!!sa && sa.length > 20, "steps diagram: has a descriptive aria-label");
  }
  await p.close();
}

console.log("\n=== 5. Trust and legal pages ===");
const LEGAL = ["privacy", "terms", "about", "contact", "disclaimer"];
for (const slug of LEGAL) {
  const html = await readFile(path.join(DIST, `${slug}.html`), "utf8");
  const words = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(/\s+/).length;
  ok(words >= 300, `${slug}: 300+ words of original content (got ${words})`);
  ok(html.includes('data-page="' + slug + '"'), `${slug}: correct data-page attribute`);
  ok(!html.includes("{{"), `${slug}: no unreplaced placeholders`);
}

// Privacy must mention the things AdSense reviewers look for
{
  const privacy = (await readFile(path.join(DIST, "privacy.html"), "utf8")).toLowerCase();
  ok(privacy.includes("adsense"), "privacy: mentions Google AdSense");
  ok(privacy.includes("doubleclick"), "privacy: mentions the DoubleClick DART cookie");
  ok(privacy.includes("gdpr"), "privacy: mentions GDPR");
  ok(privacy.includes("ccpa"), "privacy: mentions CCPA");
  ok(privacy.includes("opt out"), "privacy: explains how to opt out");
  ok(privacy.includes("cookie"), "privacy: explains cookies");
  const terms = (await readFile(path.join(DIST, "terms.html"), "utf8")).toLowerCase();
  ok(terms.includes("intellectual property"), "terms: covers intellectual property");
  ok(terms.includes("liability"), "terms: covers limitation of liability");
  ok(terms.includes("acceptable use"), "terms: covers acceptable use");
  const dis = (await readFile(path.join(DIST, "disclaimer.html"), "utf8")).toLowerCase();
  ok(dis.includes("estimate"), "disclaimer: states that outputs are estimates");
  ok(dis.includes("code"), "disclaimer: says to verify local codes");
}

console.log("\n=== 6. Cookie banner ===");
{
  const p = await browser.newPage();
  await p.goto(`${BASE}/index.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(500);
  const banner = await p.$("#cookie-banner");
  ok(!!banner, "cookie banner: present in the DOM");
  const visible = await p.isVisible("#cookie-banner");
  ok(visible, "cookie banner: visible on first visit");
  const hiddenBefore = await p.evaluate(() => document.getElementById("cookie-banner").hasAttribute("hidden"));
  ok(!hiddenBefore, "cookie banner: not hidden before a choice is made");
  await p.click('[data-consent="accept"]');
  await p.waitForTimeout(300);
  const stored = await p.evaluate(() => localStorage.getItem("pourcost.cookie-consent"));
  eq(stored, "accepted", "cookie banner: choice stored in localStorage");
  const hiddenAfter = await p.evaluate(() => document.getElementById("cookie-banner").hasAttribute("hidden"));
  ok(hiddenAfter, "cookie banner: dismissed after choosing");
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForTimeout(400);
  const visibleAgain = await p.isVisible("#cookie-banner");
  ok(!visibleAgain, "cookie banner: stays dismissed on the next page view");
  await p.close();
}

console.log("\n=== 7. Global FAQ hub ===");
{
  const p = await browser.newPage();
  await p.goto(`${BASE}/faq.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(700);
  const details = await p.$$eval(".faq-item", (els) => els.length);
  ok(details >= 18, `faq hub: ${details} questions rendered (at least 18)`);
  const first = await p.textContent(".faq-group__title");
  ok(/18 most-searched/i.test(first), `faq hub: first group is the global 18 ("${first}")`);
  const badge = (await p.textContent("#faq-count")).trim();
  eq(Number(badge), details, "faq hub: badge matches the rendered question count");

  // The 18 published global questions must all be present by id
  const globalIds = [
    "bags-needed", "mix-ratio-small-slab", "thickness", "rebar-4in", "waste-add",
    "80lb-per-yard", "circular-slab", "lap-splice", "gravel-base", "curing-walk-drive",
    "joint-spacing", "cost-per-sq-ft", "mix-by-hand", "joint-vs-expansion", "yards-needed",
    "sonotube-weight", "psi", "steps-estimate"
  ];
  for (const id of globalIds) {
    ok(await p.$(`#faq-${id}`) !== null, `faq hub: global question "${id}" present`);
  }
  const schemaQs = await p.evaluate(() => {
    let n = 0;
    for (const s of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
      try { const d = JSON.parse(s.textContent); if (d["@type"] === "FAQPage") n = (d.mainEntity || []).length; } catch (e) { /* noop */ }
    }
    return n;
  });
  eq(schemaQs, details, "faq hub: FAQPage schema matches the accordion");
  await p.close();
}

console.log("\n=== 8. Site-wide integrity ===");
{
  const files = (await readdir(DIST)).filter((f) => f.endsWith(".html"));
  ok(files.length >= 23, `site: ${files.length} HTML pages built`);
  for (const f of files) {
    const html = await readFile(path.join(DIST, f), "utf8");
    ok(!/\{\{[A-Z_]+\}\}/.test(html), `${f}: no unreplaced {{PLACEHOLDER}} tokens`);
    ok(!/<!--\s*FAQ_LIST\s*-->/.test(html), `${f}: FAQ list placeholder replaced`);
    ok(!/<!--\s*SCHEMA\s*-->/.test(html), `${f}: schema placeholder replaced`);
    // Every local script referenced must exist. Internal references are
    // page-relative, so they resolve against docs/ rather than the root.
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g)).map((m) => m[1]);
    for (const s of scripts) {
      if (/^(https?:)?\/\//.test(s)) continue;          // external
      const rel = s.replace(/^\.?\//, "");
      ok(existsSync(path.join(DIST, rel)), `${f}: script ${s} exists`);
    }
    // Local links must resolve
    const links = Array.from(html.matchAll(/href="([^"#]*\.(?:html|xml|txt))"/g)).map((m) => m[1]);
    for (const l of new Set(links)) {
      if (/^(https?:)?\/\//.test(l) || l === "") continue; // external
      const rel = l.replace(/^\.?\//, "");
      ok(existsSync(path.join(DIST, rel)), `${f}: link ${l} resolves`);
    }
  }

  // Sitemap covers every page
  const sitemap = await readFile(path.join(DIST, "sitemap.xml"), "utf8");
  const urls = (sitemap.match(/<loc>/g) || []).length;
  ok(urls >= 23, `sitemap: ${urls} URLs listed`);

  // robots.txt present and points at the sitemap
  const robots = await readFile(path.join(DIST, "robots.txt"), "utf8");
  ok(/Sitemap:/i.test(robots), "robots.txt: declares a sitemap");
}

console.log("\n=== 9. Breadcrumbs and navigation ===");
{
  const p = await browser.newPage();
  for (const slug of ["mix-ratio-calculator", "privacy", "faq"]) {
    await p.goto(`${BASE}/${slug}.html`, { waitUntil: "networkidle" });
    await p.waitForTimeout(300);
    const crumbs = await p.$$eval(".crumbs li", (els) => els.length);
    ok(crumbs >= 2, `${slug}: breadcrumb trail present (${crumbs} levels)`);
  }
  await p.goto(`${BASE}/index.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(300);
  const navLinks = await p.$$eval(".main-nav a", (els) => els.map((e) => e.getAttribute("href")));
  ok(navLinks.length >= 5, `nav: ${navLinks.length} top-level links`);
  // Internal links are page-relative so the site works under a sub-path.
  ok(navLinks.some((h) => h.endsWith("faq.html")), "nav: links to the FAQ");
  ok(navLinks.some((h) => h.endsWith("about.html")), "nav: links to About");
  ok(navLinks.some((h) => h.endsWith("contact.html")), "nav: links to Contact");
  const menuLinks = await p.$$eval(".nav-group__menu a", (els) => els.map((e) => e.getAttribute("href")));
  ok(menuLinks.length >= 14, `nav: calculators dropdown lists ${menuLinks.length} tools`);
  await p.close();
}

console.log("\n=== 10. Contact form validation ===");
{
  const p = await browser.newPage();
  await p.goto(`${BASE}/contact.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(400);
  await p.click('#contact-form button[type="submit"]');
  await p.waitForTimeout(300);
  const errs = await p.$$eval(".form-field.has-error", (els) => els.length);
  ok(errs >= 3, `contact: empty submit flags ${errs} fields`);

  await p.fill("#c-name", "Test");
  await p.fill("#c-email", "not-an-email");
  await p.fill("#c-message", "short");
  await p.click('#contact-form button[type="submit"]');
  await p.waitForTimeout(300);
  const emailErr = await p.$eval("#c-email", (el) => el.closest(".form-field").classList.contains("has-error"));
  ok(emailErr, "contact: an invalid email address is rejected");
  await p.close();
}

console.log("\n=== 11. The site works when served from a sub-path ===");
{
  // GitHub Pages serves a project site from /<repo>/, not the domain root.
  // An absolute "/assets/..." would 404 there and kill every calculator, so
  // this serves docs/ under a prefix and checks nothing leaks out of it.
  const PREFIX = "/repo";
  const sub = createServer(async (req, res) => {
    try {
      let q = decodeURIComponent(req.url.split("?")[0]);
      if (!q.startsWith(PREFIX)) { res.writeHead(404); res.end("outside prefix"); return; }
      q = q.slice(PREFIX.length);
      if (q === "/") q = "/index.html";
      const body = await readFile(path.join(DIST, q));
      res.writeHead(200, { "Content-Type": MIME[path.extname(q)] || "text/plain" });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  await new Promise((r) => sub.listen(8171, r));
  const SUB = `http://localhost:8171${PREFIX}`;

  for (const file of ["index.html", "mix-ratio-calculator.html", "slab-thickness-calculator.html",
                      "bag-calculator.html", "sonotube-calculator.html", "control-joint-calculator.html",
                      "steps-calculator.html", "curing-time-calculator.html", "rebar-calculator.html",
                      "faq.html", "privacy.html", "contact.html"]) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errs = [];
    const bad = [];
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("requestfailed", (r) => bad.push(r.url()));
    p.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
    await p.goto(`${SUB}/${file}`, { waitUntil: "networkidle" });
    await p.waitForTimeout(700);
    const out = await p.evaluate(() => {
      const el = document.querySelector(".headline-cost__value, #faq-count, h1");
      return el ? el.textContent.trim() : "";
    });
    const styled = await p.evaluate(() => {
      const sheets = Array.from(document.styleSheets).map((s) => s.href || "");
      return sheets.some((h) => h.indexOf("site.css") !== -1);
    });
    ok(errs.length === 0, `subpath ${file}: no JS errors (${errs.join(" | ")})`);
    ok(bad.length === 0, `subpath ${file}: every asset loaded (${bad.slice(0, 3).join(" | ")})`);
    ok(out !== "", `subpath ${file}: the page rendered a value ("${out}")`);
    ok(styled, `subpath ${file}: the stylesheet was applied`);
    await p.close();
  }
  sub.close();
}

console.log("\n=== 12. Floating tool launcher ===");
{
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${BASE}/slab-thickness-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(700);

  // The button is on every page and starts closed.
  ok(await p.$(".tool-launcher__btn") !== null, "launcher: the round button is present");
  ok(await p.evaluate(() => document.querySelector(".tool-panel").hasAttribute("hidden")),
     "launcher: the drawer starts hidden");
  ok(await p.evaluate(() => document.querySelector(".tool-launcher__btn").getAttribute("aria-expanded") === "false"),
     "launcher: aria-expanded starts false");

  // It carries every calculator, grouped.
  const tiles = await p.$$eval(".tool-tile", (els) => els.map((e) => e.querySelector("strong").textContent));
  ok(tiles.length >= 15, `launcher: ${tiles.length} tools listed`);
  for (const t of ["Slab Thickness Calculator", "Mix Ratio Calculator", "Bag Calculator",
                   "Sonotube Calculator", "Control Joint Spacing", "Steps Calculator",
                   "Curing Time Calculator", "Rebar Calculator"]) {
    ok(tiles.includes(t), `launcher: lists ${t}`);
  }
  const groups = await p.$$eval(".tool-panel__group-title", (els) => els.map((e) => e.textContent));
  ok(groups.length >= 5, `launcher: ${groups.length} groups`);

  // Every tile links to a page that exists.
  const hrefs = await p.$$eval(".tool-tile", (els) => els.map((e) => e.getAttribute("href")));
  for (const h of hrefs) {
    ok(existsSync(path.join(DIST, h)), `launcher: tile ${h} resolves`);
  }

  // Opening it works and reports its state.
  await p.click(".tool-launcher__btn");
  await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.querySelector(".tool-panel").hasAttribute("hidden")),
     "launcher: the drawer opens on click");
  ok(await p.evaluate(() => document.querySelector(".tool-launcher__btn").getAttribute("aria-expanded") === "true"),
     "launcher: aria-expanded flips to true");
  ok(await p.evaluate(() => document.activeElement && document.activeElement.tagName === "INPUT"),
     "launcher: focus moves to the search box");

  // Searching filters the tiles and hides the groups with nothing in them.
  await p.fill(".tool-panel__search input", "joint");
  await p.waitForTimeout(300);
  const hits = await p.$$eval(".tool-tile", (els) => els
    .filter((e) => !e.hasAttribute("hidden"))
    .map((e) => e.querySelector("strong").textContent));
  ok(hits.length === 1 && hits[0] === "Control Joint Spacing",
     `launcher: search narrows the list (${hits.join(", ") || "none"})`);
  ok(await p.evaluate(() => Array.from(document.querySelectorAll(".tool-panel__group"))
    .filter((g) => !g.hasAttribute("hidden")).length === 1),
     "launcher: empty groups are hidden while searching");

  // A search with no hits shows the empty state.
  await p.fill(".tool-panel__search input", "zzzzqqq");
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => !document.querySelector(".tool-panel__empty").hasAttribute("hidden")),
     "launcher: a search with no hits shows the empty message");

  // Escape closes it and hands focus back to the button.
  await p.fill(".tool-panel__search input", "");
  await p.waitForTimeout(200);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.querySelector(".tool-panel").hasAttribute("hidden")),
     "launcher: Escape closes the drawer");
  ok(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("tool-launcher__btn")),
     "launcher: focus returns to the button on close");

  // The drawer must not sit under the cookie banner.
  const overlap = await p.evaluate(() => {
    const b = document.getElementById("cookie-banner");
    const btn = document.querySelector(".tool-launcher__btn");
    if (!b || b.hasAttribute("hidden")) return null;
    const a = btn.getBoundingClientRect(), c = b.getBoundingClientRect();
    return a.bottom > c.top;
  });
  ok(overlap === false, "launcher: the button does not overlap the cookie banner");
  ok(errs.length === 0, `launcher: no JS errors (${errs.join(" | ")})`);
  await p.close();

  // It is on every page, not just the calculators.
  for (const file of ["index.html", "faq.html", "privacy.html", "contact.html", "about.html"]) {
    const q = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    await q.goto(`${BASE}/${file}`, { waitUntil: "networkidle" });
    await q.waitForTimeout(400);
    ok(await q.$(".tool-launcher__btn") !== null, `launcher: present on ${file}`);
    ok(await q.$$eval(".tool-tile", (els) => els.length) >= 15, `launcher: full tool list on ${file}`);
    await q.close();
  }
}

console.log("\n=== 13. No horizontal overflow on a phone ===");
{
  // A grid item defaults to min-width:auto, so one wide table inside a column
  // can push the whole page sideways. Every page has to fit 375px.
  for (const file of (await readdir(DIST)).filter((f) => f.endsWith(".html"))) {
    const p = await browser.newPage({ viewport: { width: 375, height: 800 } });
    await p.goto(`${BASE}/${file}`, { waitUntil: "networkidle" });
    await p.waitForTimeout(350);
    const m = await p.evaluate(() => ({
      s: document.documentElement.scrollWidth,
      c: document.documentElement.clientWidth
    }));
    ok(m.s <= m.c + 1, `${file}: no horizontal overflow at 375px (${m.s} vs ${m.c})`);
    await p.close();
  }
}

console.log("\n=== 14. The launcher works on a phone ===");
{
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${BASE}/rebar-calculator.html`, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.tap(".tool-launcher__btn");
  await p.waitForTimeout(500);
  ok(await p.evaluate(() => !document.querySelector(".tool-panel").hasAttribute("hidden")),
     "launcher mobile: a tap opens the drawer");
  const fit = await p.evaluate(() => {
    const r = document.querySelector(".tool-panel").getBoundingClientRect();
    const s = document.querySelector(".tool-panel__search input").getBoundingClientRect();
    return { overflow: r.left < 0 || r.right > window.innerWidth,
             searchOnScreen: s.top >= 0 && s.bottom <= window.innerHeight };
  });
  ok(!fit.overflow, "launcher mobile: the drawer fits the screen width");
  ok(fit.searchOnScreen, "launcher mobile: the search box stays on screen");
  ok(errs.length === 0, `launcher mobile: no JS errors (${errs.join(" | ")})`);
  await p.close();
}

await browser.close();
server.close();

console.log("\n" + "=".repeat(64));
if (fail) {
  console.log(`FAILURES (${fail}):`);
  failures.forEach((f) => console.log("  - " + f));
}
console.log(`\n${pass} passed, ${fail} failed`);
console.log("=".repeat(64));
process.exit(fail ? 1 : 0);
