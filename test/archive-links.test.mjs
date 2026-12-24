import test from "node:test";
import assert from "node:assert/strict";
import { reviewFor, upToDate } from "../scripts/archive-links.mjs";

const site = { name: "Porism", url: "https://example.org/catalog" };
const book = (extra = {}) => ({
  id: "b", type: "book", status: "listed", partial: false,
  scans: [{ provider: "internet-archive", provider_id: "scan1" }],
  editions: [{ html: "https://example.org/b/", pdf: "https://example.org/b/b.pdf", superseded: false, review: { tier: "ai-reviewed" } }],
  ...extra,
});

test("a finished volume gets a review on its scan, with both links and the AI disclosure", () => {
  const r = reviewFor(book(), site);
  assert.equal(r.item, "scan1");
  for (const s of ["https://example.org/b/", "https://example.org/b/b.pdf", "https://example.org/catalog/", "AI transcribed"]) assert.ok(r.body.includes(s), s);
});

test("the main link is a bare address, first, within the part of a review the Archive shows at first", () => {
  const { body } = reviewFor(book(), site);
  const url = "https://example.org/b/";
  assert.equal(body.indexOf("http"), body.indexOf(`${url}\n`));
  assert.ok(body.indexOf(url) + url.length < 100);
});

test("no review for unfinished, draft-only or superseded editions", () => {
  assert.equal(reviewFor(book({ partial: true }), site), null);
  assert.equal(reviewFor(book({ status: "in-review" }), site), null);
  const [ed] = book().editions;
  assert.equal(reviewFor(book({ editions: [{ ...ed, review: { tier: "draft" } }] }), site), null);
  assert.equal(reviewFor(book({ editions: [{ ...ed, superseded: true }] }), site), null);
});

test("no review on an Archive scan the edition was not made from", () => {
  const hathi = { provider: "hathitrust", provider_id: "h" };
  assert.equal(reviewFor(book({ scans: [hathi] }), site), null);
  assert.equal(reviewFor(book({ scans: [hathi, ...book().scans] }), site), null);
});

test("a review already up is left alone, however the Archive wraps it", () => {
  const r = reviewFor(book(), site);
  assert.ok(upToDate(r, { reviewtitle: r.title, reviewbody: r.body.replace(/\n/g, "\r\n") + "\n" }));
  assert.ok(upToDate(r, { reviewtitle: r.title, reviewbody: r.body.replaceAll('">', '" rel="ugc nofollow">') }));
  assert.ok(!upToDate(r, { reviewtitle: r.title, reviewbody: "older text" }));
  assert.ok(!upToDate(r, null));
});
