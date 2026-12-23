// Keeps every book repository's template files (workflows, the PR check, the issue form, the
// XSL, project.ptx, publication.ptx, .gitignore: template.mjs MANAGED_FILES) up to date with
// the catalog's book template.  For each repository that is behind, it opens (or refreshes)
// one pull request from the branch `template-sync`.  The book's own files are never touched, and
// the book's settings in project.ptx and publication.ptx (web chunking, chapter section lists)
// are read from the repository and kept.  When a repository has caught up, its open pull
// request is closed.
//
// Then it merges those pull requests itself, in stages (see autoMerge): only a pull request it
// can prove is exactly the template's output, and each new template version on one canary book
// first, with the rest only after the canary's Pages build has passed.  A failed canary build
// stops every merge and opens a catalog issue.  Anything it cannot prove is left for a person.
//   node scripts/template-sync.mjs [--dry-run] [--only <id>] [--no-merge]
// Needs GITHUB_TOKEN: an installation token of the organization App with Contents, Pull requests
// and Workflows write and Checks read on the book repositories; TEMPLATE_SYNC_BOT, the App's bot
// login (without it nothing is merged); CATALOG_TOKEN, the workflow's token, to open the halt
// issue in the catalog.  TEMPLATE_SYNC_AUTOMERGE=off turns merging off.  --dry-run only reads
// (public repositories need no token) and says what it would do.
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw } from "./lib.mjs";
import { gh, ghAll, repoFromEnv } from "./github.mjs";
import { skeleton, reportFormUrl } from "./book-skeleton.mjs";
import { chunkingLevel, sectionList, sectionNumbers } from "./book-repos.mjs";
import { MANIFEST, MANAGED_FILES, manifestText, parseManifest, planSync, bookSettings, blobSha, pickManaged, templateHash } from "./template.mjs";

export const BRANCH = "template-sync";
export const TITLE = "Update template files from the catalog";
const MARKER = "<!-- porism-template-sync -->";
const LEFT_MARKER = "<!-- porism-template-sync: left for a person -->";
const HALT_MARKER = "<!-- porism-template-sync: halted -->";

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
    "The template sync merges this itself once it has checked that every file is exactly the template's and the checks pass; a new template version is merged in one canary book first, and in the rest only after the canary's Pages build has passed. A file edited in this repository, or a failing check, leaves it for a person.",
    "The pull request check builds with the base branch's settings, so a change to the XSL or `project.ptx` is first built by the Pages deploy after merging: that is what the canary proves.",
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

