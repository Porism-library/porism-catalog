// Job claims, worked out from an issue's comment history.
//
// Workers claim jobs by commenting on the job's issue:
//   /claim              take the job (first valid claim wins)
//   /renew              extend your lease
//   /release [note]     give the job back, with an optional progress note
//   /submit <PR link>   hand in the work; the job moves to in-review
//
// The state is never stored anywhere else: replaying the comments in the order GitHub
// recorded them always gives the same answer, so two workers that claim at once are
// settled by comment order, not by which Action run finishes first.

export const LEASE_HOURS = 48;
const HOUR = 3600 * 1000;

const COMMAND = /^\s*\/(claim|renew|release|submit)\b(.*)$/im;

export function parseCommand(body) {
  const m = COMMAND.exec(body || "");
  if (!m) return null;
  return { verb: m[1].toLowerCase(), arg: m[2].trim() };
}

// A command counts from the time its comment was last edited, not from when the comment was
// first posted: otherwise an old comment edited into "/claim" would win over a claim made
// honestly in between.
export const commandTime = (c) => (c.updated_at && c.updated_at !== c.created_at ? c.updated_at : c.created_at);

// Who may claim a job.  Review jobs, and skill jobs (a change to the rules every later job
// follows) and fix jobs (a change to text already published), are for the accounts in
// reviewers.yml only, so a stranger can neither review an entry nor sit on its review job; any
// other job is open to all.  Returns null when anyone may claim.
export function claimRule(kindOrLabels, reviewers = []) {
  const isReview = Array.isArray(kindOrLabels)
    ? RESTRICTED.some((k) => kindOrLabels.includes(`job:${k}`)) : RESTRICTED.includes(kindOrLabels);
  if (!isReview) return null;
  const set = new Set(reviewers.map((u) => String(u).toLowerCase()));
  return (user) => set.has(String(user).toLowerCase());
}
export const RESTRICTED = ["review", "skill", "fix"];
export const NOT_A_REVIEWER = "refused: review, skill and fix jobs are for the reviewers listed in reviewers.yml";

// comments: [{ user: "login", body: "...", created_at: ISO string, updated_at?: ISO string }] in any order.
// now: a Date. canClaim: null, or a function of a login (see claimRule).
// Returns the claim state at `now` and a log of what each command did.
export function replay(comments, now = new Date(), leaseHours = LEASE_HOURS, canClaim = null) {
  const lease = leaseHours * HOUR;
  const sorted = comments.map((c) => ({ ...c, created_at: commandTime(c) }))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let state = { status: "open", by: null, since: null, expires: null, pr: null, note: null };
  const log = [];
  const expired = (t) => state.status === "claimed" && t >= Date.parse(state.expires);

  for (const c of sorted) {
    const cmd = parseCommand(c.body);
    if (!cmd) continue;
    const t = Date.parse(c.created_at);
    if (expired(t)) {
      log.push({ at: state.expires, user: state.by, result: "lease lapsed" });
      state = { status: "open", by: null, since: null, expires: null, pr: null, note: state.note };
    }
    const mine = state.by === c.user;
    switch (cmd.verb) {
      case "claim":
        if (canClaim && !canClaim(c.user)) {
          log.push({ at: c.created_at, user: c.user, result: NOT_A_REVIEWER });
        } else if (state.status === "open") {
          state = { status: "claimed", by: c.user, since: c.created_at, expires: new Date(t + lease).toISOString(), pr: null, note: state.note };
          log.push({ at: c.created_at, user: c.user, result: "claimed" });
        } else {
          log.push({ at: c.created_at, user: c.user, result: `refused: ${state.status} by ${state.by}` });
        }
        break;
      case "renew":
        if (state.status === "claimed" && mine) {
          state.expires = new Date(t + lease).toISOString();
          log.push({ at: c.created_at, user: c.user, result: "renewed" });
        } else log.push({ at: c.created_at, user: c.user, result: "refused: not the holder" });
        break;
      case "release":
        if (state.status === "claimed" && mine) {
          state = { status: "open", by: null, since: null, expires: null, pr: null, note: cmd.arg || null };
          log.push({ at: c.created_at, user: c.user, result: "released" });
        } else log.push({ at: c.created_at, user: c.user, result: "refused: not the holder" });
        break;
      case "submit": {
        const pr = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/.exec(cmd.arg)?.[0];
        if (state.status === "claimed" && mine && pr) {
          state = { ...state, status: "submitted", expires: null, pr };
          log.push({ at: c.created_at, user: c.user, result: "submitted" });
        } else {
          log.push({ at: c.created_at, user: c.user, result: pr ? "refused: not the holder" : "refused: no pull request link" });
        }
        break;
      }
    }
  }
  if (expired(now.getTime())) {
    log.push({ at: state.expires, user: state.by, result: "lease lapsed" });
    state = { status: "open", by: null, since: null, expires: null, pr: null, note: state.note };
  }
  return { state, log };
}

