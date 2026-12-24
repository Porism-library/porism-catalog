import test from "node:test";
import assert from "node:assert/strict";
import { bookIssueReader } from "../scripts/book-issues.mjs";
import { pause, EVERY_MS } from "../scripts/sync-pace.mjs";

const node = (number, label, comments = 0) => ({ number, title: `t${number}`, body: "b", url: `u${number}`, comments: { totalCount: comments }, labels: { nodes: [{ name: label }] } });

async function withFetch(answer, f) {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url, o) => { const p = new URL(url).pathname; asked.push(p); return answer(p, o); };
  try { return await f(asked); } finally { globalThis.fetch = real; }
}
const opts = { org: "o", ids: ["a", "gone", "busy"], labels: ["report", "question"], log: () => {} };

test("one request reads every book; what it does not bring is asked for by itself", async () => {
  await withFetch((p) => {
    if (p === "/graphql") return new Response(JSON.stringify({ errors: [{ type: "NOT_FOUND" }], data: {
      r0: { issues: { pageInfo: { hasNextPage: false }, nodes: [node(1, "question", 2), node(2, "report")] } },
      r1: null,
      r2: { issues: { pageInfo: { hasNextPage: true }, nodes: [node(3, "report")] } } } }));
    if (p.includes("/gone/")) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify([{ number: 3 }, { number: 4 }]));
  }, async (asked) => {
    const read = await bookIssueReader(opts);
    assert.deepEqual(await read("o/a", "question"), [{ number: 1, title: "t1", body: "b", html_url: "u1", state: "open", comments: 2, labels: [{ name: "question" }] }]);
    assert.deepEqual((await read("o/a", "report")).map((i) => i.number), [2]);
    assert.deepEqual(asked, ["/graphql"]);
    await assert.rejects(read("o/gone", "report"), /: 404 /);
    assert.equal((await read("o/busy", "report")).length, 2);
  });
});

test("when the shared request fails, every book is asked by itself", async () => {
  await withFetch((p) => (p === "/graphql" ? new Response("no", { status: 502 }) : new Response('[{"number":7}]')), async () => {
    const read = await bookIssueReader(opts);
    assert.deepEqual(await read("o/a", "report"), [{ number: 7 }]);
  });
});

test("a sync a program asked for waits until 10 minutes after the last; a person's does not", () => {
  const now = Date.parse("2026-12-24T10:06:00Z"), lastStart = "2026-12-24T10:00:00Z";
  assert.equal(pause({ actor: "porism-library-bot[bot]", lastStart, now }), 4 * 60 * 1000);
  assert.equal(pause({ actor: "znorwood2", lastStart, now }), 0);
  assert.equal(pause({ actor: "github-actions[bot]", lastStart, now: now + EVERY_MS }), 0);
  assert.equal(pause({ actor: "github-actions[bot]", lastStart: null, now }), 0);
});
