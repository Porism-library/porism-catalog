import { test } from "node:test";
import assert from "node:assert/strict";
import { buildScoutJobs, parseCsv, toCsv, validateBacklog, validateCited } from "../scripts/backlog.mjs";

const row = (ia_id, status = "new", extra = {}) => ({ ia_id, title: "T", creator: "", year: "1900", language: "en",
  downloads: "1", status, record: "", note: "", ...extra });

test("csv round trip keeps commas, quotes and newlines", () => {
  const items = [row("a", "new", { title: 'Tables, "four figure"\nand more' })];
  const [head, r] = parseCsv(toCsv(items));
  assert.equal(r[head.indexOf("title")], 'Tables, "four figure"\nand more');
});

test("scout jobs take new rows in order, skip known scans, and open at most three", () => {
  const backlog = [row("x0", "rejected", { note: "n" }), ...Array.from({ length: 45 }, (_, i) => row(`i${i}`))];
  const records = [{ id: "r", scans: [{ provider: "internet-archive", provider_id: "i1" }] }];
  const jobs = buildScoutJobs(backlog, records, { batch: 10, open: 3, lowWater: 0 });
  assert.equal(jobs.length, 3);
  assert.equal(jobs[0].job_id, "scout/i0");
  assert.deepEqual(jobs[0].items, ["i0", "i2", "i3", "i4", "i5", "i6", "i7", "i8", "i9", "i10"]);
  assert.equal(jobs[1].items[0], "i11");
});

test("a batch keeps its id when the batch before it is done", () => {
  const backlog = Array.from({ length: 20 }, (_, i) => row(`i${i}`));
  const before = buildScoutJobs(backlog, [], { batch: 10 })[1].job_id;
  for (const b of backlog.slice(0, 10)) { b.status = "rejected"; b.note = "n"; }
  assert.equal(buildScoutJobs(backlog, [], { batch: 10 })[0].job_id, before);
});

test("validation", () => {
  const errs = validateBacklog([row("a", "proposed", { record: "nope" }), row("a", "rejected"), row("b", "odd")], []);
  assert.equal(errs.length, 4);
});

test("still-cited items get their own batches first, in cited.yml order", () => {
  const backlog = Array.from({ length: 30 }, (_, i) => row(`i${i}`));
  const cited = [{ id: "b", scans: ["i25"] }, { id: "a", scans: ["i3", "i99"] }];
  const jobs = buildScoutJobs(backlog, [], { batch: 10, open: 3, cited, lowWater: 0 });
  assert.equal(jobs[0].job_id, "scout/i25");
  assert.deepEqual(jobs[0].items, ["i25", "i3"]);      // i99 is not in the backlog
  assert.equal(jobs[0].cited, true);
  assert.equal(jobs[0].priority, 1);
  assert.equal(jobs[1].priority, -1);
  assert.ok(!jobs.slice(1).some((j) => j.items.includes("i3") || j.items.includes("i25")));
  assert.equal(jobs.length, 1 + 3);
});

test("cited.yml validation", () => {
  const backlog = [row("x")];
  const ok = { id: "w", title: "T", kind: "book", year: 1922, why: "w", scans: ["x"] };
  assert.deepEqual(validateCited([ok], backlog, [], new Set(), 1931), []);
  const errs = validateCited([{ ...ok, year: 1931, scans: ["y"] }, { ...ok, kind: "article" }], backlog, [], new Set(), 1931);
  assert.equal(errs.length, 4); // year, unknown scan, missing `in`, listed twice
});

test("when few books wait for a survey, one scout batch is raised", () => {
  const backlog = Array.from({ length: 30 }, (_, i) => row(`i${i}`));
  const ready = (n) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, status: "scan-ready", survey: { done: false } }));
  const priorities = (recs) => buildScoutJobs(backlog, recs, { batch: 10, open: 3, lowWater: 10 }).map((j) => j.priority);
  assert.deepEqual(priorities(ready(9)), [600, -1, -1]);
  assert.deepEqual(priorities(ready(10)), [-1, -1, -1]);
  // Surveyed books are no longer stock.
  assert.deepEqual(priorities(ready(10).map((r) => ({ ...r, survey: { done: true } }))), [600, -1, -1]);
});
