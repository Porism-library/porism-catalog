import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { redirectPage, writeOldAddress } from "../scripts/old-address.mjs";
import { bookSite } from "../scripts/lib.mjs";

test("old catalog pages lead to the same page at the new address; data files stay", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "old-"));
  const site = path.join(dir, "site"), out = path.join(dir, "out");
  const files = { "index.html": "home", "browse/index.html": "b", "queue.json": "{}", "blog/feed.xml": "<feed/>", "assets/style.css": "x", "pagefind/index.html": "x" };
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(site, f)), { recursive: true });
    fs.writeFileSync(path.join(site, f), text);
  }
  const written = writeOldAddress(site, out, "https://example.org/");
  assert.deepEqual(written.sort(), ["404.html", "blog/feed.xml", "browse/index.html", "index.html", "queue.json"]);
  const read = (f) => fs.readFileSync(path.join(out, f), "utf8");
  assert.ok(read("browse/index.html").includes('"https://example.org/browse/" + location.search + location.hash'));
  assert.ok(read("index.html").includes('url=https://example.org/"'));
  assert.equal(read("queue.json"), "{}");
  fs.rmSync(dir, { recursive: true });
});

test("a redirect page escapes its address", () => {
  const page = redirectPage('https://example.org/"</script>');
  assert.equal(page.match(/<\/script>/g).length, 1);
});

test("a book's web address comes from books_url, else the organization's Pages address", () => {
  assert.equal(bookSite({ book_org: "Porism-Library" }), "https://porism-library.github.io");
  assert.equal(bookSite({ book_org: "x", books_url: "https://example.org/" }), "https://example.org");
});
