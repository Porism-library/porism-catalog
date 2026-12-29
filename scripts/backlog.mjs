// The backlog: Internet Archive items that may be worth adding to the catalog, kept in
// backlog.csv rather than as records.  Scout jobs work through it ten rows at a time:
// a worker checks each item (a free, downloadable scan; title page and imprint dated
// before the public-domain cutoff; not a later reprint or translation) and proposes a record by pull request.
// A person approves a proposal by merging it.  Nothing enters the queue on its own.
import path from "node:path";
import { ROOT } from "./lib.mjs";
import { cell, parseCsv, readCsv } from "./csv.mjs";

export const BACKLOG_FILE = path.join(ROOT, "backlog.csv");
export const COLUMNS = ["ia_id", "title", "creator", "year", "language", "downloads", "status", "record", "note"];
// new: not yet scouted. proposed: a record was proposed (see `record`). rejected: the scout
// found a reason not to (see `note`). duplicate: the catalog already has this scan.
export const STATUSES = ["new", "proposed", "rejected", "duplicate"];
export const SCOUT_BATCH = 10;
export const SCOUT_OPEN = 3;
export const CITED_OPEN = 2; // still-cited scout batches open at once, on top of SCOUT_OPEN
export const OFTEN_OPEN = 1; // batches of works our own books cite often, on top of both

export { parseCsv };

// The Internet Archive holds some titles and names whose accents were stored as UTF-8 and read back
// as Latin-1, once or twice over ("hÃ¶here" for "höhere").  This puts them right and drops control
// characters, which newer versions of GitHub's `gh` refuse to print.  Other text stays as it is.
export function mend(text) {
  let s = String(text ?? "");
  for (let i = 0; i < 2; i++) {
    s = s.replace(/(?:\xc3[\x80-\xbf]|[\xc4\xc5\xca-\xcd][\x80-\xaa\xac-\xba\xbc-\xbf]|\xc2[\x80-\xbf]|\xe2[\x80-\x9f][\x80-\xbf])+/g,
      (m) => Buffer.from(m, "latin1").toString("utf8"));
  }
  if (s !== String(text ?? "")) s = s.normalize("NFC");
  return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "");
}

export function toCsv(items) {
  return [COLUMNS.join(","), ...items.map((it) => COLUMNS.map((c) => cell(it[c])).join(","))].join("\n") + "\n";
}

export function loadBacklog(file = BACKLOG_FILE) {
  return readCsv(file);
}

// Every Internet Archive identifier the catalog already records as a scan.
export function knownScans(records) {
  return new Set(records.flatMap((r) => (r.scans || []).filter((s) => s.provider === "internet-archive").map((s) => s.provider_id)));
}

// The Internet Archive items named in cited.yml, in its order (most cited first).
export function citedScans(cited = []) {
  return [...new Set(cited.flatMap((c) => c.scans || []))];
}

