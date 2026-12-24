const SAFE_DIAGNOSTICS = Object.freeze({
  execution_timeout: "The execution exceeded its runtime deadline.",
  sandbox_not_configured: "The isolated runtime is not fully configured.",
  artifact_unavailable: "The pinned executable artifact is unavailable or invalid.",
  sandbox_integrity_failure: "The isolated runtime returned an invalid or unverifiable result.",
  invalid_agent_release: "The pinned agent release is invalid.",
  search_adapter_unavailable: "The required public search adapter is unavailable.",
  execution_failed: "The model or tool execution failed."
});

export function classifyCustomerExecutionFailure(error) {
  // Inspect only enough of the internal exception to select a fixed allowlisted
  // category. Never return, persist, or log its message, stack, or provider body.
  const name = typeof error?.name === "string" ? error.name : "";
  const message = typeof error?.message === "string" ? error.message.toLowerCase().slice(0, 500) : "";
  let code = "execution_failed";
  if (name === "AbortError" || name === "TimeoutError" || /timed? ?out|deadline exceeded/.test(message)) {
    code = "execution_timeout";
  } else if (/sandbox service binding is unavailable|sandbox authentication is not configured|sandbox runner token/.test(message)) {
    code = "sandbox_not_configured";
  } else if (/no matching executable artifact|artifact storage is unavailable|artifact .*not found|pinned agent code artifact/.test(message)) {
    code = "artifact_unavailable";
  } else if (/sandbox.*(response|result|runner|execution)|runner exited/.test(message)) {
    code = "sandbox_integrity_failure";
  } else if (/pinned version snapshot|pinned agent workflow|unsupported execution mode|immutable agent version/.test(message)) {
    code = "invalid_agent_release";
  } else if (/public search adapter is unavailable/.test(message)) {
    code = "search_adapter_unavailable";
  }
  return { code, message: SAFE_DIAGNOSTICS[code] };
}

export function normalizeCustomerExecutionFailure(error) {
  const diagnostic = classifyCustomerExecutionFailure(error);
  return {
    code: diagnostic.code,
    message: "Agent execution failed. No completed result was returned. If needed, retry with a new Idempotency-Key."
  };
}

export function customerExecutionDiagnosticLabel(code) {
  return SAFE_DIAGNOSTICS[code] || SAFE_DIAGNOSTICS.execution_failed;
}
