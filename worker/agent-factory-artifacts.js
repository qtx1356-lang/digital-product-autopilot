import { buildDeterministicAgentCode, assertDeterministicAgentCode } from "./agent-factory-codegen.js";
import { buildAgentPackageZip } from "./agent-factory-package.js";

const ARTIFACT_TYPES = Object.freeze({
  package_json: { extension: "json", contentType: "application/json; charset=utf-8" },
  package_zip: { extension: "zip", contentType: "application/zip" },
  agent_code: { extension: "js", contentType: "application/javascript; charset=utf-8" }
});
export const MAX_AGENT_ARTIFACT_BYTES = 8 * 1024 * 1024;

function validIdentifier(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
}
function validVersion(value) {
  return typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);
}
function toBytes(value) {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new Error("Artifact content must be UTF-8 text or bytes.");
}
async function sha256Hex(bytes, cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.subtle?.digest) throw new Error("Web Crypto SHA-256 is unavailable.");
  const digest = await cryptoApi.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildAgentArtifactDescriptor({ agentId, version, artifactType, content, cryptoApi = globalThis.crypto, idFactory = () => cryptoApi.randomUUID() } = {}) {
  if (!validIdentifier(agentId) || !validVersion(version)) throw new Error("A valid agent ID and semantic version are required.");
  const type = ARTIFACT_TYPES[artifactType];
  if (!type) throw new Error("Unsupported agent artifact type.");
  const bytes = toBytes(content);
  if (!bytes.byteLength || bytes.byteLength > MAX_AGENT_ARTIFACT_BYTES) throw new Error("Agent artifact must be between 1 byte and 8 MiB.");
  if (artifactType === "agent_code" && typeof content !== "string") throw new Error("Agent code artifact must be UTF-8 source text.");
  if (artifactType === "agent_code" && (content.length < 1 || content.length > 16384)) throw new Error("Agent code artifact must contain 1–16,384 characters.");
  if (artifactType === "package_json") {
    try { JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new Error("Package JSON artifact must contain valid UTF-8 JSON."); }
  }
  const sha256 = await sha256Hex(bytes, cryptoApi);
  return {
    id: idFactory(),
    agent_id: agentId,
    version,
    artifact_type: artifactType,
    object_key: "agent-factory/" + agentId + "/versions/" + version + "/" + artifactType + "/" + sha256 + "." + type.extension,
    content_type: type.contentType,
    size_bytes: bytes.byteLength,
    sha256,
    bytes
  };
}

export async function storeAgentArtifact(bucket, descriptor) {
  if (!bucket || typeof bucket.put !== "function") throw new Error("Agent artifact R2 binding is unavailable.");
  if (!descriptor || !validIdentifier(descriptor.agent_id) || !validVersion(descriptor.version) || !ARTIFACT_TYPES[descriptor.artifact_type]) {
    throw new Error("Agent artifact descriptor is invalid.");
  }
  const bytes = toBytes(descriptor.bytes);
  if (bytes.byteLength !== descriptor.size_bytes || bytes.byteLength > MAX_AGENT_ARTIFACT_BYTES) throw new Error("Agent artifact size does not match its descriptor.");
  const digest = await sha256Hex(bytes);
  if (digest !== descriptor.sha256) throw new Error("Agent artifact checksum does not match its descriptor.");
  const stored = await bucket.put(descriptor.object_key, bytes, {
    httpMetadata: { contentType: descriptor.content_type, cacheControl: "private, no-store" },
    customMetadata: {
      agent_id: descriptor.agent_id,
      version: descriptor.version,
      artifact_type: descriptor.artifact_type,
      sha256: descriptor.sha256,
      schema_version: "1"
    }
  });
  if (!stored) throw new Error("R2 did not confirm the artifact write.");
  return { ...descriptor, bytes: undefined, etag: String(stored.httpEtag || stored.etag || "") };
}

export async function readAgentArtifact(bucket, row, { cryptoApi = globalThis.crypto } = {}) {
  if (!bucket || typeof bucket.get !== "function") throw new Error("Agent artifact R2 binding is unavailable.");
  if (!row || !validIdentifier(row.agent_id) || !validVersion(row.version) || !ARTIFACT_TYPES[row.artifact_type] ||
      typeof row.object_key !== "string" || !row.object_key.startsWith("agent-factory/" + row.agent_id + "/versions/" + row.version + "/") ||
      !/^[a-f0-9]{64}$/.test(String(row.sha256 || "")) ||
      !Number.isSafeInteger(Number(row.size_bytes)) || Number(row.size_bytes) < 1 || Number(row.size_bytes) > MAX_AGENT_ARTIFACT_BYTES) {
    throw new Error("Stored agent artifact metadata is invalid.");
  }
  const object = await bucket.get(row.object_key);
  if (!object || typeof object.arrayBuffer !== "function") throw new Error("Stored agent artifact object is missing.");
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.byteLength !== Number(row.size_bytes)) throw new Error("Stored agent artifact size verification failed.");
  const metadata = object.customMetadata || {};
  if (metadata.agent_id !== row.agent_id || metadata.version !== row.version ||
      metadata.artifact_type !== row.artifact_type || metadata.sha256 !== row.sha256) {
    throw new Error("Stored agent artifact ownership metadata verification failed.");
  }
  if (await sha256Hex(bytes, cryptoApi) !== row.sha256) throw new Error("Stored agent artifact checksum verification failed.");
  return { bytes, contentType: ARTIFACT_TYPES[row.artifact_type].contentType, etag: String(object.httpEtag || object.etag || "") };
}

