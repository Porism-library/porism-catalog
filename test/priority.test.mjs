import { test } from "node:test";
import assert from "node:assert/strict";
import { prioritize, raiseFigures, readTargets, entriesPerSurvey, toFinish, DEFAULTS } from "../scripts/priority.mjs";
import { buildQueue, checkCurated, enrich } from "../scripts/lib.mjs";
import { attentionReasons, planAttention, toldReasons, stuckJobs, firstLine } from "../scripts/attention.mjs";

const make = (kind, n, rank = 0, extra = {}) => Array.from({ length: n }, (_, i) => ({ job_id: `${kind}${rank}-${i}`, kind, rank, ...extra }));
const order = (jobs, o) => { const s = prioritize(jobs, o); return [s, [...jobs].sort((a, b) => b.priority - a.priority).map((j) => j.step)]; };
const claimed = (job, status = "claimed") => ({ [job.job_id]: { claim: { by: "a", status } } });

test("with enough of everything, transcription follows the reviews", () => {
  const jobs = [...make("scout", 1), ...make("figures", 1, 0, { figures: { count: 50, settled: 0 } }), ...make("survey", 10, 500), ...make("entry", 30), ...make("review", 1),
    ...make("fix", 1), ...make("review", 1, 1, { of_fix: true }), ...make("figures", 1, 1, { reports: [] }), ...make("skill", 1)];
  const [s, steps] = order(jobs, {});
  assert.deepEqual(s.raised, { surveys: 0, scouts: 0, figures: 0 });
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
    { targets: { ...DEFAULTS, books_to_survey: 0, chapters_to_transcribe: 5, warn_when_reviews_waiting: 3 }, finishUntil: null, errors: [] });
  const until = (day) => readTargets({ keep_ready: { books_to_survey: 1, chapters_to_transcribe: 1 }, warn_when_reviews_waiting: 3, finish_partial_books_until: day });
  assert.equal(until("2027-01-01").finishUntil, "2027-01-01");
  assert.equal(until(new Date("2027-01-01")).finishUntil, "2027-01-01");
  assert.equal(until("January").finishUntil, null);
  assert.equal(until("January").errors.length, 1);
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

test("until the date in priority.yml, partly listed volumes come before surveys and other transcription", () => {
  const finish = toFinish([{ id: "half", partial: true }, { id: "new", partial: false }], "2027-01-01", Date.parse("2026-12-31T23:00:00Z"));
  assert.deepEqual([...finish], ["half"]);
  assert.equal(toFinish([{ id: "half", partial: true }], "2027-01-01", Date.parse("2027-01-01T00:00:00Z")).size, 0);
  assert.equal(toFinish([{ id: "half", partial: true }], null).size, 0);
  // Chapters are short here, so a survey moves up too, but not past the partial book.
  const jobs = [...make("entry", 2, 900, { book_id: "new" }), ...make("survey", 1, 999), ...make("entry", 2, 1, { book_id: "half" }), ...make("review", 1)];
  assert.deepEqual(order(jobs, { finish })[1], ["review", "entry-partial", "entry-partial", "survey-short", "entry", "entry"]);
});

test("a job that stays first for more than a day is reported, and so is the one behind it later", () => {
  const start = Date.parse("2026-12-22T00:00:00Z"), hour = 3600e3;
  const jobs = [["a", 9], ["b", 5], ["c", 5]].map(([job_id, priority]) => ({ job_id, priority, kind: "review", title: "T" }));
  const claims = { a: { issue: 1 }, b: { issue: 3 }, c: { issue: 2 } };
  let text = {};
  // One sync: read the issues' notes, then write them again.
  const sync = (h) => {
    for (const j of jobs) delete j.first_since;
    const out = stuckJobs(jobs, { claims, bodies: (j) => text[j.job_id], now: start + h * hour });
    text = Object.fromEntries(jobs.map((j) => [j.job_id, firstLine(j)]));
    return out.map((s) => s.issue);
  };
  assert.deepEqual(sync(0), []);
  assert.deepEqual(sync(24), []);
  assert.deepEqual(sync(25), [1]);
  assert.ok(text.c && !text.b);                  // equal priority: the lower issue number is next
  assert.deepEqual(sync(50), [1, 2]);
  claims.a.claim = { by: "x" };                  // taken: no longer stuck, and its clock starts over
  assert.deepEqual(sync(51), [2]);
  assert.equal(text.a, null);
  delete claims.a.claim;
  assert.deepEqual(sync(52), []);
});

test("the maintainer's issue names the stuck job", () => {
  const calm = { stock: { reviews: 1, books: 20 }, targets: DEFAULTS };
  const [reason] = attentionReasons(calm, [], [], [{ issue: 384, since: "2026-12-22T03:35:24.000Z", title: "review job, *T*" }]);
  assert.equal(reason.key, "stuck");
  assert.match(reason.text, /taken it:\*\* #384 \(review job, \*T\*, first since 2026-12-22\)/);
});

test("a most-wanted book is surveyed even with plenty of chapters ready, after the partly listed volumes", () => {
  const jobs = [...make("entry", 40, 470), ...make("survey", 5), ...make("survey", 1, 990, { most_wanted: true }),
    ...make("entry", 1, 1, { book_id: "half" }), ...make("review", 1)];
  const [s, steps] = order(jobs, { finish: new Set(["half"]) });
  assert.equal(s.raised.surveys, 0);
  assert.deepEqual(steps.slice(0, 4), ["review", "entry-partial", "survey-wanted", "entry"]);
  assert.equal(steps.filter((x) => x === "survey").length, 5);
});

test("curated.yml can move up one article of a volume", () => {
  const curated = ["a", { volume: "v", article: "Invariante Variationsprobleme" }];
  const record = (done, contents) => ({ id: "v", type: "journal-volume", title: "V", status: "scan-ready", language: "de", published: { year: 1918 },
    rights: { basis: "us-public-domain-by-age" }, scans: [{ provider: "ia", provider_id: "x" }], survey: { done }, contents });
  const raw = { sources: { ia: { name: "IA", fetch: "auto", item_url: "https://e/{id}" } }, curated, msc: {}, cited: [] };
  const queue = (r) => buildQueue([enrich(r, raw)]);
  const [survey] = queue(record(false, []));
  assert.deepEqual([survey.kind, survey.rank, survey.most_wanted], ["survey", 999, true]);
  const article = (id, title) => ({ id, kind: "article", title, status: "wanted", authors: ["E. Noether"] });
  const surveyed = record(true, [article("noether-1918", "Invarianten beliebiger Differentialausdrücke"), article("noether-1918-2", "Invariante Variationsprobleme.")]);
  assert.deepEqual(queue(surveyed).map((j) => [j.entry_id, j.rank]), [["noether-1918-2", 999], ["noether-1918", 0]]);
  assert.deepEqual(checkCurated(curated, [{ id: "a" }, surveyed]), { errors: [], warnings: [] });
  // A title the survey spelled otherwise is a warning; a record that does not exist is an error.
  assert.equal(checkCurated(curated, [{ id: "a" }, record(true, [])]).warnings.length, 1);
  assert.equal(checkCurated([...curated, "b", { volume: "v" }], [{ id: "a" }, record(false, [])]).errors.length, 2);
});

const set = (id, count, rank = 0, settled = 0) => ({ job_id: `${id}/figures`, kind: "figures", rank, figures: { count, settled } });
const DAY = "2026-12-29";
const days = (over = {}) => ({ today: DAY, taken: false, raised: {}, ...over });
const up = (jobs, o) => [...raiseFigures(jobs, o).batches].map((j) => j.job_id);

test("small sets of figures go between partly listed volumes and the most-wanted surveys", () => {
  const jobs = [...make("survey", 1, 999, { most_wanted: true }), set("small", 13), set("big", 21, 999), ...make("entry", 40, 5),
    ...make("entry", 1, 1, { book_id: "half" })];
  const [s, steps] = order(jobs, { finish: new Set(["half"]), days: days() });
  assert.deepEqual(steps.slice(0, 4), ["entry-partial", "figures-small", "survey-wanted", "entry"]);
  assert.equal(steps.at(-1), "figures");                 // the big set waits for the small one
  assert.equal(s.raised.figures, 1);
  assert.deepEqual([jobs[1].figures.batch, jobs[2].figures.batch], [undefined, 20]);
});

test("one batch a day moves up from the bigger sets, the best-ranked book first", () => {
  const sets = () => [set("a", 316, 5), set("b", 83, 900, 80), set("c", 53, 7)];
  const jobs = sets();
  assert.deepEqual(up(jobs, { days: days() }), ["b/figures"]);
  assert.deepEqual([jobs[1].raised_on, jobs[1].figures.batch, jobs[0].figures.batch], [DAY, 3, 20]);
  // Finished or not, it was today's: no other moves up until tomorrow.
  assert.deepEqual(up(sets(), { days: days({ taken: true }) }), []);
  assert.deepEqual(up(sets(), {}), []);
  // One left from yesterday stays up, claimed or not, and today's waits for it.
  const left = days({ raised: { "c/figures": "2026-12-28" } });
  const claim = (status) => ({ "c/figures": { claim: { by: "x", status } } });
  for (const claims of [{}, claim("claimed")]) {
    const again = sets();
    assert.deepEqual(up(again, { days: left, claims }), ["c/figures"]);
    assert.equal(again[2].raised_on, "2026-12-28");
  }
  // Once handed in, it no longer holds up the next day's.
  assert.deepEqual(up(sets(), { days: left, claims: claim("submitted") }), ["b/figures", "c/figures"]);
  // A set somebody already works on is not moved up.
  assert.deepEqual(up(sets(), { days: days(), claims: { "b/figures": { claim: { by: "x", status: "claimed" } } } }), ["c/figures"]);
});

test("priority.yml: the figures settings", () => {
  const read = (figures) => readTargets({ keep_ready: { books_to_survey: 1, chapters_to_transcribe: 1 }, warn_when_reviews_waiting: 3, figures });
  assert.equal(read({ small_set: 0, daily_batch: 40 }).targets.daily_batch, 40);
  assert.equal(read({ small_set: 0, daily_batch: 40 }).errors.length, 0);
  assert.equal(read({ small_set: 5, daily_batch: 0 }).errors.length, 1);
  assert.equal(read({ small_set: 5 }).errors.length, 1);
});

test("a figures job a worker gave back does not hold up the daily batch", () => {
  const jobs = () => [set("small", 1), set("a", 50, 5), set("b", 50, 4)];
  assert.deepEqual(up(jobs(), { days: days() }), []);
  assert.deepEqual(up(jobs(), { days: days({ givenBack: new Set(["small/figures"]) }) }), ["a/figures"]);
  const stuck = { raised: { "a/figures": "2026-12-28" }, givenBack: new Set(["small/figures", "a/figures"]) };
  assert.deepEqual(up(jobs(), { days: days(stuck) }), ["a/figures", "b/figures"]);
});
