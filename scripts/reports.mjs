// Readers' reports on published editions, and the jobs they put in the queue.
//
// Every page of a published edition has a "Report a problem" link at its foot, which opens
// the book repository's issue form (scripts/book-template/.github/ISSUE_TEMPLATE/report.yml)
// with the page and its entry filled in.  The form makes an issue labelled `report` in the
// book repository.  At each sync, the open reports of every volume that has an edition become
// jobs:
//   - a transcription error: one fix job per entry, `<book>/<entry>/fix-<n>`, holding every open
//     report on that entry, and every question of an AI review that a reviewer has answered
//     (scripts/questions.mjs).  A fix job only settles whether the text says what the scan prints;
//   - a figure: one figure job per entry, `<book>/<entry>/figures-<n>`.
// n is the entry's oldest open report of that kind.  A report that comes in after the job was
// handed in, and so is not answered by its pull request, starts a new job once the first one's
// reports are closed.
// A display problem, a report of "something else", or one whose entry cannot be told, waits for a
// person, as does one labelled `needs-person` (the worker's word for a report that is not about
// what the scan prints): these go on the list of open questions.  One labelled `not-planned` or
// `duplicate` is left alone.
// A job leaves the queue when its reports are closed, which the fix's pull request does on merge
// ("Fixes #n" for a correction, "Closes #n" for a report found to match the original).

// Reports on published text go first: a reader is waiting, and the text is already listed.
export const REPORT_PRIORITY = 2000;
export const REPORT_LABEL = "report";
export const NEEDS_PERSON = "needs-person";
export const DROPPED = new Set(["not-planned", "duplicate", "invalid", "wontfix", "spam"]);

// The issue form's body, as GitHub writes it: "### <label>\n\n<value>" per field, with
// "_No response_" for an empty one.  Returns { label: value }.
export function formFields(body) {
  const out = {};
  const parts = String(body || "").replace(/\r\n/g, "\n").split(/^### +/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    const label = (nl < 0 ? part : part.slice(0, nl)).trim();
    const value = (nl < 0 ? "" : part.slice(nl + 1)).trim();
    out[label] = value === "_No response_" ? "" : value;
  }
  return out;
}

// What a report asks for: "fix", "figures", or null (a person looks at it).
export function reportKind(kindText) {
  const t = String(kindText || "").toLowerCase();
  if (t.startsWith("transcription")) return "fix";
  if (t.startsWith("figure")) return "figures";
  return null;
}

