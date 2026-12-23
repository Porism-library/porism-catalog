import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { blobSha, planSync, parseManifest, manifestText, bookSettings, MANIFEST, MANAGED_FILES } from "../scripts/template.mjs";
import { wantedFiles, prBody } from "../scripts/template-sync.mjs";
import { seedFiles } from "../scripts/book-repos.mjs";

const site = { name: "Porism", repo: "porism-library/porism-catalog", book_org: "porism-library" };
const record = {
  id: "hardy-orders-infinity-1910", type: "book", title: "Orders of Infinity", authors: ["G. H. Hardy"], language: "en",
  published: { year: 1910 }, scans: [{ provider: "internet-archive", provider_id: "cu31924001523426" }],
  contents: [{ id: "ch1", kind: "chapter", number: "I", title: "Introduction", pages: "1-7" }],
};

// Only a journal volume has its own web stylesheet.
const BOOK_FILES = MANAGED_FILES.filter((f) => f !== "xsl/porism-volume.xsl");

test("blob ids are git's own", () => {
  const text = "héllo\nworld\n";
  assert.equal(blobSha(text), execFileSync("git", ["hash-object", "--stdin"], { input: text }).toString().trim());
});

test("each file is current, added, updated by the template, or edited here", () => {
  const want = { a: "new a\n", b: "b\n", c: "new c\n", d: "new d\n" };
  const repo = { b: blobSha("b\n"), c: blobSha("old c\n"), d: blobSha("hand-edited d\n") };
  const manifest = parseManifest(manifestText(site.repo, "abc", { c: "old c\n", d: "old d\n" }));
  assert.equal(manifest.version, "abc");
  assert.deepEqual(planSync(want, repo, manifest).map((p) => p.status), ["added", "current", "updated", "edited"]);
  // With no record of an earlier sync, nothing can be called an edit.
  assert.deepEqual(planSync(want, repo, null).map((p) => p.status), ["added", "current", "updated", "updated"]);
});

test("the book's own web settings are read from its files and kept", () => {
  // A book with parts: publication.ptx says each level one higher (divisions 3); older files did not.
  assert.equal(bookSettings("", '<chunking level="2"/><divisions level="3"/>').chunking, 1);
  assert.equal(bookSettings("", '<chunking level="3"/><divisions level="3"/>').chunking, 2);
  assert.equal(bookSettings("", '<chunking level="1"/><divisions level="2"/>').chunking, 1);
  assert.equal(bookSettings("", '<chunking level="2"/><divisions level="2"/>').chunking, 2);
  assert.equal(bookSettings('<stringparams porism.section-number="printed"/>', "").sectionNumbers, "printed");
  assert.equal(bookSettings("<stringparams/>", "").sectionNumbers, null);
  assert.deepEqual(bookSettings('<target name="web" format="html" xsl="porism-html.xsl"><stringparams porism.chapter-toc="titled"/>', '<chunking level="1"/>'),
    { chunking: 1, sectionList: "titled", sectionNumbers: null });
  assert.deepEqual(bookSettings('<target name="web" format="html" xsl="porism-html.xsl">', '<chunking level="1"/>'), { chunking: 1, sectionList: "no", sectionNumbers: null });
  assert.deepEqual(bookSettings('<target name="web" format="html"/>', ""), { chunking: null, sectionList: null, sectionNumbers: null });

  const current = {
    "project.ptx": '<target name="web" format="html" xsl="porism-html.xsl"><stringparams porism.chapter-toc="titled"/></target>',
    "publication/publication.ptx": '<chunking level="1"/>',
  };
  const { files, settings } = wantedFiles(record, "html_chunking: {level: 2}\n", site, current);
  assert.deepEqual(Object.keys(files).sort(), [...BOOK_FILES].sort());
  assert.deepEqual(settings, { chunking: 1, sectionList: "titled", numbering: "book", sectionNumbers: "pretext" });
  assert.match(files["publication/publication.ptx"], /<chunking level="1"\/>/);
  assert.match(files["project.ptx"], /porism\.chapter-toc="titled" porism\.numbering="book"/);
  assert.match(files["publication/publication.ptx"], /hardy-orders-infinity-1910\/issues\/new\?template=report\.yml/);
});

test("a journal volume's sync brings its own stylesheet and keeps its settings", () => {
  const volume = { ...record, type: "journal-volume" };
  const { files } = wantedFiles(volume, null, site, {});
  assert.deepEqual(Object.keys(files).sort(), [...MANAGED_FILES].sort());
  const again = wantedFiles(volume, null, site, files);
  assert.deepEqual(again.files, files);
  assert.equal(bookSettings('<target name="web" format="html" xsl="porism-volume.xsl">', "").sectionList, "no");
});

test("without settings in the repository, the survey's are used", () => {
  const { settings } = wantedFiles(record, "html_chunking: {level: 1, section_list: all}\n", site, {});
  assert.deepEqual(settings, { chunking: 1, sectionList: "all", numbering: "book", sectionNumbers: "pretext" });
});

test("a new repository is seeded with a template record that matches its files", () => {
  const files = seedFiles(record, null, site);
  const m = parseManifest(files[MANIFEST]);
  assert.deepEqual(Object.keys(m.files).sort(), [...BOOK_FILES].sort());
  for (const f of BOOK_FILES) assert.equal(m.files[f], blobSha(files[f]), f);
  // A just-seeded repository is up to date.
  const blobs = Object.fromEntries(Object.entries(files).map(([f, t]) => [f, blobSha(t)]));
  const { files: want } = wantedFiles(record, null, site, files);
  assert.ok(planSync(want, blobs, m).every((p) => p.status === "current"));
});

test("the pull request says what changes and that a person merges it", () => {
  const body = prBody({ site, version: "0123456789abcdef", manifest: null,
    plan: [{ file: "xsl/porism-html.xsl", status: "updated" }, { file: ".gitignore", status: "current" }],
    settings: { chunking: 1, sectionList: "titled", numbering: "book", sectionNumbers: "pretext" } });
  assert.match(body, /`xsl\/porism-html\.xsl` \| updated/);
  assert.doesNotMatch(body, /\.gitignore/);
  assert.match(body, /first sync/);
  assert.match(body, /Merge by hand/);
  assert.match(body, /commit\/0123456789abcdef\)/);
});
