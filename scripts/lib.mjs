// Loads the catalog's YAML files and derives what the site and the worker queue need.
// Used by scripts/validate.mjs and by the site build (src/_data/catalog.js).
import fs from "node:fs";
import { entryElement } from "./book-skeleton.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as yaml from "js-yaml";
import { readCsv } from "./csv.mjs";
import { reportRepo } from "./reports.mjs";
import { figuresJob } from "./figures.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const readYaml = (rel) => yaml.load(fs.readFileSync(path.join(ROOT, rel), "utf8"));

export const STATUS_ORDER = ["wanted", "scan-ready", "in-progress", "in-review", "listed", "withdrawn"];
export const TIER_ORDER = ["draft", "ai-reviewed", "proofread", "verified"];
export const STATUS_LABEL = {
  "wanted": "Wanted",
  "scan-ready": "Scan ready",
  "in-progress": "In progress",
  "in-review": "In review",
  "listed": "Listed",
  "withdrawn": "Withdrawn",
};
export const TIER_LABEL = {
  "draft": "Draft",
  "ai-reviewed": "AI-checked",
  "proofread": "Proofread",
  "verified": "Verified",
};
// US copyright on works published 1928 to 1977 runs 95 years, ending December 31.
// So in year Y, works published before Y - 95 are in the US public domain: before 1931
// in 2026, before 1932 in 2027. PORISM_YEAR overrides the current year, for tests.
export function publicDomainCutoff(now = new Date()) {
  const year = Number(process.env.PORISM_YEAR) || now.getUTCFullYear();
  return year - 95;
}

export const RIGHTS_LABEL = {
  "us-public-domain-by-age": `Public domain in the US (published before ${publicDomainCutoff()})`,
  "cc0": "CC0 (public domain dedication)",
  "cc-by": "CC BY",
  "cc-by-sa": "CC BY-SA",
  "excluded": "Excluded",
};
export const LANGUAGE_LABEL = {
  en: "English", de: "German", fr: "French", la: "Latin", it: "Italian",
  es: "Spanish", ru: "Russian", nl: "Dutch", sv: "Swedish", pt: "Portuguese",
};

export const tierAtLeast = (tier, min) => TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(min);

// Where the book repositories' web editions are served: books_url in site.yml, else GitHub's own
// address for the organization.  A book is at <this>/<record id>/.
export function bookSite(site) {
  return (site.books_url || `https://${site.book_org.toLowerCase()}.github.io`).replace(/\/+$/, "");
}

// records: the volumes the site, the queue and the workflows work with.  A record marked
// `hidden: true` is left out of it, so whatever reads `records` leaves the volume alone.  all: every
// record, for what must know the hidden ones too: validation, and not proposing a volume again.
export const splitHidden = (all) => ({ all, records: all.filter(({ data }) => !data?.hidden) });

export function loadRaw() {
  const dir = path.join(ROOT, "books");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".yml")).sort();
  return {
    ...splitHidden(files.map((f) => ({ file: `books/${f}`, data: readYaml(`books/${f}`) }))),
    sources: readYaml("sources.yml"),
    curated: readYaml("curated.yml") || [],
    cited: readYaml("cited.yml") || [],
    often: readCsv(path.join(ROOT, "often-cited.csv")),
    msc: readYaml("msc.yml"),
    site: readYaml("site.yml"),
    priority: fs.existsSync(path.join(ROOT, "priority.yml")) ? readYaml("priority.yml") : null,
    reviewers: fs.existsSync(path.join(ROOT, "reviewers.yml")) ? (readYaml("reviewers.yml")?.reviewers || []).map(String) : [],
  };
}

// The best review tier that covers an entry, across all editions.
function entryTier(record, entryId) {
  let best = null;
  for (const ed of record.editions || []) {
    if (!(ed.covers || []).includes(entryId)) continue;
    if (best === null || tierAtLeast(ed.review.tier, best)) best = ed.review.tier;
  }
  return best;
}

