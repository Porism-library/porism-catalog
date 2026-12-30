import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import * as yaml from "js-yaml";
import { ROOT } from "../scripts/lib.mjs";
import { scouted, listedText } from "../scripts/listing.mjs";
import { draft, markBacklog, parseAuthors, parseImprint, parsePeriodical, parseRequest, parseScans, pullBody, recordId, recordText } from "../scripts/accept-request.mjs";

const AGE = "Published more than 95 years ago (before 1931 in 2026, before 1932 in 2027)";
const form = (o = {}) => Object.entries({
  "What are you requesting?": "A book", "Title": "Elements of Algebra", "Authors": "Leonhard Euler; translated by John Hewlett",
  "Publication details": "3rd edition, London, Longman, Hurst, and Co., 1822", "Language": "English, translated from the French",
  "Open scan, if you know one": "https://archive.org/details/euler-x", "Why is it free to convert?": AGE, "Why it matters (optional)": "_No response_", ...o,
}).map(([h, t]) => `### ${h}\n\n${t}`).join("\n\n");
const issue = (o, more = {}) => ({ number: 7, body: form(o), reactions: { "+1": 0 }, ...more });
const ask = (o, more = {}) => draft({ issue: issue(o), meta: { "euler-x": { date: "1822", language: "eng" } }, cutoff: 1931, ...more });

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);
const valid = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, "schema/book.schema.json"), "utf8")));
const check = (r) => assert.ok(valid(yaml.load(recordText(r))), JSON.stringify(valid.errors));

test("the form's headings are the ones the script reads", () => {
  const f = yaml.load(fs.readFileSync(path.join(ROOT, ".github/ISSUE_TEMPLATE/request.yml"), "utf8"));
  const labels = f.body.map((b) => b.attributes.label).filter(Boolean);
  const got = parseRequest(labels.map((l) => `### ${l}\n\nx`).join("\n\n"));
  assert.deepEqual(Object.keys(got).sort(), ["authors", "kind", "language", "publication", "rights", "scan", "title"]);
  const kinds = f.body.find((b) => b.id === "kind").attributes.options;
  assert.deepEqual(kinds, ["A book", "A journal volume", "One article in a journal volume"]);
});

test("a book request becomes a valid record that waits for its sign-off", () => {
  const { records: [r], problems, notes } = ask();
  assert.deepEqual([problems, notes], [[], []]);
  check(r);
  assert.equal(r.id, "euler-elements-algebra-1822");
  assert.deepEqual(r.authors, ["Leonhard Euler"]);
  assert.equal(r.subtitle, "Translated by John Hewlett");
  assert.equal(r.edition, "3rd edition");
  assert.deepEqual(r.published, { year: 1822, place: "London", publisher: "Longman, Hurst, and Co." });
  assert.deepEqual([r.language, r.status, r.request], ["en", "scan-ready", { issue: 7 }]);
  assert.ok(scouted(r));
  assert.equal(r.rights.checked_by, undefined);
});

test("the listing can write the sign-off into the record's text", () => {
  const { records: [r] } = ask();
  const text = listedText(recordText(r), r, { ids: [], org: "o", release: "abc", date: "2026-12-27", checker: "boss", checkedOn: "2026-12-26" });
  const out = yaml.load(text);
  assert.deepEqual([out.rights.checked_by, out.rights.checked_on, out.status], [["boss"], "2026-12-26", "listed"]);
  assert.match(out.rights.evidence, /confirmed by the rights checker/);
  assert.equal(out.editions.length, 1);
});

test("volumes named beside their scans become a record each", () => {
  const { records } = draft({ cutoff: 1931, meta: { a1: { date: "1908" }, b2: { date: "1908" } }, issue: issue({
    "Title": "The Thirteen Books of Euclid's Elements, volumes I and II", "Authors": "Euclid",
    "Open scan, if you know one": "- Vol. I: https://archive.org/details/a1 (not https://archive.org/details/zz)\n- Vol. II: https://archive.org/details/b2",
    "Publication details": "Cambridge University Press, 1908",
  }) });
  records.forEach(check);
  assert.deepEqual(records.map((r) => r.id), ["euclid-thirteen-books-elements-v1-1908", "euclid-thirteen-books-elements-v2-1908"]);
  assert.equal(records[1].title, "The Thirteen Books of Euclid's Elements, Volume II");
  assert.deepEqual(records[0].published, { year: 1908, publisher: "Cambridge University Press" });
});

test("an article adds its journal volume, and the pull request says so", () => {
  const o = { "What are you requesting?": "One article in a journal volume", "Title": "Idealtheorie in Ringbereichen", "Authors": "Emmy Noether",
    "Publication details": "Mathematische Annalen, volume 83 (1921), pp. 24–66", "Language": "German" };
  const { records: [r], notes } = ask(o, { meta: { "euler-x": { date: "1921" } } });
  check(r);
  assert.deepEqual([r.id, r.title, r.authors], ["mathematische-annalen-1921-v83", "Mathematische Annalen, Volume 83", undefined]);
  assert.match(notes.join(), /whole volume.*pp\. 24-66/);
  assert.deepEqual(parsePeriodical("Nachrichten zu Göttingen, Math. Klasse, 1918, pp. 235–257"), { title: "Nachrichten zu Göttingen, Math. Klasse", volume: null, pages: "235-257" });
});