export async function prepareAgentReleaseArtifacts({ agentId, version, packageData, packageZip, agentCode, cryptoApi = globalThis.crypto, idFactory } = {}) {
  const id = typeof idFactory === "function" ? idFactory : () => cryptoApi.randomUUID();
  let artifactPackage = packageData;
  if (packageData?.files?.["agent.json"]) {
    if (packageData.files["agent.json"]?.agent?.id !== agentId) throw new Error("Agent artifact identity does not match its reviewed package.");
    artifactPackage = {
      ...packageData,
      files: {
        ...packageData.files,
        "agent.json": {
          ...packageData.files["agent.json"],
          agent: { ...packageData.files["agent.json"].agent, version }
        }
      }
    };
  }
  const artifactZip = artifactPackage !== packageData ? buildAgentPackageZip(artifactPackage) : packageZip;
  const json = JSON.stringify(artifactPackage);
  const [jsonDescriptor, zipDescriptor] = await Promise.all([
    buildAgentArtifactDescriptor({ agentId, version, artifactType: "package_json", content: json, cryptoApi, idFactory: id }),
    buildAgentArtifactDescriptor({ agentId, version, artifactType: "package_zip", content: artifactZip, cryptoApi, idFactory: id })
  ]);
  const descriptors = [jsonDescriptor, zipDescriptor];
  let compiledCode;
  if (artifactPackage?.files?.["agent.json"]) {
    compiledCode = buildDeterministicAgentCode(artifactPackage, { version });
    if (agentCode !== undefined && agentCode !== null) assertDeterministicAgentCode(agentCode, artifactPackage, { version });
  } else if (agentCode !== undefined && agentCode !== null) {
    throw new Error("Executable source must be compiled from the reviewed package manifest.");
  }
  if (compiledCode !== undefined) {
    descriptors.push(await buildAgentArtifactDescriptor({ agentId, version, artifactType: "agent_code", content: compiledCode, cryptoApi, idFactory: id }));
  }
  return descriptors;
}

/**
 * Build a content-addressed provenance record for a reviewed agent release.
 * This is an auditable application manifest, not a signed SLSA attestation.
 */
export async function buildAgentReleaseProvenance({
  agentId, version, specificationFingerprint, certificationReport,
  artifacts, builderVersionId = null, sourceRevision = null,
  generatedAt = new Date().toISOString(), cryptoApi = globalThis.crypto
} = {}) {
  if (!validIdentifier(agentId) || !validVersion(version)) throw new Error("Release provenance requires a valid agent ID and semantic version.");
  if (typeof specificationFingerprint !== "string" || !/^[a-f0-9]{64}$/i.test(specificationFingerprint)) {
    throw new Error("Release provenance requires the SHA-256 specification fingerprint.");
  }
  if (!certificationReport || certificationReport.status !== "passed" ||
      Number(certificationReport.passed) !== 3 || Number(certificationReport.failed) !== 0 ||
      Number(certificationReport.total) !== 3 ||
      certificationReport.deliverableValidation?.status !== "passed" ||
      Number(certificationReport.deliverableValidation?.passed) !== 3 ||
      Number(certificationReport.deliverableValidation?.failed) !== 0 ||
      Number(certificationReport.deliverableValidation?.total) !== 3 ||
      certificationReport.specificationFingerprint !== specificationFingerprint) {
    throw new Error("Release provenance requires current passing certification and deliverable evidence.");
  }
  if (!Array.isArray(artifacts) || !artifacts.some(item => item?.artifact_type === "package_json") ||
      !artifacts.some(item => item?.artifact_type === "package_zip")) {
    throw new Error("Release provenance requires package JSON and ZIP artifact descriptors.");
  }
  const seen = new Set();
  const subjects = artifacts.map(item => {
    if (!item || item.agent_id !== agentId || item.version !== version ||
        !ARTIFACT_TYPES[item.artifact_type] || item.content_type !== ARTIFACT_TYPES[item.artifact_type].contentType || !/^[a-f0-9]{64}$/.test(String(item.sha256 || "")) ||
        !Number.isSafeInteger(Number(item.size_bytes)) || Number(item.size_bytes) < 1 ||
        Number(item.size_bytes) > MAX_AGENT_ARTIFACT_BYTES || seen.has(item.artifact_type)) {
      throw new Error("Release provenance contains invalid or duplicate artifact metadata.");
    }
    seen.add(item.artifact_type);
    return {
      name: item.artifact_type,
      digest: { sha256: item.sha256 },
      size_bytes: Number(item.size_bytes),
      content_type: item.content_type
    };
  }).sort((a,b) => a.name.localeCompare(b.name));
  const certificationJson = JSON.stringify(certificationReport);
  const body = {
    schema_version: 1,
    predicate_type: "https://businessfix.ai/agent-factory/provenance/v1",
    builder: {
      id: "cloudflare-worker:businessfix-agent-factory-release",
      version_id: typeof builderVersionId === "string" && builderVersionId.length <= 200 ? builderVersionId : null
    },
    source: {
      agent_id: agentId,
      version,
      specification_fingerprint: specificationFingerprint,
      source_revision: typeof sourceRevision === "string" && /^[a-f0-9]{7,64}$/i.test(sourceRevision) ? sourceRevision : null
    },
    materials: [{
      name: "acceptance-certification-report",
      digest: { sha256: await sha256Hex(new TextEncoder().encode(certificationJson), cryptoApi) }
    }],
    subjects,
    certification: {
      status: "passed",
      acceptance_tests_passed: 3,
      deliverable_checks_passed: 3,
      specification_fingerprint: specificationFingerprint
    },
    generated_at: generatedAt
  };
  if (typeof generatedAt !== "string" || !Number.isFinite(Date.parse(generatedAt))) {
    throw new Error("Release provenance timestamp must be a valid ISO date.");
  }
  return {
    ...body,
    provenance_sha256: await sha256Hex(new TextEncoder().encode(JSON.stringify(body)), cryptoApi)
  };
}

