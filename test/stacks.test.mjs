import test from "node:test";
import assert from "node:assert/strict";
import { bookcaseOf, bookcases, spineTitle } from "../scripts/lib.mjs";

const book = (title, year, subjects, extra = {}) => ({ type: "book", title, authors: ["A"], subjects, published: { year }, ...extra });

test("a volume stands in the case of its first subject, history counting last", () => {
  assert.equal(bookcaseOf(book("x", 1900, ["60", "03"])), "applied");
  assert.equal(bookcaseOf(book("x", 1900, ["01", "51"])), "geometry");
  assert.equal(bookcaseOf(book("x", 1900, ["01"])), "general");
  assert.equal(bookcaseOf({ type: "journal-volume", subjects: ["11"] }), "journals");
});

test("the volumes of one work stand together, in order", () => {
  const [logic] = bookcases([book("Set, Volume II", 1927, ["03"]), book("Between", 1926, ["03"]), book("Set, Volume I", 1925, ["03"])]);
  assert.deepEqual(logic.volumes.map((b) => b.title), ["Set, Volume I", "Set, Volume II", "Between"]);
});

test("a spine's title drops its article and is cut at a word to two lines", () => {
  assert.equal(spineTitle("The Geometry of René Descartes"), "Geometry of René Descartes");
  assert.equal(spineTitle("A treatise on probability"), "Treatise on probability");
  assert.equal(spineTitle("Die Lehre von den Kegelschnitten im Altertum"), "Lehre von den Kegelschnitten…");
  assert.equal(spineTitle("Topology"), "Topology");
});
