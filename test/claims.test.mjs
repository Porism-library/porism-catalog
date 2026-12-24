import { test } from "node:test";
import assert from "node:assert/strict";
import { replay } from "../scripts/claims.mjs";

const c = (user, body, created_at) => ({ user, body, created_at });
const at = (h) => new Date(Date.UTC(2027, 0, 1) + h * 3600e3).toISOString();

test("first claim wins even if listed out of order", () => {
  const { state, log } = replay([c("bob", "/claim", at(0.01)), c("ann", "/claim", at(0))], new Date(at(1)));
  assert.equal(state.by, "ann");
  assert.match(log[1].result, /refused/);
});

test("lease lapses after 48 hours and the job reopens", () => {
  const { state } = replay([c("ann", "/claim", at(0))], new Date(at(49)));
  assert.equal(state.status, "open");
});

test("a later claim succeeds once the lease has lapsed", () => {
  const { state } = replay([c("ann", "/claim", at(0)), c("bob", "/claim", at(50))], new Date(at(51)));
  assert.equal(state.by, "bob");
});

test("renew extends the lease; only the holder may renew", () => {
  const { state, log } = replay(
    [c("ann", "/claim", at(0)), c("bob", "/renew", at(1)), c("ann", "/renew", at(40))],
    new Date(at(60)),
  );
  assert.equal(state.by, "ann");
  assert.equal(state.expires, at(88));
  assert.match(log[1].result, /not the holder/);
});

test("release keeps the progress note and reopens the job", () => {
  const { state } = replay([c("ann", "/claim", at(0)), c("ann", "/release pushed branch wip-ch2, pages 1-12 done", at(3))], new Date(at(4)));
  assert.equal(state.status, "open");
  assert.equal(state.note, "pushed branch wip-ch2, pages 1-12 done");
});

test("submit needs a pull request link from the holder", () => {
  const pr = "https://github.com/porism-books/hardy-orders-infinity/pull/7";
  const bad = replay([c("ann", "/claim", at(0)), c("ann", "/submit done", at(2))], new Date(at(3)));
  assert.equal(bad.state.status, "claimed");
  const good = replay([c("ann", "/claim", at(0)), c("ann", `/submit ${pr}`, at(2))], new Date(at(100)));
  assert.equal(good.state.status, "submitted");
  assert.equal(good.state.pr, pr);
});

test("ordinary comments are ignored", () => {
  const { state } = replay([c("ann", "I might /claim this later", at(0)), c("bob", "looks good", at(1))], new Date(at(2)));
  assert.equal(state.status, "open");
});

test("an old comment edited into a claim counts from the edit, not from when it was posted", () => {
  const edited = { user: "bob", body: "/claim", created_at: at(0), updated_at: at(2) };
  const { state, log } = replay([edited, c("ann", "/claim", at(1))], new Date(at(3)));
  assert.equal(state.by, "ann");
  assert.match(log[1].result, /refused/);
});

test("only listed reviewers can claim a review job", async () => {
  const { replay, claimRule, LEASE_HOURS } = await import("../scripts/claims.mjs");
  const at = (m) => new Date(Date.UTC(2026, 11, 20, 12, m)).toISOString();
  const comments = [
    { user: "stranger", body: "/claim", created_at: at(0) },
    { user: "Reviewer", body: "/claim", created_at: at(1) },
  ];
  const rule = claimRule(["job", "job:review"], ["reviewer"]);
  const { state, log } = replay(comments, new Date(at(2)), LEASE_HOURS, rule);
  assert.equal(state.by, "Reviewer");
  assert.match(log[0].result, /reviewers\.yml/);
  // other jobs are open to anyone
  assert.equal(claimRule(["job", "job:entry"], ["reviewer"]), null);
  assert.equal(replay(comments, new Date(at(2)), LEASE_HOURS, claimRule("entry", [])).state.by, "stranger");
});

test("a claim over the account's limit is turned down, and then nobody's replay counts it", async () => {
  const { overLimit, turnedDown, claimLimits, CLAIM_LIMITS, LIMIT_MARKER } = await import("../scripts/claims.mjs");
  const mine = c("ann", "Taking this.\n/claim", at(0));
  const { state } = replay([mine], new Date(at(1)));
  assert.equal(overLimit({ comment: mine, state, held: [1, 2] }), null);
  const why = overLimit({ comment: mine, state, held: [1, 2, 3] });
  assert.match(why, /#1, #2, #3/);
  assert.equal(overLimit({ comment: mine, state, held: [1, 2, 3], reviewer: true }), null);
  assert.equal(overLimit({ comment: c("bob", "/claim", at(0.5)), state, held: [1, 2, 3] }), null);   // refused already
  const edited = { ...mine, body: turnedDown(mine.body, why), updated_at: at(0.1) };
  assert.ok(edited.body.includes(LIMIT_MARKER));
  assert.equal(replay([edited], new Date(at(1))).state.status, "open");
  assert.equal(replay([edited, c("bob", "/claim", at(0.5))], new Date(at(1))).state.by, "bob");
  assert.deepEqual(claimLimits({ claims: { jobs_per_account: 5, renew_for_days: "x" } }), { ...CLAIM_LIMITS, jobs_per_account: 5 });
});

test("a claim cannot be renewed after a week with nothing handed in", async () => {
  const { overLimit, turnedDown } = await import("../scripts/claims.mjs");
  const history = [c("ann", "/claim", at(0))];
  for (let h = 40; h <= 200; h += 40) {
    const next = c("ann", "/renew", at(h));
    const { state } = replay([...history, next], new Date(at(h)));
    const why = overLimit({ comment: next, state });
    assert.equal(why === null, h <= 168);
    history.push(why ? { ...next, body: turnedDown(next.body, why) } : next);
  }
  assert.equal(replay(history, new Date(at(207))).state.status, "claimed");
  assert.equal(replay(history, new Date(at(209))).state.status, "open");
});
