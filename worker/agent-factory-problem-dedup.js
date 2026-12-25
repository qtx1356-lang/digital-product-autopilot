const STOP_WORDS = new Set(["about","after","again","also","and","are","because","been","before","being","between","business","businesses","can","could","customer","customers","for","from","have","help","into","looking","need","needs","our","people","problem","problems","really","should","small","some","that","their","them","there","these","this","those","through","tool","tools","very","want","what","when","where","which","with","would","your","using","use","make","made","get","gets","got","one","two","three","many","much","more","less","best","better","new","like","work","works","working"]);
const MIN_COMMON = 3;
const TERM_ALIASES = new Map([["orders","order"],["refunds","refund"],["payments","payment"],["channels","channel"],["retailer","retail"],["retailers","retail"],["stores","store"],["reconciling","reconcile"],["reconciliation","reconcile"],["reconciliations","reconcile"],["reconciled","reconcile"],["marketplaces","marketplace"],["exceptions","exception"],["reports","report"],["transactions","transaction"],["automated","automate"],["automation","automate"],["integrations","integration"],["workflows","workflow"]]);
function canonicalToken(token) {
  if (TERM_ALIASES.has(token)) return TERM_ALIASES.get(token);
  if (token.length > 5 && token.endsWith("ies")) return token.slice(0,-3) + "y";
  if (token.length > 5 && token.endsWith("ing")) return token.slice(0,-3);
  if (token.length > 4 && token.endsWith("ed")) return token.slice(0,-2);
  if (token.length > 4 && token.endsWith("s")) return token.slice(0,-1);
  return token;
}
function tokens(value) {
  return new Set(String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^a-z0-9]+/g, " ").split(/\s+/)
    .map(canonicalToken)
    .filter(token => token.length >= 3 && !STOP_WORDS.has(token)).slice(0, 700));
}
function overlap(left, right, minimum = MIN_COMMON) {
  if (left.size < minimum || right.size < minimum) return { score: 0, shared: 0 };
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return { score: Number((shared / Math.min(left.size, right.size)).toFixed(3)), shared };
}
function safeJson(value) {
  try { const parsed = JSON.parse(String(value || "{}")); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}; }
  catch { return {}; }
}
function agentWorkflowText(row) {
  const spec = safeJson(row.workflow_json);
  const specification = spec.specification && typeof spec.specification === "object" ? spec.specification : spec;
  const steps = Array.isArray(specification.workflow_steps) ? specification.workflow_steps.map(step => [step?.step,step?.input,step?.action,step?.output].join(" ")).join(" ") : "";
  const inputs = Array.isArray(specification.required_inputs) ? specification.required_inputs.join(" ") : "";
  return [row.description,row.target_customer,steps,inputs].join(" ").slice(0,12000);
}
function compareRecord(candidate, record, kind) {
  const problem = overlap(candidate.problemTokens, tokens([record.problem,record.name,record.title].join(" ")));
  const audience = overlap(candidate.audienceTokens, tokens([record.audience,record.target_customer].join(" ")), 2);
  const workflow = overlap(candidate.workflowTokens, tokens([record.evidence_summary,record.description,agentWorkflowText(record)].join(" ")));
  const score = Number((problem.score * 0.55 + audience.score * 0.15 + workflow.score * 0.30).toFixed(3));
  const hasDistinctAudience = candidate.audienceTokens.size >= 2 && audience.shared === 0;
  const strongProblem = problem.shared >= 2 && problem.score >= 0.25;
  const strongWorkflow = workflow.shared >= 4 && workflow.score >= 0.38;
  const likelySame = !hasDistinctAudience && strongProblem && strongWorkflow && score >= 0.34;
  const possibleSame = !hasDistinctAudience && problem.shared >= 2 && problem.score >= 0.22 && workflow.shared >= 3 && workflow.score >= 0.25 && score >= 0.25;
  return { kind, id: String(record.id || "").slice(0,80), label: String(record.problem || record.name || "").slice(0,160), score, problem_similarity: problem.score, audience_similarity: audience.score, workflow_similarity: workflow.score, shared_problem_terms: problem.shared, shared_workflow_terms: workflow.shared, decision: likelySame ? "duplicate" : possibleSame ? "review" : "distinct" };
}
/** Conservative screening only: records are never merged or deleted. */
export function classifyAgentFactoryProblemOverlap(candidate = {}, existing = {}) {
  const normalized = { problemTokens: tokens(candidate.problem), audienceTokens: tokens(candidate.audience), workflowTokens: tokens(candidate.workflow) };
  if (normalized.problemTokens.size < MIN_COMMON || normalized.workflowTokens.size < MIN_COMMON) {
    return { match: false, decision: "distinct", reason: "insufficient_candidate_detail", candidates: [] };
  }
  const comparisons = [
    ...(Array.isArray(existing.opportunities) ? existing.opportunities.slice(0,200).map(row => compareRecord(normalized,row,"opportunity")) : []),
    ...(Array.isArray(existing.agents) ? existing.agents.slice(0,200).map(row => compareRecord(normalized,row,"agent")) : [])
  ].filter(item => item.decision !== "distinct").sort((a,b) => b.score-a.score).slice(0,3);
  const best = comparisons[0];
  if (!best) return { match: false, decision: "distinct", reason: "no_material_overlap", candidates: [] };
  return { match: true, decision: best.decision, reason: best.decision === "duplicate" ? "problem_and_workflow_overlap" : "possible_problem_overlap_requires_review", matched_type: best.kind, matched_id: best.id, candidates: comparisons };
}