// Lower-case words of a title or name, without accents.
const words = (s) => (s || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe").match(/[\p{L}\p{N}]+/gu) || [];

// Journals and collected works, whose volumes share a title: never treated as copies of each other.
const SERIAL = /\b(abhandlungen|acta|annal\w*|archiv|atti|berichte|bulletin|comptes|enc[yi][ck]lop\w*|gesammelte|giornale|jahrbuch\w*|jahresbericht\w*|journal|magazine|memoirs|memoires|monatshefte|monthly|periodical|proceedings|rendiconti|repository|revue|sitzungsberichte|transactions|zeitschrift|oeuvres|opera|opere|werke|works|papers)\b/;

export const isSerial = (title) => SERIAL.test(words(title).join(" "));

// Rows with the same key look like scans of the same printing: the same title up to its
// subtitle, any volume number in the title, the author's surname (or whichever name comes first), and year.
function copyKey(b) {
  const title = words(b.title);
  const main = words((b.title || "").split(/\s*[:;/]\s*/)[0]);
  if (!main.length || !b.year || SERIAL.test(title.join(" "))) return null;
  const volume = /\b(?:vol(?:ume)?|bd|band|tome?|teil|theil|part|parte)\b ?(\w+)/.exec(title.join(" "))?.[1] || "";
  // A long title is enough by itself: records differ in whom they name first (Euclid or the editor).
  const name = main.length >= 8 ? "" : words((b.creator || "").split(/[,;]/)[0]).at(-1) || "";
  return [main.join(" "), volume, name, b.year].join("|");
}

// School books, by their titles; anything the title does not settle counts as not one.  Before
// 1800 an arithmetic is as likely to be of historical interest, so those are left alone.
const SCHOOL = [
  /\b(mental|practical|commercial|business|primary|elementary|intermediate|advanced|complete|graded|rational|written|intellectual|common school|high school|grammar school|new|modern|american|academic|progressive|standard|industrial|vocational|essentials of|treatise on|of|first|second|third|junior) arithmetic\b/,
  /^(the |an? )?arithmetic\b(?! (of|and geometric|theory))/, /\barithmetics\b/, /\b(algebra|euclid|geometry|trigonometry) for beginners\b/,
  /\b(examples|exercises|book|problems) in arithmetic\b/,
  /\b(for|in|use of|high|secondary|elementary|primary|grammar|public|common|preparatory|graded|evening|trade) schools?\b/,
  /\bschool (algebra|geometry|arithmetic|mathematics|trigonometry)\b/,
  /\b(elementary|beginners|first (year|course in|book of|steps in)|second (year|course in)|third year|junior|practical|shop|vocational) (algebra|mathematics)\b/,
  /\b(rechenbuch|rechenunterricht|schulgebrauch\w*|schulen|gymnasi\w*|lehranstalten|realschulen|mittelschulen)\b/,
  /\b(ecoles? (primaires?|normales? primaires?)|lycees|classes? (de|elementaires?)|baccalaureat|scuole)\b/,
  /\bteach(ing|ers?)\b/,
];
const NOT_SCHOOL = /\b(higher|theory of|disquisitiones|grundlagen|foundations|philosophy|standpunkte?|history|geschichte|sans[ck]rit|polytechnique)\b/;
export function isSchoolBook(b) {
  if (Number(b.year) < 1800) return false;
  const title = words(b.title).join(" ");
  return !NOT_SCHOOL.test(title) && !SERIAL.test(title) && SCHOOL.some((re) => re.test(title));
}

// The order in which scouts take the new rows, most downloaded first within each step:
//   0. the first scan of each work;
//   1. another copy, once every copy before it has been turned back;
//   2. school books;
//   3. copies of a work that has a scan proposed, or one still to be checked.
// Finishing one batch must not reshuffle the batches after it, since a job is named after its
// first item: a copy that becomes the next to try therefore goes after the first scans, not among them.
export function scoutOrder(backlog, { known = new Set(), cited = new Set() } = {}) {
  const downloads = (b) => Number(b.downloads) || 0;
  const sorted = backlog.map((b, i) => [b, i])
    .sort(([a, i], [b, j]) => cited.has(b.ia_id) - cited.has(a.ia_id) || downloads(b) - downloads(a) || i - j)
    .map(([b]) => b);
  const groups = new Map();
  for (const b of sorted) {
    const key = copyKey(b) ?? `scan|${b.ia_id}`;
    groups.set(key, [...(groups.get(key) || []), b]);
  }
  const step = new Map();
  for (const copies of groups.values()) {
    const waiting = copies.filter((b) => b.status === "new" && !known.has(b.ia_id));
    const taken = copies.some((b) => b.status === "proposed" || b.status === "duplicate" || known.has(b.ia_id));
    waiting.forEach((b, i) => step.set(b, taken || i > 0 ? 3 : isSchoolBook(b) ? 2 : copies.length > waiting.length ? 1 : 0));
  }
  return [0, 1, 2, 3].flatMap((n) => sorted.filter((b) => step.get(b) === n));
}

// Scout jobs over the rows still `new`, skipping scans the catalog already has.  Items named
// in cited.yml (works still cited today) get batches of their own, in cited.yml order, ahead of
// the rest and a higher rank; then the works our own books cite often (often-cited.csv, in its
// order); the rest go in the order of scoutOrder.  A job's id names its first
// item, so it stays the same until that batch is done.
export function buildScoutJobs(backlog, records, { batch = SCOUT_BATCH, open = SCOUT_OPEN, cited = [], citedOpen = CITED_OPEN, often = [], oftenOpen = OFTEN_OPEN } = {}) {
  const known = knownScans(records);
  const todo = scoutOrder(backlog, { known, cited: new Set(citedScans(cited)) });
  const todoIds = new Set(todo.map((b) => b.ia_id));
  const citedTodo = citedScans(cited).filter((id) => todoIds.has(id));
  const citedSet = new Set(citedTodo);
  const oftenTodo = [...new Set(often.map((w) => w.scan))].filter((id) => todoIds.has(id) && !citedSet.has(id));
  const named = new Set([...citedTodo, ...oftenTodo]);
  const rest = todo.map((b) => b.ia_id).filter((id) => !named.has(id));
  const jobs = [];
  const batches = (ids, max, extra) => {
    for (let i = 0, n = 0; i < ids.length && n < max; i += batch, n++) {
      const items = ids.slice(i, i + batch);
      jobs.push({
        job_id: `scout/${items[0]}`,
        kind: "scout",
        book_id: null,
        items,
        depends_on: [],
        claim: null,
        issue: null,
        ...extra(items),
      });
    }
  };
  batches(citedTodo, citedOpen, (items) => ({ title: `${items.length} still-cited works`, rank: 2, cited: true }));
  batches(oftenTodo, oftenOpen, (items) => ({ title: `${items.length} works our books cite`, rank: 1, often: true }));
  batches(rest, open, (items) => ({ title: `${items.length} Internet Archive items`, rank: 0 }));
  return jobs;
}

export function validateBacklog(backlog, records) {
  const errors = [];
  const seen = new Set();
  const ids = new Set(records.map((r) => r.id));
  backlog.forEach((b, i) => {
    const where = `backlog.csv row ${i + 2} (${b.ia_id || "no id"})`;
    if (!/^[A-Za-z0-9._-]+$/.test(b.ia_id || "")) errors.push(`${where}: bad Internet Archive identifier`);
    if (seen.has(b.ia_id)) errors.push(`${where}: listed twice`);
    seen.add(b.ia_id);
    if (!STATUSES.includes(b.status)) errors.push(`${where}: status "${b.status}" is not one of ${STATUSES.join(", ")}`);
    if (b.status === "proposed" && !ids.has(b.record)) errors.push(`${where}: proposed, but there is no record "${b.record}"`);
    if (b.status === "rejected" && !b.note) errors.push(`${where}: rejected without a note saying why`);
  });
  return errors;
}

// cited.yml: works published before the cutoff that are still cited today, most cited first.
// Every scan it names must be a backlog row or a scan of a catalog record, so scouts can find it.
export function validateCited(cited, backlog, records, recordIds, cutoff) {
  const errors = [];
  if (!Array.isArray(cited)) return ["cited.yml: must be a list"];
  const inBacklog = new Set(backlog.map((b) => b.ia_id));
  const known = knownScans(records);
  const seen = new Set();
  cited.forEach((c, i) => {
    const where = `cited.yml entry ${i + 1} (${c?.id || "no id"})`;
    if (!/^[a-z0-9-]+$/.test(c?.id || "")) errors.push(`${where}: id must be lowercase letters, digits and hyphens`);
    if (seen.has(c.id)) errors.push(`${where}: listed twice`);
    seen.add(c.id);
    if (!c.title) errors.push(`${where}: needs a title`);
    if (!["book", "article"].includes(c.kind)) errors.push(`${where}: kind must be book or article`);
    if (c.kind === "article" && !c.in) errors.push(`${where}: an article needs \`in\` (journal, volume, year, pages)`);
    if (!Number.isInteger(c.year) || c.year >= cutoff) errors.push(`${where}: year must be before ${cutoff}`);
    if (!c.why) errors.push(`${where}: needs \`why\`, the evidence that it is still cited`);
    if (c.record && !recordIds.has(c.record)) errors.push(`${where}: unknown record "${c.record}"`);
    if (!c.record && !(c.scans || []).length) errors.push(`${where}: needs scans or a record`);
    for (const id of c.scans || []) {
      if (!inBacklog.has(id) && !known.has(id)) errors.push(`${where}: scan "${id}" is neither in backlog.csv nor a record's scan`);
    }
  });
  return errors;
}
