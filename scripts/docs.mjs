// The docs: pages are Markdown files in src/docs/, named short-title.md.
// eleventy.config.js builds them; scripts/validate.mjs checks them.
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { ROOT } from "./lib.mjs";

export const DOCS = path.join(ROOT, "src/docs");
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const FIELDS = { title: "string", summary: "string", order: "number", draft: "boolean" };
const LINK = /\]\((\/docs\/[^)\s]*)\)/g;

const slug = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

// Each heading gets an id from its words, so that a page can link to a section of another.
export function headingIds(md) {
  return md.use((m) => m.core.ruler.push("heading-ids", ({ tokens }) => {
    tokens.forEach((t, i) => {
      if (t.type === "heading_open" && !t.attrGet("id")) t.attrSet("id", slug(tokens[i + 1].content));
    });
  }));
}

// A link to a page that is still a draft would lead nowhere on the live site, so there it is plain text.
export function docLinks(html, docs = []) {
  const live = new Set(docs.map((d) => d.url));
  return html.replace(/<a href="(\/docs\/[^"#]+)[^"]*">([\s\S]*?)<\/a>/g, (all, url, text) => (live.has(url) ? all : text));
}

// What is wrong with one page, as a list of messages.  `exists` says whether /docs/<slug>/ is a page.
export function checkDoc(name, text, exists = () => true) {
  const errors = NAME.test(name) ? [] : ["name the file short-title.md, in lowercase"];
  const parts = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!parts) return [...errors, "start the page with its title and summary between two --- lines"];
  let data;
  try { data = load(parts[1]) || {}; } catch (e) { return [...errors, `the lines between --- are not valid YAML: ${e.message.split("\n")[0]}`]; }
  for (const [key, type] of Object.entries(FIELDS)) {
    if (data[key] === undefined) { if (key !== "draft") errors.push(`needs ${key === "order" ? "an" : "a"} ${key}`); }
    else if (typeof data[key] !== type || data[key] === "") errors.push(`${key} must be ${{ string: "a line of text", number: "a number", boolean: "true or false" }[type]}`);
  }
  for (const key of Object.keys(data)) if (!(key in FIELDS)) errors.push(`unknown field "${key}"`);
  if (/^# /m.test(parts[2].replace(/^```[\s\S]*?^```/gm, ""))) errors.push("start headings at ##; the title is the page's only #");
  if (!data.draft && /class="to-decide"/.test(parts[2])) errors.push("still has a \"to decide\" box: settle it, or keep `draft: true`");
  for (const [, url] of parts[2].matchAll(LINK)) {
    const page = /^\/docs\/([^/#]+)\/(?:#.*)?$/.exec(url)?.[1];
    if (url !== "/docs/" && (!page || !exists(page))) errors.push(`${url} is not a page of the docs`);
  }
  return errors;
}

export function checkDocs(dir = DOCS) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().flatMap((f) =>
    checkDoc(f, fs.readFileSync(path.join(dir, f), "utf8"), (page) => fs.existsSync(path.join(dir, `${page}.md`)))
      .map((e) => `src/docs/${f}: ${e}`));
}
