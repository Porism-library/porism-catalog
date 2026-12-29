// Works that Porism's own books cite often and Porism does not have.
//
// `theon citations` writes citations.csv, every citation in every transcribed book.  A journal
// volume or a book that at least ENOUGH of our volumes cite goes into often-cited.csv with an
// Internet Archive scan, and the scan into backlog.csv, where the scouts find it: they check it
// like any other item, and a person approves the record they propose (scripts/backlog.mjs).
//   node scripts/often-cited.mjs [--no-search]     refreshes both files from citations.csv
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw, publicDomainCutoff } from "./lib.mjs";
import { BACKLOG_FILE, isSerial, knownScans, loadBacklog, mend, toCsv } from "./backlog.mjs";
import { cell, readCsv } from "./csv.mjs";

export const CITATIONS_FILE = path.join(ROOT, "citations.csv");
export const OFTEN_CITED_FILE = path.join(ROOT, "often-cited.csv");
export const COLUMNS = ["work", "author", "volume", "year", "books", "entries", "cited_in", "scan", "looked"];
export const ENOUGH = 3;             // of our volumes, a journal volume counting as one
const SEARCHES = 60;                 // works looked up at Internet Archive in one run
const LOOK_AGAIN_DAYS = 30;          // before a work without a scan is looked up again

export const loadOftenCited = (file = OFTEN_CITED_FILE) => readCsv(file);

const plain = (s) => (s || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe").replace(/ß/g, "ss")
  .match(/[\p{L}\p{N}]+/gu)?.join(" ") || "";
const ARTICLES = /^(?:(?:the|a|an|la|le|les|l|die|der|das) )+(?=.)/;
// Collected works and periodicals are cited by many titles and volumes, so a title says too little.
const NOT_ONE_BOOK = /\b(proc|trans|mem|bull|jour|journ|rep|report|ber|abh|acad|ac|ak|akad|accad|soc|encyk\w*|werke|papers|works|oeuvres|rend\w*|zeitschr|sitz\w*|ann|nachr|mag|quart|arch|comm|r s|m s)\b/;
const count = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);

// citations: the rows of citations.csv.  Returns the works cited by enough of our volumes, most
// cited first, each with where it is cited.
export function oftenCited(citations, { enough = ENOUGH, cutoff = publicDomainCutoff() } = {}) {
  const groups = new Map();
  const put = (key, c) => groups.set(key, [...(groups.get(key) || []), c]);
  for (const c of citations) {
    if (c.to || c.note !== "not in the catalog") continue;
    if (c.kind === "journal") put(`${c.work}|${c.volume}`, c);
    else {
      const title = plain(c.work).replace(ARTICLES, "");
      if (c.author && title.split(" ").length > 1 && !NOT_ONE_BOOK.test(title) && !isSerial(title)) put(`${title}|${c.author}`, c);
    }
  }
  const out = [];
  for (const rows of groups.values()) {
    // The same volume number in another series of a journal is another volume: the years tell.
    const eras = [];
    for (const c of rows.filter((x) => x.kind === "journal" && x.year).sort((a, b) => a.year - b.year)) {
      const last = eras.at(-1);
      if (last && c.year - last[0].year <= 2) last.push(c);
      else eras.push([c]);
    }
    const undated = rows.filter((x) => x.kind !== "journal" || !x.year);
    const sets = eras.length === 1 ? [[...eras[0], ...undated]] : eras.length ? eras : [undated];
    for (const set of sets) {
      const books = [...new Set(set.map((c) => c.book))].sort();
      const year = count(set.filter((c) => c.year).map((c) => c.year))[0]?.[0] || "";
      if (books.length < enough || (year && Number(year) >= cutoff)) continue;
      out.push({
        kind: set[0].kind, work: count(set.map((c) => c.work))[0][0], author: set[0].author || "", volume: set[0].kind === "journal" ? set[0].volume : "", year,
        books: String(books.length), entries: String(new Set(set.map((c) => `${c.book}/${c.entry}`)).size), cited_in: books.join(" "),
      });
    }
  }
  return out.sort((a, b) => b.books - a.books || b.entries - a.entries || a.work.localeCompare(b.work) || a.volume - b.volume);
}

const keyOf = (w) => [plain(w.work).replace(ARTICLES, ""), w.author, w.volume, w.volume && w.year ? Math.round(Number(w.year) / 5) : ""].join("|");
const same = (a, b) => keyOf({ ...a, year: "" }) === keyOf({ ...b, year: "" }) && (!a.volume || !a.year || !b.year || Math.abs(a.year - b.year) <= 2);

// The file keeps its order and new works join at the end, because a scout job is named after its
// first item.  A work that the catalog has by now keeps its row, which gives the record its rank.
export function mergeOften(old, now) {
  const rows = old.map((o) => {
    const n = now.find((w) => same(o, w));
    return n ? { ...o, books: n.books, entries: n.entries, cited_in: n.cited_in, year: o.year || n.year } : o;
  });
  for (const n of now) if (!old.some((o) => same(o, n))) rows.push({ ...n, scan: "", looked: "" });
  return rows;
}

const csv = (rows) => `${[COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(","))].join("\n")}\n`;

export const volumeNumber = (v) => /\d+/.exec(String(v || "").replace(/\(.*?\)|\b1[5-9]\d\d\b/g, " "))?.[0].replace(/^0+/, "") || "";

