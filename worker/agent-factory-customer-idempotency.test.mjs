import test from "node:test";
import assert from "node:assert/strict";
import {
  validateCustomerIdempotencyKey, hashCustomerRequest,
  claimCustomerExecution, consumeClaimedCustomerCredential,
  finishCustomerExecutionClaim
} from "./agent-factory-customer-idempotency.js";

const pepper = "test-only-pepper-with-at-least-thirty-two-characters";
const token = "af_live_" + "D".repeat(43);
const key = "customer-request-0001";
const requestHash = "a".repeat(64);

test("idempotency keys and request hashes are strictly validated", async () => {
  assert.equal(validateCustomerIdempotencyKey(key), key);
  assert.throws(() => validateCustomerIdempotencyKey("short"), /Idempotency-Key/);
  assert.throws(() => validateCustomerIdempotencyKey("bad key with spaces"), /Idempotency-Key/);
  assert.match(await hashCustomerRequest("research this"), /^[a-f0-9]{64}$/);
  assert.notEqual(await hashCustomerRequest("research this"), await hashCustomerRequest("research that"));
});

test("a new request claims a key only for an active published credential below quota", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return { bind(...args) {
        calls.push({ sql, args });
        return { async first() {
          if (sql.startsWith("SELECT i.id")) return null;
          if (sql.startsWith("INSERT INTO af_customer_execution_idempotency")) return { id: args[0], credential_id: "credential-1" };
          throw new Error("Unexpected query");
        }};
      }};
    }
  };
  const claim = await claimCustomerExecution({ db, token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  assert.deepEqual(claim, { status: "claimed", id: calls[1].args[0], credentialId: "credential-1" });
  assert.ok(calls[1].sql.includes("c.runs_used<c.max_runs"));
  assert.ok(calls[1].sql.includes("l.status='published'"));
  assert.ok(calls[1].sql.includes("ON CONFLICT(credential_id,idempotency_key) DO NOTHING"));
});

test("same key and same request replays a completed response without a new claim", async () => {
  let inserts = 0;
  const db = { prepare(sql) { return { bind() { return { async first() {
    if (sql.startsWith("SELECT i.id")) return { id: "claim-1", request_hash: requestHash, status: "completed", response_status: 200, response_json: JSON.stringify({ runId: "run-1" }) };
    inserts++;
    return null;
  }}; }}; }};
  const result = await claimCustomerExecution({ db, token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  assert.deepEqual(result, { status: "replay", httpStatus: 200, response: { runId: "run-1" } });
  assert.equal(inserts, 0);
});

test("same key with different input conflicts and a running request is not executed twice", async () => {
  const makeDb = status => ({ prepare(sql) { return { bind() { return { async first() {
    if (sql.startsWith("SELECT i.id")) return { id: "claim-1", request_hash: requestHash, status, response_status: null, response_json: null };
    throw new Error("An existing idempotency record should prevent an insert");
  }}; }}; }});
  const mismatch = await claimCustomerExecution({ db: makeDb("completed"), token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash: "b".repeat(64) });
  assert.deepEqual(mismatch, { status: "conflict" });
  const running = await claimCustomerExecution({ db: makeDb("running"), token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  assert.deepEqual(running, { status: "in_progress" });
});

test("quota consumption is bound to the unique running claim", async () => {
  let captured;
  const db = { prepare(sql) { return { bind(...args) { captured = { sql, args }; return { async first() { return { id: "credential-1", runs_used: 2, max_runs: 10 }; }}; }}; }};
  const result = await consumeClaimedCustomerCredential({ db, claim: { id: "claim-1", credentialId: "credential-1" } });
  assert.equal(result.runs_used, 2);
  assert.ok(captured.sql.includes("i.id=?"));
  assert.ok(captured.sql.includes("i.status='running'"));
  assert.ok(captured.sql.includes("runs_used<max_runs"));
  assert.deepEqual(captured.args, ["credential-1", "claim-1"]);
});

test("completion caches only bounded responses and valid terminal statuses", async () => {
  let captured;
  const db = { prepare(sql) { return { bind(...args) { captured = { sql, args }; return { async first() { return { id: args[3], status: args[0] }; }}; }}; }};
  const result = await finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "completed", httpStatus: 200, response: { runId: "run-1" } });
  assert.deepEqual(result, { id: "claim-1", status: "completed" });
  assert.ok(captured.sql.includes("WHERE id=? AND status='running'"));
  assert.deepEqual(JSON.parse(captured.args[2]), { runId: "run-1" });
  await assert.rejects(() => finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "running", httpStatus: 200, response: {} }), /status/);
  await assert.rejects(() => finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "completed", httpStatus: 200, response: { output: "x".repeat(13000) } }), /storage limit/);
});
