export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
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
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString());

  return {
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    pathPrefix: process.env.PATH_PREFIX || "/",
    templateFormats: ["njk", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
  };
}
