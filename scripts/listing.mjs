// Listing pull requests: entries are listed as they are transcribed and merged in the book
// repository (Zach, 2026-12-21).  A volume's rights are signed off once (README, "Who approves
// what"): for a scouted or requested volume when a person merged the pull request that proposed it, for any other by
// merging its first listing pull request, which names the rights checker.  Every other listing
// only lists more entries, and the sync merges it itself.  A volume with entries still to come shows
// as "Partially listed" on the site (scripts/lib.mjs enrich).
// Runs from sync-jobs.mjs.  BOOK_TOKEN (the organization App) reads the book repositories and
// opens the pull request, so the catalog's own checks run on it.
import { entryElement, placeholders } from "./book-skeleton.mjs";
import { blobSha } from "./template.mjs";
import { gh, ghAll, repoFiles } from "./github.mjs";
import * as yaml from "js-yaml";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib.mjs";

export const PLACEHOLDER = "Not yet transcribed";
export const LISTING_BRANCH = (id) => `listing/${id}`;

// Entries that have their own file in source/entries (parts and generated front matter do not).
export function fileEntries(record) {
  return (record.contents || []).filter((e) => e.status !== "withdrawn" && entryElement(e) && entryElement(e) !== "part").map((e) => e.id);
}

// Entries that are ready to list: their file is transcribed (files: { id: text }; an id that is
// missing was not read) and they are not listed yet.
export function newlyListable(record, files) {
  if (!record.survey?.done || ["withdrawn", "wanted"].includes(record.status)) return [];
  const byId = Object.fromEntries((record.contents || []).map((e) => [e.id, e]));
  return fileEntries(record).filter((id) => byId[id].status !== "listed"
    && typeof files[id] === "string" && !files[id].includes(PLACEHOLDER));
}

