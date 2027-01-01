import test from "node:test";
import assert from "node:assert/strict";
import { inspectCustomerExecutionPreflight } from "./agent-factory-customer-preflight.js";

function snapshot(mode) {
  return JSON.stringify({
    schema_version: 1,
    execution_mode: mode,
    agent: { id: "agent-1" },
    workflow_json: JSON.stringify({ workflow_steps: [] })
  });
}

test("portable snapshots pass preflight without sandbox bindings", () => {
  assert.deepEqual(inspectCustomerExecutionPreflight(snapshot("portable")), { ok: true, mode: "portable" });
  assert.deepEqual(inspectCustomerExecutionPreflight(snapshot(undefined)), { ok: true, mode: "portable" });
});

test("sandbox snapshots require all secure runtime bindings before quota consumption", () => {
  const missing = inspectCustomerExecutionPreflight(snapshot("sandbox-code"), { artifacts: true, sandbox: true });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 503);
  assert.equal(missing.code, "sandbox_runtime_unavailable");
  assert.match(missing.message, /allowance was not used/);
  assert.deepEqual(inspectCustomerExecutionPreflight(snapshot("sandbox-code"), {
    artifacts: true, sandbox: true, runnerToken: true
  }), { ok: true, mode: "sandbox-code" });
});

test("malformed and unsupported snapshots fail closed before execution", () => {
  assert.equal(inspectCustomerExecutionPreflight("{broken").code, "invalid_pinned_snapshot");
  assert.equal(inspectCustomerExecutionPreflight(JSON.stringify({ schema_version: 2 })).status, 409);
  assert.equal(inspectCustomerExecutionPreflight(snapshot("unknown")).code, "unsupported_execution_mode");
});
