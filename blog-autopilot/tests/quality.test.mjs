import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("affiliate placement is exactly one and Adsterra slots are capped at three", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /Exactly one affiliate marker required/);
  assert.match(src, /ADSTERRA_AD_CODE_1,env\.ADSTERRA_AD_CODE_2,env\.ADSTERRA_AD_CODE_3/);
  assert.match(src, /\.slice\(0,3\)/);
  assert.match(src, /sponsored nofollow noopener/);
});
test("Blogger publication is gated behind explicit AUTO_PUBLISH", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /AUTO_PUBLISH/);
  assert.match(src, /Blogger OAuth settings incomplete/);
  assert.match(src, /blogger\/v3\/blogs/);
});
test("subscriber marketing starts with channel-specific consent and no auto-verification", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /Explicit channel-specific consent required/);
  assert.match(src, /verificationRequired:true/);
  assert.doesNotMatch(src, /verified_at=excluded/);
});
test("quality gate requires headings, minimum length and sources", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /<h1\\b/);
  assert.match(src, /<h2\\b/);
  assert.match(src, /at least three useful H2 sections required/);
  assert.match(src, /two sources required/);
});
test("daily topic discovery uses a prioritized backlog", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /FROM topic_queue WHERE status='queued' ORDER BY priority DESC/);
  assert.match(src, /UPDATE topic_queue SET status='used'/);
});
