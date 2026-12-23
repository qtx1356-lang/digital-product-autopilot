const TOKEN_PREFIX = "af_live_";
const TOKEN_PATTERN = /^af_live_[A-Za-z0-9_-]{40,64}$/;
const encoder = new TextEncoder();

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function validateCustomerCredentialPolicy({ label, maxRuns = 1000, expiresAt = null } = {}) {
  if (typeof label !== "string" || !label.trim() || label.trim().length > 80) {
    throw new Error("Credential label must contain 1 to 80 characters.");
  }
  if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > 10000) {
    throw new Error("Credential run allowance must be an integer from 1 to 10000.");
  }
  if (expiresAt !== null && (typeof expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(expiresAt) || !Number.isFinite(Date.parse(expiresAt)))) {
    throw new Error("Credential expiry must be a valid UTC ISO timestamp or null.");
  }
  return { label: label.trim(), maxRuns, expiresAt };
}

export function isCustomerCredentialFormatValid(token) {
  return typeof token === "string" && token.length <= 80 && TOKEN_PATTERN.test(token);
}

export async function hashCustomerCredential(token, pepper) {
  if (!isCustomerCredentialFormatValid(token)) throw new Error("Invalid customer credential format.");
  if (typeof pepper !== "string" || pepper.length < 32) throw new Error("A strong credential pepper is required.");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode("agent-factory-customer:" + pepper + ":" + token));
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
}

export async function issueCustomerCredential({ db, agentId, versionId, label, maxRuns = 1000, expiresAt = null, pepper }) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof agentId !== "string" || !agentId || typeof versionId !== "string" || !versionId) throw new Error("An agent and immutable version are required.");
  const policy = validateCustomerCredentialPolicy({ label, maxRuns, expiresAt });
  if (typeof pepper !== "string" || pepper.length < 32) throw new Error("A strong credential pepper is required.");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = TOKEN_PREFIX + base64url(bytes);
  const tokenHash = await hashCustomerCredential(token, pepper);
  const id = crypto.randomUUID();
  const tenantId = crypto.randomUUID();
  const result = await db.prepare(
    "INSERT INTO af_customer_access_credentials (id,tenant_id,agent_id,agent_version_id,label,token_hash,max_runs,expires_at) " +
    "SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (" +
    "SELECT 1 FROM af_agent_versions v JOIN af_agents a ON a.id=v.agent_id " +
    "JOIN af_listings l ON l.agent_id=a.id AND l.agent_version_id=v.id " +
    "WHERE v.id=? AND v.agent_id=? AND l.status='published')"
  ).bind(id, tenantId, agentId, versionId, policy.label, tokenHash, policy.maxRuns, policy.expiresAt, versionId, agentId).run();
  if (!result.meta || result.meta.changes !== 1) throw new Error("Customer access can only be issued for a published immutable agent version.");
  return { id, tenantId, agentId, versionId, label: policy.label, maxRuns: policy.maxRuns, expiresAt: policy.expiresAt, token };
}

export async function consumeCustomerCredential({ db, token, pepper, agentId = null }) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  const tokenHash = await hashCustomerCredential(token, pepper);
  const row = await db.prepare(
    "UPDATE af_customer_access_credentials SET runs_used=runs_used+1,last_used_at=CURRENT_TIMESTAMP " +
    "WHERE token_hash=? AND (? IS NULL OR agent_id=?) AND status='active' AND revoked_at IS NULL " +
    "AND (expires_at IS NULL OR julianday(expires_at) > julianday('now')) AND runs_used < max_runs AND EXISTS (SELECT 1 FROM af_agent_versions v JOIN af_agents a ON a.id=v.agent_id JOIN af_listings l ON l.agent_id=a.id AND l.agent_version_id=v.id WHERE v.id=af_customer_access_credentials.agent_version_id AND v.agent_id=af_customer_access_credentials.agent_id AND l.status='published') " +
    "RETURNING id,tenant_id,agent_id,agent_version_id,runs_used,max_runs"
  ).bind(tokenHash, agentId, agentId).first();
  return row || null;
}

export async function revokeCustomerCredential({ db, credentialId }) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof credentialId !== "string" || !credentialId || credentialId.length > 80) throw new Error("Invalid credential identifier.");
  const row = await db.prepare(
    "UPDATE af_customer_access_credentials SET status='revoked',revoked_at=CURRENT_TIMESTAMP " +
    "WHERE id=? AND status='active' RETURNING id,status,revoked_at"
  ).bind(credentialId).first();
  return row || null;
}
