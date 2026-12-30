// Keeps one open issue per job in the queue, and writes claims.json so the site
// build can publish each job's issue number and current claim in queue.json.
// Runs on every push to main and hourly (which is also when lapsed leases show as open).
import fs from "node:fs";
import path from "node:path";
import { ROOT, bookSite, loadRaw, enrich, buildQueue, jobBase, publicDomainCutoff } from "./lib.mjs";
import { repoFromEnv, gh, ghAll, issueComments, repoFiles } from "./github.mjs";
import { replay, claimRule, LEASE_HOURS, who } from "./claims.mjs";
import { buildScoutJobs, loadBacklog } from "./backlog.mjs";
import { prioritize, readTargets, entriesPerSurvey, toFinish } from "./priority.mjs";
import { openScoutPrs, currentAttention, attentionReasons, toldReasons, syncAttention, stuckJobs, firstLine } from "./attention.mjs";
import { reviewJobs, reviewTarget, scoutAgain, submission, parsePr } from "./reviews.mjs";
import { parseReport, reportJobs, reportJobLines, reportRepo, REPORT_LABEL } from "./reports.mjs";
import { readyForFigures, figureStateFrom, cropCount, surveyFigureCount, figureStatus, workerEdition } from "./figures.mjs";
import { openListingPrs, readAllEntries, newlyListable } from "./listing.mjs";
import { syncReleases } from "./releases.mjs";
import { syncQuestions, answeredQuestions, QUESTION_LABEL, MATHEMATICS_LABEL } from "./questions.mjs";
import { bookIssueReader } from "./book-issues.mjs";
import { skillJobs, LESSON_LABEL, ACCEPTED_LABEL } from "./lessons.mjs";
import * as yaml from "js-yaml";

const JOB_MARKER = /<!-- porism-job: (\S+) -->/;
const dryRun = process.argv.includes("--dry-run");

const raw = loadRaw();
const books = raw.records.map(({ data }) => enrich(data, raw));

// Where each book's figures stand: its repository's figures.yml (read with the organization
// App's token, BOOK_TOKEN), or before that, the crops in it or the survey's list of figures.  The texts feed both
// the figures jobs (finished books only) and figures.json, which the site shows for every book
// with a worker edition.
async function figureTexts() {
  const out = {};
  const org = raw.site?.book_org;
  for (const b of books) {
    if (!workerEdition(b, org)) continue;
    let text = null, unreadable = false, crops = null;
    if (!dryRun && org) {
      try {
        const file = await gh("GET", `/repos/${org}/${b.id}/contents/figures.yml`, undefined, process.env.BOOK_TOKEN || undefined);
        text = Buffer.from(file.content, "base64").toString("utf8");
      } catch (e) {
        if (!String(e.message).includes(": 404 ")) {
          console.log(`::warning::${b.id}: its figures.yml cannot be read (${String(e.message).slice(0, 100)})`);
          unreadable = true;
        }
      }
      if (!text && !unreadable && readyForFigures(b, org)) {
        try {
          const files = await repoFiles(`${org}/${b.id}`, process.env.BOOK_TOKEN || undefined);
          if (files) crops = cropCount(files);
        } catch (e) {
          console.log(`::warning::${b.id}: its figures cannot be counted (${String(e.message).slice(0, 100)})`);
        }
      }
    }
    const surveyPath = path.join(ROOT, "surveys", `${b.id}.yml`);
    const survey = fs.existsSync(surveyPath) ? yaml.load(fs.readFileSync(surveyPath, "utf8")) : null;
    out[b.id] = { text, unreadable, survey, crops };
  }
  return out;
}
const texts = await figureTexts();

function figureStates() {
  const out = {};
  for (const b of books) {
    if (!readyForFigures(b, raw.site?.book_org) || !texts[b.id]) continue;
    const { text, unreadable, survey, crops } = texts[b.id];
    if (unreadable) { out[b.id] = { count: 0, settled: 0 }; continue; }
    out[b.id] = figureStateFrom(text) || { count: crops ?? surveyFigureCount(survey), settled: 0 };
  }
  return out;
}

