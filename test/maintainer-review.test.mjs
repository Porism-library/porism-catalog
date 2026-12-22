import { test } from "node:test";
import assert from "node:assert/strict";
import { candidate, touchesGuarded, alreadyAsked } from "../scripts/maintainer-review.mjs";

const pr = (login, extra = {}) => ({ user: { login, type: "User" }, draft: false, ...extra });

test("only other people's finished pull requests are candidates", () => {
  assert.equal(candidate(pr("dana"), "znorwood2"), true);
  assert.equal(candidate(pr("ZNorwood2"), "znorwood2"), false);
  assert.equal(candidate(pr("dana", { draft: true }), "znorwood2"), false);
  assert.equal(candidate({ user: { login: "porism-library-bot[bot]", type: "Bot" } }, "znorwood2"), false);
  assert.equal(candidate(pr("dana"), undefined), false);
});

test("rights-bearing files ask for a review, others do not", () => {
  for (const filename of ["books/x.yml", "schema/book.schema.json", "sources.yml", "curated.yml", "reviewers.yml"]) {
    assert.equal(touchesGuarded([{ filename: "README.md" }, { filename }]), true, filename);
  }
  assert.equal(touchesGuarded([{ filename: "src/books/book.njk" }, { filename: "docs/sources.yml" }]), false);
  assert.equal(touchesGuarded([{ filename: "old/x.yml", previous_filename: "books/x.yml" }]), true);
});

test("the maintainer is asked once", () => {
  const asked = [{ event: "labeled" }, { event: "review_requested", requested_reviewer: { login: "znorwood2" } }];
  assert.equal(alreadyAsked(asked, "znorwood2"), true);
  assert.equal(alreadyAsked([{ event: "review_requested", requested_reviewer: { login: "dana" } }], "znorwood2"), false);
  assert.equal(alreadyAsked([{ event: "review_requested", requested_team: { slug: "t" } }], "znorwood2"), false);
});
