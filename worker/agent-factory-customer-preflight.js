export function inspectCustomerExecutionPreflight(snapshotJson, bindings = {}) {
  let snapshot;
  try {
    snapshot = JSON.parse(typeof snapshotJson === "string" ? snapshotJson : "");
  } catch {
    return { ok: false, status: 409, code: "invalid_pinned_snapshot", message: "The agent's pinned version is unavailable or invalid. Please contact support." };
  }
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
      snapshot.schema_version !== 1 || !snapshot.agent || typeof snapshot.agent !== "object" ||
      typeof snapshot.workflow_json !== "string") {
    return { ok: false, status: 409, code: "invalid_pinned_snapshot", message: "The agent's pinned version is unavailable or invalid. Please contact support." };
  }
  const mode = snapshot.execution_mode || "portable";
  if (mode === "portable") return { ok: true, mode };
  if (mode !== "sandbox-code") {
    return { ok: false, status: 409, code: "unsupported_execution_mode", message: "This agent version uses an unsupported execution mode. Please contact support." };
  }
  if (!bindings.artifacts || !bindings.sandbox || !bindings.runnerToken) {
    return { ok: false, status: 503, code: "sandbox_runtime_unavailable", message: "This agent's secure execution service is temporarily unavailable. Your run allowance was not used; please try again later." };
  }
  return { ok: true, mode };
}
