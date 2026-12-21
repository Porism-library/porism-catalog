// Runs after the claim bot on every comment on a review job's issue.  When the review has
// been submitted, merges the entry's pull request as the organization's GitHub App if
// everything in reviews.mjs's mergeDecision holds; otherwise says on the issue what is
// missing.  Workers need no right to merge, and nobody merges by hand.
//   GITHUB_TOKEN  the workflow's token (this repository's issues)
//   BOOK_TOKEN    an installation token of the App (Contents and Pull requests: write, Checks:
//                 read, on the book repositories).  Without it the bot only reports.
import fs from "node:fs";
import { loadRaw } from "./lib.mjs";
import { repoFromEnv, gh, ghAll, issueComments } from "./github.mjs";
import { replay, claimRule, LEASE_HOURS } from "./claims.mjs";
import { mergeDecision, mergeComment, parsePr, reviewTarget, MERGE_MARKER } from "./reviews.mjs";

const JOB_MARKER = /<!-- porism-job: (\S+) -->/;
const WAIT_TRIES = 20;          // while checks are still running: 20 x 30 s
const WAIT_MS = 30000;

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const issue = event.issue;
const jobId = JOB_MARKER.exec(issue?.body || "")?.[1];
const target = reviewTarget(jobId);
if (!issue || !issue.labels.some((l) => l.name === "job:review") || !target) {
  console.log("Not a review job; nothing to do.");
  process.exit(0);
}
const { bookId, entryId } = target;
const r = repoFromEnv();
const { site, reviewers } = loadRaw();
const bookToken = process.env.BOOK_TOKEN || undefined;

const comments = await issueComments(r, issue.number);
const reviewClaim = replay(comments.filter((c) => !c.isBot), new Date(), LEASE_HOURS, claimRule("review", reviewers)).state;
if (reviewClaim.status !== "submitted") {
  console.log(`#${issue.number}: ${reviewClaim.status}; nothing to merge.`);
  process.exit(0);
}

// The reviewed job's own issue (an entry's, or a fix's) says which pull request was handed in.
const entryJobId = target.jobId;
const jobIssues = await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=all&labels=job:${target.of}`);
const entryIssue = jobIssues.filter((i) => JOB_MARKER.exec(i.body || "")?.[1] === entryJobId)
  .sort((a, b) => b.number - a.number)[0];
const entryClaim = entryIssue
  ? replay((await issueComments(r, entryIssue.number)).filter((c) => !c.isBot), new Date()).state
  : null;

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
  const where = parsePr(reviewClaim.pr);
  let pr = null, defaultBranch = null, checkRuns = [], record = null, files = null;   // checkRuns/files null: unreadable
  let contains = null;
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
        checkRuns = null;      // the App lacks "Checks: read", most likely
        console.log(`could not read the checks: ${String(e.message).slice(0, 200)}`);
      }
      const first = parsePr(entryClaim?.pr);
      if (first && entryClaim.pr !== reviewClaim.pr && first.owner === where.owner && first.repo === where.repo) {
        // The review came as a pull request of its own: it must hold the entry's commits.
        try {
          const entryPr = await gh("GET", `${base}/pulls/${first.number}`, undefined, bookToken);
          const cmp = await gh("GET", `${base}/compare/${entryPr.head.sha}...${pr.head.sha}`, undefined, bookToken);
          contains = ["ahead", "identical"].includes(cmp.status);
        } catch (e) {
          console.log(`could not compare with ${entryClaim.pr}: ${String(e.message).slice(0, 200)}`);
          contains = false;
        }
      }
      try {
        const file = await gh("GET", `${base}/contents/${target.record}?ref=${pr.head.sha}`, undefined, bookToken);
        record = Buffer.from(file.content, "base64").toString("utf8");
      } catch (e) {
        if (!String(e.message).includes(": 404 ")) throw e;
      }
    } catch (e) {
      console.log(`could not read ${reviewClaim.pr}: ${String(e.message).slice(0, 200)}`);
      pr = null;
    }
  }
  return { pr, where, decision: mergeDecision({ job: { book_id: bookId, entry_id: entryId, of: target.of, branch: target.branch, record: target.record }, site, reviewers, entryClaim, reviewClaim, pr, defaultBranch, checkRuns, record, contains, files }) };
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
      commit_title: `Merge ${target.of === "fix" ? `the fix to ${entryId}` : entryId} after AI review (#${where.number})`,
    }, bookToken);
    result.merged = true;
    const first = parsePr(decision.supersedes);
    if (first) {
      // The entry's first pull request is now part of main through the reviewed one.
      try {
        await gh("POST", `/repos/${first.owner}/${first.repo}/issues/${first.number}/comments`,
          { body: `Merged through #${where.number}, which holds these commits and the review's corrections. Thank you.` }, bookToken);
        await gh("PATCH", `/repos/${first.owner}/${first.repo}/pulls/${first.number}`, { state: "closed" }, bookToken);
      } catch (e) {
        console.log(`could not close ${decision.supersedes}: ${String(e.message).slice(0, 200)}`);
      }
    }
  } catch (e) {
    result.merge = false;
    result.reasons = [`GitHub refused the merge: ${String(e.message).slice(0, 300)}`];
  }
}

const body = mergeComment(result, { pr: reviewClaim.pr, by: reviewClaim.by });
const mine = comments.find((c) => c.isBot && c.body.includes(MERGE_MARKER));
if (mine) await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/comments/${mine.id}`, { body });
else await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body });
if (result.merged || result.already) {
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
}
console.log(`#${issue.number}: ${result.merged ? "merged" : result.already ? "already merged" : "not merged: " + result.reasons.join("; ")}`);
