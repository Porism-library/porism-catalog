import { test } from "node:test";
import assert from "node:assert/strict";
import * as yaml from "js-yaml";
import { readyToList, listedText, fileEntries, PLACEHOLDER } from "../scripts/listing.mjs";

const TEXT = `id: x-1900
type: book
title: "X"
published: {year: 1900}
language: en
rights:
  basis: us-public-domain-by-age
  evidence: Published 1900.
scans: []
survey: {done: true, issue: 3}
status: in-progress
contents:
  - id: toc
    kind: front-matter
    title: Contents
    status: wanted
  - id: ch1
    kind: chapter
    title: One
    status: wanted
  - id: ch2
    kind: chapter
    title: Two
    status: withdrawn
editions:
  - repo: https://github.com/someone/draft
    made_with: pdf-to-pretext
    covers: [ch1]
    review: {tier: draft}
`;
const record = yaml.load(TEXT);

test("a volume is ready to list when every entry file is transcribed", () => {
  assert.deepEqual(fileEntries(record), ["ch1"]);
  assert.equal(readyToList(record, { ch1: "<chapter/>", ch2: "<chapter/>" }), true);
  assert.equal(readyToList(record, { ch1: `<p>${PLACEHOLDER} (pages 3-4).</p>` }), false);
  assert.equal(readyToList(record, {}), false);
  assert.equal(readyToList({ ...record, status: "listed" }, { ch1: "", ch2: "" }), false);
});

test("the listing text lists the volume, its entries and the worker edition", () => {
  const out = listedText(TEXT, record, { org: "porism-library", release: "abc1234", date: "2026-12-21", checker: "znorwood2" });
  const r = yaml.load(out);
  assert.equal(r.status, "listed");
  assert.deepEqual(r.rights.checked_by, ["znorwood2"]);
  assert.equal(r.rights.checked_on, "2026-12-21");
  assert.deepEqual(r.contents.map((e) => e.status), ["listed", "listed", "withdrawn"]);
  assert.equal(r.editions.length, 2);
  assert.equal(r.editions[0].repo, "https://github.com/porism-library/x-1900");
  assert.deepEqual(r.editions[0].covers, ["toc", "ch1"]);
  assert.equal(r.editions[0].review.release, "abc1234");
  assert.equal(r.editions[1].made_with, "pdf-to-pretext");
  // Run again: the worker edition is replaced, not doubled.
  const again = yaml.load(listedText(out, r, { org: "porism-library", release: "def5678", date: "2026-12-22", checker: "znorwood2" }));
  assert.equal(again.editions.length, 2);
  assert.equal(again.editions[0].review.release, "def5678");
});

test("an empty editions list gets the worker edition", () => {
  const t = TEXT.replace(/editions:[\s\S]*$/, "editions: []\n");
  const r = yaml.load(listedText(t, yaml.load(t), { org: "o", release: "a", date: "d", checker: null }));
  assert.equal(r.editions.length, 1);
  assert.equal(r.rights.checked_by, undefined);
});
