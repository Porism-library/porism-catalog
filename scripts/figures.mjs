// Figures jobs: redraw a book's scanned figures in PreFigure.
//
// An entry keeps each figure as a crop of the scan.  Once every entry of a book is listed,
// the book gets one figures job, `<book>/figures`, until each of its figures is settled:
// redrawn and reviewed, or left as the crop after the worker's tries (see porism-worker,
// theon/jobs/figures.py).  The book repository's `figures.yml`, written by the worker,
// says where they stand; before it exists, the survey's list of figures (tables left out)
// gives the count.  Figures never hold back an entry or a listing, and they rank behind
// transcription: priority 0, so a ranked book's text comes first, and at equal priority
// the worker takes entries before figures.
import * as yaml from "js-yaml";

export const FIGURES_PRIORITY = 0;

// The survey's figures that are drawings (its tables are transcribed, not redrawn).
export function surveyFigureCount(survey) {
  return (survey?.figures || []).filter((f) => !/^\s*table/i.test(String(f?.label ?? ""))).length;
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
    priority: FIGURES_PRIORITY,
    figures: { count: s.count, settled: s.settled },
  };
}
