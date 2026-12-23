// Questions an AI review could not settle, gathered for a person.
//
// When a review leaves a doubt, the worker opens an issue labelled `question` in the book's
// repository and goes on: the entry is merged and listed with the likeliest reading (and, where
// the doubt could change the meaning, a note marked [?] on the page that links to the
// issue).  Those issues are spread over many repositories and are posted from a volunteer's own
// account, which GitHub does not email its owner about.  So the sync keeps one issue in the
// catalog that lists them all, posted by the bot and assigned to the maintainer (site.yml
// rights_checker).  A comment there says when questions are added, at most once a day.
// It is closed when no question is left.
import { gh, ghAll } from "./github.mjs";

export const QUESTION_LABEL = "question";
export const LIST_LABEL = "open-questions";
export const MEANING = "**Could change the meaning.**";   // written by the worker (theon/jobs/finish.py)
const STATE = /<!-- porism-questions: ([^>]*?) -->/;
const TOLD = /<!-- porism-questions-told: (\S+) -->/;

// issue: from the GitHub API.  Returns { key, url, title, count, serious } or null.
export function parseQuestion(issue, bookId) {
  if (!issue || issue.pull_request || issue.state !== "open") return null;
  const lines = String(issue.body || "").split("\n").filter((l) => l.startsWith("- "));
  return {
    key: `${bookId}#${issue.number}`,
    url: issue.html_url,
    title: String(issue.title || "").replace(/^Questions from the AI review of\s*/, ""),
    count: Math.max(1, lines.length),
    serious: lines.filter((l) => l.includes(MEANING)).length,
  };
}

// books: [{ id, title, questions }].  told: the day of the last comment about new questions.
export function listBody(books, told) {
  const rows = books.filter((b) => b.questions.length);
  const all = rows.flatMap((b) => b.questions);
  const total = all.reduce((n, q) => n + q.count, 0);
  const serious = all.reduce((n, q) => n + q.serious, 0);
  return [
    `<!-- porism-questions: ${all.map((q) => q.key).sort().join(" ")} -->`,
    `<!-- porism-questions-told: ${told} -->`,
    `The AI reviews left ${total} question${total === 1 ? "" : "s"} that need${total === 1 ? "s" : ""} a person${serious ? `; ${serious} could change the meaning` : ""}. The text shows the likeliest reading meanwhile, so nothing is waiting on them.`,
    "",
    "Each link shows what is unclear, with the page of the scan. Answer in a comment there.",
    "",
    ...rows.flatMap((b) => [
      `**${b.title}**`,
      ...b.questions.map((q) => `- [${q.title}](${q.url}): ${q.count} question${q.count === 1 ? "" : "s"}${q.serious ? `, ${q.serious} could change the meaning` : ""}`),
      "",
    ]),
    "Kept up to date by the catalog's sync (scripts/questions.mjs), which closes this when no question is left.",
  ].join("\n");
}

// What to do with the list.  current: the open list issue, or null.  today: YYYY-MM-DD.
// Returns { action: "none" | "open" | "update" | "close", body, comment }.
export function planList(books, current, today) {
  const keys = books.flatMap((b) => b.questions.map((q) => q.key));
  if (!keys.length) return { action: current ? "close" : "none" };
  if (!current) return { action: "open", body: listBody(books, today) };
  const known = new Set((STATE.exec(current.body || "")?.[1] || "").split(" ").filter(Boolean));
  // Questions nobody was told about: kept out of the known list until a comment names them.
  const pending = new Set((/<!-- porism-questions-pending: ([^>]*?) -->/.exec(current.body || "")?.[1] || "").split(" ").filter(Boolean));
  const fresh = books.flatMap((b) => b.questions).filter((q) => !known.has(q.key) || pending.has(q.key));
  const told = TOLD.exec(current.body || "")?.[1] || "";
  const tell = fresh.length > 0 && told !== today;
  let body = listBody(books, tell ? today : told || today);
  if (fresh.length && !tell) body = `<!-- porism-questions-pending: ${fresh.map((q) => q.key).sort().join(" ")} -->\n${body}`;
  const comment = tell ? ["New questions from the AI reviews:", "", ...fresh.map((q) => `- [${q.key.split("#")[0]}, ${q.title}](${q.url})`)].join("\n") : null;
  if (body === current.body && !comment) return { action: "none" };
  return { action: "update", body, comment };
}

// records: loadRaw().records.  Everything goes through the workflow's own token: the book
// repositories are public, and the list then comes from the bot.  The organization App's token
// must not read the questions: it has no Issues permission, and GitHub then leaves the issues
// out of the answer without an error, so every question would look answered.
export async function syncQuestions({ records, org, catalog, person, today = new Date().toISOString().slice(0, 10), log = console.log }) {
  if (!org) return;
  const books = [];
  for (const { data: r } of records) {
    if (!r.survey?.done || r.status === "withdrawn") continue;
    let issues;
    try {
      issues = await ghAll(`/repos/${org}/${r.id}/issues?state=open&labels=${QUESTION_LABEL}`);
    } catch (e) {
      if (String(e.message).includes(": 404 ")) continue;   // no repository yet
      throw e;   // an unread repository would look like answered questions
    }
    books.push({ id: r.id, title: r.title, questions: issues.map((i) => parseQuestion(i, r.id)).filter(Boolean) });
  }
  const base = `/repos/${catalog.owner}/${catalog.repo}/issues`;
  // A survey's questions come before its book has a repository: they are in the catalog itself.
  const surveys = await ghAll(`${base}?state=open&labels=${QUESTION_LABEL}`);
  books.push({ id: catalog.repo, title: "Surveys", questions: surveys.map((i) => parseQuestion(i, catalog.repo)).filter(Boolean) });
  const [current = null] = (await ghAll(`${base}?state=open&labels=${LIST_LABEL}`)).filter((i) => !i.pull_request);
  const plan = planList(books, current, today);
  if (plan.action === "open") {
    const made = await gh("POST", base, { title: "Questions for you from the AI reviews", body: plan.body, labels: [LIST_LABEL], ...(person ? { assignees: [person] } : {}) });
    log(`opened #${made.number}: questions for a person`);
  } else if (plan.action === "update") {
    await gh("PATCH", `${base}/${current.number}`, { body: plan.body });
    if (plan.comment) await gh("POST", `${base}/${current.number}/comments`, { body: plan.comment });
  } else if (plan.action === "close") {
    await gh("PATCH", `${base}/${current.number}`, { state: "closed", state_reason: "completed" });
    log(`closed #${current.number}: no question is left`);
  }
}
