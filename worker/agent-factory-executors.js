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


function normalizeHeading(value) {
  return String(value || "").toLowerCase().replace(/^\s{0,3}#{1,6}\s*/, "").replace(/^\s*\d+[.)]\s*/, "").replace(/[&]/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

export function validateAgentFactoryDeliverable(output, contract, toolResults = []) {
  const text = typeof output === "string" ? output.trim() : "";
  const sections = Array.isArray(contract?.sections) ? contract.sections.slice(0, 8) : [];
  const headings = text.split(/\r?\n/).map(line => ({
    raw: line,
    normalized: normalizeHeading(line)
  })).filter(item => item.normalized);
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
  const sourceUrls = [];
  for (const item of (Array.isArray(toolResults) ? toolResults.slice(0, 2) : [])) {
    const serialized = JSON.stringify(item?.result ?? {});
    for (const url of (serialized.match(/https?:\/\/[^\s"'<>]+/g) || [])) {
      if (sourceUrls.length >= 20) break;
      try {
        const parsed = new URL(url.replace(/[),.;]+$/, ""));
        if (parsed.protocol === "https:" || parsed.protocol === "http:") sourceUrls.push(parsed.href);
      } catch {}
    }
  }
  const uniqueSources = [...new Set(sourceUrls)].slice(0, 20);
  const issues = [];
  if (!text) issues.push("empty_output");
  if (text.length > 8000) issues.push("output_exceeds_limit");
  if (text && text.length < 120) issues.push("output_may_be_incomplete");
  if (missingSections.length) issues.push("required_sections_missing");
  if (outOfOrderSections.length) issues.push("required_sections_out_of_order");
  if (duplicateSections.length) issues.push("duplicate_required_sections");
  if (text && /\b(i have|i've) (published|deployed|sent|purchased|modified|logged in)\b/i.test(text)) issues.push("potential_unsupported_action_claim");
  return {
    status: issues.length ? "needs_review" : "structure_passed",
    structuralOnly: true,
    checkedAt: new Date().toISOString(),
    outputLength: Math.min(text.length, 8000),
    requiredSections: sections,
    missingSections,
    outOfOrderSections,
    duplicateSections,
    sourceUrls: uniqueSources,
    sourceCount: uniqueSources.length,
    issues,
    note: "This gate checks section presence and order, duplicate headings, source URLs returned by tools, and obvious unsupported-action phrasing. It does not verify factual accuracy, source validity, task success, or professional quality."
  };
}
