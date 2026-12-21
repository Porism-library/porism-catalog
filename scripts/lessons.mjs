// Skill lessons: mistakes that keep coming back in reviews, gathered from the book
// repositories so that the skills that make transcriptions and figures can learn from them.
//
// Every AI review leaves a record: transcription/review/<entry>.yml in the book repository
// (the fixing agent's decisions on the reviewers' findings) and, for figures, figures.yml
// (what each figure's reviewer caught before the redraw passed).  This module reads those
// records, groups the decisions that share a cause (the same glyph misread, the same kind of
// false alarm, the same figure mistake), and turns each group seen in enough entries into a
// "skill lesson" issue in the catalog.  No AI runs here: the grouping is by the fields the
// fixing agent and the figures job write (`cause`, `glyphs`; `review.caught`), and, for
// records written before those fields existed, by a few phrases of the decision's note.
//
// A person labels a lesson `accepted`; scripts/sync-jobs.mjs then queues a `skill` job, which
// only reviewers' workers may claim.  The worker drafts the change to the skill and opens a
// pull request, which a person merges: no bot ever merges a skill change.
import crypto from "node:crypto";
import * as yaml from "js-yaml";

export const LESSON_LABEL = "skill-lesson";
export const ACCEPTED_LABEL = "accepted";
export const LESSON_MARKER = /<!-- porism-lesson: (\S+) -->/;
export const SEEN_MARKER = /<!-- porism-lesson-seen: ([0-9a-f ]*) -->/;
// A pattern becomes a lesson once it is seen in this many different entries (or figures).
export const MIN_PLACES = 3;
// New lesson issues opened in one run, largest first: the rest wait for the next week.
export const MAX_NEW = 5;
export const MAX_EXAMPLES = 15;

// What the fixing agent writes as a decision's `cause` (the worker's prompts/fix.md).
export const FIXED_CAUSES = {
  glyph: "one symbol transcribed as another",
  ocr: "an OCR-damaged word carried into the text",
  dropped: "text, mathematics or a footnote left out",
  added: "something added that the page does not print",
  mended: "the original silently corrected (a misprint set right, old notation modernised)",
  paragraph: "a paragraph split or joined against the page",
  display: "a display set inline, or inline mathematics set as a display",
  punctuation: "punctuation, quotation marks or dashes wrong",
  markup: "the wrong PreTeXt element or macro",
  structure: "divisions, theorem-like blocks or footnotes structured against the page",
  numbering: "printed numbers or labels kept wrongly",
  reference: "a cross-reference missing, wrong, or not an xref",
  convention: "a rule of the book's conventions.md not followed",
};
export const REJECTED_CAUSES = {
  "already-right": "the transcription already matched the page",
  settled: "the book's conventions or the standing rules already decide it",
  "pretext-limit": "PreTeXt cannot express what was asked",
  misread: "the reviewer read the page wrongly",
};
// The figure reviewer's finding kinds (the worker's prompts/review-figure.md).
export const FIGURE_KINDS = {
  missing: "a part of the figure left out",
  extra: "a part drawn that the figure does not have",
  place: "a part drawn in the wrong place or shape",
  topology: "crossings, contacts or order of curves wrong",
  style: "dashed, dotted or heavy strokes drawn wrongly",
  label: "a label wrong, missing or misplaced",
  annotation: "the figure's description wrong",
};

