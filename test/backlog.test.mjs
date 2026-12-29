import { test } from "node:test";
import assert from "node:assert/strict";
import { buildScoutJobs, isSchoolBook, mend, parseCsv, scoutOrder, toCsv, validateBacklog, validateCited } from "../scripts/backlog.mjs";

const row = (ia_id, status = "new", extra = {}) => ({ ia_id, title: "T", creator: "", year: "1900", language: "en",
  downloads: "1", status, record: "", note: "", ...extra });

test("csv round trip keeps commas, quotes and newlines", () => {
  const items = [row("a", "new", { title: 'Tables, "four figure"\nand more' })];
  const [head, r] = parseCsv(toCsv(items));
  assert.equal(r[head.indexOf("title")], 'Tables, "four figure"\nand more');
});

test("accents garbled by the Internet Archive are put right, and other text is left alone", () => {
  assert.equal(mend("die h\u00c3\u00b6here geometrie"), "die höhere geometrie");
  assert.equal(mend("Vorlesungen u\u00cc\u0088ber"), "Vorlesungen über");
  assert.equal(mend("Unterstu\u00c3\u008c\u00c2\u0088tzung"), "Unterstützung"); // garbled twice
  assert.equal(mend("\u00c5\u0092uvres comple\u00cc\u0080tes"), "Œuvres complètes");
  assert.equal(mend("Pafnutii\u00cc\u0086 L\u00ca\u00b9vovich"), "Pafnutiĭ L\u02b9vovich");
  assert.equal(mend("u\u0098ber"), "uber"); // the accent itself is lost
  for (const s of ["Encyklopädie", "Œuvres complètes", "théorie générale", "«À É»", "ELÉMENTS", "Go\u0308ttingen", "Größe", ""]) assert.equal(mend(s), s);
});

test("scout jobs take new rows in order, skip known scans, and open at most three", () => {
  const backlog = [row("x0", "rejected", { note: "n" }), ...Array.from({ length: 45 }, (_, i) => row(`i${i}`))];
  const records = [{ id: "r", scans: [{ provider: "internet-archive", provider_id: "i1" }] }];
  const jobs = buildScoutJobs(backlog, records, { batch: 10, open: 3 });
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
  const jobs = buildScoutJobs(backlog, [], { batch: 10, open: 3, cited });
  assert.equal(jobs[0].job_id, "scout/i25");
  assert.deepEqual(jobs[0].items, ["i25", "i3"]);      // i99 is not in the backlog
  assert.equal(jobs[0].cited, true);
  assert.equal(jobs[0].rank, 2);
  assert.equal(jobs[1].rank, 0);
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

const book = (ia_id, title, downloads, extra = {}) => row(ia_id, extra.status || "new", { title, creator: "Weber, Heinrich", downloads: String(downloads), ...extra });
const order = (backlog, opts) => scoutOrder(backlog, opts).map((b) => b.ia_id);

test("scouts take the most downloaded scan of each work first, then school books, then other copies", () => {
  const backlog = [book("low", "Lehrbuch der Algebra", 5), book("school", "Elementary algebra for schools", 900),
    book("high", "Lehrbuch der Algebra : kleine Ausgabe", 50), book("other", "Integral equations", 9)];
  assert.deepEqual(order(backlog), ["high", "other", "school", "low"]);
});

test("another copy comes up only when the ones before it were turned back", () => {
  const copies = (status) => [book("a", "Zahlentheorie", 50, { status }), book("b", "Zahlentheorie", 5), book("c", "Zahlentheorie", 4), book("d", "Mengenlehre", 1)];
  assert.deepEqual(order(copies("rejected")), ["d", "b", "c"]);
  assert.deepEqual(order(copies("proposed")), ["d", "b", "c"]);
  const school = book("s", "Practical arithmetic", 99);
  assert.deepEqual(order([...copies("rejected"), school]), ["d", "b", "s", "c"]);
  assert.deepEqual(order([...copies("proposed"), school]), ["d", "s", "b", "c"]);
  assert.deepEqual(order([...copies("new"), school], { known: new Set(["a"]) }), ["d", "s", "b", "c"]);
});

test("volumes of a set, other years and journals are not copies of each other", () => {
  const backlog = [book("v1", "Lehrbuch der Algebra, vol. 1", 9), book("v2", "Lehrbuch der Algebra, vol. 2", 8), book("y", "Lehrbuch der Algebra, vol. 1", 7, { year: "1912" }),
    book("j1", "Acta mathematica", 6), book("j2", "Acta mathematica", 5), book("s", "Practical arithmetic", 99)];
  assert.deepEqual(order(backlog), ["v1", "v2", "y", "j1", "j2", "s"]);
});

test("school books are told by their titles", () => {
  for (const title of ["Mental arithmetic", "Algebra for beginners", "Rechenbuch für Volksschulen", "First-year mathematics for secondary schools"]) assert.ok(isSchoolBook(row("x", "new", { title })), title);
  for (const title of ["Grundgesetze der Arithmetik", "Theory of numbers", "Cours d'analyse de l'École polytechnique", "A course of pure mathematics"]) assert.ok(!isSchoolBook(row("x", "new", { title })), title);
});
