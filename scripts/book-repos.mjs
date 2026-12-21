// Gives every surveyed volume its own repository in the book organization, named after the
// record id (e.g. porism-library/hardy-orders-infinity-1910), and seeds it.  Volunteers never
// create repositories: this runs in the catalog's Action, as the organization's GitHub App, when
// a survey pull request is merged.  Idempotent: it only adds files a repository does not have.
//   node scripts/book-repos.mjs [--dry-run] [--only <id>]
// Needs GITHUB_TOKEN: an installation token of the App, with Administration and Contents write.
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw } from "./lib.mjs";
import { gh } from "./github.mjs";
import * as yaml from "js-yaml";
import { skeleton, reportFormUrl } from "./book-skeleton.mjs";
import { MANIFEST, manifestText, pickManaged } from "./template.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const visibility = process.env.BOOK_REPO_VISIBILITY === "public" ? "public" : "private";

export function bookRepoName(record) {
  return record.id;
}

// The files a new book repository starts with.  The first entry job lays out the PreTeXt
// project itself; these say what the repository is and where its scan and survey are.
export function seedFiles(record, survey, site) {
  const scan = record.scans?.[0] || {};
  const catalogUrl = `https://github.com/${site.repo}/blob/main/books/${record.id}.yml`;
  const scanUrl = scan.provider === "internet-archive" ? `https://archive.org/details/${scan.provider_id}` : scan.link || "";
  const authors = (record.authors || []).join(", ");
  const readme = [
    `# ${record.title}`,
    "",
    [authors, record.published?.year].filter(Boolean).join(", "),
    "",
    `A PreTeXt edition being made by [${site.name}](https://github.com/${site.repo}). The catalog record is`,
    `[books/${record.id}.yml](${catalogUrl}); the scan is ${scanUrl ? `[${scan.provider_id}](${scanUrl})` : "listed there"}.`,
    "",
    "Work arrives as pull requests from volunteers' workers, one entry (chapter or article) at a time.",
    "The catalog record says which entries are done and what review each has had.",
    "",
  ].join("\n");
  const porism = [
    "# Which catalog record this repository belongs to.  Written by the catalog; do not edit by hand.",
    `catalog: ${site.repo}`,
    `book_id: ${record.id}`,
    `scan: {provider: ${scan.provider}, provider_id: ${JSON.stringify(scan.provider_id || "")}, sha256: ${scan.sha256 || "null"}}`,
    "",
  ].join("\n");
  const files = { "README.md": readme, "porism.yml": porism, ...skeleton(record, { chunking: chunkingLevel(survey), sectionList: sectionList(survey), reportUrl: site.book_org ? reportFormUrl(site.book_org, record) : null }) };
  // The record of which template version the template files came from (template-sync.mjs).
  files[MANIFEST] = manifestText(site.repo, process.env.GITHUB_SHA, pickManaged(files));
  if (survey) {
    files["survey.yml"] = survey;
    const conventions = conventionsMd(record, survey);
    if (conventions) files["transcription/conventions.md"] = conventions;
  }
  return files;
}

// The web chunking level the survey chose (html_chunking.level), or PreTeXt's default, 2.
export function chunkingLevel(surveyText) {
  if (!surveyText) return 2;
  try {
    return yaml.load(surveyText)?.html_chunking?.level === 1 ? 1 : 2;
  } catch {
    return 2;
  }
}

// With one page per chapter, whether a linked list of a chapter's sections goes under its heading
// (html_chunking.section_list): titled (the default), all, or no.  See book-skeleton-html.xsl.
export function sectionList(surveyText) {
  try {
    const v = yaml.load(surveyText || "")?.html_chunking?.section_list;
    return ["titled", "all", "no"].includes(v) ? v : "titled";
  } catch {
    return "titled";
  }
}

