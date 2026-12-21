import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard render only writes to elements present in the shipped HTML", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("./freelancing.html", import.meta.url), "utf8"),
    readFile(new URL("./freelancing.js", import.meta.url), "utf8")
  ]);
  const htmlIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const start = script.indexOf("function render(){");
  const end = script.indexOf("\nasync function openProjectPlan", start);
  assert.notEqual(start, -1, "render() function must exist");
  assert.notEqual(end, -1, "render() function boundary must exist");
  const renderSource = script.slice(start, end);
  const optionalIds = new Set(
    [...renderSource.matchAll(/const\s+(\w+)\s*=\s*\$\(["']([^"']+)["']\);\s*if\s*\(\1\)\s*\1\.textContent/g)]
      .map(match => match[2])
  );
  const referencedIds = [...new Set([...renderSource.matchAll(/\$\(["']([^"']+)["']\)/g)].map(match => match[1]))];
  const missing = referencedIds.filter(id => !htmlIds.has(id) && !optionalIds.has(id));
  assert.deepEqual(missing, [], "render() references missing HTML elements");
});

test("cloud workspace login tolerates optional sidebar and modal status elements", async () => {
  const script = await readFile(new URL("./freelancing.js", import.meta.url), "utf8");
  assert.match(script, /if\s*\(sidebarTitle\)\s*sidebarTitle\.textContent/);
  assert.match(script, /if\s*\(sidebarSubtitle\)\s*sidebarSubtitle\.textContent/);
  assert.match(script, /function setText\(id,value\)/);
  assert.doesNotMatch(script, /\$\(["'](?:project-payment-status|business-wa-status|business-convert-status|business-email-status)["']\)\?\.textContent\s*=/);
});

test("cloud workspace rendering guards every optional counter before writing text", async () => {
  const script = await readFile(new URL("./freelancing.js", import.meta.url), "utf8");
  const attentionStart = script.indexOf("function renderAttentionCenter(){");
  const attentionEnd = script.indexOf("\nfunction render(){", attentionStart);
  const renderStart = attentionEnd;
  const renderEnd = script.indexOf("\nasync function openProjectPlan", renderStart);
  assert.notEqual(attentionStart, -1);
  assert.notEqual(attentionEnd, -1);
  assert.notEqual(renderEnd, -1);
  const attentionSource = script.slice(attentionStart, attentionEnd);
  const renderSource = script.slice(renderStart, renderEnd);
  assert.match(attentionSource, /setText\("attention-total"/);
  assert.match(attentionSource, /setText\("attention-replies"/);
  assert.match(attentionSource, /setText\("attention-email"/);
  assert.match(attentionSource, /setText\("attention-payments"/);
  assert.match(attentionSource, /setText\("count-attention"/);
  assert.match(renderSource, /setText\("stat-opportunities"/);
  assert.match(renderSource, /setText\("stat-due"/);
});
