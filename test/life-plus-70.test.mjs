import { test } from "node:test";
import assert from "node:assert/strict";
import { abroad, checkPeople } from "../scripts/life-plus-70.mjs";
import { enrich, loadRaw } from "../scripts/lib.mjs";

const source = "https://www.wikidata.org/wiki/Q1";
const book = (people) => ({ authors: ["A"], published: { year: 1925 }, people });

test("protection runs through the 70th year after the death", () => {
  const r = book([{ name: "A", died: 1956, source }]);
  assert.equal(abroad(r, 2026).protected[0].until, 2026);
  assert.equal(abroad(r, 2027).protected.length, 0);
});

test("translators count, unknown years are kept apart, and authors not looked up are named", () => {
  const a = abroad(book([{ name: "T", role: "translator", died: 1970, source }, { name: "E", role: "editor", died: "unknown" }]), 2026);
  assert.deepEqual(a.protected.map((p) => p.name), ["T"]);
  assert.deepEqual(a.unknown.map((p) => p.name), ["E"]);
  assert.deepEqual(a.missing.map((p) => p.name), ["A"]);
});

test("an unknown year in a very old volume is no doubt", () => {
  const r = { ...book([{ name: "A", died: "unknown" }]), published: { year: 1846 } };
  assert.equal(abroad(r, 2026).unknown.length, 0);
});

test("an article's author is tied to the articles", () => {
  const r = { published: { year: 1928 }, contents: [{ id: "x-1928", authors: ["X"] }, { id: "y-1928", authors: ["Y"] }], people: [{ name: "X", died: 1980, source }] };
  assert.deepEqual(abroad(r, 2026).protected[0].entries, ["x-1928"]);
});

test("a year needs a source and an author must be one of the volume's", () => {
  assert.equal(checkPeople(book([{ name: "A", died: 1900 }])).length, 1);
  assert.equal(checkPeople(book([{ name: "B", died: 1900, source }])).length, 1);
  assert.equal(checkPeople(book([{ name: "B", role: "editor", died: 1900, source }])).length, 0);
});

test("death years stay out of what the site is built from", async () => {
  const raw = loadRaw();
  const r = raw.records.find((x) => x.data.people)?.data;
  assert.ok(r);
  assert.equal("people" in enrich(r, raw), false);
  const catalog = (await import("../src/_data/catalog.js")).default;
  const data = typeof catalog === "function" ? await catalog() : catalog;
  assert.equal(data.records.some((x) => "people" in x), false);
});
