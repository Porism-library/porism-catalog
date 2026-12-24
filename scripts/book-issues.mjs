// The open issues of every book repository that carry one of a few labels, in one request.
//
// The sync reads each book's reader reports and review questions.  Asking book by book took
// three requests a book, and the workflow's token has 1,000 an hour for the whole catalog.
import { gh, ghAll } from "./github.mjs";

const REPOS = 50;      // books in one GraphQL request
const ISSUES = 20;     // labelled issues read per book; a book with more is read by itself

const one = (repo, label) => ghAll(`/repos/${repo}/issues?state=open&labels=${label}`);

// Returns read(repo, label), which gives what GitHub's REST API gives for that repository and
// label.  Whatever the shared request did not bring (no such repository, too many issues,
// GraphQL not answering) is asked for by itself, so an unread book never looks like one without issues.
export async function bookIssueReader({ org, ids, labels, log = console.log }) {
  const got = new Map();
  for (let at = 0; at < ids.length; at += REPOS) {
    const part = ids.slice(at, at + REPOS);
    const query = `query($org: String!, $labels: [String!]) {
      ${part.map((id, i) => `r${i}: repository(owner: $org, name: ${JSON.stringify(id)}) { ...open }`).join("\n      ")}
    }
    fragment open on Repository {
      issues(states: OPEN, labels: $labels, first: ${ISSUES}) {
        pageInfo { hasNextPage }
        nodes { number title body url comments { totalCount } labels(first: 20) { nodes { name } } }
      }
    }`;
    try {
      const { data } = await gh("POST", "/graphql", { query, variables: { org, labels } });
      part.forEach((id, i) => {
        const issues = data?.[`r${i}`]?.issues;
        if (!issues || issues.pageInfo.hasNextPage) return;
        got.set(`${org}/${id}`, issues.nodes.map((n) => ({
          number: n.number, title: n.title, body: n.body, html_url: n.url, state: "open",
          comments: n.comments.totalCount, labels: n.labels.nodes,
        })));
      });
    } catch (e) {
      log(`::warning::reading the books' issues one by one: ${String(e.message).slice(0, 120)}`);
    }
  }
  return async (repo, label) => (labels.includes(label) && got.has(repo)
    ? got.get(repo).filter((i) => i.labels.some((l) => l.name === label)) : one(repo, label));
}
