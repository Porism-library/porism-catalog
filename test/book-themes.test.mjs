import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as yaml from "js-yaml";
import { skeleton } from "../scripts/book-skeleton.mjs";
import { BOOK_COLORS, DEFAULT_JOURNAL_COLOR, JOURNAL_COLORS, journalColor } from "../scripts/book-themes.mjs";

const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("every journal in the catalog has a colour of its own", () => {
  const dir = new URL("../books/", import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".yml"))) {
    const record = yaml.load(fs.readFileSync(new URL(f, dir), "utf8"));
    if (record.type === "journal-volume") assert.notEqual(journalColor(record), DEFAULT_JOURNAL_COLOR, `${f}: add its journal to scripts/book-themes.mjs`);
  }
});

test("the colours are readable in light and dark mode", () => {
  for (const [name, { light, dark }] of Object.entries({ ...JOURNAL_COLORS, default: DEFAULT_JOURNAL_COLOR, books: BOOK_COLORS })) {
    assert.ok(contrast(light, "#ffffff") >= 4.5, `${name} light`);
    assert.ok(contrast(dark, "#23241f") >= 4.5, `${name} dark`);  // the ground PreTeXt checks against
  }
  assert.ok(contrast(BOOK_COLORS.second, "#ffffff") >= 4.5);
});

test("a journal volume uses boulder in its journal's colours; a book uses default-modern in the books' colours", () => {
  const pub = (type) => skeleton({ id: "v-1900", type, title: "X", periodical: { title: "Mathematische Annalen" }, contents: [] })["publication/publication.ptx"];
  const { light, dark } = JOURNAL_COLORS["Mathematische Annalen"];
  assert.ok(pub("journal-volume").includes(`<css theme="boulder" primary-color="${light}" primary-color-dark="${dark}"/>`));
  assert.ok(pub("journal-volume").includes('<tableofcontents focused="yes"/>'));
  assert.ok(pub("book").includes(`<css theme="default-modern" primary-color="${BOOK_COLORS.light}" secondary-color="${BOOK_COLORS.second}" primary-color-dark="${BOOK_COLORS.dark}"/>`));
  assert.ok(!pub("book").includes("<tableofcontents"));
  assert.equal(journalColor({ periodical: { title: "A Journal Nobody Knows" } }), DEFAULT_JOURNAL_COLOR);
});
