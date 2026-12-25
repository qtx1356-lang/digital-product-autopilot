import { hashCustomerCredential } from "./agent-factory-customer-access.js";

const encoder = new TextEncoder();
const KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

export function validateCustomerIdempotencyKey(value) {
  if (typeof value !== "string" || !KEY_PATTERN.test(value)) {
    const error = new Error("Idempotency-Key must contain 16 to 128 letters, numbers, dots, underscores, colons or hyphens.");
    error.status = 400;
    throw error;
  }
  return value;
}

export async function hashCustomerRequest(input) {
  if (typeof input !== "string") throw new Error("Customer request input must be text.");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
}

function classifyExisting(row, requestHash) {
  if (!row) return null;
  if (row.request_hash !== requestHash) return { status: "conflict" };
  if (row.status === "running" || row.status === "executing") return { status: "in_progress" };
  let response = null;
  try { response = row.response_json ? JSON.parse(row.response_json) : null; } catch {}
  return {
    status: "replay",
    httpStatus: Number(row.response_status) || (row.status === "completed" ? 200 : 502),
    response
  };
}

const STALE_CLAIM_MINUTES = 15;
const STALE_CLAIM_RESPONSE = JSON.stringify({
  error: "The previous execution did not finish within the recovery window. Its result is closed to prevent duplicate execution; submit a new request with a new Idempotency-Key."
});

async function recoverStaleCustomerExecution(db, tokenHash, agentId, key) {
  // Do not reclaim and rerun: the previous Worker may have reached the model provider.
  // Close the old claim as a terminal timeout so a retry cannot duplicate execution.
  await db.prepare(
    "UPDATE af_customer_execution_idempotency SET status='failed',response_status=504,response_json=?,updated_at=CURRENT_TIMESTAMP " +
    "WHERE id IN (SELECT i.id FROM af_customer_execution_idempotency i " +
    "JOIN af_customer_access_credentials c ON c.id=i.credential_id " +
    "WHERE c.token_hash=? AND c.agent_id=? AND i.idempotency_key=? " +
    "AND i.status IN ('running','executing') " +
    "AND i.updated_at <= datetime('now','-" + STALE_CLAIM_MINUTES + " minutes'))"
  ).bind(STALE_CLAIM_RESPONSE, tokenHash, agentId, key).run();
}

async function findExisting(db, tokenHash, agentId, key, requestHash) {
  await recoverStaleCustomerExecution(db, tokenHash, agentId, key);
  const row = await db.prepare(
    "SELECT i.id,i.request_hash,i.status,i.response_status,i.response_json " +
    "FROM af_customer_execution_idempotency i " +
    "JOIN af_customer_access_credentials c ON c.id=i.credential_id " +
    "WHERE c.token_hash=? AND c.agent_id=? AND i.idempotency_key=? " +
    "AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) " +
    "AND EXISTS (SELECT 1 FROM af_agent_versions v JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id " +
    "WHERE v.id=c.agent_version_id AND v.agent_id=c.agent_id AND l.status='published') LIMIT 1"
  ).bind(tokenHash, agentId, key).first();
  return classifyExisting(row, requestHash);
}

/**
 * Claims one customer request key before quota is consumed. A unique
 * (credential_id, idempotency_key) constraint serializes duplicate submissions.
 */
export async function claimCustomerExecution({ db, token, pepper, agentId, idempotencyKey, requestHash }) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  const key = validateCustomerIdempotencyKey(idempotencyKey);
  if (typeof requestHash !== "string" || !/^[a-f0-9]{64}$/.test(requestHash)) throw new Error("A SHA-256 request hash is required.");
  if (typeof agentId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(agentId)) throw new Error("Invalid agent identifier.");
  const tokenHash = await hashCustomerCredential(token, pepper);

  const existing = await findExisting(db, tokenHash, agentId, key, requestHash);
  if (existing) return existing;

  const claimId = crypto.randomUUID();
  const inserted = await db.prepare(
    "INSERT INTO af_customer_execution_idempotency (id,credential_id,idempotency_key,request_hash,status) " +
    "SELECT ?,c.id,?,?,'running' FROM af_customer_access_credentials c " +
    "WHERE c.token_hash=? AND c.agent_id=? AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) " +
    "AND c.runs_used<c.max_runs " +
    "AND EXISTS (SELECT 1 FROM af_agent_versions v JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id " +
    "WHERE v.id=c.agent_version_id AND v.agent_id=c.agent_id AND l.status='published') " +
    "ON CONFLICT(credential_id,idempotency_key) DO NOTHING RETURNING id,credential_id"
  ).bind(claimId, key, requestHash, tokenHash, agentId).first();

  if (inserted) return { status: "claimed", id: inserted.id, credentialId: inserted.credential_id };

  // A concurrent request may have won the unique-key insert after our first lookup.
  const raced = await findExisting(db, tokenHash, agentId, key, requestHash);
  return raced || { status: "invalid" };
}

