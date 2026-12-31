import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleSandboxRunRequest } from "./handler.js";

const TOKEN = "runner-token-".padEnd(48, "x");
const CODE = "return 'Processed: ' + input;";
const digest = async value => Array.from(new Uint8Array(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, "0")).join("");
function request(payload, { token = TOKEN, contentType = "application/json" } = {}) {
  return new Request("https://sandbox.internal/internal/run", {
    method: "POST",
    headers: { authorization: token ? "Bearer " + token : "", "content-type": contentType },
    body: typeof payload === "string" ? payload : JSON.stringify(payload)
  });
}
const valid = async () => ({
  tenantId: "tenant-1", runId: "run-1", agentVersionId: "version-1",
  code: CODE, codeSha256: await digest(CODE), input: "Summarize this."
});

test("rejects unauthenticated requests before reading or dispatching work", async () => {
  let dispatched = false;
  const response = await handleSandboxRunRequest({
    request: request(await valid(), { token: "wrong-token" }),
    runnerToken: TOKEN,
    sandboxBinding: { idFromName() { dispatched = true; }, get() {} },
    cryptoApi: webcrypto
  });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(response.headers.get("pragma"), "no-cache");
  assert.equal(dispatched, false);
});

test("enforces JSON media type and bounded valid request bodies", async () => {
  const payload = await valid();
  const wrongType = await handleSandboxRunRequest({
    request: request(payload, { contentType: "text/plain" }),
    runnerToken: TOKEN, sandboxBinding: {}, cryptoApi: webcrypto
  });
  assert.equal(wrongType.status, 415);
  const malformed = await handleSandboxRunRequest({
    request: request("{bad"), runnerToken: TOKEN, sandboxBinding: {}, cryptoApi: webcrypto
  });
  assert.equal(malformed.status, 400);
  const oversized = await handleSandboxRunRequest({
    request: request("x".repeat(33 * 1024)), runnerToken: TOKEN, sandboxBinding: {}, cryptoApi: webcrypto
  });
  assert.equal(oversized.status, 413);
});

test("verifies source digest before accessing the Durable Object binding", async () => {
  const payload = { ...(await valid()), codeSha256: "a".repeat(64) };
  let dispatched = false;
  const response = await handleSandboxRunRequest({
    request: request(payload), runnerToken: TOKEN,
    sandboxBinding: { idFromName() { dispatched = true; }, get() {} },
    cryptoApi: webcrypto
  });
  assert.equal(response.status, 400);
  assert.equal(dispatched, false);
});

test("dispatches only validated code and returns a bounded result contract", async () => {
  const payload = await valid();
  let calledName = "";
  let calledPayload;
  const binding = {
    idFromName(name) { calledName = name; return { id: name }; },
    get(id) {
      assert.equal(id.id, calledName);
      return { async execute(value) { calledPayload = value; return { output: "Completed safely." }; } };
    }
  };
  const response = await handleSandboxRunRequest({
    request: request(payload), runnerToken: TOKEN, sandboxBinding: binding, cryptoApi: webcrypto
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.tenantId, payload.tenantId);
  assert.equal(body.runId, payload.runId);
  assert.equal(body.output, "Completed safely.");
  assert.match(calledName, /^af-run-[a-f0-9]{48}$/);
  assert.deepEqual(calledPayload, { code: CODE, codeSha256: payload.codeSha256, input: payload.input });
});

test("fails closed when the binding returns a malformed result", async () => {
  const payload = await valid();
  const response = await handleSandboxRunRequest({
    request: request(payload), runnerToken: TOKEN,
    sandboxBinding: { idFromName: name => name, get: () => ({ execute: async () => ({ output: "" }) }) },
    cryptoApi: webcrypto
  });
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.match((await response.json()).error, /invalid result/);
});
