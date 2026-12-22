// Asks the maintainer (site.yml rights_checker) to review people's open pull requests that
// change rights-bearing files.  Run hourly by .github/workflows/maintainer-review.yml.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as yaml from "js-yaml";
import { ROOT } from "./lib.mjs";
import { repoFromEnv, gh, ghAll } from "./github.mjs";

const GUARDED = [/^books\//, /^schema\//, /^sources\.yml$/, /^curated\.yml$/, /^reviewers\.yml$/];

const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

// Whether a pull request is one the maintainer reviews, before looking at its files.
export function candidate(pr, maintainer) {
  return Boolean(maintainer) && !pr.draft && pr.user?.type !== "Bot" && !same(pr.user?.login, maintainer);
}

// files: the pull request's files as GitHub lists them; a rename counts by its old name too.
export function touchesGuarded(files) {
  return files.some((f) => [f.filename, f.previous_filename].some((n) => n && GUARDED.some((g) => g.test(n))));
}

// events: the pull request's issue events.  Asked once is enough: GitHub drops the request when
// the review comes in, and a request the maintainer removed stays removed.
export function alreadyAsked(events, maintainer) {
  return events.some((e) => e.event === "review_requested" && same(e.requested_reviewer?.login, maintainer));
}

async function main() {
  const maintainer = yaml.load(fs.readFileSync(path.join(ROOT, "site.yml"), "utf8")).rights_checker;
  const { owner, repo } = repoFromEnv();
  const base = `/repos/${owner}/${repo}`;
  let failed = 0;
  for (const pr of await ghAll(`${base}/pulls?state=open`)) {
    if (!candidate(pr, maintainer)) continue;
    try {
      if (!touchesGuarded(await ghAll(`${base}/pulls/${pr.number}/files`))) continue;
      if (alreadyAsked(await ghAll(`${base}/issues/${pr.number}/events`), maintainer)) continue;
      await gh("POST", `${base}/pulls/${pr.number}/requested_reviewers`, { reviewers: [maintainer] });
      console.log(`asked ${maintainer} to review #${pr.number} by ${pr.user.login}`);
    } catch (e) {
      failed++;
      console.log(`::error::#${pr.number}: ${String(e.message).slice(0, 200)}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
