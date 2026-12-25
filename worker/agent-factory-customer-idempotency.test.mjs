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
        return { async run() { return { meta: { changes: 0 } }; }, async first() {
          if (sql.startsWith("SELECT i.id")) return null;
          if (sql.startsWith("INSERT INTO af_customer_execution_idempotency")) return { id: args[0], credential_id: "credential-1" };
          throw new Error("Unexpected query");
        }};
      }};
    }
  };
  const claim = await claimCustomerExecution({ db, token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  const insert = calls.find(call => call.sql.startsWith("INSERT INTO af_customer_execution_idempotency"));
  assert.deepEqual(claim, { status: "claimed", id: insert.args[0], credentialId: "credential-1" });
  assert.ok(insert.sql.includes("c.runs_used<c.max_runs"));
  assert.ok(insert.sql.includes("l.status='published'"));
  assert.ok(insert.sql.includes("ON CONFLICT(credential_id,idempotency_key) DO NOTHING"));
});

test("same key and same request replays a completed response without a new claim", async () => {
  let inserts = 0;
  const db = { prepare(sql) { return { bind() { return { async run() { return { meta: { changes: 0 } }; }, async first() {
    if (sql.startsWith("SELECT i.id")) return { id: "claim-1", request_hash: requestHash, status: "completed", response_status: 200, response_json: JSON.stringify({ runId: "run-1" }) };
    inserts++;
    return null;
  }}; }}; }};
  const result = await claimCustomerExecution({ db, token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  assert.deepEqual(result, { status: "replay", httpStatus: 200, response: { runId: "run-1" } });
  assert.equal(inserts, 0);
});

test("same key with different input conflicts and a running request is not executed twice", async () => {
  const makeDb = status => ({ prepare(sql) { return { bind() { return { async run() { return { meta: { changes: 0 } }; }, async first() {
    if (sql.startsWith("SELECT i.id")) return { id: "claim-1", request_hash: requestHash, status, response_status: null, response_json: null };
    throw new Error("An existing idempotency record should prevent an insert");
  }}; }}; }});
  const mismatch = await claimCustomerExecution({ db: makeDb("completed"), token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash: "b".repeat(64) });
  assert.deepEqual(mismatch, { status: "conflict" });
  const running = await claimCustomerExecution({ db: makeDb("running"), token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  const executing = await claimCustomerExecution({ db: makeDb("executing"), token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash });
  assert.deepEqual(running, { status: "in_progress" });
  assert.deepEqual(executing, { status: "in_progress" });
});

test("quota consumption atomically reserves a claim once before incrementing usage", async () => {
  const calls = [];
  let claimStatus = "running";
  let runsUsed = 1;
  const db = { prepare(sql) { return { bind(...args) {
    calls.push({ sql, args });
    return { async run() { return { meta: { changes: 0 } }; }, async first() {
      if (sql.includes("UPDATE af_customer_execution_idempotency SET status='executing'")) {
        if (claimStatus !== "running") return null;
        claimStatus = "executing";
        return { id: args[0], credential_id: args[1] };
      }
      if (sql.includes("UPDATE af_customer_access_credentials")) {
        if (claimStatus !== "executing") return null;
        runsUsed++;
        return { id: "credential-1", runs_used: runsUsed, max_runs: 10 };
      }
      if (sql.includes("SELECT CASE WHEN status='active'")) return { rate_limited: 0 };
      throw new Error("Unexpected query");
    }};
  }}; }};
  const claim = { id: "claim-1", credentialId: "credential-1" };
  const result = await consumeClaimedCustomerCredential({ db, claim });
  assert.equal(result.runs_used, 2);
  assert.ok(calls[0].sql.includes("status='running'"));
  assert.ok(calls[1].sql.includes("i.status='executing'"));
  assert.ok(calls[1].sql.includes("runs_used<max_runs"));
  assert.ok(calls[1].sql.includes("rate_window_count<10"));
  assert.ok(calls[1].sql.includes("rate_window_started_at"));
  assert.deepEqual(calls[0].args, ["claim-1", "credential-1"]);
  assert.deepEqual(calls[1].args, ["credential-1", "claim-1"]);
  assert.equal(await consumeClaimedCustomerCredential({ db, claim }), null);
  assert.equal(runsUsed, 2);
});


test("customer credential is capped at ten executions per rolling minute", async () => {
  const calls = [];
  const db = { prepare(sql) { return { bind(...args) {
    calls.push({sql,args});
    return { async first() {
      if (sql.includes("UPDATE af_customer_execution_idempotency SET status='executing'")) return {id:args[0],credential_id:args[1]};
      if (sql.includes("UPDATE af_customer_access_credentials")) return null;
      if (sql.includes("SELECT CASE WHEN status='active'")) return {rate_limited:1};
      throw new Error("Unexpected query");
    }, async run(){return {meta:{changes:0}}} };
  }}; }};
  const result = await consumeClaimedCustomerCredential({db,claim:{id:"claim-rate",credentialId:"credential-rate"}});
  assert.deepEqual(result,{status:"rate_limited"});
  assert.match(calls[1].sql,/rate_window_count<10/);
  assert.match(calls[2].sql,/rate_window_count>=10/);
});

test("completion caches only bounded responses and valid terminal statuses", async () => {
  let captured;
  const db = { prepare(sql) { return { bind(...args) { captured = { sql, args }; return { async run() { return { meta: { changes: 0 } }; }, async first() { return { id: args[3], status: args[0] }; }}; }}; }};
  const result = await finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "completed", httpStatus: 200, response: { runId: "run-1" } });
  assert.deepEqual(result, { id: "claim-1", status: "completed" });
  assert.ok(captured.sql.includes("WHERE id=? AND status IN ('running','executing')"));
  assert.deepEqual(JSON.parse(captured.args[2]), { runId: "run-1" });
  await assert.rejects(() => finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "running", httpStatus: 200, response: {} }), /status/);
  await assert.rejects(() => finishCustomerExecutionClaim({ db, claimId: "claim-1", status: "completed", httpStatus: 200, response: { output: "x".repeat(13000) } }), /storage limit/);
});

test("stale running or executing claims become terminal timeouts and are never reclaimed", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return { bind(...args) {
        return {
          async run() { calls.push({ sql, args }); return { meta: { changes: 1 } }; },
          async first() {
            if (sql.startsWith("SELECT i.id")) return {
              id: "claim-stale", request_hash: requestHash, status: "failed",
              response_status: 504,
              response_json: JSON.stringify({ error: "The previous execution timed out." })
            };
            throw new Error("Unexpected query");
          }
        };
      }};
    }
  };
  const result = await claimCustomerExecution({
    db, token, pepper, agentId: "agent-1", idempotencyKey: key, requestHash
  });
  assert.equal(result.status, "replay");
  assert.equal(result.httpStatus, 504);
  assert.match(result.response.error, /timed out/i);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /status='failed'/);
  assert.match(calls[0].sql, /status IN \('running','executing'\)/);
  assert.match(calls[0].sql, /updated_at <= datetime\('now','-15 minutes'\)/);
  assert.equal(calls[0].args[1], await (async () => {
    const { hashCustomerCredential } = await import("./agent-factory-customer-access.js");
    return hashCustomerCredential(token, pepper);
  })());
});
