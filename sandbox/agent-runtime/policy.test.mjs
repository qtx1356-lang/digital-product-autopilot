import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { validateSandboxRunRequest, deriveSandboxName, verifyRunnerToken, validateSandboxOutput, MAX_CODE_CHARS, MAX_INPUT_CHARS } from "./policy.js";

const valid = { tenantId:"tenant-1", runId:"run-1", agentVersionId:"version-1", code:"return 'hello';", input:"Create a summary." };

test("validates bounded run requests and rejects invalid identifiers or source", () => {
  assert.equal(validateSandboxRunRequest(valid).input, valid.input);
  assert.throws(() => validateSandboxRunRequest({ ...valid, tenantId:"../tenant" }), /tenantId/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, code:"" }), /Agent code/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, code:"x".repeat(MAX_CODE_CHARS+1) }), /16,384/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, input:"x".repeat(MAX_INPUT_CHARS+1) }), /4,000/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, packageSha256:"nope" }), /SHA-256/);
});

test("derives opaque run-scoped sandbox identities", async () => {
  const a = await deriveSandboxName(valid, webcrypto);
  const b = await deriveSandboxName({ ...valid, tenantId:"tenant-2" }, webcrypto);
  const c = await deriveSandboxName({ ...valid, runId:"run-2" }, webcrypto);
  assert.match(a, /^af-run-[a-f0-9]{48}$/);
  assert.notEqual(a,b);
  assert.notEqual(a,c);
  assert.doesNotMatch(a,/tenant-1|run-1|version-1/);
});

test("authenticates only matching high-entropy runner tokens", async () => {
  const token = "a".repeat(48);
  assert.equal(await verifyRunnerToken(token,token,webcrypto),true);
  assert.equal(await verifyRunnerToken(token,"b".repeat(48),webcrypto),false);
  assert.equal(await verifyRunnerToken("short",token,webcrypto),false);
  assert.equal(await verifyRunnerToken(token,"",webcrypto),false);
});

test("accepts only bounded structured output", () => {
  assert.deepEqual(validateSandboxOutput(JSON.stringify({output:"Completed."})),{output:"Completed.",packageSha256:null});
  assert.throws(() => validateSandboxOutput("not-json"),/valid JSON/);
  assert.throws(() => validateSandboxOutput(JSON.stringify({output:""})),/result contract/);
});
