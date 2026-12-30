import test from "node:test";
import assert from "node:assert/strict";
import { journalTitle } from "../scripts/lib.mjs";

test("a journal volume's title gives its series, volume and issue, in English", () => {
  const title = (periodical, year = 1910) => journalTitle({ title: "Mathematische Annalen", ...periodical }, year);
  assert.equal(title({ volume: "69" }), "Mathematische Annalen, Volume 69");
  assert.equal(title({ volume: "77", issue: "3" }), "Mathematische Annalen, Volume 77, Number 3");
  assert.equal(title({ volume: "79", issue: "1-2" }), "Mathematische Annalen, Volume 79, Numbers 1 and 2");
  assert.equal(title({ volume: "80", issue: "2-4" }), "Mathematische Annalen, Volume 80, Numbers 2 to 4");
  assert.equal(title({ title: "Annals of Mathematics", series: "2", volume: "14" }), "Annals of Mathematics, Second Series, Volume 14");
  assert.equal(title({ title: "Journal", series: "B", volume: "3" }), "Journal, Series B, Volume 3");
});

test("a volume named by its year has no number", () => {
  assert.equal(journalTitle({ title: "Göttinger Nachrichten", volume: "1918" }, 1918), "Göttinger Nachrichten, 1918");
});
