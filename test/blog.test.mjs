import test from "node:test";
import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import { checkPost, checkPosts, hasMath, postLinks, published, useFootnotes, useMath } from "../scripts/blog.mjs";

const post = (body, head = "title: T\nsummary: S.") => `---\n${head}\n---\n\n${body}\n`;
const NAME = "2027-01-12-launch.md";

test("the posts in the repository pass the check", () => assert.deepEqual(checkPosts(), []));

test("math keeps its underscores and prices stay prices", () => {
  const md = useMath(new MarkdownIt({ html: true }));
  assert.equal(md.render("$a_1 < b_1$ costs $5 and $10"), '<p><span class="math">\\(a_1 &lt; b_1\\)</span> costs $5 and $10</p>\n');
  assert.match(md.render("$$\nx_1 + x_2\n$$"), /<div class="math">\\\[x_1 \+ x_2\\\]<\/div>/);
  assert.ok(hasMath(md.render("$x$")));
  assert.ok(!hasMath(md.render("`$x$` for $5")));
});

test("footnotes are numbered, listed at the end and linked both ways", () => {
  const html = useFootnotes(useMath(new MarkdownIt({ html: true }))).render("One[^a] and two^[In place, $x_1$.].\n\n[^a]: The *first*.\n");
  assert.match(html, /<a href="#fn1" id="fnref1" aria-label="Note 1">1<\/a>/);
  assert.match(html, /<li id="fn1"><p>The <em>first<\/em>\. <a class="note-back" href="#fnref1"/);
  assert.match(html, /<li id="fn2"><p>In place, <span class="math">/);
  assert.match(checkPost(NAME, post("One[^a]."))[0], /footnote \[\^a\] has no text/);
  assert.deepEqual(checkPost(NAME, post("One[^a], `[^b]`.\n\n[^a]: Yes.")), []);
});

test("links work on the page and in the feed", () => {
  const html = '<a href="/browse/">b</a><img src="images/a.png"><a href="#n">n</a><a href="https://x.org/">x</a>';
  assert.equal(postLinks(html, { prefix: "/porism-catalog/" }),
    '<a href="/porism-catalog/browse/">b</a><img src="/porism-catalog/blog/images/a.png"><a href="#n">n</a><a href="https://x.org/">x</a>');
  assert.equal(postLinks(html, { site: "https://p.org", page: "/blog/launch/" }),
    '<a href="https://p.org/browse/">b</a><img src="https://p.org/blog/images/a.png"><a href="https://p.org/blog/launch/#n">n</a><a href="https://x.org/">x</a>');
});

test("drafts and posts dated ahead stay off the site", () => {
  const today = new Date("2027-01-12T09:00:00Z");
  assert.ok(published({ date: "2027-01-12" }, { today }));
  assert.ok(!published({ date: "2027-01-13" }, { today }));
  assert.ok(!published({ date: "2027-01-01", draft: true }, { today }));
  assert.ok(published({ date: "2027-01-13", draft: true }, { today, drafts: true }));
});

test("the check names what a post lacks", () => {
  assert.deepEqual(checkPost(NAME, post("Hello.")), []);
  assert.match(checkPost("launch.md", post("Hello."))[0], /name the file/);
  assert.match(checkPost("2027-02-30-launch.md", post("Hello."))[0], /not a date/);
  assert.match(checkPost(NAME, "Hello.")[0], /between two ---/);
  assert.match(checkPost(NAME, post("Hello.", "title: T"))[0], /needs a summary/);
  assert.match(checkPost(NAME, post("Hello.", "title: T\nsummary: S.\ndate: 2027-01-12"))[0], /file name/);
  assert.match(checkPost(NAME, post("# Title"))[0], /start headings at ##/);
  assert.match(checkPost(NAME, post("![](images/a.png)"))[0], /alt text/);
  assert.match(checkPost(NAME, post('<img src="images/a.png">'))[0], /alt text/);
  assert.match(checkPost(NAME, post("![A shelf](images/a.png)"), () => false)[0], /not in src\/posts/);
});
