// What every post in this folder shares.  A post can name its own author.
export default {
  layout: "post.njk",
  author: "Porism",
  // Without this, Nunjucks would read the {{ and {# of LaTeX as its own.
  templateEngineOverride: "md",
  permalink: ({ page }) => `/blog/${page.fileSlug}/`,
};
