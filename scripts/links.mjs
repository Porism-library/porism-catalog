// Whether two versions of an entry differ only by links between entries, as the worker's
// `theon xrefs` makes them: an XREF comment removed, the printed words wrapped in
// <xref ... text="custom">, an id "<entry>-eq-<number>" on a display that is linked to, and
// line breaks.  No word or formula that a reader sees has changed then.
const plain = (xml) => xml
  .replace(/<!--\s*XREF:[\s\S]*?-->/g, "")
  .replace(/<xref\s[^<>]*\btext="custom"[^<>]*(?<!\/)>([\s\S]*?)<\/xref>/g, "$1")
  .replace(/\s+xml:id="[a-z0-9-]+-eq-[a-z0-9-]+"/g, "")
  .replace(/\s+/g, " ");

export const onlyLinksDiffer = (a, b) => plain(a) === plain(b);
