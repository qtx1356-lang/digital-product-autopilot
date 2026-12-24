import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCustomerExecutionFailure } from "./agent-factory-customer-errors.js";

test("customer-facing execution failures never disclose provider exception details", () => {
  const secretLike = "Bearer sk-live-sensitive-provider-token";
  const failure = normalizeCustomerExecutionFailure(new Error(secretLike));
  assert.equal(failure.code, "execution_failed");
  assert.match(failure.message, /retry with a new Idempotency-Key/);
  assert.equal(JSON.stringify(failure).includes(secretLike), false);
});

test("customer-facing execution failure is stable for unknown thrown values", () => {
  assert.deepEqual(normalizeCustomerExecutionFailure({ message: "private payload" }), {
    code: "execution_failed",
    message: "Agent execution failed. No completed result was returned. If needed, retry with a new Idempotency-Key."
  });
});
