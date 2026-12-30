// Drafts the catalog record for a request a maintainer has labelled `accepted`, and opens a pull
// request that adds it.  Merging that pull request is the rights sign-off (scripts/listing.mjs).
// No AI runs here: everything comes from the request form and the scan's Internet Archive
// metadata, and whatever the two disagree on is named in the pull request for the person merging.
//   node scripts/accept-request.mjs <issue number> [--dry-run]
// Run by .github/workflows/accept-request.yml.  BOOK_TOKEN (the organization App) opens the pull
// request, so the catalog's own checks run on it; GITHUB_TOKEN comments on the request.
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as yaml from "js-yaml";
import { journalTitle, loadRaw, publicDomainCutoff } from "./lib.mjs";
import { parseCsv, toCsv } from "./backlog.mjs";
import { gh, repoFromEnv } from "./github.mjs";

export const REQUEST_BRANCH = (n) => `request/${n}`;

// The form's answers, by the headings .github/ISSUE_TEMPLATE/request.yml gives them.
const HEADINGS = {
  "What are you requesting?": "kind",
  "Title": "title",
  "Authors": "authors",
  "Publication details": "publication",
  "Language": "language",
  "Open scan, if you know one": "scan",
  "Why is it free to convert?": "rights",
};

export function parseRequest(body) {
  const out = {};
  for (const part of `\n${body || ""}`.replace(/\r/g, "").split(/\n### /).slice(1)) {
    const [head, ...rest] = part.split("\n");
    const key = HEADINGS[head.trim()];
    const text = rest.join("\n").trim();
    if (key && !(key in out)) out[key] = text === "_No response_" ? "" : text;
  }
  return out;
}

const oneLine = (s) => (s || "").replace(/\s+/g, " ").trim();

const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function volumeNumber(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const v = [...s.toLowerCase()].map((c) => ROMAN[c]);
  return v.reduce((n, x, i) => n + (x < (v[i + 1] || 0) ? -x : x), 0);
}
const roman = (n) => [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]
  .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");

const PROVIDERS = [
  ["internet-archive", /archive\.org\/(?:details|download|stream)\/([A-Za-z0-9._-]*[A-Za-z0-9])/],
  ["hathitrust", /babel\.hathitrust\.org\/\S*?\bid=([a-z0-9]+\.[^\s&;)]*[A-Za-z0-9])/],
];

// The scans a request links: { provider, provider_id, volume }, the first one for each volume
// (volume is null when the line names none), and the ids of the others.
export function parseScans(text) {
  const scans = [], others = [];
  for (const line of (text || "").split("\n")) {
    const volume = /^\W*vol(?:ume|\.)?\s*(\d+|[ivxlc]+)\b/i.exec(line)?.[1];
    for (const m of line.matchAll(/https?:\/\/[^\s<>)\]]+/g)) {
      for (const [provider, re] of PROVIDERS) {
        const id = re.exec(m[0])?.[1];
        if (!id || scans.some((s) => s.provider_id === id) || others.includes(id)) continue;
        const scan = { provider, provider_id: id, volume: volume ? volumeNumber(volume) : null };
        // A second scan is another volume only when its line says so.
        if (scans.length && (scan.volume === null || scans.some((s) => s.volume === null || s.volume === scan.volume))) others.push(id);
        else scans.push(scan);
      }
    }
  }
  return { scans, others };
}

const LANGUAGES = {
  english: "en", eng: "en", german: "de", ger: "de", deu: "de", deutsch: "de", french: "fr", fre: "fr", fra: "fr",
  italian: "it", ita: "it", latin: "la", lat: "la", spanish: "es", spa: "es", russian: "ru", rus: "ru", dutch: "nl", dut: "nl", nld: "nl",
  polish: "pl", pol: "pl", portuguese: "pt", por: "pt", swedish: "sv", swe: "sv", danish: "da", dan: "da", greek: "el", hungarian: "hu", hun: "hu",
};
// The first language named is the main one ("German, with one paper in Latin").
const language = (s) => LANGUAGES[/\p{L}+/u.exec((s || "").toLowerCase())?.[0]] || null;

