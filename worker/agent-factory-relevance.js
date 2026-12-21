const RELEVANCE_TERMS = /\\b(?:ai|artificial intelligence|automation|automate|automating|workflow|workflows|chatbot|chat bot|agent|agents|seo|aeo|customer support|customer service|lead generation|crm|appointment scheduling|invoice|invoicing|bookkeeping|inventory|data entry|social media|marketing automation|email automation|website|web design|web development|app development|app developer|software|business process|small business|freelance|freelancer|developer|web developer|looking for a developer|need a website|need an app)\\b/i;

export function isRelevantAgentFactorySearchResult(query, title, snippet, url) {
  let parsed;
  try { parsed = new URL(String(url || "")); } catch { return false; }
  if (!["http:","https:"].includes(parsed.protocol)) return false;
  const siteMatch = String(query || "").match(/(?:^|\\s)site:([a-z0-9.-]+)/i);
  if (siteMatch) {
    const expected = siteMatch[1].replace(/^www\\./i, "").toLowerCase();
    const host = parsed.hostname.toLowerCase();
    if (host !== expected && !host.endsWith("." + expected)) return false;
  }
  const text = String(title || "") + " " + String(snippet || "");
  return RELEVANCE_TERMS.test(text);
}
