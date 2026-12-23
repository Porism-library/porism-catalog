import { test } from "node:test";
import assert from "node:assert/strict";
import { formFields, parseReport, reportJobs, reportRepo, reportJobLines, REPORT_PRIORITY } from "../scripts/reports.mjs";
import { reviewJobs, reviewTarget, mergeDecision } from "../scripts/reviews.mjs";

const form = (kind, entry, page = "_No response_") => [
  "### What kind of problem?", "", kind, "",
  "### Chapter or article", "", entry, "",
  "### Web page", "", page, "",
  "### Where on the page?", "", "§ 12", "",
  "### What is wrong, and what should it be?", "", "It prints ≺, not <.",
].join("\n");
const issue = (number, kind, entry, extra = {}) => ({
  number, html_url: `https://github.com/porism-library/b/issues/${number}`, title: `[report] thing ${number}`,
  state: "open", labels: [{ name: "report" }], body: form(kind, entry), ...extra,
});
const ids = ["preface", "ch1", "ch2"];
const book = { id: "b", contents: [{ id: "ch1", kind: "chapter", title: "One", pages: "1-7" }, { id: "ch2", kind: "chapter", title: "Two" }],
  editions: [{ repo: "https://github.com/porism-library/b" }] };
const base = { book_id: "b", title: "B", priority: 7, repo: "porism-library/b", scan: {}, claim: null };

test("the issue form's fields are read back", () => {
  const f = formFields(form("Figure (missing, wrong, or should be redrawn)", "ch2"));
  assert.equal(f["Chapter or article"], "ch2");
  assert.equal(f["Web page"], "");
  assert.equal(f["Where on the page?"], "§ 12");
});

test("reports become one fix job and one figure job per entry", () => {
  const reports = [
    issue(4, "Transcription error (a word, symbol or formula differs from the original)", "ch1"),
    issue(9, "Display (formula or page renders badly, a link is broken)", "ch1"),
    issue(5, "Figure (missing, wrong, or should be redrawn)", "ch2"),
    issue(6, "Something else", "ch2"),
    issue(7, "Transcription error (a word, symbol or formula differs from the original)", "_No response_"),
    issue(8, "Transcription error (a word, symbol or formula differs from the original)", "ch2", { labels: [{ name: "report" }, { name: "not-planned" }] }),
    issue(10, "Transcription error (a word, symbol or formula differs from the original)", "ch2", { pull_request: {} }),
    issue(11, "Transcription error (a word, symbol or formula differs from the original)", "ch2", { labels: [] }),
  ].map((i) => parseReport(i, ids));
  const { jobs, forPerson } = reportJobs(book, reports, base);
  assert.deepEqual(jobs.map((j) => [j.job_id, j.kind, j.reports.map((r) => r.number)]),
    [["b/ch1/fix-4", "fix", [4]], ["b/ch2/figures-5", "figures", [5]]]);
  assert.equal(jobs[0].priority, REPORT_PRIORITY + 7);
  assert.equal(jobs[0].entry_title, "One");
  assert.equal(jobs[0].repo, "porism-library/b");
  assert.deepEqual(forPerson.map((r) => r.number).sort(), [6, 7, 9]);
  const text = reportJobLines(jobs[0]).join("\n");
  assert.ok(text.includes("<!-- porism-reports: 4 -->") && text.includes("porism-library/b#4") && text.includes("fix/ch1"));
  assert.ok(reportJobLines(jobs[1]).join("\n").includes("`figures/ch2`"));
});

test("a report from an entry's own page needs no entry field", () => {
  const r = parseReport({ ...issue(3, "Transcription error", ""), body: form("Transcription error", "", "https://x.github.io/b/ch2.html") }, ids);
  assert.equal(r.entry, "ch2");
});

test("only an edition in the book organization takes reports", () => {
  assert.equal(reportRepo(book, "porism-library"), "porism-library/b");
  assert.equal(reportRepo({ id: "b", editions: [{ repo: "https://github.com/porism-library/pdf-to-pretext/tree/x" }] }, "porism-library"), null);
  assert.equal(reportRepo(book, null), null);
});

test("a submitted fix gets a review job, and the bot merges it from fix/<entry>", () => {
  const PR = "https://github.com/porism-library/b/pull/12";
  const queue = [{ job_id: "b/ch1/fix-4", kind: "fix", book_id: "b", entry_id: "ch1", priority: 2007 }];
  const claims = { "b/ch1/fix-4": { issue: 30, claim: { by: "ann", status: "submitted", pr: PR } } };
  const [rj] = reviewJobs(queue, claims);
  assert.equal(rj.job_id, "b/ch1/fix-4/review");
  assert.equal(rj.of_fix, true);
  const t = reviewTarget(rj.job_id);
  assert.deepEqual(t, { bookId: "b", entryId: "ch1", of: "fix", jobId: "b/ch1/fix-4", branch: "fix/ch1", record: "transcription/review/ch1-fix-4.yml" });
  assert.equal(reviewTarget("b/ch1/review").branch, "entry/ch1");
  assert.equal(reviewTarget("b/ch1/other/review"), null);
  const args = {
    job: { book_id: "b", entry_id: "ch1", of: t.of, branch: t.branch, record: t.record }, site: { book_org: "porism-library" },
    entryClaim: { status: "submitted", by: "ann", pr: PR }, reviewClaim: { status: "submitted", by: "bob", pr: PR },
    pr: { state: "open", merged: false, draft: false, mergeable: true, head: { ref: "fix/ch1", sha: "a" }, base: { ref: "main" } },
    defaultBranch: "main", checkRuns: [{ name: "check", status: "completed", conclusion: "success" }],
    record: "entry: ch1\ndecisions: []\n", files: ["source/entries/ch1.ptx"],
  };
  assert.deepEqual(mergeDecision(args), { merge: true, reasons: [] });
  const wrong = mergeDecision({ ...args, pr: { ...args.pr, head: { ref: "entry/ch1", sha: "a" } }, record: null });
  assert.ok(wrong.reasons.some((r) => r.includes("not fix/ch1")));
  assert.ok(wrong.reasons.some((r) => r.includes("transcription/review/ch1-fix-4.yml")));
});

test("a job keeps its id while its report is open, whatever older question is answered", () => {
  const rep = (number) => ({ number, url: "u", title: "t", kind: "fix", entry: "ch1", where: "" });
  const id = (numbers, open) => reportJobs(book, numbers.map(rep), base, new Set(open)).jobs[0].job_id;
  assert.equal(id([9, 2], []), "b/ch1/fix-2");
  assert.equal(id([9, 2], ["b/ch1/fix-9"]), "b/ch1/fix-9");
  // Its report closed: what is left starts a new job.
  assert.equal(id([12, 11], ["b/ch1/fix-9"]), "b/ch1/fix-11");
});
