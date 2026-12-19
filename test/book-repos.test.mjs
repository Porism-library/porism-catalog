import { test } from "node:test";
import assert from "node:assert/strict";
import { seedFiles, bookRepoName } from "../scripts/book-repos.mjs";
import { buildQueue } from "../scripts/lib.mjs";

const record = {
  id: "hardy-orders-infinity-1910", title: "Orders of Infinity", authors: ["G. H. Hardy"], published: { year: 1910 },
  scans: [{ provider: "internet-archive", provider_id: "cu31924001523426", sha256: "ab" }],
};
const site = { name: "Porism", repo: "porism-library/porism-catalog" };

test("a book repository is named after its record and seeded with where it came from", () => {
  assert.equal(bookRepoName(record), "hardy-orders-infinity-1910");
  const files = seedFiles(record, "pdf_pages: 84\n", site);
  assert.deepEqual(Object.keys(files).sort(), [".gitignore", "README.md", "porism.yml", "survey.yml"]);
  assert.match(files["porism.yml"], /book_id: hardy-orders-infinity-1910/);
  assert.match(files["README.md"], /archive\.org\/details\/cu31924001523426/);
});

test("entry jobs name the book repository", () => {
  const book = { ...record, type: "book", language: "en", rights: { basis: "us-public-domain-by-age" }, priority: 0,
    status: "in-progress", survey: { done: true }, editions: [],
    contents: [{ id: "ch1", kind: "chapter", title: "I", status: "wanted" }] };
  const [job] = buildQueue([book], { bookOrg: "porism-library" });
  assert.equal(job.repo, "porism-library/hardy-orders-infinity-1910");
});
