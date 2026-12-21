// Keeps every book repository's template files (workflows, the PR check, the issue form, the
// XSL, project.ptx, publication.ptx, .gitignore: template.mjs MANAGED_FILES) up to date with
// the catalog's book template.  For each repository that is behind, it opens (or refreshes)
// one pull request from the branch `template-sync`, which a person merges: it changes .github/,
// which the merge bot never merges.  The book's own files are never touched, and the book's
// settings in project.ptx and publication.ptx (web chunking, chapter section lists) are read
// from the repository and kept.  When a repository has caught up, its open pull request is closed.
//   node scripts/template-sync.mjs [--dry-run] [--only <id>]
// Needs GITHUB_TOKEN: an installation token of the organization App with Contents, Pull requests
// and Workflows write on the book repositories.  --dry-run only reads (public repositories need
// no token) and says what each pull request would change.
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw } from "./lib.mjs";
import { gh } from "./github.mjs";
import { skeleton, reportFormUrl } from "./book-skeleton.mjs";
import { chunkingLevel, sectionList, sectionNumbers } from "./book-repos.mjs";
import { MANIFEST, MANAGED_FILES, manifestText, parseManifest, planSync, bookSettings, blobSha, pickManaged } from "./template.mjs";

export const BRANCH = "template-sync";
export const TITLE = "Update template files from the catalog";
const MARKER = "<!-- porism-template-sync -->";

// The template files as this book should have them: rendered from the catalog's template with
// the book's settings taken from its own project.ptx and publication.ptx, or from the survey.
export function wantedFiles(record, surveyText, site, current = {}) {
  const s = bookSettings(current["project.ptx"], current["publication/publication.ptx"]);
  const chunking = s.chunking ?? chunkingLevel(surveyText);
  const list = s.sectionList ?? sectionList(surveyText);
  const numbers = s.sectionNumbers ?? sectionNumbers(surveyText);
  const files = skeleton(record, { chunking, sectionList: list, sectionNumbers: numbers, reportUrl: site.book_org ? reportFormUrl(site.book_org, record) : null });
  return { files: pickManaged(files), settings: { chunking, sectionList: chunking === 1 ? list : "no", numbering: record.type === "journal-volume" ? "article" : "book", sectionNumbers: numbers } };
}

const WHAT = {
  added: "added (this repository did not have it)",
  updated: "updated from the template",
  edited: "**edited in this repository since the last sync**: the template's version replaces it, so check the diff and move anything book-specific into the template or back by hand",
};

export function prBody({ site, version, manifest, plan, settings }) {
  const changed = plan.filter((p) => p.status !== "current");
  const link = (v) => `[\`${String(v).slice(0, 7)}\`](https://github.com/${site.repo}/commit/${v})`;
  const since = manifest?.version && manifest.version !== "unknown" ? `last synced at ${link(manifest.version)}` : "never synced before";
  return [
    MARKER,
    `This brings the repository's template files up to the catalog's book template at ${version ? link(version) : "its latest version"} (${since}).`,
    "It was opened by the catalog's template sync (`scripts/template-sync.mjs`), not by a worker.",
    "",
    "| File | Change |",
    "| --- | --- |",
    ...changed.map((p) => `| \`${p.file}\` | ${WHAT[p.status]} |`),
    "",
    ...(manifest ? [] : ["This is the repository's first sync, so there is no record to tell a template change from an edit made here: please read each file's diff.", ""]),
    `Kept from this book: web pages ${settings.chunking === 1 ? "one per chapter" : "one per section"}, chapter section lists \`${settings.sectionList}\`, numbering \`${settings.numbering}\` (from the catalog record), section numbers \`${settings.sectionNumbers}\`.`,
    "Entries, `source/main.ptx`, conventions, the survey and the README are never touched.",
    "",
    "Merge by hand: the merge bot never merges a pull request that changes `.github/`.",
    "The pull request check builds with the base branch's settings, so a change to the XSL or `project.ptx` is first built by the Pages deploy after merging.",
    "",
  ].join("\n");
}

const enc = encodeURIComponent;

async function maybe(method, p, body, token) {
  try {
    return await gh(method, p, body, token);
  } catch (e) {
    if (/: (404|409) /.test(String(e.message))) return null;   // 409: an empty repository
    throw e;
  }
}

async function blobText(base, sha) {
  const b = await gh("GET", `${base}/git/blobs/${sha}`);
  return Buffer.from(b.content, b.encoding === "base64" ? "base64" : "utf8").toString("utf8");
}