// figures.json: each book's figure status for the site (scripts/figures.mjs figureStatus).
const figureStatuses = Object.fromEntries(Object.entries(texts)
  .filter(([, t]) => !t.unreadable && t.crops !== 0)
  .map(([id, t]) => [id, figureStatus(t.text, t.survey)])
  .filter(([, s]) => s));

// Entries already merged in their book repository: they need listing (below), not a job.
const entryFiles = !dryRun && process.env.BOOK_TOKEN
  ? await readAllEntries({ records: raw.records, org: raw.site?.book_org, token: process.env.BOOK_TOKEN }) : {};
const transcribed = Object.fromEntries(raw.records.filter(({ data }) => entryFiles[data.id])
  .map(({ data }) => [data.id, newlyListable(data, entryFiles[data.id])]));

const queue = [...buildQueue(books, { bookOrg: raw.site?.book_org, figures: figureStates(), transcribed }), ...buildScoutJobs(loadBacklog(), raw.records.map((r) => r.data), { cited: raw.cited, often: raw.often })];
const r = dryRun ? null : repoFromEnv();

const issues = dryRun ? [] : await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=open&labels=job`);
const byJob = new Map();
for (const i of issues) {
  const m = JOB_MARKER.exec(i.body || "");
  if (m) byJob.set(m[1], i);
}

// Readers' reports on published editions (scripts/reports.mjs): open issues labelled `report`
// in each book repository become fix and figure jobs.  They are read with the workflow's own
// token, since a published edition's repository is public.  Not with BOOK_TOKEN: the App has no
// Issues permission, and GitHub then answers with the pull requests only, not with an error.
// The questions of an AI review that a reviewer has answered (scripts/questions.mjs) join them, for
// every surveyed volume.  Reports no job can settle go on the list of open questions.
const leftForPerson = {};
const readIssues = dryRun || !raw.site?.book_org ? undefined : await bookIssueReader({
  org: raw.site.book_org, labels: [REPORT_LABEL, QUESTION_LABEL, MATHEMATICS_LABEL],
  ids: books.filter((b) => reportRepo(b, raw.site.book_org) || (b.survey?.done && b.status !== "withdrawn")).map((b) => b.id),
});
async function readReports() {
  const jobs = [];
  for (const b of books) {
    const org = raw.site?.book_org;
    const published = reportRepo(b, org);
    const repo = published || (org && b.survey?.done && b.status !== "withdrawn" ? `${org}/${b.id}` : null);
    if (!repo || dryRun) continue;
    const ids = b.contents.map((e) => e.id);
    let found = [], questions = [];
    try {
      if (published) found = await readIssues(repo, REPORT_LABEL);
      questions = await answeredQuestions({ repo, entryIds: ids, reviewers: raw.reviewers, read: readIssues });
    } catch (e) {
      if (published || !String(e.message).includes(": 404 ")) console.log(`::warning::could not read the reports in ${repo}: ${String(e.message).slice(0, 120)}`);
      continue;
    }
    const base = jobBase(b);
    if (!base) continue;
    base.repo = repo;
    const { jobs: mine, forPerson } = reportJobs(b, [...found.map((i) => parseReport(i, ids)), ...questions], base, new Set(byJob.keys()));
    jobs.push(...mine);
    leftForPerson[b.id] = forPerson;
    for (const rep of forPerson) console.log(`${repo}#${rep.number}: left for a person (${rep.kind ? "entry not known" : "not for a fix or figure job"})`);
  }
  return jobs;
}
const reportQueue = await readReports();
queue.push(...reportQueue);