export async function verifyAgentReleaseProvenance(provenance, {
  agentId, version, specificationFingerprint, artifacts,
  cryptoApi = globalThis.crypto
} = {}) {
  if (!provenance || typeof provenance !== "object" || Array.isArray(provenance) ||
      provenance.schema_version !== 1 ||
      provenance.predicate_type !== "https://businessfix.ai/agent-factory/provenance/v1" ||
      !/^[a-f0-9]{64}$/.test(String(provenance.provenance_sha256 || "")) ||
      !Array.isArray(provenance.subjects)) {
    return { valid:false, status:"invalid_manifest", verified_subjects:0 };
  }
  const { provenance_sha256, ...body } = provenance;
  const actualDigest = await sha256Hex(new TextEncoder().encode(JSON.stringify(body)), cryptoApi);
  if (actualDigest !== provenance_sha256) return { valid:false, status:"manifest_digest_mismatch", verified_subjects:0 };
  if ((agentId && provenance.source?.agent_id !== agentId) ||
      (version && provenance.source?.version !== version) ||
      (specificationFingerprint && provenance.source?.specification_fingerprint !== specificationFingerprint)) {
    return { valid:false, status:"release_identity_mismatch", verified_subjects:0 };
  }
  const names = new Set();
  for (const subject of provenance.subjects) {
    if (!subject || !ARTIFACT_TYPES[subject.name] ||
        !/^[a-f0-9]{64}$/.test(String(subject.digest?.sha256 || "")) ||
        !Number.isSafeInteger(Number(subject.size_bytes)) || Number(subject.size_bytes) < 1 ||
        Number(subject.size_bytes) > MAX_AGENT_ARTIFACT_BYTES || names.has(subject.name) ||
        subject.content_type !== ARTIFACT_TYPES[subject.name].contentType) {
      return { valid:false, status:"invalid_subject", verified_subjects:0 };
    }
    names.add(subject.name);
  }
  if (!names.has("package_json") || !names.has("package_zip")) {
    return { valid:false, status:"required_subject_missing", verified_subjects:0 };
  }
  if (artifacts !== undefined) {
    if (!Array.isArray(artifacts)) return { valid:false, status:"artifact_metadata_invalid", verified_subjects:0 };
    const expected = new Map(provenance.subjects.map(item => [item.name,item]));
    if (artifacts.length !== expected.size) return { valid:false, status:"artifact_metadata_mismatch", verified_subjects:0 };
    for (const artifact of artifacts) {
      const subject = expected.get(artifact?.artifact_type);
      if (!subject || artifact.agent_id !== provenance.source.agent_id ||
          artifact.version !== provenance.source.version ||
          artifact.sha256 !== subject.digest.sha256 ||
          Number(artifact.size_bytes) !== Number(subject.size_bytes) ||
          artifact.content_type !== subject.content_type) {
        return { valid:false, status:"artifact_metadata_mismatch", verified_subjects:0 };
      }
    }
  }
  return { valid:true, status:"manifest_verified", verified_subjects:provenance.subjects.length, provenance_sha256 };
}
