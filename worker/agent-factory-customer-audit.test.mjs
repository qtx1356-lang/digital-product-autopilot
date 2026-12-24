import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCustomerExecutionAuditMetadata } from "./agent-factory-customer-audit.js";

test("exposes sandbox mode and a valid immutable artifact digest only", () => {
  const digest = "A".repeat(64);
  assert.deepEqual(normalizeCustomerExecutionAuditMetadata(JSON.stringify({
    output: "private customer output", mode: "sandbox-code", codeSha256: digest,
    toolResults: [{ secret: "must not escape" }]
  })), { execution_mode: "sandbox-code", artifact_sha256: digest.toLowerCase() });
});

test("exposes portable mode without an artifact digest", () => {
  assert.deepEqual(normalizeCustomerExecutionAuditMetadata({ mode: "portable", output: "private" }), {
    execution_mode: "portable", artifact_sha256: null
  });
});

test("fails closed for malformed or unrecognized metadata", () => {
  for (const value of ["not-json", null, [], { mode: "unknown", codeSha256: "not-a-digest" }]) {
    assert.deepEqual(normalizeCustomerExecutionAuditMetadata(value), {
      execution_mode: null, artifact_sha256: null
    });
  }
});