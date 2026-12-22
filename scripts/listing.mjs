// Listing pull requests: entries are listed as they are transcribed and merged in the book
// repository (Zach, 2026-12-21).  A volume's first listing pull request names the rights checker,
// and merging it is the volume's rights sign-off (README, "Who approves what"); later ones only
// list more entries, and the sync merges them itself.  A volume with entries still to come shows
// as "Partially listed" on the site (scripts/lib.mjs enrich).
// Runs from sync-jobs.mjs.  BOOK_TOKEN (the organization App) reads the book repositories and
// opens the pull request, so the catalog's own checks run on it.
import { entryElement } from "./book-skeleton.mjs";
import { gh } from "./github.mjs";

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
export function listedText(text, record, { ids, org, release, date, checker }) {
  const withFile = new Set(fileEntries(record));
  const list = new Set(ids);
  for (const e of record.contents || []) if (!withFile.has(e.id) && e.status !== "withdrawn") list.add(e.id);
  let s = text;
  if (checker && !/^  checked_by:/m.test(s)) {
    s = s.replace(/^(rights:\n(?:  .*\n)*?  evidence:.*\n)/m, `$1  checked_by: [${checker}]\n  checked_on: "${date}"\n`);
  }
  s = s.replace(/^status: .*$/m, "status: listed");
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
  let body = lines.slice(start + 1).join("\n");
  if (lines[start] === "editions: []") body = body.replace(/^\n*/, "");
  const items = body.split(/\n(?=  - )/).filter((x) => x.trim());
  const rest = items.filter((it) => !it.startsWith(`  - repo: ${repo}\n`));
  return head + "editions:\n" + edition + rest.map((it) => it.replace(/\n*$/, "\n")).join("");
}

export function listingBody(record, { ids, org, release, checker, signed }) {
  const titles = Object.fromEntries((record.contents || []).map((e) => [e.id, e.title]));
  return [
    `${ids.length} entr${ids.length === 1 ? "y is" : "ies are"} transcribed, AI-reviewed and merged in [${org}/${record.id}](https://github.com/${org}/${record.id}) (release ${release}) and not yet listed:`,
    "",
    ...ids.map((id) => `- \`${id}\`: ${titles[id] || ""}`),
    "",
    `This lists them, with the web edition https://${org}.github.io/${record.id}/ and its PDF. A volume whose entries are not all listed shows as "Partially listed".`,
    "",
    signed
      ? "The volume's rights were signed off at its first listing, so the catalog's sync merges this itself once it is opened."
      : `**Merging it is the volume's rights sign-off**${checker ? ` by @${checker}` : ""}: check that the scan's title page and date support the rights basis (\`${record.rights?.basis}\`: ${record.rights?.evidence || "no evidence given"}). Later entries are then listed without another sign-off.`,
    "",
    "Opened automatically by the catalog's sync (scripts/listing.mjs).",
  ].join("\n");
}

// Read the volume's entry files from its book repository; null when it has no repository yet.
// A missing entry file is left out (that entry is not ready).
async function readEntries(org, record, token) {
  try { await gh("GET", `/repos/${org}/${record.id}`, undefined, token); } catch { return null; }
  const files = {};
  for (const id of fileEntries(record)) {
    try {
      const f = await gh("GET", `/repos/${org}/${record.id}/contents/source/entries/${id}.ptx`, undefined, token);
      files[id] = Buffer.from(f.content, "base64").toString("utf8");
    } catch { /* not there */ }
  }
  return files;
}

// Open a listing pull request for every volume with entries ready to list and none open yet.
// A volume whose rights are already signed off gets its pull request merged by the sync.
export async function openListingPrs({ records, org, catalog, checker, token, dryRun, log = console.log }) {
  if (!org) return [];
  const opened = [];
  for (const { data: record, text, file } of records) {
    if (!record.survey?.done || ["withdrawn", "wanted"].includes(record.status)) continue;
    const files = dryRun ? null : await readEntries(org, record, token);
    if (!files) continue;
    const ids = newlyListable(record, files);
    if (!ids.length) continue;
    const branch = LISTING_BRANCH(record.id);
    const open = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/pulls?state=open&head=${catalog.owner}:${encodeURIComponent(branch)}`, undefined, token);
    if (open.length) continue;   // the last one waits for its sign-off
    const signed = Boolean(record.rights?.checked_by?.length);
    const head = await gh("GET", `/repos/${org}/${record.id}/commits/main`, undefined, token);
    const release = head.sha.slice(0, 7);
    const date = new Date().toISOString().slice(0, 10);
    const newText = listedText(text, record, { ids, org, release, date, checker });
    const base = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/git/ref/heads/main`, undefined, token);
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
      head: branch, base: "main", body: listingBody(record, { ids, org, release, checker, signed }),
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
