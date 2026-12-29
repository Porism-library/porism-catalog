// Review jobs, and the rule by which the project's bot merges a reviewed entry.
//
// An entry job ends when its worker comments `/submit <pull request>`.  From then on the
// queue holds a review job for that pull request, which any worker may claim: it reviews
// the transcription against the scan with a fresh session, corrects what it finds, pushes
// the corrections and the record of the review to the pull request, and comments
// `/submit <pull request>` on the review job.  No worker needs the right to merge: the
// catalog's Action, as the organization's GitHub App, merges the pull request when
// everything in mergeDecision holds, and otherwise says what is missing.
import * as yaml from "js-yaml";
import { claimRule, who } from "./claims.mjs";

const PR_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/;

// Owner and repository names are case-insensitive on GitHub, and links come both ways
// ("Porism-library" since the organization's display name changed): compare them lowercased.
export function parsePr(url) {
  const m = PR_URL.exec(url || "");
  return m ? { owner: m[1].toLowerCase(), repo: m[2].toLowerCase(), number: Number(m[3]) } : null;
}

export const reviewJobId = (entryJobId) => `${entryJobId}/review`;

// Jobs whose pull requests get a review job: entries, and fixes answering readers' reports
// (scripts/reports.mjs).
const REVIEWED_KINDS = new Set(["entry", "fix"]);

// What a review job reviews, from its id: `<book>/<entry>/review` reviews an entry's
// transcription, from the branch entry/<entry>, and records the review in
// transcription/review/<entry>.yml; `<book>/<entry>/fix-<n>/review` reviews a fix, from the
// branch fix/<entry>, recorded in transcription/review/<entry>-fix-<n>.yml.
export function reviewTarget(reviewJobIdText) {
  const parts = String(reviewJobIdText || "").split("/");
  if (parts.at(-1) !== "review" || parts.length < 3 || parts.length > 4) return null;
  const [bookId, entryId] = parts;
  const fix = parts.length === 4 ? parts[2] : null;
  if (fix !== null && !/^fix-\d+$/.test(fix)) return null;
  return {
    bookId,
    entryId,
    of: fix ? "fix" : "entry",
    jobId: parts.slice(0, -1).join("/"),
    branch: fix ? `fix/${entryId}` : `entry/${entryId}`,
    record: `transcription/review/${fix ? `${entryId}-${fix}` : entryId}.yml`,
  };
}

// queue: the entry jobs (from buildQueue); claims: { job_id: { issue, claim } } as sync-jobs
// reads them.  One review job per entry job whose work was submitted with a pull request.
export function reviewJobs(queue, claims) {
  const have = new Set(queue.map((j) => j.job_id));
  const out = [];
  for (const job of queue) {
    if (!REVIEWED_KINDS.has(job.kind)) continue;
    const claim = claims[job.job_id]?.claim;
    if (!claim || claim.status !== "submitted" || !parsePr(claim.pr)) continue;
    const id = reviewJobId(job.job_id);
    if (have.has(id)) continue;
    out.push({ ...job, job_id: id, kind: "review", issue: null, claim: null, pr: claim.pr, transcribed_by: claim.by,
      ...(job.kind === "fix" ? { of_fix: true } : {}) });
  }
  return out;
}

// Where the pull request handed in for a job stands, and so what the sync does with the job:
//   { state: "open" }           it gets a review job
//   { state: "reopen", why }    it can never be merged: the job goes back to the queue
//   { state: "wait" }           merged, or closed within the hour (it may be reopened, or the
//                               reviewer's own pull request was just merged in its place)
// pr: from the API, or null when the repository has no such pull request.
export const CLOSED_FOR_MS = 3600 * 1000;
export function submission({ url, repo, pr, now = Date.now() }) {
  const at = parsePr(url);
  if (repo && at && `${at.owner}/${at.repo}` !== repo.toLowerCase()) return { state: "reopen", why: `${url} is not in the volume's repository, ${repo}` };
  if (!pr) return { state: "reopen", why: `there is no pull request at ${url}` };
  if (pr.state === "open") return { state: "open" };
  if (!pr.merged && now - Date.parse(pr.closed_at) > CLOSED_FOR_MS) return { state: "reopen", why: `${url} was closed without being merged` };
  return { state: "wait" };
}

// A scout's batch is done when its pull request is merged, but a book whose scan could not be
// downloaded just then stays `new` in backlog.csv.  When that is the book the batch is named after,
// the same job is wanted again, and its submitted issue has no way back.  Returns why it starts over, or
// null.  A run that began before the merge still sees the old backlog, so give it a while.  A pull
// request closed without merging is a person's no, and stays one.
export const MERGED_FOR_MS = 20 * 60 * 1000;
export function scoutAgain(pr, now = Date.now()) {
  return pr?.merged && now - Date.parse(pr.merged_at) > MERGED_FOR_MS
    ? `${pr.html_url} was merged and left some of its books for later` : null;
}

