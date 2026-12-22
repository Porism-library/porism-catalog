// Runs after the claim bot on every comment on a figures job's issue.  When the job has been
// submitted, merges its pull request as the organization's GitHub App if everything in
// reviews.mjs's figuresMergeDecision holds; otherwise says on the issue what is missing.
// The review is inside the job (each redraw compared with the scan's crop by a fresh agent,
// recorded in the book's figures.yml), so a figures job gets no review job of its own.
//   GITHUB_TOKEN  the workflow's token (this repository's issues)
//   BOOK_TOKEN    an installation token of the App (Contents and Pull requests: write, Checks:
//                 read, on the book repositories).  Without it the bot only reports.
import fs from "node:fs";
import { loadRaw } from "./lib.mjs";
import { repoFromEnv, gh, issueComments } from "./github.mjs";
import { replay } from "./claims.mjs";
import { figuresMergeDecision, figuresMergeComment, parsePr, MERGE_MARKER } from "./reviews.mjs";

const JOB_MARKER = /<!-- porism-job: (\S+) -->/;
const WAIT_TRIES = 20;          // while checks are still running: 20 x 30 s
const WAIT_MS = 30000;

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const issue = event.issue;
const jobId = JOB_MARKER.exec(issue?.body || "")?.[1];
// <book>/figures, or a readers' report job <book>/<entry>/figures-<n>
const m = /^([^/]+)\/(?:([^/]+)\/)?figures(?:-\d+)?$/.exec(jobId || "");
if (!issue || !issue.labels.some((l) => l.name === "job:figures") || !m) {
  console.log("Not a figures job; nothing to do.");
  process.exit(0);
}
const [, bookId, entryId] = m;
const r = repoFromEnv();
const { site, reviewers } = loadRaw();
const bookToken = process.env.BOOK_TOKEN || undefined;

const comments = await issueComments(r, issue.number);
const claim = replay(comments.filter((c) => !c.isBot), new Date()).state;
if (claim.status !== "submitted") {
  console.log(`#${issue.number}: ${claim.status}; nothing to merge.`);
  process.exit(0);
}

async function fileAt(base, rel, ref) {
  try {
    const file = await gh("GET", `${base}/contents/${rel}?ref=${ref}`, undefined, bookToken);
    return Buffer.from(file.content, "base64").toString("utf8");
  } catch (e) {
    if (String(e.message).includes(": 404 ")) return null;
    throw e;
  }
}

// The names of the files a pull request changes (the API lists at most 3000).
async function prFiles(base, number) {
  const out = [];
  for (let page = 1; page <= 30; page++) {
    const got = await gh("GET", `${base}/pulls/${number}/files?per_page=100&page=${page}`, undefined, bookToken);
    out.push(...got.map((f) => f.filename), ...got.filter((f) => f.previous_filename).map((f) => f.previous_filename));
    if (got.length < 100) break;
  }
  return out;
}

async function look() {
  const where = parsePr(claim.pr);
  let pr = null, defaultBranch = null, checkRuns = [], record = null, baseRecord = null, files = null;
  if (where) {
    const base = `/repos/${where.owner}/${where.repo}`;
    try {
      pr = await gh("GET", `${base}/pulls/${where.number}`, undefined, bookToken);
      defaultBranch = (await gh("GET", base, undefined, bookToken)).default_branch;
      try {
        files = await prFiles(base, where.number);
      } catch (e) {
        files = null;
        console.log(`could not read the changed files: ${String(e.message).slice(0, 200)}`);
      }
      try {
        checkRuns = (await gh("GET", `${base}/commits/${pr.head.sha}/check-runs?per_page=100`, undefined, bookToken)).check_runs;
      } catch (e) {
        checkRuns = null;
        console.log(`could not read the checks: ${String(e.message).slice(0, 200)}`);
      }
      record = await fileAt(base, "figures.yml", pr.head.sha);
      baseRecord = await fileAt(base, "figures.yml", defaultBranch);
    } catch (e) {
      console.log(`could not read ${claim.pr}: ${String(e.message).slice(0, 200)}`);
      pr = null;
    }
  }
  const decision = figuresMergeDecision({ job: { book_id: bookId, entry_id: entryId || null }, site, reviewers, claim, pr,
    defaultBranch, checkRuns, record, baseRecord, files });
  return { pr, where, decision };
}

let { pr, where, decision } = await look();
for (let i = 0; i < WAIT_TRIES && !decision.merge && decision.reasons.length
  && decision.reasons.every((x) => x.startsWith("checks still running") || x.startsWith("no check has passed")) && pr; i++) {
  await new Promise((done) => setTimeout(done, WAIT_MS));
  ({ pr, where, decision } = await look());
}

const result = { ...decision, merged: false };
if (decision.merge && !bookToken) {
  result.merge = false;
  result.reasons = ["everything is in order, but the bot is not set up to merge (the GitHub App's token is missing): a maintainer merges it"];
} else if (decision.merge) {
  try {
    await gh("PUT", `/repos/${where.owner}/${where.repo}/pulls/${where.number}/merge`, {
      merge_method: "merge", sha: pr.head.sha,
      commit_title: `Merge figures redrawn in PreFigure after review (#${where.number})`,
    }, bookToken);
    result.merged = true;
  } catch (e) {
    result.merge = false;
    result.reasons = [`GitHub refused the merge: ${String(e.message).slice(0, 300)}`];
  }
}

const body = figuresMergeComment(result, { pr: claim.pr, by: claim.by });
const mine = comments.find((c) => c.isBot && c.body.includes(MERGE_MARKER));
if (mine) await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/comments/${mine.id}`, { body });
else await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body });
// Closed once merged: if figures are left to try, the next sync opens a fresh job for them.
if (result.merged || result.already) {
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
}
console.log(`#${issue.number}: ${result.merged ? "merged" : result.already ? "already merged" : "not merged: " + result.reasons.join("; ")}`);
