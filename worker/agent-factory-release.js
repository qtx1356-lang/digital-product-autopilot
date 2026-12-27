export function nextAgentVersion(current) {
  const match = String(current || "0.1.0").match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  if (!match) throw new Error("Agent version must use semantic versioning (major.minor.patch).");
  return match[1] + "." + (Number(match[2]) + 1) + ".0";
}

export function createAgentVersionSnapshot(agent, testResult, packageData, id = crypto.randomUUID()) {
  if (!agent || agent.status !== "ready_for_review") throw new Error("Only agents that passed the specification review can be versioned.");
  if (!testResult || Number(testResult.passed) < 1 || Number(testResult.failed) !== 0 || testResult.certification_status !== "passed" || Number(testResult.certification_passed) !== 3 || Number(testResult.certification_failed) !== 0) {
    throw new Error("A passing specification review and all three acceptance tests are required before creating a release version.");
  }
  if (!packageData || packageData.format !== "openai-agent-factory-package" || packageData.schema_version !== 2 ||
      !packageData.files || typeof packageData.files !== "object" || Array.isArray(packageData.files) ||
      !packageData.files["agent.json"] || typeof packageData.files["agent.json"] !== "object" ||
      typeof packageData.files["runtime.js"] !== "string" || !packageData.files["runtime.js"] ||
      typeof packageData.files["README.md"] !== "string" || !packageData.files["README.md"] ||
      packageData.files["agent.json"].agent?.id !== agent.id) {
    throw new Error("A valid reviewed package matching this agent is required.");
  }
  let certificationReport = {};
  try { certificationReport = JSON.parse(String(testResult.certification_report_json || "{}")); } catch {}
  const deliverableValidation = certificationReport.deliverableValidation || {};
  if (certificationReport.status !== "passed" || Number(certificationReport.passed) !== 3 || Number(certificationReport.failed) !== 0 || Number(certificationReport.total) !== 3 ||
      deliverableValidation.status !== "passed" || Number(deliverableValidation.passed) !== 3 || Number(deliverableValidation.failed) !== 0 || Number(deliverableValidation.total) !== 3 ||
      !certificationReport.specificationFingerprint || certificationReport.specificationFingerprint !== testResult.current_specification_fingerprint) {
    throw new Error("A complete passing acceptance certification report with three passing deliverable validations is required before creating a release version.");
  }
  const version = nextAgentVersion(agent.version);
  const releasePackage = {
    ...packageData,
    files: {
      ...packageData.files,
      "agent.json": {
        ...packageData.files["agent.json"],
        agent: { ...packageData.files["agent.json"].agent, version }
      }
    }
  };
  const snapshot = {
    schema_version: 1,
    agent: {
      id: String(agent.id), name: String(agent.name), slug: String(agent.slug),
      category: String(agent.category), description: String(agent.description),
      target_customer: String(agent.target_customer), version
    },
    workflow_json: String(agent.workflow_json || "{}"),
    tools_json: String(agent.tools_json || "[]"),
    safety_json: String(agent.safety_json || "{}"),
    package: releasePackage
  };
  return { id, agent_id: agent.id, version, snapshot_json: JSON.stringify(snapshot), quality_report_json: JSON.stringify({ specification: (() => { try { return JSON.parse(String(testResult.report_json || "{}")); } catch { return {}; } })(), acceptance: certificationReport }) };
}

export function assertAgentListingCanPublish({ agent, version, latestVersion, listing, currentSpecificationFingerprint }) {
  if (!agent || agent.status !== "ready_for_review") throw new Error("Agent must pass its specification review before publication.");
  if (!version || version.agent_id !== agent.id) throw new Error("Create a reviewed immutable agent version before publication.");
  if (!latestVersion || latestVersion.agent_id !== agent.id || version.id !== latestVersion.id || version.version !== latestVersion.version || agent.version !== latestVersion.version) {
    throw new Error("Listing must point to the latest immutable agent version. Prepare a fresh release candidate before publication.");
  }
  if (!listing || listing.agent_id !== agent.id) throw new Error("Listing does not belong to this agent.");
  if (listing.status === "published") throw new Error("Listing is already published.");
  if (!String(listing.title || "").trim() || !String(listing.summary || "").trim()) throw new Error("Listing title and summary are required.");
  const oneTime = Number(listing.one_time_price_minor);
  const monthly = Number(listing.monthly_price_minor);
  if (!Number.isSafeInteger(oneTime) || oneTime < 0 || !Number.isSafeInteger(monthly) || monthly < 0 || (oneTime === 0 && monthly === 0)) {
    throw new Error("Set at least one valid non-zero price before publishing this sales listing.");
  }
  let quality = {};
  try { quality = JSON.parse(String(version.quality_report_json || "{}")); } catch {}
  const certifiedFingerprint = quality.acceptance?.specificationFingerprint;
  if (!currentSpecificationFingerprint || !certifiedFingerprint || certifiedFingerprint !== currentSpecificationFingerprint) {
    throw new Error("The release certification is stale or incomplete. Rebuild and certify the current specification before publication.");
  }
  return true;
}


