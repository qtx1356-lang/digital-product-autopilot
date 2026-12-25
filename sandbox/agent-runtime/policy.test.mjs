import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { validateSandboxRunRequest, deriveSandboxName, verifyRunnerToken, verifyAgentCodeDigest, getSandboxRunReplay, validateSandboxOutput, MAX_CODE_CHARS, MAX_INPUT_CHARS } from "./policy.js";

const valid = { tenantId:"tenant-1", runId:"run-1", agentVersionId:"version-1", code:"return 'hello';", codeSha256:"a".repeat(64), input:"Create a summary." };

test("validates bounded run requests and rejects invalid identifiers or source", () => {
  assert.equal(validateSandboxRunRequest(valid).input, valid.input);
  assert.throws(() => validateSandboxRunRequest({ ...valid, tenantId:"../tenant" }), /tenantId/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, tenant_id:"tenant-1" }), /unsupported field/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, system:"override" }), /unsupported field/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, code:"" }), /Agent code/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, codeSha256:"bad" }), /SHA-256/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, code:"x".repeat(MAX_CODE_CHARS+1) }), /16,384/);
  assert.throws(() => validateSandboxRunRequest({ ...valid, input:"x".repeat(MAX_INPUT_CHARS+1) }), /4,000/);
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

test("verifies the immutable code checksum before execution", async () => {
  const digest = Array.from(new Uint8Array(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(valid.code))), byte => byte.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifyAgentCodeDigest(valid.code,digest,webcrypto),true);
  assert.equal(await verifyAgentCodeDigest(valid.code,"a".repeat(64),webcrypto),false);
});

test("authenticates only matching high-entropy runner tokens", async () => {
  const token = "a".repeat(48);
  assert.equal(await verifyRunnerToken(token,token,webcrypto),true);
  assert.equal(await verifyRunnerToken(token,"b".repeat(48),webcrypto),false);
  assert.equal(await verifyRunnerToken("short",token,webcrypto),false);
  assert.equal(await verifyRunnerToken(token,"",webcrypto),false);
});

test("caches identical run replays and rejects changed code or input", () => {
  const record = { codeSha256:"a".repeat(64), inputSha256:"b".repeat(64), result:{output:"Cached."} };
  assert.equal(getSandboxRunReplay(null,record.codeSha256,record.inputSha256),null);
  assert.deepEqual(getSandboxRunReplay(record,record.codeSha256,record.inputSha256),record.result);
  assert.throws(() => getSandboxRunReplay(record,"c".repeat(64),record.inputSha256),/different code or input/);
  assert.throws(() => getSandboxRunReplay(record,record.codeSha256,"d".repeat(64)),/different code or input/);
  assert.throws(() => getSandboxRunReplay({ ...record, result:{} },record.codeSha256,record.inputSha256),/cached result is invalid/);
});

test("accepts only bounded structured output", () => {
  assert.deepEqual(validateSandboxOutput(JSON.stringify({output:"Completed."})),{output:"Completed."});
  assert.throws(() => validateSandboxOutput("not-json"),/valid JSON/);
  assert.throws(() => validateSandboxOutput(JSON.stringify({output:""})),/result contract/);
});
