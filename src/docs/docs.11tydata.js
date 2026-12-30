// What every page in this folder shares.  Unlike a post, a page is a Nunjucks template too, so it can
// show values the site already knows, such as {{ worker.tag }}.
export default {
  layout: "doc.njk",
  permalink: ({ page }) => `/docs/${page.fileSlug}/`,
};
