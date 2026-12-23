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
  assert.deepEqual(Object.keys(files).sort(), [...MANAGED_FILES].sort());
  assert.deepEqual(settings, { chunking: 1, sectionList: "titled", numbering: "book", sectionNumbers: "pretext" });
  assert.match(files["publication/publication.ptx"], /<chunking level="1"\/>/);
  assert.match(files["project.ptx"], /porism\.chapter-toc="titled" porism\.numbering="book"/);
  assert.match(files["publication/publication.ptx"], /hardy-orders-infinity-1910\/issues\/new\?template=report\.yml/);
});

test("without settings in the repository, the survey's are used", () => {
  const { settings } = wantedFiles(record, "html_chunking: {level: 1, section_list: all}\n", site, {});
  assert.deepEqual(settings, { chunking: 1, sectionList: "all", numbering: "book", sectionNumbers: "pretext" });
});

test("a new repository is seeded with a template record that matches its files", () => {
  const files = seedFiles(record, null, site);
  const m = parseManifest(files[MANIFEST]);
  assert.deepEqual(Object.keys(m.files).sort(), [...MANAGED_FILES].sort());
  for (const f of MANAGED_FILES) assert.equal(m.files[f], blobSha(files[f]), f);
  // A just-seeded repository is up to date.
  const blobs = Object.fromEntries(Object.entries(files).map(([f, t]) => [f, blobSha(t)]));
  const { files: want } = wantedFiles(record, null, site, files);
  assert.ok(planSync(want, blobs, m).every((p) => p.status === "current"));
});

test("the pull request says what changes and how it gets merged", () => {
  const body = prBody({ site, version: "0123456789abcdef", manifest: null,
    plan: [{ file: "xsl/porism-html.xsl", status: "updated" }, { file: ".gitignore", status: "current" }],
    settings: { chunking: 1, sectionList: "titled", numbering: "book", sectionNumbers: "pretext" } });
  assert.match(body, /`xsl\/porism-html\.xsl` \| updated/);
  assert.doesNotMatch(body, /\.gitignore/);
  assert.match(body, /first sync/);
  assert.match(body, /merges this itself once it has checked/);
  assert.match(body, /commit\/0123456789abcdef\)/);
});

test("the template version changes only with the template's own files", async () => {
  const { templateHash } = await import("../scripts/template.mjs");
  assert.match(templateHash(), /^[0-9a-f]{12}$/);
  assert.equal(templateHash(), templateHash());
  const m = parseManifest(manifestText(site.repo, "abc", { a: "a\n" }, "0123456789ab"));
  assert.equal(m.template, "0123456789ab");
});

test("sync merges are recognised, squashed or merged", async () => {
  const { isSyncCommit, runsState } = await import("../scripts/template-sync.mjs");
  assert.ok(isSyncCommit("Update template files from the catalog (#4)"));
  assert.ok(isSyncCommit("Merge pull request #3 from Porism-library/template-sync\n\nUpdate template files"));
  assert.ok(!isSyncCommit("Merge pull request #9 from Porism-library/entry/ch2"));
  assert.equal(runsState([]), "pending");
  assert.equal(runsState([{ status: "completed", conclusion: "success" }, { status: "in_progress" }]), "pending");
  assert.equal(runsState([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "skipped" }]), "passed");
  assert.equal(runsState([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }]), "failed");
});

test("a template version goes to the canary first, then everywhere once proven", async () => {
  const { stagePlan } = await import("../scripts/template-sync.mjs");
  const b = (id, evidence, pr) => ({ id, evidence, pr });
  // Nothing proven yet: only the canary is merged.
  assert.deepEqual(stagePlan([b("a", null, "ok"), b("hardy", null, "ok"), b("z", null, "ok")], "hardy").merge, ["hardy"]);
  // The canary is still being checked: wait for it rather than pick another.
  assert.deepEqual(stagePlan([b("a", null, "ok"), b("hardy", null, "wait")], "hardy").merge, []);
  // The canary needs no change (or is left for a person): the first ready book stands in.
  assert.deepEqual(stagePlan([b("z", null, "ok"), b("a", null, "ok"), b("hardy", null, "left")], "hardy").merge, ["a"]);
  assert.deepEqual(stagePlan([b("z", null, "ok"), b("a", null, "ok")], "hardy").merge, ["a"]);
  // The canary's build is running: nothing more.
  assert.deepEqual(stagePlan([b("hardy", "pending", null), b("a", null, "ok")], "hardy").merge, []);
  // Proven: every verified pull request, and only those.
  assert.deepEqual(stagePlan([b("hardy", "proven", null), b("a", null, "ok"), b("c", null, "left"), b("d", null, "wait")], "hardy").merge, ["a"]);
  // A failed build stops everything, even with another book proven.
  const halt = stagePlan([b("hardy", "failed", null), b("w", "proven", null), b("a", null, "ok")], "hardy");
  assert.deepEqual(halt.merge, []);
  assert.deepEqual(halt.halt, ["hardy"]);
  assert.deepEqual(stagePlan([b("a", null, "left")], "hardy").merge, []);
});