// "Gauss, Karl Friedrich" is one person, "Alfred North Whitehead, Bertrand Russell" two.
// Translators and editors ("; translated by ...") are not authors: they are credited in the subtitle.
export function parseAuthors(text) {
  const role = /\b(translat|edit(ed|or)|introduction|supplement|memoir|notes|preface|commentary|compiled|with )/i;
  const parts = (text || "").split(/;|\n/).map((s) => oneLine(s).replace(/\.$/, "")).filter(Boolean);
  const credits = parts.filter((s) => role.test(s)).join("; ");
  const authors = parts.filter((s) => !role.test(s)).flatMap((s) => {
    const [last, given, more] = s.split(/\s*,\s*/).filter(Boolean);
    if (given && !more && !/\s/.test(last) && !/ and | & /.test(s)) return [`${given} ${last}`];
    return s.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/).filter(Boolean);
  });
  return { authors, credits: credits && credits[0].toUpperCase() + credits.slice(1) };
}

const years = (s) => [...(s || "").matchAll(/\b(1[4-9]\d\d|20\d\d)\b/g)].map((m) => Number(m[1]));
const PUBLISHER = /\b(press|verlag|company|co\.|university|sons|library|editore|imprimerie)(?!\p{L})/iu;

const STATE = /^([A-Z]{2}|[A-Z]\. ?[A-Z]\.|[A-Z][a-z]{1,4}\.|Massachusetts|Connecticut|New York|New Jersey|Pennsylvania|Maryland|Virginia|Ohio|Illinois|Michigan|Wisconsin|Texas|California)$/;

// "2nd edition, Leipzig, B. G. Teubner, 1892; bound with ..." -> edition, place, publisher.
export function parseImprint(text) {
  const first = (text || "").split(/;|\n/)[0];
  const year = /\b(1[4-9]\d\d|20\d\d)\b/.exec(first);
  const pieces = (year ? first.slice(0, year.index) : first).split(/\s*,\s*/).map((s) => s.trim()).filter(Boolean);
  const out = {};
  const ed = pieces.findIndex((p) => /\bedition\b/i.test(p));
  if (ed >= 0) out.edition = pieces.splice(ed, 1)[0];
  // "First American edition, revised, New York, ..."
  if (ed >= 0 && /^(newly )?(revised|enlarged|corrected)/i.test(pieces[ed] || "")) out.edition += `, ${pieces.splice(ed, 1)[0]}`;
  // "Austin, Texas, The Neomon": the state belongs to the place.
  if (pieces.length > 2 && STATE.test(pieces[1])) pieces.splice(1, 1);
  if (pieces.length === 1) out[PUBLISHER.test(pieces[0]) ? "publisher" : "place"] = pieces[0];
  else if (pieces.length) [out.place, out.publisher] = [pieces[0], pieces.slice(1).join(", ")];
  return out;
}

