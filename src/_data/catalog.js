import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw, enrich, forSite, buildQueue, publicDomainCutoff, newestThatFit, bookcases, workKey, spineTitle, STATUS_LABEL, TIER_LABEL } from "../../scripts/lib.mjs";
import { buildScoutJobs, loadBacklog } from "../../scripts/backlog.mjs";
import { prioritize, readTargets, entriesPerSurvey, toFinish } from "../../scripts/priority.mjs";
import { claimLimits } from "../../scripts/claims.mjs";
import { figurePhrase, figureLine } from "../../scripts/figures.mjs";

// claims.json is written by scripts/sync-jobs.mjs in CI; a local build has none.
function loadClaims() {
  const p = path.join(ROOT, "claims.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
}
// extra-jobs.json: the jobs sync-jobs.mjs found beyond the records (readers' reports, reviews, figures).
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

// releases.json: each listed volume's release and what has changed since, written by sync-jobs.mjs
// (scripts/releases.mjs).  A local build has none and shows the reviewed commit only.
function loadReleases() {
  const p = path.join(ROOT, "releases.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
}

// supply.json: how much work is ready at each stage, written by sync-jobs.mjs.
function loadSupply() {
  const p = path.join(ROOT, "supply.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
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

function withRelease(book, release) {
  if (!release) return book;
  const contents = book.contents.map((e) => ({ ...e, changed: release.changed.includes(e.id) }));
  return { ...book, release: { ...release, repo: release.compare.split("/compare/")[0] }, contents };
}

// Sort titles without a leading article, as a library catalog does.
const sortKey = (t) => t.replace(/^(?:(?:a|an|the|der|die|das|le|la|les)\s+|l')/i, "");

// What the Browse table's Title, Authors and Status headings sort by: the title without its
// article, the first author's last name, and the volume's place in the pipeline.
const STAGES = ["listed", "in-review", "in-progress", "scan-ready", "wanted"];
function browseSort(b) {
  const first = (b.type === "journal-volume" ? b.articleAuthors : b.authors)?.[0] || "";
  const stage = STAGES.indexOf(b.status);
  return {
    title: sortKey(b.title),
    author: `${first.split(" ").at(-1)} ${first}`.trim(),
    status: b.status === "listed" && b.partial ? 0.5 : stage < 0 ? STAGES.length : stage,
  };
}

// The landing page's bookshelf: a spine for each of the newest listed volumes, as many
// as fit on one shelf (newestThatFit), with the link to read it.
// Colors and heights come from the record id, so a spine keeps its look between builds.
const SPINES = ["#7b2d26", "#1f4e5f", "#2f5d3a", "#5b3a6b", "#8a5a1c", "#28406e", "#6b2f45", "#3d5a4c"];
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
// Long titles are cut at a word so they fit two lines of a spine.
function shorten(t, max = 32) {
  if (t.length <= max) return t;
  return t.slice(0, max + 1).replace(/\s+\S*$/, "").replace(/(\s+(of|the|and|et|la|de|der|und))+$/i, "") + "…";
}
function spineOf(b) {
  const h = hash(b.id);
  const journal = b.type === "journal-volume";
  const total = b.contents.filter((e) => e.status !== "withdrawn").length;
  const edition = b.editions.find((ed) => ed.html && ed.review.tier !== "draft" && !ed.superseded);
  return {
    label: shorten(journal ? b.title.split(",")[0] : b.title.replace(/,\s*Volume\s+\w+$/i, "")),
    by: journal ? "" : (b.authors[0] || "").split(" ").at(-1),
    color: SPINES[h % SPINES.length],
    height: 86 + (h >> 4) % 14,              // percent of the shelf height
    width: Math.max(2.6, Math.min(4, 2.4 + total / 12)), // rem; thicker volumes have more entries
    readUrl: edition?.html || null,
  };
}

// In the Stacks a set is bound alike: the volumes of one work share a color and a height,
// and each carries its number.
function stacksSpine(b) {
  const s = spineOf(b), h = hash(workKey(b));
  const volume = b.periodical?.volume || b.title.match(/,\s*Volume\s+(\w+)$/i)?.[1] || "";
  const title = b.type === "journal-volume" ? b.periodical?.title || b.title.split(",")[0] : b.title.replace(/,\s*Volume\s+\w+$/i, "");
  return { ...s, label: spineTitle(title, volume ? 15 : 17), volume, width: Math.max(3.2, s.width), color: SPINES[h % SPINES.length], height: 86 + (h >> 4) % 14 };
}

export default function () {
  const raw = loadRaw();
  const claims = loadClaims();
  const figures = loadFigures();
  const releases = loadReleases();
  const books = raw.records
    .map(({ data }) => withRelease(withFigures(enrich(data, raw), figures[data.id]), releases[data.id]))
    .map((b) => ({ ...b, sort: browseSort(b) }))
    .sort((a, b) => a.sort.title.localeCompare(b.sort.title, undefined, { numeric: true }));
  const count = (s) => books.filter((b) => b.status === s).length;
  const backlog = loadBacklog();
  const jobs = [...buildQueue(books, { bookOrg: raw.site?.book_org }), ...loadExtraJobs(), ...buildScoutJobs(backlog, raw.all.map((r) => r.data), { cited: raw.cited })]
    // A figures job can come from both the records and the sync: keep the first.
    .filter((j, i, all) => all.findIndex((k) => k.job_id === j.job_id) === i)
    // The sync knows which entries are merged and only wait to be listed: they have no job.
    .filter((j) => !Object.keys(claims).length || j.job_id in claims);
  // The sync's own order is in claims.json; a local build works it out from the records.
  const { targets, finishUntil } = readTargets(raw.priority);
  prioritize(jobs, { claims, targets, perSurvey: entriesPerSurvey(books), finish: toFinish(books, finishUntil) });
  const queue = jobs
    .map((j) => ({ claim: null, issue: null, ...j, ...(claims[j.job_id] || {}) }))
    .sort((a, b) => b.priority - a.priority); // stable: equal priorities keep their order
  const shelf = newestThatFit(books
    .filter((b) => b.status === "listed")
    .map((b) => ({ ...b, spine: spineOf(b) })));
  const stacks = bookcases(books
    .filter((b) => b.status === "listed" || (process.env.STACKS_ALL && b.status !== "wanted"))
    .map((b) => ({ ...b, spine: stacksSpine(b) })));
  const working = (s) => ["in-progress", "in-review"].includes(s) ? 0 : 1;
  const upNext = books
    .filter((b) => ["scan-ready", "in-progress", "in-review"].includes(b.status))
    .sort((a, b) => working(a.status) - working(b.status) || b.priority - a.priority || a.title.localeCompare(b.title))
    .slice(0, 6);
  return {
    site: raw.site,
    shelf,
    stacks,
    upNext,
    sources: raw.sources,
    books,
    records: raw.records.map(({ data }) => forSite(data)),
    queue,
    supply: loadSupply(),
    claimLimits: claimLimits(raw.site),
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
