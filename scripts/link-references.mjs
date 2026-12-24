// Turns references between a book's entries into links once their targets are transcribed.  An
// entry is written before the entries it refers to may exist, so such a reference is left as
// printed words with an XREF comment.  For each book repository this runs the worker's
// `theon xrefs` (no agent, no tokens; it links only what is unambiguous and never changes a
// printed word) and opens, or refreshes, one pull request from the branch `link-references`.
//   node scripts/link-references.mjs [--dry-run] [--only <id>]
// Needs git and `theon` (THEON: another command).  Without --dry-run also GITHUB_TOKEN, an
// installation token of the organization App with Contents and Pull requests write and Checks
// read on the book repositories, and LINK_REFERENCES_BOT, the App's bot login.
// Each pull request is merged once its checks have passed; LINK_REFERENCES_AUTOMERGE=off leaves
// that to a person.  An entry that would change in more than its links stops that book.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadRaw } from "./lib.mjs";
import { gh } from "./github.mjs";
import { onlyLinksDiffer } from "./links.mjs";
import { runsState } from "./template-sync.mjs";

export const BRANCH = "link-references";
export const TITLE = "Link references between entries";
const MAX_REPORT = 60000;     // GitHub takes a body of 65,536 characters

// The commands below never see the App's token, except git, which gets it as a header.
const bare = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN/.test(k)));
const base = process.env.LINK_REFERENCES_GIT || "https://github.com";

function git(dir, args, { token = false, ok = false } = {}) {
  const env = { ...bare(), GIT_TERMINAL_PROMPT: "0" };
  if (token && process.env.GITHUB_TOKEN) {
    const auth = Buffer.from(`x-access-token:${process.env.GITHUB_TOKEN}`).toString("base64");
    Object.assign(env, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.${base}/.extraheader`, GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${auth}` });
  }
  try {
    return execFileSync("git", ["-C", dir, ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).trim();
  } catch (e) {
    if (ok) return null;
    throw new Error(`git ${args[0]}: ${String(e.stderr || e.message).trim().slice(0, 300)}`);
  }
}

export function prBody(report) {
  const cut = report.length > MAX_REPORT ? `${report.slice(0, MAX_REPORT)}\n\n(cut short)\n` : report;
  return `${cut}\nOpened by the catalog's *Link references* workflow (\`scripts/link-references.mjs\`), which runs the worker's \`theon xrefs\`. ` +
    "It has checked that nothing but links differs. The workflow merges this pull request once its checks pass, unless a person has committed to it.\n";
}

// Clones the book, links what can be linked and commits it.  null when there is nothing to do.
export function prepare(org, id, dir, bot) {
  if (git(path.dirname(dir), ["clone", "-q", "--depth", "1", `${base}/${org}/${id}`, dir], { ok: true }) === null) return { msg: "no repository" };
  if (!fs.existsSync(path.join(dir, "source", "entries"))) return { msg: "no entries" };
  const report = path.join(path.dirname(dir), `${id}.md`);
  const [cmd, ...pre] = (process.env.THEON || "theon").split(" ");
  const said = execFileSync(cmd, [...pre, "xrefs", dir, "--write", "--report", report], { env: bare(), encoding: "utf8", maxBuffer: 1 << 28 });
  const summary = said.split("\n").find((l) => /^\d+ link\(s\)/.test(l)) || "";
  const changed = git(dir, ["status", "--porcelain"]).split("\n").filter(Boolean).map((l) => l.trim().replace(/^\S+\s+/, ""));
  if (!changed.length) return { msg: summary, changed: false };
  const stray = changed.filter((f) => !/^source\/entries\/[a-z0-9-]+\.ptx$/.test(f));
  if (stray.length) throw new Error(`changed files other than entries: ${stray.join(", ")}`);
  for (const f of changed) {
    if (!onlyLinksDiffer(git(dir, ["show", `HEAD:${f}`]), fs.readFileSync(path.join(dir, f), "utf8").trim())) throw new Error(`${f} would change in more than its links`);
  }
  const who = bot || "porism-catalog";
  git(dir, ["add", "source/entries"]);
  git(dir, ["-c", `user.name=${who}`, "-c", `user.email=${who}@users.noreply.github.com`, "commit", "-q", "-m",
    `${TITLE}\n\nMade by the catalog's link-references workflow with the worker's \`theon xrefs\`: ${summary}.`]);
  return { msg: summary, changed: true, report: fs.readFileSync(report, "utf8") };
}

