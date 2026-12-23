import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

async function runHarness(code, input = "A safe task") {
  const dir = await mkdtemp(join(tmpdir(), "agent-factory-harness-"));
  try {
    await writeFile(join(dir,"agent-code.js"),code);
    await writeFile(join(dir,"task-input.json"),JSON.stringify({input}));
    const child = spawn(process.execPath, ["--max-old-space-size=128", new URL("./harness.mjs", import.meta.url).pathname], {
      cwd: dir,
      env: { PATH: process.env.PATH, AGENT_SANDBOX_WORKSPACE: dir },
      stdio: ["ignore","pipe","pipe"]
    });
    let stdout="", stderr="";
    child.stdout.on("data",chunk=>stdout+=chunk);
    child.stderr.on("data",chunk=>stderr+=chunk);
    const exitCode = await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error("harness test timeout"));},15000);
      child.on("error",reject);
      child.on("close",code=>{clearTimeout(timer);resolve(code);});
    });
    return {exitCode,stdout,stderr};
  } finally { await rm(dir,{recursive:true,force:true}); }
}

test("executes a function body and returns bounded JSON output", async () => {
  const result = await runHarness("return 'Processed: ' + input;");
  assert.equal(result.exitCode,0);
  assert.equal(JSON.parse(result.stdout).output,"Processed: A safe task");
});

test("does not expose process, require, fetch or filesystem APIs", async () => {
  const result = await runHarness("return String(typeof process) + ',' + String(typeof require) + ',' + String(typeof fetch) + ',' + String(typeof readFile);");
  assert.equal(result.exitCode,0);
  assert.equal(JSON.parse(result.stdout).output,"undefined,undefined,undefined,undefined");
});

test("blocks dynamic code generation and rejects invalid result contracts", async () => {
  const blocked = await runHarness("return Function('return 1')();");
  assert.notEqual(blocked.exitCode,0);
  const invalid = await runHarness("return { ok: true };");
  assert.notEqual(invalid.exitCode,0);
});

test("enforces synchronous execution timeout", async () => {
  const result = await runHarness("while (true) {}");
  assert.notEqual(result.exitCode,0);
  assert.match(result.stderr,/timed out|Script execution timed out/i);
});
