import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedFiles, bookRepoName, isOldReadme } from "../scripts/book-repos.mjs";
import { buildQueue } from "../scripts/lib.mjs";

const record = {
  id: "hardy-orders-infinity-1910", title: "Orders of Infinity", authors: ["G. H. Hardy"], published: { year: 1910 },
  scans: [{ provider: "internet-archive", provider_id: "cu31924001523426", sha256: "ab" }],
};
const site = { name: "Porism", repo: "porism-library/porism-catalog", url: "https://porism-library.org", books_url: "https://porism-library.org", book_org: "porism-library" };

test("a book repository is named after its record and seeded with where it came from", () => {
  assert.equal(bookRepoName(record), "hardy-orders-infinity-1910");
  const files = seedFiles(record, "pdf_pages: 84\n", site);
  for (const f of [".gitignore", "README.md", "porism.yml", "survey.yml", "project.ptx", "source/main.ptx", "publication/publication.ptx"]) {
    assert.ok(f in files, f);
  }
  assert.match(files["porism.yml"], /book_id: hardy-orders-infinity-1910/);
  assert.match(files["README.md"], /archive\.org\/details\/cu31924001523426/);
  assert.match(files["README.md"], /\[any page\]\(https:\/\/porism-library\.org\/hardy-orders-infinity-1910\/\)/);
});

test("only a README nobody has touched since it was seeded is replaced", () => {
  const old = (by) => `# Orders of Infinity\n\n${by}A PreTeXt edition being made by [Porism](https://github.com/porism-library/porism-catalog). The catalog record is\n` +
    "[books/hardy-orders-infinity-1910.yml](https://github.com/x/y); the scan is [cu31924001523426](https://archive.org/details/cu31924001523426).\n\n" +
    "Work arrives as pull requests from volunteers' workers, one entry (chapter or article) at a time.\nThe catalog record says which entries are done and what review each has had.\n";
  assert.ok(isOldReadme(old("G. H. Hardy, 1910\n\n")));
  assert.ok(isOldReadme(old("")));
  assert.ok(!isOldReadme(old("") + "\nSee also our errata.\n"));
  assert.ok(!isOldReadme(seedFiles(record, null, site)["README.md"]));
});

test("a book repository made from a HathiTrust scan links to HathiTrust", () => {
  const files = seedFiles({ ...record, scans: [{ provider: "hathitrust", provider_id: "uc1.b123" }] }, null, site);
  assert.match(files["README.md"], /\(https:\/\/babel\.hathitrust\.org\/cgi\/pt\?id=uc1\.b123\)/);
});

test("entry jobs name the book repository", () => {
  const book = { ...record, type: "book", language: "en", rights: { basis: "us-public-domain-by-age" }, priority: 0,
    status: "in-progress", survey: { done: true }, editions: [],
    contents: [{ id: "ch1", kind: "chapter", title: "I", status: "wanted" }] };
  const [job] = buildQueue([book], { bookOrg: "porism-library" });
  assert.equal(job.repo, "porism-library/hardy-orders-infinity-1910");
  // Parts and front matter PreTeXt makes have no file to transcribe, so no job.
  const withParts = { ...book, contents: [{ id: "part1", kind: "part", title: "P", status: "wanted" },
    { id: "toc", kind: "front-matter", title: "Contents", status: "wanted" }, ...book.contents] };
  assert.deepEqual(buildQueue([withParts], { bookOrg: "porism-library" }).map((j) => j.job_id), ["hardy-orders-infinity-1910/ch1"]);
});

test("seeded titles use PreTeXt dashes", async () => {
  const { inline } = await import("../scripts/book-skeleton.mjs");
  assert.equal(inline("Axiome I\u2014V, pp. 1\u20133"), "Axiome I<mdash/>V, pp. 1<ndash/>3");
});