// The record's YAML text with the given entries listed (and, on the first listing, the entries
// that have no file of their own: parts and front matter PreTeXt makes), the volume listed, the
// rights checker named if none is, and the worker edition added or replaced so that it covers
// every listed entry.  Text edits keep the file's own layout.
// checkedOn: the day of the sign-off, when it was before the listing.
export function listedText(text, record, { ids, org, release, date, checker, checkedOn = date }) {
  const withFile = new Set(fileEntries(record));
  const list = new Set(ids);
  for (const e of record.contents || []) if (!withFile.has(e.id) && e.status !== "withdrawn") list.add(e.id);
  let s = text;
  if (checker && !/^  checked_by:/m.test(s)) {
    // The evidence may run over several, deeper-indented lines: go after the last of them.
    s = s.replace(/^(rights:\n(?:  .*\n)*?  evidence:.*\n(?:\n*    .*\n)*)/m, `$1  checked_by: [${checker}]\n  checked_on: "${checkedOn}"\n`);
    s = s.replace("; to be confirmed by a person.", "; confirmed by the rights checker named here.");
  }
  s = s.replace(/^status: .*$/m, "status: listed");
  // The day the volume was first listed; later entries leave it alone.
  if (!/^listed_on:/m.test(s)) s = s.replace(/^status: listed$/m, `status: listed\nlisted_on: "${date}"`);
  let inContents = false, current = null;
  s = s.split("\n").map((line) => {
    if (/^\S/.test(line)) { inContents = line.startsWith("contents:"); current = null; return line; }
    if (!inContents) return line;
    const m = line.match(/^  - id: (\S+)/);
    if (m) current = m[1].replace(/^["']|["']$/g, "");
    if (current && list.has(current) && /^    status: /.test(line)) return "    status: listed";
    return line;
  }).join("\n");
  const listed = (record.contents || []).filter((e) => e.status === "listed" || list.has(e.id)).map((e) => e.id);
  const repo = `https://github.com/${org}/${record.id}`;
  const edition = [
    `  - repo: ${repo}`,
    `    html: https://${org}.github.io/${record.id}/`,
    `    pdf: https://${org}.github.io/${record.id}/${record.id}.pdf`,
    `    made_with: worker`,
    `    covers: [${listed.join(", ")}]`,
    `    review:`,
    `      tier: ai-reviewed`,
    `      release: "${release}"`,
    `      ai_reviewer: "Each entry reviewed against the scan by AI (theon finish: Claude, and Codex where configured), findings fixed or answered before merge."`,
    `      date: "${date}"`,
  ].join("\n") + "\n";
  // Drop an earlier worker edition of this repository, then put the new one first.
  const lines = s.split("\n");
  const start = lines.findIndex((l) => l === "editions:" || l.startsWith("editions: "));
  if (start < 0) return s.replace(/\n*$/, "\n") + "editions:\n" + edition;
  const head = lines.slice(0, start).join("\n") + "\n";
  // The editions end at the next top-level key; whatever follows them stays.
  const next = lines.findIndex((l, i) => i > start && /^[^\s#-]/.test(l));
  const tail = next < 0 ? "" : lines.slice(next).join("\n");
  let body = lines.slice(start + 1, next < 0 ? undefined : next).join("\n");
  if (lines[start] === "editions: []") body = body.replace(/^\n*/, "");
  const items = body.split(/\n(?=  - )/).filter((x) => x.trim());
  const rest = items.filter((it) => !it.startsWith(`  - repo: ${repo}\n`));
  return head + "editions:\n" + edition + rest.map((it) => it.replace(/\n*$/, "\n")).join("") + tail;
}

export function listingBody(record, { ids, org, release, checker, signed, glyphs }) {
  const titles = Object.fromEntries((record.contents || []).map((e) => [e.id, e.title]));
  return [
    `${ids.length} entr${ids.length === 1 ? "y is" : "ies are"} transcribed, AI-reviewed and merged in [${org}/${record.id}](https://github.com/${org}/${record.id}) (release ${release}) and not yet listed:`,
    "",
    ...ids.map((id) => `- \`${id}\`: ${titles[id] || ""}`),
    "",
    `This lists them, with the web edition https://${org}.github.io/${record.id}/ and its PDF. A volume whose entries are not all listed shows as "Partially listed".`,
    "",
    ...(glyphs ? [`[The volume's glyph sheet](${glyphs}) shows how look-alike symbols were read, beside the scan.`, ""] : []),
    signed
      ? "The volume's rights are already signed off, so the catalog's sync merges this itself once it is opened."
      : `**Merging it is the volume's rights sign-off**${checker ? ` by @${checker}` : ""}: check that the scan's title page and date support the rights basis (\`${record.rights?.basis}\`: ${record.rights?.evidence || "no evidence given"}). Later entries are then listed without another sign-off.`,
    "",
    "Opened automatically by the catalog's sync (scripts/listing.mjs).",
  ].join("\n");
}

// Whether the record came in a pull request that asked for its rights sign-off: a scout's (the
// worker's theon/jobs/scout.py writes this) or an accepted request's (scripts/accept-request.mjs).
export const scouted = (record) => /Proposed (by a scout|from request #\d+)/.test(record.rights?.evidence || "");

// Who signed off a scouted record's rights by merging the pull request that added it, and when:
// { by, on }, or null when that was not the rights checker (then the first listing asks).
export async function scoutApproval({ record, file, catalog, checker, token }) {
  if (!checker || !scouted(record)) return null;
  const base = `/repos/${catalog.owner}/${catalog.repo}`;
  const added = (await ghAll(`${base}/commits?sha=main&path=${encodeURIComponent(file)}`, token)).at(-1);
  if (!added) return null;
  for (const { number, merged_at } of await gh("GET", `${base}/commits/${added.sha}/pulls`, undefined, token)) {
    if (!merged_at) continue;
    const pr = await gh("GET", `${base}/pulls/${number}`, undefined, token);
    if (pr.merged_by?.login?.toLowerCase() === checker.toLowerCase()) return { by: pr.merged_by.login, on: merged_at.slice(0, 10) };
  }
  return null;
}

// What a run does with a volume, from its record as it is on main now (not as it was when the
// run began: a sign-off merged meanwhile must not be asked for again).
//   wait   an open sign-off, or nothing to list
//   close  close the open pull request: the volume is signed off and it lists nothing new
//   open   open one, after closing the stale open one if there is any
export function listingAction({ ids, signed, open }) {
  if (open && !signed) return "wait";
  if (!ids.length) return open ? "close" : "wait";
  return "open";
}

// The entry files of every surveyed volume: { [id]: files }.  A fully listed volume has nothing
// to read, but is still looked at, so that a pull request left open for it is closed.
export async function readAllEntries({ records, org, token }) {
  const out = {};
  if (!org) return out;
  await Promise.all(records.map(async ({ data: r }) => {
    if (!r.survey?.done || ["withdrawn", "wanted"].includes(r.status)) return;
    if (fileEntries(r).every((id) => r.contents.find((e) => e.id === id).status === "listed")) { out[r.id] = {}; return; }
    const files = await readEntries(org, r, token);
    if (files) out[r.id] = files;
  }));
  return out;
}

// Read the volume's unlisted entry files from its book repository; null when it has no repository
// yet.  An entry whose file is missing, or still the placeholder the catalog seeded, is left out
// without being fetched (it is not ready).  A failure other than "not there" stops the run, so
// that a hiccup on GitHub's side never reads as an entry still to be transcribed.
async function readEntries(org, record, token) {
  const shas = await repoFiles(`${org}/${record.id}`, token);
  if (!shas) return null;
  const byId = Object.fromEntries(record.contents.map((e) => [e.id, e]));
  const files = {};
  for (const id of fileEntries(record)) {
    const sha = shas[`source/entries/${id}.ptx`];
    if (byId[id].status === "listed" || !sha || placeholders(byId[id], entryElement(byId[id])).some((t) => sha === blobSha(t))) continue;
    const f = await gh("GET", `/repos/${org}/${record.id}/git/blobs/${sha}`, undefined, token);
    files[id] = Buffer.from(f.content, "base64").toString("utf8");
  }
  return files;
}

// Open a listing pull request for every volume with entries ready to list and none open yet.
// A volume whose rights are already signed off gets its pull request merged by the sync.
// entries: what readAllEntries returned.
export async function openListingPrs({ records, entries, org, catalog, checker, token, dryRun, log = console.log }) {
  if (!org) return [];
  const opened = [];
  for (const { data: { id }, file } of records) {
    const files = dryRun ? null : entries[id];
    if (!files) continue;
    // The checkout may be minutes old, and its text would also undo any later edit of the record.
    const base = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/git/ref/heads/main`, undefined, token);
    const now = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/contents/${file}?ref=${base.object.sha}`, undefined, token);
    const text = Buffer.from(now.content, "base64").toString("utf8");
    const record = yaml.load(text);
    const ids = newlyListable(record, files);
    const branch = LISTING_BRANCH(record.id);
    const open = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/pulls?state=open&head=${catalog.owner}:${encodeURIComponent(branch)}`, undefined, token);
    const approval = record.rights?.checked_by?.length || (!ids.length && !open.length) ? null
      : await scoutApproval({ record, file, catalog, checker, token });
    const signed = Boolean(record.rights?.checked_by?.length || approval);
    const action = listingAction({ ids, signed, open: open.length > 0 });
    if (action === "wait") continue;
    for (const old of open) {
      await gh("PATCH", `/repos/${catalog.owner}/${catalog.repo}/pulls/${old.number}`, { state: "closed" }, token);
      log(`closed ${old.html_url}: the volume's rights are already signed off`);
    }
    if (action === "close") continue;
    const head = await gh("GET", `/repos/${org}/${record.id}/commits/main`, undefined, token);
    const release = head.sha.slice(0, 7);
    const date = new Date().toISOString().slice(0, 10);
    const newText = listedText(text, record, { ids, org, release, date, checker: approval?.by || checker, checkedOn: approval?.on });
    const sheet = `surveys/${id}-glyphs.png`;
    const glyphs = fs.existsSync(path.join(ROOT, sheet)) ? `https://github.com/${catalog.owner}/${catalog.repo}/blob/main/${sheet}` : null;
    try {
      await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: base.object.sha }, token);
    } catch {
      await gh("PATCH", `/repos/${catalog.owner}/${catalog.repo}/git/refs/heads/${branch}`, { sha: base.object.sha, force: true }, token);
    }
    const cur = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/contents/${file}?ref=${encodeURIComponent(branch)}`, undefined, token);
    const n = ids.length;
    await gh("PUT", `/repos/${catalog.owner}/${catalog.repo}/contents/${file}`, {
      message: signed ? `List ${n} more entr${n === 1 ? "y" : "ies"} of ${record.title}` : `List ${record.title}: first entries, rights sign-off`,
      content: Buffer.from(newText).toString("base64"), sha: cur.sha, branch,
    }, token);
    const pr = await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/pulls`, {
      title: signed ? `List ${n} more entr${n === 1 ? "y" : "ies"} of ${record.title}` : `List ${record.title} (rights sign-off, ${n} entr${n === 1 ? "y" : "ies"})`,
      head: branch, base: "main", body: listingBody(record, { ids, org, release, checker, signed, glyphs }),
    }, token);
    if (signed) {
      try {
        await gh("PUT", `/repos/${catalog.owner}/${catalog.repo}/pulls/${pr.number}/merge`, { merge_method: "squash" }, token);
        log(`listed ${n} more entries of ${record.id}: ${pr.html_url}`);
      } catch (e) {
        log(`::warning::${pr.html_url} could not be merged (${String(e.message).slice(0, 120)}); it waits for a person`);
      }
    } else {
      if (checker) {
        try {
          await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/issues/${pr.number}/assignees`, { assignees: [checker] }, token);
        } catch { /* an assignee who cannot be assigned: the pull request stands */ }
      }
      log(`listing pull request for ${record.id} (rights sign-off): ${pr.html_url}`);
    }
    opened.push(pr.html_url);
  }
  return opened;
}
