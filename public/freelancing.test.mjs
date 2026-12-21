import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard render only writes to elements present in the shipped HTML", async () => {
  const [html, script] = await Promise.all([
    readFile(new URL("./freelancing.html", import.meta.url), "utf8"),
    readFile(new URL("./freelancing.js", import.meta.url), "utf8")
  ]);
  const htmlIds = new Set([...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const start = script.indexOf("function render(){");
  const end = script.indexOf("\\nasync function openProjectPlan", start);
  assert.notEqual(start, -1, "render() function must exist");
  assert.notEqual(end, -1, "render() function boundary must exist");
  const renderSource = script.slice(start, end);
  const referencedIds = [...new Set([...renderSource.matchAll(/\\$\\(["']([^"']+)["']\\)/g)].map(match => match[1]))];
  const missing = referencedIds.filter(id => !htmlIds.has(id));
  assert.deepEqual(missing, [], "render() references missing HTML elements");
});
