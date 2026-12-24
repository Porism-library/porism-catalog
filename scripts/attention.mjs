// One catalog issue for what no worker can do: reviews that pile up (only the accounts in
// reviewers.yml may review), scout pull requests that wait while books run short (only a
// person merges them), and a job that stays first in the queue though every worker should take
// it first.  The sync opens it, assigned to the maintainer, when any of these happens, and
// closes it when none does.  priority.yml sets the thresholds of the first two.
import { gh, ghAll } from "./github.mjs";

export const ATTENTION_LABEL = "needs-attention";
const STATE = /<!-- porism-attention: ([^>]*?) -->/;

// The jobs that have been first in the queue, unclaimed, for more than a day.  Since when a job
// has been first is kept in its own issue (firstLine), which the sync reads anyway.  A job found
// stuck is then passed over, so that one behind it is noticed too.
//   jobs: every job; claims: { job_id: { issue, claim } }; bodies: job_id => its issue's text
// Sets `first_since` on the first job and on each stuck one.
export const STUCK_MS = 24 * 3600 * 1000;
const FIRST_SINCE = /<!-- porism-first-since: (\S+) -->/;
export const firstLine = (job) => (job.first_since ? `<!-- porism-first-since: ${job.first_since} -->` : null);
export function stuckJobs(jobs, { claims, bodies, now = Date.now() }) {
  const issue = (j) => claims[j.job_id]?.issue ?? Infinity;
  const stuck = [];
  // Workers take the lowest issue number among jobs of equal priority.
  for (const j of jobs.filter((x) => !claims[x.job_id]?.claim).sort((a, b) => b.priority - a.priority || (issue(a) - issue(b) || 0))) {
    const since = Date.parse(FIRST_SINCE.exec(bodies(j) || "")?.[1]);
    j.first_since = new Date(since || now).toISOString();
    if (now - Date.parse(j.first_since) <= STUCK_MS) break;
    stuck.push({ issue: claims[j.job_id].issue, since: j.first_since, title: `${j.kind} job, *${j.title}*${j.entry_title ? `: ${j.entry_title}` : ""}` });
  }
  return stuck;
}

// supply: what prioritize (priority.mjs) returns.  scoutPrs: [{ number, books }].  stuck: what
// stuckJobs returns.  told: the reasons the open issue already gives.  The reviews reason, once given, stays until the pile is
// down to half, so that a pile around the threshold does not open an issue every few hours.
export function attentionReasons({ stock, targets }, scoutPrs, told = [], stuck = []) {
  const out = [];
  const limit = targets.warn_when_reviews_waiting;
  if (limit > 0 && stock.reviews >= (told.includes("reviews") ? limit / 2 : limit)) {
    out.push({ key: "reviews", text: `**${stock.reviews} finished transcriptions and corrections wait for a review.** Only the accounts in \`reviewers.yml\` can review, so run more reviews or add a reviewer there.` });
  }
  if (scoutPrs.length && stock.books < targets.books_to_survey) {
    const prs = scoutPrs.map((p) => `#${p.number} (${p.books} book${p.books === 1 ? "" : "s"})`).join(", ");
    out.push({ key: "scouts", text: `**Only ${stock.books} book${stock.books === 1 ? " is" : "s are"} left to survey, and scout pull requests wait for you:** ${prs}. Merging one is the rights sign-off for its books.` });
  }
  if (stuck.length) {
    const list = stuck.map((s) => `#${s.issue} (${s.title}, first since ${s.since.slice(0, 10)})`).join("; ");
    out.push({ key: "stuck", text: `**First in the queue for more than a day, and no worker has taken ${stuck.length === 1 ? "it" : "them"}:** ${list}. A worker's log says why it skips a job.` });
  }
  return out;
}

export const toldReasons = (issue) => (STATE.exec(issue?.body || "")?.[1] || "").split(" ").filter(Boolean);

// Returns { action: "none" | "open" | "update" | "close", body, comment }.
export function planAttention(reasons, current) {
  if (!reasons.length) return { action: current ? "close" : "none" };
  const body = [
    `<!-- porism-attention: ${reasons.map((x) => x.key).join(" ")} -->`,
    ...reasons.flatMap((x) => [`- ${x.text}`]),
    "",
    "Kept up to date by the catalog's sync (scripts/attention.mjs), which closes this when it is dealt with. The thresholds are in `priority.yml`.",
  ].join("\n");
  if (!current) return { action: "open", body };
  if (body === current.body) return { action: "none" };
  const told = toldReasons(current);
  const fresh = reasons.filter((x) => !told.includes(x.key));
  return { action: "update", body, comment: fresh.length ? fresh.map((x) => x.text).join("\n\n") : null };
}

// The open scout pull requests, and how many records each adds.
export async function openScoutPrs({ owner, repo }) {
  const prs = (await ghAll(`/repos/${owner}/${repo}/pulls?state=open`)).filter((p) => p.head?.ref?.startsWith("scout/"));
  const out = [];
  for (const p of prs) {
    const files = await ghAll(`/repos/${owner}/${repo}/pulls/${p.number}/files`);
    out.push({ number: p.number, books: files.filter((f) => f.status === "added" && /^books\/[^/]+\.yml$/.test(f.filename)).length });
  }
  return out;
}

export async function currentAttention({ owner, repo }) {
  return (await ghAll(`/repos/${owner}/${repo}/issues?state=open&labels=${ATTENTION_LABEL}`)).find((i) => !i.pull_request) || null;
}

export async function syncAttention({ catalog, person, reasons, current, log = console.log }) {
  const base = `/repos/${catalog.owner}/${catalog.repo}/issues`;
  const plan = planAttention(reasons, current);
  if (plan.action === "open") {
    const made = await gh("POST", base, { title: "Needs a person", body: plan.body, labels: [ATTENTION_LABEL], ...(person ? { assignees: [person] } : {}) });
    log(`opened #${made.number}: needs a person`);
  } else if (plan.action === "update") {
    await gh("PATCH", `${base}/${current.number}`, { body: plan.body });
    if (plan.comment) await gh("POST", `${base}/${current.number}/comments`, { body: plan.comment });
  } else if (plan.action === "close") {
    await gh("PATCH", `${base}/${current.number}`, { state: "closed", state_reason: "completed" });
    log(`closed #${current.number}: dealt with`);
  }
}