async function publish(org, id, dir, work, bot) {
  const api = `/repos/${org}/${id}`;
  const open = (await gh("GET", `${api}/pulls?state=open&head=${encodeURIComponent(`${org}:${BRANCH}`)}`))[0];
  if (!work.changed) {
    if (open) {
      await gh("POST", `${api}/issues/${open.number}/comments`, { body: "Nothing is left to link on the default branch; closing.\n" });
      await gh("PATCH", `${api}/pulls/${open.number}`, { state: "closed" });
    }
    return { msg: open ? `nothing to link; closed #${open.number}` : "nothing to link" };
  }
  const main = (await gh("GET", api)).default_branch;
  if (open) {
    // Someone may have corrected a link by hand there: that work is not ours to replace.
    const commits = await gh("GET", `${api}/pulls/${open.number}/commits?per_page=100`);
    if (commits.some((c) => c.commit?.author?.name !== bot)) return { msg: `#${open.number} has commits made by a person; left alone` };
    git(dir, ["fetch", "-q", "--depth", "2", "origin", BRANCH]);
    const same = git(dir, ["rev-parse", "FETCH_HEAD^{tree}"]) === git(dir, ["rev-parse", "HEAD^{tree}"]);
    if (same) return { msg: `#${open.number} already up to date`, pr: open.number, sha: open.head.sha };
  }
  git(dir, ["push", "-q", "--force", "origin", `HEAD:refs/heads/${BRANCH}`], { token: true });
  const sha = git(dir, ["rev-parse", "HEAD"]);
  const body = prBody(work.report);
  if (open) {
    await gh("PATCH", `${api}/pulls/${open.number}`, { title: TITLE, body });
    return { msg: `refreshed #${open.number}: ${work.msg}`, pr: open.number, sha };
  }
  const pr = await gh("POST", `${api}/pulls`, { title: TITLE, head: BRANCH, base: main, body, maintainer_can_modify: true });
  return { msg: `opened #${pr.number}: ${work.msg}`, pr: pr.number, sha };
}

const WAIT_MINUTES = Number(process.env.LINK_REFERENCES_WAIT_MINUTES ?? 40);     // the App's token lasts an hour
const POLL_SECONDS = Number(process.env.LINK_REFERENCES_POLL_SECONDS ?? 60);

// Merges the pull requests this run made or found up to date, each once its checks pass on the
// very commit this run produced.  One whose checks fail, or that no longer merges, is left.
export async function mergePassing(org, prs) {
  const deadline = Date.now() + WAIT_MINUTES * 60e3;
  let waiting = prs;
  while (waiting.length) {
    const next = [];
    for (const p of waiting) {
      const api = `/repos/${org}/${p.id}`;
      const got = await gh("GET", `${api}/commits/${p.sha}/check-runs?per_page=100`);
      const state = runsState(got.check_runs.filter((r) => r.app?.slug === "github-actions"));
      if (state === "pending") next.push(p);
      else if (state === "failed") console.log(`::warning::${org}/${p.id}#${p.pr}: its checks failed; left for a person`);
      else {
        try {
          await gh("PUT", `${api}/pulls/${p.pr}/merge`, { sha: p.sha, merge_method: "squash", commit_title: `${TITLE} (#${p.pr})` });
          console.log(`merged ${org}/${p.id}#${p.pr}`);
        } catch (e) {
          console.log(`::warning::${org}/${p.id}#${p.pr}: GitHub refused the merge: ${String(e.message).slice(0, 200)}`);
        }
      }
    }
    waiting = next;
    if (!waiting.length || Date.now() + POLL_SECONDS * 1e3 > deadline) break;
    await new Promise((r) => setTimeout(r, POLL_SECONDS * 1e3));
  }
  if (waiting.length) console.log(`Checks still running, left for the next run: ${waiting.map((p) => p.id).join(", ")}`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
  const { records, site } = loadRaw();
  const org = site.book_org;
  const bot = process.env.LINK_REFERENCES_BOT;
  if (!dryRun && !bot) throw new Error("LINK_REFERENCES_BOT is not set");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "link-references-"));
  const prs = [];
  let failed = 0;
  for (const { data } of records) {
    if (!data.survey?.done || (only && data.id !== only)) continue;
    try {
      const dir = path.join(tmp, data.id);
      const work = prepare(org, data.id, dir, bot);
      if (work.changed === undefined || dryRun) { console.log(`${org}/${data.id}: ${work.msg}`); continue; }
      const out = await publish(org, data.id, dir, work, bot);
      console.log(`${org}/${data.id}: ${out.msg}`);
      if (out.pr) prs.push({ id: data.id, pr: out.pr, sha: out.sha });
    } catch (e) {
      failed++;
      console.log(`::error::${org}/${data.id}: ${String(e.message).slice(0, 300)}`);
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!dryRun && process.env.LINK_REFERENCES_AUTOMERGE !== "off") await mergePassing(org, prs);
  if (failed) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
