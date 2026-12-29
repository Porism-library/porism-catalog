// The link-references run against a local git repository, a small fake GitHub API and a
// stand-in for `theon xrefs` and `theon citations`: opens a pull request, leaves it alone when nothing changed or a
// person has worked on it, merges it when its checks pass unless told not to, and closes it when done.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { prBody } from "../scripts/link-references.mjs";
import { onlyLinksDiffer } from "../scripts/links.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BOT = "porism-library-bot[bot]";
const BOOK = "hardy-orders-infinity-1910";
const ENTRY = "source/entries/ch1.ptx";

function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "linkref-"));
  const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=Ann", "-c", "user.email=a@x", ...a], { encoding: "utf8" }).trim();
  const origin = path.join(tmp, "porism-library", BOOK);
  fs.mkdirSync(path.join(origin, "source/entries"), { recursive: true });
  fs.writeFileSync(path.join(origin, ENTRY), "see 5<!-- XREF: ch2 --> and Borel, p. 3\n");
  git(origin, "init", "-q", "-b", "main");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "seed");
  const theon = path.join(tmp, "theon.mjs");
  fs.writeFileSync(theon, `import fs from "node:fs";
if (process.env.GITHUB_TOKEN) throw new Error("the token leaked");
if (process.argv[2] === "citations") {
  const [, , , books, , , , index, , reports] = process.argv;
  fs.writeFileSync(index, "book,entry\\n");
  if (process.env.CITED) {
    const f = books + "/${BOOK}/${ENTRY}", t = fs.readFileSync(f, "utf8");
    fs.writeFileSync(f, t.replace("Borel, p. 3", '<url href="https://porism-library.org/borel-1898/ch1.html#ch1-page-3" visual="">Borel, p. 3</url>'));
    fs.writeFileSync(reports + "/${BOOK}.citations.md", "1 citation(s) of works that Porism has now link to them.");
  }
  console.log("1 citation(s); 1 link(s) made");
  process.exit(0);
}
const [, , , dir, , , report] = process.argv;
const f = dir + "/${ENTRY}", t = fs.readFileSync(f, "utf8");
fs.writeFileSync(f, t.replace("5<!-- XREF: ch2 -->", process.env.BAD ? "6" : '<xref ref="ch2" text="custom">5</xref>'));
fs.writeFileSync(report, "a report");
console.log((t.includes("XREF") ? 1 : 0) + " link(s) made; 0 reference(s) stay as comments");
`);
  const api = { pulls: [], merged: [], comments: [], checks: "success" };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const send = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      const p = new URL(req.url, "http://x").pathname.replace(`/repos/porism-library/${BOOK}`, "");
      const b = body ? JSON.parse(body) : {};
      const sha = () => git(origin, "rev-parse", "link-references");
      if (p === "") return send({ default_branch: "main" });
      if (p === "/pulls" && req.method === "GET") return send(api.pulls.filter((x) => x.state === "open").map((x) => ({ ...x, head: { sha: sha() } })));
      if (p === "/pulls") { api.pulls.push({ number: 7, state: "open", body: b.body }); return send({ number: 7 }); }
      if (p === "/pulls/7/commits") return send(git(origin, "log", "--format=%an", "main..link-references").split("\n").map((name) => ({ commit: { author: { name } } })));
      if (p === "/pulls/7/merge") { api.merged.push(b.sha); return send({}); }
      if (p === "/pulls/7") { Object.assign(api.pulls[0], b); return send({}); }
      if (p === "/issues/7/comments") { api.comments.push(b.body); return send({}); }
      if (p.endsWith("/check-runs")) return send({ check_runs: [{ app: { slug: "github-actions" }, status: "completed", conclusion: api.checks }] });
      res.writeHead(404); res.end("{}");
    });
  });
  for (const id of fs.readdirSync(path.join(ROOT, "books")).map((f) => f.replace(".yml", ""))) if (id !== BOOK) fs.mkdirSync(path.join(tmp, "porism-library", id), { recursive: true });
  const run = (extra = {}, args = []) => new Promise((resolve) => {
    execFile("node", ["scripts/link-references.mjs", "--only", BOOK, ...args], {
      cwd: ROOT, env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_TOKEN: "secret", LINK_REFERENCES_GIT: tmp,
        LINK_REFERENCES_BOT: BOT, THEON: `node ${theon}`, LINK_REFERENCES_AUTOMERGE: "off", ...extra } }, (err, out, errout) => resolve(out + errout));
  });
  return { tmp, origin, git, api, server, run };
}

