// The weekly Skill lessons run (scripts/lessons.mjs): reads every worker edition's review
// records and figures.yml, and opens or updates one `skill-lesson` issue per pattern that
// recurs.  `--dry-run` prints the lessons from the records without touching any issue.
import { loadRaw, enrich } from "./lib.mjs";
import { repoFromEnv, gh, ghAll } from "./github.mjs";
import { workerEdition } from "./figures.mjs";
import {
  LESSON_LABEL, examplesFromRecord, examplesFromFigures, gather, plan, parseLesson,
  lessonTitle, lessonBody, recurredComment,
} from "./lessons.mjs";

const dryRun = process.argv.includes("--dry-run");
const raw = loadRaw();
const org = raw.site?.book_org;
const books = raw.records.map(({ data }) => enrich(data, raw)).filter((b) => workerEdition(b, org));
const token = process.env.BOOK_TOKEN || undefined;

async function fileText(repo, path, ref) {
  const f = await gh("GET", `/repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=${ref}`, undefined, token);
  return Buffer.from(f.content, "base64").toString("utf8");
}

const examples = [];
for (const b of books) {
  const repo = `${org}/${b.id}`;
  let info, tree;
  try {
    info = await gh("GET", `/repos/${repo}`, undefined, token);
    tree = await gh("GET", `/repos/${repo}/git/trees/${info.default_branch}?recursive=1`, undefined, token);
  } catch (e) {
    console.log(`::warning::${repo} cannot be read: ${String(e.message).slice(0, 120)}`);
    continue;
  }
  const ref = info.default_branch;
  const paths = tree.tree.map((t) => t.path);
  const records = paths.filter((p) => /^transcription\/review\/[^/]+\.yml$/.test(p));
  for (const path of records) {
    try {
      examples.push(...examplesFromRecord(await fileText(repo, path, ref), { book: b, repo, path, ref }));
    } catch (e) {
      console.log(`::warning::${repo}/${path}: ${String(e.message).slice(0, 120)}`);
    }
  }
  if (paths.includes("figures.yml")) {
    try {
      examples.push(...examplesFromFigures(await fileText(repo, "figures.yml", ref), { book: b, repo, ref }));
    } catch (e) {
      console.log(`::warning::${repo}/figures.yml: ${String(e.message).slice(0, 120)}`);
    }
  }
  console.log(`${repo}: ${records.length} review record(s)`);
}

const lessons = gather(examples);
console.log(`${examples.length} example(s), ${lessons.length} pattern(s) seen often enough to be a lesson`);
if (dryRun) {
  for (const l of lessons) console.log(`- ${lessonTitle(l)}`);
  process.exit(0);
}

const r = repoFromEnv();
const issues = await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=all&labels=${LESSON_LABEL}`);
const existing = issues.filter((i) => !i.pull_request).map((i) => ({ ...parseLesson(i), issue: i })).filter((l) => l.key);
const { create, update, recurred, waiting } = plan(lessons, existing);

for (const lesson of create) {
  const issue = await gh("POST", `/repos/${r.owner}/${r.repo}/issues`, {
    title: lessonTitle(lesson), body: lessonBody(lesson), labels: [LESSON_LABEL],
  });
  console.log(`opened #${issue.number}: ${lesson.key}`);
}
for (const { issue, lesson } of update) {
  const body = lessonBody(lesson), title = lessonTitle(lesson);
  if (issue.issue.body === body && issue.issue.title === title) continue;
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { title, body });
  console.log(`updated #${issue.number}: ${lesson.key}`);
}
for (const { issue, lesson, fresh } of recurred) {
  await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body: recurredComment(fresh) });
  // Remember what was reported, so the next week names only what is new again.
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, {
    body: lessonBody(lesson, [...issue.seen, ...fresh.map((e) => e.id)]),
  });
  console.log(`#${issue.number} (closed): ${fresh.length} new example(s), commented`);
}
if (waiting) console.log(`${waiting} more lesson(s) wait for next week's run`);
