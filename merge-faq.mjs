/* ==========================================================================
   merge-faq.mjs — regenerate the PAGE_FAQ_GENERATED block in assets/js/faq.js
   from the JSON files in content/faq/. Run after adding or editing a
   page's question set. The block between the markers is rewritten in
   full; everything else in faq.js is left alone.
   ========================================================================== */
import { readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(__dirname, "content/faq");
const TARGET = path.join(__dirname, "assets/js/faq.js");

const BEGIN = "  var PAGE_FAQ_GENERATED = {";
const END = "  };";
const marker = "  var PAGE_FAQ = Object.assign({}, PAGE_FAQ_BASE, PAGE_FAQ_GENERATED);";

const files = (await readdir(DIR)).filter((f) => f.endsWith(".json")).sort();
const entries = {};

for (const file of files) {
  const key = path.basename(file, ".json");
  const list = JSON.parse(await readFile(path.join(DIR, file), "utf8"));
  if (!Array.isArray(list) || !list.length) {
    console.warn(`  ! ${file} is empty — skipped`);
    continue;
  }
  for (const item of list) {
    if (!item.id || !item.q || !item.a) {
      throw new Error(`${file}: every entry needs id, q and a`);
    }
  }
  entries[key] = list;
  console.log(`  ✓ ${key} — ${list.length} questions`);
}

// Guard: an id that already exists in CORE or GLOBAL_EXTRA would render twice
// on the hub (once in the global group, once in its page group) while the
// deduplicated count in faqFor() says otherwise. Fail loudly instead.
const faqSrc = await readFile(TARGET, "utf8");
const reserved = new Set();
for (const m of faqSrc.matchAll(/id:\s*"([a-z0-9-]+)"/g)) {
  // Only ids inside the CORE / GLOBAL_EXTRA blocks are reserved.
  const head = faqSrc.slice(0, m.index);
  const inCore = head.lastIndexOf("var CORE = [") > head.lastIndexOf("var PAGE_FAQ_BASE");
  const inGlobal = head.lastIndexOf("var GLOBAL_EXTRA = [") > head.lastIndexOf("var PAGE_FAQ_BASE");
  if (inCore || inGlobal) reserved.add(m[1]);
}
for (const key of Object.keys(entries)) {
  for (const it of entries[key]) {
    if (reserved.has(it.id)) {
      throw new Error(
        `content/faq/${key}.json: id "${it.id}" already exists in CORE or GLOBAL_EXTRA. ` +
          `It would render twice on the FAQ hub. Give it a distinct id.`
      );
    }
  }
}

// Serialise as JS object literal source.
const body = Object.keys(entries)
  .map((key) => {
    const items = entries[key]
      .map(
        (it) =>
          `      {\n` +
          `        id: ${JSON.stringify(it.id)},\n` +
          `        q: ${JSON.stringify(it.q)},\n` +
          `        a: ${JSON.stringify(it.a)}\n` +
          `      }`
      )
      .join(",\n");
    return `    ${JSON.stringify(key)}: [\n${items}\n    ]`;
  })
  .join(",\n");

const block = `${BEGIN}\n${body}\n${END}\n\n`;

let src = await readFile(TARGET, "utf8");
const start = src.indexOf(BEGIN);
const endIdx = src.indexOf(END, start);
if (start === -1 || endIdx === -1) throw new Error("could not find the generated block markers in faq.js");
src = src.slice(0, start) + block + src.slice(endIdx + END.length);
if (!src.includes(marker)) throw new Error("merge marker missing from faq.js");
await writeFile(TARGET, src, "utf8");
console.log(`\nMerged ${Object.keys(entries).length} page question set(s) into faq.js`);