// Skill lessons a person accepted (scripts/lessons.mjs): each is a skill-update job, for
// reviewers' workers only, until its lesson issue is closed.
const skillQueue = dryRun ? [] : skillJobs(await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=open&labels=${LESSON_LABEL},${ACCEPTED_LABEL}`));
queue.push(...skillQueue);

function scoutBody(job) {
  return [
    `<!-- porism-job: ${job.job_id} -->`,
    `<!-- porism-scout: ${job.items.join(" ")} -->`,
    `<!-- porism-priority: ${job.priority} -->`,
    `**scout job**: check ${job.items.length} Internet Archive items from \`backlog.csv\` and propose catalog records for the ones that qualify.`,
    job.cited ? "These are works still cited today (see `cited.yml`), so they go ahead of the rest of the backlog." : null,
    job.often ? "Several of the library's own books cite each of these (see `often-cited.csv`), so they go ahead of the rest of the backlog." : null,
    "",
    ...job.items.map((id) => {
      const c = (raw.cited || []).find((w) => (w.scans || []).includes(id));
      const o = (raw.often || []).find((w) => w.scan === id);
      if (!c && o) return `- https://archive.org/details/${id}: *${o.work}*${o.volume ? `, vol. ${o.volume}` : ""}, cited in ${o.books} of our volumes`;
      return `- https://archive.org/details/${id}${c ? `: still cited, *${c.title}*${c.in ? ` (in ${c.in})` : ""}` : ""}`;
    }),
    "",
    "A worker checks that each is a free, downloadable scan, and reads its title page and imprint: the work must be",
    `dated before ${publicDomainCutoff()}, and not a later reprint, revised edition or translation. It proposes records by pull request;`,
    "merging that pull request is the approval. Nothing enters the queue on its own.",
    "",
    "Claim this job by commenting `/claim`. The bot replies with who holds it; wait for that reply before starting.",
    "Comment `/renew` at least every 6 hours, `/release <note>` to give it back, or `/submit <pull request link>`.",
  ].filter((l) => l !== null).join("\n");
}

function skillBody(job) {
  return [
    `<!-- porism-job: ${job.job_id} -->`,
    `<!-- porism-lesson-issue: ${job.lesson} -->`,
    `<!-- porism-priority: ${job.priority} -->`,
    `**skill job**: turn the skill lesson in #${job.lesson} into a change to the skill.`,
    "",
    `Read the lesson's examples in their book repositories, find what the skill (scan-to-pretext, or the worker's`,
    "prompts and figure-redraw skill) says or fails to say that let the mistake happen, and open a pull request with",
    `the smallest change that would have prevented it. The pull request closes porism-library/porism-catalog#${job.lesson}.`,
    "A person reviews and merges it: no bot merges a skill change, because a wrong rule would affect every later job.",
    "",
    "Only the reviewers in `reviewers.yml` can claim this job.",
    "",
    "Claim this job by commenting `/claim`. The bot replies with who holds it; wait for that reply before starting.",
    "While working, comment `/renew` at least every 6 hours. Comment `/release <note>` to give it back,",
    "or `/submit <pull request link>` when the pull request is open.",
  ].join("\n");
}

function issueBody(job) {
  return [firstLine(job), jobBody(job)].filter(Boolean).join("\n");
}

