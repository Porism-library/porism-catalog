// A small GitHub REST client for the catalog's Actions. Uses GITHUB_TOKEN and GITHUB_REPOSITORY.
const API = process.env.GITHUB_API_URL || "https://api.github.com";

export function repoFromEnv() {
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || "").split("/");
  if (!owner || !repo) throw new Error("GITHUB_REPOSITORY is not set");
  return { owner, repo };
}

// token: another token than GITHUB_TOKEN for this one call (the organization App's, for a
// book repository the workflow's own token cannot reach).
export async function gh(method, path, body, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...((token || process.env.GITHUB_TOKEN) ? { Authorization: `Bearer ${token || process.env.GITHUB_TOKEN}` } : {}),
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "porism-catalog-bot",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// Pages explicitly with per_page=100&page=N until a short page comes back.
// token: as for gh.
export async function ghAll(path, token) {
  const out = [];
  for (let page = 1; ; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const batch = await gh("GET", `${path}${sep}per_page=100&page=${page}`, undefined, token);
    out.push(...batch);
    if (batch.length < 100) return out;
  }
}

// Every file on a repository's default branch (or at ref: a tag or commit), { path: blob sha }, in one request.  null when
// there is no such repository; {} when it has no commit yet.  Asking for files one by one used
// up the App's hourly limit once the books had hundreds of entries.
export async function repoFiles(repo, token, ref = "HEAD") {
  let t;
  try {
    t = await gh("GET", `/repos/${repo}/git/trees/${ref}?recursive=1`, undefined, token);
  } catch (e) {
    if (String(e.message).includes(": 409 ")) return {};
    if (String(e.message).includes(": 404 ")) return null;
    throw e;
  }
  if (t.truncated) throw new Error(`${repo}: its file list is too long for one request`);
  return Object.fromEntries(t.tree.filter((f) => f.type === "blob").map((f) => [f.path, f.sha]));
}

export async function issueComments({ owner, repo }, number) {
  const all = await ghAll(`/repos/${owner}/${repo}/issues/${number}/comments`);
  return all.map((c) => ({ id: c.id, user: c.user.login, isBot: c.user.type === "Bot", body: c.body, created_at: c.created_at, updated_at: c.updated_at }));
}
