/** Customer-controlled upgrade of a credential to a newer published immutable version. */
function parseSemver(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/);
  if (!match) return null;
  const prerelease = match[4] ? match[4].split(".") : null;
  if (prerelease && prerelease.some(part => /^0\d+$/.test(part))) return null;
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease };
}

function compareSemver(left, right) {
  const a = parseSemver(left), b = parseSemver(right);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  if (a.prerelease === null && b.prerelease === null) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    if (a.prerelease[i] === undefined) return -1;
    if (b.prerelease[i] === undefined) return 1;
    const x = a.prerelease[i], y = b.prerelease[i];
    if (x === y) continue;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) return Number(x) < Number(y) ? -1 : 1;
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

async function getActiveCustomerCredential(db, tokenHash) {
  return db.prepare(
    "SELECT c.id,c.tenant_id,c.agent_id,c.agent_version_id,c.status,c.expires_at,v.version AS current_version,v.snapshot_json AS current_snapshot_json " +
    "FROM af_customer_access_credentials c JOIN af_agent_versions v ON v.id=c.agent_version_id AND v.agent_id=c.agent_id " +
    "WHERE c.token_hash=? AND c.status='active' AND c.revoked_at IS NULL " +
    "AND (c.expires_at IS NULL OR julianday(c.expires_at)>julianday('now')) LIMIT 1"
  ).bind(tokenHash).first();
}


/** Return customer-safe change labels; never expose raw workflow, tool, or safety configuration. */
export function summarizeCustomerReleaseChanges(previousSnapshotJson, nextSnapshotJson) {
  const parse = value => {
    if (typeof value !== "string" || value.length > 1024 * 1024) return null;
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  };
  const previous = parse(previousSnapshotJson), next = parse(nextSnapshotJson);
  if (!previous || !next) return ["Change details are unavailable for this release."];
  const before = previous.agent || {}, after = next.agent || {};
  const changes = [];
  if (String(before.name || "") !== String(after.name || "")) changes.push("Agent name updated");
  if (String(before.description || "") !== String(after.description || "")) changes.push("Agent description updated");
  if (String(before.category || "") !== String(after.category || "")) changes.push("Agent category updated");
  if (String(before.target_customer || "") !== String(after.target_customer || "")) changes.push("Target audience updated");
  if (String(previous.workflow_json || "") !== String(next.workflow_json || "")) changes.push("Agent workflow updated");
  if (String(previous.tools_json || "") !== String(next.tools_json || "")) changes.push("Tool configuration updated");
  if (String(previous.safety_json || "") !== String(next.safety_json || "")) changes.push("Safety configuration updated");
  const beforeReadme = previous.package?.files?.["README.md"];
  const afterReadme = next.package?.files?.["README.md"];
  if (String(beforeReadme || "") !== String(afterReadme || "")) changes.push("Customer documentation updated");
  return changes.length ? changes : ["No customer-facing configuration changes detected."];
}


/** Verify the target is a complete supported package before offering an in-place upgrade. */
export function summarizeCustomerReleaseCompatibility(snapshotJson, agentId, version) {
  if (typeof snapshotJson !== "string" || snapshotJson.length > 1024 * 1024) return { status:"unavailable" };
  let snapshot;
  try { snapshot = JSON.parse(snapshotJson); } catch { return { status:"unavailable" }; }
  const pkg = snapshot?.package;
  const manifest = pkg?.files?.["agent.json"];
  const compatible = snapshot?.schema_version === 1 &&
    snapshot?.agent?.id === agentId && snapshot?.agent?.version === version &&
    pkg?.format === "openai-agent-factory-package" && pkg?.schema_version === 2 &&
    manifest?.agent?.id === agentId && manifest?.agent?.version === version &&
    Array.isArray(manifest?.specification?.workflow_steps) &&
    typeof pkg?.files?.["runtime.js"] === "string" && pkg.files["runtime.js"].length > 0 &&
    typeof pkg?.files?.["README.md"] === "string" && pkg.files["README.md"].length > 0;
  return { status: compatible ? "compatible" : "incompatible" };
}