test("one pull request per book, refreshed, merged when its checks pass, closed when done", async () => {
  const { tmp, origin, git, api, server, run } = setup();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    assert.match(await run({}, ["--dry-run"]), /1 link\(s\) made/);
    assert.equal(api.pulls.length, 0);
    assert.match(await run({ BAD: "1" }), /more than its links/);
    assert.equal(api.pulls.length, 0);
    assert.match(await run(), /opened #7/);
    assert.equal(git(origin, "show", `link-references:${ENTRY}`), 'see <xref ref="ch2" text="custom">5</xref> and Borel, p. 3');
    assert.match(api.pulls[0].body, /^a report/);
    assert.equal(api.merged.length, 0);                       // turned off for this run

    assert.match(await run(), /#7 already up to date/);
    api.checks = "failure";
    assert.match(await run({ LINK_REFERENCES_AUTOMERGE: "" }), /its checks failed/);
    assert.equal(api.merged.length, 0);
    api.checks = "success";
    assert.match(await run({ LINK_REFERENCES_AUTOMERGE: "" }), /merged porism-library/);
    assert.deepEqual(api.merged, [git(origin, "rev-parse", "link-references")]);

    // Main moves on: the same pull request is refreshed on top of it.
    fs.writeFileSync(path.join(origin, "source/entries/ch2.ptx"), "new\n");
    git(origin, "add", "."); git(origin, "commit", "-q", "-m", "ch2");
    assert.match(await run(), /refreshed #7/);
    assert.equal(git(origin, "rev-parse", "link-references^"), git(origin, "rev-parse", "main"));

    // A citation of a book the library has joins the same pull request.
    assert.match(await run({ CITED: "1" }), /refreshed #7: 1 link\(s\) made; .*; 1 citation\(s\)/);
    assert.match(git(origin, "show", `link-references:${ENTRY}`), /<url href="https:\/\/porism-library.org\/borel-1898\/ch1.html#ch1-page-3" visual="">Borel, p. 3<\/url>/);
    assert.match(api.pulls[0].body, /^1 citation\(s\).*\n\na report/);
    assert.equal(api.pulls[0].title, "Link references and citations");

    // A person's commit on the branch is never overwritten.
    git(origin, "checkout", "-q", "link-references"); fs.writeFileSync(path.join(origin, ENTRY), "see THAT\n");
    git(origin, "commit", "-qam", "by hand"); git(origin, "checkout", "-q", "main");
    assert.match(await run({ LINK_REFERENCES_AUTOMERGE: "" }), /made by a person; left alone/);
    assert.equal(api.merged.length, 1);
    assert.equal(git(origin, "show", `link-references:${ENTRY}`), "see THAT");

    // Merged: nothing is left to link.
    git(origin, "merge", "-q", "link-references");
    assert.match(await run(), /closed #7/);
    assert.equal(api.pulls[0].state, "closed");
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("a long report still fits in a pull request", () => {
  assert.ok(prBody("x".repeat(200000)).length < 65536);
});

test("only links count as links", () => {
  const before = '<p>Three. <fn><pubtitle>Crelle</pubtitle> 82, S. 178</fn></p>';
  const link = (href) => `<p xml:id="riesz-1910-page-451">Three. <fn><url href="${href}" visual=""><pubtitle>Crelle</pubtitle> 82, S. 178</url></fn></p>`;
  assert.ok(onlyLinksDiffer(before, link("https://porism-library.org/crelle-1877-v82/reye-1877.html#reye-1877-page-178")));
  assert.ok(!onlyLinksDiffer(before, link("https://example.org/")));
  assert.ok(!onlyLinksDiffer(before, link("https://porism-library.org/x/").replace("178<", "179<")));
});
