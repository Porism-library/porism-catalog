import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewJobs, mergeDecision, mergeComment, parsePr } from "../scripts/reviews.mjs";

const PR = "https://github.com/porism-library/some-book-1900/pull/7";
const site = { book_org: "porism-library" };
const job = { book_id: "some-book-1900", entry_id: "ch2" };
const good = () => ({
  job, site,
  entryClaim: { status: "submitted", by: "ann", pr: PR },
  reviewClaim: { status: "submitted", by: "bob", pr: PR },
  pr: { state: "open", merged: false, draft: false, mergeable: true, head: { ref: "entry/ch2", sha: "abc" }, base: { ref: "main" } },
  defaultBranch: "main",
  checkRuns: [{ name: "check", status: "completed", conclusion: "success" }],
  record: "entry: ch2\ndecisions:\n  - {pdf_page: 23, verdict: fixed}\nsummary: ok\n",
});

test("a submitted entry gets one review job for its pull request", () => {
  const queue = [
    { job_id: "some-book-1900/ch1", kind: "entry", priority: 5, book_id: "some-book-1900", entry_id: "ch1" },
    { job_id: "some-book-1900/ch2", kind: "entry", priority: 5, book_id: "some-book-1900", entry_id: "ch2" },
    { job_id: "other/survey", kind: "survey", priority: 9 },
  ];
  const claims = {
    "some-book-1900/ch1": { issue: 3, claim: { by: "ann", status: "claimed", pr: null } },
    "some-book-1900/ch2": { issue: 4, claim: { by: "ann", status: "submitted", pr: PR } },
    "other/survey": { issue: 5, claim: { by: "ann", status: "submitted", pr: PR } },
  };
  const jobs = reviewJobs(queue, claims);
  assert.equal(jobs.length, 1);
  assert.deepEqual([jobs[0].job_id, jobs[0].kind, jobs[0].pr, jobs[0].transcribed_by, jobs[0].claim],
    ["some-book-1900/ch2/review", "review", PR, "ann", null]);
});

test("the bot merges a reviewed entry whose checks pass", () => {
  assert.deepEqual(mergeDecision(good()), { merge: true, reasons: [] });
  assert.deepEqual(parsePr(PR), { owner: "porism-library", repo: "some-book-1900", number: 7 });
});

test("each missing condition stops the merge and is named", () => {
  const cases = [
    [(g) => { g.reviewClaim.status = "claimed"; }, /not been submitted/],
    [(g) => { g.reviewClaim.pr = PR.replace("/7", "/8"); }, /does not hold the commits/],
    [(g) => { g.reviewClaim.pr = PR.replace("/7", "/8"); g.contains = false; }, /does not hold the commits/],
    [(g) => { g.reviewClaim.pr = g.entryClaim.pr = "https://github.com/mallory/some-book-1900/pull/7"; }, /not in porism-library/],
    [(g) => { g.pr.head.ref = "main-hack"; }, /branch is main-hack/],
    [(g) => { g.pr.base.ref = "gh-pages"; }, /against gh-pages/],
    [(g) => { g.pr.state = "closed"; }, /closed/],
    [(g) => { g.pr.mergeable = false; }, /conflicts/],
    [(g) => { g.checkRuns = []; }, /no check has passed/],
    [(g) => { g.checkRuns = null; }, /Checks: Read-only/],
    [(g) => { g.checkRuns.push({ name: "build", status: "in_progress", conclusion: null }); }, /still running: build/],
    [(g) => { g.checkRuns.push({ name: "build", status: "completed", conclusion: "failure" }); }, /failed: build/],
    [(g) => { g.record = null; }, /no review record/],
    [(g) => { g.record = "entry: ch3\ndecisions: []\n"; }, /is for ch3/],
    [(g) => { g.record = "just words"; }, /cannot be read/],
    [(g) => { g.pr = null; }, /could not be read/],
  ];
  for (const [change, why] of cases) {
    const g = good();
    change(g);
    const d = mergeDecision(g);
    assert.equal(d.merge, false, String(why));
    assert.ok(d.reasons.some((x) => why.test(x)), `${why} not in ${JSON.stringify(d.reasons)}`);
  }
});

test("a review of one's own entry is allowed unless the site says otherwise", () => {
  const g = good();
  g.reviewClaim.by = "ann";
  assert.equal(mergeDecision(g).merge, true);
  g.site = { ...site, review: { allow_self: false } };
  assert.match(mergeDecision(g).reasons[0], /someone else/);
});

test("an already merged pull request is not an error", () => {
  const g = good();
  g.pr.merged = true;
  g.pr.state = "closed";
  const d = mergeDecision(g);
  assert.equal(d.already, true);
  assert.match(mergeComment(d, { pr: PR, by: "bob" }), /already merged/);
  assert.match(mergeComment({ merged: true }, { pr: PR, by: "bob" }), /Merged/);
  assert.match(mergeComment({ reasons: ["x"] }, { pr: PR, by: "bob" }), /Not merged yet[\s\S]*- x[\s\S]*\/check/);
});

test("a reviewer's own pull request counts when it holds the entry's commits", () => {
  const g = good();
  g.reviewClaim.pr = PR.replace("/7", "/8");
  g.contains = true;
  assert.deepEqual(mergeDecision(g), { merge: true, reasons: [], supersedes: PR });
});