export function createAgentFactoryReleaseCandidate({
  agent, specificationTest, certificationTest, packageData, currentSpecificationFingerprint, id
}) {
  if (!specificationTest) throw new Error("A completed specification review is required.");
  let certificationReport = {};
  try { certificationReport = JSON.parse(String(certificationTest?.report_json || "{}")); } catch {}
  const current = Boolean(currentSpecificationFingerprint) &&
    certificationReport.specificationFingerprint === currentSpecificationFingerprint;
  if (!current) throw new Error("A current passing acceptance certification is required before release preparation.");
  return createAgentVersionSnapshot(agent, {
    ...specificationTest,
    certification_status: current ? certificationReport.status : "stale",
    certification_passed: Number(certificationTest?.passed || 0),
    certification_failed: Number(certificationTest?.failed ?? 3),
    certification_report_json: certificationTest?.report_json || "{}",
    current_specification_fingerprint: currentSpecificationFingerprint
  }, packageData, id);
}

export function assessAgentListingReadiness(input = {}) {
  const listing=input.listing;
  const salesBlockers=[
    "Payment checkout and webhook integration are deferred.",
    "Customer runtime hosting and licensed package delivery are not enabled."
  ];
  if (listing?.status==="published") {
    return {catalogueStatus:"published",cataloguePublishable:false,blockers:[],salesReady:false,salesBlockers,note:"Published catalogue entry only; checkout and customer delivery are not enabled."};
  }
  try {
    assertAgentListingCanPublish(input);
    return {catalogueStatus:"ready_for_owner_approval",cataloguePublishable:true,blockers:[],salesReady:false,salesBlockers,note:"Catalogue publication is eligible after explicit owner approval. This does not enable paid checkout or customer delivery."};
  } catch(error) {
    return {catalogueStatus:"blocked",cataloguePublishable:false,blockers:[String(error?.message||"Release readiness check failed.").slice(0,240)],salesReady:false,salesBlockers,note:"Resolve catalogue blockers before publication; sales remain disabled until payment and delivery are configured."};
  }
}

export function findProvenanceBackedReleaseVersion(versions, specificationFingerprint) {
  if (!Array.isArray(versions) || typeof specificationFingerprint !== "string") return null;
  return versions.find(item => {
    try {
      const quality=JSON.parse(String(item?.quality_report_json || "{}"));
      return quality.acceptance?.specificationFingerprint === specificationFingerprint &&
        /^[a-f0-9]{64}$/.test(String(quality.provenance?.provenance_sha256 || ""));
    } catch {
      return false;
    }
  }) || null;
}

/** Final automated-pipeline gate before a release can become a draft listing. */
export function assertAgentFactoryReleaseLifecycle({
  agent, specificationTest, certificationTest, currentSpecificationFingerprint,
  provenanceSha256, listingStatus = "draft", ownerApprovalRequired = true
} = {}) {
  if (!agent || agent.status !== "ready_for_review") throw new Error("A specification-reviewed agent is required for release preparation.");
  if (!specificationTest || Number(specificationTest.passed) < 1 || Number(specificationTest.failed) !== 0) throw new Error("Passing specification and runtime regression evidence is required.");
  let certification = {};
  try { certification = JSON.parse(String(certificationTest?.report_json || "{}")); } catch {}
  const deliverable = certification.deliverableValidation || {};
  if (!certificationTest || Number(certificationTest.passed) !== 3 || Number(certificationTest.failed) !== 0 || certification.status !== "passed" || Number(certification.passed) !== 3 || Number(certification.failed) !== 0 || Number(certification.total) !== 3 || deliverable.status !== "passed" || Number(deliverable.passed) !== 3 || Number(deliverable.failed) !== 0 || Number(deliverable.total) !== 3) throw new Error("All three acceptance scenarios and all three deliverable validations must pass.");
  if (!currentSpecificationFingerprint || certification.specificationFingerprint !== currentSpecificationFingerprint) throw new Error("Certification evidence does not match the current agent specification.");
  if (!/^[a-f0-9]{64}$/.test(String(provenanceSha256 || ""))) throw new Error("A provenance-backed immutable release is required before creating a catalogue listing.");
  if (listingStatus !== "draft") throw new Error("Automated release preparation may create or update draft listings only.");
  if (ownerApprovalRequired !== true) throw new Error("Explicit owner approval must remain required before public listing publication.");
  return { releaseReady: true, listingStatus: "draft", ownerApprovalRequired: true, salesReady: false };
}
