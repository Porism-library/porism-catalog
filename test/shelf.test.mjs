import test from "node:test";
import assert from "node:assert/strict";
import { newestThatFit } from "../scripts/lib.mjs";

const vol = (id, listed_on, year, extra = {}) => ({ id, listed_on, published: { year }, spine: { width: 3 }, ...extra });
const ids = (list) => list.map((b) => b.id);

test("every listed volume is on the shelf while they fit, in order of year", () => {
  const list = [vol("b", "2026-12-20", 1910), vol("a", "2026-12-22", 1801)];
  assert.deepEqual(ids(newestThatFit(list, { width: 10, gap: 0 })), ["a", "b"]);
});

test("a full shelf keeps the newest volumes, complete ones first within a day", () => {
  const list = [vol("old", "2026-12-20", 1801), vol("part", "2026-12-21", 1850, { partial: true }),
    vol("whole", "2026-12-21", 1930), vol("new", "2026-12-23", 1900)];
  assert.deepEqual(ids(newestThatFit(list, { width: 6, gap: 0 })), ["new", "whole"]);
});
