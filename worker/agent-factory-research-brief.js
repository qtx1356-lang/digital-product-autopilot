const MAX_BRIEF_CHARS = 1800;

function clean(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function buildAgentFactoryResearchBrief({
  query = "",
  title = "",
  url = "",
  problem = "",
  audience = "",
  sourceText = ""
} = {}) {
  const brief = {
    schema: "agent-factory-research-brief/v1",
    objective: "Design one narrow, testable AI assistant for the observed workflow problem. Treat this single public post as an initial signal, not proof of market size or willingness to pay.",
    observed_problem: clean(problem, 320),
    observed_audience: clean(audience, 200),
    source_title: clean(title, 180),
    search_query: clean(query, 220),
    verified_source_url: clean(url, 500),
    verified_source_excerpt: clean(sourceText, 520),
    design_constraints: [
      "Separate facts directly stated by the source from assumptions.",
      "Identify the smallest useful workflow and the inputs it genuinely needs.",
      "Include a customer-validation step before any commercial or release claim.",
      "No external account access, code execution, outbound messaging, payments or publishing.",
      "Owner review is required before release."
    ]
  };
  let serialized = JSON.stringify(brief);
  while (serialized.length > MAX_BRIEF_CHARS && brief.verified_source_excerpt.length) {
    brief.verified_source_excerpt = brief.verified_source_excerpt.slice(0, Math.max(0, brief.verified_source_excerpt.length - 40));
    serialized = JSON.stringify(brief);
  }
  if (serialized.length > MAX_BRIEF_CHARS) {
    brief.verified_source_url = brief.verified_source_url.slice(0, 160);
    brief.source_title = brief.source_title.slice(0, 100);
    brief.search_query = brief.search_query.slice(0, 120);
    serialized = JSON.stringify(brief);
  }
  return serialized;
}