// The book's starting conventions, from the survey's glyph census: one rule per look-alike
// pair or unusual sign, so that every entry job reads the same glyphs the same way.  Entry
// jobs and reviewers follow this file; reviewers add to it.
export function conventionsMd(record, surveyText) {
  let s;
  try {
    s = yaml.load(surveyText);
  } catch {
    return null;
  }
  const rules = s?.conventions || [];
  if (!Array.isArray(rules) || !rules.length) return null;
  const line = (r) => {
    const refs = (r.reference_pdf_pages || []).length ? ` (see PDF ${r.reference_pdf_pages.join(", ")})` : "";
    const tex = r.latex ? ` Write: \`${r.latex}\`.` : "";
    const open = r.settled === false ? " **Not settled: a reviewer decides; until then, flag each occurrence.**" : "";
    return `- **${r.glyphs}**: ${r.rule}${tex}${refs}${open}`;
  };
  return [
    `# Transcription conventions: ${record.title}`,
    "",
    "One reading of every glyph for the whole book, so that entries transcribed separately agree.",
    "Started from the survey's glyph census; reviewers add rules and settle open ones here.",
    ...(rules.some((r) => (r.crops || []).length)
      ? ["", `The places in the scan these rules were read from are pictured in the catalog: \`surveys/${record.id}-glyphs.png\`.`]
      : []),
    "",
    "## Glyphs",
    "",
    ...rules.map(line),
    "",
  ].join("\n");
}

async function exists(org, name) {
  try {
    return await gh("GET", `/repos/${org}/${name}`);
  } catch (e) {
    if (String(e.message).includes(": 404 ")) return null;
    throw e;
  }
}

async function hasFile(org, name, file) {
  try {
    await gh("GET", `/repos/${org}/${name}/contents/${file}`);
    return true;
  } catch (e) {
    if (String(e.message).includes(": 404 ")) return false;
    throw e;
  }
}

async function main() {
  const { records, site } = loadRaw();
  const org = site.book_org;
  if (!org) throw new Error("site.yml has no book_org");
  const wanted = records.map((r) => r.data).filter((r) => r.survey?.done && (!only || r.id === only));
  let made = 0;
  for (const r of wanted) {
    const name = bookRepoName(r);
    const surveyFile = path.join(ROOT, "surveys", `${r.id}.yml`);
    const survey = fs.existsSync(surveyFile) ? fs.readFileSync(surveyFile, "utf8") : null;
    if (dryRun) {
      console.log(`would ensure ${org}/${name} (${visibility}) with ${Object.keys(seedFiles(r, survey, site)).join(", ")}`);
      continue;
    }
    let repo = await exists(org, name);
    const created = !repo;
    if (!repo) {
      repo = await gh("POST", `/orgs/${org}/repos`, {
        name,
        description: `${r.title}: a ${site.name} PreTeXt edition in progress`.slice(0, 350),
        visibility,
        private: visibility === "private",
        has_wiki: false,
        has_projects: false,
        auto_init: false,
      });
      console.log(`created ${repo.full_name}`);
    }
    // Add whatever the repository does not have yet; never overwrite a file, since after the
    // seed the repository's files belong to the people and workers editing them.
    const added = [];
    for (const [file, text] of Object.entries(seedFiles(r, survey, site))) {
      // The template record is true only of files this run wrote; an older repository gets it
      // from its first template sync pull request instead.
      if (file === MANIFEST && !created) continue;
      if (await hasFile(org, name, file)) continue;
      try {
        await gh("PUT", `/repos/${org}/${name}/contents/${file}`, {
          message: `Seed ${file} from the catalog`,
          content: Buffer.from(text).toString("base64"),
        });
        added.push(file);
      } catch (e) {
        // Workflow files need the App's "Workflows" permission; without it GitHub refuses them.
        // The rest of the seed must still land, so say so and go on.
        if (!file.startsWith(".github/workflows/")) throw e;
        console.log(`::warning::${org}/${name}: could not add ${file} (the GitHub App needs the Workflows permission): ${String(e.message).slice(0, 120)}`);
      }
    }
    console.log(`${org}/${name}: ${added.length ? `added ${added.join(", ")}` : "nothing to add"}`);
    if (added.length) made++;
  }
  console.log(`${wanted.length} surveyed volume(s); ${made} repository(ies) seeded now`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