// An edition is superseded when another edition of a higher tier covers every entry it covers:
// the early pdf-to-pretext excerpts, say, once the worker's reviewed edition is out. The site
// shows only the editions that are not superseded; the record keeps them all.
export function superseded(record, ed) {
  const covers = ed.covers || [];
  if (!covers.length) return false;
  return covers.every((id) => (record.editions || []).some((o) => o !== ed && (o.covers || []).includes(id)
    && tierAtLeast(o.review.tier, ed.review.tier) && o.review.tier !== ed.review.tier));
}

export function scanLink(sources, scan) {
  const src = sources[scan.provider];
  if (!src) return null;
  return src.item_url.replace("{id}", scan.provider_id);
}

// A record a scout proposed is matched to its cited.yml entry by the scan, so nobody has to add
// `record` to cited.yml by hand.
const citedIndex = (record, cited) => {
  const scans = new Set((record.scans || []).filter((s) => s.provider === "internet-archive").map((s) => s.provider_id));
  return cited.findIndex((c) => c.record === record.id || (c.scans || []).some((id) => scans.has(id)));
};

// The place in often-cited.csv of the work a record's scan was found for, or -1.
export const oftenIndex = (record, often) => {
  const scans = new Set((record.scans || []).map((s) => s.provider_id));
  return often.findIndex((w) => w.scan && scans.has(w.scan));
};

// A book's rank, highest first: the maintainers' most-wanted list (curated.yml), then
// works still cited today (cited.yml), then works that several of our own books cite
// (often-cited.csv), then votes on the request.  It orders the jobs within one
// step of the queue (scripts/priority.mjs).
export function priorityOf(record, curated, cited = [], often = []) {
  const rank = curated.indexOf(record.id);
  if (rank >= 0) return 1000 - rank;           // curated picks first
  const citedRank = citedIndex(record, cited);
  if (citedRank >= 0) return 500 - citedRank;  // then still-cited works, in cited.yml order
  const oftenRank = oftenIndex(record, often);
  if (oftenRank >= 0) return Math.max(100, 300 - oftenRank);  // then works our books cite often
  return record.request?.votes ?? 0;           // then votes
}

// The rank an article gets from curated.yml when the list names the article and not its whole
// volume ({ volume, article }), or null.  Articles are named by title, because a survey, not
// the list, gives them their ids.  Without `title`: the best rank of any article of the volume,
// which its survey gets, since the article has no job before it.
const plainTitle = (t) => String(t).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function articleRank(record, curated, title = null) {
  const at = curated.findIndex((c) => c?.volume === record.id && (title === null || plainTitle(c.article) === plainTitle(title)));
  return at >= 0 ? 1000 - at : null;
}

// What is wrong with curated.yml, and the articles it names that the finished survey of their
// volume does not have.  Those are only warned about: a survey merges by itself, and a title it
// spelled differently must not stop the site.
export function checkCurated(curated, records) {
  const errors = [], warnings = [];
  const byId = new Map(records.map((r) => [r.id, r]));
  for (const c of curated) {
    const id = typeof c === "string" ? c : c?.volume;
    if (typeof c !== "string" && !(typeof c?.volume === "string" && typeof c?.article === "string")) {
      errors.push(`curated.yml: ${JSON.stringify(c)} must be a record id, or name a volume and an article`);
    } else if (!byId.has(id)) errors.push(`curated.yml: unknown record "${id}"`);
    else if (typeof c !== "string") {
      const r = byId.get(id);
      if (r.survey?.done && !(r.contents || []).some((e) => plainTitle(e.title) === plainTitle(c.article))) {
        warnings.push(`curated.yml: ${id} has no article titled "${c.article}"`);
      }
    }
  }
  return { errors, warnings };
}

