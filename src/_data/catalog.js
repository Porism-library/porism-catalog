import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw, enrich, buildQueue, publicDomainCutoff, STATUS_LABEL, TIER_LABEL } from "../../scripts/lib.mjs";
import { buildScoutJobs, loadBacklog } from "../../scripts/backlog.mjs";
import { figurePhrase, figureLine } from "../../scripts/figures.mjs";

// claims.json is written by scripts/sync-jobs.mjs in CI; a local build has none.
function loadClaims() {
  const p = path.join(ROOT, "claims.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
}
// extra-jobs.json: the jobs sync-jobs.mjs found beyond the records (readers' reports, reviews).
function loadExtraJobs() {
  const p = path.join(ROOT, "extra-jobs.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
}

// figures.json: each book's figure status, written by sync-jobs.mjs from the book's figures.yml
// (scripts/figures.mjs figureStatus).  A local build has none and shows no figure status.
function loadFigures() {
  const p = path.join(ROOT, "figures.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
}

const WHY = { waiting: "still the scan image; a figures job will redraw it", redrawn: "redrawn in PreFigure, AI-checked against the scan",
  checked: "redrawn in PreFigure, checked against the scan by a person", kept: "kept as the scan image" };

// The figure status the pages show: phrases for the book and each entry, and a hover note
// naming each figure and where it stands.
function withFigures(book, status) {
  if (!status) return book;
  const figures = { ...status, phrase: figurePhrase(status), line: figureLine(status), scans: status.waiting + status.kept };
  const contents = book.contents.map((e) => {
    const t = status.entries[e.id];
    if (!t) return e;
    const note = t.figures.map((f) => `${f.label}: ${WHY[f.status]}${f.why ? ` (${f.why})` : ""}`).join("; ");
    return { ...e, figures: { ...t, phrase: figurePhrase(t), note } };
  });
  return { ...book, figures, contents };
}

// Sort titles without a leading article, as a library catalog does.
const sortKey = (t) => t.replace(/^(?:(?:a|an|the|der|die|das|le|la|les)\s+|l')/i, "");

export default function () {
  const raw = loadRaw();
  const claims = loadClaims();
  const figures = loadFigures();
  const books = raw.records
    .map(({ data }) => withFigures(enrich(data, raw), figures[data.id]))
    .sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)));
  const count = (s) => books.filter((b) => b.status === s).length;
  const backlog = loadBacklog();
  const queue = [...buildQueue(books, { bookOrg: raw.site?.book_org }), ...loadExtraJobs(), ...buildScoutJobs(backlog, raw.records.map((r) => r.data), { cited: raw.cited })]
    .sort((a, b) => b.priority - a.priority) // stable: equal priorities keep their order
    .map((j) => ({ claim: null, issue: null, ...j, ...(claims[j.job_id] || {}) }));
  return {
    site: raw.site,
    sources: raw.sources,
    books,
    records: raw.records.map(({ data }) => data),
    queue,
    queueOpen: queue.filter((j) => !j.claim).length,
    backlogCounts: Object.fromEntries(["new", "proposed", "rejected", "duplicate"].map((s) => [s, backlog.filter((b) => b.status === s).length])),
    wanted: books
      .filter((b) => ["wanted", "scan-ready"].includes(b.status))
      .sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title)),
    counts: {
      listed: count("listed"),
      working: count("scan-ready") + count("in-progress") + count("in-review"),
      wanted: count("wanted"),
      total: books.length,
    },
    pdCutoff: publicDomainCutoff(),
    statusLabel: STATUS_LABEL,
    tierLabel: TIER_LABEL,
    generated: new Date().toISOString(),
  };
}
