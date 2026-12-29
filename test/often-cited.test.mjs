// Works that several of our books cite and the catalog does not have: which count, how the file
// grows, which scan is taken, and the scout batch made of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseScan, mergeOften, oftenCited, volumeNumber } from "../scripts/often-cited.mjs";
import { buildScoutJobs } from "../scripts/backlog.mjs";
import { priorityOf } from "../scripts/lib.mjs";

const cite = (book, more = {}) => ({ book, entry: "ch1", kind: "journal", author: "", work: "Mathematische Annalen", volume: "67", year: "1909", to: "", note: "not in the catalog", ...more });

test("a volume counts once three of our volumes cite it, and only while the catalog lacks it", () => {
  assert.equal(oftenCited([cite("a"), cite("b"), cite("b", { entry: "ch2" })]).length, 0);
  const [w] = oftenCited([cite("a"), cite("b"), cite("c", { year: "" })]);
  assert.deepEqual([w.volume, w.year, w.books, w.cited_in], ["67", "1909", "3", "a b c"]);
  assert.equal(oftenCited(["a", "b", "c"].map((b) => cite(b, { to: "mathematische-annalen-1909-v67" }))).length, 0);
  assert.equal(oftenCited(["a", "b", "c"].map((b) => cite(b, { year: "1931" })), { cutoff: 1931 }).length, 0);
});

test("the same number in two series of a journal is two volumes", () => {
  const plms = (b, year) => cite(b, { work: "Proceedings of the London Mathematical Society", volume: "6", year });
  assert.equal(oftenCited([plms("a", "1875"), plms("b", "1908"), plms("c", "1908")]).length, 0);
  assert.equal(oftenCited([plms("a", "1908"), plms("b", "1908"), plms("c", "1909"), plms("d", "1875")])[0].year, "1908");
});

test("a book needs an author, and collected works and periodicals are left out", () => {
  const book = (b, work, author = "borel") => cite(b, { kind: "book", work, author, volume: "", year: "" });
  assert.equal(oftenCited([book("a", "Leçons sur la théorie des fonctions"), book("b", "Leçons sur la theorie des fonctions"), book("c", "Leçons sur la théorie des fonctions")]).length, 1);
  assert.equal(oftenCited(["a", "b", "c"].map((b) => book(b, "Leçons sur la théorie des fonctions", ""))).length, 0);
  assert.equal(oftenCited(["a", "b", "c"].map((b) => book(b, "Ges. math. Werke", "riemann"))).length, 0);
});

test("known works keep their place and scan; new ones join at the end", () => {
  const old = [{ work: "Mathematische Annalen", author: "", volume: "67", year: "1909", books: "3", entries: "3", cited_in: "a b c", scan: "x", looked: "2026-12-28" }];
  const now = [{ ...old[0], volume: "20", year: "1882", books: "9" }, { ...old[0], books: "4", cited_in: "a b c d" }];
  const rows = mergeOften(old, now);
  assert.deepEqual(rows.map((r) => [r.volume, r.books, r.scan]), [["67", "4", "x"], ["20", "9", ""]]);
  assert.equal(mergeOften(old, []).length, 1);               // held by now: its rank stays
});

test("the scan is of that volume, whole, and of that series", () => {
  const w = { work: "Proceedings of the London Mathematical Society", volume: "6", year: "1908" };
  const doc = (identifier, more = {}) => ({ identifier, title: "Proceedings of the London Mathematical Society", volume: "6", ...more });
  assert.equal(chooseScan(w, [doc("london-mathematical-society-proceedings_1874-1875_6", { year: 1874 })]), null);
  assert.equal(chooseScan(w, [doc("plms05goog", { downloads: 900 }), doc("london-mathematical-society-proceedings_1908_6")]).identifier, "london-mathematical-society-proceedings_1908_6");
  for (const id of ["sim_x_1908_6_contents", "sim_x_1908_6_2", "sim_x_1908-03_6"]) assert.equal(chooseScan(w, [doc(id)]), null, id);
  assert.equal(chooseScan(w, [doc("plms05goog", { volume: "16" })]), null);
  const crelle = { work: "Journal für die reine und angewandte Mathematik", volume: "84", year: "1877" };
  assert.ok(chooseScan(crelle, [{ identifier: "sim_crelle_1878_84", title: "Journal Fuer die Reine und Angewandte Mathematik 1878: Vol 84", volume: "84" }]));
  assert.equal(volumeNumber("v.64(1907)"), "64");
});

test("they get one scout batch of their own, after the still-cited works, and a rank", () => {
  const backlog = ["a", "b", "c", "d"].map((ia_id, i) => ({ ia_id, title: `T${i}`, creator: "", year: "1900", downloads: String(100 - i), status: "new" }));
  const jobs = buildScoutJobs(backlog, [], { cited: [{ scans: ["d"] }], often: [{ scan: "c" }, { scan: "" }] });
  assert.deepEqual(jobs.map((j) => [j.items.join(), j.rank]), [["d", 2], ["c", 1], ["a,b", 0]]);
  const record = { id: "r", scans: [{ provider: "internet-archive", provider_id: "c" }], request: { votes: 7 } };
  assert.equal(priorityOf(record, [], [], [{ scan: "c" }]), 300);
  assert.equal(priorityOf(record, [], [], []), 7);
});
