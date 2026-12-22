export const AGENT_FACTORY_RESEARCH_QUERIES = [
  'site:reddit.com/r/smallbusiness ("looking for" OR "need help" OR "anyone recommend") (AI OR automation OR CRM OR scheduling OR invoicing)',
  'site:reddit.com/r/Entrepreneur ("how can I automate" OR "need a tool" OR "looking for software") (leads OR operations OR support OR reporting)',
  'site:reddit.com/r/SEO ("looking for" OR "need help" OR "anyone recommend") (SEO OR AEO OR GEO OR "AI search") tool',
  'site:reddit.com/r/Wordpress ("need a plugin" OR "looking for a developer" OR "anyone recommend") (SEO OR booking OR automation OR website)',
  'site:wordpress.org/support ("looking for a plugin" OR "need help" OR "recommend a plugin") (SEO OR booking OR automation OR forms)',
  'site:community.shopify.com ("looking for an app" OR "need an app" OR "anyone recommend") (inventory OR customer support OR marketing OR SEO)',
  'site:community.hubspot.com ("looking for" OR "need help") (workflow OR integration OR automation OR reporting)',
  'site:community.make.com ("need help" OR "looking for") (automation OR workflow OR integration) business',
  'site:community.n8n.io ("looking for" OR "need help") (business workflow OR customer support OR reporting OR automation)',
  'site:reddit.com/r/automation ("manual process" OR "need help" OR "looking for") (business OR workflow OR customer support)',
  'site:reddit.com/r/ecommerce ("looking for software" OR "need to automate" OR "anyone recommend") (orders OR inventory OR returns OR customer support)',
  'site:indiehackers.com ("looking for" OR "need help" OR "recommend") (automation OR workflow OR customer support OR reporting)'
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
