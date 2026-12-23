import test from "node:test";
import assert from "node:assert/strict";
import {
  validateCustomerCredentialPolicy, isCustomerCredentialFormatValid,
  hashCustomerCredential, issueCustomerCredential, consumeCustomerCredential,
  revokeCustomerCredential
} from "./agent-factory-customer-access.js";

const pepper = "test-only-pepper-with-at-least-thirty-two-characters";
function fakeDb({ changes = 1, row = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...args) { calls.push({ sql, args }); return {
        async run() { return { meta: { changes } }; },
        async first() { return row; }
      }; } }
    }
  };
}

test("credential policies reject unsafe labels, quotas and invalid expiry", () => {
  assert.throws(() => validateCustomerCredentialPolicy({ label: "" }), /label/);
  assert.throws(() => validateCustomerCredentialPolicy({ label: "x", maxRuns: 0 }), /allowance/);
  assert.throws(() => validateCustomerCredentialPolicy({ label: "x", maxRuns: 10001 }), /allowance/);
  assert.throws(() => validateCustomerCredentialPolicy({ label: "x", expiresAt: "tomorrow" }), /expiry/);
  assert.deepEqual(validateCustomerCredentialPolicy({ label: "  Acme  ", maxRuns: 25 }), { label: "Acme", maxRuns: 25, expiresAt: null });
  assert.equal(validateCustomerCredentialPolicy({ label: "Acme", expiresAt: "2026-12-24T12:00:00Z" }).expiresAt, "2026-12-24T12:00:00Z");
});

test("customer tokens are high entropy, format checked and stored as peppered hashes", async () => {
  const token = "af_live_" + "A".repeat(43);
  assert.equal(isCustomerCredentialFormatValid(token), true);
  assert.equal(isCustomerCredentialFormatValid("af_live_short"), false);
  const hash = await hashCustomerCredential(token, pepper);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, token);
  assert.notEqual(hash, await hashCustomerCredential(token, pepper + "-different"));
  await assert.rejects(() => hashCustomerCredential(token, "short"), /pepper/);
});

test("issuance only succeeds when the database confirms a published pinned version", async () => {
  const db = fakeDb();
  const issued = await issueCustomerCredential({ db, agentId: "agent-1", versionId: "version-1", label: "Acme", maxRuns: 12, pepper });
  assert.equal(isCustomerCredentialFormatValid(issued.token), true);
  assert.equal(issued.agentId, "agent-1");
  assert.equal(issued.versionId, "version-1");
  assert.equal(db.calls.length, 1);
  assert.ok(db.calls[0].sql.includes("l.agent_version_id=v.id"));
  assert.ok(db.calls[0].sql.includes("l.status='published'"));
  assert.ok(!db.calls[0].sql.includes("a.status='published'"));
  assert.equal(db.calls[0].args[5].length, 64);
  assert.notEqual(db.calls[0].args[5], issued.token);
  await assert.rejects(() => issueCustomerCredential({ db: fakeDb({ changes: 0 }), agentId: "agent-1", versionId: "draft-version", label: "Acme", pepper }), /published immutable/);
});

test("consumption atomically increments only active, unexpired credentials below quota using UTC-safe time comparison", async () => {
  const row = { id: "credential-1", tenant_id: "tenant-1", agent_id: "agent-1", agent_version_id: "version-1", runs_used: 1, max_runs: 10 };
  const db = fakeDb({ row });
  const result = await consumeCustomerCredential({ db, token: "af_live_" + "B".repeat(43), pepper, agentId: "agent-1" });
  assert.equal(result.tenant_id, "tenant-1");
  assert.ok(db.calls[0].sql.includes("runs_used=runs_used+1"));
  assert.ok(db.calls[0].sql.includes("agent_id"));
  assert.deepEqual(db.calls[0].args.slice(1,3), ["agent-1","agent-1"]);
  assert.ok(db.calls[0].sql.includes("status='active'"));
  assert.ok(db.calls[0].sql.includes("runs_used < max_runs"));
  assert.ok(db.calls[0].sql.includes("l.status='published'"));
  assert.ok(db.calls[0].sql.includes("julianday(expires_at) > julianday('now')"));
  assert.ok(db.calls[0].sql.includes("v.agent_id=af_customer_access_credentials.agent_id"));
  assert.ok(db.calls[0].sql.includes("v.id=af_customer_access_credentials.agent_version_id"));
  assert.ok(!db.calls[0].sql.includes("expires_at > CURRENT_TIMESTAMP"));
  assert.equal(await consumeCustomerCredential({ db: fakeDb(), token: "af_live_" + "C".repeat(43), pepper }), null);
});

test("revocation is idempotent and only changes active credentials", async () => {
  const db = fakeDb({ row: { id: "credential-1", status: "revoked" } });
  assert.equal((await revokeCustomerCredential({ db, credentialId: "credential-1" })).status, "revoked");
  assert.ok(db.calls[0].sql.includes("WHERE id=? AND status='active'"));
  assert.equal(await revokeCustomerCredential({ db: fakeDb(), credentialId: "missing" }), null);
  await assert.rejects(() => revokeCustomerCredential({ db, credentialId: "" }), /identifier/);
});