// Records written before decisions carried a `cause`: a few phrases of the note decide it.
// The first rule that matches wins; a note that matches none is left out of every lesson.
const LEGACY_FIXED = [
  [/\bxref\b|XREF|cross-reference/i, "reference"],
  [/silently|as[- ]printed|kept as printed|misprint/i, "mended"],
  [/flush[- ]left|paragraph indent|new paragraph|joined to the paragraph|merged the two|split the paragraph|starts a new paragraph|continues the paragraph/i, "paragraph"],
  [/\b(?:md|me|mrow)\b|as a display|into a display|display(?:ed)? (?:inline|in-line)|inline .*display/i, "display"],
  [/conventions\.md|as the conventions|following conventions|by the conventions/i, "convention"],
  [/\bomitted|was missing|missing from|left out|dropped|had no\b|now added|was added|added the missing/i, "dropped"],
  [/<q>|<sq>|mdash|ndash|quotation|comma|semicolon|full stop|period\b|colon\b|apostrophe/i, "punctuation"],
  [/\bOCR\b|misspel|typo in the transcription/i, "ocr"],
];
const LEGACY_REJECTED = [
  [/PreTeXt (?:cannot|can't|allows no|does not allow|has no)/i, "pretext-limit"],
  [/conventions|standing rule|the entry rules/i, "settled"],
  [/already|the file (?:has|keeps|says)|transcription (?:has|keeps) /i, "already-right"],
];

function legacyCause(note, rules) {
  for (const [re, cause] of rules) if (re.test(note || "")) return cause;
  return null;
}

// "\\delta" → "δ"-free form for keys: whitespace dropped, so "\\delta " and "\\delta" agree.
const glyphKey = (g) => String(g ?? "").replace(/\s+/g, "");

// The lesson keys one decision counts towards.  ctx: { reviewers } of the decision.
// Returns [{ key, inferred }].
export function decisionKeys(d) {
  if (!d || typeof d !== "object") return [];
  const verdict = String(d.verdict || "");
  const given = d.cause ? String(d.cause).trim().toLowerCase() : null;
  if (verdict === "fixed") {
    const cause = given && FIXED_CAUSES[given] ? given : given ? null : legacyCause(d.note, LEGACY_FIXED);
    if (!cause) return [];
    if (cause === "glyph" && Array.isArray(d.glyphs) && d.glyphs.length === 2 && d.glyphs.every((g) => glyphKey(g))) {
      return [{ key: `transcribe:glyph:${glyphKey(d.glyphs[0])}>${glyphKey(d.glyphs[1])}`, inferred: false }];
    }
    return [{ key: `transcribe:${cause}`, inferred: !given }];
  }
  if (verdict === "rejected") {
    const cause = given && REJECTED_CAUSES[given] ? given : given ? null : legacyCause(d.note, LEGACY_REJECTED);
    if (!cause) return [];
    const who = (Array.isArray(d.reviewers) ? d.reviewers : []).map((r) => String(r).toLowerCase()).filter(Boolean);
    return [...new Set(who)].map((r) => ({ key: `review:${r}:${cause}`, inferred: !given }));
  }
  return [];
}

// A decision's line in its record, for a link straight to it.
function lineOf(lines, d, from) {
  const page = d.pdf_page;
  for (let i = from; i < lines.length; i++) {
    if (new RegExp(`^\\s*-\\s*pdf_page:\\s*${page}\\b`).test(lines[i])) return i;
  }
  return -1;
}

const shortHash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);

// A review record (transcription/review/<entry>.yml) as examples.
// book: { id, title }, repo: "org/name", path: file path in the repository.
export function examplesFromRecord(text, { book, repo, path, ref = "main" }) {
  let data;
  try { data = yaml.load(text); } catch { return []; }
  if (!data || typeof data !== "object") return [];
  const entry = String(data.entry || path.split("/").pop().replace(/\.yml$/, ""));
  const lines = text.split("\n");
  const out = [];
  let at = 0;
  for (const d of data.decisions || []) {
    const keys = decisionKeys(d);
    const line = lineOf(lines, d, at);
    if (line >= 0) at = line + 1;
    if (!keys.length) continue;
    const id = shortHash(`${book.id}/${entry}/${d.pdf_page}/${d.where}/${d.note}`);
    for (const { key, inferred } of keys) {
      out.push({
        key, inferred, id, book: book.id, book_title: book.title, entry, place: `${book.id}/${entry}`,
        pdf_page: d.pdf_page, where: d.where ? String(d.where) : "", note: d.note ? String(d.note) : "",
        glyphs: d.glyphs, severity: d.severity,
        url: `https://github.com/${repo}/blob/${ref}/${path}${line >= 0 ? `#L${line + 1}` : ""}`,
      });
    }
  }
  return out;
}

// A book's figures.yml as examples: every must-fix finding a figure's reviewer caught.
export function examplesFromFigures(text, { book, repo, ref = "main" }) {
  let data;
  try { data = yaml.load(text); } catch { return []; }
  const out = [];
  for (const [fid, f] of Object.entries(data?.figures || {})) {
    for (const c of f?.review?.caught || []) {
      const kind = String(c?.kind || "").toLowerCase();
      if (!FIGURE_KINDS[kind]) continue;
      out.push({
        key: `figure:${kind}`, inferred: false, id: shortHash(`${book.id}/${fid}/${kind}/${c.what}`),
        book: book.id, book_title: book.title, entry: f.entry || "", place: `${book.id}/${fid}`,
        figure: fid, original: f.original || fid, where: c.where ? String(c.where) : "",
        note: c.what ? String(c.what) : "",
        url: `https://github.com/${repo}/blob/${ref}/figures.yml`,
      });
    }
  }
  return out;
}

// Examples grouped into lessons: those seen in at least MIN_PLACES entries (or figures).
export function gather(examples, minPlaces = MIN_PLACES) {
  const groups = new Map();
  for (const e of examples) {
    if (!groups.has(e.key)) groups.set(e.key, []);
    groups.get(e.key).push(e);
  }
  const lessons = [];
  for (const [key, list] of groups) {
    const places = new Set(list.map((e) => e.place));
    if (places.size < minPlaces) continue;
    lessons.push({ key, examples: list, places: places.size, books: new Set(list.map((e) => e.book)).size });
  }
  return lessons.sort((a, b) => b.places - a.places || a.key.localeCompare(b.key));
}

// What a lesson is about, in words, and where a change would go.
export function describe(key) {
  const [stage, a, b] = key.split(":");
  if (stage === "transcribe") {
    if (a === "glyph") {
      const [was, now] = String(b || "").split(">");
      return {
        title: `transcriptions write ${was} where the page prints ${now}`,
        what: `The transcriber wrote \`${was}\` where the page prints \`${now}\`; reviewers caught it and the fixing agent corrected it.`,
        targets: ["porism-library/pdf-to-pretext: skill/pdf-to-pretext/references/pitfalls.md",
          "porism-library/porism-worker: theon/prompts/entry.md"],
      };
    }
    return {
      title: `transcriptions: ${FIXED_CAUSES[a] || a}`,
      what: `Fixes made after review where the transcription had ${FIXED_CAUSES[a] || a}.`,
      targets: ["porism-library/pdf-to-pretext: skill/pdf-to-pretext/references/pitfalls.md (or another file of the skill)",
        "porism-library/porism-worker: theon/prompts/entry.md (Porism's own rules)"],
    };
  }
  if (stage === "review") {
    const who = a === "checks" ? "the worker's own checks" : `${a}'s reviews`;
    return {
      title: `false alarms in ${who}: ${REJECTED_CAUSES[b] || b}`,
      what: `Findings from ${who} that the fixing agent rejected because ${REJECTED_CAUSES[b] || b}. Each costs a check on the page image.`,
      targets: a === "checks"
        ? ["porism-library/porism-worker: theon/freechecks.py"]
        : ["porism-library/porism-worker: theon/prompts/review.md"],
    };
  }
  if (stage === "figure") {
    return {
      title: `figure redraws: ${FIGURE_KINDS[a] || a}`,
      what: `Must-fix findings of the figure reviewer: ${FIGURE_KINDS[a] || a}. Each sent the drawer back for another round.`,
      targets: ["the figure-redraw skill (porism-library/prefigure-redraw, or theon/skills/figure-redraw/SKILL.md in porism-worker before it moved)",
        "porism-library/porism-worker: theon/prompts/figure.md"],
    };
  }
  return { title: key, what: key, targets: [] };
}

export function lessonTitle(lesson) {
  const d = describe(lesson.key);
  return `[skill lesson] ${d.title} (${lesson.places} ${lesson.key.startsWith("figure:") ? "figures" : "entries"}, ${lesson.books} book${lesson.books === 1 ? "" : "s"})`;
}

function exampleLine(e) {
  const at = e.figure ? `${e.original}` : `${e.entry}, PDF p. ${e.pdf_page}`;
  const where = e.where ? `, ${e.where}` : "";
  const note = e.note.replace(/\s+/g, " ").trim();
  return `- [${e.book} ${at}](${e.url})${where}: ${note.length > 300 ? note.slice(0, 297) + "..." : note}`;
}

// Examples spread across places: the first example of each place, then the second, ..., so
// that the issue shows the range of the pattern rather than one entry's run of it.
function spread(examples, n) {
  const byPlace = new Map();
  for (const e of examples) {
    if (!byPlace.has(e.place)) byPlace.set(e.place, []);
    byPlace.get(e.place).push(e);
  }
  const out = [];
  for (let i = 0; out.length < n; i++) {
    let any = false;
    for (const list of byPlace.values()) {
      if (list[i] && out.length < n) { out.push(list[i]); any = true; }
    }
    if (!any) break;
  }
  return out;
}

export function lessonBody(lesson, seen = null) {
  const d = describe(lesson.key);
  const ids = [...new Set(seen ?? lesson.examples.map((e) => e.id))].sort();
  const inferred = lesson.examples.filter((e) => e.inferred).length;
  const shown = spread(lesson.examples, MAX_EXAMPLES);
  return [
    `<!-- porism-lesson: ${lesson.key} -->`,
    `<!-- porism-lesson-seen: ${ids.join(" ")} -->`,
    `**Skill lesson.** ${d.what}`,
    "",
    `Seen ${lesson.examples.length} time${lesson.examples.length === 1 ? "" : "s"}, in ${lesson.places} ${lesson.key.startsWith("figure:") ? "figures" : "entries"} of ${lesson.books} book${lesson.books === 1 ? "" : "s"}.`
      + (inferred ? ` ${inferred} of these come from records written before decisions named their cause, grouped by the words of the note, so a few may not belong.` : ""),
    "",
    "Where a change would go:",
    ...d.targets.map((t) => `- ${t}`),
    "",
    `### Examples${shown.length < lesson.examples.length ? ` (${shown.length} of ${lesson.examples.length})` : ""}`,
    "",
    ...shown.map(exampleLine),
    "",
    "### What happens next",
    "",
    `Label this issue \`${ACCEPTED_LABEL}\` to queue a skill-update job. Only the workers of the reviewers in`,
    "`reviewers.yml` can claim it. The worker reads these examples, drafts a change to the skill and opens a pull",
    "request that closes this issue. A person merges it; no bot merges a skill change. Close this issue as",
    "not planned to drop the lesson: it is not reopened.",
    "",
    "This issue is kept up to date each week by the catalog's Skill lessons workflow (`scripts/sync-lessons.mjs`).",
  ].join("\n");
}

export function parseLesson(issue) {
  const body = issue.body || "";
  const m = LESSON_MARKER.exec(body);
  if (!m) return null;
  const s = SEEN_MARKER.exec(body);
  const labels = (issue.labels || []).map((l) => (typeof l === "string" ? l : l.name));
  return {
    number: issue.number, key: m[1], state: issue.state, state_reason: issue.state_reason || null,
    seen: s ? s[1].split(" ").filter(Boolean) : [], accepted: labels.includes(ACCEPTED_LABEL), title: issue.title,
  };
}

// What to do with each lesson, given the lesson issues that exist (any state).
// Returns { create: [lesson], update: [{ issue, lesson }], recurred: [{ issue, lesson, fresh }] }.
export function plan(lessons, existing, maxNew = MAX_NEW) {
  const byKey = new Map();
  for (const l of existing) if (l && !byKey.has(l.key)) byKey.set(l.key, l);
  const create = [], update = [], recurred = [];
  for (const lesson of lessons) {
    const issue = byKey.get(lesson.key);
    if (!issue) { create.push(lesson); continue; }
    if (issue.state === "open") { update.push({ issue, lesson }); continue; }
    if (issue.state_reason === "not_planned") continue;
    // Closed as done (a skill change merged): new examples since say whether it worked.
    const seen = new Set(issue.seen);
    const fresh = lesson.examples.filter((e) => !seen.has(e.id));
    if (fresh.length) recurred.push({ issue, lesson, fresh });
  }
  return { create: create.slice(0, maxNew), update, recurred, waiting: Math.max(0, create.length - maxNew) };
}

export function recurredComment(fresh) {
  const places = new Set(fresh.map((e) => e.place)).size;
  return [
    `Seen again since this lesson was closed: ${fresh.length} new example${fresh.length === 1 ? "" : "s"} in ${places} place${places === 1 ? "" : "s"}.`,
    "Records made with a skill from before the change can still arrive; if these are from work done after it, the change",
    "did not take. Reopen this issue to queue another skill-update job.",
    "",
    ...spread(fresh, 8).map(exampleLine),
  ].join("\n");
}

// Skill-update jobs: one per open lesson labelled accepted.
export const SKILL_PRIORITY = 3000;
export function skillJobs(lessonIssues) {
  return lessonIssues
    .map((i) => ({ issue: i, l: parseLesson(i) }))
    .filter(({ issue, l }) => l && issue.state === "open" && l.accepted && !issue.pull_request)
    .map(({ issue, l }) => ({
      job_id: `skill/lesson-${issue.number}`, kind: "skill", lesson: issue.number, lesson_key: l.key,
      title: issue.title.replace(/^\[skill lesson\]\s*/, ""), priority: SKILL_PRIORITY,
    }));
}
