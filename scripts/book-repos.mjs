// Gives every surveyed volume its own repository in the book organization, named after the
// record id (e.g. porism-library/hardy-orders-infinity-1910), and seeds it.  Volunteers never
// create repositories: this runs in the catalog's Action, as the organization's GitHub App, when
// a survey pull request is merged.  Idempotent: it only adds files a repository does not have
// (and replaces a README that is still the first seeded text, untouched: isOldReadme).
//   node scripts/book-repos.mjs [--dry-run] [--only <id>]
// Needs GITHUB_TOKEN: an installation token of the App, with Administration and Contents write.
// New repositories are public (BOOK_REPO_VISIBILITY=private makes them private), get GitHub Pages
// built by Actions (the App's Pages permission), and get the catalog's own main-branch ruleset.
// Pages and the ruleset are also made sure of for every existing public book repository.
import fs from "node:fs";
import path from "node:path";
import { ROOT, bookSite, loadRaw, scanLink } from "./lib.mjs";
import { gh, repoFiles } from "./github.mjs";
import * as yaml from "js-yaml";
import { skeleton, siteLinks } from "./book-skeleton.mjs";
import { MANIFEST, blobSha, manifestText, pickManaged } from "./template.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const visibility = process.env.BOOK_REPO_VISIBILITY === "private" ? "private" : "public";
const RULESET = "Protect main";

export function bookRepoName(record) {
  return record.id;
}

// The files a new book repository starts with.  The first entry job lays out the PreTeXt
// project itself; these say what the repository is and where its scan and survey are.
export function seedFiles(record, survey, site, sources = loadRaw().sources) {
  const scan = record.scans?.[0] || {};
  const scanUrl = scanLink(sources, scan) || "";
  const authors = (record.authors || []).join(", ");
  const readme = [
    `# ${record.title}`,
    "",
    [authors, record.published?.year].filter(Boolean).join(", "),
    "",
    `An accessible edition of this ${record.type === "journal-volume" ? "journal volume" : "book"}, made from ${scanUrl ? `[a scan of the original](${scanUrl})` : "a scan of the original"} by`,
    `[${site.name}](${site.url}/), a library of classic mathematics. It is written in [PreTeXt](https://pretextbook.org), so`,
    "it works with screen readers, fits any screen, and can be searched, quoted, and corrected.",
    "",
    `- **Read it:** [on the web](${bookSite(site)}/${record.id}/). A new book's pages are empty until its chapters are done.`,
    `- **See what is finished** and how it was checked: [its page in the catalog](${site.url}/books/${record.id}/).`,
    `- **Found a mistake?** Report it, using the link on [any page](${bookSite(site)}/${record.id}/).`,
    `- **Make your own edition:** [Build on our books](${site.url}/build-on/) says how, and the colophon says what the license allows.`,
    "",
    `Chapters arrive as pull requests from volunteers' AI assistants. To help, see [Contribute](${site.url}/contribute/).`,
    "",
  ].join("\n");
  const porism = [
    "# Which catalog record this repository belongs to.  Written by the catalog; do not edit by hand.",
    `catalog: ${site.repo}`,
    `book_id: ${record.id}`,
    `scan: {provider: ${scan.provider}, provider_id: ${JSON.stringify(scan.provider_id || "")}, sha256: ${scan.sha256 || "null"}}`,
    "",
  ].join("\n");
  const files = { "README.md": readme, "porism.yml": porism, ...skeleton(record, { chunking: chunkingLevel(survey), sectionList: sectionList(survey), sectionNumbers: sectionNumbers(survey), ...siteLinks(site, record) }) };
  // The record of which template version the template files came from (template-sync.mjs).
  files[MANIFEST] = manifestText(site.repo, process.env.GITHUB_SHA, pickManaged(files));
  if (survey) {
    files["survey.yml"] = survey;
    const conventions = conventionsMd(record, survey);
    if (conventions) files["transcription/conventions.md"] = conventions;
  }
  return files;
}

