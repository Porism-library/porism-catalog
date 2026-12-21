// The listing pull request: when every entry of a volume is transcribed in its book repository,
// open a catalog pull request that lists the volume, its entries and its web edition, and names
// the rights checker.  Merging it is the rights sign-off (README, "Who approves what"), so a
// person still decides; this only makes sure the request is never forgotten.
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

// Whether a volume waits for its listing pull request: surveyed, not yet listed, every entry
// with a file transcribed (files: { id: text }, missing ids = not read).
export function readyToList(record, files) {
  if (!record.survey?.done || ["listed", "withdrawn", "wanted"].includes(record.status)) return false;
  const ids = fileEntries(record);
  return ids.length > 0 && ids.every((id) => typeof files[id] === "string" && !files[id].includes(PLACEHOLDER));
}

// The record's YAML text with the volume and every entry listed, the rights checker named, and
// the worker edition added (or replaced).  Text edits keep the file's own layout.
export function listedText(text, record, { org, release, date, checker }) {
  let s = text;
  if (checker && !/^  checked_by:/m.test(s)) {
    s = s.replace(/^(rights:\n(?:  .*\n)*?  evidence:.*\n)/m, `$1  checked_by: [${checker}]\n  checked_on: "${date}"\n`);
  }
  s = s.replace(/^status: .*$/m, "status: listed");
  s = s.replace(/^( {4}status: )(?!withdrawn).*$/gm, "$1listed");
  const repo = `https://github.com/${org}/${record.id}`;
  const covers = (record.contents || []).filter((e) => e.status !== "withdrawn").map((e) => e.id);
  const edition = [
    `  - repo: ${repo}`,
    `    html: https://${org}.github.io/${record.id}/`,
    `    pdf: https://${org}.github.io/${record.id}/${record.id}.pdf`,
    `    made_with: worker`,
    `    covers: [${covers.join(", ")}]`,
    `    review:`,
    `      tier: ai-reviewed`,
    `      release: ${release}`,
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
  const rest = items.filter((it) => !it.startsWith(`  - repo: ${repo}\n`) && it.trim() !== `- repo: ${repo}`);
  return head + "editions:\n" + edition + rest.map((it) => it.replace(/\n*$/, "\n")).join("");
}

export function listingBody(record, { org, release, checker }) {
  return [
    `Every entry of *${record.title}* is transcribed and merged in [${org}/${record.id}](https://github.com/${org}/${record.id}) (release ${release}).`,
    "",
    `This pull request lists the volume and its entries with the web edition https://${org}.github.io/${record.id}/ and its PDF.`,
    "",
    `**Merging it is the rights sign-off**${checker ? ` by @${checker}` : ""}: check that the scan's title page and date support the rights basis (\`${record.rights?.basis}\`: ${record.rights?.evidence || "no evidence given"}), and that the edition reads well.`,
    "",
    "Opened automatically by the catalog's sync when the volume's last entry merged.",
  ].join("\n");
}

// Read the volume's entry files from its book repository.
async function readEntries(org, record, token) {
  const files = {};
  for (const id of fileEntries(record)) {
    try {
      const f = await gh("GET", `/repos/${org}/${record.id}/contents/source/entries/${id}.ptx`, undefined, token);
      files[id] = Buffer.from(f.content, "base64").toString("utf8");
    } catch {
      return null;   // no repository yet, or an entry file missing: not ready
    }
  }
  return files;
}

// Open the listing pull request for every volume that is ready and has none yet.
export async function openListingPrs({ records, org, catalog, checker, token, dryRun, log = console.log }) {
  if (!org) return [];
  const opened = [];
  for (const { data: record, text, file } of records) {
    if (!record.survey?.done || ["listed", "withdrawn", "wanted"].includes(record.status)) continue;
    const files = dryRun ? null : await readEntries(org, record, token);
    if (!files || !readyToList(record, files)) continue;
    const branch = LISTING_BRANCH(record.id);
    const open = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/pulls?state=open&head=${catalog.owner}:${encodeURIComponent(branch)}`, undefined, token);
    if (open.length) continue;
    const head = await gh("GET", `/repos/${org}/${record.id}/commits/main`, undefined, token);
    const release = head.sha.slice(0, 7);
    const date = new Date().toISOString().slice(0, 10);
    const newText = listedText(text, record, { org, release, date, checker });
    const base = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/git/ref/heads/main`, undefined, token);
    try {
      await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: base.object.sha }, token);
    } catch {
      await gh("PATCH", `/repos/${catalog.owner}/${catalog.repo}/git/refs/heads/${branch}`, { sha: base.object.sha, force: true }, token);
    }
    const cur = await gh("GET", `/repos/${catalog.owner}/${catalog.repo}/contents/${file}?ref=${encodeURIComponent(branch)}`, undefined, token);
    await gh("PUT", `/repos/${catalog.owner}/${catalog.repo}/contents/${file}`, {
      message: `List ${record.title}: web and PDF edition, rights sign-off`,
      content: Buffer.from(newText).toString("base64"), sha: cur.sha, branch,
    }, token);
    const pr = await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/pulls`, {
      title: `List ${record.title} (rights sign-off)`, head: branch, base: "main",
      body: listingBody(record, { org, release, checker }),
    }, token);
    if (checker) {
      try {
        await gh("POST", `/repos/${catalog.owner}/${catalog.repo}/issues/${pr.number}/assignees`, { assignees: [checker] }, token);
      } catch { /* an assignee who cannot be assigned: the pull request stands */ }
    }
    log(`listing pull request for ${record.id}: ${pr.html_url}`);
    opened.push(pr.html_url);
  }
  return opened;
}
