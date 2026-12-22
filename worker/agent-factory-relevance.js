const TOPIC_TERMS = /\\b(?:ai|artificial intelligence|automation|automate|automating|workflow|workflows|chatbot|chat bot|agent|agents|seo|aeo|geo|customer support|customer service|lead generation|crm|appointment scheduling|booking|invoice|invoicing|bookkeeping|accounting|inventory|data entry|social media|marketing automation|email automation|website|web design|web development|app development|app developer|software|business process|small business|ecommerce|e-commerce|shopify|wordpress|analytics|reporting|content marketing|search visibility)\\b/i;

const BUYER_INTENT = /\\b(?:looking for|need(?:s)?(?: help| a| an| to)?|want(?:s)?|anyone recommend|recommend(?:ation)?|seeking|searching for|how (?:can|do) i|is there (?:a|any)|manual|struggling|frustrat\\w*|pain point|problem|too much time|time-consuming|repetitive|bottleneck|can't keep up|cannot keep up|wish i could|need a tool|need software|need an app|need a plugin|need a solution|hire|hiring|paid help|budget)\\b/i;

export function isRelevantAgentFactorySearchResult(query, title, snippet, url) {
  let parsed;
  try { parsed = new URL(String(url || "")); } catch { return false; }
  if (!["http:","https:"].includes(parsed.protocol) || parsed.username || parsed.password) return false;
  const siteMatch = String(query || "").match(/(?:^|\\s)site:([a-z0-9.-]+)/i);
  if (siteMatch) {
    const expected = siteMatch[1].replace(/^www\\./i, "").toLowerCase();
    const host = parsed.hostname.toLowerCase().replace(/^www\\./i, "");
    if (host !== expected && !host.endsWith("." + expected)) return false;

    // Search providers sometimes ignore the requested Reddit subreddit while
    // still returning reddit.com URLs. Enforce the full /r/<subreddit> scope.
    const subredditMatch = String(query || "").match(/(?:^|\\s)site:reddit\\.com\\/r\\/([a-z0-9_]+)/i);
    if (subredditMatch) {
      const pathMatch = parsed.pathname.match(/^\\/r\\/([a-z0-9_]+)(?:\\/|$)/i);
      if (!pathMatch || pathMatch[1].toLowerCase() !== subredditMatch[1].toLowerCase()) return false;
    }
  }
  const text = String(title || "") + " " + String(snippet || "");
  return TOPIC_TERMS.test(text) && BUYER_INTENT.test(text);
}
