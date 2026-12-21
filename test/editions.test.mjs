import { test } from "node:test";
import assert from "node:assert/strict";
import { superseded } from "../scripts/lib.mjs";

test("a draft edition is hidden once a higher-tier edition covers all its entries", () => {
  const worker = { repo: "w", covers: ["a", "b"], review: { tier: "ai-reviewed" } };
  const excerpt = { repo: "x", covers: ["b"], review: { tier: "draft" } };
  const partial = { repo: "y", covers: ["b", "c"], review: { tier: "draft" } };
  const rec = { editions: [worker, excerpt, partial] };
  assert.equal(superseded(rec, excerpt), true);
  assert.equal(superseded(rec, partial), false);   // c has no better edition
  assert.equal(superseded(rec, worker), false);
  assert.equal(superseded({ editions: [excerpt, { ...excerpt, repo: "z" }] }, excerpt), false);   // same tier
});
