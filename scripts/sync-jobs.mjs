// Keeps one open issue per job in the queue, and writes claims.json so the site
// build can publish each job's issue number and current claim in queue.json.
// Runs on every push to main and hourly (which is also when lapsed leases show as open).
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadRaw, enrich, buildQueue } from "./lib.mjs";
import { repoFromEnv, gh, ghAll, issueComments } from "./github.mjs";
import { replay } from "./claims.mjs";

const JOB_MARKER = /<!-- porism-job: (\S+) -->/;
const dryRun = process.argv.includes("--dry-run");

const raw = loadRaw();
const books = raw.records.map(({ data }) => enrich(data, raw));
const queue = buildQueue(books);
const r = dryRun ? null : repoFromEnv();

const issues = dryRun ? [] : await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=open&labels=job`);
const byJob = new Map();
for (const i of issues) {
  const m = JOB_MARKER.exec(i.body || "");
  if (m) byJob.set(m[1], i);
}

function issueBody(job) {
  const lines = [
    `<!-- porism-job: ${job.job_id} -->`,
    `**${job.kind} job** for *${job.title}*${job.entry_title ? `, ${job.entry_title}` : ""}.`,
    "",
    `- Record: \`books/${job.book_id}.yml\``,
    `- Scan: ${job.scan.url} (fetch: ${job.scan.fetch})`,
    job.page_range ? `- Pages: ${job.page_range}` : null,
    `- Rights: ${job.rights_basis}`,
    "",
    "Claim this job by commenting `/claim`. The bot replies with who holds it; wait for that reply before starting.",
    "While working, comment `/renew` at least every 6 hours. Comment `/release <note>` to give it back,",
    "or `/submit <pull request link>` when the work is ready for review.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

const claims = {};
const wanted = new Set(queue.map((j) => j.job_id));
for (const job of queue) {
  let issue = byJob.get(job.job_id);
  if (!issue && !dryRun) {
    issue = await gh("POST", `/repos/${r.owner}/${r.repo}/issues`, {
      title: `[${job.kind}] ${job.title}${job.entry_title ? `: ${job.entry_title}` : ""}`,
      body: issueBody(job),
      labels: ["job", `job:${job.kind}`],
    });
    console.log(`opened #${issue.number} for ${job.job_id}`);
  }
  if (!issue) { claims[job.job_id] = { issue: null, claim: null }; continue; }
  const { state } = replay((await issueComments(r, issue.number)).filter((c) => !c.isBot), new Date());
  claims[job.job_id] = {
    issue: issue.number,
    claim: state.status === "open" ? null : { by: state.by, status: state.status, lease_expires: state.expires, pr: state.pr },
  };
}

// Jobs that left the queue (their entry moved on) are closed with a note.
for (const [jobId, issue] of byJob) {
  if (wanted.has(jobId) || dryRun) continue;
  await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body: "This job is no longer in the queue, so the issue is closed." });
  await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
  console.log(`closed #${issue.number} (${jobId})`);
}

fs.writeFileSync(path.join(ROOT, "claims.json"), JSON.stringify(claims, null, 2));
console.log(`${queue.length} jobs; claims.json written`);
