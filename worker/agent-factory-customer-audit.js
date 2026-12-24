export function normalizeCustomerExecutionAuditMetadata(value) {
  let metadata = value;
  if (typeof value === "string") {
    try { metadata = JSON.parse(value); }
    catch { metadata = null; }
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { execution_mode: null, artifact_sha256: null };
  }
  const mode = metadata.mode === "portable" || metadata.mode === "sandbox-code" ? metadata.mode : null;
  const digest = typeof metadata.codeSha256 === "string" && /^[a-f0-9]{64}$/i.test(metadata.codeSha256)
    ? metadata.codeSha256.toLowerCase()
    : null;
  return { execution_mode: mode, artifact_sha256: digest };
}