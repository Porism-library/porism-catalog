// Which files of a book repository belong to the catalog's book template, and the record a book
// repository keeps of the template version they came from (.github/porism-template.yml).
// The template sync (template-sync.mjs) keeps these files up to date in every book repository;
// every other file (entries, main.ptx, conventions, survey, README) belongs to the book.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as yaml from "js-yaml";
import { TEMPLATE_FILES } from "./book-skeleton.mjs";

export const MANIFEST = ".github/porism-template.yml";

// project.ptx and publication.ptx also hold the book's own settings (web chunking, chapter
// section lists); the sync reads those from the repository and writes them back unchanged.
export const MANAGED_FILES = [...TEMPLATE_FILES, "xsl/porism-latex.xsl", "xsl/porism-html.xsl",
  "source/bibinfo.ptx", "project.ptx", "publication/publication.ptx", ".gitignore"];

// Git's object id for a file with this text, as a tree listing gives it, so a repository's files
// can be compared with the template's without downloading them.
export function blobSha(text) {
  const buf = Buffer.from(text, "utf8");
  return crypto.createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");
}

export function pickManaged(files) {
  return Object.fromEntries(MANAGED_FILES.filter((f) => f in files).map((f) => [f, files[f]]));
}

// The template's own version: a hash of the catalog files every book's template files are
// rendered from.  Unlike the catalog commit, it changes only when the template does, so book
// repositories synced from different catalog commits of the same template agree on it.  The
// staged auto-merge (template-sync.mjs) proves each template version on one book first.
const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
export function templateHash(dir = SCRIPTS) {
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(path.join(dir, "book-template"));
  files.push(...["book-skeleton.mjs", "book-skeleton-html.xsl", "book-skeleton-latex.xsl", "book-themes.mjs", "template.mjs", "../pretext-version.json"].map((f) => path.join(dir, f)));
  const h = crypto.createHash("sha1");
  for (const f of files) h.update(path.relative(dir, f)).update("\0").update(fs.readFileSync(f)).update("\0");
  return h.digest("hex").slice(0, 12);
}

// version: the catalog commit the files were rendered from; template: templateHash().  The blob
// ids let the next sync tell a file the template changed from one somebody edited here.
export function manifestText(catalogRepo, version, managed, template = templateHash()) {
  return [
    "# Which version of the catalog's book template this repository's template files come from.",
    "# Written by the catalog (scripts/template-sync.mjs); do not edit by hand.",
    `catalog: ${catalogRepo}`,
    `version: ${version || "unknown"}`,
    `template: ${template}`,
    "files:",
    ...Object.keys(managed).sort().map((f) => `  ${f}: ${blobSha(managed[f])}`),
    "",
  ].join("\n");
}

export function parseManifest(text) {
  if (!text) return null;
  try {
    const m = yaml.load(text);
    return m && typeof m === "object" ? { version: m.version ? String(m.version) : null, template: m.template ? String(m.template) : null, files: m.files || {} } : null;
  } catch {
    return null;
  }
}

// For each template file: "current" (already the template's), "added" (missing here),
// "updated" (unchanged here since the last sync, so only the template moved), or "edited"
// (changed in this repository since the last sync; with no manifest, every differing file is
// "updated", since there is no record to tell the two apart).
export function planSync(want, repoBlobs, manifest) {
  const out = [];
  for (const [file, text] of Object.entries(want)) {
    const have = repoBlobs[file];
    const sha = blobSha(text);
    let status;
    if (!have) status = "added";
    else if (have === sha) status = "current";
    else if (!manifest || manifest.files?.[file] === have) status = "updated";
    else status = "edited";
    out.push({ file, status });
  }
  return out;
}

// The book's own settings, as its project.ptx and publication.ptx say them; null where a file
// does not say (the survey's choice is used then).  A web target that already uses
// porism-html.xsl without porism.chapter-toc has the stylesheet's default, "no".
// In a book with parts every PreTeXt level is one higher (levelsFor in book-skeleton.mjs); a
// publication.ptx written that way says divisions level 3.  Older ones in books with parts said
// divisions 2 and meant the chunking level as if there were no parts, so it is read as is.
export function bookSettings(projectPtx, publicationPtx) {
  const shifted = /<divisions\s+level="3"/.test(publicationPtx || "");
  const raw = /<chunking\s+level="(\d)"/.exec(publicationPtx || "")?.[1];
  const level = raw && shifted ? String(Number(raw) - 1) : raw;
  const toc = /porism\.chapter-toc="(\w+)"/.exec(projectPtx || "")?.[1];
  return {
    chunking: level === "1" ? 1 : level ? 2 : null,
    sectionNumbers: /porism\.section-number="printed"/.test(projectPtx || "") ? "printed" : null,
    sectionList: ["titled", "all", "no"].includes(toc) ? toc : /xsl="porism-html\.xsl"/.test(projectPtx || "") ? "no" : null,
  };
}
