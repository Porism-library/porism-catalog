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

// Scout jobs over the first rows still `new`, in backlog order, skipping scans the catalog
// already has.  A job's id names its first item, so it stays the same until that batch is done.
export function buildScoutJobs(backlog, records, { batch = SCOUT_BATCH, open = SCOUT_OPEN } = {}) {
  const known = knownScans(records);
  const todo = backlog.filter((b) => b.status === "new" && !known.has(b.ia_id));
  const jobs = [];
  for (let i = 0; i < todo.length && jobs.length < open; i += batch) {
    const items = todo.slice(i, i + batch).map((b) => b.ia_id);
    jobs.push({
      job_id: `scout/${items[0]}`,
      kind: "scout",
      book_id: null,
      title: `${items.length} Internet Archive items`,
      items,
      priority: -1,
      depends_on: [],
      claim: null,
      issue: null,
    });
  }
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
