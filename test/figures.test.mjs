import test from "node:test";
import assert from "node:assert/strict";
import { figuresJob, figureStateFrom, surveyFigureCount, readyForFigures } from "../scripts/figures.mjs";

const book = (over = {}) => ({
  id: "hardy", status: "listed", survey: { done: true },
  editions: [{ repo: "https://github.com/porism-library/hardy", made_with: "worker" }],
  contents: [{ id: "ch1", status: "listed" }, { id: "ch2", status: "listed" }],
  ...over,
});

test("a book gets its figures job once every entry is listed", () => {
  const base = { book_id: "hardy", priority: 1000 };
  const job = figuresJob(book(), base, { bookOrg: "porism-library", state: { count: 5, settled: 1 } });
  assert.equal(job.job_id, "hardy/figures");
  assert.equal(job.repo, "porism-library/hardy");
  assert.equal(job.priority, 0);                       // behind every ranked book's text
  assert.deepEqual(job.figures, { count: 5, settled: 1 });
  assert.equal(figuresJob(book(), base, { bookOrg: "porism-library", state: { count: 5, settled: 5 } }), null);
  assert.equal(figuresJob(book(), base, { bookOrg: "porism-library", state: { count: 0, settled: 0 } }), null);
  const open = book({ contents: [{ id: "ch1", status: "listed" }, { id: "ch2", status: "in-review" }] });
  assert.equal(readyForFigures(open, "porism-library"), false);
  assert.equal(readyForFigures(book({ editions: [{ repo: "https://github.com/x/y", made_with: "pdf-to-pretext" }] }), "porism-library"), false);
  // The record's own edition.figures counts when nothing else says.
  const counted = book({ editions: [{ repo: "https://github.com/porism-library/hardy", made_with: "worker", figures: { count: 3, redrawn: 1 } }] });
  assert.deepEqual(figuresJob(counted, base, { bookOrg: "porism-library" }).figures, { count: 3, settled: 1 });
});

test("figures.yml and the survey give the counts", () => {
  assert.equal(surveyFigureCount({ figures: [{ label: "Fig. 1" }, { label: "table" }, { label: "Table 2" }, { label: "Fig. 2" }] }), 2);
  assert.equal(figureStateFrom(null), null);
  const text = "count: 4\nfigures:\n  a: {status: redrawn}\n  b: {status: crop, jobs: 1}\n  c: {status: crop, jobs: 2}\n  d: {status: crop, not_redrawable: true}\n";
  assert.deepEqual(figureStateFrom(text), { count: 4, settled: 3 });
});
