// Figures jobs: redraw a book's scanned figures in PreFigure.
//
// An entry keeps each figure as a crop of the scan.  Once every entry of a book is listed,
// the book gets one figures job, `<book>/figures`, until each of its figures is settled:
// redrawn and reviewed, or left as the crop after the worker's tries (see porism-worker,
// theon/jobs/figures.py).  The book repository's `figures.yml`, written by the worker,
// says where they stand; before it exists, the crops in the repository give the count, and
// failing that the survey's list of figures (tables left out).  Figures never hold back an entry or a listing.  A big set is redrawn in
// batches, each its own turn of the same job, and scripts/priority.mjs says which move up when.
import * as yaml from "js-yaml";

// The survey's figures that are drawings (its tables are transcribed, not redrawn).
export function surveyFigureCount(survey) {
  return (survey?.figures || []).filter((f) => !/^\s*table/i.test(String(f?.label ?? ""))).length;
}

// How many crops a book's repository holds, from its file names (github.mjs repoFiles).  The survey
// can be wrong: it may split one figure in two, or list a table that was then set as a table.
export function cropCount(files) {
  return Object.keys(files).filter((f) => /^assets\/.+-figure-[^/.]+\.pdf$/.test(f)).length;
}

// { count, settled } from the text of a book's figures.yml, or null when there is none.
export function figureStateFrom(text) {
  if (!text) return null;
  let data;
  try {
    data = yaml.load(text);
  } catch {
    return null;
  }
  const figs = data?.figures && typeof data.figures === "object" ? Object.values(data.figures) : null;
  if (!figs) return null;
  const settled = figs.filter((f) => f?.status === "redrawn" || f?.not_redrawable || Number(f?.jobs || 0) >= 2).length;
  return { count: figs.length, settled };
}

// The edition made by the worker in the book's own repository, if any.
export function workerEdition(book, bookOrg) {
  const want = bookOrg ? `github.com/${bookOrg}/${book.id}`.toLowerCase() : null;
  return (book.editions || []).find((ed) => ed.made_with === "worker"
    && (!want || String(ed.repo || "").toLowerCase().replace(/\/+$/, "").endsWith(want))) || null;
}

// Whether a book is ready for its figures: surveyed, with an edition in its repository,
// and every entry listed (or withdrawn), so that no entry's pull request is still open.
export function readyForFigures(book, bookOrg) {
  if (!["scan-ready", "in-progress", "in-review", "listed"].includes(book.status)) return false;
  if (!book.survey?.done || !workerEdition(book, bookOrg)) return false;
  const contents = book.contents || [];
  return contents.length > 0 && contents.every((e) => e.status === "listed" || e.status === "withdrawn");
}

// The book's figures job, or null.  state: { count, settled } from figures.yml, the survey,
// or the record's own edition.figures ({ count, redrawn }).
export function figuresJob(book, base, { bookOrg, state } = {}) {
  if (!readyForFigures(book, bookOrg)) return null;
  const ed = workerEdition(book, bookOrg);
  const s = state || (ed.figures ? { count: ed.figures.count, settled: ed.figures.redrawn } : null);
  if (!s || !(s.settled < s.count)) return null;
  return {
    ...base,
    job_id: `${book.id}/figures`,
    kind: "figures",
    issue: null,
    depends_on: [],
    repo: bookOrg ? `${bookOrg}/${book.id}` : ed.repo,
    figures: { count: s.count, settled: s.settled },
  };
}

// Where each figure of a book stands, for the site: from the book's figures.yml, or before
// that exists, the survey's list (every figure still the scan's crop).  Per figure:
//   waiting   still the scan's crop, a figures job will try it
//   redrawn   redrawn in PreFigure and reviewed against the scan by an AI reviewer
//   checked   redrawn, and a person has checked it against the scan (checked_by in figures.yml)
//   kept      left as the scan's crop: not redrawable, or two jobs without a redraw that passed
// Returns { source, count, waiting, redrawn, checked, kept, entries: { [entry]: same counts
// plus figures: [{ id, label, status, why }] } }, or null when there is nothing to show.
export function figureStatus(text, survey) {
  let figs = null, source = null;
  if (text) {
    try {
      const data = yaml.load(text);
      if (data?.figures && typeof data.figures === "object") {
        source = "figures.yml";
        figs = Object.entries(data.figures).map(([id, f]) => {
          let status = "waiting", why = null;
          if (f?.status === "redrawn") status = f.checked_by ? "checked" : "redrawn";
          else if (f?.not_redrawable || Number(f?.jobs || 0) >= 2) {
            status = "kept";
            why = f?.not_redrawable ? "the worker found it cannot be redrawn faithfully" : "two tries did not give a redraw that passed review";
          }
          return { id, entry: f?.entry ?? String(id).replace(/-figure-\d+$/, ""), label: f?.original || id, status, why };
        });
      }
    } catch {
      figs = null;
    }
  }
  if (!figs && survey) {
    source = "survey";
    figs = (survey.figures || []).filter((f) => !/^\s*table/i.test(String(f?.label ?? "")))
      .map((f, i) => ({ id: `${f.entry}-${i + 1}`, entry: f.entry, label: f.label || `Figure ${i + 1}`, status: "waiting", why: null }));
  }
  if (!figs || !figs.length) return null;
  const tally = (list) => {
    const t = { count: list.length, waiting: 0, redrawn: 0, checked: 0, kept: 0 };
    for (const f of list) t[f.status]++;
    return t;
  };
  const entries = {};
  for (const f of figs) (entries[f.entry] ||= []).push({ id: f.id, label: f.label, status: f.status, why: f.why });
  return {
    source,
    ...tally(figs),
    entries: Object.fromEntries(Object.entries(entries).map(([e, list]) => [e, { ...tally(list), figures: list }])),
  };
}

// One short phrase for a tally: "5 of 5 redrawn", "3 of 7 redrawn, 4 still scan images".
export function figurePhrase(t) {
  if (!t || !t.count) return null;
  const done = t.redrawn + t.checked;
  const scans = t.waiting + t.kept;
  if (!done) return `${t.count} scan image${t.count === 1 ? "" : "s"}`;
  if (!scans) return `${done} redrawn`;
  return `${done} of ${t.count} redrawn`;
}

// The book page's sentence about its figures.
export function figureLine(t) {
  if (!t || !t.count) return null;
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const parts = [];
  const done = t.redrawn + t.checked;
  if (done) {
    const how = t.checked && !t.redrawn ? "checked against the scan by a person" : "AI-checked against the scan";
    parts.push(`${done === t.count ? `all ${t.count}` : `${done} of ${t.count}`} redrawn in PreFigure, ${how}`);
  }
  if (t.waiting) parts.push(`${n(t.waiting, "is still a scan image", "are still scan images")}, queued for redrawing`);
  if (t.kept) parts.push(`${n(t.kept, "is kept as a scan image", "are kept as scan images")} (could not be redrawn)`);
  return parts.join("; ");
}