/** Expose only aggregate, deterministic release-check evidence to customers. */
export function summarizeCustomerReleaseCertification(qualityReportJson) {
  if (typeof qualityReportJson !== "string" || qualityReportJson.length > 256 * 1024) {
    return { status:"unavailable" };
  }
  let report;
  try { report = JSON.parse(qualityReportJson); } catch { return { status:"unavailable" }; }
  const acceptance = report?.acceptance;
  const deliverables = acceptance?.deliverableValidation;
  const safeCount = (value,total) => Number.isSafeInteger(value) && value >= 0 && Number.isSafeInteger(total) && total > 0 && value <= total;
  if (!acceptance || !deliverables ||
      !safeCount(acceptance.passed,acceptance.total) ||
      !safeCount(deliverables.passed,deliverables.total) ||
      !Number.isSafeInteger(acceptance.failed) || acceptance.failed < 0 ||
      !Number.isSafeInteger(deliverables.failed) || deliverables.failed < 0) {
    return { status:"unavailable" };
  }
  const passed = acceptance.status === "passed" && acceptance.failed === 0 && acceptance.passed === acceptance.total &&
    deliverables.status === "passed" && deliverables.failed === 0 && deliverables.passed === deliverables.total;
  const result = {
    status: passed ? "passed" : "incomplete",
    acceptance: { passed:acceptance.passed, total:acceptance.total },
    deliverables: { passed:deliverables.passed, total:deliverables.total }
  };
  const safety = acceptance.safetyBoundaryEvaluation;
  if (safety && safeCount(safety.passed,safety.scenarios)) {
    result.safety_regression = { passed:safety.passed, scenarios:safety.scenarios, deterministic:safety.deterministic === true };
  }
  result.note = "These are bounded regression checks, not proof of factual accuracy or general security.";
  return result;
}

export async function listCustomerAgentUpdates({ db, tokenHash } = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) throw new Error("A valid credential hash is required.");
  const credential = await getActiveCustomerCredential(db, tokenHash);
  if (!credential) return null;
  const result = await db.prepare(
    "SELECT v.id AS version_id,v.version,v.created_at,v.snapshot_json,v.quality_report_json " +
    "FROM af_agent_versions v JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id AND l.status='published' " +
    "WHERE v.agent_id=?"
  ).bind(credential.agent_id).all();
  const updates = (result.results || [])
    .filter(row => compareSemver(row.version, credential.current_version) > 0)
    .sort((a,b) => compareSemver(a.version,b.version) || String(a.created_at).localeCompare(String(b.created_at)))
    .slice(0,20)
    .map(row => {
      const certification=summarizeCustomerReleaseCertification(row.quality_report_json);
      const compatibility=summarizeCustomerReleaseCompatibility(row.snapshot_json,credential.agent_id,row.version);
      return {
        version_id:row.version_id,version:row.version,published_at:row.created_at,
        changes:summarizeCustomerReleaseChanges(credential.current_snapshot_json,row.snapshot_json),
        certification,compatibility,upgrade_allowed:certification.status==="passed" && compatibility.status==="compatible"
      };
    });
  const historyResult = await db.prepare(
    "SELECT fv.version AS from_version,tv.version AS to_version,u.created_at " +
    "FROM af_customer_version_upgrades u " +
    "JOIN af_agent_versions fv ON fv.id=u.from_version_id AND fv.agent_id=u.agent_id " +
    "JOIN af_agent_versions tv ON tv.id=u.to_version_id AND tv.agent_id=u.agent_id " +
    "WHERE u.credential_id=? ORDER BY u.created_at DESC,u.id DESC LIMIT 20"
  ).bind(credential.id).all();
  const upgradeHistory = (historyResult.results || []).map(row => ({
    from_version:String(row.from_version || ""),
    to_version:String(row.to_version || ""),
    upgraded_at:String(row.created_at || "")
  }));
  return { current_version: credential.current_version, updates, upgrade_history:upgradeHistory };
}

export async function upgradeCustomerAgentVersion({ db, tokenHash, targetVersionId } = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("A database binding is required.");
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) throw new Error("A valid credential hash is required.");
  if (typeof targetVersionId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(targetVersionId)) throw new Error("A valid target version is required.");
  const current = await getActiveCustomerCredential(db, tokenHash);
  if (!current) return { status:"unauthorized" };
  const target = await db.prepare(
    "SELECT v.id,v.agent_id,v.version,v.quality_report_json,v.snapshot_json FROM af_agent_versions v " +
    "JOIN af_listings l ON l.agent_id=v.agent_id AND l.agent_version_id=v.id AND l.status='published' " +
    "WHERE v.id=? AND v.agent_id=? LIMIT 1"
  ).bind(targetVersionId,current.agent_id).first();
  if (!target || compareSemver(target.version,current.current_version) !== 1) return { status:"invalid_target" };
  if (summarizeCustomerReleaseCertification(target.quality_report_json).status !== "passed") return { status:"uncertified_target" };\n  if (summarizeCustomerReleaseCompatibility(target.snapshot_json,current.agent_id,target.version).status !== "compatible") return { status:"incompatible_target" };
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
