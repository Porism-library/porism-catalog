// Links the Internet Archive's scans back to our editions: one review, from the project's own
// Archive account, on the scan each finished volume was transcribed from.
//
//   node scripts/archive-links.mjs                   show what would be posted; changes nothing
//   node scripts/archive-links.mjs --post [id ...]   post it, for every finished volume or only these
//   node scripts/archive-links.mjs --daily           post the next few (DAILY), well apart
//
// It runs once a day on a maintainer's computer.  Volunteers' workers and the workflows never do, so the account's
// keys stay on one computer, in their own file (CONFIG), apart from any personal Archive account.
// It needs the Archive's `ia` tool (uv tool install internetarchive).  README, "Links from the
// Internet Archive", has the setup.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRaw, enrich } from "./lib.mjs";

export const CONFIG = path.join(os.homedir(), ".config", "porism", "ia.ini");
const PAUSE_MS = 5000; // between volumes, as the Archive asks of automated tools
// The Archive refused our posts for hours after five within about ten minutes (2026-12-24).
const DAILY = { posts: 4, pauseMs: 10 * 60 * 1000 };

const CHECKED = {
  "ai-reviewed": "AI transcribed it from this scan, and a separate AI review compared every page with the scan. Mistakes may remain",
  "proofread": "AI transcribed it from this scan, and a person proofread it. Mistakes may remain",
  "verified": "AI transcribed it from this scan, and people checked it against the scan. Mistakes may remain",
};

// The review for one volume (as lib.mjs enrich returns it), or null when it gets none: only a
// volume whose every entry is listed, with a reviewed edition, made from an Archive scan.
export function reviewFor(book, site) {
  if (book.status !== "listed" || book.partial) return null;
  const edition = book.editions.find((ed) => ed.html && !ed.superseded && CHECKED[ed.review.tier]);
  const scan = book.scans.find((s) => s.provider === "internet-archive");
  // The first scan is the one transcribed; any other is only supporting evidence.
  if (!edition || !scan || scan !== book.scans[0]) return null;
  const what = book.type === "journal-volume" ? "volume" : "book";
  // The Archive's page shows about the first 150 characters, tags included, until a reader opens
  // the rest, so the main link comes first.  The page turns the first address it finds into a
  // link, even one inside an HTML link, which it breaks: so the first is a bare address, and the
  // others are HTML.
  const link = (url, text) => `<a href="${url}">${text}</a>`;
  const body = [
    `Read it free online: ${edition.html}`,
    `This new digital edition of the ${what} was made from this scan. The text is searchable, and the formulas are real math rather than pictures, so they can be enlarged, copied and read by a screen reader.${edition.pdf ? ` There is also a ${link(edition.pdf, "PDF")}.` : ""}`,
    `${CHECKED[edition.review.tier]}, and the edition has a "Report a problem" link for them.`,
    `It comes from ${link(`${site.url}/`, site.name)}, a volunteer project making open editions of public-domain mathematics.`,
  ].join("\n\n");
  return { id: book.id, item: scan.provider_id, title: "Free digital edition made from this scan", body };
}

// current: our review as the Archive returns it, or null.  The Archive may trim or
// re-wrap text and add attributes to links.
export function upToDate(review, current) {
  const flat = (s) => String(s || "").replace(/<a [^>]*?(href="[^"]*")[^>]*>/g, "<a $1>").replace(/\s+/g, " ").trim();
  return Boolean(current) && flat(current.reviewtitle) === flat(review.title) && flat(current.reviewbody) === flat(review.body);
}

// What to post, in order: reviews that are up but out of date, then missing ones.
// items: [{ review, current }]
export function toPost(items) {
  const due = items.filter(({ review, current }) => !upToDate(review, current));
  return [...due.filter((x) => x.current), ...due.filter((x) => !x.current)];
}

// Whether an error means the Archive is refusing requests for now, so that the run should stop.
export const refused = (message) => /\b(503|429)\b/.test(message);

// Runs `ia` with the project's keys only: IA_* variables could name another account.
function ia(...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("IA_")));
  const r = spawnSync("ia", ["--config-file", CONFIG, "--user-agent-suffix", "porism-archive-links/1.0", ...args], { encoding: "utf8", env });
  if (r.error?.code === "ENOENT") throw new Error("The `ia` tool is not installed. Run: uv tool install internetarchive");
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`ia ${args.slice(0, 2).join(" ")} failed: ${r.stderr.trim().split("\n").at(-1)}`);
  return r.stdout.trim();
}

// `ia reviews <item>` prints our own review, or nothing when there is none.
function ourReview(item) {
  const out = ia("reviews", item);
  return out ? JSON.parse(out).value ?? null : null;
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function main(args) {
  const unknownFlag = args.find((a) => a.startsWith("-") && !["--post", "--daily"].includes(a));
  if (unknownFlag) throw new Error(`Unknown option ${unknownFlag}`);
  const daily = args.includes("--daily");
  const post = daily || args.includes("--post");
  const ids = args.filter((a) => !a.startsWith("-"));
  const raw = loadRaw();
  let reviews = raw.records.map(({ data }) => reviewFor(enrich(data, raw), raw.site)).filter(Boolean);
  const missing = ids.filter((id) => !reviews.some((r) => r.id === id));
  if (missing.length) throw new Error(`Not a finished volume with an Internet Archive scan: ${missing.join(", ")}`);
  if (ids.length) reviews = reviews.filter((r) => ids.includes(r.id));

  const signedIn = fs.existsSync(CONFIG) && fs.statSync(CONFIG).size > 0;
  if (post && !signedIn) throw new Error(`No Archive sign-in at ${CONFIG}. See README, "Links from the Internet Archive".`);
  if (!signedIn) console.log("Not signed in, so this cannot tell which reviews are already up.\n");

  const items = [];
  for (const review of reviews) {
    if (signedIn && items.length) await wait(PAUSE_MS);
    items.push({ review, current: signedIn ? ourReview(review.item) : null });
  }
  const due = toPost(items);
  console.log(`${new Date().toISOString()}: ${items.length - due.length} of ${items.length} up to date, ${due.length} to post`);

  let failed = 0;
  for (const [i, { review: r, current }] of due.slice(0, daily ? DAILY.posts : Infinity).entries()) {
    const page = `https://archive.org/details/${r.item}`;
    if (!post) { console.log(`${r.id}: would ${current ? "update" : "post"} on ${page}\n\n${r.title}\n\n${r.body}\n`); continue; }
    if (i) await wait(daily ? DAILY.pauseMs : PAUSE_MS);
    try {
      ia("reviews", r.item, "--title", r.title, "--body", r.body);
      console.log(`${r.id}: ${current ? "updated" : "posted"}, ${page}`);
    } catch (e) {
      if (refused(e.message)) throw new Error(`${r.id}: the Archive is refusing posts, so this run stops. Try again tomorrow. ${e.message}`);
      // A fault of this one scan does not hold up the others.
      failed += 1;
      console.error(`${r.id}: not posted. ${e.message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
