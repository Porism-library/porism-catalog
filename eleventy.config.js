import { useMath, useFootnotes, hasMath, hasNotes, postLinks, published } from "./scripts/blog.mjs";
import { docLinks, headingIds } from "./scripts/docs.mjs";

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({ "src/posts/images": "blog/images" });
  eleventyConfig.addWatchTarget("books/");
  eleventyConfig.addWatchTarget("sources.yml");
  eleventyConfig.addWatchTarget("curated.yml");

  eleventyConfig.addFilter("json", (v) => JSON.stringify(v, null, 2));
  eleventyConfig.addFilter("csvCell", (v) => {
    const s = v === undefined || v === null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  });
  eleventyConfig.addFilter("authorList", (a) => {
    if (!a || !a.length) return "";
    if (a.length === 1) return a[0];
    return `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`;
  });
  eleventyConfig.addFilter("byStatus", (books, ...statuses) => books.filter((b) => statuses.includes(b.status)));
  // Tier badges show a robot for "AI" (AI-checked -> 🤖-checked); screen readers still hear "AI".
  eleventyConfig.addFilter("tierBadge", (label) =>
    String(label ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/^AI-/, '<span aria-hidden="true">🤖</span><span class="visually-hidden">AI</span>-'));
  eleventyConfig.addFilter("newestListed", (books) => [...books].sort((a, b) => (b.listed_on || "").localeCompare(a.listed_on || "")));
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString());
  eleventyConfig.addFilter("day", (d) => new Date(d).toISOString().slice(0, 10));
  eleventyConfig.addFilter("longDate", (d) => new Date(d).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" }));

  // The blog (scripts/blog.mjs).  `npm run serve` sets PORISM_DRAFTS, which also shows drafts and posts dated ahead.
  eleventyConfig.amendLibrary("md", useMath);
  eleventyConfig.amendLibrary("md", useFootnotes);
  eleventyConfig.addFilter("hasMath", hasMath);
  eleventyConfig.addFilter("hasNotes", hasNotes);
  eleventyConfig.addFilter("postLinks", (html, site, page) => postLinks(html, { prefix: eleventyConfig.pathPrefix, site, page }));
  eleventyConfig.addPreprocessor("drafts", "md", (data) => {
    if (!published({ draft: data.draft, date: data.page.date }, { drafts: !!process.env.PORISM_DRAFTS })) return false;
  });
  eleventyConfig.addCollection("posts", (api) => api.getFilteredByGlob("src/posts/*.md"));

  // The docs (scripts/docs.mjs).  Drafts are hidden in the same way.
  eleventyConfig.amendLibrary("md", headingIds);
  eleventyConfig.addFilter("docLinks", docLinks);
  eleventyConfig.addCollection("docs", (api) => api.getFilteredByGlob("src/docs/*.md").sort((a, b) => a.data.order - b.data.order));

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    pathPrefix: process.env.PATH_PREFIX || "/",
    templateFormats: ["njk", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