// "Mathematische Annalen, volume 83 (1921), pp. 24-66" -> the journal's title, volume and the pages.
export function parsePeriodical(text) {
  const vol = /,?\s*\b(?:volume|vol\.?|band|bd\.?|tome|t\.)\s*(\d+)/i.exec(text || "");
  const end = vol ? vol.index : (text || "").search(/,?\s*\(?\b1[4-9]\d\d\b/);
  const title = (end > 0 ? text.slice(0, end) : "").trim().replace(/[,;]$/, "");
  const pages = /\bpp?\.?\s*(\d+\s*[-–]\s*\d+|\d+)/i.exec(text || "")?.[1].replace(/\s*–\s*|\s+/g, "-");
  return { title, volume: vol?.[1] || null, pages: pages || null };
}

const STOP = new Set(("a an the of on in into to and or for with from by at its their some "
  + "der die das des den dem ein eine einer und von vom zur zum im uber ueber fur mit "
  + "le la les l un une du de d et sur dans par aux il lo gli i della delle dei del di e sulla "
  + "volume volumes vol").split(" "));
const slugWords = (s) => (s || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe").replace(/ß/g, "ss")
  .replace(/['’]s\b/g, "").match(/[a-z0-9]+/g) || [];

// A book's id names both of two authors, in the title page's order, and only the first of three or more
// (smith-et-al-...).  The scouts' ids are made the same way: record_id in the worker's theon/jobs/scout.py.
export function recordId({ authors, title, year, volume, periodical }) {
  if (periodical) return [...slugWords(periodical).slice(0, 6), year, ...(volume ? [`v${volume}`] : [])].join("-");
  const all = authors.map((a) => slugWords(a).at(-1)).filter(Boolean);
  const surnames = all.length > 2 ? [all[0], "et", "al"] : all;
  const names = authors.flatMap(slugWords);
  const main = slugWords(title.split(/\s*[:;]\s*/)[0]).filter((w) => !STOP.has(w) && !names.includes(w));
  return [...surnames, ...main.slice(0, 3), ...(volume ? [`v${volume}`] : []), year].join("-");
}

const list = (v) => (v == null ? [] : [v].flat()).map(String);

// The records a request asks for: { records, notes, problems }.  With a problem there is nothing
// to propose, and it says what the maintainer can do about it.  notes: what to look at before merging.
// meta: { [Internet Archive id]: its metadata, or null when there is no such item }.
export function draft({ issue, meta = {}, existing = [], cutoff = publicDomainCutoff() }) {
  const f = parseRequest(issue.body);
  const problems = [], notes = [], records = [];
  const fail = (s) => { problems.push(s); return { records: [], notes, problems }; };
  if (!f.title || !f.publication) return fail("The request does not have the form's **Title** and **Publication details** sections, or they are empty.");
  if (/^It carries/.test(f.rights || "")) return fail("The request says the work carries an open license. The form does not say which one or where it is stated, so its record has to be written by hand.");

  const journal = /journal volume/i.test(f.kind || "");
  const article = /^One article/i.test(f.kind || "");
  const { scans, others } = parseScans(f.scan);
  if (f.scan && !scans.length) return fail("The scan link is not one I can read. Internet Archive (`archive.org/details/...`) and HathiTrust (`babel.hathitrust.org/cgi/pt?id=...`) links work.");
  const said = years(f.publication);
  const imprint = parseImprint(f.publication);
  if (/^Not sure/.test(f.rights || "")) notes.push("The requester was **not sure the work is free to convert**.");
  if (others.length) notes.push(`The request also links ${others.map((o) => `\`${o}\``).join(", ")}, which ${others.length > 1 ? "are" : "is"} not used here.`);

  const known = new Map(existing.flatMap((r) => (r.scans || []).map((s) => [`${s.provider}/${s.provider_id}`, r.id])));
  const taken = new Set(existing.map((r) => r.id));
  for (const scan of scans.length ? scans : [null]) {
    const ia = scan?.provider === "internet-archive" ? meta[scan.provider_id] : undefined;
    const name = scan && `\`${scan.provider_id}\``;
    if (scan && known.has(`${scan.provider}/${scan.provider_id}`)) { problems.push(`The catalog already has the scan ${name}, in the record \`${known.get(`${scan.provider}/${scan.provider_id}`)}\`.`); continue; }
    if (ia === null) { problems.push(`The Internet Archive has no item ${name}.`); continue; }
    if (ia && (ia["access-restricted-item"] === "true" || list(ia.collection).includes("inlibrary"))) { problems.push(`The Internet Archive only lends ${name}. A record needs a scan anyone can download.`); continue; }
    const iaYear = years(String(ia?.date || ia?.year || ""))[0];
    const year = said.includes(iaYear) ? iaYear : said[0] ?? iaYear;
    if (!year) { problems.push("Neither the request nor the scan's catalog entry gives a year of publication."); continue; }
    // Both dates must be old enough: a scan dated later may be a reprint with new material.
    if (Math.max(year, iaYear || 0) >= cutoff) { problems.push(`${iaYear >= cutoff ? `The Internet Archive dates ${name} ${iaYear}` : `The request gives the year ${year}`}, and only works published before ${cutoff} are in the public domain by age.`); continue; }
    if (iaYear && iaYear !== year) notes.push(`The request says ${year}, but the Internet Archive dates ${name} **${iaYear}**. Go by the title page.`);
    if (ia && !iaYear) notes.push(`The Internet Archive gives no date for ${name}, so **the year ${year} is only the requester's word**.`);
    const late = said.filter((y) => y > year);
    if (late.length) notes.push(`The request also mentions ${[...new Set(late)].join(", ")}. If the scan has material of that date, it must be before ${cutoff} too${late.some((y) => y >= cutoff) ? ", and it is not" : ""}.`);

    const lang = language(f.language) || language(list(ia?.language)[0]);
    if (!lang) { problems.push("The **Language** answer is empty or not one I know."); continue; }
    const rec = {};
    if (journal) {
      const p = parsePeriodical(article ? f.publication : `${f.title}, ${f.publication}`);
      if (!p.title) { problems.push("I could not read the journal's name and volume. Write **Publication details** like this: `Mathematische Annalen, volume 83 (1921), pp. 24-66`."); continue; }
      const volume = p.volume || String(year);
      if (!p.volume) notes.push(`The request gives no volume number, so the volume is named by its year, ${year}.`);
      Object.assign(rec, {
        id: recordId({ periodical: p.title, year, volume: p.volume }), type: "journal-volume",
        title: journalTitle({ title: p.title, volume }, year), periodical: { title: p.title, volume },
      });
      if (article) notes.push(`**This adds the whole volume**, since the catalog keeps one record per volume. The request is for one article: "${oneLine(f.title)}"${p.pages ? ` (pp. ${p.pages})` : ""}. After the survey, every article in the volume becomes a job.`);
    } else {
      const { authors, credits } = parseAuthors(f.authors);
      if (!authors.length) { problems.push("The **Authors** answer is empty, and a book's record needs an author."); continue; }
      const title = oneLine(f.title).replace(/,?\s*\b(?:volumes?|vols?\.?)\s+[\divxlc]+(?:\s*(?:,|to|and|&|-|–)+\s*[\divxlc]+)*$/i, "");
      const volume = scan?.volume || null;
      Object.assign(rec, { id: recordId({ authors, title, year, volume }), type: "book", title: volume ? `${title}, Volume ${roman(volume)}` : title });
      if (credits) rec.subtitle = credits;
      if (imprint.edition) rec.edition = imprint.edition;
      rec.authors = authors;
    }
    rec.published = { year, ...(!article && imprint.place ? { place: imprint.place } : {}), ...(!article && imprint.publisher ? { publisher: imprint.publisher } : {}) };
    rec.language = lang;
    rec.identifiers = {};
    rec.rights = {
      basis: "us-public-domain-by-age",
      // "Proposed from request" is what scripts/listing.mjs looks for; the ending is what it replaces.
      evidence: `Published ${year} according to the request${iaYear === year ? " and the scan's Internet Archive catalog entry" : ""}. Proposed from request #${issue.number}; to be confirmed by a person.`,
    };
    if (scan) rec.scans = [{ provider: scan.provider, provider_id: scan.provider_id }];
    const votes = issue.reactions?.["+1"] || 0;
    rec.request = { issue: issue.number, ...(votes ? { votes } : {}) };
    rec.survey = { done: false };
    rec.status = scan ? "scan-ready" : "wanted";
    rec.contents = [];
    rec.editions = [];
    if (!scan) notes.push("The request links no scan, so the record waits on the wanted list until someone adds one.");
    if (scan?.provider === "hathitrust") notes.push("Workers cannot download from HathiTrust: someone with access gives the file to their own worker (`theon add-scan`).");
    if (taken.has(rec.id)) { problems.push(`The catalog already has a record named \`${rec.id}\`.`); continue; }
    taken.add(rec.id);
    records.push(rec);
  }
  // A request is proposed whole or not at all, so that nobody has to work out which half is missing.
  return { records: problems.length ? [] : records, notes: [...new Set(notes)], problems: [...new Set(problems)] };
}

export const recordText = (rec) => yaml.dump(rec, { lineWidth: -1 });

// backlog.csv with the proposed scans marked, so that no scout proposes them again; null when it
// has none of them.
export function markBacklog(text, records) {
  const byScan = new Map(records.flatMap((r) => (r.scans || []).filter((s) => s.provider === "internet-archive").map((s) => [s.provider_id, r.id])));
  const [head, ...rows] = parseCsv(text).filter((r) => r.length > 1 || r[0] !== "");
  const items = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
  const hit = items.filter((b) => byScan.has(b.ia_id));
  for (const b of hit) Object.assign(b, { status: "proposed", record: byScan.get(b.ia_id) });
  return hit.length ? toCsv(items) : null;
}

const scanUrl = (s, sources) => sources[s.provider].item_url.replace("{id}", s.provider_id);
// Text from a request or a library's catalog, safe in a comment: no mentions, no markup that hides anything.
const plain = (s) => oneLine(s).replace(/[<>|`]/g, " ").replace(/@/g, "@\u200b");

export function pullBody({ issue, records, notes, meta, sources }) {
  return [
    `Adds what #${issue.number} asks for. **Merging this is the rights sign-off** for ${records.length > 1 ? "these volumes" : "this volume"}.`,
    "",
    "Before you merge, open each scan and check that:",
    "",
    "- its title page has the date below, and no later printing, edition or copyright date is on it or its back;",
    "- it is the edition the record names, whole and readable.",
    "",
    ...records.flatMap((r) => {
      const s = r.scans?.[0];
      const m = s && meta[s.provider_id];
      return [
        `**${plain(r.title)}** (${r.published.year}), \`${r.id}\``,
        s ? `- Scan: ${scanUrl(s, sources)}` : "- No scan yet",
        ...(m ? [`- The Internet Archive calls it: ${plain([m.title, list(m.creator)[0], list(m.publisher)[0], m.date].filter(Boolean).join(" / "))}`] : []),
        "",
      ];
    }),
    // One without a scan stays open: people can still offer a scan there.
    ...(records.every((r) => r.scans?.length) ? [`Merging this also closes the request. Closes #${issue.number}.`, ""] : []),
    ...(notes.length ? ["**Look at these:**", "", ...notes.map((n) => `- ${n.replace(/@/g, "@\u200b")}`), ""] : []),
    "The record's name becomes the name of the book's repository and web address. To change it, or anything else, edit the files here before merging. To turn the request down, close this pull request and the issue.",
    "",
    "Drafted by the catalog's *Accept a request* workflow (scripts/accept-request.mjs) from the form and the scan's catalog entry. No one, and no AI, has looked at the scan.",
  ].join("\n");
}

export const problemComment = (problems) => [
  "This request is accepted, but its catalog record could not be drafted:",
  "",
  ...problems.map((p) => `- ${p.replace(/@/g, "@\u200b")}`),
  "",
  "To try again, edit the request, then take the `accepted` label off and put it back.",
].join("\n");

async function archiveMetadata(id) {
  const res = await fetch(`https://archive.org/metadata/${id}`, { signal: AbortSignal.timeout(30_000), headers: { "User-Agent": "porism-catalog-bot" } });
  if (!res.ok) throw new Error(`archive.org: ${res.status} for ${id}`);
  return (await res.json()).metadata || null;
}

async function main() {
  const number = Number(process.argv[2]);
  const dryRun = process.argv.includes("--dry-run");
  if (!Number.isInteger(number) || number < 1) throw new Error("usage: accept-request.mjs <issue number> [--dry-run]");
  const { owner, repo } = repoFromEnv();
  const base = `/repos/${owner}/${repo}`;
  const token = process.env.BOOK_TOKEN;
  if (!dryRun && !token) throw new Error("BOOK_TOKEN is not set: the App opens the pull request");
  const issue = await gh("GET", `${base}/issues/${number}`);
  const comment = (body) => gh("POST", `${base}/issues/${number}/comments`, { body });
  const branch = REQUEST_BRANCH(number);
  if (!dryRun) {
    if (issue.state !== "open") { console.log(`#${number} is closed`); return; }
    // Someone may have edited the open one: that work is not ours to replace.
    const open = await gh("GET", `${base}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`);
    if (open.length) { console.log(`#${number} already has ${open[0].html_url}`); return; }
  }
  const { records: raw, sources, site } = loadRaw();
  const existing = raw.map((r) => r.data);
  const ids = parseScans(parseRequest(issue.body).scan).scans.filter((s) => s.provider === "internet-archive").map((s) => s.provider_id);
  const meta = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await archiveMetadata(id)])));
  const { records, notes, problems } = draft({ issue, meta, existing });
  if (problems.length) {
    console.log(problemComment(problems));
    if (!dryRun) await comment(problemComment(problems));
    return;
  }
  const files = Object.fromEntries(records.map((r) => [`books/${r.id}.yml`, recordText(r)]));
  const body = pullBody({ issue, records, notes, meta, sources });
  if (dryRun) {
    for (const [f, text] of Object.entries(files)) console.log(`--- ${f}\n${text}`);
    console.log(body);
    return;
  }
  const main = await gh("GET", `${base}/git/ref/heads/main`, undefined, token);
  const sha = main.object.sha;
  const tree = await gh("GET", `${base}/git/commits/${sha}`, undefined, token);
  const old = await gh("GET", `${base}/contents/backlog.csv?ref=${sha}`, undefined, token);
  const csv = await gh("GET", `${base}/git/blobs/${old.sha}`, undefined, token);     // over 1 MB, contents leaves the text out
  const backlog = markBacklog(Buffer.from(csv.content, "base64").toString("utf8"), records);
  if (backlog) files["backlog.csv"] = backlog;
  const title = `Add ${records.length > 1 ? `${records.length} volumes` : records[0].title} (request #${number})`.replace(/@/g, "");
  const made = await gh("POST", `${base}/git/trees`, {
    base_tree: tree.tree.sha, tree: Object.entries(files).map(([p, content]) => ({ path: p, mode: "100644", type: "blob", content })),
  }, token);
  const commit = await gh("POST", `${base}/git/commits`, { message: title, tree: made.sha, parents: [sha] }, token);
  // A branch left from a pull request that was closed is started afresh.
  try {
    await gh("POST", `${base}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha }, token);
  } catch {
    await gh("PATCH", `${base}/git/refs/heads/${branch}`, { sha: commit.sha, force: true }, token);
  }
  const pr = await gh("POST", `${base}/pulls`, { title, head: branch, base: "main", body }, token);
  if (site.rights_checker) {
    try {
      await gh("POST", `${base}/issues/${pr.number}/assignees`, { assignees: [site.rights_checker] }, token);
    } catch { /* an assignee who cannot be assigned: the pull request stands */ }
  }
  await comment(`Accepted. #${pr.number} adds it to the catalog; work can start once a maintainer has checked the scan and merged that.`);
  console.log(pr.html_url);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
