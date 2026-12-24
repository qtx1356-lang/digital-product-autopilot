import test from "node:test";
import assert from "node:assert/strict";
import { classifyCustomerExecutionFailure, normalizeCustomerExecutionFailure, customerExecutionDiagnosticLabel } from "./agent-factory-customer-errors.js";

test("classifies known runtime failures into fixed safe diagnostic codes", () => {
  const cases = [
    [new DOMException("request aborted", "AbortError"), "execution_timeout"],
    [new Error("Isolated sandbox service binding is unavailable."), "sandbox_not_configured"],
    [new Error("This immutable agent version has no matching executable artifact."), "artifact_unavailable"],
    [new Error("Isolated sandbox execution failed its response integrity checks."), "sandbox_integrity_failure"],
    [new Error("Pinned version snapshot is not valid JSON."), "invalid_agent_release"],
    [new Error("Public search adapter is unavailable."), "search_adapter_unavailable"],
    [new Error("provider unavailable"), "execution_failed"]
  ];
  for (const [error, code] of cases) assert.equal(classifyCustomerExecutionFailure(error).code, code);
});

test("never returns raw exception content in customer response or diagnostic labels", () => {
  const secretLike = "Bearer sk-live-sensitive-provider-token";
  const error = new Error(secretLike);
  const diagnostic = classifyCustomerExecutionFailure(error);
  const failure = normalizeCustomerExecutionFailure(error);
  assert.equal(diagnostic.code, "execution_failed");
  assert.equal(JSON.stringify(diagnostic).includes(secretLike), false);
  assert.equal(JSON.stringify(failure).includes(secretLike), false);
  assert.equal(failure.message, "Agent execution failed. No completed result was returned. If needed, retry with a new Idempotency-Key.");
});

test("unknown stored diagnostic codes map to a safe generic label", () => {
  assert.equal(customerExecutionDiagnosticLabel("provider-secret"), "The model or tool execution failed.");
  assert.equal(customerExecutionDiagnosticLabel("execution_timeout"), "The execution exceeded its runtime deadline.");
});
