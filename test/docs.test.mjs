import test from "node:test";
import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import { checkDoc, checkDocs, docLinks, headingIds } from "../scripts/docs.mjs";

const HEAD = "title: T\nsummary: S.\norder: 1";
const doc = (body, head = HEAD) => `---\n${head}\n---\n\n${body}\n`;
const BOX = '<div class="to-decide">\n\nWho?\n\n</div>';

test("the pages in the repository pass the check", () => assert.deepEqual(checkDocs(), []));

test("the check names what a page lacks", () => {
  assert.deepEqual(checkDoc("costs.md", doc("Hello.")), []);
  assert.match(checkDoc("My Page.md", doc("Hello."))[0], /name the file/);
  assert.match(checkDoc("a.md", "Hello.")[0], /between two ---/);
  assert.match(checkDoc("a.md", doc("Hello.", "title: T\nsummary: S."))[0], /needs an order/);
  assert.match(checkDoc("a.md", doc("Hello.", `${HEAD}\ndate: 1`))[0], /unknown field "date"/);
  assert.match(checkDoc("a.md", doc("# Title"))[0], /start headings at ##/);
  assert.deepEqual(checkDoc("a.md", doc("```\n# a comment\n```")), []);
  assert.match(checkDoc("a.md", doc("[x](/docs/gone/#y)"), () => false)[0], /not a page of the docs/);
});

test("a page with an open question cannot be published", () => {
  assert.match(checkDoc("a.md", doc(BOX))[0], /to decide/);
  assert.deepEqual(checkDoc("a.md", doc(BOX, `${HEAD}\ndraft: true`)), []);
});

test("a link to a draft is plain text on the live site", () => {
  const html = '<a href="/docs/a/#x">A</a> <a href="/docs/b/">B</a> <a href="/docs/">all</a>';
  assert.equal(docLinks(html, [{ url: "/docs/a/" }]), '<a href="/docs/a/#x">A</a> B <a href="/docs/">all</a>');
});

test("headings can be linked to", () => {
  assert.equal(headingIds(new MarkdownIt()).render("## Before it *starts*"), '<h2 id="before-it-starts">Before it <em>starts</em></h2>\n');
});
