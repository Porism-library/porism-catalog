import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decisionKeys, examplesFromRecord, examplesFromFigures, gather, plan, parseLesson, lessonBody,
  lessonTitle, skillJobs, MIN_PLACES,
} from "../scripts/lessons.mjs";
import { claimRule } from "../scripts/claims.mjs";

const book = { id: "dickson-linear-groups-1901", title: "Linear Groups" };
const record = (entry, decisions) => [
  `entry: ${entry}`, "decisions:",
  ...decisions.flatMap((d) => [
    `  - pdf_page: ${d.pdf_page}`, `    where: "${d.where || "§ 1"}"`, `    reviewers: [${(d.reviewers || ["claude"]).join(", ")}]`,
    `    severity: minor`, `    verdict: ${d.verdict}`,
    ...(d.cause ? [`    cause: ${d.cause}`] : []),
    ...(d.glyphs ? [`    glyphs: [${d.glyphs.map((g) => JSON.stringify(g)).join(", ")}]`] : []),
    `    note: "${d.note || "n"}"`,
  ]),
  'summary: "s"',
].join("\n");
const ex = (entry, decisions) => examplesFromRecord(record(entry, decisions),
  { book, repo: `porism-library/${book.id}`, path: `transcription/review/${entry}.yml` });

test("a decision's cause and glyphs make its key", () => {
  assert.deepEqual(decisionKeys({ verdict: "fixed", cause: "glyph", glyphs: ["\\delta", "\\partial"] }),
    [{ key: "transcribe:glyph:\\delta>\\partial", inferred: false }]);
  assert.deepEqual(decisionKeys({ verdict: "fixed", cause: "display" }), [{ key: "transcribe:display", inferred: false }]);
  // One key per reviewer whose finding was a false alarm.
  assert.deepEqual(decisionKeys({ verdict: "rejected", cause: "pretext-limit", reviewers: ["claude", "codex"] }).map((k) => k.key),
    ["review:claude:pretext-limit", "review:codex:pretext-limit"]);
  assert.deepEqual(decisionKeys({ verdict: "question", cause: "glyph" }), []);
  assert.deepEqual(decisionKeys({ verdict: "fixed", cause: "nonsense" }), []);
});

test("records without a cause are grouped by the words of the note", () => {
  assert.deepEqual(decisionKeys({ verdict: "fixed", note: "Flush left after the display; joined." }),
    [{ key: "transcribe:paragraph", inferred: true }]);
  assert.deepEqual(decisionKeys({ verdict: "rejected", reviewers: ["codex"], note: "PreTeXt cannot number a display (30)'." }),
    [{ key: "review:codex:pretext-limit", inferred: true }]);
  assert.deepEqual(decisionKeys({ verdict: "fixed", note: "Something unusual." }), []);
});

test("examples link to the decision's line", () => {
  const [a, b] = ex("ch1", [{ pdf_page: 10, verdict: "fixed", cause: "display" }, { pdf_page: 12, verdict: "fixed", cause: "display" }]);
  assert.match(a.url, /blob\/main\/transcription\/review\/ch1\.yml#L3$/);
  assert.match(b.url, /#L10$/);
  assert.equal(a.place, `${book.id}/ch1`);
});

test("a pattern becomes a lesson only in enough different entries", () => {
  const glyph = { verdict: "fixed", cause: "glyph", glyphs: ["\\delta", "\\partial"] };
  const two = [...ex("ch1", [{ ...glyph, pdf_page: 1 }, { ...glyph, pdf_page: 2 }, { ...glyph, pdf_page: 3 }]), ...ex("ch2", [{ ...glyph, pdf_page: 9 }])];
  assert.equal(MIN_PLACES, 3);
  assert.equal(gather(two).length, 0);
  const three = [...two, ...ex("ch3", [{ ...glyph, pdf_page: 20 }])];
  const [lesson] = gather(three);
  assert.equal(lesson.places, 3);
  assert.equal(lesson.examples.length, 5);
  assert.match(lessonTitle(lesson), /write \\delta where the page prints \\partial \(3 entries, 1 book\)/);
});

test("figures.yml's caught findings are figure lessons", () => {
  const text = [
    "figures:",
    ...["a", "b", "c"].flatMap((f) => [`  ${f}:`, "    entry: ch1", "    review:", "      caught:", "        - kind: style", `          what: "dashed drawn solid ${f}"`]),
  ].join("\n");
  const lessons = gather(examplesFromFigures(text, { book, repo: "o/r" }));
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].key, "figure:style");
});

function lessonIssue(n, lesson, extra = {}) {
  return { number: n, state: "open", title: lessonTitle(lesson), body: lessonBody(lesson), labels: [{ name: "skill-lesson" }], ...extra };
}

test("plan: open, update, leave dropped lessons alone, report recurrences", () => {
  const glyph = { verdict: "fixed", cause: "glyph", glyphs: ["a", "\\alpha"] };
  const old = ["ch1", "ch2", "ch3"].flatMap((e, i) => ex(e, [{ ...glyph, pdf_page: i }]));
  const [lesson] = gather(old);
  assert.equal(plan([lesson], []).create.length, 1);
  const open = parseLesson(lessonIssue(5, lesson));
  assert.equal(open.key, "transcribe:glyph:a>\\alpha");
  assert.equal(open.seen.length, 3);
  assert.equal(plan([lesson], [open]).update.length, 1);
  const dropped = { ...open, state: "closed", state_reason: "not_planned" };
  assert.deepEqual(plan([lesson], [dropped]), { create: [], update: [], recurred: [], waiting: 0 });
  const done = { ...open, state: "closed", state_reason: "completed" };
  assert.equal(plan([lesson], [done]).recurred.length, 0);
  const [later] = gather([...old, ...ex("ch4", [{ ...glyph, pdf_page: 40 }])]);
  const { recurred } = plan([later], [done]);
  assert.equal(recurred.length, 1);
  assert.equal(recurred[0].fresh.length, 1);
  assert.equal(recurred[0].fresh[0].entry, "ch4");
});

test("only accepted, open lessons are skill jobs", () => {
  const glyph = { verdict: "fixed", cause: "glyph", glyphs: ["a", "\\alpha"] };
  const [lesson] = gather(["ch1", "ch2", "ch3"].flatMap((e, i) => ex(e, [{ ...glyph, pdf_page: i }])));
  const accepted = lessonIssue(7, lesson, { labels: [{ name: "skill-lesson" }, { name: "accepted" }] });
  const jobs = skillJobs([lessonIssue(6, lesson), accepted, { ...accepted, number: 8, state: "closed" }]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].job_id, "skill/lesson-7");
  assert.equal(jobs[0].kind, "skill");
});

test("skill jobs, like review jobs, are for reviewers only", () => {
  const rule = claimRule(["job", "job:skill"], ["znorwood2"]);
  assert.equal(rule("ZNorwood2"), true);
  assert.equal(rule("stranger"), false);
  assert.equal(claimRule("skill", ["znorwood2"])("stranger"), false);
  assert.equal(claimRule("entry", ["znorwood2"]), null);
});
