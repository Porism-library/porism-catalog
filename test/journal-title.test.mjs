import test from "node:test";
import assert from "node:assert/strict";
import { numbersMissingFromTitle } from "../scripts/lib.mjs";

const vol = (title, periodical) => ({ type: "journal-volume", title, periodical: { title: "Mathematische Annalen", ...periodical } });

test("a journal volume's title names its volume, and its issue if it is one", () => {
  assert.deepEqual(numbersMissingFromTitle(vol("Mathematische Annalen", { volume: "46" })), ["volume"]);
  assert.deepEqual(numbersMissingFromTitle(vol("Mathematische Annalen, Band 146", { volume: "46" })), ["volume"]);
  assert.deepEqual(numbersMissingFromTitle(vol("Mathematische Annalen, Band 46", { volume: "46" })), []);
  assert.deepEqual(numbersMissingFromTitle(vol("Acta mathematica 27", { volume: "27" })), []);
  assert.deepEqual(numbersMissingFromTitle(vol("Mathematische Annalen, Band 79", { volume: "79", issue: "1-2" })), ["issue"]);
  assert.deepEqual(numbersMissingFromTitle(vol("Mathematische Annalen, Band 79, Heft 1 und 2", { volume: "79", issue: "1-2" })), []);
});

test("books are left alone", () => {
  assert.deepEqual(numbersMissingFromTitle({ type: "book", title: "Vorlesungen" }), []);
});
