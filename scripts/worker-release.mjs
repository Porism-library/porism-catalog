// The worker's newest release, for the install command on the Contribute page.  A release is a tag
// such as v2026.12.23.1608 (porism-worker, Release workflow); volunteers install a tag, so that a
// merge to the worker's main branch reaches nobody by itself.
import { execFileSync } from "node:child_process";

export const WORKER = "https://github.com/porism-library/porism-worker";

// The newest release tag in the output of `git ls-remote --tags`, or null.
export function newestTag(lsRemote) {
  const tags = [...lsRemote.matchAll(/refs\/tags\/(v\d+(?:\.\d+){3})$/gm)].map((m) => m[1]);
  const parts = (t) => t.slice(1).split(".").map(Number);
  const order = (a, b) => {
    const [x, y] = [parts(a), parts(b)];
    const i = x.findIndex((n, k) => n !== y[k]);
    return i < 0 ? 0 : x[i] - y[i];
  };
  return tags.sort(order).at(-1) ?? null;
}

// Asked with git, which needs no token and uses none of the App's request limit.  null when there
// is no release yet or GitHub does not answer: until the next deploy the page then gives the command
// without a tag, which installs the main branch.
export function workerTag() {
  try {
    return newestTag(execFileSync("git", ["ls-remote", "--tags", WORKER], { encoding: "utf8", timeout: 30000,
      stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }));
  } catch {
    return null;
  }
}
