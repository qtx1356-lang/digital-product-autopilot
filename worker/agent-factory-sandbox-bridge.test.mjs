import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { buildAgentArtifactDescriptor, storeAgentArtifact } from "./agent-factory-artifacts.js";
import { executePinnedSandboxArtifact } from "./agent-factory-sandbox-bridge.js";

const CODE = "return 'Sandbox result for: ' + input;";
const TOKEN = "sandbox-runner-token-".padEnd(48, "x");
const digest = async value => Array.from(new Uint8Array(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, "0")).join("");

function setup({ pinnedAgent = "agent-1", pinnedVersion = "1.2.3" } = {}) {
  const objects = new Map();
  const bucket = {
    async put(key, value, options) {
      objects.set(key, { bytes: new Uint8Array(value), customMetadata: options.customMetadata, httpEtag: '"etag"' });
      return { httpEtag: '"etag"' };
    },
    async get(key) {
      const record = objects.get(key);
      return record && { ...record, async arrayBuffer() { return record.bytes.slice().buffer; } };
    }
  };
  let artifactRow;
  const db = { prepare(sql) {
    assert.match(sql, /agent_code/);
    return { bind(versionId, agentId) {
      assert.equal(versionId, "version-1");
      assert.equal(agentId, "agent-1");
      return { async first() { return artifactRow; } };
    } };
  } };
  return { bucket, db, setArtifactRow: value => { artifactRow = value; } };
}

async function installCodeArtifact(state) {
  const descriptor = await buildAgentArtifactDescriptor({
    agentId: "agent-1", version: "1.2.3", artifactType: "agent_code",
    content: CODE, cryptoApi: webcrypto, idFactory: () => "artifact-code-1"
  });
  await storeAgentArtifact(state.bucket, descriptor);
  state.setArtifactRow({
    agent_id: "agent-1", version: "1.2.3", artifact_type: "agent_code",
    object_key: descriptor.object_key, size_bytes: descriptor.size_bytes, sha256: descriptor.sha256,
    pinned_agent_id: "agent-1", pinned_version: "1.2.3"
  });
  return descriptor;
}

const args = state => ({
  db: state.db, bucket: state.bucket, sandboxService: { async fetch(request) {
    const payload = await request.json();
    return Response.json({
      ok: true, tenantId: payload.tenantId, runId: payload.runId, agentVersionId: payload.agentVersionId,
      codeSha256: payload.codeSha256, output: "Verified sandbox output."
    });
  } },
  runnerToken: TOKEN, agentId: "agent-1", agentVersionId: "version-1",
  tenantId: "tenant-1", runId: "run-1", version: "1.2.3", input: "Prepare a summary."
});

test("loads code only from the artifact pinned to the credential's immutable version", async () => {
  const state = setup();
  const artifact = await installCodeArtifact(state);
  let requestPayload;
  const result = await executePinnedSandboxArtifact({
    ...args(state),
    sandboxService: { async fetch(request) {
      assert.equal(request.url, "https://agent-sandbox.internal/internal/run");
      assert.equal(request.headers.get("authorization"), "Bearer " + TOKEN);
      requestPayload = await request.json();
      return Response.json({
        ok: true, tenantId: "tenant-1", runId: "run-1", agentVersionId: "version-1",
        codeSha256: artifact.sha256, output: "Verified sandbox output."
      });
    } }
  });
  assert.deepEqual(result, { output: "Verified sandbox output.", mode: "sandbox-code", codeSha256: artifact.sha256 });
  assert.equal(requestPayload.code, CODE);
  assert.equal(requestPayload.input, "Prepare a summary.");
  assert.equal(requestPayload.tenantId, "tenant-1");
});

test("fails closed when artifact is missing or points to a different version", async () => {
  const missing = setup();
  let called = false;
  await assert.rejects(() => executePinnedSandboxArtifact({
    ...args(missing), sandboxService: { async fetch() { called = true; } }
  }), /no matching executable artifact/);
  assert.equal(called, false);

  const mismatched = setup({ pinnedVersion: "9.9.9" });
  await installCodeArtifact(mismatched);
  mismatched.setArtifactRow({
    agent_id: "agent-1", version: "9.9.9", artifact_type: "agent_code",
    object_key: "agent-factory/agent-1/versions/9.9.9/agent_code/" + "a".repeat(64) + ".js",
    size_bytes: CODE.length, sha256: await digest(CODE),
    pinned_agent_id: "agent-1", pinned_version: "9.9.9"
  });
  await assert.rejects(() => executePinnedSandboxArtifact(args(mismatched)), /no matching executable artifact/);
});

test("does not accept caller-supplied code or unverified sandbox responses", async () => {
  const state = setup();
  await installCodeArtifact(state);
  await assert.rejects(() => executePinnedSandboxArtifact({
    ...args(state), sandboxService: { async fetch() {
      return Response.json({ ok: true, runId: "other", agentVersionId: "version-1", codeSha256: "0".repeat(64), output: "Forged." });
    } }
  }), /integrity checks/);
});


test("rejects a sandbox response bound to a different tenant", async () => {
  const state = setup();
  await installCodeArtifact(state);
  await assert.rejects(() => executePinnedSandboxArtifact({
    ...args(state), sandboxService: { async fetch() {
      return Response.json({
        ok: true, tenantId: "tenant-other", runId: "run-1",
        agentVersionId: "version-1", codeSha256: await digest(CODE),
        output: "Wrong tenant output."
      });
    } }
  }), /integrity checks/);
});

test("requires configured isolated service, secret, and bounded task input", async () => {
  const state = setup();
  await installCodeArtifact(state);
  await assert.rejects(() => executePinnedSandboxArtifact({ ...args(state), sandboxService: null }), /service binding is unavailable/);
  await assert.rejects(() => executePinnedSandboxArtifact({ ...args(state), runnerToken: "short" }), /authentication is not configured/);
  await assert.rejects(() => executePinnedSandboxArtifact({ ...args(state), input: "x".repeat(4001) }), /1–4,000/);
});


test("bounds streamed responses before parsing", async () => {
  const state = setup();
  await installCodeArtifact(state);
  await assert.rejects(() => executePinnedSandboxArtifact({
    ...args(state), sandboxService: { async fetch() {
      return new Response("x".repeat(40 * 1024 + 1), { status: 200 });
    } }
  }), /response exceeded its size limit/);
});
