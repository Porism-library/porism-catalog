// Checks every record against the schema and the catalog's own rules.
// Runs on every pull request and before every build. Exit code 1 on any error.
import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { checkCurated, journalTitle, ROOT, loadRaw, tierAtLeast, publicDomainCutoff } from "./lib.mjs";
import { scouted } from "./listing.mjs";
import { readTargets } from "./priority.mjs";
import { checkPeople } from "./life-plus-70.mjs";
import { checkPosts } from "./blog.mjs";
import { checkDocs } from "./docs.mjs";
import { loadBacklog, validateBacklog, validateCited } from "./backlog.mjs";

const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schema/book.schema.json"), "utf8"));
const ajv = new Ajv({ allErrors: true });
addFormats(ajv);
const check = ajv.compile(schema);

const raw = loadRaw();
const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);
const ids = new Set();

for (const { file, data: r } of raw.all) {
  if (!check(r)) {
    for (const e of check.errors) err(file, `${e.instancePath || "(record)"} ${e.message}`);
    continue;
  }
  const slug = path.basename(file, ".yml");
  if (r.id !== slug) err(file, `id "${r.id}" must match the file name "${slug}"`);
  if (ids.has(r.id)) err(file, `duplicate id "${r.id}"`);
  ids.add(r.id);

  if (r.type === "book" && !r.authors?.length) err(file, "a book needs authors");
  if (r.type === "journal-volume" && !r.periodical) err(file, "a journal volume needs periodical");
  if (r.type === "journal-volume" && r.periodical) {
    const title = journalTitle(r.periodical, r.published?.year);
    if (r.title !== title) err(file, `the title is "${r.title}"; a journal volume's title is made from its periodical: "${title}"`);
  }
  if (r.type === "journal-volume") {
    for (const e of r.contents || []) {
      if (e.kind === "article" && !e.authors?.length) err(file, `article "${e.id}" needs authors`);
    }
  }

  for (const m of checkPeople(r)) err(file, m);

  for (const s of r.scans || []) {
    if (!raw.sources[s.provider]) err(file, `scan provider "${s.provider}" is not in sources.yml`);
  }
  if (["scan-ready", "in-progress", "in-review", "listed"].includes(r.status) && !(r.scans || []).length) {
    err(file, `status "${r.status}" needs at least one scan`);
  }

  const entryIds = new Set();
  for (const e of r.contents || []) {
    if (entryIds.has(e.id)) err(file, `duplicate entry id "${e.id}"`);
    entryIds.add(e.id);
  }
  for (const ed of r.editions || []) {
    for (const c of ed.covers) if (!entryIds.has(c)) err(file, `edition ${ed.repo} covers unknown entry "${c}"`);
    if (tierAtLeast(ed.review.tier, "ai-reviewed") && !ed.review.release) {
      err(file, `edition ${ed.repo} has tier ${ed.review.tier} but names no release`);
    }
    if (ed.review.tier === "ai-reviewed" && !ed.review.ai_reviewer) {
      err(file, `edition ${ed.repo} is ai-reviewed but does not name the ai_reviewer`);
    }
    if (ed.figures && ed.figures.redrawn > ed.figures.count) err(file, "figures.redrawn is larger than figures.count");
  }

  // Listing rules: an entry is listed only once an edition covering it passed the AI review.
  for (const e of r.contents || []) {
    if (e.status !== "listed") continue;
    const ok = (r.editions || []).some(
      (ed) => ed.covers.includes(e.id) && tierAtLeast(ed.review.tier, "ai-reviewed"),
    );
    if (!ok) err(file, `entry "${e.id}" is listed but no edition covering it is ai-reviewed or better`);
    if (e.rights?.basis === "excluded") err(file, `entry "${e.id}" is listed but its rights are excluded`);
  }
  if (r.status === "listed") {
    if (!(r.contents || []).some((e) => e.status === "listed")) err(file, "a listed volume needs at least one listed entry");
    if (r.type === "book" && !r.subjects?.length) warn(file, "a listed book has no subjects, so the Stacks shelves it under History and General Works");
    if (!r.identifiers?.wikidata) warn(file, "a listed volume has no Wikidata id yet");
    if (!r.rights.checked_by?.length) err(file, "a listed volume needs rights.checked_by");
    if ((r.scans || []).every((s) => s.provider !== "internet-archive" && raw.sources[s.provider]?.fetch !== "auto")) {
      warn(file, "no publicly fetchable scan; reviewers may not be able to see the pages");
    }
  }
  if (!r.rights.checked_by?.length && r.status !== "wanted" && !scouted(r)) warn(file, "rights not yet confirmed by a rights checker");
  const cutoff = publicDomainCutoff();
  if (r.rights.basis === "us-public-domain-by-age" && r.published.year >= cutoff) {
    err(file, `published ${r.published.year}; us-public-domain-by-age covers works published before ${cutoff}`);
  }
  for (const e of r.contents || []) {
    if (e.rights?.basis === "us-public-domain-by-age" && r.published.year >= cutoff) {
      err(file, `entry "${e.id}": us-public-domain-by-age covers works published before ${cutoff}`);
    }
  }
}

errors.push(...checkPosts(), ...checkDocs());

const backlog = loadBacklog();
errors.push(...validateBacklog(backlog, raw.all.map((r) => r.data)));

errors.push(...readTargets(raw.priority).errors);
const curated = checkCurated(raw.curated, raw.all.map((r) => r.data));
errors.push(...curated.errors);
warnings.push(...curated.warnings);
errors.push(...validateCited(raw.cited, backlog, raw.all.map((r) => r.data), ids, publicDomainCutoff()));
for (const [key, s] of Object.entries(raw.sources)) {
  if (!["auto", "manual"].includes(s.fetch)) errors.push(`sources.yml: ${key} needs fetch: auto or manual`);
  if (!s.item_url?.includes("{id}")) errors.push(`sources.yml: ${key} item_url needs {id}`);
}

for (const w of warnings) console.warn(`warning  ${w}`);
for (const e of errors) console.error(`error    ${e}`);
console.log(`${raw.all.length} records, ${backlog.length} backlog items, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
