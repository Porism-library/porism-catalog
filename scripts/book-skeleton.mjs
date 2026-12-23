// The PreTeXt skeleton a book repository starts with: a book whose every entry (chapter,
// article, appendix, preface) is its own file, source/entries/<entry id>.ptx, holding a
// placeholder until a worker transcribes it.  One file per entry lets entry pull requests
// land in any order without touching each other.  The layout is pdf-to-pretext's
// (references/project-layout.md), with a book in place of an article.

import fs from "node:fs";

// PreTeXt's LaTeX with Porism's house style (small-caps running heads), named by the print target.
const LATEX_XSL = fs.readFileSync(new URL("./book-skeleton-latex.xsl", import.meta.url), "utf8");
// PreTeXt's HTML with Porism's additions (chapter section lists, the per-page "Report a problem" link), named by the web target.
const HTML_XSL = fs.readFileSync(new URL("./book-skeleton-html.xsl", import.meta.url), "utf8");

// The PreTeXt CLI release every book builds with, in its checks and on Pages.
export const PRETEXT_VERSION = "2.59.0";
// Workflows and the server-side check a book repository starts with (scripts/book-template/).
const TEMPLATE = new URL("./book-template/", import.meta.url);
export const TEMPLATE_FILES = [".github/workflows/check.yml", ".github/workflows/pages.yml",
  ".github/workflows/release.yml", ".github/scripts/check_pr.py", ".github/ISSUE_TEMPLATE/report.yml"];
