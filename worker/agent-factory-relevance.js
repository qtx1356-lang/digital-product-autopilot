const TOPIC_TERMS = /\b(?:ai|artificial intelligence|automation|automate|automating|workflow|workflows|chatbot|chat bot|agent|agents|seo|aeo|geo|customer support|customer service|lead generation|crm|appointment scheduling|booking|invoice|invoicing|bookkeeping|accounting|inventory|data entry|social media|marketing automation|email automation|website|web design|web development|app development|app developer|software|business process|small business|ecommerce|e-commerce|shopify|wordpress|analytics|reporting|content marketing|search visibility)\b/i;

// Broad phrases such as "want to build" occur in tutorials and opinion posts.
// Require a concrete request, problem, recommendation, or hiring signal instead.
const BUYER_INTENT = /\b(?:looking for|need(?:s)?(?: help| a| an| to| someone| software| an? app| a tool| a solution| a plugin| a developer| a freelancer)?|anyone recommend|recommend(?:ation)?|seeking|searching for|how (?:can|do) i|is there (?:a|any)|manual process|struggling|frustrat\w*|pain point|problem|too much time|time-consuming|repetitive|bottleneck|can't keep up|cannot keep up|wish i could|hire|hiring|paid help|budget|willing to pay|looking to hire)\b/i;
const INFORMATIONAL_TITLE = /\b(?:so you want to|how to|guide to|tutorial|beginner(?:'s)? guide|explained|what is|what are|top \d+|best \d+|pros and cons|case study|roadmap|step[- ]by[- ]step|build your own|learn how to)\b/i;

export function isRelevantAgentFactorySearchResult(query, title, snippet, url) {
  let parsed;
  try { parsed = new URL(String(url || "")); } catch { return false; }
  if (!["http:","https:"].includes(parsed.protocol) || parsed.username || parsed.password) return false;
  const siteMatch = String(query || "").match(/(?:^|\s)site:([a-z0-9.-]+)/i);
  if (siteMatch) {
    const expected = siteMatch[1].replace(/^www\./i, "").toLowerCase();
    const host = parsed.hostname.toLowerCase().replace(/^www\./i, "");
    if (host !== expected && !host.endsWith("." + expected)) return false;
    const subredditMatch = String(query || "").match(/(?:^|\s)site:reddit\.com\/r\/([a-z0-9_]+)/i);
    if (subredditMatch) {
      const pathMatch = parsed.pathname.match(/^\/r\/([a-z0-9_]+)(?:\/|$)/i);
      if (!pathMatch || pathMatch[1].toLowerCase() !== subredditMatch[1].toLowerCase()) return false;
    }
  }
  const heading = String(title || "");
  if (INFORMATIONAL_TITLE.test(heading)) return false;
  const text = heading + " " + String(snippet || "");
  return TOPIC_TERMS.test(text) && BUYER_INTENT.test(text);
}
