import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuestion, planList, MEANING } from "../scripts/questions.mjs";

const issue = (n, lines) => ({ number: n, state: "open", html_url: `u${n}`, title: "Questions from the AI review of ch3", body: `From the AI review:\n\n${lines.join("\n")}\n\n---\n_x_` });
const books = (...qs) => [{ id: "b", title: "Book", questions: qs }, { id: "c", title: "Empty", questions: [] }];

test("a question issue is counted by its lines", () => {
  const q = parseQuestion(issue(7, [`- PDF 3: ${MEANING} v1 or v4`, "- PDF 4: long s"]), "b");
  assert.deepEqual(q, { key: "b#7", url: "u7", title: "ch3", count: 2, serious: 1 });
  assert.equal(parseQuestion({ ...issue(7, []), pull_request: {} }, "b"), null);
});

test("one list: opened once, told about additions at most daily, closed when empty", () => {
  const a = parseQuestion(issue(1, ["- x"]), "b"), b = parseQuestion(issue(2, ["- y"]), "b"), c = parseQuestion(issue(3, ["- z"]), "b");
  assert.equal(planList(books(), null, "2026-12-22").action, "none");
  const first = planList(books(a), null, "2026-12-22");
  assert.equal(first.action, "open");
  assert.match(first.body, /1 question that needs a person/);
  assert.doesNotMatch(first.body, /Empty/);
  const cur = { body: first.body };
  assert.equal(planList(books(a), cur, "2026-12-23").action, "none");
  // The same day: the list is updated, the comment waits.
  const same = planList(books(a, b), cur, "2026-12-22");
  assert.equal(same.action, "update");
  assert.equal(same.comment, null);
  // Next day: one comment for what was held back and what is new.
  const next = planList(books(a, b, c), { body: same.body }, "2026-12-23");
  assert.match(next.comment, /u2/);
  assert.match(next.comment, /u3/);
  assert.doesNotMatch(next.comment, /u1/);
  assert.equal(planList(books(a, b, c), { body: next.body }, "2026-12-24").action, "none");
  assert.equal(planList(books(), { body: next.body }, "2026-12-24").action, "close");
});