// A record as the site publishes it: without the death years, which are for our own copyright
// checks (scripts/life-plus-70.mjs).
export function forSite({ people, ...record }) {
  return record;
}

// Everything the site needs about one record, computed once.
export function enrich(record, raw) {
  const { sources, curated, msc } = raw;
  const cited = raw.cited || [];
  const contents = (record.contents || []).map((e) => ({
    ...e,
    tier: entryTier(record, e.id),
    rank: articleRank(record, curated, e.title),
    statusLabel: STATUS_LABEL[e.status],
  }));
  const bestTier = (record.editions || []).reduce(
    (best, ed) => (best === null || tierAtLeast(ed.review.tier, best) ? ed.review.tier : best),
    null,
  );
  // A listed volume whose entries are not all listed yet is "partially listed": entries are
  // listed one by one as they are transcribed and reviewed (scripts/listing.mjs).
  const active = contents.filter((e) => e.status !== "withdrawn");
  const listedCount = active.filter((e) => e.status === "listed").length;
  const partial = record.status === "listed" && listedCount < active.length;
  const unit = record.type === "journal-volume" ? "articles" : "entries";
  // A journal volume has no authors of its own; its articles do.
  const authors = record.authors || [];
  const articleAuthors = [...new Set(contents.flatMap((e) => e.authors || []))];
  return {
    ...forSite(record),
    authors,
    articleAuthors,
    contents,
    url: `/books/${record.id}/`,
    statusLabel: partial ? "Partially listed" : STATUS_LABEL[record.status],
    listedNote: partial ? `${listedCount} of ${active.length} ${unit} listed` : null,
    partial,
    listedCount,
    bestTier,
    bestTierLabel: bestTier ? TIER_LABEL[bestTier] : null,
    rightsLabel: RIGHTS_LABEL[record.rights.basis],
    languageLabel: LANGUAGE_LABEL[record.language] || record.language,
    decade: `${Math.floor(record.published.year / 10) * 10}s`,
    subjectLabels: (record.subjects || []).map((c) => ({ code: c, name: msc[c.slice(0, 2)] || c })),
    scans: (record.scans || []).map((s) => ({
      ...s,
      link: scanLink(sources, s),
      providerName: sources[s.provider]?.name || s.provider,
      fetch: sources[s.provider]?.fetch,
    })),
    editions: (record.editions || []).map((ed) => ({ ...ed, tierLabel: TIER_LABEL[ed.review.tier], superseded: superseded(record, ed) })),
    listedEntries: contents.filter((e) => e.status === "listed").length,
    priority: priorityOf(record, curated, cited, raw.often || []),
    curated: curated.includes(record.id),
    articleRank: articleRank(record, curated),
    stillCited: cited[citedIndex(record, cited)] || null,
    // The "Report a problem" form of the volume's published edition in the book organization.
    reportForm: (() => {
      const repo = reportRepo(record, raw.site?.book_org);
      return repo ? `https://github.com/${repo}/issues/new?template=report.yml` : null;
    })(),
  };
}

// The fields every job of a volume carries, or null when it has no scan.
export function jobBase(b) {
  const scan = b.scans.find((s) => s.fetch === "auto") || b.scans[0];
  if (!scan) return null;
  return {
    book_id: b.id,
    book_type: b.type,
    title: b.title,
    language: b.language,
    rights_basis: b.rights.basis,
    rank: b.priority,
    scan: {
      provider: scan.provider,
      provider_id: scan.provider_id,
      url: scan.link,
      fetch: scan.fetch,
      sha256: scan.sha256 || null,
    },
    claim: null,
  };
}