export function templateFiles(record) {
  const out = {};
  for (const f of TEMPLATE_FILES) {
    out[f] = fs.readFileSync(new URL(f, TEMPLATE), "utf8")
      .replaceAll("__PRETEXT_VERSION__", PRETEXT_VERSION).replaceAll("__BOOK_ID__", record.id);
  }
  return out;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// A title as PreTeXt markup: quotation marks become <q> (double) and <sq> (single), which
// PreTeXt typesets as proper opening and closing marks in every output.
export function inline(s) {
  return esc(s)
    .replace(/["\u201C]([^"\u201C\u201D]+)["\u201D]/g, "<q>$1</q>")
    .replace(/(^|[\s(])['\u2018]([^'\u2018\u2019]+)['\u2019](?=$|[\s),.;:!?])/g, "$1<sq>$2</sq>")
    // PreTeXt's checks warn on Unicode dashes in text ("Axiome I\u2014V"), failing a book's validation.
    .replace(/\u2014/g, "<mdash/>")
    .replace(/\u2013/g, "<ndash/>");
}
const LANG = { en: "en-GB", de: "de-DE", fr: "fr-FR", la: "la", it: "it-IT", es: "es-ES" };

// Front matter that PreTeXt makes itself, so no file is written for it.
const GENERATED = /^(table of )?contents$|^index$|^list of (figures|tables)$/i;

export function entryElement(entry) {
  if (entry.kind === "chapter" || entry.kind === "article") return "chapter";
  if (entry.kind === "appendix") return "appendix";
  if (entry.kind === "part") return "part";
  if (entry.kind === "front-matter") {
    if (GENERATED.test(entry.title.trim())) return null;
    if (/^introduction$/i.test(entry.title.trim())) return "introduction";
    if (/acknowledg/i.test(entry.title)) return "acknowledgement";
    if (/^(foreword)$/i.test(entry.title.trim())) return "foreword";
    return "preface";
  }
  return null;
}

// Entry ids PreTeXt will not take as an xml:id: "index" clashes with the HTML build's own
// index.html. The worker (theon/jobs/entry.py RESERVED_XML_IDS) uses the same map.
export const RESERVED_XML_IDS = { index: "book-index" };
export const xmlId = (id) => RESERVED_XML_IDS[id] || id;

export function placeholder(entry, element) {
  const pages = entry.pages ? ` (printed pages ${esc(entry.pages)})` : "";
  const number = entry.number ? `<!-- Original: ${esc(entry.number)}. ${esc(entry.title)} -->\n` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
${number}<${element} xml:id="${xmlId(entry.id)}" xmlns:xi="http://www.w3.org/2001/XInclude">
    <title>${inline(entry.title)}</title>
    <p>
        Not yet transcribed${pages}.
    </p>
</${element}>
`;
}

// The book repository's "Report a problem" form, which every web page links to.
export function reportFormUrl(org, record) {
  return `https://github.com/${org}/${record.id}/issues/new?template=report.yml`;
}

// chunking: PreTeXt's HTML chunking level, chosen per book by the survey (html_chunking) so web
// pages are a sensible length: 1 = one page per chapter or article, 2 = one page per section.
// sectionList: with one page per chapter, a linked list of its sections under the chapter heading
// in chapters with titled sections ("titled"), in all chapters ("all") or none ("no").
// reportUrl: the book repository's issue form (reportFormUrl); every web page links to it.
//
// PreTeXt counts a part as a level of its own, for chunking and for every numbering level, so in
// a book with parts a chapter is level 2 and a section level 3.  levelsFor shifts every level by
// one there, so "one page per chapter" and chapter-prefixed numbers mean the same in both.
export function levelsFor(chunking, hasParts) {
  const o = hasParts ? 1 : 0;
  return { chunking: (chunking === 1 ? 1 : 2) + o, divisions: 2 + o, blocks: 1 + o, equations: 1 + o, figures: 1 + o };
}

export function hasParts(record) {
  return (record.contents || []).some((e) => entryElement(e) === "part");
}

// A journal volume's web stylesheet: porism-html.xsl, with each article's authors under its title
// on the contents page.  The names are the catalog record's, so an article shows its authors
// before it is transcribed.  It is a file of its own so that only journal volumes carry it.
export function volumeXsl(record) {
  const names = (record.contents || []).filter((e) => entryElement(e) === "chapter" && e.authors?.length)
    .map((e) => `            <xsl:when test="@xml:id = '${xmlId(e.id)}'">${esc(e.authors.join(", "))}</xsl:when>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Porism house style for the web edition of a journal volume: everything in    -->
<!-- porism-html.xsl, and the authors of each article on the contents page.       -->
<!-- Made from the catalog record (books/${record.id}.yml); do not edit by hand. -->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

<xsl:import href="./porism-html.xsl"/>

<xsl:template match="chapter" mode="summary-nav">
    <xsl:variable name="url">
        <xsl:apply-templates select="." mode="url"/>
    </xsl:variable>
    <xsl:variable name="authors">
        <xsl:choose>
${names.join("\n")}
            <xsl:when test="false()"/>
        </xsl:choose>
    </xsl:variable>
    <li>
        <a href="{$url}" class="internal">
            <span class="title">
                <xsl:apply-templates select="." mode="title-short"/>
            </span>
            <xsl:if test="not($authors = '')">
                <xsl:text> </xsl:text>
                <span class="porism-authors" style="display: block; font-size: 0.75em; line-height: 1.4;">
                    <xsl:value-of select="$authors"/>
                </span>
            </xsl:if>
        </a>
    </li>
</xsl:template>

</xsl:stylesheet>
`;
}

export function skeleton(record, { chunking = 2, sectionList = "titled", sectionNumbers = "pretext", reportUrl = null } = {}) {
  const files = {};
  const lv = levelsFor(chunking, hasParts(record));
  const front = [], body = [], back = [];
  let openPart = null;
  for (const e of record.contents || []) {
    const el = entryElement(e);
    if (!el) {
      front.push(`            <!-- ${esc(e.id)}: ${esc(e.title)}, made by PreTeXt -->`);
      continue;
    }
    const include = (indent) => `${indent}<!-- Original: ${esc([e.number, e.title].filter(Boolean).join(". "))}, printed pages ${esc(e.pages || "?")} -->\n${indent}<xi:include href="entries/${e.id}.ptx"/>`;
    if (el === "part") {
      if (openPart) body.push("        </part>");
      body.push(`        <!-- Original: ${esc([e.number, e.title].filter(Boolean).join(". "))} -->`,
        `        <part xml:id="${xmlId(e.id)}">`, `            <title>${inline(e.title)}</title>`);
      openPart = e.id;
      continue;
    }
    files[`source/entries/${e.id}.ptx`] = placeholder(e, el);
    if (["preface", "introduction", "acknowledgement", "foreword"].includes(el)) front.push(include("            "));
    else if (el === "appendix") back.push(include("            "));
    else body.push(include(openPart ? "            " : "        "));
  }
  if (openPart) body.push("        </part>");
  const authors = (record.authors || []).map((a) => `                <author><personname>${esc(a)}</personname></author>`).join("\n");
  const imprint = [record.published?.place, record.published?.publisher, record.published?.year].filter(Boolean).join(", ");
  files["source/main.ptx"] = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Transcribed from: ${esc([...(record.authors || []), record.title].join(", "))}${imprint ? `, ${esc(imprint)}` : ""}. -->
<!-- Catalog record: books/${record.id}.yml.  Scan: ${esc(record.scans?.[0]?.provider)} ${esc(record.scans?.[0]?.provider_id)}. -->
<!-- Each entry is its own file in entries/, written by one entry job; the working papers are in ../transcription. -->
<pretext xml:lang="${LANG[record.language] || record.language || "en-GB"}" xmlns:xi="http://www.w3.org/2001/XInclude">
    <docinfo>
        <directories external="../assets"/>
        <!-- Macros for the whole book, in forms MathJax accepts.  An entry job adds the -->
        <!-- ones its entry needs, one per line, and never changes or removes another's.  -->
        <macros>
        </macros>
    </docinfo>

    <book xml:id="book-${record.id}">
        <title>${inline(record.title)}</title>${record.subtitle ? `\n        <subtitle>${inline(record.subtitle)}</subtitle>` : ""}

        <frontmatter>
            <bibinfo>
${authors}
            </bibinfo>
            <titlepage>
                <titlepage-items/>
            </titlepage>
${front.join("\n")}
        </frontmatter>

${body.join("\n")}
${back.length ? `\n        <backmatter>\n${back.join("\n")}\n        </backmatter>` : ""}
    </book>
</pretext>
`;
  // PreTeXt opens a site at its front matter.  A journal volume has only a bare title page there,
  // so it opens at the root page instead, which PreTeXt makes a linked list of the articles.
  const html = [];
  if (record.type === "journal-volume") html.push(
    "        <!-- Open the site at the list of articles, not at the title page. -->",
    `        <index-page ref="book-${record.id}"/>`);
  if (reportUrl) html.push(
    "        <!-- A link at the foot of every page; xsl/porism-html.xsl adds the page and its entry to it. -->",
    `        <feedback href="${esc(reportUrl)}">Report a problem</feedback>`);
  files["publication/publication.ptx"] = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Publication file.  The numbering mimics the original's levels where PreTeXt allows it. -->
<publication>
    <source>
        <directories generated="../generated-assets"/>
    </source>
    <common>
        <!-- Web pages: one page per chapter (or article), or one page per section, chosen per book. -->
        <!-- PreTeXt counts parts as a level, so in a book with parts every level here is one higher. -->
        <chunking level="${lv.chunking}"/>
    </common>
    <numbering>
        <divisions level="${lv.divisions}"/>
        <blocks level="${lv.blocks}"/>
        <equations level="${lv.equations}"/>
        <figures level="${lv.figures}" distinct="yes"/>
        <footnotes level="0"/>
    </numbering>
${html.length ? `    <html>\n${html.join("\n")}\n    </html>\n` : ""}    <latex>
        <page>
            <!-- Count the running head inside the 9in text block, so it sits a full inch below the page edge. -->
            <geometry>includehead, top=1in, bottom=1in</geometry>
        </page>
    </latex>
</publication>
`;
  // A journal volume restarts its numbering in every article, as printed; a book keeps PreTeXt's
  // chapter-prefixed numbering (Zach, 2026-12-20).
  const numbering = ` porism.numbering="${record.type === "journal-volume" ? "article" : "book"}"`;
  // Printed article numbers (§ 29) in section headings, for books that number articles straight through.
  const sectionNumbering = sectionNumbers === "printed" ? ` porism.section-number="printed"` : "";
  files["project.ptx"] = `<?xml version="1.0" encoding="utf-8"?>
<!-- Project manifest for the PreTeXt-CLI: "pretext build web" and "pretext build print".  Version 2   -->
<!-- defaults: source/main.ptx, publication/publication.ptx, output in output/<target>.                -->
<project ptx-version="2">
    <targets>
        <target name="web" format="html" xsl="${record.type === "journal-volume" ? "porism-volume.xsl" : "porism-html.xsl"}">
            <!-- A linked list of sections under each chapter heading: no, titled or all (see xsl/porism-html.xsl). -->
            <stringparams porism.chapter-toc="${chunking === 1 && ["titled", "all"].includes(sectionList) ? sectionList : "no"}"${numbering}${sectionNumbering}/>
        </target>
        <target name="print" format="pdf" xsl="porism-latex.xsl">
            <!-- porism.numbering: "article" numbers each article of a journal volume as printed; "book" keeps PreTeXt's numbering (see the xsl files). -->
            <stringparams porism.numbering="${record.type === "journal-volume" ? "article" : "book"}"${sectionNumbering}/>
        </target>
    </targets>
</project>
`;
  files["xsl/porism-latex.xsl"] = LATEX_XSL;
  files["xsl/porism-html.xsl"] = HTML_XSL;
  if (record.type === "journal-volume") files["xsl/porism-volume.xsl"] = volumeXsl(record);
  // docinfo names ../assets, and PreTeXt refuses to build when it is missing; git keeps no empty folder.
  files["assets/README.md"] = "Figures cropped from the scan, named <entry id>-figure-<n>.pdf and .svg, and any other file the source names.\n";
  files[".gitignore"] = `# builds
output/
generated-assets/
.cache/
# The scan and its renderings stay on the worker's machine.  (Figure crops in assets/ are committed.)
/*.pdf
transcription/*.pdf
transcription/original.txt
transcription/library.txt
transcription/pages/
transcription/zoom/
transcription/crop-work/
transcription/original-ocr.tsv
`;
  Object.assign(files, templateFiles(record));
  return files;
}
