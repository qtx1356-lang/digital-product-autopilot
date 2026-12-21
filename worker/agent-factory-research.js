export const AGENT_FACTORY_RESEARCH_QUERIES = [
  'site:reddit.com/r/smallbusiness ("looking for" OR "need") AI automation tool business workflow',
  'site:reddit.com ("need an AI agent" OR "looking for AI automation") business owner',
  'site:quora.com small business AI automation repetitive task problem',
  '"looking for" "AI automation" small business workflow tool',
  '"need to automate" customer support small business software',
  '"looking for" SEO automation AEO AI search visibility business'
];

export const AGENT_FACTORY_RESEARCH_INTERVAL_MS = 2 * 60 * 60 * 1000;

export function selectAgentFactoryResearchQueries(nowMs = Date.now(), queryLimit = 2) {
  const limit = Math.max(1, Math.min(AGENT_FACTORY_RESEARCH_QUERIES.length, Math.floor(Number(queryLimit) || 2)));
  const bucket = Math.floor(Number(nowMs) / AGENT_FACTORY_RESEARCH_INTERVAL_MS);
  const offset = bucket * limit;
  return Array.from({ length: limit }, (_, index) =>
    AGENT_FACTORY_RESEARCH_QUERIES[(offset + index) % AGENT_FACTORY_RESEARCH_QUERIES.length]
  );
}