test("seeded titles have no curly marks, and titles seeded with them are still placeholders", async () => {
  const { inline, placeholder, placeholders } = await import("../scripts/book-skeleton.mjs");
  assert.equal(inline("\u201EZum Teilerproblem\u201C, und \u201EZum Kreisproblem\u201C, S. 717\u2013736"),
    "<q>Zum Teilerproblem</q>, und <q>Zum Kreisproblem</q>, S. 717<ndash/>736");
  assert.equal(inline("Gau\u00DF\u2019 Werke, Grassmann\u2019s \u2018Algebra\u2019, \u201CX\u201D"),
    "Gau\u00DF' Werke, Grassmann's <sq>Algebra</sq>, <q>X</q>");
  const entry = { id: "a", title: "Gau\u00DF\u2019 Werke", authors: ["F. Klein"], pages: "1" };
  const now = placeholder(entry, "chapter");
  assert.ok(placeholders(entry, "chapter").includes(now));
  assert.ok(placeholders(entry, "chapter").includes(now.replace("Gau\u00DF' Werke", "Gau\u00DF\u2019 Werke")));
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
  const files = seedFiles({ id: "x", title: "X", scans: [] }, survey, { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" });
  const md = files["transcription/conventions.md"];
  assert.ok(md.includes("**a / α**: a has the longer, more italic tail") && md.includes("(see PDF 56)"));
  assert.ok(md.includes("Not settled"));
  assert.ok(!seedFiles({ id: "x", title: "X", scans: [] }, "contents: []", { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" })["transcription/conventions.md"]);
});

test("the survey's html_chunking sets the web pages' chunking level", () => {
  const rec = { id: "b", title: "T", published: { year: 1900 }, scans: [], contents: [{ id: "ch1", kind: "chapter", title: "One" }] };
  const site = { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" };
  const pub = (survey) => seedFiles(rec, survey, site)["publication/publication.ptx"];
  assert.match(pub(null), /<chunking level="2"\/>/);
  assert.match(pub("html_chunking: {level: 1, reason: short}\n"), /<chunking level="1"\/>/);
  assert.match(pub("html_chunking: {level: 2, reason: long}\n"), /<chunking level="2"\/>/);
});

test("in a book with parts every chunking and numbering level is one higher", () => {
  const rec = { id: "b", title: "T", published: { year: 1900 }, scans: [],
    contents: [{ id: "part1", kind: "part", title: "First" }, { id: "ch1", kind: "chapter", title: "One" }] };
  const site = { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" };
  const pub = (survey) => seedFiles(rec, survey, site)["publication/publication.ptx"];
  const one = pub("html_chunking: {level: 1, reason: short}\n");
  for (const re of [/<chunking level="2"\/>/, /<divisions level="3"\/>/, /<blocks level="2"\/>/, /<equations level="2"\/>/, /<figures level="2" distinct="yes"\/>/])
    assert.match(one, re);
  assert.match(pub("html_chunking: {level: 2, reason: long}\n"), /<chunking level="3"\/>/);
});

test("the survey's section_numbers: printed shows the printed article numbers", () => {
  const rec = { id: "b", title: "T", published: { year: 1900 }, scans: [], contents: [{ id: "ch1", kind: "chapter", title: "One" }] };
  const site = { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" };
  const project = (survey) => seedFiles(rec, survey, site)["project.ptx"];
  assert.equal((project("html_chunking: {level: 1, section_numbers: printed, reason: r}\n").match(/porism\.section-number="printed"/g) || []).length, 2);
  assert.ok(!project("html_chunking: {level: 1, reason: r}\n").includes("section-number"));
});

test("the survey's section_list sets the list of sections under chapter headings", () => {
  const rec = { id: "b", title: "T", published: { year: 1900 }, scans: [], contents: [{ id: "ch1", kind: "chapter", title: "One" }] };
  const site = { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" };
  const files = (survey) => seedFiles(rec, survey, site);
  const toc = (survey) => files(survey)["project.ptx"].match(/porism\.chapter-toc="(\w+)"/)[1];
  assert.equal(toc("html_chunking: {level: 1, reason: short}\n"), "titled");
  assert.equal(toc("html_chunking: {level: 1, section_list: all, reason: short}\n"), "all");
  assert.equal(toc("html_chunking: {level: 1, section_list: no, reason: short}\n"), "no");
  assert.equal(toc("html_chunking: {level: 2, section_list: all, reason: long}\n"), "no");
  assert.ok(files(null)["xsl/porism-html.xsl"].includes("porism.chapter-toc"));
});

test("a journal volume is numbered as printed, a book by PreTeXt's chapters", () => {
  const site = { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" };
  const rec = (type) => ({ id: "b", type, title: "T", published: { year: 1912 }, scans: [], contents: [{ id: "a1", kind: "article", title: "One" }] });
  const modes = (type) => [...seedFiles(rec(type), null, site)["project.ptx"].matchAll(/porism\.numbering="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(modes("journal-volume"), ["article", "article"]);
  assert.deepEqual(modes("book"), ["book", "book"]);
  const files = seedFiles(rec("book"), null, site);
  assert.ok(files["xsl/porism-html.xsl"].includes('mode="structure-number"'));
  assert.ok(files["xsl/porism-latex.xsl"].includes("porismlabel"));
  // an article is not a chapter: no "Chapter N" in a journal volume's headings or running heads
  assert.ok(files["xsl/porism-html.xsl"].includes('match="chapter" mode="heading-content"'));
  assert.ok(files["xsl/porism-latex.xsl"].includes("\\sethead{\\pagefont\\scshape\\chaptertitle}"));
});

test("a PDF gets fallback fonts, and says so when a character is still missing", () => {
  const files = seedFiles({ id: "b", type: "book", title: "T", scans: [], contents: [] }, null, { repo: "o/c", name: "P", url: "https://p.org", book_org: "o" });
  const xsl = files["xsl/porism-latex.xsl"];
  const late = xsl.slice(xsl.indexOf('name="latex.preamble.late"'));
  // for every book, so before the lines that only journal volumes get
  assert.ok(late.indexOf("\\porism@range{\"370}") > 0 && late.indexOf("\\porism@range{\"370}") < late.indexOf("<xsl:if"));
  // a character the book draws itself, with \newunicodechar, is left alone
  assert.ok(late.includes("\\ifnum\\catcode#1=13 \\else"));
  // \cdots in a title would otherwise stop LaTeX when it writes the bookmark
  assert.match(late.slice(0, late.indexOf("<xsl:if")), /pdfstringdefDisableCommands\{[^\n]*\\let\\cdots/);
  // both workflows that build the PDF install the fonts it falls back to
  for (const [font, pkg] of [["CMU Serif", "fonts-cmu"], ["STIX Two Text", "fonts-stix"], ["STIX Two Math", "fonts-stix"], ["FreeSerif", "fonts-freefont-otf"]]) {
    assert.ok(late.includes(`\\IfFontExistsTF{${font}}`));
    // Ubuntu has renamed a font before: the build must say so if the name no longer matches
    assert.ok(files[".github/workflows/pages.yml"].includes(`"${font}"`), font);
    for (const w of ["pages", "release"]) assert.ok(files[`.github/workflows/${w}.yml`].includes(pkg), `${w} ${pkg}`);
  }
  assert.ok(files[".github/workflows/pages.yml"].includes("Missing character: There is no"));
});

test("a book starts with its checks and builds, filled in for that book", async () => {
  const { skeleton, PRETEXT_VERSION } = await import("../scripts/book-skeleton.mjs");
  const files = skeleton({ id: "hardy-orders-infinity-1910", title: "X", contents: [] });
  assert.ok(files[".github/workflows/pages.yml"].includes("hardy-orders-infinity-1910.pdf"));
  assert.ok(files[".github/workflows/check.yml"].includes(`pretext==${PRETEXT_VERSION}`));
  assert.ok(/^on:\n  pull_request:/m.test(files[".github/workflows/check.yml"]));
  assert.ok(files[".github/workflows/check.yml"].includes("prefig init"));
  // the build only warns about schema errors, so the check validates first
  assert.match(files[".github/workflows/check.yml"], /pretext validate web[\s\S]*pretext build web/);
  assert.match(files[".github/workflows/check.yml"], /\n  pdf:\n[\s\S]*pretext build print/);
  for (const f of Object.keys(files).filter((f) => f.startsWith(".github/"))) assert.ok(!/__(PRETEXT_VERSION|PREFIG_VERSION|BOOK_ID)__/.test(files[f]), f);
});

test("the pinned PreTeXt names a release, its commit and a PreFigure release", async () => {
  const fs = await import("node:fs");
  const pin = JSON.parse(fs.readFileSync("pretext-version.json", "utf8"));
  // the worker reads this file: these three names and forms are the agreement with it
  assert.match(pin.pretext, /^\d+\.\d+\.\d+$/);
  assert.match(pin.core, /^[0-9a-f]{40}$/);
  assert.match(pin.prefig, /^\d+\.\d+\.\d+$/);
});

test("the server-side check holds an entry pull request to its own files and ids", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "book-"));
  const write = (root, rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const main = (macros) => `<pretext xmlns:xi="http://www.w3.org/2001/XInclude"><docinfo><macros>\n${macros}\n</macros></docinfo><book><xi:include href="entries/ch1.ptx"/></book></pretext>`;
  for (const side of ["base", "good", "bad"]) {
    write(path.join(dir, side), "source/main.ptx", main("\\newcommand{\\a}{a}"));
    write(path.join(dir, side), "source/entries/ch1.ptx", '<chapter xml:id="ch1"><title>T</title><p>Not yet transcribed</p></chapter>');
    write(path.join(dir, side), "source/entries/ch2.ptx", '<chapter xml:id="ch2"><title>T</title></chapter>');
    write(path.join(dir, side), "source/entries/index.ptx", '<appendix xml:id="book-index"><title>Index</title></appendix>');
  }
  write(path.join(dir, "good"), "source/entries/ch1.ptx", '<chapter xml:id="ch1"><title>T</title><p xml:id="ch1-p">x</p></chapter>');
  write(path.join(dir, "good"), "source/main.ptx", main("\\newcommand{\\a}{a}\n\\newcommand{\\b}{b}"));
  write(path.join(dir, "bad"), "source/entries/ch1.ptx", '<chapter xml:id="ch1"><title>T</title><p xml:id="p">x</p><interactive/></chapter>');
  write(path.join(dir, "bad"), "source/entries/ch2.ptx", '<chapter xml:id="ch2"><title>Changed</title></chapter>');
  write(path.join(dir, "bad"), "source/main.ptx", main("\\newcommand{\\a}{a}\n\\newcommand{\\a}{b}"));
  write(path.join(dir, "bad"), ".github/workflows/check.yml", "on: push");
  const script = new URL("../scripts/book-template/.github/scripts/check_pr.py", import.meta.url).pathname;
  const run = (head) => spawnSync("python3", [script, "--base", path.join(dir, "base"), "--head", path.join(dir, head), "--branch", "entry/ch1"], { encoding: "utf8" });
  const good = run("good");
  assert.equal(good.status, 0, good.stdout);
  const bad = run("bad");
  assert.equal(bad.status, 1);
  for (const want of ["source/entries/ch2.ptx: an entry pull request", ".github/workflows/check.yml: an entry pull request",
    'do not begin with "ch1-"', "<interactive> is not allowed", "defined twice"]) assert.ok(bad.stdout.includes(want), want + "\n" + bad.stdout);
});

test("every web page links to the book's report form, and a fix branch is held to its entry", async () => {
  const { skeleton, reportFormUrl } = await import("../scripts/book-skeleton.mjs");
  const rec = { id: "some-book-1900", title: "X", contents: [] };
  const files = skeleton(rec, { reportUrl: reportFormUrl("porism-library", rec) });
  assert.ok(files["publication/publication.ptx"].includes('<feedback href="https://github.com/porism-library/some-book-1900/issues/new?template=report.yml">'));
  assert.ok(files["project.ptx"].includes('xsl="porism-html.xsl"'));
  assert.ok(files["xsl/porism-html.xsl"].includes('mode="feedback-button"'));
  assert.ok(files[".github/ISSUE_TEMPLATE/report.yml"].includes("id: entry"));
  assert.ok(!skeleton(rec)["publication/publication.ptx"].includes("<feedback"));
  const check = files[".github/scripts/check_pr.py"];
  assert.ok(check.includes("(?:entry|fix)/"));
});

test("a journal volume's site opens at its list of articles, a book's at its front matter", async () => {
  const { skeleton } = await import("../scripts/book-skeleton.mjs");
  const files = (type) => skeleton({ id: "some-volume-1900", type, title: "X", contents: [] }, { chunking: 1 });
  const volume = files("journal-volume");
  assert.ok(volume["publication/publication.ptx"].includes('<index-page ref="book-some-volume-1900"/>'));
  assert.ok(volume["source/main.ptx"].includes('<book xml:id="book-some-volume-1900">'));
  assert.ok(!files("book")["publication/publication.ptx"].includes("<index-page"));
});

test("an article's placeholder names its authors, and the contents page shows a chapter's authors", async () => {
  const { placeholder, skeleton } = await import("../scripts/book-skeleton.mjs");
  const text = placeholder({ id: "a-1900", title: "A", authors: ["O. Veblen", "J. W. Alexander, II"] }, "chapter");
  assert.ok(text.includes("<title>A</title>\n    <author>O. Veblen</author>\n    <author>J. W. Alexander, II</author>\n    <p>"));
  assert.ok(!placeholder({ id: "b", title: "B" }, "chapter").includes("<author>"));
  assert.ok(skeleton({ id: "x", title: "X", contents: [] })["xsl/porism-html.xsl"].includes('match="chapter[author]" mode="summary-nav"'));
});

test("check_pr.py lets a figures pull request change only the figures", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "book-"));
  const write = (root, rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const main = `<pretext xmlns:xi="http://www.w3.org/2001/XInclude"><docinfo><macros></macros></docinfo><book><xi:include href="entries/ch1.ptx"/></book></pretext>`;
  const crop = '<figure xml:id="ch1-figure-1"><caption/><image source="ch1-figure-1" width="35%"><description><p>Two curves.</p></description></image></figure>';
  const redrawn = '<figure xml:id="ch1-figure-1"><caption/><image width="35%"><!-- Redrawn in PreFigure from the scan\'s crop, assets/ch1-figure-1.pdf, which stays beside it. --><description><p>Two curves.</p></description><prefigure xmlns="https://prefigure.org" label="ch1-figure-1-diagram"><diagram dimensions="(10,10)"><coordinates bbox="(0,0,10,10)"><line endpoints="((0,0),(10,10))"/></coordinates></diagram></prefigure></image></figure>';
  const entry = (fig, words = "Text.") => `<chapter xml:id="ch1"><title>T</title><p>${words}</p>${fig}</chapter>`;
  for (const side of ["base", "good", "bad"]) {
    write(path.join(dir, side), "source/main.ptx", main);
    write(path.join(dir, side), "source/entries/ch1.ptx", entry(crop));
    write(path.join(dir, side), "assets/ch1-figure-1.pdf", "%PDF");
  }
  write(path.join(dir, "good"), "source/entries/ch1.ptx", entry(redrawn));
  write(path.join(dir, "good"), "figures.yml", "count: 1\n");
  write(path.join(dir, "good"), "transcription/figures/ch1-figure-1/compare.png", "png");
  write(path.join(dir, "bad"), "source/entries/ch1.ptx", entry(redrawn.replace("assets/ch1-figure-1.pdf", "assets/gone.pdf"), "Text changed."));
  write(path.join(dir, "bad"), "source/main.ptx", main.replace("<macros>", "<macros>\\newcommand{\\b}{b}"));
  const script = new URL("../scripts/book-template/.github/scripts/check_pr.py", import.meta.url).pathname;
  const run = (head, branch) => spawnSync("python3", [script, "--base", path.join(dir, "base"), "--head", path.join(dir, head), "--branch", branch], { encoding: "utf8" });
  const good = run("good", "figures/redraw");
  assert.equal(good.status, 0, good.stdout);
  assert.equal(run("good", "figures/ch1").status, 0);
  const bad = run("bad", "figures/redraw");
  assert.equal(bad.status, 1);
  for (const want of ["source/main.ptx: a figures pull request", "only inside its <image> elements", "assets/gone.pdf of a redrawn figure is missing"]) {
    assert.ok(bad.stdout.includes(want), want + "\n" + bad.stdout);
  }
  const other = run("good", "figures/ch2");          // a report job for ch2 may not touch ch1
  assert.equal(other.status, 1);
  assert.ok(other.stdout.includes("source/entries/ch1.ptx: a figures pull request"), other.stdout);
});

test("an entry id PreTeXt reserves gets another root xml:id", async () => {
  const { xmlId, placeholder } = await import("../scripts/book-skeleton.mjs");
  assert.equal(xmlId("index"), "book-index");
  assert.equal(xmlId("ch1"), "ch1");
  assert.match(placeholder({ id: "index", title: "Index" }, "appendix"), /<appendix xml:id="book-index"/);
});

test("a book repository's main is protected like the catalog's, and the App may still seed it", async () => {
  const { bookRuleset } = await import("../scripts/book-repos.mjs");
  const catalog = { name: "Protect main", current_user_can_bypass: "always",
    rules: [{ type: "deletion" }, { type: "non_fast_forward" }, { type: "pull_request", parameters: { required_approving_review_count: 0 } }],
    bypass_actors: [{ actor_id: 111091410, actor_type: "User", bypass_mode: "always" }] };
  const r = bookRuleset(catalog, 42);
  assert.deepEqual(r.rules, catalog.rules);
  assert.deepEqual(r.conditions.ref_name.include, ["~DEFAULT_BRANCH"]);
  assert.deepEqual(r.bypass_actors.map((b) => b.actor_type), ["User", "Integration"]);
  assert.equal(bookRuleset(catalog, 42).bypass_actors.length, 2);
  // Without the catalog's ruleset to copy, the same three rules.
  assert.deepEqual(bookRuleset(null, null).rules.map((x) => x.type), ["deletion", "non_fast_forward", "pull_request"]);
});

test("every book has a colophon, made from its record", async () => {
  const { skeleton, siteLinks } = await import("../scripts/book-skeleton.mjs");
  const site = { url: "https://porism-library.github.io/porism-catalog", book_org: "porism-library" };
  const rec = { id: "some-book-1900", type: "book", title: "Curves & Surfaces", edition: "2nd ed.", authors: ["A. One", "B. Two"],
    published: { year: 1900, place: "London", publisher: "Macmillan & Co." }, rights: { basis: "us-public-domain-by-age" },
    scans: [{ provider: "internet-archive", provider_id: "curves00one" }], contents: [] };
  const files = skeleton(rec, siteLinks(site, rec));
  const main = files["source/main.ptx"], info = files["source/bibinfo.ptx"];
  assert.ok(main.indexOf('<xi:include href="bibinfo.ptx"/>') < main.indexOf("<colophon-items/>"));
  assert.ok(!main.includes("<bibinfo>"));
  assert.ok(info.includes("<author><personname>A. One</personname></author>"));
  assert.ok(info.includes("A. One and B. Two. <pubtitle>Curves &amp; Surfaces</pubtitle>. 2nd ed. London: Macmillan &amp; Co., 1900."));
  assert.ok(info.includes("https://archive.org/details/curves00one"));
  assert.ok(info.includes("/porism-catalog/books/some-book-1900/"));
  assert.match(info, /published in 1900\. We believe that it is in the public domain in the United States/);
  assert.ok(info.includes("publicdomain/zero/1.0/"));
  assert.ok(!info.includes("<copyright>"));
  // An openly licensed original is never called public domain by age.
  const open = skeleton({ ...rec, rights: { basis: "cc-by-sa" } }, siteLinks(site, rec))["source/bibinfo.ptx"];
  assert.ok(open.includes("licenses/by-sa/4.0/"));
  assert.ok(!open.includes("has expired") && !open.includes("CC0"));
});

test("the colophon has wording for every rights basis, and refuses one it does not know", async () => {
  const { bibinfo } = await import("../scripts/book-skeleton.mjs");
  const schema = JSON.parse(fs.readFileSync(new URL("../schema/book.schema.json", import.meta.url), "utf8"));
  const text = (basis) => bibinfo({ id: "x", title: "X", published: { year: 1940 }, rights: { basis } });
  for (const basis of schema.properties.rights.properties.basis.enum) assert.ok(text(basis).includes("<role>Copyright</role>"), basis);
  assert.match(text("us-not-renewed"), /we found no renewal of its copyright/);
  assert.doesNotMatch(text("us-not-renewed"), /has expired/);
  assert.throws(() => text("us-no-notice"), /no wording for the rights basis/);
});

test("an unnumbered Introduction before Chapter I is Chapter 0, so printed chapter numbers hold", async () => {
  const { firstChapter, skeleton } = await import("../scripts/book-skeleton.mjs");
  const ch = (id, number) => ({ id, kind: "chapter", title: id, status: "wanted", ...(number ? { number } : {}) });
  const book = (contents, type = "book") => ({ id: "some-book-1900", type, title: "X", authors: ["A"], published: { year: 1900 }, language: "en", rights: { basis: "us-public-domain-by-age" }, contents });
  const preface = { id: "preface", kind: "front-matter", title: "Preface", status: "wanted" };
  assert.equal(firstChapter(book([preface, ch("introduction"), ch("ch1", "I"), ch("ch2", "II")])), 0);
  assert.equal(firstChapter(book([ch("ch1", "I"), ch("ch2", "II")])), 1);
  assert.equal(firstChapter(book([ch("a"), ch("b"), ch("c")])), 1, "a book that numbers no chapter");
  assert.equal(firstChapter(book([ch("introduction"), { id: "part1", kind: "part", title: "Part I", status: "wanted" }, ch("ch1", "I")])), 1, "a book with parts");
  assert.equal(firstChapter(book([ch("a"), ch("b", "1")], "journal-volume")), 1);
  assert.equal(firstChapter(book([])), 1);
  const pub = (contents) => skeleton(book(contents))["publication/publication.ptx"];
  assert.match(pub([ch("introduction"), ch("ch1", "I")]), /<divisions level="2" chapter-start="0"\/>/);
  assert.match(pub([ch("ch1", "I")]), /<divisions level="2"\/>/);
});

test("a front-matter Introduction is a preface with that title: PreTeXt has no introduction there", async () => {
  const { entryElement, placeholder, placeholders } = await import("../scripts/book-skeleton.mjs");
  const e = { id: "introduction", kind: "front-matter", title: "Introduction", pages: "iii-v", status: "wanted" };
  assert.equal(entryElement(e), "preface");
  assert.match(placeholder(e, "preface"), /<preface xml:id="introduction"[^>]*>\n    <title>Introduction<\/title>/);
  assert.ok(placeholders(e, "preface").includes(placeholder(e, "introduction")), "books seeded earlier still count as untranscribed");
  assert.equal(placeholders({ ...e, title: "Preface" }, "preface").some((t) => t.includes("<introduction")), false);
});