// The open jobs a worker may claim. Claims come from issue comments and are added
// by the queue Action; a build from the records alone has no claims.
// bookOrg: the organization holding one repository per surveyed volume (site.yml book_org);
// entry and review jobs name theirs as `repo`, where the worker opens its pull request.
// figures: { [book id]: { count, settled } }, where each book's figures stand (scripts/figures.mjs).
// transcribed: { [book id]: [entry ids] }, entries already merged in their book repository and
// waiting only to be listed; they get no entry job.
export function buildQueue(books, { bookOrg, figures = {}, transcribed = {} } = {}) {
  const jobs = [];
  const active = ["scan-ready", "in-progress", "in-review"];
  for (const b of books) {
    if (!active.includes(b.status) && b.status !== "listed") continue;
    const base = jobBase(b);
    if (!base) continue;
    const fig = figuresJob(b, base, { bookOrg, state: figures[b.id] });
    if (fig) jobs.push(fig);
    // A volume is listed from its first entries on, so a listed one may have entries left to do.
    if (!b.survey?.done) {
      if (!active.includes(b.status)) continue;
      jobs.push({ job_id: `${b.id}/survey`, kind: "survey", issue: b.survey?.issue ?? b.request?.issue ?? null, depends_on: [], ...base,
        rank: Math.max(b.priority, b.articleRank ?? 0), most_wanted: !!b.curated || b.articleRank != null });
      continue; // entry jobs wait for the survey
    }
    for (const e of b.contents) {
      // A part is a division with no file of its own, and some front matter PreTeXt makes
      // itself: neither is transcribed, so neither gets a job.
      const el = entryElement(e);
      if (!el || el === "part") continue;
      const entryBase = { ...base, ...(bookOrg ? { repo: `${bookOrg}/${b.id}` } : {}), entry_id: e.id, entry_type: e.kind, entry_title: e.title, page_range: e.pages || null, issue: e.issue ?? null,
        rank: Math.max(b.priority, e.rank ?? 0) };
      if (e.status === "wanted" && !(transcribed[b.id] || []).includes(e.id)) jobs.push({ job_id: `${b.id}/${e.id}`, kind: "entry", depends_on: [], ...entryBase });
      if (e.status === "in-review") jobs.push({ job_id: `${b.id}/${e.id}/review`, kind: "review", depends_on: [], ...entryBase });
    }
  }
  return jobs.sort((a, b) => b.rank - a.rank || a.job_id.localeCompare(b.job_id));
}

// The landing page has one shelf. When the listed volumes no longer fit, it keeps the newest
// ones: by the day each was first listed, complete volumes first within a day.  `width` and
// `gap` are in rem; each volume carries its spine's width.  The shelf stands in order of year.
export const SHELF = { width: 53, gap: 0.2 };
export function newestThatFit(volumes, { width, gap } = SHELF) {
  const added = (b) => b.listed_on || "";
  const newest = [...volumes].sort((a, b) => added(b).localeCompare(added(a)) || !!a.partial - !!b.partial || a.id.localeCompare(b.id));
  const kept = [];
  let used = 0;
  for (const b of newest) {
    used += b.spine.width + gap;
    if (used > width) break;
    kept.push(b);
  }
  return kept.sort((a, b) => a.published.year - b.published.year);
}

// The title of a journal volume, made from its periodical: "Annals of Mathematics, Second Series,
// Volume 14", "Mathematische Annalen, Volume 77, Number 3".  The words are English for every
// journal, whatever its language.  A volume named by its year has no number: "..., 1918".  No
// dashes: PreTeXt's validation refuses a literal one in a title, which would fail the book.  The
// title is all that the web edition, its PDF and the catalog's pages show.  The worker's scout
// writes the same titles (journal_title in theon/jobs/scout.py).
const ORDINALS = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];
export function journalTitle({ title, series, volume, issue }, year) {
  const parts = [title];
  if (series) parts.push(ORDINALS[series] ? `${ORDINALS[series]} Series` : `Series ${series}`);
  parts.push(String(volume) === String(year) ? `${volume}` : `Volume ${volume}`);
  if (issue) parts.push(`${/^\w+$/.test(issue) ? "Number" : "Numbers"} ${String(issue).replace(/(\d+)-(\d+)/g, (_, a, b) => `${a} ${b - a === 1 ? "and" : "to"} ${b}`)}`);
  return parts.join(", ");
}

