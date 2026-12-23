import { readFile } from "node:fs/promises";
import vm from "node:vm";

const WORKSPACE = process.env.AGENT_SANDBOX_WORKSPACE || "/workspace";
const CODE_PATH = WORKSPACE + "/agent-code.js";
const INPUT_PATH = WORKSPACE + "/task-input.json";
const MAX_CODE_CHARS = 16 * 1024;
const MAX_INPUT_CHARS = 4000;
const MAX_OUTPUT_BYTES = 32 * 1024;

function boundedConsole() {
  const noop = () => {};
  return Object.freeze({ log: noop, info: noop, warn: noop, error: noop });
}

async function main() {
  const source = await readFile(CODE_PATH, "utf8");
  const task = JSON.parse(await readFile(INPUT_PATH, "utf8"));
  if (source.length < 1 || source.length > MAX_CODE_CHARS) throw new Error("Agent code size is invalid.");
  if (!task || typeof task.input !== "string" || task.input.length > MAX_INPUT_CHARS) throw new Error("Task input is invalid.");

  // vm is defense-in-depth only; the Cloudflare microVM is the security boundary.
  // The agent receives no Node APIs, process, filesystem, network, timers, or credentials.
  const context = Object.create(null);
  context.console = boundedConsole();
  const script = new vm.Script(
    "(async function(input, context) { 'use strict';\n" + source + "\n})(inputValue, Object.freeze({}))",
    { filename: "agent-code.js" }
  );
  const execution = script.runInNewContext(
    Object.assign(context, { inputValue: task.input }),
    { timeout: 8000, contextCodeGeneration: { strings: false, wasm: false } }
  );
  let timer;
  let result;
  try {
    result = await Promise.race([
      execution,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Agent execution timed out.")), 9000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
  const output = typeof result === "string" ? result : "";
  if (!output.trim()) throw new Error("Agent must return a non-empty string.");
  const response = JSON.stringify({ output: output.slice(0, MAX_OUTPUT_BYTES) });
  if (new TextEncoder().encode(response).byteLength > MAX_OUTPUT_BYTES) throw new Error("Agent output exceeds 32 KiB.");
  process.stdout.write(response);
}

main().catch(error => {
  process.stderr.write(String(error && error.message || "Agent execution failed.").slice(0, 1000));
  process.exitCode = 1;
});
