// Releases of the books: every listing names the commit its review covers (review.release), and
// that commit gets a version tag in the book's repository (v1, v2, ...).  The tag starts the
// book's release.yml, which builds the PDF and attaches it to a GitHub Release: the fixed copy
// to cite, while the web edition goes on with corrections and redrawn figures.  The site shows
// which listed entries have changed since (releases.json).
// Runs from sync-jobs.mjs, from what the records and the repositories say, so a step that failed
// is taken up again by the next sync.  BOOK_TOKEN (the organization App) makes the tags: tags
// made with a workflow's own token would not start release.yml.
import { gh, ghAll, repoFiles } from "./github.mjs";
import { workerEdition } from "./figures.mjs";
import { wordsUnchanged } from "./links.mjs";
import { blobSha } from "./template.mjs";

const missing = (e) => String(e.message).includes(": 404 ");

// The tag that names a commit (sha: full or short), the latest version if there are several.
export function tagOf(tags, sha) {
  return tags.filter((t) => version(t.name) && t.commit.sha.startsWith(sha))
    .sort((a, b) => version(b.name) - version(a.name))[0]?.name || null;
}

const version = (name) => Number(/^v(\d+)/.exec(name)?.[1] || 0);

export function nextTag(tags) {
  return `v${Math.max(0, ...tags.map((t) => version(t.name))) + 1}`;
}

// The listed entries whose text or images differ between two file lists ({ path: blob sha }).
// An entry's images are named after it (assets/<id>-...); where one id begins another, the
// longer one has the image.
export function changedEntries(record, before, now) {
  const ids = (record.contents || []).map((e) => e.id);
  const changed = new Set();
  for (const file of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (before[file] === now[file]) continue;
    const entry = /^source\/entries\/(.+)\.ptx$/.exec(file)?.[1];
    const image = /^assets\/(.+)$/.exec(file)?.[1];
    if (entry) changed.add(entry);
    else if (image) changed.add(ids.filter((id) => image.startsWith(`${id}-`)).sort((a, b) => b.length - a.length)[0]);
  }
  return (record.contents || []).filter((e) => e.status === "listed" && changed.has(e.id)).map((e) => e.id);
}

const RAW = "https://raw.githubusercontent.com";

// { path: sha } of now, with the reviewed version's sha put back for each entry file whose only
// change since is links between entries (scripts/link-references.mjs) or words marked as a <term>
// or an <em>: the reviewed words stand.
// Read from the public raw files, which do not count against the App's hourly limit.  A file
// that cannot be read, or is not the version the list names, counts as changed.
export async function withoutLinkEdits(repo, tag, before, now, token) {
  const files = Object.keys(now).filter((f) => /^source\/entries\/.+\.ptx$/.test(f) && before[f] && before[f] !== now[f]);
  if (!files.length) return now;
  const sha = await gh("GET", `/repos/${repo}/commits/HEAD`, undefined, token).then((c) => c.sha, () => null);
  if (!sha) return now;
  const read = async (ref, f, blob) => {
    const res = await fetch(`${RAW}/${repo}/${ref}/${f}`);
    const text = res.ok ? await res.text() : null;
    return text !== null && blobSha(text) === blob ? text : null;
  };
  const out = { ...now };
  for (const f of files) {
    try {
      const [a, b] = await Promise.all([read(tag, f, before[f]), read(sha, f, now[f])]);
      if (a !== null && b !== null && wordsUnchanged(a, b)) out[f] = before[f];
    } catch { /* counts as changed */ }
  }
  return out;
}

// What to do about a tag that has no PDF yet, from the runs of the book's release.yml:
//   wait      a run is under way
//   dispatch  the tag's own run failed or never started (a commit from before release.yml, or
//             with an older one): build the tag once with the workflow on main
//   give-up   that failed too; a person can run it again (Actions, Release, Run workflow)
export function pdfAction(runs, tag) {
  const byHand = runs.filter((r) => r.event === "workflow_dispatch" && r.display_title === `Release ${tag}`);
  const own = runs.filter((r) => r.event === "push" && r.head_branch === tag);
  if ([...byHand, ...own].some((r) => r.status !== "completed")) return "wait";
  return byHand.length ? "give-up" : "dispatch";
}

async function releaseOf(repo, tag, token) {
  try {
    return await gh("GET", `/repos/${repo}/releases/tags/${tag}`, undefined, token);
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

async function buildPdf(repo, tag, token, log) {
  let runs = [];
  try {
    runs = (await gh("GET", `/repos/${repo}/actions/workflows/release.yml/runs?per_page=100`, undefined, token)).workflow_runs;
  } catch (e) {
    if (!missing(e)) throw e;
  }
  const action = pdfAction(runs, tag);
  if (action === "give-up") log(`::warning::${repo}: the PDF of ${tag} did not build; see the runs of its release.yml`);
  if (action !== "dispatch") return;
  await gh("POST", `/repos/${repo}/actions/workflows/release.yml/dispatches`, { ref: "main", inputs: { tag } }, token);
  log(`${repo}: building the PDF of ${tag} with the workflow on main`);
}

// Tag every listed volume's reviewed commit that has no tag yet, see that its PDF is built, and
// return what the site shows: { [id]: { tag, url, pdf, compare, changed: [entry ids] } }.
export async function syncReleases({ records, org, token, log = console.log }) {
  const out = {};
  if (!org) return out;
  await Promise.all(records.map(async ({ data: r }) => {
    const commit = r.status === "listed" && workerEdition(r, org)?.review.release;
    if (!commit) return;
    const repo = `${org}/${r.id}`, web = `https://github.com/${repo}`;
    try {
      const tags = await ghAll(`/repos/${repo}/tags`, token);
      let tag = tagOf(tags, commit), release = null;
      if (tag) {
        release = await releaseOf(repo, tag, token);
      } else {
        const { sha } = await gh("GET", `/repos/${repo}/commits/${commit}`, undefined, token);
        tag = nextTag(tags);
        await gh("POST", `/repos/${repo}/git/refs`, { ref: `refs/tags/${tag}`, sha }, token);
        log(`${repo}: tagged ${commit} as ${tag}`);
      }
      const pdf = release?.assets.find((a) => a.name.endsWith(".pdf"))?.browser_download_url || null;
      const [before, now] = await Promise.all([repoFiles(repo, token, tag), repoFiles(repo, token)]);
      out[r.id] = {
        tag, url: release?.html_url || `${web}/tree/${tag}`, pdf, compare: `${web}/compare/${tag}...main`,
        changed: changedEntries(r, before, await withoutLinkEdits(repo, tag, before, now, token)),
      };
      // A tag made just now has started its own run.
      if (!pdf && tagOf(tags, commit)) await buildPdf(repo, tag, token, log);
    } catch (e) {
      log(`::warning::${repo}: its release: ${String(e.message).slice(0, 200)}`);
    }
  }));
  return out;
}
