// Lists the volumes that may still be under copyright where it lasts for the author's life
// plus 70 years, as in most of Europe. The US rule our records rest on goes by the publication
// date, so a book can be public domain here and protected there.
//
//   node scripts/life-plus-70.mjs            the list, as Markdown
//   PORISM_YEAR=2027 node scripts/life-plus-70.mjs   as of another year
//
// It reads `people` in books/*.yml. Protection runs to the end of the 70th year after the
// death, so someone who died in 1956 is protected through 2026. This is a list for a person to
// act on, not legal advice: it knows nothing of a country's exceptions or other terms.
import { pathToFileURL } from "node:url";
import { loadRaw } from "./lib.mjs";

export const TERM = 70;
// Someone whose year is unknown counts as settled when they would have had to live this long
// after the volume came out to be protected still.
const LIFE_AFTER = 90;

const authorsOf = (r) => new Set([...(r.authors || []), ...(r.contents || []).flatMap((e) => e.authors || [])]);

// Mistakes in a record's `people`, as messages.
export function checkPeople(r) {
  const out = [];
  const authors = authorsOf(r);
  const seen = new Set();
  for (const p of r.people || []) {
    const key = `${p.name}|${p.role || "author"}`;
    if (seen.has(key)) out.push(`people: "${p.name}" is there twice`);
    seen.add(key);
    if (!p.role && !authors.has(p.name)) out.push(`people: "${p.name}" is not an author of the volume or of an article; give a role or match the name`);
    if (typeof p.died === "number" && !p.source) out.push(`people: "${p.name}" needs a source for the year`);
  }
  return out;
}

// What stands in the way of a volume in a life+70 country in `year`:
// { protected: [{ name, role, died, until, entries }], unknown: [...], missing: [...] }.
// `missing` are authors nobody has looked up yet. `entries` are the articles an author wrote.
export function abroad(r, year) {
  const out = { protected: [], unknown: [], missing: [] };
  const entries = (name) => (r.contents || []).filter((e) => e.authors?.includes(name)).map((e) => e.id);
  for (const p of r.people || []) {
    const who = { ...p, role: p.role || "author", entries: p.role ? [] : entries(p.name) };
    if (p.died === "unknown") {
      if (r.published.year + LIFE_AFTER + TERM >= year) out.unknown.push(who);
    }
    else if (typeof p.died === "number" && p.died + TERM >= year) out.protected.push({ ...who, until: p.died + TERM });
  }
  const known = new Set((r.people || []).filter((p) => !p.role).map((p) => p.name));
  for (const name of authorsOf(r)) if (!known.has(name)) out.missing.push({ name, role: "author", entries: entries(name) });
  if (!authorsOf(r).size) out.missing.push({ name: "its articles are not in the record yet", role: "author", entries: [] });
  return out;
}

export function report(records, year) {
  const rows = records.map((r) => ({ r, a: abroad(r, year) }));
  const who = (p) => `${p.name}${p.role === "author" ? "" : ` (${p.role})`}${p.died > 0 ? `, d. ${p.died}, protected through ${p.until}` : ""}${p.entries.length ? ` [${p.entries.join(", ")}]` : ""}`;
  const section = (title, key, skip = () => false) => {
    const hit = rows.filter(({ a }) => a[key].length && !skip(a));
    return [`## ${title}: ${hit.length}`, "", ...hit.flatMap(({ r, a }) => [`- **${r.title}** (${r.published.year}), \`${r.id}\`, ${r.status}`, ...a[key].map((p) => `  - ${who(p)}`)]), ""];
  };
  return [
    `# Life plus ${TERM} years, as of ${year}: ${records.length} volumes`, "",
    ...section(`Someone died less than ${TERM} years ago`, "protected"),
    ...section("No such person, but a death year was not found", "unknown", (a) => a.protected.length),
    ...section("Authors not looked up yet", "missing"),
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const year = Number(process.env.PORISM_YEAR) || new Date().getUTCFullYear();
  console.log(report(loadRaw().records.map((x) => x.data), year));
}