// Whether the bot merges, and if not, why.  Everything it looks at is passed in:
//   job           { book_id, entry_id } of the review job; for a fix's review also branch and record
//                 (reviewTarget), which default to an entry's
//   site          site.yml (book_org; review.allow_self, default true)
//   entryClaim    the entry job's claim state (replayed): its submitted pull request
//   reviewClaim   the review job's claim state (replayed): submitted, by whom, which pull request
//   pr            the pull request, from the API (state, merged, draft, head.ref, head.sha, base.ref, mergeable)
//   defaultBranch the book repository's default branch
//   checkRuns     the check runs on the pull request's head commit; null when they could not be read
//   record        the text of transcription/review/<entry>.yml at the head commit, or null
//   contains      when the review names another pull request than the entry's: whether its
//                 head holds the entry pull request's head commit (true), or not, or unknown
//   files         the names of the files the pull request changes; null when they could not be read
export function mergeDecision({ job, site, reviewers = null, entryClaim, reviewClaim, pr, defaultBranch, checkRuns, record, contains = null, files }) {
  const reasons = [];
  const no = (r) => reasons.push(r);
  const where = parsePr(reviewClaim?.pr);
  if (reviewClaim?.status !== "submitted" || !where) no("the review job has not been submitted with a pull request link");
  if (entryClaim?.status !== "submitted" || !entryClaim?.pr) no(`the ${job.of === "fix" ? "fix" : "entry"} job has no submitted pull request`);
  else if (reviewClaim?.pr && entryClaim.pr !== reviewClaim.pr && contains !== true) {
    // A reviewer who cannot push to the transcriber's fork hands in a pull request of their
    // own; it counts only if it holds every commit of the entry's pull request.
    no(`the review names ${reviewClaim.pr}, which does not hold the commits of the entry's pull request ${entryClaim.pr}`);
  }
  if (where && (where.owner !== String(site?.book_org).toLowerCase() || where.repo !== String(job.book_id).toLowerCase())) {
    no(`the pull request is not in ${site?.book_org}/${job.book_id}`);
  }
  if (reviewers && reviewClaim?.by && !claimRule("review", reviewers)(reviewClaim.by)) {
    no(`@${reviewClaim.by} is not in reviewers.yml, so a maintainer merges this pull request`);
  }
  if (site?.review?.allow_self === false && reviewClaim?.by && reviewClaim.by === entryClaim?.by) {
    no(`@${reviewClaim.by} transcribed this entry, and a review must come from someone else`);
  }
  if (!pr) {
    no("the pull request could not be read");
    return { merge: false, reasons };
  }
  if (pr.merged) return { merge: false, already: true, reasons: [] };
  if (pr.state !== "open") no("the pull request is closed");
  if (pr.draft) no("the pull request is a draft");
  const branch = job.branch || `entry/${job.entry_id}`;
  const recordPath = job.record || `transcription/review/${job.entry_id}.yml`;
  if (pr.head?.ref !== branch) no(`the pull request's branch is ${pr.head?.ref}, not ${branch}`);
  if (pr.base?.ref !== defaultBranch) no(`the pull request is against ${pr.base?.ref}, not ${defaultBranch}`);
  if (pr.mergeable === false) no("the pull request conflicts with the book's main branch");
  fileReasons(files).forEach(no);
  if (checkRuns === null) no("the bot could not read the pull request's checks (the GitHub App needs the permission Checks: Read-only)");
  const runs = checkRuns || [];
  const pending = runs.filter((r) => r.status !== "completed");
  const failed = runs.filter((r) => r.status === "completed" && !["success", "neutral", "skipped"].includes(r.conclusion));
  if (checkRuns !== null && !runs.some((r) => r.status === "completed" && r.conclusion === "success")) {
    no("no check has passed on the pull request's last commit (the book repository needs its check workflow)");
  }
  if (pending.length) no(`checks still running: ${pending.map((r) => r.name).join(", ")}`);
  if (failed.length) no(`checks failed: ${failed.map((r) => r.name).join(", ")}`);
  let rec = null;
  try {
    rec = record ? yaml.load(record) : null;
  } catch {
    rec = undefined;
  }
  if (rec === null) no(`the pull request has no review record (${recordPath})`);
  else if (rec === undefined || typeof rec !== "object" || !Array.isArray(rec.decisions)) no("the review record cannot be read, or lists no decisions");
  else if (String(rec.entry) !== String(job.entry_id)) no(`the review record is for ${rec.entry}, not ${job.entry_id}`);
  const supersedes = reviewClaim?.pr && entryClaim?.pr && reviewClaim.pr !== entryClaim.pr ? entryClaim.pr : null;
  return { merge: reasons.length === 0, reasons, ...(supersedes ? { supersedes } : {}) };
}

export const MERGE_MARKER = "<!-- porism-merge -->";

export function mergeComment(result, { pr, by }) {
  if (result.merged) return `${MERGE_MARKER}\n**Merged** ${pr} after the review by ${who(by)}. Thank you.`;
  if (result.already) return `${MERGE_MARKER}\n${pr} is already merged.`;
  return [
    MERGE_MARKER,
    `**Not merged yet.** ${pr} was reviewed by @${by}, but:`,
    "",
    ...result.reasons.map((r) => `- ${r}`),
    "",
    "When that is put right, comment `/check` here and the bot looks again; a maintainer can also merge it.",
  ].join("\n");
}

