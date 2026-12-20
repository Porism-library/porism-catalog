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
  for (const f of [".gitignore", "README.md", "porism.yml", "survey.yml", "project.ptx", "source/main.ptx", "publication/publication.ptx"]) {
    assert.ok(f in files, f);
  }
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

test("the skeleton has one file per entry, in the right part of the book", async () => {
  const { skeleton } = await import("../scripts/book-skeleton.mjs");
  const files = skeleton({ ...record, language: "en", contents: [
    { id: "preface", kind: "front-matter", title: "Preface", pages: "[v]" },
    { id: "contents", kind: "front-matter", title: "Contents", pages: "vii" },
    { id: "ch1", kind: "chapter", number: "I", title: "Introduction & <scope>", pages: "1-7" },
    { id: "appendix-1", kind: "appendix", number: "I", title: "Bibliography", pages: "47-48" },
  ] });
  assert.deepEqual(Object.keys(files).filter((f) => f.startsWith("source/entries/")).sort(),
    ["source/entries/appendix-1.ptx", "source/entries/ch1.ptx", "source/entries/preface.ptx"]);
  assert.match(files["source/entries/preface.ptx"], /<preface xml:id="preface"/);
  assert.match(files["source/entries/ch1.ptx"], /<title>Introduction &amp; &lt;scope&gt;<\/title>/);
  const main = files["source/main.ptx"];
  assert.ok(main.indexOf('entries/preface.ptx') < main.indexOf("</frontmatter>"));
  assert.ok(main.indexOf('entries/appendix-1.ptx') > main.indexOf("<backmatter>"));
});

test("quotation marks in titles become PreTeXt markup", async () => {
  const { inline } = await import("../scripts/book-skeleton.mjs");
  assert.equal(inline("The 'Infinitärcalcül' of Paul du Bois-Reymond"), "The <sq>Infinitärcalcül</sq> of Paul du Bois-Reymond");
  assert.equal(inline('On "scales" & orders'), "On <q>scales</q> &amp; orders");
  assert.equal(inline("Hardy's tract"), "Hardy's tract");
});

test("the survey's glyph census becomes transcription/conventions.md", async () => {
  const { seedFiles } = await import("../scripts/book-repos.mjs");
  const survey = [
    "contents: []",
    "conventions:",
    "  - {glyphs: \"a / α\", rule: \"a has the longer, more italic tail\", latex: \"a, \\\\alpha\", reference_pdf_pages: [56], settled: true}",
    "  - {glyphs: \"ν / v\", rule: \"cannot tell yet\", settled: false}",
  ].join("\n");
  const files = seedFiles({ id: "x", title: "X", scans: [] }, survey, { repo: "o/c", name: "P" });
  const md = files["transcription/conventions.md"];
  assert.ok(md.includes("**a / α**: a has the longer, more italic tail") && md.includes("(see PDF 56)"));
  assert.ok(md.includes("Not settled"));
  assert.ok(!seedFiles({ id: "x", title: "X", scans: [] }, "contents: []", { repo: "o/c", name: "P" })["transcription/conventions.md"]);
});

test("the survey's html_chunking sets the web pages' chunking level", () => {
  const rec = { id: "b", title: "T", published: { year: 1900 }, scans: [], contents: [{ id: "ch1", kind: "chapter", title: "One" }] };
  const site = { repo: "o/c", name: "P" };
  const pub = (survey) => seedFiles(rec, survey, site)["publication/publication.ptx"];
  assert.match(pub(null), /<chunking level="2"\/>/);
  assert.match(pub("html_chunking: {level: 1, reason: short}\n"), /<chunking level="1"\/>/);
  assert.match(pub("html_chunking: {level: 2, reason: long}\n"), /<chunking level="2"\/>/);
});