test("what cannot be a record says why", () => {
  const no = (o, more, re) => { const d = ask(o, more); assert.deepEqual(d.records, []); assert.match(d.problems.join("\n"), re); };
  no({ "Publication details": "New York, 1950" }, {}, /year 1950/);
  no({}, { meta: { "euler-x": { date: "1955" } } }, /dates `euler-x` 1955/);
  no({}, { meta: { "euler-x": null } }, /no item/);
  no({}, { meta: { "euler-x": { date: "1822", collection: ["inlibrary"] } } }, /only lends/);
  no({}, { existing: [{ id: "had", scans: [{ provider: "internet-archive", provider_id: "euler-x" }] }] }, /already has the scan.*`had`/);
  no({}, { existing: [{ id: "euler-elements-algebra-1822" }] }, /already has a record/);
  no({ "Why is it free to convert?": "It carries a CC0, CC BY, or CC BY-SA license" }, {}, /open license/);
  no({ "Open scan, if you know one": "https://example.org/x.pdf" }, {}, /not one I can read/);
  no({ "Language": "_No response_" }, { meta: { "euler-x": { date: "1822" } } }, /Language/);
  no({ "Title": "_No response_" }, {}, /Title/);
  // One bad volume holds back the others.
  no({ "Open scan, if you know one": "Vol. 1: https://archive.org/details/euler-x\nVol. 2: https://archive.org/details/gone" }, { meta: { "euler-x": { date: "1822" }, gone: null } }, /`gone`/);
});

test("a disagreement about the date is put to the person merging", () => {
  assert.match(ask({}, { meta: { "euler-x": { date: "1828" } } }).notes.join(), /1822.*\*\*1828\*\*/);
  assert.match(ask({}, { meta: { "euler-x": {} } }).notes.join(), /only the requester's word/);
  assert.match(ask({ "Why is it free to convert?": "Not sure" }).notes.join(), /not sure/);
  assert.match(ask({ "Publication details": "Leipzig, Teubner, 1892; bound with a supplement, 1902" }, { meta: { "euler-x": { date: "1892" } } }).notes.join(), /also mentions 1902/);
});

test("a request without a scan goes to the wanted list, and thumbs-ups are votes", () => {
  const d = draft({ issue: issue({ "Open scan, if you know one": "_No response_" }, { reactions: { "+1": 3 } }), cutoff: 1931 });
  check(d.records[0]);
  assert.deepEqual([d.records[0].status, d.records[0].request], ["wanted", { issue: 7, votes: 3 }]);
});

test("an id names one or two authors, and three or more by the first", () => {
  const id = (...authors) => recordId({ authors, title: "Theory of Sets", year: 1899 });
  assert.equal(id("D. Smith"), "smith-theory-sets-1899");
  assert.equal(id("D. Smith", "C. Jones"), "smith-jones-theory-sets-1899");
  assert.equal(id("D. Smith", "C. Jones", "B. Brown", "A. White"), "smith-et-al-theory-sets-1899");
});

test("names, imprints and scan links as people write them", () => {
  assert.deepEqual(parseAuthors("Gauss, Karl Friedrich").authors, ["Karl Friedrich Gauss"]);
  assert.deepEqual(parseAuthors("Alfred North Whitehead, Bertrand Russell").authors, ["Alfred North Whitehead", "Bertrand Russell"]);
  assert.deepEqual(parseAuthors("E. T. Whittaker and G. N. Watson").authors, ["E. T. Whittaker", "G. N. Watson"]);
  assert.deepEqual(parseImprint("4th edition, Austin, Texas, The Neomon, 1896 (volume 3)"), { edition: "4th edition", place: "Austin", publisher: "The Neomon" });
  assert.deepEqual(parseImprint("1902, Princeton University Library"), {});
  assert.deepEqual(parseScans("https://archive.org/details/a_b.").scans, [{ provider: "internet-archive", provider_id: "a_b", volume: null }]);
  assert.deepEqual(parseScans("https://babel.hathitrust.org/cgi/pt?id=mdp.39015012345678&seq=7").scans[0].provider_id, "mdp.39015012345678");
  assert.deepEqual(parseScans("https://archive.org/details/a or https://archive.org/details/b").others, ["b"]);
});

test("the backlog row of a proposed scan is marked", () => {
  const { records } = ask();
  const csv = "ia_id,title,creator,year,language,downloads,status,record,note\neuler-x,\"Elements, of\",E,1822,en,5,new,,\nother,T,C,1900,en,1,new,,\n";
  assert.equal(markBacklog(csv, records), csv.replace("5,new,,", "5,proposed,euler-elements-algebra-1822,"));
  assert.equal(markBacklog(csv.replace("euler-x", "zz"), records), null);
});

test("text from strangers cannot notify anyone or add YAML", () => {
  const { records, notes } = ask({ "Title": "Algebra @someone\nstatus: listed" });
  check(records[0]);
  assert.equal(records[0].status, "scan-ready");
  const body = pullBody({ issue: { number: 7 }, records, notes, meta: { "euler-x": { title: "By @other <!-- x" } }, sources: { "internet-archive": { item_url: "https://archive.org/details/{id}" } } });
  assert.doesNotMatch(body, /@\w|<!--/);
  assert.match(body, /Closes #7\./);
  const wanted = ask({ "Open scan, if you know one": "_No response_" });
  assert.doesNotMatch(pullBody({ issue: { number: 7 }, ...wanted, meta: {}, sources: {} }), /Closes #7/);
});
