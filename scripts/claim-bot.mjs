// Runs on every new comment on a job issue: replays the claim commands and
// rewrites the bot's single status comment and the issue's labels to match.  A claim or a renewal
// over the limits (claims.mjs overLimit) is turned down first.
import fs from "node:fs";
import { repoFromEnv, gh, ghAll, issueComments } from "./github.mjs";
import { replay, statusComment, claimRule, claimLimits, overLimit, turnedDown, parseCommand, commandTime, STATUS_MARKER, LEASE_HOURS } from "./claims.mjs";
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
const { reviewers, site } = loadRaw();
const read = (list, labels) => replay(list, new Date(), LEASE_HOURS, claimRule(labels.map((l) => l.name), reviewers));
let result = read(human, issue.labels);

// The other jobs `user` claimed before `since` and still holds.  A live lease means a comment in
// the last 48 hours, so only issues changed since then are read.
async function heldBefore(user, since) {
  const from = new Date(Date.now() - LEASE_HOURS * 3600e3).toISOString();
  const held = [];
  for (const i of await ghAll(`/repos/${r.owner}/${r.repo}/issues?state=open&labels=job,claimed&since=${from}`)) {
    if (i.number === issue.number) continue;
    const { state } = read((await issueComments(r, i.number)).filter((c) => !c.isBot), i.labels);
    if (state.status === "claimed" && state.by === user && Date.parse(state.since) < Date.parse(since)) held.push(i.number);
  }
  return held;
}

const comment = human.find((c) => c.id === event.comment.id);
if (comment && result.state.status === "claimed" && result.state.by === comment.user) {
  try {
    const isClaim = parseCommand(comment.body)?.verb === "claim" && result.state.since === commandTime(comment);
    const why = overLimit({
      comment, state: result.state, limits: claimLimits(site), reviewer: claimRule("review", reviewers)(comment.user),
      held: isClaim ? await heldBefore(comment.user, result.state.since) : [],
    });
    if (why) {
      const body = turnedDown(comment.body, why);
      await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/comments/${comment.id}`, { body });
      comment.body = body;
      result = read(human, issue.labels);
      console.log(`turned down: ${why}`);
    }
  } catch (e) {
    console.log(`::warning::the claim limits were not checked: ${String(e.message).slice(0, 200)}`);
  }
}
const body = statusComment(result);

const existing = comments.find((c) => c.isBot && c.body.includes(STATUS_MARKER));
if (existing) await gh("PATCH", `/repos/${r.owner}/${r.repo}/issues/comments/${existing.id}`, { body });
else await gh("POST", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/comments`, { body });

const keep = issue.labels.map((l) => l.name).filter((n) => !["claimed", "submitted"].includes(n));
if (result.state.status !== "open") keep.push(result.state.status);
await gh("PUT", `/repos/${r.owner}/${r.repo}/issues/${issue.number}/labels`, { labels: keep });
console.log(`#${issue.number}: ${result.state.status}${result.state.by ? " by " + result.state.by : ""}`);
