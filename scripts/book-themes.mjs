// How a book's web edition looks: its PreTeXt theme and colours, written into <html> in
// publication.ptx (book-skeleton.mjs).  These are PreTeXt's own publisher settings.
//
// Journal volumes use the theme "boulder" (Zach, 2026-12-28), with one colour per journal, the
// same for all its volumes.  Books use PreTeXt's standard theme, "default-modern", in peacock and
// rust (Zach, 2026-12-28).
//
// light: on white, and behind white text, so it must be dark enough (contrast 4.5 or more).
// dark:  the dark-mode colour, on a near-black page and behind black text; soft, because
//        boulder's own dark-mode purple is overwhelming.
export const JOURNAL_COLORS = {
  "Annals of Mathematics": { light: "#251736", dark: "#a592ba" },                             // boulder's own purple
  "Mathematische Annalen": { light: "#1d4030", dark: "#86a897" },                             // green
  "Proceedings of the London Mathematical Society": { light: "#1b365d", dark: "#8aa1c2" },    // blue
  "American Journal of Mathematics": { light: "#5e1a24", dark: "#c08d91" },                   // dark red
  "Acta Mathematica": { light: "#0f4650", dark: "#7ea7af" },                                  // teal
  "Annalen der Physik": { light: "#513018", dark: "#b89c80" },                                // brown
  "Nachrichten von der Gesellschaft der Wissenschaften zu Göttingen": { light: "#45451a", dark: "#a8a87b" },  // olive
  "Proceedings of the National Academy of Sciences of the United States of America": { light: "#5a2148", dark: "#ba90ab" },  // plum
};
// A journal with no colour of its own yet.
export const DEFAULT_JOURNAL_COLOR = { light: "#33383f", dark: "#9aa3ad" };  // slate

// The colour of a record's journal.  Titles are compared without regard to case, and a longer
// title counts as the journal it begins with ("Nachrichten ..., Mathematisch-Physikalische Klasse").
export function journalColor(record) {
  const title = String(record.periodical?.title || record.title || "").toLowerCase();
  const name = Object.keys(JOURNAL_COLORS).find((n) => title.startsWith(n.toLowerCase()));
  return name ? JOURNAL_COLORS[name] : DEFAULT_JOURNAL_COLOR;
}

// Books: peacock for the title, links and sidebar, rust for the chapter being read.
export const BOOK_COLORS = { light: "#0b5d66", second: "#a8401b", dark: "#7fb0b6" };

// The lines for <html> in publication.ptx.
export function themeLines(record) {
  if (record.type !== "journal-volume") return [
    "        <!-- The web edition's theme and colours, chosen in the catalog (scripts/book-themes.mjs). -->",
    `        <css theme="default-modern" primary-color="${BOOK_COLORS.light}" secondary-color="${BOOK_COLORS.second}" primary-color-dark="${BOOK_COLORS.dark}"/>`,
  ];
  const { light, dark } = journalColor(record);
  return [
    "        <!-- The web edition's theme and colours, chosen per journal in the catalog (scripts/book-themes.mjs). -->",
    `        <css theme="boulder" primary-color="${light}" primary-color-dark="${dark}"/>`,
    "        <!-- The sidebar opens only the article being read, not the sections of every article. -->",
    `        <tableofcontents focused="yes"/>`,
  ];
}
