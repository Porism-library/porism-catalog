import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { newestTag } from "../scripts/worker-release.mjs";

test("the newest release is the latest date and time, not the last in the list", () => {
  const list = ["v2026.12.24.905", "v2026.12.24.1509", "v2026.9.30.2300", "v2027.1.2.5", "test-1", "v2027.1.2.5^{}"]
    .map((t) => `${"a".repeat(40)}\trefs/tags/${t}`).join("\n");
  assert.equal(newestTag(list), "v2027.1.2.5");
  assert.equal(newestTag(list.replaceAll("v2027", "x2027")), "v2026.12.24.1509");
  assert.equal(newestTag(""), null);
});

test("workflows that hold the App's key pin every action to a commit", () => {
  const dir = new URL("../.github/workflows/", import.meta.url);
  const withKey = fs.readdirSync(dir).map((f) => [f, fs.readFileSync(new URL(f, dir), "utf8")])
    .filter(([, text]) => text.includes("PORISM_APP_PRIVATE_KEY"));
  assert.ok(withKey.length);
  for (const [f, text] of withKey)
    for (const [, action] of text.matchAll(/uses:\s*(\S+)/g))
      assert.match(action, /@[0-9a-f]{40}$/, `${f}: ${action} (write the commit, with the version in a comment)`);
});
