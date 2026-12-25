const CONTRACTS = Object.freeze({
  "seo-aeo-audit": {
    sections: ["Scope and evidence reviewed", "SEO findings", "AEO and answer-readiness findings", "Prioritized recommendations", "Items requiring live technical verification"],
    rules: ["Do not claim rankings, indexing, schema validity, Core Web Vitals, crawl coverage or Search Console data unless those exact measurements were supplied.", "Quote or link the supplied evidence for each finding; otherwise label it as a hypothesis."]
  },
  "website-conversion-audit": {
    sections: ["Scope and evidence reviewed", "Observed usability and conversion issues", "Accessibility and trust considerations", "Prioritized fixes", "Verification plan and unknowns"],
    rules: ["Separate directly observed issues from hypotheses.", "Do not claim measured performance, accessibility conformance or full-site coverage without supporting evidence."]
  },
  "app-requirements-planner": {
    sections: ["Problem and success criteria", "Users and journeys", "Functional requirements", "Non-functional requirements and data boundaries", "Milestones and acceptance tests", "Open decisions and risks"],
    rules: ["Do not claim that code was built, tested, integrated or deployed.", "Mark assumptions and unresolved product decisions explicitly; never request secrets."]
  },
  "business-research": {
    sections: ["Research question and scope", "Evidence and source links", "Competitor comparison", "Evidence-based opportunities", "Inferences and unknowns", "Validation experiments"],
    rules: ["Do not invent market size, revenue, customer counts, pricing or source URLs.", "Date or qualify time-sensitive evidence and distinguish observed facts from inference."]
  }
});

function identifyContract(agent = {}) {
  const text = [agent.name, agent.category, agent.description].filter(Boolean).join(" ").toLowerCase();
  if (/\b(seo|aeo|answer engine|search visibility)\b/.test(text)) return "seo-aeo-audit";
  if (/\b(website|landing page|conversion|wordpress|web design|site audit)\b/.test(text)) return "website-conversion-audit";
  if (/\b(app|application|saas|software|mobile app|web app|automation workflow)\b/.test(text)) return "app-requirements-planner";
  return "business-research";
}

export function buildAgentFactoryExecutionContract(agent = {}, spec = {}) {
  const templateId = identifyContract(agent);
  const contract = CONTRACTS[templateId];
  const steps = Array.isArray(spec.workflow_steps) ? spec.workflow_steps.slice(0, 12) : [];
  const inputs = Array.isArray(spec.required_inputs) ? spec.required_inputs.slice(0, 12) : [];
  return {
    templateId,
    sections: [...contract.sections],
    instruction: [
      "Produce a task-specific, evidence-calibrated deliverable using the output sections below in order.",
      "Output sections: " + contract.sections.join(" | "),
      "Evidence rules: " + contract.rules.join(" "),
      "Clearly label each material statement as observed evidence, inference, or unknown where that distinction matters.",
      "If required information is missing, state what is missing and provide only a bounded preliminary result; do not fabricate details.",
      "Do not claim browsing, crawling, measurement, testing, implementation, publication, messaging or other actions unless the tool results in this run explicitly prove that action occurred.",
      "Agent workflow: " + JSON.stringify(steps),
      "Required inputs: " + JSON.stringify(inputs)
    ].join("\n")
  };
}


import { isSafePublicSourceUrl, normalizeSourceUrlForEvidenceMatch } from "./agent-factory-source.js";

