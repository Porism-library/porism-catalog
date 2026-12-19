import { test } from "node:test";
import assert from "node:assert/strict";
import { publicDomainCutoff } from "../scripts/lib.mjs";

test("the public-domain cutoff moves each January 1", () => {
  delete process.env.PORISM_YEAR;
  assert.equal(publicDomainCutoff(new Date("2026-12-31T23:59:59Z")), 1931);
  assert.equal(publicDomainCutoff(new Date("2027-01-01T00:00:00Z")), 1932);
});
