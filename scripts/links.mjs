// Whether two versions of an entry differ only by links between entries, as the worker's
// `theon xrefs` makes them: an XREF comment removed, the printed words wrapped in
// <xref ... text="custom">, an id "<entry>-eq-<number>" on a display that is linked to, and
// line breaks; or by links from citations to other books of the library, as `theon citations`
// makes them: the words wrapped in <url href="https://porism-library.org/..." visual="">, and an id
// "<entry>-page-<number>" where a cited page begins.  No word or formula that a reader sees has changed then.
const plain = (xml) => xml
  .replace(/<!--\s*XREF:[\s\S]*?-->/g, "")
  .replace(/<xref\s[^<>]*\btext="custom"[^<>]*(?<!\/)>([\s\S]*?)<\/xref>/g, "$1")
  .replace(/<url href="https:\/\/porism-library\.org\/[a-z0-9._#\/-]*" visual="">([\s\S]*?)<\/url>/gi, "$1")
  .replace(/\s+xml:id="[A-Za-z0-9-]+-(?:eq|page)-[a-z0-9-]+"/g, "")
  .replace(/\s+/g, " ");

export const onlyLinksDiffer = (a, b) => plain(a) === plain(b);

// The same, or a word marked as a <term> where the book defines it, from an <em> or from plain
// text (or back): the words are the reviewed ones, and only their marking has changed.
const unmarked = (xml) => plain(xml).replace(/<\/?(?:em|term)>/g, "");
export const wordsUnchanged = (a, b) => unmarked(a) === unmarked(b);
