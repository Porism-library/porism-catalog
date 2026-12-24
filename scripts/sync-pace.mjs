// Spaces out the syncs that programs ask for.
//
// Every submitted entry asks for a sync (claims.yml), and so does every listing the sync itself
// merges.  The runs share 1,000 requests an hour, so one a program started waits until 10 minutes after
// the last one began.  GitHub keeps only the newest waiting run of a workflow's concurrency
// group, so all that was asked for meanwhile is done by one run.  A person's push does not wait here.
import { gh, repoFromEnv } from "./github.mjs";

export const EVERY_MS = 10 * 60 * 1000;

// lastStart: when the last sync began (ISO), or null.  Returns milliseconds to wait.
export function pause({ actor, lastStart, now = Date.now(), every = EVERY_MS }) {
  if (!String(actor || "").endsWith("[bot]") || !lastStart) return 0;
  return Math.min(every, Math.max(0, Date.parse(lastStart) + every - now));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { owner, repo } = repoFromEnv();
  let lastStart = null;
  if (String(process.env.GITHUB_ACTOR).endsWith("[bot]")) try {
    // The build job's start: the run's own is when it began to wait here.
    const { workflow_runs: [last] } = await gh("GET", `/repos/${owner}/${repo}/actions/workflows/deploy.yml/runs?status=success&per_page=1`);
    if (last) lastStart = (await gh("GET", `/repos/${owner}/${repo}/actions/runs/${last.id}/jobs`)).jobs.find((j) => j.name === "build")?.started_at ?? null;
  } catch (e) {
    console.log(`::warning::not waiting: ${String(e.message).slice(0, 120)}`);
  }
  const ms = pause({ actor: process.env.GITHUB_ACTOR, lastStart });
  if (ms) console.log(`the last sync began at ${lastStart}; waiting ${Math.ceil(ms / 1000)} seconds`);
  await new Promise((done) => setTimeout(done, ms));
}