function jobBody(job) {
  if (job.kind === "scout") return scoutBody(job);
  if (job.kind === "skill") return skillBody(job);
  const lines = [
    `<!-- porism-job: ${job.job_id} -->`,
    `<!-- porism-priority: ${job.priority} -->`,
    job.figures?.batch ? `<!-- porism-figures-limit: ${job.figures.batch} -->` : null,
    job.raised_on ? `<!-- porism-figures-day: ${job.raised_on} -->` : null,
    `**${job.kind} job** for *${job.title}*${job.entry_title ? `, ${job.entry_title}` : ""}.`,
    "",
    `- Record: \`books/${job.book_id}.yml\``,
    `- Scan: ${job.scan.url} (fetch: ${job.scan.fetch})`,
    job.page_range ? `- Pages: ${job.page_range}` : null,
    `- Rights: ${job.rights_basis}`,
    "",
    ...(job.reports ? reportJobLines(job) : []),
    job.kind === "figures" && !job.reports && job.repo ? `- Book repository: https://github.com/${job.repo}` : null,
    job.kind === "figures" && job.figures ? `- Figures: ${job.figures.settled} of ${job.figures.count} settled` : null,
    job.figures?.batch ? `- This job: the next ${job.figures.batch}. The set is redrawn in batches; when this one is merged, a new job opens for the next.` : null,
    job.kind === "figures" && !job.reports ? "" : null,
    ...(job.kind === "figures" && !job.reports ? [
      "Redraw the book's scanned figures in PreFigure (`theon` does this as a figures job): each crop drawn over in",
      "its own coordinates, compared with the crop by a fresh agent that has not seen the drawer's notes, and swapped",
      "into its entry only when that review finds nothing to fix. Open one pull request from the branch",
      "`figures/redraw` with the book's `figures.yml` updated. When you `/submit` it here, the project's bot merges it",
      "if its checks pass and `figures.yml` records a clean review for every figure it changes.",
      "",
    ] : []),
    ...(job.kind === "review" && job.pr ? [
      `<!-- porism-pr: ${job.pr} -->`,
      `<!-- porism-transcriber: ${job.transcribed_by} -->`,
      job.of_fix
        ? `Review ${job.pr} (by ${who(job.transcribed_by)}, correcting published text): check each correction against the scan, and push`
        : `Review ${job.pr} (transcribed by ${who(job.transcribed_by)}) against the scan, correct what you find, and push`,
      "the corrections and the record of the review to that pull request. When you `/submit` it here, the",
      "project's bot merges it if its checks pass and the review record is there. You need no right to merge.",
      "",
    ] : []),
    "Claim this job by commenting `/claim`. The bot replies with who holds it; wait for that reply before starting.",
    "While working, comment `/renew` at least every 6 hours. Comment `/release <note>` to give it back,",
    "or `/submit <pull request link>` when the work is ready for review.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

// Where a review job's pull request stands (reviews.mjs submission).  BOOK_TOKEN (the
// organization App's token) reads private book repositories.  A pull request the Action cannot
// read gets no review job: the bot could not merge it either.
async function submitted({ pr: url, repo }) {
  if (dryRun) return { state: "open" };
  const elsewhere = submission({ url, repo, pr: { state: "open" } });
  if (elsewhere.state === "reopen") return elsewhere;
  const p = parsePr(url);
  const token = process.env.BOOK_TOKEN || undefined;
  try {
    let pr = null;
    try {
      pr = await gh("GET", `/repos/${p.owner}/${p.repo}/pulls/${p.number}`, undefined, token);
    } catch (e) {
      if (!String(e.message).includes(": 404 ")) throw e;
      await gh("GET", `/repos/${p.owner}/${p.repo}`, undefined, token);   // throws if it is the repository that cannot be read
    }
    return submission({ url, repo, pr });
  } catch (e) {
    console.log(`::warning::no review job for ${url}: it cannot be read (${String(e.message).slice(0, 100)})`);
    return { state: "wait" };
  }
}

// Puts a job whose pull request can never be merged back in the queue.  Its issue is closed and
// ensure() opens a new one: a submitted claim has no way back in the old one's comments, which
// every worker replays.
async function reopen(jobId, why) {
  const issue = byJob.get(jobId);
  await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`,
    { body: `This job goes back to the queue on a new issue, because ${why}.` });
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { state: "closed", state_reason: "not_planned" });
  byJob.delete(jobId);
  claims[jobId] = { issue: null, claim: null };
  console.log(`closed #${issue.number} (${jobId}), to start over: ${why}`);
}

// Reads a job's claim from its issue.
const claims = {};
const givenBack = new Set();     // open jobs somebody released, or let lapse after a release
async function readClaim(job) {
  const issue = byJob.get(job.job_id);
  // An issue nobody has commented on is open: no request needed.  (The bot's status comment
  // only appears after a first command, so unclaimed jobs, which are most of them, cost nothing.)
  const comments = !issue || issue.comments === 0 ? [] : await issueComments(r, issue.number);
  const { state } = replay(comments.filter((c) => !c.isBot), new Date(), LEASE_HOURS, claimRule(job.kind, raw.reviewers));
  if (state.status === "open" && state.note) givenBack.add(job.job_id);
  claims[job.job_id] = {
    issue: issue?.number ?? null,
    claim: state.status === "open" ? null : { by: state.by, status: state.status, lease_expires: state.expires, pr: state.pr },
  };
}
for (const job of queue) await readClaim(job);

// A submitted entry gets a review job for its pull request, until that pull request is
// merged or closed.
const reviews = [];
for (const job of reviewJobs(queue, claims)) {
  const { state, why } = await submitted(job);
  // Only while the sync can see which entries are merged: without the App's token, a merged
  // entry would still look like a job to do.
  if (state === "reopen" && process.env.BOOK_TOKEN) await reopen(reviewTarget(job.job_id).jobId, why);
  if (state !== "open") continue;
  reviews.push(job);
  await readClaim(job);
}

// A merged scout batch that is still wanted starts over on a new issue.
for (const job of queue) {
  const claim = claims[job.job_id]?.claim;
  if (dryRun || job.kind !== "scout" || claim?.status !== "submitted") continue;
  const p = parsePr(claim.pr);
  if (!p || `${p.owner}/${p.repo}` !== `${r.owner}/${r.repo}`.toLowerCase()) continue;
  try {
    const why = scoutAgain(await gh("GET", `/repos/${p.owner}/${p.repo}/pulls/${p.number}`));
    if (why) await reopen(job.job_id, why);
  } catch (e) {
    console.log(`::warning::could not read ${claim.pr}: ${String(e.message).slice(0, 100)}`);
  }
}

// The order of the queue (scripts/priority.mjs) depends on what is waiting, so it comes after
// the claims.
let scoutPrs = [];
if (!dryRun) {
  try {
    scoutPrs = await openScoutPrs(r);
  } catch (e) {
    console.log(`::warning::could not read the open scout pull requests: ${String(e.message).slice(0, 120)}`);
  }
}
const all = [...queue, ...reviews];

// Which batches of figures moved up, and when (priority.mjs raiseFigures): the day is kept in the
// job's issue.  A finished batch's issue is closed, so today's are looked for among those too.
const FIGURES_DAY = /<!-- porism-figures-day: (\S+) -->/;
async function figureDays() {
  const today = new Date().toISOString().slice(0, 10);
  const day = (issue) => FIGURES_DAY.exec(issue?.body || "")?.[1];
  const raised = Object.fromEntries([...byJob].map(([id, issue]) => [id, day(issue)]).filter(([, d]) => d));
  let taken = true;                       // if GitHub does not say, wait for the next sync
  try {
    const touched = dryRun ? [] : await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=all&labels=job:figures&since=${today}T00:00:00Z`);
    taken = touched.some((i) => day(i) === today);
  } catch (e) {
    console.log(`::warning::could not tell whether today's batch of figures has moved up: ${String(e.message).slice(0, 120)}`);
  }
  return { today, taken, raised, givenBack };
}
const { targets, finishUntil } = readTargets(raw.priority);
const supply = prioritize(all, {
  claims, targets, perSurvey: entriesPerSurvey(books), finish: toFinish(books, finishUntil),
  proposed: scoutPrs.reduce((n, p) => n + p.books, 0), days: await figureDays(),
});
all.sort((a, b) => b.priority - a.priority);
console.log(`ready: ${supply.stock.books} book(s) to survey (and ${supply.stock.proposed} proposed), ${supply.stock.chapters} to transcribe, ${supply.stock.reviews} to review; `
  + `moved up: ${supply.raised.surveys} survey(s), ${supply.raised.scouts} scout batch(es), ${supply.raised.figures} figures job(s)`);

const stuck = dryRun ? [] : stuckJobs(all, { claims, bodies: (j) => byJob.get(j.job_id)?.body });

// Opens a job's issue, or keeps its text and priority current.
const wanted = new Set(all.map((j) => j.job_id));
async function ensure(job) {
  let issue = byJob.get(job.job_id);
  if (!issue && !dryRun) {
    issue = await gh("POST", `/repos/${r.owner}/${r.repo}/issues`, {
      title: job.kind === "scout" ? `[scout] ${job.title}, from ${job.items[0]}`
        : job.kind === "skill" ? `[skill] ${job.title}`
        : `[${job.kind}] ${job.title}${job.entry_title ? `: ${job.entry_title}` : ""}`,
      body: issueBody(job),
      labels: ["job", `job:${job.kind}`],
    });
    console.log(`opened #${issue.number} for ${job.job_id}`);
  }
  claims[job.job_id] = { ...claims[job.job_id], issue: issue?.number ?? null, step: job.step, priority: job.priority };
  if (!issue) return;
  // Keep the body current, so workers see the job's present priority.
  const body = issueBody(job);
  if (!dryRun && issue.body !== body) {
    await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { body });
    console.log(`updated #${issue.number} (${job.job_id})`);
  }
}
for (const job of all) await ensure(job);

// Jobs that left the queue (their entry moved on) are closed with a note.
for (const [jobId, issue] of byJob) {
  if (wanted.has(jobId) || dryRun) continue;
  await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body: "This job is no longer in the queue, so the issue is closed." });
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
  console.log(`closed #${issue.number} (${jobId})`);
}

