import test from "node:test";
import assert from "node:assert/strict";
import { figuresJob, cropCount, figureStateFrom, surveyFigureCount, readyForFigures } from "../scripts/figures.mjs";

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

test("the crops in the repository are counted by name", () => {
  assert.equal(cropCount({ "assets/ch1-figure-1.pdf": "a", "assets/ch1-figure-1.svg": "b", "assets/ch1-figure-2.pdf": "c", "assets/cover.pdf": "d",
    "transcription/figures/ch1-figure-1/compare.png": "e" }), 2);
  assert.equal(cropCount({ "source/main.ptx": "a" }), 0);
});

test("figures.yml and the survey give the counts", () => {
  assert.equal(surveyFigureCount({ figures: [{ label: "Fig. 1" }, { label: "table" }, { label: "Table 2" }, { label: "Fig. 2" }] }), 2);
  assert.equal(figureStateFrom(null), null);
  const text = "count: 4\nfigures:\n  a: {status: redrawn}\n  b: {status: crop, jobs: 1}\n  c: {status: crop, jobs: 2}\n  d: {status: crop, not_redrawable: true}\n";
  assert.deepEqual(figureStateFrom(text), { count: 4, settled: 3 });
});

import { figureStatus, figurePhrase, figureLine } from "../scripts/figures.mjs";

test("figure status per book and entry, from figures.yml or else the survey", () => {
  const text = `figures:
  ch1-figure-1: {entry: ch1, original: Fig. 1, status: redrawn, jobs: 1}
  ch2-figure-1: {entry: ch2, original: Fig. 2, status: crop, jobs: 2}
  ch2-figure-2: {entry: ch2, original: Fig. 3, status: crop, jobs: 0}
  ch3-figure-1: {entry: ch3, status: redrawn, checked_by: ann}
  ch3-figure-2: {entry: ch3, status: crop, not_redrawable: true}
`;
  const s = figureStatus(text, null);
  assert.deepEqual([s.source, s.count, s.redrawn, s.checked, s.waiting, s.kept], ["figures.yml", 5, 1, 1, 1, 2]);
  assert.deepEqual([s.entries.ch2.count, s.entries.ch2.kept, s.entries.ch2.waiting], [2, 1, 1]);
  assert.equal(s.entries.ch2.figures[0].label, "Fig. 2");
  assert.match(s.entries.ch3.figures[1].why, /cannot be redrawn/);
  assert.equal(figurePhrase(s), "2 of 5 redrawn");
  assert.equal(figurePhrase(s.entries.ch1), "1 redrawn");
  assert.equal(figurePhrase(s.entries.ch2), "2 scan images");
  assert.equal(figureLine(s), "2 of 5 redrawn in PreFigure, AI-checked against the scan; 1 is still a scan image, queued for redrawing; 2 are kept as scan images (could not be redrawn)");
  assert.equal(figureLine({ count: 3, redrawn: 3, checked: 0, waiting: 0, kept: 0 }), "all 3 redrawn in PreFigure, AI-checked against the scan");
  const survey = { figures: [{ entry: "a", label: "Fig. 1" }, { entry: "a", label: "Table I" }, { entry: "b", label: "Fig. 2" }] };
  const v = figureStatus(null, survey);
  assert.deepEqual([v.source, v.count, v.waiting, Object.keys(v.entries)], ["survey", 2, 2, ["a", "b"]]);
  assert.equal(figureStatus(null, { figures: [] }), null);
  assert.equal(figureStatus("not: [valid", null), null);
});
