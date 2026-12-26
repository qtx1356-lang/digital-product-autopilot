/** Resolve a customer download from the immutable version pinned to their bearer credential. */
export async function buildCustomerAgentDownload({
  db, tokenHash, artifactBucket = null, readArtifact, buildAgentPackageZip
} = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) throw new Error("A valid credential hash is required.");
  if (typeof buildAgentPackageZip !== "function") throw new Error("A package archive builder is required.");

  const row = await db.prepare(
    "SELECT c.agent_id,c.agent_version_id,v.version,v.snapshot_json," +
    "a.id AS artifact_id,a.agent_id AS artifact_agent_id,a.version AS artifact_version," +
    "a.artifact_type,a.object_key,a.size_bytes,a.sha256,a.etag " +
    "FROM af_customer_access_credentials c " +
    "JOIN af_agent_versions v ON v.id=c.agent_version_id AND v.agent_id=c.agent_id " +
    "JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id AND l.status='published' " +
    "LEFT JOIN af_agent_artifacts a ON a.agent_version_id=v.id AND a.artifact_type='package_zip' " +
    "WHERE c.token_hash=? AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) LIMIT 1"
  ).bind(tokenHash).first();

  if (!row) return null;
  let bytes;
  let etag = "";
  let storage = "verified_snapshot_fallback";

  if (row.artifact_id && artifactBucket && typeof readArtifact === "function") {
    const artifact = await readArtifact(artifactBucket, {
      agent_id: row.artifact_agent_id,
      version: row.artifact_version,
      artifact_type: row.artifact_type,
      object_key: row.object_key,
      size_bytes: row.size_bytes,
      sha256: row.sha256,
      etag: row.etag
    });
    bytes = artifact.bytes;
    etag = artifact.etag || "";
    storage = "r2_verified";
  } else {
    let snapshot;
    try { snapshot = JSON.parse(row.snapshot_json || "{}"); }
    catch { throw new Error("The published agent version snapshot is invalid."); }
    if (!snapshot.package || typeof snapshot.package !== "object") throw new Error("The published agent package is unavailable.");
    bytes = await buildAgentPackageZip(snapshot.package);
  }

  if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
    throw new Error("The published agent package archive is invalid.");
  }
  const archive = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!archive.byteLength || archive.byteLength > 8 * 1024 * 1024) throw new Error("The published agent package archive exceeds the allowed size.");
  return { agentId: row.agent_id, version: row.version, bytes: archive, etag, storage };
}
