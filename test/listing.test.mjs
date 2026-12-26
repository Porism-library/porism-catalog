import { test } from "node:test";
import assert from "node:assert/strict";
import * as yaml from "js-yaml";
import { readAllEntries, scoutApproval, openListingPrs, listingAction, newlyListable, listedText, fileEntries, listingBody, PLACEHOLDER } from "../scripts/listing.mjs";
import { enrich, buildQueue } from "../scripts/lib.mjs";
import { entryElement, placeholder } from "../scripts/book-skeleton.mjs";
import { blobSha } from "../scripts/template.mjs";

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
    status: wanted
  - id: ch3
    kind: chapter
    title: Three
    status: withdrawn
editions:
  - repo: https://github.com/someone/draft
    made_with: pdf-to-pretext
    covers: [ch1]
    review: {tier: draft}
`;
const record = yaml.load(TEXT);
const opts = { org: "porism-library", web: "https://porism-library.org", release: "4243100", date: "2026-12-21", checker: "znorwood2" };

test("entries are listable once transcribed, one by one", () => {
  assert.deepEqual(fileEntries(record), ["ch1", "ch2"]);
  assert.deepEqual(newlyListable(record, { ch1: "<chapter/>", ch2: `<p>${PLACEHOLDER} (pages 3-4).</p>` }), ["ch1"]);
  assert.deepEqual(newlyListable(record, { ch2: "<chapter/>" }), ["ch2"]);
  assert.deepEqual(newlyListable({ ...record, survey: { done: false } }, { ch1: "x" }), []);
});

test("the first listing lists those entries, the volume and the edition, and names the checker", () => {
  const out = listedText(TEXT, record, { ...opts, ids: ["ch1"] });
  const r = yaml.load(out);
  assert.equal(r.status, "listed");
  assert.equal(r.listed_on, opts.date);
  assert.deepEqual(r.rights.checked_by, ["znorwood2"]);
  assert.deepEqual(r.contents.map((e) => e.status), ["listed", "listed", "wanted", "withdrawn"]);
  assert.equal(r.editions.length, 2);
  assert.deepEqual(r.editions[0].covers, ["toc", "ch1"]);
  assert.equal(r.editions[1].made_with, "pdf-to-pretext");
  // The site calls it partially listed.
  const raw = { sources: {}, curated: [], msc: {}, cited: [] };
  const b = enrich(r, raw);
  assert.equal(b.statusLabel, "Partially listed");
  assert.equal(b.listedNote, "2 of 3 entries listed");
  // A later listing adds the next entry; the edition is replaced, not doubled; the checker stays.
  const again = yaml.load(listedText(out, r, { ...opts, date: "2099-01-01", release: "def5678", checker: "someone-else", ids: ["ch2"] }));
  assert.deepEqual(again.contents.map((e) => e.status), ["listed", "listed", "listed", "withdrawn"]);
  assert.equal(again.listed_on, opts.date);
  assert.equal(again.editions.length, 2);
  assert.deepEqual(again.editions[0].covers, ["toc", "ch1", "ch2"]);
  assert.equal(again.editions[0].review.release, "def5678");
  assert.deepEqual(again.rights.checked_by, ["znorwood2"]);
  assert.equal(enrich(again, raw).partial, false);
});

test("what follows the editions in a record stays, on the first listing and on later ones", () => {
  for (const editions of ["editions: []\n", TEXT.slice(TEXT.indexOf("editions:"))]) {
    const text = TEXT.slice(0, TEXT.indexOf("editions:")).replace(/^survey:.*\n/m, "") + editions + "survey: {done: true, issue: 906}\n";
    const first = listedText(text, yaml.load(text), { ...opts, ids: ["ch1"] });
    const later = listedText(first, yaml.load(first), { ...opts, release: "def5678", ids: ["ch2"] });
    for (const out of [first, later]) assert.deepEqual(yaml.load(out).survey, { done: true, issue: 906 });
    assert.equal(yaml.load(later).editions.length, yaml.load(first).editions.length);
  }
});

test("the sign-off goes after evidence that runs over several lines", () => {
  for (const evidence of [
    "evidence: >-\n    Second edition, 1925.\n    Reprinted 1935.",
    "evidence: >-\n    Second edition, 1925.\n\n    Reprinted 1935.",
    "evidence: Second edition, 1925.\n    Reprinted 1935.",
  ]) {
    const text = TEXT.replace(/evidence:.*/, evidence), before = yaml.load(text);
    const r = yaml.load(listedText(text, before, { ...opts, ids: ["ch1"] }));
    assert.equal(r.rights.evidence, before.rights.evidence);
    assert.deepEqual(r.rights.checked_by, ["znorwood2"]);
    assert.equal(r.rights.checked_on, opts.date);
  }
});

test("the pull request says whether it is the sign-off", () => {
  assert.match(listingBody(record, { ...opts, ids: ["ch1"], signed: false }), /rights sign-off\*\* by @znorwood2/);
  assert.match(listingBody(record, { ...opts, ids: ["ch1"], signed: true }), /merges this itself/);
});

test("an all-digit release stays a string", () => {
  const r = yaml.load(listedText(TEXT, record, { ...opts, release: "4243100", ids: ["ch1"] }));
  assert.equal(r.editions[0].review.release, "4243100");
});

test("a partly listed volume keeps the jobs of its remaining entries, except those only waiting to be listed", () => {
  const r = yaml.load(listedText(TEXT, record, { ...opts, ids: ["ch1"] }));
  r.scans = [{ provider: "ia", provider_id: "x" }];
  const raw = { sources: { ia: { name: "IA", fetch: "auto", item_url: "https://e/{id}" } }, curated: [], msc: {}, cited: [] };
  const b = enrich(r, raw);
  const ids = (o) => buildQueue([b], { bookOrg: "porism-library", ...o }).map((j) => j.job_id);
  assert.deepEqual(ids(), ["x-1900/ch2"]);
  assert.deepEqual(ids({ transcribed: { "x-1900": ["ch2"] } }), []);
});

test("a sign-off is asked for once", () => {
  assert.equal(listingAction({ ids: ["a"], signed: false, open: false }), "open");
  assert.equal(listingAction({ ids: ["a"], signed: false, open: true }), "wait");
  assert.equal(listingAction({ ids: ["a"], signed: true, open: true }), "open");
  assert.equal(listingAction({ ids: [], signed: true, open: true }), "close");
  assert.equal(listingAction({ ids: [], signed: true, open: false }), "wait");
});

test("a sign-off merged while the sync runs is seen: main's record is used, not the checkout's", async () => {
  const main = listedText(TEXT, record, { ...opts, ids: ["ch1"] });   // signed off meanwhile
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (url, { method, body }) => {
    const p = String(url).replace("https://api.github.com", ""), sent = body ? JSON.parse(body) : null;
    calls.push({ method, p, sent });
    const out = p.includes("/git/ref/heads/main") ? { object: { sha: "m1" } }
      : p.includes("/contents/") ? { content: Buffer.from(main).toString("base64"), sha: "f1" }
      : p.includes("/pulls?") ? [{ number: 7, html_url: "pr7" }]
      : p.endsWith("/commits/main") ? { sha: "abcdef123" }
      : p.endsWith("/pulls") ? { number: 8, html_url: "pr8" } : {};
    return { ok: true, status: 200, json: async () => out };
  };
  try {
    await openListingPrs({ records: [{ data: record, file: "books/x-1900.yml" }], entries: { "x-1900": { ch1: "<c/>", ch2: "<c/>" } },
      org: "o", catalog: { owner: "o", repo: "c" }, checker: "z", token: "t", log: () => {} });
  } finally { globalThis.fetch = real; }
  assert.ok(calls.some((c) => c.method === "PATCH" && c.p.endsWith("/pulls/7") && c.sent.state === "closed"));
  const opened = calls.find((c) => c.method === "POST" && c.p.endsWith("/pulls"));
  assert.match(opened.sent.title, /^List 1 more entry/);
  assert.ok(calls.some((c) => c.method === "PUT" && c.p.endsWith("/pulls/8/merge")));
  assert.ok(!calls.some((c) => c.p.endsWith("/assignees")));
});

test("merging the scout pull request is the rights sign-off, if the rights checker merged it", async () => {
  const real = globalThis.fetch;
  const scout = { ...record, rights: { evidence: "Dated 1900. Proposed by a scout (w); to be confirmed by a person." } };
  const ask = async (rec, mergedBy) => {
    globalThis.fetch = async (url) => {
      const p = String(url);
      const out = p.includes("/commits?") ? [{ sha: "new" }, { sha: "first" }]
        : p.endsWith("/commits/first/pulls") ? [{ number: 70, merged_at: "2026-12-20T04:41:53Z" }]
        : p.endsWith("/pulls/70") ? { merged_by: { login: mergedBy } } : assert.fail(p);
      return { ok: true, status: 200, json: async () => out };
    };
    try { return await scoutApproval({ record: rec, file: "books/x.yml", catalog: { owner: "o", repo: "c" }, checker: "znorwood2", token: "t" }); }
    finally { globalThis.fetch = real; }
  };
  assert.deepEqual(await ask(scout, "znorwood2"), { by: "znorwood2", on: "2026-12-20" });
  assert.equal(await ask(scout, "someone"), null);
  assert.equal(await ask(record, "znorwood2"), null);   // not scouted: its first listing asks
  const text = TEXT.replace("Published 1900.", '"Dated 1900. Proposed by a scout (w); to be confirmed by a person."');
  const r = yaml.load(listedText(text, yaml.load(text), { ...opts, ids: ["ch1"], checkedOn: "2026-12-20" }));
  assert.equal(r.rights.checked_on, "2026-12-20");
  assert.doesNotMatch(r.rights.evidence, /to be confirmed/);
});

test("reading a book's entries asks only for the file list and the entries that changed", async () => {
  const record = { id: "x-1900", status: "in-progress", survey: { done: true }, contents: [
    { id: "ch1", kind: "chapter", title: "One", status: "listed" },
    { id: "ch2", kind: "chapter", title: "Two", status: "queued" },
    { id: "ch3", kind: "chapter", title: "Three", status: "queued" },
    { id: "ch4", kind: "chapter", title: "Four", status: "queued" },
    { id: "a5", kind: "article", title: "Five", authors: ["A. B"], status: "queued" },
    { id: "a6", kind: "article", title: "Six", authors: ["A. B"], status: "queued" },
  ] };
  const e = (id) => `source/entries/${id}.ptx`;
  const tree = [
    { type: "blob", path: e("ch1"), sha: "one" },
    { type: "blob", path: e("ch2"), sha: "two" },
    { type: "blob", path: e("ch3"), sha: blobSha(placeholder(record.contents[2], entryElement(record.contents[2]))) },
    { type: "blob", path: e("a5"), sha: blobSha(placeholder(record.contents[4], "chapter")) },
    // Seeded before placeholders named the authors.
    { type: "blob", path: e("a6"), sha: blobSha(placeholder({ ...record.contents[5], authors: [] }, "chapter")) },
  ];
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const p = String(url).replace(/^.*?\/repos\//, "");
    asked.push(p);
    if (p.startsWith("o/x-1900/git/trees/")) return new Response(JSON.stringify({ tree, truncated: false }));
    if (p === "o/x-1900/git/blobs/two") return new Response(JSON.stringify({ content: Buffer.from("<chapter/>").toString("base64") }));
    return new Response("no", { status: p.startsWith("o/gone") ? 404 : 403 });
  };
  try {
    assert.deepEqual(await readAllEntries({ records: [{ data: record }], org: "o" }), { "x-1900": { ch2: "<chapter/>" } });
    assert.equal(asked.length, 2);
    assert.deepEqual(await readAllEntries({ records: [{ data: { ...record, id: "gone" } }], org: "o" }), {});
    await assert.rejects(readAllEntries({ records: [{ data: { ...record, id: "limited" } }], org: "o" }), /403/);
  } finally { globalThis.fetch = real; }
});
