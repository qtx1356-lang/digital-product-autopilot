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
