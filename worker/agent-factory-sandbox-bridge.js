import { readAgentArtifact } from "./agent-factory-artifacts.js";

const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_RESPONSE_BYTES = 40 * 1024;

async function readBoundedResponseText(response) {
  if (!response.body) throw new Error("Isolated sandbox returned an empty response.");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Isolated sandbox response exceeded its size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error("Isolated sandbox response is not valid UTF-8."); }
}

function assertId(value, label) {
  if (typeof value !== "string" || !SAFE_ID.test(value)) throw new Error("Invalid " + label + ".");
}

export async function executePinnedSandboxArtifact({
  db, bucket, sandboxService, runnerToken, agentId, agentVersionId,
  tenantId, runId, version, input
} = {}) {
  assertId(agentId, "agent ID");
  assertId(agentVersionId, "agent version ID");
  assertId(tenantId, "tenant ID");
  assertId(runId, "run ID");
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid pinned agent version.");
  if (typeof input !== "string" || !input.trim() || input.length > 4000) throw new Error("Sandbox task input must contain 1–4,000 characters.");
  if (!db || typeof db.prepare !== "function") throw new Error("Agent release database is unavailable.");
  if (!bucket || typeof bucket.get !== "function") throw new Error("Verified agent artifact storage is unavailable.");
  if (!sandboxService || typeof sandboxService.fetch !== "function") throw new Error("Isolated sandbox service binding is unavailable.");
  if (typeof runnerToken !== "string" || runnerToken.length < 32) throw new Error("Isolated sandbox authentication is not configured.");

  const artifactRow = await db.prepare(
    "SELECT a.agent_id,a.version,a.artifact_type,a.object_key,a.size_bytes,a.sha256,v.agent_id AS pinned_agent_id,v.version AS pinned_version FROM af_agent_artifacts a JOIN af_agent_versions v ON v.id=a.agent_version_id WHERE a.agent_version_id=? AND a.agent_id=? AND a.artifact_type='agent_code' LIMIT 1"
  ).bind(agentVersionId, agentId).first();
  if (!artifactRow || artifactRow.pinned_agent_id !== agentId || artifactRow.pinned_version !== version ||
      artifactRow.version !== version || artifactRow.artifact_type !== "agent_code") {
    throw new Error("This immutable agent version has no matching executable artifact.");
  }

  const artifact = await readAgentArtifact(bucket, artifactRow);
  if (artifact.contentType !== "application/javascript; charset=utf-8") throw new Error("Pinned agent code artifact has an invalid content type.");
  let code;
  try { code = new TextDecoder("utf-8", { fatal: true }).decode(artifact.bytes); }
  catch { throw new Error("Pinned agent code artifact is not valid UTF-8."); }
  if (!code.trim() || code.length > 16384) throw new Error("Pinned agent code artifact is empty or exceeds its execution limit.");

  const payload = {
    tenantId, runId, agentVersionId, code, codeSha256: artifactRow.sha256, input
  };
  const response = await sandboxService.fetch(new Request("https://agent-sandbox.internal/internal/run", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + runnerToken
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  }));
  const bodyText = await readBoundedResponseText(response);
  let body;
  try { body = JSON.parse(bodyText); }
  catch { throw new Error("Isolated sandbox returned an invalid response."); }
  if (!response.ok || !body || body.ok !== true || body.tenantId !== tenantId || body.runId !== runId ||
      body.agentVersionId !== agentVersionId || body.codeSha256 !== artifactRow.sha256 ||
      typeof body.output !== "string" || !body.output.trim() || body.output.length > 32768) {
    throw new Error("Isolated sandbox execution failed its response integrity checks.");
  }
  return { output: body.output, mode: "sandbox-code", codeSha256: artifactRow.sha256 };
}
