// Runs on every new comment on a job issue: replays the claim commands and
// rewrites the bot's single status comment and the issue's labels to match.
import fs from "node:fs";
import { repoFromEnv, gh, issueComments } from "./github.mjs";
import { replay, statusComment, claimRule, STATUS_MARKER, LEASE_HOURS } from "./claims.mjs";
import { loadRaw } from "./lib.mjs";

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const issue = event.issue;
if (!issue || !issue.labels.some((l) => l.name === "job")) {
  console.log("Not a job issue; nothing to do.");
  process.exit(0);
}

const r = repoFromEnv();
const comments = await issueComments(r, issue.number);
const human = comments.filter((c) => !c.isBot);
const rule = claimRule(issue.labels.map((l) => l.name), loadRaw().reviewers);
const result = replay(human, new Date(), LEASE_HOURS, rule);
const body = statusComment(result);

const existing = comments.find((c) => c.isBot && c.body.includes(STATUS_MARKER));
if (existing) await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/comments/${existing.id}`, { body });
else await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body });

const keep = issue.labels.map((l) => l.name).filter((n) => !["claimed", "submitted"].includes(n));
if (result.state.status !== "open") keep.push(result.state.status);
await gh("PUT", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/labels`, { labels: keep });
console.log(`#${issue.number}: ${result.state.status}${result.state.by ? " by " + result.state.by : ""}`);
