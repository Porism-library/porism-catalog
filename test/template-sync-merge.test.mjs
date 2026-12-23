// The template sync against a small fake GitHub: opens the pull requests, merges the canary
// first, the rest once the canary's build has passed, and stops everything on a failed build.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadRaw } from "../scripts/lib.mjs";
import { wantedFiles, TITLE } from "../scripts/template-sync.mjs";
import { blobSha, manifestText, MANIFEST } from "../scripts/template.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BOT = "porism-library-bot[bot]";
const BOOKS = ["hardy-orders-infinity-1910", "lamb-infinitesimal-calculus-1902", "annals-of-mathematics-1912-v14"];

function fakeGitHub() {
  const blobs = {}, trees = {}, commits = {};
  let n = 0;
  const id = (p) => `${p}${String(++n).padStart(39, "0")}`;
  const putTree = (files) => { const t = id("t"); trees[t] = files; return t; };
  const putCommit = (c) => { const sha = id("c"); commits[sha] = { date: new Date().toISOString(), ...c }; return sha; };
  const repos = {}, issues = [];
  const state = { mainBuild: "success", repos, issues, commits };
  const { records, site } = loadRaw();
  for (const name of BOOKS) {
    const record = records.find((r) => r.data.id === name).data;
    const survey = fs.existsSync(`${ROOT}/surveys/${name}.yml`) ? fs.readFileSync(`${ROOT}/surveys/${name}.yml`, "utf8") : null;
    const { files } = wantedFiles(record, survey, site, {});
    // An older template: one stylesheet differs, and the record says so.
    const old = { ...files, "xsl/porism-html.xsl": files["xsl/porism-html.xsl"] + "<!-- old -->\n" };
    const all = { ...old, [MANIFEST]: manifestText(site.repo, "0ld", old, "000000000000"), "source/main.ptx": "<pretext/>\n" };
    const tree = {};
    for (const [p, t] of Object.entries(all)) { blobs[blobSha(t)] = t; tree[p] = blobSha(t); }
    const root = putCommit({ tree: putTree(tree), message: "Seed", parents: [] });
    const main = putCommit({ tree: commits[root].tree, message: "Merge pull request #1 from Porism-library/entry/ch1", parents: [root] });
    repos[name] = { refs: { main }, pulls: [] };
  }
  const runs = (sha) => {
    const c = commits[sha];
    const conclusion = c.message.startsWith(TITLE) && !c.author ? state.mainBuild : "success";   // the build after a sync merge
    return [{ app: { slug: "github-actions" }, status: conclusion === "in_progress" ? "in_progress" : "completed", conclusion }];
  };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const send = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o ?? {})); };
      const u = new URL(req.url, "http://x");
      const b = body ? JSON.parse(body) : {};
      const cat = u.pathname.match(/^\/repos\/porism-library\/porism-catalog\/issues$/);
      if (cat) {
        if (req.method === "POST") { issues.push(b); return send(201, { number: issues.length }); }
        return send(200, u.searchParams.get("page") === "1" ? issues.map((i) => ({ body: i.body })) : []);
      }
      const m = u.pathname.match(/^\/repos\/porism-library\/([^/]+)(\/.*)?$/);
      const repo = m && repos[m[1]];
      if (!repo) return send(404);
      const p = m[2] || "";
      const name = m[1];
      let x;
      if (p === "") return send(200, { default_branch: "main", full_name: `Porism-library/${name}` });
      if ((x = p.match(/^\/git\/ref\/heads\/(.+)$/)) && req.method === "GET") return repo.refs[x[1]] ? send(200, { object: { sha: repo.refs[x[1]] } }) : send(404);
      if ((x = p.match(/^\/git\/refs\/heads\/(.+)$/))) {
        if (req.method === "DELETE") { delete repo.refs[x[1]]; return send(204); }
        repo.refs[x[1]] = b.sha; return send(200);
      }
      if (p === "/git/refs") { repo.refs[b.ref.replace("refs/heads/", "")] = b.sha; return send(201); }
      if ((x = p.match(/^\/git\/commits\/(\w+)$/))) {
        const c = commits[x[1]];
        return send(200, { tree: { sha: c.tree }, message: c.message, committer: { date: c.date }, parents: c.parents.map((s) => ({ sha: s })) });
      }
      if (p === "/git/commits") return send(201, { sha: putCommit({ tree: b.tree, message: b.message, parents: b.parents, author: BOT }) });
      if ((x = p.match(/^\/git\/trees\/(\w+)$/))) return send(200, { tree: Object.entries(trees[x[1]]).map(([path, sha]) => ({ path, sha, type: "blob" })) });
      if (p === "/git/trees") {
        const t = { ...trees[b.base_tree] };
        for (const e of b.tree) { blobs[blobSha(e.content)] = e.content; t[e.path] = blobSha(e.content); }
        return send(201, { sha: putTree(t) });
      }
      if ((x = p.match(/^\/git\/blobs\/(\w+)$/))) return send(200, { encoding: "base64", content: Buffer.from(blobs[x[1]]).toString("base64") });
      if (p === "/pulls" && req.method === "GET") return send(200, repo.pulls.filter((pr) => pr.open).map((pr) => ({ number: pr.number })));
      if (p === "/pulls") { const pr = { number: repo.pulls.length + 2, open: true, comments: [] }; repo.pulls.push(pr); return send(201, { number: pr.number }); }
      const pr = (x = p.match(/^\/(?:pulls|issues)\/(\d+)/)) && repo.pulls.find((q) => q.number === Number(x[1]));
      if (pr && p.endsWith("/comments")) {
        if (req.method === "POST") { pr.comments.push(b.body); return send(201); }
        return send(200, u.searchParams.get("page") === "1" ? pr.comments.map((c) => ({ body: c })) : []);
      }
      const head = repo.refs["template-sync"];
      if (pr && p.endsWith("/merge")) {
        assert.equal(b.sha, head);
        repo.refs.main = putCommit({ tree: commits[head].tree, message: b.commit_title, parents: [repo.refs.main] });
        pr.open = false; pr.merged = true;
        return send(200);
      }
      if (pr && p.endsWith("/commits")) return send(200, [{ sha: head, author: { login: commits[head].author }, parents: commits[head].parents.map((s) => ({ sha: s })) }]);
      if (pr && p.endsWith("/files")) {
        const a = trees[commits[commits[head].parents[0]].tree], h = trees[commits[head].tree];
        return send(200, Object.keys(h).filter((f) => a[f] !== h[f]).map((filename) => ({ filename, status: "modified" })));
      }
      if (pr && req.method === "PATCH") { if (b.state === "closed") pr.open = false; return send(200); }
      if (pr) return send(200, { user: { login: BOT }, head: { ref: "template-sync", sha: head, repo: { full_name: `Porism-library/${name}` } }, base: { ref: "main" } });
      if ((x = p.match(/^\/commits\/(\w+)\/check-runs$/))) return send(200, { check_runs: runs(x[1]) });
      if (p.match(/\/(assignees|requested_reviewers)$/)) return send(201);
      return send(500, { message: `fake GitHub has no ${req.method} ${p}` });
    });
  });
  return { server, state };
}