// The best of the Internet Archive's answers for a work, or null.  A volume scanned issue by
// issue has no one item, so it is left out.  An identifier such as sim_mathematische-annalen_1909_67
// gives the volume's own year; the other dates are often the journal's first, so they are not
// held against a scan.
export function chooseScan(work, docs, { taken = new Set(), cutoff = publicDomainCutoff() } = {}) {
  const name = plain(work.work).replace(ARTICLES, "").split(" ");
  const good = docs.filter((d) => {
    const dated = /_(\d{4})(?:-\d{4})?_/.exec(d.identifier)?.[1];       // the microfilm sets name each volume's own year
    if (taken.has(d.identifier) || /contents|index|supplement/i.test(d.identifier)) return false;
    const title = ` ${plain([d.title].flat().join(" ")).replace(/ae|oe|ue/g, (m) => m[0])} `;
    if (!name.every((w) => title.includes(` ${w.replace(/ae|oe|ue/g, (m) => m[0])} `))) return false;
    if (!work.volume) return !d.year || Number(d.year) < cutoff;
    if (volumeNumber(d.volume) !== work.volume) return false;
    if (/_\d{4}-\d\d_|_\d{4}[^_]*_\d+_\d/.test(d.identifier)) return false;      // one issue
    return !dated || (Number(dated) < cutoff && (!work.year || Math.abs(dated - work.year) <= 2));
  });
  const score = (d) => (work.volume && /_\d{4}(?:-\d{4})?_/.test(d.identifier) ? 1e9 : 0) + (Number(d.downloads) || 0);
  return good.sort((a, b) => score(b) - score(a))[0] || null;
}

const LANGUAGES = { eng: "en", english: "en", ger: "de", german: "de", fre: "fr", french: "fr", ita: "it", italian: "it", lat: "la", latin: "la" };
// The microfilm sets call every journal English, so their language is left out.
const language = (d) => (/_\d{4}(?:-\d{4})?_/.test(d.identifier) ? "" : LANGUAGES[String([d.language].flat()[0] || "").toLowerCase()] || "");

async function search(work) {
  const words = plain(work.work).replace(ARTICLES, "");
  // The Archive writes "für" as "fur" or "fuer" too, so words with an accent are left to chooseScan.
  const all = work.work.match(/[\p{L}\p{N}]+/gu).filter((w) => w.length > 2);
  const ascii = all.filter((w) => /^[a-z0-9]+$/i.test(w));
  const title = (ascii.length > 1 ? ascii : all).map((w) => `title:(${w})`).join(" AND ");
  const q = `mediatype:texts AND NOT access-restricted-item:true AND ${title} AND ${work.volume ? `volume:(${work.volume})` : `creator:(${work.author})`}`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&${["identifier", "title", "creator", "volume", "year", "language", "downloads"].map((f) => `fl[]=${f}`).join("&")}&rows=100&output=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Internet Archive answered ${res.status} for ${words}`);
  return (await res.json()).response.docs;
}

async function main() {
  const { records } = loadRaw();
  const cutoff = publicDomainCutoff();
  const rows = mergeOften(loadOftenCited(), oftenCited(readCsv(CITATIONS_FILE)));
  const backlog = loadBacklog();
  const inBacklog = new Map(backlog.map((b) => [b.ia_id, b]));
  const today = new Date().toISOString().slice(0, 10);
  let left = process.argv.includes("--no-search") ? 0 : SEARCHES;
  // A scan the scouts turned back, or found to be in the catalog already, is no use again.
  const taken = new Set([...backlog.filter((b) => b.status !== "new").map((b) => b.ia_id), ...knownScans(records.map((r) => r.data)), ...rows.map((r) => r.scan).filter(Boolean)]);
  for (const w of rows) {
    if (w.scan && inBacklog.get(w.scan)?.status === "rejected") Object.assign(w, { scan: "", looked: "" });
    if (w.scan || !left || (w.looked && Date.parse(today) - Date.parse(w.looked) < LOOK_AGAIN_DAYS * 864e5)) continue;
    left--;
    try {
      const d = chooseScan(w, await search(w), { taken, cutoff });
      w.looked = today;
      if (!d) continue;
      w.scan = d.identifier;
      taken.add(d.identifier);
      if (!inBacklog.has(d.identifier)) {
        const one = (v) => mend([v ?? ""].flat()[0]);
        const row = { ia_id: d.identifier, title: one(d.title) + (w.volume && !/\bvol/i.test(one(d.title)) ? `, vol. ${w.volume}` : ""), creator: one(d.creator),
          year: String(d.year || ""), language: language(d), downloads: String(d.downloads || 0), status: "new", record: "", note: "" };
        backlog.push(row);
        inBacklog.set(d.identifier, row);
      }
    } catch (e) {
      console.log(`::warning::${String(e.message).slice(0, 200)}`);
      break;                                     // the Archive is down or refuses: another day
    }
  }
  fs.writeFileSync(OFTEN_CITED_FILE, csv(rows));
  fs.writeFileSync(BACKLOG_FILE, toCsv(backlog));
  console.log(`${rows.length} work(s) cited by ${ENOUGH} or more of our volumes and not in the catalog; ${rows.filter((r) => r.scan).length} have a scan`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
