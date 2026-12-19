import { test } from "node:test";
import assert from "node:assert/strict";
import { publicDomainCutoff } from "../scripts/lib.mjs";

test("the public-domain cutoff moves each January 1", () => {
  delete process.env.PORISM_YEAR;
  assert.equal(publicDomainCutoff(new Date("2026-12-31T23:59:59Z")), 1931);
  assert.equal(publicDomainCutoff(new Date("2027-01-01T00:00:00Z")), 1932);
});

test("priority bands: curated, then still cited, then votes", async () => {
  const { priorityOf } = await import("../scripts/lib.mjs");
  const cited = [{ record: "c0" }, { record: "c1" }];
  assert.equal(priorityOf({ id: "k" }, ["k"], cited), 1000);
  assert.equal(priorityOf({ id: "c1" }, [], cited), 499);
  assert.equal(priorityOf({ id: "v", request: { votes: 7 } }, [], cited), 7);
});