async function syncRepo({ org, record, survey, site, version, template, dryRun }) {
  const base = `/repos/${org}/${record.id}`;
  const repo = await maybe("GET", base);
  if (!repo) return { msg: `no repository${dryRun && !process.env.GITHUB_TOKEN ? " (or not public)" : ""}` };
  const ref = await maybe("GET", `${base}/git/ref/heads/${enc(repo.default_branch)}`);
  if (!ref) return { msg: "empty repository" };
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
  const state = { id: record.id, base, repoName: repo.full_name, defaultBranch: repo.default_branch, head,
    headMessage: commit.message, headDate: commit.committer?.date, headParent: commit.parents?.[0]?.sha || null,
    files, plan, mainManifest: manifest, pr: null };

  if (!changed.length) {
    if (!dryRun) {
      for (const pr of open) {
        await gh("POST", `${base}/issues/${pr.number}/comments`, { body: "The repository now has the template's files; closing.\n" });
        await gh("PATCH", `${base}/pulls/${pr.number}`, { state: "closed" });
      }
      if (open.length) await maybe("DELETE", `${base}/git/refs/heads/${BRANCH}`);
    }
    return { state, msg: `up to date${open.length ? `; closed #${open.map((p) => p.number).join(", #")}` : ""}` };
  }
  const summary = changed.map((p) => `${p.file} (${p.status})`).join(", ");
  if (dryRun) return { state: { ...state, pr: open[0]?.number ?? null }, msg: `${open.length ? `#${open[0].number} open` : "would open a pull request"}: ${summary}` };

  // Leave an open pull request alone when it already holds exactly these files, from this
  // template version, on today's head, so a catalog commit that changes nothing here pushes nothing.
  const branch = await maybe("GET", `${base}/git/ref/heads/${BRANCH}`);
  if (branch && open.length) {
    const bc = await gh("GET", `${base}/git/commits/${branch.object.sha}`);
    if (bc.parents.length === 1 && bc.parents[0].sha === head) {
      const bb = await treeBlobs(base, bc.tree.sha);
      const same = Object.entries(files).every(([f, t]) => bb[f] === blobSha(t));
      if (same && bb[MANIFEST] && parseManifest(await blobText(base, bb[MANIFEST]))?.template === template) {
        return { state: { ...state, pr: open[0].number }, msg: `#${open[0].number} already up to date` };
      }
    }
  }
  const all = { ...Object.fromEntries(changed.map((p) => [p.file, files[p.file]])), [MANIFEST]: manifestText(site.repo, version, files, template) };
  const tree = await gh("POST", `${base}/git/trees`, {
    base_tree: commit.tree.sha,
    tree: Object.entries(all).map(([p, content]) => ({ path: p, mode: "100644", type: "blob", content })),
  });
  const made = await gh("POST", `${base}/git/commits`, {
    message: `${TITLE}\n\nFrom ${site.repo}${version ? `@${version}` : ""} (template ${template}): ${changed.map((p) => p.file).join(", ")}.`,
    tree: tree.sha,
    parents: [head],
  });
  if (branch) await gh("PATCH", `${base}/git/refs/heads/${BRANCH}`, { sha: made.sha, force: true });
  else await gh("POST", `${base}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: made.sha });
  const body = prBody({ site, version, manifest, plan, settings });
  if (open.length) {
    await gh("PATCH", `${base}/pulls/${open[0].number}`, { title: TITLE, body });
    return { state: { ...state, pr: open[0].number }, msg: `refreshed #${open[0].number}: ${summary}` };
  }
  const pr = await gh("POST", `${base}/pulls`, { title: TITLE, head: BRANCH, base: repo.default_branch, body, maintainer_can_modify: true });
  const reviewers = (process.env.TEMPLATE_SYNC_REVIEWERS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (reviewers.length) {
    await maybe("POST", `${base}/issues/${pr.number}/assignees`, { assignees: reviewers });
    await maybe("POST", `${base}/pulls/${pr.number}/requested_reviewers`, { reviewers });
  }
  return { state: { ...state, pr: pr.number }, msg: `opened #${pr.number}: ${summary}` };
}

// ---------------------------------------------------------------------------------------------
// Staged auto-merge.  A template change is reviewed once, when it is merged into the catalog;
// these pull requests only carry it out, so a bot may merge them when it can prove that is all
// they do.  The pull request's own check builds with the base branch's XSL and project files, so
// only a build after merging shows whether the new template builds: hence one canary book first.

const OK = ["success", "skipped", "neutral"];
const PENDING_HOURS = 3;   // a sync merge with no finished build after this long proves nothing

export function isSyncCommit(message) {
  return String(message || "").startsWith(TITLE) || /^Merge pull request #\d+ from \S+\/template-sync\b/.test(String(message || ""));
}

// What a finished set of check runs says: "passed", "failed" or "pending".
export function runsState(runs) {
  if (!runs.length || runs.some((r) => r.status !== "completed")) return "pending";
  return runs.every((r) => OK.includes(r.conclusion)) ? "passed" : "failed";
}

async function actionRuns(base, sha) {
  const got = await gh("GET", `${base}/commits/${sha}/check-runs?per_page=100`);
  return got.check_runs.filter((r) => r.app?.slug === "github-actions");
}

// What a book's default branch says about template version V: "proven" (it has V and its build
// passed), "failed" (the merge of V broke a build that passed just before it), "pending" (V was
// just merged and its build has not finished), or null (it says nothing about V).
async function evidence(st, V) {
  if (st.mainManifest?.template !== V) return null;
  const now = runsState(await actionRuns(st.base, st.head));
  if (now === "passed") return "proven";
  if (!isSyncCommit(st.headMessage)) return null;
  if (now === "pending") return Date.now() - Date.parse(st.headDate || 0) < PENDING_HOURS * 3600e3 ? "pending" : null;
  // A build that already failed before the template arrived (Pages not switched on, say) is not
  // the template's doing.
  const before = st.headParent ? runsState(await actionRuns(st.base, st.headParent)) : "pending";
  return before === "passed" ? "failed" : null;
}

// Whether the open sync pull request is provably nothing but template version V for this book:
// "ok", "wait" (its checks are still running) or "left" (a person must look), with the reason.
async function verifyPr(st, V, bot) {
  const pr = await gh("GET", `${st.base}/pulls/${st.pr}`);
  if (pr.user?.login !== bot) return ["left", `opened by ${pr.user?.login}, not ${bot}`];
  if (pr.head.ref !== BRANCH || pr.head.repo?.full_name?.toLowerCase() !== st.repoName.toLowerCase()) return ["left", "not this repository's template-sync branch"];
  if (pr.base.ref !== st.defaultBranch) return ["left", `targets ${pr.base.ref}`];
  if (!st.mainManifest) return ["left", "first sync: there is no record to tell template changes from edits made here"];
  const edited = st.plan.filter((p) => p.status === "edited").map((p) => p.file);
  if (edited.length) return ["left", `edited in this repository since the last sync: ${edited.join(", ")}`];
  const commits = await gh("GET", `${st.base}/pulls/${st.pr}/commits?per_page=100`);
  if (commits.length !== 1 || commits[0].author?.login !== bot) return ["left", "has commits not made by the template sync"];
  if (commits[0].parents?.[0]?.sha !== st.head || commits[0].sha !== pr.head.sha) return ["wait", `not on ${st.defaultBranch}'s latest commit`];
  const changed = await gh("GET", `${st.base}/pulls/${st.pr}/files?per_page=100`);
  const allowed = new Set([...MANAGED_FILES, MANIFEST]);
  const stray = changed.filter((f) => !allowed.has(f.filename) || f.previous_filename || f.status === "removed").map((f) => f.filename);
  if (stray.length || changed.length >= 100) return ["left", `changes files outside the template: ${stray.join(", ") || "too many"}`];
  const hc = await gh("GET", `${st.base}/git/commits/${pr.head.sha}`);
  const bb = await treeBlobs(st.base, hc.tree.sha);
  const differ = Object.entries(st.files).filter(([f, t]) => bb[f] !== blobSha(t)).map(([f]) => f);
  if (differ.length) return ["left", `not the template's output: ${differ.join(", ")}`];
  if (!bb[MANIFEST] || parseManifest(await blobText(st.base, bb[MANIFEST]))?.template !== V) return ["wait", "from an older template version"];
  const checks = runsState(await actionRuns(st.base, pr.head.sha));
  if (checks === "pending") return ["wait", "checks still running"];
  if (checks === "failed") return ["left", "its checks failed"];
  return ["ok", "verified"];
}

// Which verified pull requests to merge now.  books: [{id, evidence, pr}] where pr is "ok",
// "wait", "left" or null.  Each template version is merged in one book first (the canary:
// site.yml template_canary when it has a pull request, else the first by id), and everywhere
// else once some book has proven it; a failed build stops every merge.
export function stagePlan(books, canary) {
  const failed = books.filter((b) => b.evidence === "failed").map((b) => b.id);
  const waiting = books.filter((b) => b.pr === "wait").map((b) => b.id);
  if (failed.length) return { halt: failed, merge: [], waitingOn: [], note: `halted: ${failed.join(", ")} failed to build after the template merged` };
  const ready = books.filter((b) => b.pr === "ok").map((b) => b.id);
  const proven = books.filter((b) => b.evidence === "proven").map((b) => b.id);
  if (proven.length) return { merge: ready, waitingOn: waiting, note: `template proven on ${proven[0]}` };
  const pending = books.filter((b) => b.evidence === "pending").map((b) => b.id);
  if (pending.length) return { merge: [], waitingOn: pending, note: `waiting for ${pending[0]}'s build` };
  const preferred = books.find((b) => b.id === canary && b.pr);
  if (preferred && preferred.pr === "wait") return { merge: [], waitingOn: [canary], note: `waiting for the canary ${canary}` };
  const pick = preferred?.pr === "ok" ? canary : [...ready].sort()[0];
  if (pick) return { merge: [pick], canary: pick, waitingOn: [pick], note: `canary: ${pick}` };
  return { merge: [], waitingOn: waiting.slice(0, 1), note: waiting.length ? `waiting for ${waiting[0]}'s checks` : "nothing to merge" };
}

async function leaveForPerson(st, reason) {
  const comments = await ghAll(`${st.base}/issues/${st.pr}/comments`);
  if (comments.some((c) => (c.body || "").includes(LEFT_MARKER))) return;
  await gh("POST", `${st.base}/issues/${st.pr}/comments`, {
    body: `${LEFT_MARKER}\nThe template sync will not merge this by itself: ${reason}. Please look at the diff and merge or close it by hand.\n`,
  });
}

async function haltIssue(site, failed, V) {
  const token = process.env.CATALOG_TOKEN;
  if (!token) return console.log("::warning::CATALOG_TOKEN is not set; no halt issue opened.");
  const { owner, repo } = repoFromEnv();
  const open = await ghAll(`/repos/${owner}/${repo}/issues?state=open`, token);
  if (open.some((i) => (i.body || "").includes(HALT_MARKER) && (i.body || "").includes(`template ${V}`))) return;
  const links = failed.map((id) => `- [${id}](https://github.com/${site.book_org}/${id}/actions)`).join("\n");
  await gh("POST", `/repos/${owner}/${repo}/issues`, {
    title: `Template sync halted: a book failed to build after template ${V}`,
    body: `${HALT_MARKER}\nAfter the template sync merged template ${V}, the build of these books failed where it had passed just before:\n\n${links}\n\n` +
      "No more template pull requests will be merged automatically until that build passes again or a new template version replaces this one. " +
      "Fix the template in the catalog (or the book), then close this issue.\n",
    assignees: site.rights_checker ? [site.rights_checker] : [],
  }, token);
}

// cache: what an earlier pass of this run found for books that have not changed since.
async function autoMerge({ states, site, bot, dryRun, cache = {} }) {
  const V = templateHash();
  const books = [];
  for (const st of states) {
    if (cache[st.id]) { books.push(cache[st.id]); continue; }
    const b = { id: st.id, st, evidence: null, pr: null, why: "" };
    try {
      b.evidence = await evidence(st, V);
      if (st.pr) [b.pr, b.why] = dryRun && !process.env.GITHUB_TOKEN ? ["wait", "dry run without a token"] : await verifyPr(st, V, bot);
    } catch (e) {
      b.error = true;
      b.why = `could not be checked: ${String(e.message).slice(0, 200)}`;
      console.log(`::warning::${st.id}: ${b.why}`);
    }
    if (b.evidence || b.pr) console.log(`  ${st.id}: ${[b.evidence && `default branch ${b.evidence}`, b.pr && `#${st.pr} ${b.pr} (${b.why})`].filter(Boolean).join("; ")}`);
    books.push(b);
  }
  // A book that could not be read might be the one whose build failed, so merge nothing then.
  const unreadable = books.filter((b) => b.error).map((b) => b.id);
  const plan = unreadable.length ? { merge: [], note: `nothing merged: could not check ${unreadable.join(", ")}` } : stagePlan(books, site.template_canary);
  console.log(`Auto-merge (template ${V}): ${plan.note}`);
  if (dryRun) {
    console.log(plan.merge.length ? `would merge: ${plan.merge.join(", ")}` : "would merge nothing");
    return { plan: { ...plan, waitingOn: [] }, books };
  }
  if (plan.halt) {
    console.log(`::error::Template sync halted: ${plan.halt.join(", ")} failed to build after template ${V}`);
    await haltIssue(site, plan.halt, V);
  }
  for (const b of books) {
    if (b.pr === "left") await leaveForPerson(b.st, b.why);
  }
  for (const id of plan.merge) {
    const st = books.find((b) => b.id === id).st;
    const pr = await gh("GET", `${st.base}/pulls/${st.pr}`);
    await gh("PUT", `${st.base}/pulls/${st.pr}/merge`, { sha: pr.head.sha, merge_method: "squash", commit_title: `${TITLE} (#${st.pr})` });
    await maybe("DELETE", `${st.base}/git/refs/heads/${BRANCH}`);
    console.log(`merged ${site.book_org}/${id}#${st.pr}${plan.canary ? " (canary)" : ""}`);
  }
  return { plan, books };
}

// GitHub runs hourly schedules only every few hours, so one run sees a rollout through: it
// keeps checking the books it is waiting on (the canary's checks, then its build, then the
// rest's checks) until nothing is left to wait for or its time is up (the App's token lasts an
// hour).  Whatever is left, the next run picks up.
const WAIT_MINUTES = Number(process.env.TEMPLATE_SYNC_WAIT_MINUTES ?? 45);
const POLL_SECONDS = Number(process.env.TEMPLATE_SYNC_POLL_SECONDS ?? 120);

async function rollout({ states, inputs, site, bot, sync }) {
  const deadline = Date.now() + WAIT_MINUTES * 60e3;
  let { plan, books } = await autoMerge({ states, site, bot });
  while (plan.waitingOn?.length && Date.now() + POLL_SECONDS * 1e3 < deadline) {
    await new Promise((r) => setTimeout(r, POLL_SECONDS * 1e3));
    const again = new Set([...plan.waitingOn, ...plan.merge]);
    console.log(`Checking again: ${[...again].join(", ")}`);
    for (const id of again) {
      const i = states.findIndex((st) => st.id === id);
      const { msg, state } = await sync(inputs[id]);
      if (msg && !/already up to date/.test(msg)) console.log(`${site.book_org}/${id}: ${msg}`);
      if (state && i >= 0) states[i] = state;
    }
    const cache = Object.fromEntries(books.filter((b) => !again.has(b.id)).map((b) => [b.id, b]));
    ({ plan, books } = await autoMerge({ states, site, bot, cache }));
  }
  if (plan.waitingOn?.length) console.log(`Still waiting on ${plan.waitingOn.join(", ")}; the next run carries on.`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
  const { records, site } = loadRaw();
  const org = site.book_org;
  if (!org) throw new Error("site.yml has no book_org");
  const version = process.env.GITHUB_SHA || null;
  const template = templateHash();
  const wanted = records.map((r) => r.data).filter((r) => r.survey?.done && (!only || r.id === only));
  let failed = 0;
  const states = [];
  const inputs = {};
  const sync = (input) => syncRepo({ org, site, version, template, dryRun, ...input });
  for (const record of wanted) {
    const surveyFile = path.join(ROOT, "surveys", `${record.id}.yml`);
    const survey = fs.existsSync(surveyFile) ? fs.readFileSync(surveyFile, "utf8") : null;
    inputs[record.id] = { record, survey };
    try {
      const { msg, state } = await sync(inputs[record.id]);
      if (state) states.push(state);
      console.log(`${org}/${record.id}: ${msg}`);
    } catch (e) {
      failed++;
      // Workflow files need the App's Workflows permission; GitHub refuses the commit without it.
      console.log(`::error::${org}/${record.id}: ${String(e.message).slice(0, 300)}`);
    }
  }
  console.log(`${wanted.length} book repository(ies) checked against the template ${template} (${MANAGED_FILES.length} files each)${failed ? `; ${failed} failed` : ""}`);
  // Staging needs every book's evidence, so a run for one book, or one where a book could not
  // be read, merges nothing.
  const bot = process.env.TEMPLATE_SYNC_BOT;
  if (args.includes("--no-merge") || process.env.TEMPLATE_SYNC_AUTOMERGE === "off") console.log("Auto-merge is off.");
  else if (!bot && !dryRun) console.log("::notice::TEMPLATE_SYNC_BOT is not set; nothing is merged.");
  else if (only || failed) console.log(`Auto-merge skipped (${only ? "--only" : "a book could not be read"}).`);
  else if (dryRun) await autoMerge({ states, site, bot, dryRun });
  else await rollout({ states, inputs, site, bot, sync });
  if (failed) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