// The entry a report is about: the form's entry field, else the web page's file name when it
// is an entry's own page (with one page per chapter, ch3.html is entry ch3).  Section pages
// are named after their sections, so a report from one needs the entry field, which the
// page's link always fills in.
export function reportEntry(fields, entryIds) {
  const ids = new Set(entryIds);
  const given = String(fields["Chapter or article"] || "").trim();
  if (ids.has(given)) return given;
  const page = String(fields["Web page"] || "").trim().replace(/^.*\//, "").replace(/\.html$/, "");
  if (ids.has(page)) return page;
  return null;
}

// issue: from the GitHub API (number, html_url, title, body, labels, state, pull_request).
// Returns { number, url, title, kind, entry, where } or null for what is not an open report.
export function parseReport(issue, entryIds) {
  if (!issue || issue.pull_request || issue.state !== "open") return null;
  const labels = (issue.labels || []).map((l) => (typeof l === "string" ? l : l.name));
  if (!labels.includes(REPORT_LABEL)) return null;
  const fields = formFields(issue.body);
  if (labels.some((l) => DROPPED.has(l))) return null;
  const skip = labels.includes(NEEDS_PERSON);
  return {
    number: issue.number,
    url: issue.html_url,
    title: issue.title,
    kind: skip ? null : reportKind(fields["What kind of problem?"]),
    entry: reportEntry(fields, entryIds),
    where: fields["Where on the page?"] || "",
  };
}

// The book repository of a volume that has a published edition made in the book organization.
export function reportRepo(book, bookOrg) {
  if (!bookOrg) return null;
  const want = `https://github.com/${bookOrg}/${book.id}`;
  return (book.editions || []).some((ed) => ed.repo === want || ed.repo === `${want}/`) ? `${bookOrg}/${book.id}` : null;
}

// book: an enriched record (lib.mjs enrich); reports: parsed reports from its repository.
// base: the fields every job of this volume carries (scan, rights and so on), as buildQueue
// makes them.  openJobs: the ids of the jobs that have an open issue now.  A job keeps its id
// while the report it is named after is open, also when an older question is answered meanwhile:
// a worker may be holding it.  Returns the volume's report jobs, and the reports left for a person.
export function reportJobs(book, reports, base, openJobs = new Set()) {
  const groups = new Map();
  const forPerson = [];
  for (const rep of reports) {
    if (!rep) continue;
    if (!rep.kind || !rep.entry) { forPerson.push(rep); continue; }
    const key = `${rep.entry}/${rep.kind}`;
    if (!groups.has(key)) groups.set(key, { kind: rep.kind, entry: rep.entry, reports: [] });
    groups.get(key).reports.push(rep);
  }
  const jobs = [];
  for (const g of groups.values()) {
    const numbers = g.reports.map((r) => r.number).sort((a, b) => a - b);
    const name = (n) => `${book.id}/${g.entry}/${g.kind}-${n}`;
    const id = name(numbers.find((n) => openJobs.has(name(n))) ?? numbers[0]);
    const entry = (book.contents || []).find((e) => e.id === g.entry) || {};
    jobs.push({
      ...base,
      job_id: id,
      kind: g.kind,
      issue: null,
      depends_on: [],
      entry_id: g.entry,
      entry_type: entry.kind,
      entry_title: entry.title,
      page_range: entry.pages || null,
      priority: REPORT_PRIORITY + (base.priority || 0),
      reports: g.reports.sort((a, b) => a.number - b.number).map(({ number, url, title, where }) => ({ number, url, title, where })),
    });
  }
  return { jobs: jobs.sort((a, b) => a.job_id.localeCompare(b.job_id)), forPerson };
}

export const REPORTS_MARKER = (job) => `<!-- porism-reports: ${job.reports.map((r) => r.number).join(" ")} -->`;

// The part of a report job's issue that says what to do.
export function reportJobLines(job) {
  const repo = job.repo;
  const branch = `${job.kind === "fix" ? "fix" : "figures"}/${job.entry_id}`;
  const what = job.kind === "fix"
    ? "Readers reported these places in the published text, or a reviewer answered a question about them,"
    : "Readers asked for these figures to be fixed or redrawn";
  return [
    REPORTS_MARKER(job),
    `${what} of ${job.entry_title ? `*${job.entry_title}*` : job.entry_id} (\`${repo}\`):`,
    "",
    ...job.reports.map((r) => `- ${repo}#${r.number}: ${r.title.replace(/^\[report\]\s*/, "")}${r.where ? ` (${r.where})` : ""}`),
    "",
    "Check each report against the scan before changing anything: the edition reproduces the original as",
    "printed, so a report of a mistake the original itself makes is not a transcription error.",
    `Open one pull request to \`${repo}\` from the branch \`${branch}\`. In its description, write`,
    "`Fixes #n` for each report you corrected and `Closes #n` for each you found matches the original, and",
    "say why on that report. Merging the pull request closes the reports, and the job leaves the queue.",
    ...(job.kind === "fix" ? [
      "Settle only whether the text says what the scan prints. Leave anything else (layout, structure, figures,",
      "a rule for the whole book) for a person: say so on the issue and label it `needs-person`.",
      "When you `/submit` the pull request here, it gets a review job like any entry, and the project's bot",
      "merges it once reviewed.",
    ] : [
      "Each redrawn figure is reviewed inside the job, by a fresh session, and recorded in figures.yml; when you",
      "`/submit` the pull request here, the project's bot merges it if its checks pass and that record is clean.",
    ]),
    "",
  ];
}