// Work that piles up where only a person can clear it (scripts/attention.mjs).
let needsPerson = attentionReasons(supply, scoutPrs, [], stuck);
if (!dryRun) {
  try {
    const current = await currentAttention(r);
    needsPerson = attentionReasons(supply, scoutPrs, toldReasons(current), stuck);
    await syncAttention({ catalog: r, person: raw.site?.rights_checker, reasons: needsPerson, current });
  } catch (e) {
    console.log(`::warning::issue for what needs a person: ${String(e.message).slice(0, 200)}`);
  }
}

fs.writeFileSync(path.join(ROOT, "claims.json"), JSON.stringify(claims, null, 2));
// What is ready, for the queue page.
fs.writeFileSync(path.join(ROOT, "supply.json"), JSON.stringify({ ...supply, needs_person: needsPerson.map((x) => x.key) }, null, 2));
// The jobs the records alone do not give (readers' reports, reviews, and figures jobs, which depend
// on each book's figures.yml), so the site's queue.json lists them too.
fs.writeFileSync(path.join(ROOT, "figures.json"), JSON.stringify(figureStatuses, null, 2));
fs.writeFileSync(path.join(ROOT, "extra-jobs.json"), JSON.stringify([...reportQueue, ...skillQueue, ...reviews, ...queue.filter((j) => j.kind === "figures" && !j.reports)], null, 2));
console.log(`${queue.length} jobs (${reportQueue.length} from readers' reports, ${skillQueue.length} skill update(s)) and ${reviews.length} review job(s); claims.json written`);