// How many jobs one account may hold at once, and for how long it may renew a claim without
// handing anything in.  site.yml `claims` sets them; a missing or unusable number falls back to these.
export const CLAIM_LIMITS = { jobs_per_account: 3, jobs_per_reviewer: 10, renew_for_days: 7 };

export function claimLimits(site) {
  const out = { ...CLAIM_LIMITS };
  for (const k of Object.keys(out)) if (Number.isInteger(site?.claims?.[k]) && site.claims[k] > 0) out[k] = site.claims[k];
  return out;
}

// Whether a command that replay() accepted goes over a limit: the reason to turn it down, or null.
//   comment   the comment that gave the command
//   state     the job's claim state, that comment included
//   held      the issue numbers of the account's other live claims made before this one (a /claim only)
export function overLimit({ comment, state, held = [], limits = CLAIM_LIMITS, reviewer = false }) {
  const verb = parseCommand(comment.body)?.verb;
  if (state.status !== "claimed" || state.by !== comment.user) return null;
  const at = commandTime(comment);
  if (verb === "claim" && state.since === at) {
    const most = reviewer ? limits.jobs_per_reviewer : limits.jobs_per_account;
    if (held.length < most) return null;
    return `This account already holds ${held.length} jobs (${held.map((n) => `#${n}`).join(", ")}), and ${most} is the most `
      + "it may hold at once. Hand one in or `/release` it, then claim this one again.";
  }
  if (verb === "renew" && Date.parse(at) - Date.parse(state.since) > limits.renew_for_days * 24 * HOUR) {
    return `This job was claimed more than ${limits.renew_for_days} days ago with nothing handed in, so the claim can no longer be renewed. `
      + `It ends at ${state.expires}, unless the work is handed in with \`/submit\` before then.`;
  }
  return null;
}

// A turned-down command stays in its comment, quoted, with the reason below it.  The quote no
// longer reads as a command, so every replay of the comments, a worker's included, passes over
// it, and the comments remain the only record of who holds what.  Workers look for the marker.
export const LIMIT_MARKER = "<!-- porism-claim-limit -->";
export const turnedDown = (body, why) => [...body.trim().split("\n").map((l) => `> ${l}`), "", LIMIT_MARKER, `**Not counted.** ${why}`].join("\n");

// A GitHub login as a profile link, not an @-mention: the bot's routine comments (claim status,
// review job bodies, "Merged") must not email the people they name.  Comments that need someone
// to act still @-mention them.
export function who(login) {
  return login ? `[${login}](https://github.com/${login})` : "";
}

// The bot's status comment. Workers read the first line to learn who holds the job.
export const STATUS_MARKER = "<!-- porism-claim-status -->";

export function statusComment({ state, log }) {
  const head = {
    open: "**Open.** Comment `/claim` to take this job.",
    claimed: `**Claimed by ${who(state.by)}** until ${state.expires}. Renew with \`/renew\`; give it back with \`/release\`.`,
    submitted: `**Submitted by ${who(state.by)}**: ${state.pr}. Waiting for review.`,
  }[state.status];
  const rows = log.slice(-10).map((l) => `| ${l.at} | ${who(l.user)} | ${l.result} |`);
  return [
    STATUS_MARKER,
    head,
    state.note ? `\nLast progress note: ${state.note}` : "",
    "\n<details><summary>Recent claim activity</summary>\n",
    "| Time (UTC) | Who | Result |",
    "| --- | --- | --- |",
    ...rows,
    "\n</details>",
    `\n<!-- porism-state ${JSON.stringify(state)} -->`,
  ].join("\n");
}
