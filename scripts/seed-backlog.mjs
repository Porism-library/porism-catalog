// Adds Internet Archive items to backlog.csv from a search: freely downloadable texts on
// mathematics dated before the public-domain cutoff (lib.mjs), most downloaded first.  Rows already in the file keep
// their status; new ones come in as `new`, or `duplicate` when the catalog has the scan.
//   node scripts/seed-backlog.mjs [--max 3000]
import fs from "node:fs";
import { loadRaw, publicDomainCutoff } from "./lib.mjs";
import { BACKLOG_FILE, knownScans, loadBacklog, toCsv } from "./backlog.mjs";

const max = Number(process.argv[process.argv.indexOf("--max") + 1]) || 3000;
// Lending-library items (controlled digital lending) are not free scans; leave them out.
const QUERY = `mediatype:texts AND subject:mathematics AND year:[1700 TO ${publicDomainCutoff() - 1}] ` +
  'AND NOT collection:(inlibrary OR printdisabled OR lendinglibrary OR internetarchivebooks)';
const LANG = { english: "en", eng: "en", german: "de", ger: "de", deu: "de", french: "fr", fre: "fr", fra: "fr",
  latin: "la", lat: "la", italian: "it", ita: "it", spanish: "es", spa: "es" };

async function search(page, rows) {
  const q = new URLSearchParams({ q: QUERY, rows: String(rows), page: String(page), output: "json" });
  for (const f of ["identifier", "title", "creator", "year", "language", "downloads"]) q.append("fl[]", f);
  q.append("sort[]", "downloads desc");
  const res = await fetch(`https://archive.org/advancedsearch.php?${q}`, {
    headers: { "User-Agent": "porism-catalog/0.1 (+https://github.com/porism-library/porism-catalog)" },
  });
  if (!res.ok) throw new Error(`Internet Archive search: ${res.status}`);
  return (await res.json()).response.docs;
}

const first = (v) => (Array.isArray(v) ? v[0] : v) ?? "";
const raw = loadRaw();
const known = knownScans(raw.records.map((r) => r.data));
const backlog = loadBacklog();
const have = new Set(backlog.map((b) => b.ia_id));
let added = 0;
for (let page = 1; added < max; page++) {
  const docs = await search(page, 500);
  for (const d of docs) {
    if (have.has(d.identifier) || added >= max) continue;
    have.add(d.identifier);
    const lang = String(first(d.language)).toLowerCase();
    backlog.push({
      ia_id: d.identifier,
      title: String(first(d.title)).replace(/\s+/g, " ").trim(),
      creator: String(first(d.creator)).replace(/\s+/g, " ").trim(),
      year: String(first(d.year)),
      language: LANG[lang] || lang,
      downloads: String(d.downloads ?? ""),
      status: known.has(d.identifier) ? "duplicate" : "new",
      record: "",
      note: known.has(d.identifier) ? "the catalog already has this scan" : "",
    });
    added++;
  }
  if (docs.length < 500) break;
}
fs.writeFileSync(BACKLOG_FILE, toCsv(backlog));
console.log(`backlog.csv: ${backlog.length} items (${added} added)`);
