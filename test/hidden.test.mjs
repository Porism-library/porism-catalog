import { test } from "node:test";
import assert from "node:assert/strict";
import { splitHidden, loadRaw } from "../scripts/lib.mjs";
import { buildScoutJobs } from "../scripts/backlog.mjs";
import catalog from "../src/_data/catalog.js";

const book = (id, scan, more = {}) => ({ file: `books/${id}.yml`, data: { id, scans: [{ provider: "internet-archive", provider_id: scan }], ...more } });

test("a hidden record is left out of the volumes in use, and its scan is not scouted again", () => {
  const { all, records } = splitHidden([book("a-1900", "scana"), book("b-1900", "scanb", { hidden: true })]);
  assert.deepEqual(records.map((r) => r.data.id), ["a-1900"]);
  assert.equal(all.length, 2);
  const backlog = ["scanb", "scanc"].map((ia_id) => ({ ia_id, title: ia_id, year: "1900", status: "new" }));
  assert.deepEqual(buildScoutJobs(backlog, all.map((r) => r.data)).flatMap((j) => j.items), ["scanc"]);
});

test("the site's data names no hidden record", () => {
  const hidden = loadRaw().all.filter((r) => r.data.hidden).map((r) => r.data.id);
  const data = catalog();
  for (const id of hidden) {
    for (const part of ["books", "records", "shelf", "upNext", "wanted", "queue"]) {
      assert.equal(data[part].some((x) => (x.book_id ?? x.id) === id), false, `${id} is in ${part}`);
    }
  }
});
