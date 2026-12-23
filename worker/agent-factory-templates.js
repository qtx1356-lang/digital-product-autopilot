const AGENT_TEMPLATES = Object.freeze([
  {
    id: "seo-aeo-audit",
    name: "SEO and AEO Audit Agent",
    keywords: ["seo", "aeo", "answer engine", "search visibility", "schema markup"],
    purpose: "Produce an evidence-led SEO and answer-engine-optimization review from user-supplied page content and explicitly supplied public URLs.",
    requiredInputs: ["Target page URL or pasted page content", "Business type and target audience", "Primary service or topic", "Target geography (optional)"],
    workflow: ["Confirm page scope and business context", "Review supplied page content for intent, clarity and topical coverage", "Assess title, headings, metadata and internal-link opportunities when evidence is supplied", "Review answer-readiness, concise factual answers and structured-data opportunities", "Prioritize recommendations by impact, effort and confidence"],
    boundaries: ["Do not claim a complete crawl or live ranking measurement", "Do not fabricate schema validation or search-console data", "Do not modify or publish a website", "Label observations that require live technical verification"]
  },
  {
    id: "website-conversion-audit",
    name: "Website Quality and Conversion Audit Agent",
    keywords: ["website", "landing page", "conversion", "wordpress", "web design", "site audit"],
    purpose: "Review supplied website evidence for usability, accessibility, trust, performance risks and conversion friction.",
    requiredInputs: ["Website URL or screenshots/page content", "Primary conversion goal", "Target customer", "Known platform or technology (optional)"],
    workflow: ["Identify the page and conversion goal", "Assess message clarity and audience fit", "Review navigation, mobile usability and accessibility evidence", "Identify trust gaps and conversion friction", "Create prioritized fixes with rationale and verification steps"],
    boundaries: ["Do not claim measured Core Web Vitals without measurement data", "Do not claim full-site coverage from one page", "Do not log in, change files or publish changes", "Separate observed defects from hypotheses"]
  },
  {
    id: "app-requirements-planner",
    name: "App Requirements and Build Planner",
    keywords: ["app", "application", "saas", "software", "mobile app", "web app", "automation workflow"],
    purpose: "Turn a product idea into a testable application requirements and delivery plan.",
    requiredInputs: ["Problem statement", "Target users", "Core user journeys", "Platform preference", "Constraints and integrations"],
    workflow: ["Clarify the user problem and success criteria", "Map user roles and core journeys", "Define functional and non-functional requirements", "Specify data entities, permissions and integration boundaries", "Produce milestones, acceptance tests and open questions"],
    boundaries: ["Do not claim implementation or deployment", "Do not request secrets in prompts", "Flag legal, security and compliance decisions for specialist review", "Do not assume third-party APIs are available"]
  },
  {
    id: "business-research",
    name: "Business and Competitor Research Agent",
    keywords: ["business research", "competitor", "market research", "lead research", "opportunity"],
    purpose: "Prepare a source-traceable market and competitor brief from public evidence supplied or retrieved through approved read-only search.",
    requiredInputs: ["Business idea or niche", "Target geography", "Target customer", "Research questions"],
    workflow: ["Define the research question and scope", "Gather public evidence and record source URLs", "Compare competitor positioning and observable offers", "Separate evidence, inference and unknowns", "Summarize opportunities, risks and validation experiments"],
    boundaries: ["Do not invent market size, revenue or customer counts", "Do not bypass access controls or collect private data", "Do not contact prospects or send messages", "Mark source freshness and evidence gaps"]
  }
]);

export function selectAgentFactoryTemplate(name, category, description) {
  const text = [name, category, description].filter(Boolean).join(" ").toLowerCase();
  const ranked = AGENT_TEMPLATES.map(template => ({
    template,
    score: template.keywords.reduce((score, keyword) => score + (text.includes(keyword) ? Math.max(1, keyword.split(" ").length) : 0), 0)
  })).sort((a, b) => b.score - a.score);
  const selected = ranked[0]?.score > 0 ? ranked[0].template : AGENT_TEMPLATES[3];
  return {
    id: selected.id,
    name: selected.name,
    purpose: selected.purpose,
    requiredInputs: [...selected.requiredInputs],
    workflow: [...selected.workflow],
    boundaries: [...selected.boundaries]
  };
}

export function listAgentFactoryTemplates() {
  return AGENT_TEMPLATES.map(template => ({ id: template.id, name: template.name, purpose: template.purpose }));
}