// Figures jobs (scripts/figures.mjs) carry their review inside: each redraw was compared
// with the scan's crop by a fresh agent, and the book's figures.yml records the result.
// The bot merges a submitted figures pull request when it is in order and every figure
// it marks as redrawn has a review with no must-fix finding.
//   job           { book_id, entry_id (a readers' report job) or null }
//   claim         the figures job's claim state (replayed): submitted, by whom, which pull request
//   record        figures.yml at the pull request's head; baseRecord, at the book's main branch
//   files         the names of the files the pull request changes; null when they could not be read
export function figuresMergeDecision({ job, site, reviewers = null, claim, pr, defaultBranch, checkRuns, record, baseRecord, files }) {
  const reasons = [];
  const no = (r) => reasons.push(r);
  const where = parsePr(claim?.pr);
  if (claim?.status !== "submitted" || !where) no("the figures job has not been submitted with a pull request link");
  // Figures pull requests get no review job, so the bot merges only those a reviewer handed in.
  if (reviewers && claim?.by && !claimRule("review", reviewers)(claim.by)) {
    no(`@${claim.by} is not in reviewers.yml, so a maintainer merges this figures pull request`);
  }
  if (where && (where.owner !== String(site?.book_org).toLowerCase() || where.repo !== String(job.book_id).toLowerCase())) {
    no(`the pull request is not in ${site?.book_org}/${job.book_id}`);
  }
  if (!pr) {
    no("the pull request could not be read");
    return { merge: false, reasons };
  }
  if (pr.merged) return { merge: false, already: true, reasons: [] };
  const branch = job.entry_id ? `figures/${job.entry_id}` : "figures/redraw";
  if (pr.state !== "open") no("the pull request is closed");
  if (pr.draft) no("the pull request is a draft");
  if (pr.head?.ref !== branch) no(`the pull request's branch is ${pr.head?.ref}, not ${branch}`);
  if (pr.base?.ref !== defaultBranch) no(`the pull request is against ${pr.base?.ref}, not ${defaultBranch}`);
  if (pr.mergeable === false) no("the pull request conflicts with the book's main branch");
  fileReasons(files).forEach(no);
  checkReasons(checkRuns).forEach(no);
  let head = null, base = {};
  try {
    head = record ? yaml.load(record) : null;
    base = (baseRecord ? yaml.load(baseRecord) : null) || {};
  } catch {
    head = undefined;
  }
  if (head === null) no("the pull request has no figures.yml");
  else if (head === undefined || typeof head?.figures !== "object" || head.figures === null) no("figures.yml cannot be read");
  else {
    const before = base.figures || {};
    for (const [id, f] of Object.entries(head.figures)) {
      if (f?.status !== "redrawn" || JSON.stringify(f) === JSON.stringify(before[id])) continue;
      if (!f.review || f.review.must_fix !== 0) no(`figures.yml records no clean review for the redraw of ${id}`);
    }
  }
  return { merge: reasons.length === 0, reasons };
}

// The book's check workflow runs on pull_request (GitHub blocks pull_request_target in public
// repositories by default since December 2026), so it comes from the pull request's own branch,
// and a pull request that edits .github/ could change what judges it.  The bot therefore never
// merges one that touches .github/; a maintainer looks at those by hand.
export function fileReasons(files) {
  if (!Array.isArray(files)) return ["the bot could not read which files the pull request changes"];
  const own = files.filter((f) => f.startsWith(".github/"));
  return own.length ? [`the pull request changes the repository's own checks or builds (${own.join(", ")}); a maintainer must merge it`] : [];
}

// What the checks on a pull request's head say, as reasons not to merge (none when green).
export function checkReasons(checkRuns) {
  const out = [];
  if (checkRuns === null) {
    out.push("the bot could not read the pull request's checks (the GitHub App needs the permission Checks: Read-only)");
    return out;
  }
  const runs = checkRuns || [];
  const pending = runs.filter((r) => r.status !== "completed");
  const failed = runs.filter((r) => r.status === "completed" && !["success", "neutral", "skipped"].includes(r.conclusion));
  if (!runs.some((r) => r.status === "completed" && r.conclusion === "success")) {
    out.push("no check has passed on the pull request's last commit (the book repository needs its check workflow)");
  }
  if (pending.length) out.push(`checks still running: ${pending.map((r) => r.name).join(", ")}`);
  if (failed.length) out.push(`checks failed: ${failed.map((r) => r.name).join(", ")}`);
  return out;
}

export function figuresMergeComment(result, { pr, by }) {
  if (result.merged) return `${MERGE_MARKER}\n**Merged** ${pr}, the figures redrawn by ${who(by)} and reviewed against the scan. Thank you.`;
  if (result.already) return `${MERGE_MARKER}\n${pr} is already merged.`;
  return [
    MERGE_MARKER,
    `**Not merged yet.** ${pr} (figures by @${by}):`,
    "",
    ...result.reasons.map((r) => `- ${r}`),
    "",
    "When that is put right, comment `/check` here and the bot looks again; a maintainer can also merge it.",
  ].join("\n");
}
