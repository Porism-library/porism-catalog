import { test } from "node:test";
import assert from "node:assert/strict";
import { tagOf, nextTag, changedEntries, pdfAction, syncReleases } from "../scripts/releases.mjs";

const SHA = "d6d133c" + "0".repeat(33), OTHER = "f".repeat(40);
const record = {
  id: "x-1900", status: "listed",
  contents: [{ id: "ch1", status: "listed" }, { id: "ch1-notes", status: "listed" }, { id: "ch2", status: "listed" }, { id: "ch3", status: "wanted" }],
  editions: [{ repo: "https://github.com/o/x-1900", made_with: "worker", review: { tier: "ai-reviewed", release: "d6d133c" } }],
};

test("versions go up by one, whatever order GitHub lists the tags in", () => {
  const tags = ["v9", "v10", "v2.1", "draft"].map((name) => ({ name, commit: { sha: name === "v2.1" || name === "v9" ? SHA : OTHER } }));
  assert.equal(nextTag(tags), "v11");
  assert.equal(nextTag([]), "v1");
  assert.equal(tagOf(tags, "d6d133c"), "v9");
  assert.equal(tagOf(tags, "abc"), null);
});

test("an entry has changed when its text or one of its images has", () => {
  const before = { "source/entries/ch1.ptx": "a", "source/entries/ch2.ptx": "b", "assets/ch1-notes-figure-1.svg": "c", "source/main.ptx": "m" };
  assert.deepEqual(changedEntries(record, before, before), []);
  assert.deepEqual(changedEntries(record, before, { ...before, "source/main.ptx": "n", "README.md": "r" }), []);
  assert.deepEqual(changedEntries(record, before, { ...before, "source/entries/ch2.ptx": "z" }), ["ch2"]);
  assert.deepEqual(changedEntries(record, before, { ...before, "assets/ch1-notes-figure-1.svg": "z" }), ["ch1-notes"]);
  // Merged since, but not listed yet.
  assert.deepEqual(changedEntries(record, before, { ...before, "source/entries/ch3.ptx": "z" }), []);
});

test("a tag without a PDF is built once more with main's workflow", () => {
  const own = { event: "push", head_branch: "v1", status: "completed" };
  const again = { event: "workflow_dispatch", display_title: "Release v1", head_branch: "main", status: "completed" };
  assert.equal(pdfAction([], "v1"), "dispatch");
  assert.equal(pdfAction([own], "v1"), "dispatch");
  assert.equal(pdfAction([{ ...own, status: "queued" }], "v1"), "wait");
  assert.equal(pdfAction([own, { ...again, status: "in_progress" }], "v1"), "wait");
  assert.equal(pdfAction([own, again], "v1"), "give-up");
  assert.equal(pdfAction([own, again], "v2"), "dispatch");
});

// A stand-in for one book repository.
async function run(records, repo) {
  const sent = [], log = [], real = globalThis.fetch;
  globalThis.fetch = async (url, { method, body }) => {
    const p = String(url).replace("https://api.github.com/repos/o/x-1900", "");
    const ok = (x, status = 200) => new Response(status === 204 ? null : JSON.stringify(x), { status });
    if (method === "POST") { sent.push([p, JSON.parse(body)]); return p === "/git/refs" ? ok({}) : ok(null, 204); }
    if (p.startsWith("/tags?")) return ok(repo.tags);
    if (p === "/commits/d6d133c") return ok({ sha: SHA });
    if (p.startsWith("/git/trees/HEAD")) return ok({ tree: [{ type: "blob", path: "source/entries/ch2.ptx", sha: "new" }] });
    if (p.startsWith("/git/trees/v1")) return ok({ tree: [{ type: "blob", path: "source/entries/ch2.ptx", sha: "old" }] });
    if (p === "/releases/tags/v1" && repo.release) return ok(repo.release);
    if (p.startsWith("/actions/workflows/release.yml/runs")) return ok({ workflow_runs: repo.runs });
    return new Response("no", { status: 404 });
  };
  try { return { out: await syncReleases({ records: records.map((data) => ({ data })), org: "o", token: "t", log: (l) => log.push(l) }), sent, log }; }
  finally { globalThis.fetch = real; }
}

test("a listed volume's reviewed commit is tagged, and its release and changes reported", async () => {
  const first = await run([record], { tags: [] });
  assert.deepEqual(first.sent, [["/git/refs", { ref: "refs/tags/v1", sha: SHA }]]);
  assert.deepEqual(first.out["x-1900"], { tag: "v1", url: "https://github.com/o/x-1900/tree/v1", pdf: null,
    compare: "https://github.com/o/x-1900/compare/v1...main", changed: ["ch2"] });

  const tags = [{ name: "v1", commit: { sha: SHA } }];
  const failed = await run([record], { tags, runs: [] });
  assert.deepEqual(failed.sent, [["/actions/workflows/release.yml/dispatches", { ref: "main", inputs: { tag: "v1" } }]]);

  const done = await run([record], { tags, release: { html_url: "rel", assets: [{ name: "x-1900-v1.pdf", browser_download_url: "pdf" }] } });
  assert.deepEqual(done.sent, []);
  assert.equal(done.out["x-1900"].pdf, "pdf");
  assert.equal(done.out["x-1900"].url, "rel");
});

test("volumes not listed are left alone, and one that cannot be read does not stop the sync", async () => {
  assert.deepEqual((await run([{ ...record, status: "in-progress" }], { tags: [] })).sent, []);
  const { out, log } = await run([{ ...record, editions: [{ ...record.editions[0], review: { release: "gone" } }] }], { tags: [] });
  assert.deepEqual(out, {});
  assert.match(log[0], /warning.*404/);
});
