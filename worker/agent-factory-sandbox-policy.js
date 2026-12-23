export const AGENT_SANDBOX_LIMITS = Object.freeze({
  taskInputChars: 4000,
  resultBytes: 256 * 1024,
  executionBudgetMs: 30_000,
  packageBytes: 8 * 1024 * 1024
});
export const AGENT_SANDBOX_COMMAND = "node /opt/agent-factory/harness.mjs --package /workspace/agent-package.zip --input /workspace/task.json --output /workspace/result.json";
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const SHA256 = /^[a-f0-9]{64}$/;
async function digestHex(value, cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.subtle?.digest) throw new Error("Web Crypto SHA-256 is unavailable.");
  const bytes = new TextEncoder().encode(value);
  const digest = await cryptoApi.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function buildAgentSandboxRunPlan({ tenantId, agentId, agentVersionId, runId, packageSha256, taskInput, cryptoApi = globalThis.crypto } = {}) {
  for (const [label, value] of [["tenant",tenantId],["agent",agentId],["agent version",agentVersionId],["run",runId]]) {
    if (typeof value !== "string" || !SAFE_ID.test(value)) throw new Error("A valid " + label + " identifier is required.");
  }
  if (typeof packageSha256 !== "string" || !SHA256.test(packageSha256)) throw new Error("A verified SHA-256 package digest is required.");
  if (typeof taskInput !== "string" || !taskInput.trim() || taskInput.length > AGENT_SANDBOX_LIMITS.taskInputChars) throw new Error("Sandbox task input must contain 1–4000 characters.");
  const scope = await digestHex([tenantId,runId,agentVersionId].join("\u0000"),cryptoApi);
  const task = {
    schema_version: 1,
    agent_version_id: agentVersionId,
    package_sha256: packageSha256,
    task_input: taskInput
  };
  return Object.freeze({
    sandboxName: "af-run-" + scope.slice(0,40),
    tenantScopeHash: await digestHex(tenantId,cryptoApi),
    packageSha256,
    files: Object.freeze({
      packagePath: "/workspace/agent-package.zip",
      taskPath: "/workspace/task.json",
      resultPath: "/workspace/result.json"
    }),
    taskJson: JSON.stringify(task),
    command: AGENT_SANDBOX_COMMAND,
    network: Object.freeze({ enabled: false, allowedHosts: [] }),
    environment: Object.freeze({}),
    limits: AGENT_SANDBOX_LIMITS,
    isolation: "one-sandbox-per-tenant-run-and-immutable-version"
  });
}
export function validateAgentSandboxResult({ exitCode, resultJson } = {}) {
  if (exitCode !== 0) throw new Error("Sandbox runner exited unsuccessfully.");
  if (typeof resultJson !== "string" || !resultJson.length || new TextEncoder().encode(resultJson).byteLength > AGENT_SANDBOX_LIMITS.resultBytes) {
    throw new Error("Sandbox result is empty or exceeds the 256 KiB limit.");
  }
  let value;
  try { value = JSON.parse(resultJson); } catch { throw new Error("Sandbox result must be valid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value) || value.status !== "completed" || typeof value.output !== "string" || !value.output.trim()) {
    throw new Error("Sandbox result does not match the completed-run contract.");
  }
  if (value.output.length > AGENT_SANDBOX_LIMITS.resultBytes) throw new Error("Sandbox output exceeds the result limit.");
  return { status: "completed", output: value.output };
}