function run(port, env = {}) {
  return new Promise((resolve) => {
    execFile("node", ["scripts/template-sync.mjs"], {
      cwd: ROOT,
      env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${port}`, GITHUB_TOKEN: "x", CATALOG_TOKEN: "y",
        GITHUB_REPOSITORY: "porism-library/porism-catalog", GITHUB_SHA: "abc", TEMPLATE_SYNC_BOT: BOT, NO_PROXY: "127.0.0.1",
        TEMPLATE_SYNC_WAIT_MINUTES: "0", ...env },
    }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, out: stdout + stderr }));
  });
}

const merged = (state) => BOOKS.filter((b) => state.repos[b].pulls.some((p) => p.merged));

test("staged auto-merge: canary first, the rest after its build passes", async () => {
  const { server, state } = fakeGitHub();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    let r = await run(port);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /canary: hardy-orders-infinity-1910/);
    assert.deepEqual(merged(state), ["hardy-orders-infinity-1910"]);
    // The others' pull requests stay open while the canary's build runs.
    state.mainBuild = "in_progress";
    r = await run(port);
    assert.match(r.out, /waiting for hardy-orders-infinity-1910's build/);
    assert.deepEqual(merged(state), ["hardy-orders-infinity-1910"]);
    // Built: the rest are merged, and every book is now up to date.
    state.mainBuild = "success";
    r = await run(port);
    assert.match(r.out, /template proven on hardy-orders-infinity-1910/);
    assert.deepEqual(merged(state).sort(), [...BOOKS].sort());
    r = await run(port);
    assert.doesNotMatch(r.out, /opened|merged /);
    assert.equal(state.issues.length, 0);
  } finally {
    server.close();
  }
});

test("staged auto-merge: a failed canary build stops every merge and opens one issue", async () => {
  const { server, state } = fakeGitHub();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    state.mainBuild = "failure";
    await run(port);
    assert.deepEqual(merged(state), ["hardy-orders-infinity-1910"]);
    let r = await run(port);
    assert.match(r.out, /halted: hardy-orders-infinity-1910/);
    await run(port);
    assert.deepEqual(merged(state), ["hardy-orders-infinity-1910"]);
    assert.equal(state.issues.length, 1);
    assert.match(state.issues[0].title, /Template sync halted/);
    assert.deepEqual(state.issues[0].assignees, ["znorwood2"]);
    // Turned off, it opens and refreshes pull requests but merges nothing.
    r = await run(port, { TEMPLATE_SYNC_AUTOMERGE: "off" });
    assert.match(r.out, /Auto-merge is off/);
  } finally {
    server.close();
  }
});

test("a pull request with someone else's commit is left for a person", async () => {
  const { server, state } = fakeGitHub();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    await run(port, { TEMPLATE_SYNC_AUTOMERGE: "off" });
    const lamb = state.repos["lamb-infinitesimal-calculus-1902"];
    state.commits[lamb.refs["template-sync"]].author = "somebody";
    const hardy = state.repos["hardy-orders-infinity-1910"];
    state.commits[hardy.refs["template-sync"]].author = "somebody";
    const r = await run(port);
    assert.match(r.out, /canary: annals-of-mathematics-1912-v14/);
    assert.deepEqual(merged(state), ["annals-of-mathematics-1912-v14"]);
    assert.match(lamb.pulls[0].comments.join("\n"), /will not merge this by itself: has commits not made by the template sync/);
  } finally {
    server.close();
  }
});

test("one run sees a whole rollout through when it may wait", async () => {
  const { server, state } = fakeGitHub();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    const r = await run(port, { TEMPLATE_SYNC_WAIT_MINUTES: "1", TEMPLATE_SYNC_POLL_SECONDS: "0.2" });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /canary: hardy-orders-infinity-1910/);
    assert.match(r.out, /template proven on hardy-orders-infinity-1910/);
    assert.deepEqual(merged(state).sort(), [...BOOKS].sort());
    assert.doesNotMatch(r.out, /Still waiting/);
  } finally {
    server.close();
  }
});
