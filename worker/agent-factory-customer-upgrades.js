/** Customer-controlled upgrade of a credential to a newer published immutable version. */
export async function listCustomerAgentUpdates({ db, tokenHash } = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) throw new Error("A valid credential hash is required.");
  const credential = await db.prepare(
    "SELECT c.id,c.tenant_id,c.agent_id,c.agent_version_id,c.status,c.expires_at,v.version AS current_version " +
    "FROM af_customer_access_credentials c JOIN af_agent_versions v ON v.id=c.agent_version_id AND v.agent_id=c.agent_id " +
    "WHERE c.token_hash=? AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) LIMIT 1"
  ).bind(tokenHash).first();
  if (!credential) return null;
  const updates = await db.prepare(
    "SELECT v.id AS version_id,v.version,v.created_at " +
    "FROM af_agent_versions v JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id AND l.status='published' " +
    "WHERE v.agent_id=? AND julianday(v.created_at)>julianday((SELECT created_at FROM af_agent_versions WHERE id=? AND agent_id=?)) " +
    "ORDER BY julianday(v.created_at) ASC,v.id ASC LIMIT 20"
  ).bind(credential.agent_id,credential.agent_version_id,credential.agent_id).all();
  return { current_version: credential.current_version, updates: (updates.results||[]).map(row=>({
    version_id: row.version_id, version: row.version, published_at: row.created_at
  })) };
}

export async function upgradeCustomerAgentVersion({ db, tokenHash, targetVersionId } = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) throw new Error("A valid credential hash is required.");
  if (typeof targetVersionId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(targetVersionId)) throw new Error("A valid target version is required.");
  const current = await db.prepare(
    "SELECT c.id,c.tenant_id,c.agent_id,c.agent_version_id,c.status,c.expires_at,v.version AS current_version " +
    "FROM af_customer_access_credentials c JOIN af_agent_versions v ON v.id=c.agent_version_id AND v.agent_id=c.agent_id " +
    "WHERE c.token_hash=? AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) LIMIT 1"
  ).bind(tokenHash).first();
  if (!current) return { status:"unauthorized" };
  const target = await db.prepare(
    "SELECT v.id,v.agent_id,v.version,v.created_at FROM af_agent_versions v " +
    "JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id AND l.status='published' " +
    "WHERE v.id=? AND v.agent_id=? AND julianday(v.created_at)>julianday((SELECT created_at FROM af_agent_versions WHERE id=? AND agent_id=?)) LIMIT 1"
  ).bind(targetVersionId,current.agent_id,current.agent_version_id,current.agent_id).first();
  if (!target) return { status:"invalid_target" };
  if (typeof db.batch !== "function") throw new Error("Atomic database batch support is required.");
  const update = db.prepare(
    "UPDATE af_customer_access_credentials SET agent_version_id=? " +
    "WHERE id=? AND token_hash=? AND agent_id=? AND agent_version_id=? AND status='active' AND revoked_at IS NULL " +
    "AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))"
  ).bind(target.id,current.id,tokenHash,current.agent_id,current.agent_version_id);
  const audit = db.prepare(
    "INSERT INTO af_customer_version_upgrades (id,credential_id,tenant_id,agent_id,from_version_id,to_version_id) " +
    "SELECT ?,?,?,?,?,? WHERE changes()=1 AND EXISTS (SELECT 1 FROM af_customer_access_credentials WHERE id=? AND token_hash=? AND agent_version_id=?)"
  ).bind(crypto.randomUUID(),current.id,current.tenant_id,current.agent_id,current.agent_version_id,target.id,current.id,tokenHash,target.id);
  const results = await db.batch([update,audit]);
  const changes = Number(results?.[0]?.meta?.changes||0);
  if (changes !== 1) return { status:"conflict" };
  return { status:"upgraded", from_version:current.current_version, version:target.version, version_id:target.id };
}
