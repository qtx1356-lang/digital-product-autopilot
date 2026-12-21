export const AGENT_FACTORY_RESEARCH_QUERIES = [
  'site:reddit.com/r/smallbusiness ("looking for" OR "need help" OR "anyone recommend") (AI OR automation OR CRM OR scheduling OR invoicing)',
  'site:reddit.com/r/Entrepreneur ("how can I automate" OR "need a tool" OR "looking for software") (leads OR operations OR support OR reporting)',
  'site:reddit.com/r/SEO ("looking for" OR "need help" OR "anyone recommend") (SEO OR AEO OR GEO OR "AI search") tool',
  'site:reddit.com/r/Wordpress ("need a plugin" OR "looking for a developer" OR "anyone recommend") (SEO OR booking OR automation OR website)',
  'site:reddit.com/r/automation ("manual process" OR "need help" OR "looking for") (business OR workflow OR customer support)',
  'site:reddit.com/r/SaaS ("looking for" OR "need") (automation OR workflow OR reporting) tool',
  'site:reddit.com/r/shopify ("need an app" OR "looking for an app" OR "anyone recommend") (inventory OR customer support OR marketing OR SEO)',
  'site:reddit.com/r/ecommerce ("looking for software" OR "need to automate" OR "anyone recommend") (orders OR inventory OR returns OR customer support)',
  'site:reddit.com/r/marketing ("looking for" OR "need help") (marketing automation OR reporting OR lead generation OR SEO)',
  'site:reddit.com/r/AI_Agents ("looking for" OR "need") (business OR agent OR automation) tool',
  'site:reddit.com/r/LocalLLaMA ("looking for" OR "need") (business workflow OR customer support OR automation)',
  'site:quora.com ("how can I automate" OR "looking for software" OR "need a tool") small business workflow'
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