// The Stacks (src/stacks.njk): one bookcase per broad field, then one for journals.
// A volume stands in the first case that holds one of its subjects, in the order the record
// lists them; 00, 01 and 97 only say what kind of book it is, so they count last.
export const BOOKCASES = [
  { id: "logic", name: "Logic and Foundations", msc: ["03", "18"] },
  { id: "algebra", name: "Algebra and Number Theory", msc: ["05", "06", "08", "11", "12", "13", "15", "16", "17", "19", "20"] },
  { id: "analysis", name: "Analysis", msc: ["22", "26", "28", "30", "31", "32", "33", "34", "35", "37", "39", "40", "41", "42", "43", "44", "45", "46", "47", "49"] },
  { id: "geometry", name: "Geometry and Topology", msc: ["14", "51", "52", "53", "54", "55", "57", "58"] },
  { id: "physics", name: "Mathematical Physics", msc: ["70", "74", "76", "78", "80", "81", "83", "85", "86"] },
  { id: "applied", name: "Probability and Applied Mathematics", msc: ["60", "62", "65", "68", "90", "91", "92", "93", "94"] },
  { id: "general", name: "History and General Works", msc: ["00", "01", "97"] },
  { id: "journals", name: "Journals", msc: [] },
];
export function bookcaseOf(b) {
  if (b.type === "journal-volume") return "journals";
  const fields = BOOKCASES.filter((c) => c.id !== "general");
  for (const s of b.subjects || []) {
    const c = fields.find((k) => k.msc.includes(s.slice(0, 2)));
    if (c) return c.id;
  }
  return "general";
}
// The volumes of one work stand together, at the year of the first.
export const workKey = (b) => b.type === "journal-volume" ? b.periodical?.title || b.title
  : `${(b.authors || [])[0]}|${b.title.replace(/,?\s*Volume\s+\w+$/i, "").toLowerCase()}`;
const volumeNumber = (b) => Number.parseInt(b.periodical?.volume, 10) || b.published.year;
export function bookcases(volumes) {
  const first = new Map();
  for (const b of volumes) first.set(workKey(b), Math.min(first.get(workKey(b)) ?? Infinity, b.published.year));
  const order = (a, b) => a.type === "journal-volume"
    ? workKey(a).localeCompare(workKey(b)) || volumeNumber(a) - volumeNumber(b)
    : first.get(workKey(a)) - first.get(workKey(b)) || workKey(a).localeCompare(workKey(b))
      || a.published.year - b.published.year || a.title.localeCompare(b.title, undefined, { numeric: true });
  return BOOKCASES.map((c) => ({ ...c, volumes: volumes.filter((b) => bookcaseOf(b) === c.id).sort(order) }))
    .filter((c) => c.volumes.length);
}
// A title as a binder would stamp it: no leading article, on at most two lines of a spine,
// cut at a word if it is longer.
export function spineTitle(title, perLine = 17) {
  const words = title.replace(/^(?:(?:an?|the|der|die|das|le|la|les)\s+|l')/i, "").split(/\s+/);
  words[0] = words[0][0].toUpperCase() + words[0].slice(1);
  const lines = [""];
  let used = 0;
  for (const w of words) {
    const line = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (line.length <= perLine || !lines.at(-1)) lines[lines.length - 1] = line;
    else if (lines.length < 2) lines.push(w);
    else break;
    used++;
  }
  if (used === words.length) return lines.join(" ");
  const kept = words.slice(0, used);
  while (kept.length > 1 && /^(of|the|and|et|la|de|der|den|die|und|to|on|in|im|zu|von|sur|by|for|an?)$/i.test(kept.at(-1))) kept.pop();
  return `${kept.join(" ").replace(/[,;:.]$/, "")}…`;
}