export async function consumeClaimedCustomerCredential({ db, claim }) {
  if (!db || typeof db.prepare !== "function" || !claim?.id || !claim?.credentialId) throw new Error("A valid customer execution claim is required.");
  const reserved = await db.prepare(
    "UPDATE af_customer_execution_idempotency SET status='executing',updated_at=CURRENT_TIMESTAMP " +
    "WHERE id=? AND credential_id=? AND status='running' RETURNING id,credential_id"
  ).bind(claim.id, claim.credentialId).first();
  if (!reserved) return null;
  const consumed = await db.prepare(
    "UPDATE af_customer_access_credentials SET runs_used=runs_used+1,last_used_at=CURRENT_TIMESTAMP," +
    "rate_window_count=CASE WHEN rate_window_started_at IS NULL OR rate_window_started_at<=datetime('now','-1 minute') THEN 1 ELSE rate_window_count+1 END," +
    "rate_window_started_at=CASE WHEN rate_window_started_at IS NULL OR rate_window_started_at<=datetime('now','-1 minute') THEN CURRENT_TIMESTAMP ELSE rate_window_started_at END " +
    "WHERE id=? AND status='active' AND revoked_at IS NULL " +
    "AND (expires_at IS NULL OR julianday(expires_at)>julianday('now')) " +
    "AND runs_used<max_runs " +
    "AND (rate_window_started_at IS NULL OR rate_window_started_at<=datetime('now','-1 minute') OR rate_window_count<10) " +
    "AND EXISTS (SELECT 1 FROM af_agent_versions v JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id " +
    "WHERE v.id=af_customer_access_credentials.agent_version_id AND v.agent_id=af_customer_access_credentials.agent_id AND l.status='published') " +
    "AND EXISTS (SELECT 1 FROM af_customer_execution_idempotency i WHERE i.id=? AND i.credential_id=af_customer_access_credentials.id AND i.status='executing') " +
    "RETURNING id,tenant_id,agent_id,agent_version_id,runs_used,max_runs"
  ).bind(claim.credentialId, claim.id).first();
  if (consumed) return consumed;
  const rate = await db.prepare(
    "SELECT CASE WHEN status='active' AND revoked_at IS NULL " +
    "AND (expires_at IS NULL OR julianday(expires_at)>julianday('now')) " +
    "AND rate_window_started_at>datetime('now','-1 minute') AND rate_window_count>=10 " +
    "THEN 1 ELSE 0 END AS rate_limited FROM af_customer_access_credentials WHERE id=?"
  ).bind(claim.credentialId).first();
  return Number(rate?.rate_limited) === 1 ? { status: "rate_limited" } : null;
}

export async function finishCustomerExecutionClaim({ db, claimId, status, httpStatus, response }) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof claimId !== "string" || !claimId) throw new Error("A claim identifier is required.");
  if (!["completed", "failed"].includes(status)) throw new Error("Invalid customer execution result status.");
  if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus > 599) throw new Error("Invalid customer execution HTTP status.");
  const responseJson = JSON.stringify(response ?? {});
  if (responseJson.length > 12000) throw new Error("Idempotent response exceeds the storage limit.");
  const result = await db.prepare(
    "UPDATE af_customer_execution_idempotency SET status=?,response_status=?,response_json=?,updated_at=CURRENT_TIMESTAMP " +
    "WHERE id=? AND status IN ('running','executing') RETURNING id,status"
  ).bind(status, httpStatus, responseJson, claimId).first();
  return result || null;
}
