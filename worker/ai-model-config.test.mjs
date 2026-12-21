import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("./index.js", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../wrangler.businessfix.toml", import.meta.url), "utf8");
const activeModel = "@cf/google/gemma-4-26b-a4b-it";

test("BusinessFix Worker does not call the retired Llama 3.1 base model", () => {
  assert.doesNotMatch(worker, /@cf\/meta\/llama-3\.1-8b-instruct(?:["'])/);
});

test("all Worker AI calls can use the centrally configured active model", () => {
  assert.match(wrangler, new RegExp("AI_MODEL = \"" + activeModel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\""));
  assert.match(worker, /env\.AI_MODEL \|\| "@cf\/google\/gemma-4-26b-a4b-it"/);
});
