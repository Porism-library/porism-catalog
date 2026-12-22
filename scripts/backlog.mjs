// The backlog: Internet Archive items that may be worth adding to the catalog, kept in
// backlog.csv rather than as records.  Scout jobs work through it ten rows at a time:
// a worker checks each item (a free, downloadable scan; title page and imprint dated
// before the public-domain cutoff; not a later reprint or translation) and proposes a record by pull request.
// A person approves a proposal by merging it.  Nothing enters the queue on its own.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib.mjs";

export const BACKLOG_FILE = path.join(ROOT, "backlog.csv");
export const COLUMNS = ["ia_id", "title", "creator", "year", "language", "downloads", "status", "record", "note"];
// new: not yet scouted. proposed: a record was proposed (see `record`). rejected: the scout
// found a reason not to (see `note`). duplicate: the catalog already has this scan.
export const STATUSES = ["new", "proposed", "rejected", "duplicate"];
export const SCOUT_BATCH = 10;
export const SCOUT_OPEN = 3;
// When fewer books than this wait for their survey, one scout batch goes ahead of all but the
// most-wanted books, so that the queue is refilled before it runs dry.
export const SCOUT_LOW_WATER = 10;
export const SCOUT_REFILL_PRIORITY = 600; // above the still-cited band (500), below curated (1000)
export const CITED_OPEN = 2; // still-cited scout batches open at once, on top of SCOUT_OPEN

export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const cell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(items) {
  return [COLUMNS.join(","), ...items.map((it) => COLUMNS.map((c) => cell(it[c])).join(","))].join("\n") + "\n";
}

export function loadBacklog(file = BACKLOG_FILE) {
  if (!fs.existsSync(file)) return [];
  const [head, ...rows] = parseCsv(fs.readFileSync(file, "utf8")).filter((r) => r.length > 1 || r[0] !== "");
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

// Every Internet Archive identifier the catalog already records as a scan.
export function knownScans(records) {
  return new Set(records.flatMap((r) => (r.scans || []).filter((s) => s.provider === "internet-archive").map((s) => s.provider_id)));
}

// The Internet Archive items named in cited.yml, in its order (most cited first).
export function citedScans(cited = []) {
  return [...new Set(cited.flatMap((c) => c.scans || []))];
}

// Scout jobs over the rows still `new`, skipping scans the catalog already has.  Items named
// in cited.yml (works still cited today) get batches of their own, in cited.yml order, ahead of
// the rest and at a higher priority; the rest go in backlog order.  A job's id names its first
// item, so it stays the same until that batch is done.
export function buildScoutJobs(backlog, records, { batch = SCOUT_BATCH, open = SCOUT_OPEN, cited = [], citedOpen = CITED_OPEN, lowWater = SCOUT_LOW_WATER } = {}) {
  const known = knownScans(records);
  const todo = backlog.filter((b) => b.status === "new" && !known.has(b.ia_id));
  const todoIds = new Set(todo.map((b) => b.ia_id));
  const citedTodo = citedScans(cited).filter((id) => todoIds.has(id));
  const citedSet = new Set(citedTodo);
  const rest = todo.map((b) => b.ia_id).filter((id) => !citedSet.has(id));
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
  batches(citedTodo, citedOpen, (items) => ({ title: `${items.length} still-cited works`, priority: 1, cited: true }));
  batches(rest, open, (items) => ({ title: `${items.length} Internet Archive items`, priority: -1 }));
  // Only the first batch is raised: once it is handed in, the next waits until its proposals are
  // merged, so scouting never runs ahead of the person who approves it.
  const stock = records.filter((r) => r.status === "scan-ready" && !r.survey?.done).length;
  if (jobs.length && stock < lowWater) jobs[0].priority = SCOUT_REFILL_PRIORITY;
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