// Whether a book's README is still the text that repositories were seeded with before December
// 2026, and nothing else.  Those are replaced with today's; one that anybody has edited is not.
export function isOldReadme(text) {
  return /^# .+\n\n(?:.+\n\n)?A PreTeXt edition being made by \[.+\]\(\S+\)\. The catalog record is\n\[books\/\S+\.yml\]\(\S+\); the scan is .+\.\n\nWork arrives as pull requests from volunteers' workers, one entry \(chapter or article\) at a time\.\nThe catalog record says which entries are done and what review each has had\.\n*$/.test(text);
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

// How section headings are numbered (html_chunking.section_numbers): "pretext" (the default,
// 3.1, 3.2, ...) or "printed", the article numbers the book prints and cites (§ 29), taken from
// the entry ids <entry>-art-<n>.  For books that number articles straight through.
export function sectionNumbers(surveyText) {
  try {
    return yaml.load(surveyText || "")?.html_chunking?.section_numbers === "printed" ? "printed" : "pretext";
  } catch {
    return "pretext";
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

// The book repository's main-branch ruleset: the same rules as the catalog's own "Protect main"
// (no deleting main, no force pushes, changes only through pull requests) and the same people
// may bypass it, plus the App itself, which seeds files a repository lacks straight onto main.
// Merging a pull request, which is all the merge bots do, needs no bypass.
export function bookRuleset(catalogRuleset, appId) {
  const bypass = (catalogRuleset?.bypass_actors || []).map(({ actor_id, actor_type, bypass_mode }) => ({ actor_id, actor_type, bypass_mode }));
  if (appId && !bypass.some((b) => b.actor_type === "Integration" && b.actor_id === appId)) {
    bypass.push({ actor_id: appId, actor_type: "Integration", bypass_mode: "always" });
  }
  const rules = catalogRuleset?.rules?.length
    ? catalogRuleset.rules.map(({ type, parameters }) => (parameters ? { type, parameters } : { type }))
    : [{ type: "deletion" }, { type: "non_fast_forward" },
       { type: "pull_request", parameters: { required_approving_review_count: 0, dismiss_stale_reviews_on_push: false,
         require_code_owner_review: false, require_last_push_approval: false, required_review_thread_resolution: false } }];
  return { name: RULESET, target: "branch", enforcement: "active",
    conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } }, rules, bypass_actors: bypass };
}

async function catalogRuleset(site) {
  try {
    const list = await gh("GET", `/repos/${site.repo}/rulesets`);
    const found = list.find((r) => r.name === RULESET);
    return found ? await gh("GET", `/repos/${site.repo}/rulesets/${found.id}`) : null;
  } catch (e) {
    console.log(`::warning::could not read ${site.repo}'s rulesets, using the default rules: ${String(e.message).slice(0, 120)}`);
    return null;
  }
}

const warn = (repo, what, e) => console.log(`::warning::${repo}: ${what}: ${String(e.message).slice(0, 160)}`);

// GitHub Pages built by the repository's own pages.yml.  Returns true if it was turned on now.
async function ensurePages(org, name) {
  try {
    await gh("GET", `/repos/${org}/${name}/pages`);
    return false;
  } catch (e) {
    if (!String(e.message).includes(": 404 ")) return warn(`${org}/${name}`, "could not read its Pages settings", e), false;
  }
  try {
    await gh("POST", `/repos/${org}/${name}/pages`, { build_type: "workflow" });
    console.log(`${org}/${name}: turned on GitHub Pages`);
    return true;
  } catch (e) {
    warn(`${org}/${name}`, "could not turn on GitHub Pages (the App needs the Pages permission; or do it in Settings → Pages, Source: GitHub Actions)", e);
    return false;
  }
}

async function ensureRuleset(org, name, ruleset) {
  try {
    const list = await gh("GET", `/repos/${org}/${name}/rulesets`);
    if (list.some((r) => r.name === RULESET)) return;
    await gh("POST", `/repos/${org}/${name}/rulesets`, ruleset);
    console.log(`${org}/${name}: protected main`);
  } catch (e) {
    warn(`${org}/${name}`, "could not protect main", e);
  }
}

// Publish once now: a repository that has just got Pages has had no successful deploy yet.
async function deploy(org, name, branch) {
  try {
    await gh("POST", `/repos/${org}/${name}/actions/workflows/pages.yml/dispatches`, { ref: branch || "main" });
    console.log(`${org}/${name}: started a Pages deploy`);
  } catch (e) {
    warn(`${org}/${name}`, "could not start a Pages deploy (the App needs the Actions permission; or run Publish to GitHub Pages by hand)", e);
  }
}

async function renewReadme(org, name, sha, text) {
  try {
    const b = await gh("GET", `/repos/${org}/${name}/git/blobs/${sha}`);
    if (!isOldReadme(Buffer.from(b.content, "base64").toString("utf8"))) return;
    // The README is on no page of the web edition, so there is nothing to build again.
    await gh("PUT", `/repos/${org}/${name}/contents/README.md`, {
      message: "Say in the README what the book is and where to read it [skip ci]",
      content: Buffer.from(text).toString("base64"),
      sha,
    });
    console.log(`${org}/${name}: new README`);
  } catch (e) {
    warn(`${org}/${name}`, "could not renew its README", e);
  }
}

async function main() {
  const { records, site, sources } = loadRaw();
  const org = site.book_org;
  if (!org) throw new Error("site.yml has no book_org");
  const wanted = records.map((r) => r.data).filter((r) => r.survey?.done && (!only || r.id === only));
  let made = 0;
  const appId = Number(process.env.PORISM_APP_ID) || null;
  const ruleset = dryRun ? null : bookRuleset(await catalogRuleset(site), appId);
  for (const r of wanted) {
    const name = bookRepoName(r);
    const surveyFile = path.join(ROOT, "surveys", `${r.id}.yml`);
    const survey = fs.existsSync(surveyFile) ? fs.readFileSync(surveyFile, "utf8") : null;
    if (dryRun) {
      console.log(`would ensure ${org}/${name} (${visibility}) with ${Object.keys(seedFiles(r, survey, site, sources)).join(", ")}`);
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
    const blobs = (await repoFiles(`${org}/${name}`)) || {};
    const have = new Set(Object.keys(blobs));
    const added = [];
    const seed = seedFiles(r, survey, site, sources);
    if (have.has("README.md") && blobs["README.md"] !== blobSha(seed["README.md"])) await renewReadme(org, name, blobs["README.md"], seed["README.md"]);
    for (const [file, text] of Object.entries(seed)) {
      // The template record is true only of files this run wrote; an older repository gets it
      // from its first template sync pull request instead.
      if (file === MANIFEST && !created) continue;
      if (have.has(file)) continue;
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
    // Pages and branch rules need a public repository on the organization's free plan.  They come
    // after the seed, so a new repository's first commits land on main directly.
    if (repo.visibility === "public" || (created && visibility === "public")) {
      const pagesNow = await ensurePages(org, name);
      await ensureRuleset(org, name, ruleset);
      if (pagesNow && (have.has(".github/workflows/pages.yml") || added.includes(".github/workflows/pages.yml"))) await deploy(org, name, repo.default_branch);
    }
  }
  console.log(`${wanted.length} surveyed volume(s); ${made} repository(ies) seeded now`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
