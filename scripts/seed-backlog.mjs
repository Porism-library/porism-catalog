// Adds Internet Archive items to backlog.csv from a few searches: freely downloadable texts on
// mathematics dated before the public-domain cutoff (lib.mjs), most downloaded first.  Rows already in the file keep
// their status; new ones come in as `new`, or `duplicate` when the catalog has the scan.  The order in
// which scouts take them is scoutOrder in backlog.mjs, not the order of the file.
//   node scripts/seed-backlog.mjs [--max 1500]      at most this many new rows from each search
import fs from "node:fs";
import { loadRaw, publicDomainCutoff } from "./lib.mjs";
import { BACKLOG_FILE, knownScans, loadBacklog, mend, toCsv } from "./backlog.mjs";

const max = Number(process.argv[process.argv.indexOf("--max") + 1]) || 1500;
const any = (field, terms) => `${field}:(${terms.map((t) => `"${t}"`).join(" OR ")})`;
// Many scans of mathematics are filed under their topic only, or, for books not in English, under
// subjects in their own language or none at all.  A search of its own for each keeps the English
// books, which are downloaded far more, from crowding out the rest.
const SEARCHES = {
  mathematics: "subject:mathematics",
  topics: any("subject", ["algebra", "geometry", "calculus", "number theory", "theory of numbers", "numbers, theory of",
    "differential equations", "integral equations", "functions", "elliptic functions", "bessel functions",
    "group theory", "groups, theory of", "invariants", "determinants", "set theory", "topology", "probabilities",
    "calculus of variations", "vector analysis", "quaternions", "infinite series", "series, infinite", "mathematical physics"]),
  "German, French and Italian": `(${any("subject", ["mathematik", "geometrie", "zahlentheorie", "differentialgleichungen",
    "funktionentheorie", "mathématiques", "géométrie", "algèbre", "matematica", "geometria"])} OR ${any("title", [
    "mathematik", "mathematische", "geometrie", "zahlentheorie", "differentialgleichungen", "integralgleichungen", "funktionentheorie",
    "invariantentheorie", "mengenlehre", "variationsrechnung", "wahrscheinlichkeitsrechnung", "mathématiques", "géométrie",
    "algèbre", "équations différentielles", "théorie des fonctions", "théorie des nombres", "calcul différentiel",
    "calcul intégral", "matematica", "geometria", "equazioni differenziali", "teoria delle funzioni"])}) `
    + "AND language:(ger OR german OR deu OR fre OR french OR fra OR ita OR italian)",
};
// Lending-library items (controlled digital lending) are not free scans; leave them out.
const query = (what) => `mediatype:texts AND ${what} AND year:[1700 TO ${publicDomainCutoff() - 1}] ` +
  "AND NOT collection:(inlibrary OR printdisabled OR lendinglibrary OR internetarchivebooks)";
const LANG = { english: "en", eng: "en", german: "de", ger: "de", deu: "de", french: "fr", fre: "fr", fra: "fr",
  latin: "la", lat: "la", italian: "it", ita: "it", spanish: "es", spa: "es" };

async function search(what, page, rows) {
  const q = new URLSearchParams({ q: query(what), rows: String(rows), page: String(page), output: "json" });
  for (const f of ["identifier", "title", "creator", "year", "language", "downloads", "volume"]) q.append("fl[]", f);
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
const rows = new Map(backlog.map((b) => [b.ia_id, b]));

const plainTitle = (d) => mend(first(d.title)).replace(/\s+/g, " ").trim();

// The title, with the volume when only Internet Archive's volume field gives it, so that the
// volumes of a set can be told from copies of one book.
function titleOf(d) {
  const title = plainTitle(d);
  const volume = String(first(d.volume)).replace(/\s+/g, " ").trim();
  return !/^\d{1,3}$/.test(volume) || /\b(vol|volume|bd|band|tome?|teil|theil|part|parte)\b/i.test(title) ? title : `${title}, vol. ${volume}`;
}

const counts = [];
for (const [name, what] of Object.entries(SEARCHES)) {
  let added = 0;
  for (let page = 1; added < max; page++) {
    const docs = await search(what, page, 500);
    for (const d of docs) {
      const row = rows.get(d.identifier);
      if (row) {
        if (row.title === plainTitle(d)) row.title = titleOf(d);
        continue;
      }
      if (added >= max) continue;
      const lang = String(first(d.language)).toLowerCase();
      const item = {
        ia_id: d.identifier,
        title: titleOf(d),
        creator: mend(first(d.creator)).replace(/\s+/g, " ").trim(),
        year: String(first(d.year)),
        language: LANG[lang] || lang,
        downloads: String(d.downloads ?? ""),
        status: known.has(d.identifier) ? "duplicate" : "new",
        record: "",
        note: known.has(d.identifier) ? "the catalog already has this scan" : "",
      };
      rows.set(item.ia_id, item);
      backlog.push(item);
      added++;
    }
    if (docs.length < 500) break;
  }
  counts.push(`${added} from ${name}`);
}
fs.writeFileSync(BACKLOG_FILE, toCsv(backlog));
console.log(`backlog.csv: ${backlog.length} items (added ${counts.join(", ")})`);
