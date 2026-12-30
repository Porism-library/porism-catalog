// The blog: posts are Markdown files in src/posts/, named YYYY-MM-DD-slug.md.
// eleventy.config.js builds them; scripts/validate.mjs checks them.
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import { tex } from "@mdit/plugin-tex";
import { ROOT } from "./lib.mjs";

export const POSTS = path.join(ROOT, "src/posts");
const NAME = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const FIELDS = { title: "string", summary: "string", author: "string", draft: "boolean" };

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// $...$ and $$...$$ reach MathJax untouched; without this Markdown would read a_1 + b_1 as italics.
export function useMath(md) {
  return md.use(tex, {
    render: (content, display) => display
      ? `<div class="math">\\[${escape(content.trim())}\\]</div>\n`
      : `<span class="math">\\(${escape(content)}\\)</span>`,
  });
}
export const hasMath = (html) => /<(?:span|div) class="math">/.test(html || "");

// Footnotes: [^name] in the text and "[^name]: The note." on a line of its own, or ^[the note] in
// place.  They are listed at the end of the page; notes.js also opens each one beside its number.
export function useFootnotes(md) {
  md.use(footnote);
  const r = md.renderer.rules;
  const number = (tokens, i) => tokens[i].meta.id + 1;
  const ref = (tokens, i) => `fnref${number(tokens, i)}${tokens[i].meta.subId > 0 ? `-${tokens[i].meta.subId}` : ""}`;
  r.footnote_ref = (tokens, i) => `<sup class="note-ref"><a href="#fn${number(tokens, i)}" id="${ref(tokens, i)}" aria-label="Note ${number(tokens, i)}">${number(tokens, i)}</a></sup>`;
  r.footnote_block_open = () => '<section class="notes" aria-label="Notes">\n<ol>\n';
  r.footnote_open = (tokens, i) => `<li id="fn${number(tokens, i)}">`;
  r.footnote_anchor = (tokens, i) => ` <a class="note-back" href="#${ref(tokens, i)}" aria-label="Back to the text">\u21a9\ufe0e</a>`;
  return md;
}
export const hasNotes = (html) => /<section class="notes"/.test(html || "");

// Links in a post, as they work from its published page.  A path from the site's root
// (/browse/) gets the site's path prefix; a relative one (images/shelf.png) is read from
// /blog/, where the images are published.  With `site`, the full address of the site, every
// link becomes a full URL, which a feed reader needs.
export function postLinks(html, { prefix = "/", site = "", page = "" } = {}) {
  const root = site ? site.replace(/\/$/, "") : prefix.replace(/\/$/, "");
  return html.replace(/\b(href|src)="([^"]*)"/g, (all, attr, url) => {
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return all;
    if (url.startsWith("#")) return site ? `${attr}="${root}${page}${url}"` : all;
    return `${attr}="${root}${url.startsWith("/") ? url : `/blog/${url.replace(/^\.\//, "")}`}"`;
  });
}

// Drafts and posts dated in the future stay off the site until PORISM_DRAFTS asks for them.
export function published({ draft, date }, { drafts = false, today = new Date() } = {}) {
  return drafts || (!draft && new Date(date) <= today);
}

// What is wrong with one post, as a list of messages.
export function checkPost(name, text, exists = () => true) {
  const errors = [];
  const m = NAME.exec(name);
  if (!m) errors.push("name the file YYYY-MM-DD-short-title.md, in lowercase");
  else {
    const day = new Date(`${m[1]}T00:00:00Z`);
    if (Number.isNaN(+day) || day.toISOString().slice(0, 10) !== m[1]) errors.push(`${m[1]} is not a date`);
  }
  const parts = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!parts) return [...errors, "start the post with its title and summary between two --- lines"];
  let data;
  try { data = load(parts[1]) || {}; } catch (e) { return [...errors, `the lines between --- are not valid YAML: ${e.message.split("\n")[0]}`]; }
  for (const [key, type] of Object.entries(FIELDS)) {
    if (data[key] === undefined) { if (key === "title" || key === "summary") errors.push(`needs a ${key}`); }
    else if (typeof data[key] !== type || data[key] === "") errors.push(`${key} must be a ${type === "string" ? "line of text" : "true or false"}`);
  }
  for (const key of Object.keys(data)) if (!(key in FIELDS)) errors.push(`unknown field "${key}"${key === "date" ? " (the date comes from the file name)" : ""}`);

  const file = (src) => { if (!/^([a-z][a-z0-9+.-]*:|\/)/i.test(src) && !exists(decodeURI(src))) errors.push(`image ${src} is not in src/posts/`); };
  const walk = (tokens) => {
    for (const t of tokens) {
      if (t.type === "image") {
        if (!t.content.trim()) errors.push(`image ${t.attrGet("src")} needs alt text`);
        file(t.attrGet("src"));
      } else if (t.type === "text" && /\[\^[^\]\s]+\]/.test(t.content)) {
        errors.push(`footnote ${/\[\^[^\]\s]+\]/.exec(t.content)[0]} has no text: add a line that starts with it and a colon`);
      } else if (t.type === "heading_open" && t.tag === "h1") errors.push("start headings at ##; the title is the page's only #");
      else if (t.type.startsWith("html_")) {
        for (const [img] of t.content.matchAll(/<img\b[^>]*>/gi)) {
          const src = /\bsrc="([^"]*)"/i.exec(img)?.[1];
          if (!/\balt="[^"]+"/i.test(img)) errors.push(`image ${src ?? ""} needs alt text`);
          if (src) file(src);
        }
      }
      if (t.type !== "image" && t.children) walk(t.children);
    }
  };
  walk(useFootnotes(useMath(new MarkdownIt({ html: true }))).parse(parts[2], {}));
  return errors;
}

export function checkPosts(dir = POSTS) {
  if (!fs.existsSync(dir)) return [];
  const slugs = new Map();
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().flatMap((f) => {
    const errors = checkPost(f, fs.readFileSync(path.join(dir, f), "utf8"), (src) => fs.existsSync(path.join(dir, src)));
    const slug = NAME.exec(f)?.[2];
    if (slug && slugs.has(slug)) errors.push(`has the same address as ${slugs.get(slug)}`);
    slugs.set(slug, f);
    return errors.map((e) => `src/posts/${f}: ${e}`);
  });
}
