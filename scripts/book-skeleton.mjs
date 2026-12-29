// The PreTeXt skeleton a book repository starts with: a book whose every entry (chapter,
// article, appendix, preface) is its own file, source/entries/<entry id>.ptx, holding a
// placeholder until a worker transcribes it.  One file per entry lets entry pull requests
// land in any order without touching each other.  The layout is scan-to-pretext's
// (references/project-layout.md), with a book in place of an article.

import fs from "node:fs";
import { bookSite } from "./lib.mjs";
import { themeLines } from "./book-themes.mjs";

// PreTeXt's LaTeX with Porism's house style (small-caps running heads), named by the print target.
const LATEX_XSL = fs.readFileSync(new URL("./book-skeleton-latex.xsl", import.meta.url), "utf8");
// PreTeXt's HTML with Porism's additions (chapter section lists, the per-page "Report a problem" link), named by the web target.
const HTML_XSL = fs.readFileSync(new URL("./book-skeleton-html.xsl", import.meta.url), "utf8");

// The PreTeXt CLI and PreFigure releases every book builds with, in its checks and on Pages.  The
// worker reads the same file, so its checks use the same PreTeXt (README, "Upgrading PreTeXt").
export const { pretext: PRETEXT_VERSION, prefig: PREFIG_VERSION } =
  JSON.parse(fs.readFileSync(new URL("../pretext-version.json", import.meta.url), "utf8"));
// Workflows and the server-side check a book repository starts with (scripts/book-template/).
const TEMPLATE = new URL("./book-template/", import.meta.url);
export const TEMPLATE_FILES = [".github/workflows/check.yml", ".github/workflows/pages.yml",
  ".github/workflows/release.yml", ".github/scripts/check_pr.py", ".github/ISSUE_TEMPLATE/report.yml"];
