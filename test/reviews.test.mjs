import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewJobs, mergeDecision, mergeComment, parsePr, scoutAgain } from "../scripts/reviews.mjs";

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
  files: ["source/entries/ch2.ptx", "transcription/review/ch2.yml"],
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

import { figuresMergeDecision } from "../scripts/reviews.mjs";

test("figures pull requests merge only with a clean review of every new redraw", () => {
  const site = { book_org: "porism-library" };
  const job = { book_id: "hardy", entry_id: null };
  const claim = { status: "submitted", by: "vol", pr: "https://github.com/porism-library/hardy/pull/9" };
  const pr = { state: "open", merged: false, draft: false, head: { ref: "figures/redraw", sha: "abc" }, base: { ref: "main" }, mergeable: true };
  const green = [{ name: "check", status: "completed", conclusion: "success" }];
  const base = "figures:\n  a: {status: redrawn, review: {must_fix: 0}}\n  b: {status: crop}\n";
  const ok = "figures:\n  a: {status: redrawn, review: {must_fix: 0}}\n  b: {status: redrawn, review: {findings: 2, must_fix: 0}}\n";
  const args = { job, site, claim, pr, defaultBranch: "main", checkRuns: green, record: ok, baseRecord: base, files: ["source/entries/ch1.ptx", "figures.yml"] };
  assert.deepEqual(figuresMergeDecision(args), { merge: true, reasons: [] });
  const dirty = ok.replace("findings: 2, must_fix: 0", "findings: 2, must_fix: 1");
  assert.match(figuresMergeDecision({ ...args, record: dirty }).reasons.join(), /no clean review for the redraw of b/);
  assert.match(figuresMergeDecision({ ...args, record: null }).reasons.join(), /no figures.yml/);
  assert.match(figuresMergeDecision({ ...args, pr: { ...pr, head: { ref: "entry/ch1" } } }).reasons.join(), /not figures\/redraw/);
  // A readers' report job uses its entry's branch.
  const rep = figuresMergeDecision({ ...args, job: { book_id: "hardy", entry_id: "ch2" }, pr: { ...pr, head: { ref: "figures/ch2", sha: "x" } } });
  assert.equal(rep.merge, true);
  assert.match(figuresMergeDecision({ ...args, checkRuns: [] }).reasons.join(), /no check has passed/);
  assert.match(figuresMergeDecision({ ...args, claim: { ...claim, pr: "https://github.com/other/hardy/pull/9" } }).reasons.join(), /not in porism-library\/hardy/);
  // Recording an attempt that redrew nothing merges too, so the next job knows the tries.
  assert.equal(figuresMergeDecision({ ...args, record: base.replace("b: {status: crop}", "b: {status: crop, jobs: 1}") }).merge, true);
});

test("the bot never merges a pull request that touches .github/, or whose files it cannot read", () => {
  const g = good();
  assert.match(mergeDecision({ ...g, files: [...g.files, ".github/workflows/check.yml"] }).reasons.join(), /maintainer must merge/);
  assert.match(mergeDecision({ ...g, files: null }).reasons.join(), /could not read which files/);
  assert.match(mergeDecision({ ...g, files: undefined }).reasons.join(), /could not read which files/);
});

test("the merge bot merges only reviews handed in by a listed reviewer", () => {
  assert.equal(mergeDecision({ ...good(), reviewers: ["bob"] }).merge, true);
  const d = mergeDecision({ ...good(), reviewers: ["someone-else"] });
  assert.equal(d.merge, false);
  assert.ok(d.reasons.some((r) => r.includes("reviewers.yml")));
});

test("pull request links compare owner and repository without case", async () => {
  const { parsePr } = await import("../scripts/reviews.mjs");
  assert.deepEqual(parsePr("https://github.com/Porism-library/Annals-X/pull/43"), { owner: "porism-library", repo: "annals-x", number: 43 });
});

test("a submission that can never be merged sends its job back to the queue", async () => {
  const { submission } = await import("../scripts/reviews.mjs");
  const url = "https://github.com/Porism-library/some-book/pull/2", repo = "porism-library/some-book";
  const now = Date.parse("2026-12-24T12:00:00Z");
  const at = (o, u = url) => submission({ url: u, repo, now, pr: o }).state;
  assert.equal(at({ state: "open" }), "open");
  assert.equal(at({ state: "closed", merged: true, closed_at: "2026-12-20T00:00:00Z" }), "wait");
  assert.equal(at({ state: "closed", merged: false, closed_at: "2026-12-24T11:30:00Z" }), "wait");
  assert.equal(at({ state: "closed", merged: false, closed_at: "2026-12-24T10:00:00Z" }), "reopen");
  assert.equal(at(null), "reopen");
  assert.equal(at({ state: "open" }, "https://github.com/ann/some-book/pull/2"), "reopen");
});

test("a merged scout batch that is still wanted starts over, a refused one does not", () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  const pr = { html_url: PR, state: "closed", merged: true, merged_at: "2027-01-02T11:00:00Z" };
  assert.match(scoutAgain(pr, now), /left some of its books for later/);
  assert.equal(scoutAgain({ ...pr, merged_at: "2027-01-02T11:55:00Z" }, now), null); // this run may have an older backlog
  assert.equal(scoutAgain({ ...pr, merged: false, merged_at: null }, now), null);
  assert.equal(scoutAgain({ ...pr, state: "open", merged: false, merged_at: null }, now), null);
});