// Entries transcribed and merged in their book repository get a listing pull request
// (scripts/listing.mjs); after a volume's rights sign-off the sync merges them itself.
// It needs the organization App's token: the workflow's own token cannot read private book
// repositories, and a pull request it opens would not run the catalog's checks.
if (!dryRun && process.env.BOOK_TOKEN) {
  try {
    await openListingPrs({
      records: raw.records, entries: entryFiles,
      org: raw.site?.book_org, web: raw.site?.book_org && bookSite(raw.site), catalog: r, checker: raw.site?.rights_checker, token: process.env.BOOK_TOKEN,
    });
  } catch (e) {
    console.log(`::warning::listing pull requests: ${String(e.message).slice(0, 200)}`);
  }
}

// Each listed volume's reviewed commit is tagged and released with its PDF (scripts/releases.mjs);
// releases.json tells the site which release that is and what has changed since.
if (!dryRun && process.env.BOOK_TOKEN) {
  const releases = await syncReleases({ records: raw.records, org: raw.site?.book_org, token: process.env.BOOK_TOKEN });
  fs.writeFileSync(path.join(ROOT, "releases.json"), JSON.stringify(releases, null, 2));
}

// The questions AI reviews left in the book repositories, as one list for the maintainer.
if (!dryRun && process.env.BOOK_TOKEN) {
  try {
    await syncQuestions({ records: raw.records, org: raw.site?.book_org, catalog: r, person: raw.site?.rights_checker, reports: leftForPerson, read: readIssues });
  } catch (e) {
    console.log(`::warning::list of open questions: ${String(e.message).slice(0, 200)}`);
  }
}
