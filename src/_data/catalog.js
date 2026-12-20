import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw, enrich, buildQueue, publicDomainCutoff, STATUS_LABEL, TIER_LABEL } from "../../scripts/lib.mjs";
import { buildScoutJobs, loadBacklog } from "../../scripts/backlog.mjs";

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

// Sort titles without a leading article, as a library catalog does.
const sortKey = (t) => t.replace(/^(?:(?:a|an|the|der|die|das|le|la|les)\s+|l')/i, "");

export default function () {
  const raw = loadRaw();
  const claims = loadClaims();
  const books = raw.records
    .map(({ data }) => enrich(data, raw))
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
