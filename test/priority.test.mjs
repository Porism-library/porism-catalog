import { test } from "node:test";
import assert from "node:assert/strict";
import { prioritize, readTargets, entriesPerSurvey, DEFAULTS } from "../scripts/priority.mjs";
import { attentionReasons, planAttention, toldReasons } from "../scripts/attention.mjs";

const make = (kind, n, rank = 0, extra = {}) => Array.from({ length: n }, (_, i) => ({ job_id: `${kind}${rank}-${i}`, kind, rank, ...extra }));
const order = (jobs, o) => { const s = prioritize(jobs, o); return [s, [...jobs].sort((a, b) => b.priority - a.priority).map((j) => j.step)]; };
const claimed = (job, status = "claimed") => ({ [job.job_id]: { claim: { by: "a", status } } });

test("with enough of everything, transcription follows the reviews", () => {
  const jobs = [...make("scout", 1), ...make("figures", 1), ...make("survey", 10, 500), ...make("entry", 30), ...make("review", 1),
    ...make("fix", 1), ...make("review", 1, 1, { of_fix: true }), ...make("figures", 1, 1, { reports: [] }), ...make("skill", 1)];
  const [s, steps] = order(jobs, {});
  assert.deepEqual(s.raised, { surveys: 0, scouts: 0 });
  assert.deepEqual([...new Set(steps)], ["skill", "report", "review", "entry", "survey", "figures", "scout"]);
  assert.equal(steps.filter((x) => x === "report").length, 3);
});

test("a book's rank only orders jobs within a step", () => {
  const jobs = [...make("survey", 10, 1000), ...make("entry", 30), ...make("review", 1), ...make("entry", 1, 1000)];
  prioritize(jobs);
  const p = (id) => jobs.find((j) => j.job_id === id).priority;
  assert.ok(p("review0-0") > p("entry1000-0") && p("entry1000-0") > p("entry0-0") && p("entry0-0") > p("survey1000-0"));
});

test("just enough surveys move up when chapters run short, best ranked first", () => {
  const jobs = [...make("survey", 20), ...make("survey", 1, 400), ...make("entry", 12)];
  const [s, steps] = order(jobs, { perSurvey: 10 });
  assert.equal(s.raised.surveys, 2);                    // 18 chapters short
  assert.deepEqual(steps.slice(0, 3), ["survey-short", "survey-short", "entry"]);
  assert.equal(jobs.find((j) => j.rank === 400).step, "survey-short");
});

test("work somebody holds fills the gap first", () => {
  const jobs = [...make("survey", 20), ...make("entry", 25)];
  prioritize(jobs, { perSurvey: 10, claims: claimed(jobs[15]) });
  assert.deepEqual(jobs.filter((j) => j.step === "survey-short"), [jobs[15]]);
  // A claimed chapter is no longer ready for anyone else.
  assert.equal(prioritize(jobs, { claims: claimed(jobs[20]) }).stock.chapters, 24);
});

test("scouting moves up when books run short, and proposed books count as supply", () => {
  const jobs = [...make("scout", 3), ...make("survey", 6), ...make("entry", 40)];
  assert.equal(prioritize(jobs).raised.scouts, 1);
  assert.equal(prioritize(jobs, { proposed: 4 }).raised.scouts, 0);
  // A batch that was handed in is in the proposed books already: the next one moves up.
  prioritize(jobs, { proposed: 1, claims: claimed(jobs[0], "submitted") });
  assert.deepEqual(jobs.slice(0, 3).map((j) => j.step), ["scout", "scout-short", "scout"]);
  // Chapters first, then books, when both are short.
  const both = [...make("scout", 1), ...make("survey", 5), ...make("entry", 1)];
  assert.deepEqual(order(both, { perSurvey: 30 })[1].slice(0, 3), ["survey-short", "scout-short", "entry"]);
});

test("priority.yml: bad values are named and the defaults stand in", () => {
  assert.deepEqual(readTargets({ keep_ready: { books_to_survey: 0, chapters_to_transcribe: 5 }, warn_when_reviews_waiting: 3 }),
    { targets: { books_to_survey: 0, chapters_to_transcribe: 5, warn_when_reviews_waiting: 3 }, errors: [] });
  const bad = readTargets({ keep_ready: { books_to_survey: "ten", chapters: 5 }, warn_when_reviews_waiting: 3 });
  assert.deepEqual(bad.targets, { ...DEFAULTS, warn_when_reviews_waiting: 3 });
  assert.equal(bad.errors.length, 3);   // not a number, unknown, missing
  assert.deepEqual(readTargets(null).targets, DEFAULTS);
  assert.equal(entriesPerSurvey([{ survey: { done: true }, contents: Array(3) }, { survey: { done: true }, contents: Array(80) }, { survey: { done: true }, contents: Array(9) }, { contents: Array(2) }]), 9);
});

test("one issue says what needs a person, and closes itself", () => {
  const supply = (reviews, books = 20) => ({ stock: { reviews, books }, targets: DEFAULTS });
  assert.deepEqual(attentionReasons(supply(9), [{ number: 1, books: 4 }]), []);
  const piled = attentionReasons(supply(10), []);
  const opened = planAttention(piled, null);
  assert.equal(opened.action, "open");
  const issue = { body: opened.body };
  assert.equal(planAttention(piled, issue).action, "none");
  // It stays until half the pile is gone.
  assert.equal(attentionReasons(supply(6), [], toldReasons(issue)).length, 1);
  assert.equal(planAttention(attentionReasons(supply(4), [], toldReasons(issue)), issue).action, "close");
  // Only a new reason is worth a comment.
  assert.equal(planAttention(attentionReasons(supply(11), []), issue).comment, null);
  const more = planAttention(attentionReasons(supply(11, 3), [{ number: 7, books: 4 }]), issue);
  assert.match(more.comment, /#7 \(4 books\)/);
  assert.doesNotMatch(more.comment, /review\b.*wait for a review/);
  assert.deepEqual(attentionReasons({ stock: { reviews: 50, books: 20 }, targets: { ...DEFAULTS, warn_when_reviews_waiting: 0 } }, []), []);
});