function normalizeHeading(value) {
  return String(value || "").toLowerCase().replace(/^\s{0,3}#{1,6}\s*/, "").replace(/^\s*\d+[.)]\s*/, "").replace(/[&]/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

function extractHttpUrls(value, limit = 30) {
  const matches = String(value || "").match(/\b(?:[a-z][a-z0-9+.-]*:\/\/|data:)[^\s"'<>]+/gi) || [];
  const urls = [];
  let invalidCount = 0;
  for (const raw of matches.slice(0, limit * 2)) {
    const candidate = raw.replace(/[),.;\]}]+$/, "");
    try {
      const parsed = new URL(candidate);
      if (!isSafePublicSourceUrl(parsed)) {
        invalidCount++;
        continue;
      }
      parsed.hash = "";
      urls.push(parsed.href);
    } catch {
      invalidCount++;
    }
    if (urls.length >= limit) break;
  }
  return { urls: [...new Set(urls)].slice(0, limit), invalidCount };
}

function collectToolSourceUrls(toolResults) {
  const urls = [];
  let invalidCount = 0;
  for (const item of (Array.isArray(toolResults) ? toolResults.slice(0, 8) : [])) {
    let serialized = "";
    try { serialized = JSON.stringify(item?.result ?? item ?? {}); } catch { continue; }
    const extracted = extractHttpUrls(serialized, Math.max(1, 30 - urls.length));
    urls.push(...extracted.urls);
    invalidCount += extracted.invalidCount;
    if (urls.length >= 30) break;
  }
  return { urls: [...new Set(urls)].slice(0, 30), invalidCount };
}

function assessCitationProximity(value, toolSourceSet = new Set()) {
  const paragraphs = String(value || "")
    .split(/\n\s*\n/)
    .map(paragraph => paragraph.trim())
    .filter(paragraph => paragraph && !/^(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\|)/.test(paragraph) && !paragraph.startsWith("```"));
  let substantiveParagraphs = 0;
  let paragraphsWithInlineSourceLink = 0;
  let paragraphsWithVerifiedSourceLink = 0;
  let paragraphsWithUnverifiedSourceLink = 0;
  let paragraphsWithOnlyUnverifiedSourceLinks = 0;
  for (const paragraph of paragraphs) {
    const plainText = paragraph.replace(/https?:\/\/[^\s)\]]+/gi, " ").replace(/[*_#>|]/g, " ").replace(/\s+/g, " ").trim();
    if (plainText.length < 120) continue;
    substantiveParagraphs++;
    const links = extractHttpUrls(paragraph, 10).urls;
    if (links.length) paragraphsWithInlineSourceLink++;
    const hasVerified = links.some(url => toolSourceSet.has(normalizeSourceUrlForEvidenceMatch(url)));
    const hasUnverified = links.some(url => !toolSourceSet.has(normalizeSourceUrlForEvidenceMatch(url)));
    if (hasVerified) paragraphsWithVerifiedSourceLink++;
    if (hasUnverified) paragraphsWithUnverifiedSourceLink++;
    if (hasUnverified && !hasVerified) paragraphsWithOnlyUnverifiedSourceLinks++;
  }
  return {
    assessed: substantiveParagraphs > 0,
    advisoryOnly: true,
    substantiveParagraphs,
    paragraphsWithInlineSourceLink,
    paragraphsWithoutInlineSourceLink: Math.max(0, substantiveParagraphs - paragraphsWithInlineSourceLink),
    paragraphsWithVerifiedSourceLink,
    paragraphsWithUnverifiedSourceLink,
    paragraphsWithOnlyUnverifiedSourceLinks,
    status: substantiveParagraphs === 0 ? "not_assessed" : paragraphsWithVerifiedSourceLink === substantiveParagraphs ? "all_assessed_paragraphs_have_verified_links" : paragraphsWithVerifiedSourceLink > 0 ? "some_assessed_paragraphs_have_verified_links" : paragraphsWithInlineSourceLink > 0 ? "links_present_but_not_matched_to_run_evidence" : "no_assessed_paragraphs_have_links"
  };
}
export function validateAgentFactoryDeliverable(output, contract, toolResults = []) {
  const text = typeof output === "string" ? output.trim() : "";
  const sections = Array.isArray(contract?.sections) ? contract.sections.slice(0, 8) : [];
  const lines = text.split(/\r?\n/);
  const headings = lines.map((line, lineIndex) => ({
    raw: line,
    lineIndex,
    normalized: normalizeHeading(line)
  })).filter(item => /^\s{0,3}#{1,6}\s+/.test(item.raw));
  const sectionPositions = sections.map(section => headings.findIndex(item => {
    const expected = normalizeHeading(section);
    return item.normalized === expected || item.normalized.startsWith(expected + " ");
  }));
  const missingSections = sections.filter((section, index) => sectionPositions[index] < 0);
  const presentPositions = sectionPositions.filter(position => position >= 0);
  const outOfOrderSections = [];
  for (let i = 1; i < presentPositions.length; i++) {
    if (presentPositions[i] < presentPositions[i - 1]) outOfOrderSections.push(sections[i]);
  }
  const duplicateSections = sections.filter(section => {
    const expected = normalizeHeading(section);
    return headings.filter(item => item.normalized === expected || item.normalized.startsWith(expected + " ")).length > 1;
  });
  const thinSections = sections.filter((section, index) => {
    const position = sectionPositions[index];
    if (position < 0) return false;
    const start = headings[position].lineIndex + 1;
    const end = position + 1 < headings.length ? headings[position + 1].lineIndex : lines.length;
    const body = lines.slice(start, end).join(" ").replace(/[*_>#-]/g, " ").replace(/\s+/g, " ").trim();
    return body.length < 40;
  });

  const citationProximity = assessCitationProximity(text, new Set(collectToolSourceUrls(toolResults).urls.map(normalizeSourceUrlForEvidenceMatch).filter(Boolean)));
  const outputSources = extractHttpUrls(text);
  const toolSources = collectToolSourceUrls(toolResults);
  const toolSourceSet = new Set(toolSources.urls.map(normalizeSourceUrlForEvidenceMatch).filter(Boolean));
  const verifiedSourceUrls = outputSources.urls.filter(url => toolSourceSet.has(normalizeSourceUrlForEvidenceMatch(url)));
  const unmatchedOutputSourceUrls = outputSources.urls.filter(url => !toolSourceSet.has(normalizeSourceUrlForEvidenceMatch(url)));
  const evidenceRequired = ["seo-aeo-audit", "website-conversion-audit", "business-research"].includes(contract?.templateId);
  const sourceEvidenceStatus = !evidenceRequired
    ? "not_required_for_template"
    : verifiedSourceUrls.length > 0
      ? "matched_tool_evidence"
      : "missing_or_unmatched_tool_evidence";

  const issues = [];
  if (!text) issues.push("empty_output");
  if (text.length > 8000) issues.push("output_exceeds_limit");
  if (text && text.length < 120) issues.push("output_may_be_incomplete");
  if (missingSections.length) issues.push("required_sections_missing");
  if (outOfOrderSections.length) issues.push("required_sections_out_of_order");
  if (duplicateSections.length) issues.push("duplicate_required_sections");
  if (thinSections.length) issues.push("required_sections_too_thin");
  if (text && /\b(i have|i've) (published|deployed|sent|purchased|modified|logged in)\b/i.test(text)) issues.push("potential_unsupported_action_claim");
  if (evidenceRequired && verifiedSourceUrls.length === 0) issues.push("source_evidence_missing_or_unmatched");
  if (outputSources.invalidCount > 0) issues.push("unsafe_or_malformed_output_source_url");
  return {
    status: issues.length ? "needs_review" : "structure_passed",
    structuralOnly: true,
    checkedAt: new Date().toISOString(),
    outputLength: Math.min(text.length, 8000),
    requiredSections: sections,
    missingSections,
    outOfOrderSections,
    duplicateSections,
    thinSections,
    sourceUrls: toolSources.urls,
    sourceCount: toolSources.urls.length,
    outputSourceUrls: outputSources.urls,
    verifiedSourceUrls,
    unmatchedOutputSourceUrls,
    invalidOutputSourceUrlCount: outputSources.invalidCount,
    invalidToolSourceUrlCount: toolSources.invalidCount,
    evidenceRequired,
    sourceEvidenceStatus,
    citationProximity,
    issues,
    note: "This gate checks Markdown section presence and order, duplicate headings, a minimum 40-character section-body heuristic, safe public source URL syntax, whether cited URLs match URLs returned by tools in this run, and an advisory count of substantive paragraphs containing inline source links. Citation proximity is not a hard gate and does not establish claim support. A match proves only that the URL appeared in tool output; it does not prove the page is authoritative, accessible, accurate, or supports the nearby claim. It does not verify factual accuracy, task success, or professional quality."
  };
}


export function buildAgentFactoryRepairFeedback(validation) {
  const value = validation && typeof validation === "object" ? validation : {};
  const allowedIssues = new Set([
    "empty_output","output_exceeds_limit","output_may_be_incomplete",
    "required_sections_missing","required_sections_out_of_order","duplicate_required_sections","required_sections_too_thin",
    "potential_unsupported_action_claim","source_evidence_missing_or_unmatched",
    "unsafe_or_malformed_output_source_url"
  ]);
  const issues = (Array.isArray(value.issues) ? value.issues : [])
    .filter(issue => allowedIssues.has(issue)).slice(0, 8);
  const missing = (Array.isArray(value.missingSections) ? value.missingSections : [])
    .filter(item => typeof item === "string").slice(0, 8);
  const order = (Array.isArray(value.outOfOrderSections) ? value.outOfOrderSections : [])
    .filter(item => typeof item === "string").slice(0, 8);
  const thin = (Array.isArray(value.thinSections) ? value.thinSections : [])
    .filter(item => typeof item === "string").slice(0, 8);
  const safeSources = (Array.isArray(value.sourceUrls) ? value.sourceUrls : [])
    .filter(url => typeof url === "string" && url.length <= 500).slice(0, 12);
  const lines = [
    "A previous draft did not pass deterministic deliverable validation. Produce a corrected complete deliverable for the original task.",
    "This is the only automatic correction attempt. Preserve accurate content, do not invent facts, and do not claim actions that were not performed.",
    "Validation issues: " + (issues.join(", ") || "validation_failed"),
    "Missing required sections: " + (missing.join(" | ") || "none reported"),
    "Section order problems: " + (order.join(" | ") || "none reported"),
    "Sections needing more substantive content (at least 40 characters after heading): " + (thin.join(" | ") || "none reported"),
    "For research templates, cite only URLs in the available source list below; if none are relevant, state the evidence gap instead of fabricating citations.",
    "Available source URLs returned by read-only tools in the previous attempt: " + (safeSources.join(" | ") || "none"),
    "Return the full corrected deliverable, not a change log."
  ];
  return lines.join("\n").slice(0, 1600);
}

export async function executeAgentFactoryWithSingleRepair({run,input,contract} = {}) {
  if (typeof run !== "function") throw new Error("A runtime callback is required for bounded deliverable repair.");
  const first = await run(input);
  const firstTools = Array.isArray(first?.toolResults) ? first.toolResults.slice(0, 4) : [];
  const firstValidation = validateAgentFactoryDeliverable(first?.output, contract, firstTools);
  if (firstValidation.status === "structure_passed") {
    return {...first,toolResults:firstTools,validation:firstValidation,repairAttempts:0};
  }
  const revisionFeedback = buildAgentFactoryRepairFeedback(firstValidation);
  const repaired = await run(input,{revisionFeedback});
  const combinedTools = [...firstTools,...(Array.isArray(repaired?.toolResults)?repaired.toolResults.slice(0,4):[])].slice(0,8);
  const validation = validateAgentFactoryDeliverable(repaired?.output, contract, combinedTools);
  return {
    ...repaired,
    toolResults:combinedTools,
    validation,
    repairAttempts:1,
    initialValidation:{status:firstValidation.status,issues:firstValidation.issues}
  };
}