async function treeBlobs(base, treeSha) {
  const t = await gh("GET", `${base}/git/trees/${treeSha}?recursive=1`);
  return Object.fromEntries(t.tree.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
}

async function syncRepo({ org, record, survey, site, version, dryRun }) {
  const base = `/repos/${org}/${record.id}`;
  const repo = await maybe("GET", base);
  if (!repo) return `no repository${dryRun && !process.env.GITHUB_TOKEN ? " (or not public)" : ""}`;
  const ref = await maybe("GET", `${base}/git/ref/heads/${enc(repo.default_branch)}`);
  if (!ref) return "empty repository";
  const head = ref.object.sha;
  const commit = await gh("GET", `${base}/git/commits/${head}`);
  const blobs = await treeBlobs(base, commit.tree.sha);
  const current = {};
  for (const f of ["project.ptx", "publication/publication.ptx", MANIFEST]) if (blobs[f]) current[f] = await blobText(base, blobs[f]);
  const manifest = parseManifest(current[MANIFEST]);
  const { files, settings } = wantedFiles(record, survey, site, current);
  const plan = planSync(files, blobs, manifest);
  const changed = plan.filter((p) => p.status !== "current");
  const open = dryRun && !process.env.GITHUB_TOKEN ? [] : await gh("GET", `${base}/pulls?state=open&head=${enc(`${org}:${BRANCH}`)}`);

  if (!changed.length) {
    if (!dryRun) {
      for (const pr of open) {
        await gh("POST", `${base}/issues/${pr.number}/comments`, { body: "The repository now has the template's files; closing.\n" });
        await gh("PATCH", `${base}/pulls/${pr.number}`, { state: "closed" });
      }
      if (open.length) await maybe("DELETE", `${base}/git/refs/heads/${BRANCH}`);
    }
    return `up to date${open.length ? `; closed #${open.map((p) => p.number).join(", #")}` : ""}`;
  }
  const summary = changed.map((p) => `${p.file} (${p.status})`).join(", ");
  if (dryRun) return `would open a pull request: ${summary}`;

  // Leave an open pull request alone when it already holds exactly these files on today's head,
  // so a catalog commit that does not change this book's files does not push again.
  const branch = await maybe("GET", `${base}/git/ref/heads/${BRANCH}`);
  if (branch && open.length) {
    const bc = await gh("GET", `${base}/git/commits/${branch.object.sha}`);
    if (bc.parents.length === 1 && bc.parents[0].sha === head) {
      const bb = await treeBlobs(base, bc.tree.sha);
      if (Object.entries(files).every(([f, t]) => bb[f] === blobSha(t))) return `#${open[0].number} already up to date`;
    }
  }
  const all = { ...Object.fromEntries(changed.map((p) => [p.file, files[p.file]])), [MANIFEST]: manifestText(site.repo, version, files) };
  const tree = await gh("POST", `${base}/git/trees`, {
    base_tree: commit.tree.sha,
    tree: Object.entries(all).map(([p, content]) => ({ path: p, mode: "100644", type: "blob", content })),
  });
  const made = await gh("POST", `${base}/git/commits`, {
    message: `${TITLE}\n\nFrom ${site.repo}${version ? `@${version}` : ""}: ${changed.map((p) => p.file).join(", ")}.`,
    tree: tree.sha,
    parents: [head],
  });
  if (branch) await gh("PATCH", `${base}/git/refs/heads/${BRANCH}`, { sha: made.sha, force: true });
  else await gh("POST", `${base}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: made.sha });
  const body = prBody({ site, version, manifest, plan, settings });
  if (open.length) {
    await gh("PATCH", `${base}/pulls/${open[0].number}`, { title: TITLE, body });
    return `refreshed #${open[0].number}: ${summary}`;
  }
  const pr = await gh("POST", `${base}/pulls`, { title: TITLE, head: BRANCH, base: repo.default_branch, body, maintainer_can_modify: true });
  const reviewers = (process.env.TEMPLATE_SYNC_REVIEWERS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (reviewers.length) {
    await maybe("POST", `${base}/issues/${pr.number}/assignees`, { assignees: reviewers });
    await maybe("POST", `${base}/pulls/${pr.number}/requested_reviewers`, { reviewers });
  }
  return `opened #${pr.number}: ${summary}`;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
  const { records, site } = loadRaw();
  const org = site.book_org;
  if (!org) throw new Error("site.yml has no book_org");
  const version = process.env.GITHUB_SHA || null;
  const wanted = records.map((r) => r.data).filter((r) => r.survey?.done && (!only || r.id === only));
  let failed = 0;
  for (const record of wanted) {
    const surveyFile = path.join(ROOT, "surveys", `${record.id}.yml`);
    const survey = fs.existsSync(surveyFile) ? fs.readFileSync(surveyFile, "utf8") : null;
    try {
      console.log(`${org}/${record.id}: ${await syncRepo({ org, record, survey, site, version, dryRun })}`);
    } catch (e) {
      failed++;
      // Workflow files need the App's Workflows permission; GitHub refuses the commit without it.
      console.log(`::error::${org}/${record.id}: ${String(e.message).slice(0, 300)}`);
    }
  }
  console.log(`${wanted.length} book repository(ies) checked against the template (${MANAGED_FILES.length} files each)${failed ? `; ${failed} failed` : ""}`);
  if (failed) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