export function templateFiles(record) {
  const out = {};
  for (const f of TEMPLATE_FILES) {
    out[f] = fs.readFileSync(new URL(f, TEMPLATE), "utf8")
      .replaceAll("__PRETEXT_VERSION__", PRETEXT_VERSION)
      .replaceAll("__PREFIG_VERSION__", PREFIG_VERSION).replaceAll("__BOOK_ID__", record.id);
  }
  return out;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// A title as PreTeXt markup: quotation marks become <q> (double) and <sq> (single), which
// PreTeXt typesets as proper opening and closing marks in every output.
export function inline(s) {
  // German marks first, then whatever curly apostrophes are left as the keyboard one: PreTeXt's
  // checks warn on both, and one seeded title fails the validation of every entry in the book.
  return seededInline(esc(s)
    .replace(/\u201E([^\u201C\u201D\u201E]+)[\u201C\u201D]/g, "<q>$1</q>")
    .replace(/\u201A([^\u2018\u2019\u201A]+)[\u2018\u2019](?=$|[\s),.;:!?])/g, "<sq>$1</sq>"))
    .replace(/\u2019/g, "'");
}
// Titles as they were seeded before 2026-12-26, without the two rules above.
function seededInline(escaped) {
  return escaped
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
    // An Introduction too: PreTeXt has no such division in a frontmatter, and stops the build.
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

// An article names its authors before it is transcribed, so the contents page can show them.
export function placeholder(entry, element, title = inline) {
  const authors = (entry.authors || []).map((a) => `    <author>${esc(a)}</author>\n`).join("");
  const pages = entry.pages ? ` (printed pages ${esc(entry.pages)})` : "";
  const number = entry.number ? `<!-- Original: ${esc(entry.number)}. ${esc(entry.title)} -->\n` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
${number}<${element} xml:id="${xmlId(entry.id)}" xmlns:xi="http://www.w3.org/2001/XInclude">
    <title>${title(entry.title)}</title>
${authors}    <p>
        Not yet transcribed${pages}.
    </p>
</${element}>
`;
}

// Every text the catalog has seeded an untranscribed entry with: repositories made before
// 2026-12-23 have placeholders without authors, and before 2026-12-26 with German quotation
// marks and curly apostrophes left in their titles.
export function placeholders(entry, element) {
  const old = (s) => seededInline(esc(s));
  // Before 2026-12-29 a front-matter Introduction was seeded as an <introduction>.
  const elements = element === "preface" && /^introduction$/i.test(entry.title.trim()) ? [element, "introduction"] : [element];
  return elements.flatMap((el) => [entry, { ...entry, authors: [] }].flatMap((e) => [placeholder(e, el), placeholder(e, el, old)]));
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

// PreTeXt numbers every chapter, so an unnumbered Introduction before Chapter I would push each
// printed number up by one.  Such a book starts at 0 instead: the Introduction is Chapter 0 and
// Chapter I is 1.  Not in a book with parts, where printed numbers may restart in each part.
export function firstChapter(record) {
  const [first, second] = (record.contents || []).filter((e) => entryElement(e) === "chapter");
  const one = /^(I|1)$/.test(String(second?.number ?? "").trim());
  return record.type !== "journal-volume" && !hasParts(record) && first && !first.number && one ? 0 : 1;
}

export function hasParts(record) {
  return (record.contents || []).some((e) => entryElement(e) === "part");
}

const CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/";
const OPEN_LICENSES = {
  "cc0": ["CC0 1.0", CC0_URL],
  "cc-by": ["CC BY", "https://creativecommons.org/licenses/by/4.0/"],
  "cc-by-sa": ["CC BY-SA", "https://creativecommons.org/licenses/by-sa/4.0/"],
};
// Why the original is in the public domain in the United States, by the record's rights basis.
// Every basis the schema allows needs wording here or in OPEN_LICENSES (a test checks), and a
// book with any other basis stops with an error rather than getting the wrong wording.
// us-not-renewed is not in the schema yet; its wording is ready for when it is.
const PUBLIC_DOMAIN = {
  "us-public-domain-by-age": "because its copyright there has expired",
  "us-not-renewed": "because we found no renewal of its copyright, which United States law then required",
};
const SCAN_HOSTS = {
  "internet-archive": ["Internet Archive", (id) => `https://archive.org/details/${id}`],
  "hathitrust": ["HathiTrust", (id) => `https://hdl.handle.net/2027/${id}`],
};
const link = (href, text) => `<url href="${esc(href)}">${text}</url>`;

// source/bibinfo.ptx: the book's authors for the title page, and the colophon (the back of the
// title page in the PDF, a "Colophon" page on the web).  It uses only PreTeXt's own markup for a
// front colophon, a list of labelled credits, so no stylesheet is involved.  It is a template
// file: the wording is changed here, once, and the template sync carries it to every book.
//
// The wording follows the notices of Project Gutenberg, Standard Ebooks and HathiTrust.  No
// lawyer has reviewed it.  There is no <copyright> element on purpose: PreTeXt would print a
// "\u00A9 year holder" line, and Porism claims no copyright in a public-domain book.
export function bibinfo(record, { catalogUrl = null, webUrl = null, reportUrl = null } = {}) {
  const { place, publisher, year } = record.published || {};
  const names = record.authors || [];
  const by = names.length > 2 ? `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}` : names.join(" and ");
  const imprint = [[place, publisher].filter(Boolean).join(": "), year].filter(Boolean).join(", ");
  // The authors, title and imprint are three sentences; "2nd ed." brings its own full stop.
  const original = [by && inline(by), `<pubtitle>${inline(record.title)}</pubtitle>`, record.edition && inline(record.edition), imprint && inline(imprint)]
    .filter(Boolean).map((s) => (s.endsWith(".") ? s : `${s}.`)).join(" ");
  const scans = (record.scans || []).filter((s) => SCAN_HOSTS[s.provider] && s.provider_id).slice(0, 1).map((s) => {
    const [host, url] = SCAN_HOSTS[s.provider];
    return ` It was transcribed from ${link(url(s.provider_id), "a scan")} at ${s.provider === "internet-archive" ? "the " : ""}${host}.`;
  });
  const checked = catalogUrl ? ` The ${link(`${catalogUrl}/books/${record.id}/`, "Porism catalog")} says how each part was checked.` : "";
  const report = reportUrl ? ` Mistakes may remain; please ${link(reportUrl, "report")} any you find.` : " Mistakes may remain.";
  const basis = record.rights?.basis ?? "us-public-domain-by-age";
  const license = OPEN_LICENSES[basis];
  if (!license && !PUBLIC_DOMAIN[basis]) throw new Error(`${record.id}: the colophon has no wording for the rights basis ${basis}`);
  const dedication = `To the extent possible under law, the contributors to this edition dedicate whatever they added to the original to the public domain, under ${link(CC0_URL, "CC0 1.0")}.`;
  const rows = [
    ["Original", original],
    ["This edition", `Made by Porism, a volunteer project that turns classic mathematics into free, accessible editions.${scans.join("")} `
      + "AI tools did much of the transcribing and checking. The edition aims to keep the original's words and mathematics, including its errors, but its layout, numbering and figures may differ."
      + `${checked}${report} This copy was made on <today/>.`],
    ["Copyright", license
      ? `The original is available under ${link(license[1], license[0])}, and this edition is an adaptation of it.`
      : `The original was published in ${esc(year)}. We believe that it is in the public domain in the United States, ${PUBLIC_DOMAIN[basis]}. `
        + "It may still be under copyright in other countries. If you are not in the United States, check the law where you are before you use or share this edition."],
    ["Reuse", license && basis !== "cc0"
      ? `Whatever the contributors to this edition added is under the same license, ${link(license[1], license[0])}.`
      : `${dedication} You may copy, change and share this edition, even commercially, without asking. Credit to Porism is encouraged but not required.`],
    ["No warranty", "This edition is provided as is, without warranties of any kind. The original's authors and publisher, and the library that scanned it, have not reviewed or endorsed it."],
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Title page and colophon.  Written by the catalog (scripts/book-skeleton.mjs) from the book's -->
<!-- record and kept up to date by its template sync: change it there, not here.                 -->
<bibinfo>
${names.map((a) => `    <author><personname>${esc(a)}</personname></author>\n`).join("")}${rows.map(([role, text]) => `    <credit>
        <role>${role}</role>
        <entity>${text}</entity>
    </credit>\n`).join("")}${webUrl ? `    <website><url href="${esc(webUrl)}" visual="${esc(webUrl.replace(/^https?:\/\//, ""))}">${esc(webUrl.replace(/^https?:\/\//, ""))}</url></website>\n` : ""}</bibinfo>
`;
}

// Where the template's links lead, from site.yml.
export function siteLinks(site, record) {
  if (!site.book_org) return { catalogUrl: site.url || null };
  return { catalogUrl: site.url || null, webUrl: `${bookSite(site)}/${record.id}/`, reportUrl: reportFormUrl(site.book_org, record) };
}

export function skeleton(record, { chunking = 2, sectionList = "titled", sectionNumbers = "pretext", reportUrl = null, catalogUrl = null, webUrl = null } = {}) {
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
            <!-- The authors and the colophon's text, kept up to date by the catalog. -->
            <xi:include href="bibinfo.ptx"/>
            <titlepage>
                <titlepage-items/>
            </titlepage>
            <colophon xml:id="porism-colophon">
                <colophon-items/>
            </colophon>
${front.join("\n")}
        </frontmatter>

${body.join("\n")}
${back.length ? `\n        <backmatter>\n${back.join("\n")}\n        </backmatter>` : ""}
    </book>
</pretext>
`;
  files["source/bibinfo.ptx"] = bibinfo(record, { catalogUrl, webUrl, reportUrl });
  // PreTeXt opens a site at its front matter.  A journal volume has only a bare title page there,
  // so it opens at the root page instead, which PreTeXt makes a linked list of the articles.
  const html = themeLines(record);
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
        <divisions level="${lv.divisions}"${firstChapter(record) === 0 ? ` chapter-start="0"` : ""}/>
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
        <target name="web" format="html" xsl="porism-html.xsl">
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
