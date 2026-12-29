import { test } from "node:test";
import assert from "node:assert/strict";
import { tagOf, nextTag, changedEntries, pdfAction, syncReleases, withoutLinkEdits } from "../scripts/releases.mjs";
import { onlyLinksDiffer, wordsUnchanged } from "../scripts/links.mjs";
import { blobSha } from "../scripts/template.mjs";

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

test("links between entries are not a change since review", async () => {
  const was = '<p>by § 5\n  <!-- XREF: ch2, § 5 -->and <me>x=1</me></p>';
  const linked = '<p>by <xref ref="ch2-s5" text="custom">§ 5</xref>\n  and <me xml:id="ch1-eq-1">x=1</me></p>';
  assert.ok(onlyLinksDiffer(was, linked));
  assert.ok(!onlyLinksDiffer(was, linked.replace("§ 5<", "§ 6<")));
  assert.ok(wordsUnchanged(was, linked));
  assert.ok(wordsUnchanged("<p>a <em>limit point</em></p>", "<p>a <term>limit point</term></p>"));
  assert.ok(!wordsUnchanged("<p>a <em>limit point</em></p>", "<p>a <term>limit points</term></p>"));
  assert.ok(!wordsUnchanged("<p>a limit point</p>", "<p>a <term>limit point</term></p>"));
  assert.ok(!onlyLinksDiffer(was, linked.replace("x=1", "x=2")));
  assert.ok(!onlyLinksDiffer(was, linked.replace("and", 'and <xref ref="ch3"/>')));       // PreTeXt writes words there

  const f = (n) => `source/entries/ch${n}.ptx`;
  const texts = { [`v1/${f(1)}`]: was, [`HEADSHA/${f(1)}`]: linked, [`v1/${f(2)}`]: was, [`HEADSHA/${f(2)}`]: linked.replace("x=1", "x=2"), [`v1/${f(3)}`]: was };
  const before = { [f(1)]: blobSha(was), [f(2)]: blobSha(was), [f(3)]: blobSha(was) };
  const now = { [f(1)]: blobSha(linked), [f(2)]: blobSha(texts[`HEADSHA/${f(2)}`]), [f(3)]: "unreadable" };
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/commits/HEAD")) return new Response(JSON.stringify({ sha: "HEADSHA" }));
    const text = texts[String(url).replace("https://raw.githubusercontent.com/o/x-1900/", "")];
    return new Response(text ?? "no", { status: text === undefined ? 404 : 200 });
  };
  try {
    assert.deepEqual(await withoutLinkEdits("o/x-1900", "v1", before, now, "t"), { ...now, [f(1)]: before[f(1)] });
  } finally { globalThis.fetch = real; }
});
