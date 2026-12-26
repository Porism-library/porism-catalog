// The pages this repository's own Pages site now serves, under the address the catalog had before
// it moved (README, "The site's address"): for each page of the built site, one that sends the
// reader to the same page at the new address, keeping any #section and ?query.
//   node scripts/old-address.mjs <built site> <output folder>
// Data files and feeds are copied as they are, because programs read them and a page cannot
// redirect a program.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadRaw } from "./lib.mjs";

const COPIED = /\.(json|csv|xml)$/;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function redirectPage(url) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>This page has moved</title>
<link rel="canonical" href="${esc(url)}">
<script>location.replace(${JSON.stringify(url).replace(/</g, "\\u003c")} + location.search + location.hash);</script>
<noscript><meta http-equiv="refresh" content="0; url=${esc(url)}"></noscript>
</head>
<body><p>This page has moved to <a href="${esc(url)}">${esc(url)}</a>.</p></body>
</html>
`;
}

// Returns the files written, relative to `out`.
export function writeOldAddress(site, out, base) {
  const root = base.replace(/\/+$/, "");
  const written = [];
  const put = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), content);
    written.push(rel);
  };
  for (const entry of fs.readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const rel = path.relative(site, file).split(path.sep).join("/");
    if (rel.startsWith("pagefind/")) continue;
    if (rel.endsWith(".html")) put(rel, redirectPage(`${root}/${rel.replace(/(^|\/)index\.html$/, "$1")}`));
    else if (COPIED.test(rel)) put(rel, fs.readFileSync(file));
  }
  // A page that is gone, or was never here: the new site's front page.
  put("404.html", redirectPage(`${root}/`).replace(" + location.search + location.hash", ""));
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [site, out] = process.argv.slice(2);
  const files = writeOldAddress(site, out, loadRaw().site.url);
  console.log(`${files.length} files for the old address, in ${out}`);
}
