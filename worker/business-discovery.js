const BLOCKED_HOSTS = new Set(["localhost", "localhost.localdomain"]);
const SKIP_HOSTS = /(^|\.)(google\.|bing\.|duckduckgo\.|yelp\.|yellowpages\.|facebook\.com$|instagram\.com$|linkedin\.com$|youtube\.com$|reddit\.com$|trustpilot\.com$|crunchbase\.com$|clutch\.co$|justdial\.com$|sulekha\.com$|indiamart\.com$|angi\.com$|thumbtack\.com$|homeadvisor\.com$|houzz\.com$|goodfirms\.co$|sortlist\.com$|kayak\.com$|agoda\.com$|booking\.com$|tripadvisor\.com$|expedia\.com$|hotels\.com$|trivago\.com$|makemytrip\.com$|goibibo\.com$|cleartrip\.com$|yatra\.com$|microsoft\.com$|hilton\.com$|marriott\.com$|ihg\.com$|hyatt\.com$|accor\.com$|choicehotels\.com$|bestwestern\.com$|psychologytoday\.com$|betterup\.com$|lowes\.com$|homedepot\.com$|walmart\.com$|target\.com$|amazon\.com$|ebay\.com$|etsy\.com$|wayfair\.com$|alibaba\.com$|aliexpress\.com$|bestbuy\.com$|costco\.com$|samsclub\.com$|menards\.com$|harborfreight\.com$|psychology\.com$|expertise\.com$|positivepsychology\.com$|bobvila\.com$|onlinetrackpackage\.com$|parcelszen\.com$|bloomberglinea\.com$|stockanalysis\.com$)/i;

function safePublicUrl(value) {
  try {
    const u = new URL(String(value || ""));
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) return null;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) return null;
    if (SKIP_HOSTS.test(host)) return null;
    u.hash = "";
    return u;
  } catch { return null; }
}

function extractContactUrl(html, baseUrl) {
  const anchors = [...String(html || "").matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  for (const anchor of anchors) {
    const href = (anchor[1].match(/href=["']([^"']+)["']/i) || [])[1] || "";
    const label = (anchor[2] || "").replace(/<[^>]+>/g, " ");
    if (!href || !/(contact|appointment|book|quote|enquir|admission)/i.test(href + " " + label)) continue;
    try { const u = new URL(href, baseUrl); if (u.hostname === new URL(baseUrl).hostname && safePublicUrl(u.toString())) return u.toString(); } catch {}
  }
  return "";
}

export function isValidPublicEmail(value, websiteUrl = "") {
  const email = String(value || "").trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/i.test(email)) return false;
  const [local, domain] = email.split("@");
  if (!domain || domain.split(".").length < 2) return false;
  if (/\.(?:png|jpe?g|gif|svg|webp|ico|avif|bmp)$/i.test(email) || /^\d+x?\.(?:png|jpe?g|gif|svg|webp|ico)$/i.test(domain)) return false;
  if (/(?:^|[._+-])(image|logo|placeholder|cropped|avatar|banner|thumbnail|favicon|sprite|pixel|tracking)(?:[._+-]|$)/i.test(local)) return false;
  if (/^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|abuse)@/i.test(email)) return false;
  if (/(example\.com|domain\.com|sentry\.io|wixpress\.com)$/i.test(domain)) return false;
  let host = "";
  try { host = new URL(websiteUrl).hostname.toLowerCase().replace(/^www\./, ""); } catch {}
  const firstParty = !!host && (domain === host || domain.endsWith("." + host) || host.endsWith("." + domain));
  const publicMailbox = /^(gmail\.com|googlemail\.com|outlook\.com|hotmail\.com|live\.com|yahoo\.(com|co\.in|in|co\.uk)|icloud\.com|me\.com|protonmail\.com|proton\.me|zoho\.(com|in)|rediffmail\.com|aol\.com)$/i.test(domain);
  return firstParty || publicMailbox;
}

function extractEmail(html, websiteUrl = "") {
  const matches = String(html || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  return matches.map(x => x.replace(/[.,;:]+$/, "")).find(x => isValidPublicEmail(x, websiteUrl)) || "";
}

function extractPhone(html) {
  const source = String(html || "");
  // WhatsApp click-to-chat links use an international number without the leading plus.
  const wa = source.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)(\+?[0-9]{8,15})/i)?.[1];
  if (wa) {
    const digits = wa.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 ? digits : "";
  }
  // Do not guess a country code for a local tel: number; that can message the wrong person.
  const tel = source.match(/href=["']tel:([^"']+)["']/i)?.[1] || "";
  if (!/^\s*\+/.test(tel)) return "";
  const digits = tel.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

export function auditAeo(html, visibleText) {
  const lower = String(html || "").toLowerCase();
  const findings = [];
  const add = (key, label, severity, points) => findings.push({ key, label, severity, points });
  const jsonLd = [...String(html || "").matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const schemas = jsonLd.map(x => x[1]).join(" ").toLowerCase();
  if (!/(organization|localbusiness|professionalservice|educationalorganization|course)/i.test(schemas)) add("entity_schema", "No relevant business entity structured data was detected (optional enhancement; not required for AI Search visibility)", "info", 0);
  if (!/(faqpage|question|acceptedanswer)/i.test(schemas) && !/(frequently asked questions|\bfaq\b)/i.test(visibleText)) add("faq_content", "No dedicated FAQ section was detected (optional; add one only when it helps answer real customer questions)", "info", 0);
  if (!/(about us|our story|meet the team|our experts|our instructors|qualifications|certifications)/i.test(visibleText)) add("expertise", "Homepage does not clearly expose business background or expert credentials", "medium", 12);
  if (!/(service area|areas served|locations|we serve|serving [a-z])/i.test(visibleText)) add("service_area", "Service locations or coverage areas were not clearly detected", "low", 10);
  if (!/(address|telephone|email|contact)/i.test(visibleText) && !/(tel:|mailto:)/i.test(lower)) add("entity_contact", "Business contact identity is not clearly exposed in homepage content", "medium", 12);
  if (!/(review|testimonial|case study|results|portfolio|projects)/i.test(visibleText)) add("proof", "No customer proof, reviews or case-study language was detected in homepage text", "low", 10);
  if (!/<h1\b/i.test(html) || !/<h2\b/i.test(html)) add("semantic_headings", "Clear heading hierarchy was not detected in homepage content", "low", 8);
  if (!/(service|product|course|class|repair|installation|consultation|pricing)/i.test(visibleText)) add("offer_clarity", "Specific services, products or course information may need clearer explanation in homepage text", "medium", 12);
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + f.points, 0));
  return { score, findings, schemaTypesDetected: (schemas.match(/"@type"\s*:\s*"[^"]+"/g) || []).slice(0, 12) };
}

function textFromHtml(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'").replace(/\s+/g, " ").trim().slice(0, 12000);
}

async function inspectContactPage(contactUrl, homepageUrl) {
  const contact = safePublicUrl(contactUrl);
  const homepage = safePublicUrl(homepageUrl);
  if (!contact || !homepage || contact.hostname !== homepage.hostname) return { email: "", phone: "" };
  let response = await fetch(contact.toString(), {
    method: "GET",
    redirect: "manual",
    headers: { "user-agent": "BusinessFixAudit/1.0 (+public contact-page checks)", "accept": "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(8000)
  });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) return { email: "", phone: "" };
    const next = safePublicUrl(new URL(location, contact).toString());
    if (!next || next.hostname !== homepage.hostname) return { email: "", phone: "" };
    response = await fetch(next.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": "BusinessFixAudit/1.0 (+public contact-page checks)", "accept": "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(8000)
    });
  }
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(type)) return { email: "", phone: "" };
  const html = (await response.text()).slice(0, 200000);
  return { email: extractEmail(html, homepage.toString()), phone: extractPhone(html) };
}

export async function inspectPage(url) {
  let current = url;
  let response = null;
  for (let hop = 0; hop < 4; hop++) {
    const safe = safePublicUrl(current);
    if (!safe) throw new Error("Website URL or redirect target is not an allowed public HTTP(S) address.");
    response = await fetch(safe.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": "BusinessFixAudit/1.0 (+public homepage checks)", "accept": "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(10000)
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === 3) throw new Error("Website redirect could not be safely followed.");
      const next = new URL(location, safe).toString();
      const nextSafe = safePublicUrl(next);
      if (!nextSafe || nextSafe.hostname !== safe.hostname) throw new Error("Cross-domain redirect blocked during website audit.");
      current = nextSafe.toString();
      continue;
    }
    break;
  }
  const type = response?.headers.get("content-type") || "";
  if (!response?.ok) throw new Error("Website returned HTTP " + (response?.status || "unknown") + ".");
  if (!/text\/html|application\/xhtml\+xml/i.test(type)) throw new Error("Website did not return an HTML page.");
  const html = (await response.text()).slice(0, 350000);
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
  const description = html.match(/<meta[^>]+name=[\"']description[\"'][^>]+content=[\"']([^\"']*)[\"']/i)?.[1] ||
    html.match(/<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+name=[\"']description[\"']/i)?.[1] || "";
  const lower = html.toLowerCase();
  const visibleText = textFromHtml(html);
  const contactUrl = extractContactUrl(html, current);
  let email = extractEmail(html, current), phone = extractPhone(html);
  const hasDirectContact = !!(email || phone || /(href=["']tel:|href=["']mailto:|wa\.me\/|api\.whatsapp\.com)/i.test(html));
  const hasContactPath = !!contactUrl || /href=["'][^"']*(contact|enquir|quote|book|appointment)[^"']*["']/i.test(html);
  const findings = [];
  const add = (key, label, severity, points) => findings.push({ key, label, severity, points });
  if (!safePublicUrl(current)?.protocol.startsWith("https")) add("https", "Website does not use HTTPS", "high", 20);
  if (!title) add("title", "Homepage has no detectable page title", "medium", 8);
  if (!description.trim()) add("meta_description", "Homepage has no meta description", "low", 6);
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) add("mobile_viewport", "No mobile viewport declaration was detected", "high", 18);
  // A form or booking widget may live on a separate contact page, or a business may
  // legitimately use phone, WhatsApp or email. Do not score homepage form absence as a defect.
  if (!/(contact|enquir|quote|book|appointment|call now|get started|request|get in touch|call us|contact us)/i.test(visibleText) && !hasContactPath && !hasDirectContact) add("clear_cta", "No clear enquiry or contact path was detected on the homepage", "medium", 10);
  if (!hasDirectContact && !hasContactPath) add("direct_contact", "No direct contact details or contact-page link were detected on the homepage", "medium", 8);
  if (!/<link[^>]+rel=["']canonical["']/i.test(html)) add("canonical", "No canonical URL declaration was detected on the homepage", "low", 6);
  if (!/<h1\b/i.test(html)) add("h1", "No primary H1 heading was detected", "medium", 8);
  if (!/<meta[^>]+property=["']og:title["']/i.test(html)) add("open_graph", "No Open Graph title was detected for social sharing", "low", 4);
  if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html) || /<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']robots["']/i.test(html)) add("noindex", "Homepage declares noindex and may be excluded from search indexing", "high", 20);
  const images = [...html.matchAll(/<img\b([^>]*)>/gi)];
  if (images.length && images.filter(img => /\balt=["'][^"']+["']/i.test(img[1])).length / images.length < 0.8) add("image_alt", "Some homepage images appear to lack descriptive alternative text", "low", 6);
  const score = Math.min(100, findings.reduce((n, f) => n + f.points, 0));
  const aeo = auditAeo(html, visibleText);
  if (contactUrl && (!email || !phone)) {
    try {
      const extra = await inspectContactPage(contactUrl, current);
      email = email || extra.email;
      phone = phone || extra.phone;
    } catch {}
  }
  return {
    finalUrl: current, httpStatus: response.status, title, metaDescription: description.slice(0, 500),
    email, phone, contactUrl,
    findings, score, aeoScore: aeo.score, aeoFindings: aeo.findings, schemaTypesDetected: aeo.schemaTypesDetected,
    text: visibleText
  };
}

function businessNameFromResult(item, url) {
  const raw = String(item.title || "").split(/[|–—-]/)[0].trim();
  if (raw.length >= 3 && raw.length <= 120) return raw;
  return url.hostname.replace(/^www\./, "").split(".")[0].replace(/[-_]/g, " ");
}

function isBusinessWebsiteResult(item, url, segment, market) {
  const host = String(url.hostname || "").toLowerCase().replace(/^www\./, "");
  const title = String(item?.title || "").replace(/\s+/g, " ").trim();
  const snippet = String(item?.content || "").replace(/\s+/g, " ").slice(0, 1200);
  const path = String(url.pathname || "/").toLowerCase();
  const text = title + " " + snippet;
  if (!host || /\.(gov|mil)$/i.test(host)) return false;
  if (/^(search results?|results? for|directory|business directory|company listings?|jobs? board|careers?)\b/i.test(title)) return false;
  if (/\b(top\s+\d+|best\s+\d+|business directory|company directory|company listings?|reviews? of|compare prices|hotel deals|flight deals|booking portal|job board|marketplace)\b/i.test(title)) return false;
  if (/\b(search results|business directory|company directory|hotel deals|flight deals|price comparison|booking portal|job board|marketplace)\b/i.test(text)) return false;
  if (/\/(directory|category|search|blog|article|listing|jobs?|tag|page)(\/|$)/i.test(path)) return false;
  const segmentSignals = {
    home_services: /\b(plumb(?:er|ing)?|hvac|heating|air conditioning|electrician|electrical|roofing|roofer|cleaning|pest control|handyman|home repair|drain|garage door|landscap(?:e|ing)|painting)\b/i,
    coaching: /\b(coach(?:ing)?|tutor(?:ing)?|training|academy|institute|learning|education|test prep|career development)\b/i,
    professional_services: /\b(account(?:ing|ant)?|consult(?:ing|ant)|architect(?:ure)?|law firm|legal services|design studio|marketing agency|business advisory|financial advisory|bookkeeping)\b/i,
    hospitality: /\b(hotel|inn|resort|guesthouse|homestay|bed and breakfast|tour operator|restaurant|travel company|lodging|accommodation)\b/i,
    ecommerce: /\b(online store|shop|e-?commerce|retail brand|products|catalogue|catalog|storefront)\b/i
  };
  if (!segmentSignals[segment] || !segmentSignals[segment].test(text)) return false;
  if (market === "india") {
    const indiaSignal = /\b(india|indian|mumbai|delhi|new delhi|bengaluru|bangalore|chennai|hyderabad|pune|kolkata|ahmedabad|jaipur|surat|lucknow|kanpur|nagpur|indore|bhopal|patna|ranchi|dhanbad|jamshedpur|kochi|coimbatore|noida|gurugram|gurgaon|ghaziabad|faridabad|thane|vadodara|visakhapatnam|mysuru|trivandrum|thiruvananthapuram)\b/i.test(text);
    if (!indiaSignal && !host.endsWith(".in") && !host.endsWith(".co.in")) return false;
  }
  return title.length >= 3 && title.length <= 160;
}

export function isRelevantBusinessHomepage(candidate, audit) {
  const website = safePublicUrl(candidate?.website || "");
  if (!website) return false;
  const host = website.hostname.toLowerCase().replace(/^www\./, "");
  const title = String(audit?.title || "").toLowerCase();
  const body = String(audit?.text || "").toLowerCase();
  if (body.length < 100) return false;
  const combined = title + " " + body;
  const segmentPatterns = {
    home_services: [/\bplumb(?:er|ing)?|drain(?:age)?\b/i, /\bhvac|heating|air conditioning\b/i, /\belectric(?:ian|al)|wiring\b/i, /\broof(?:ing|er)|gutter\b/i, /\bcleaning|pest control\b/i, /\bhandyman|home repair|garage door\b/i, /\blandscap(?:e|ing)|painting\b/i],
    coaching: [/\bcoach(?:ing)?\b/i, /\btutor(?:ing)?|test prep\b/i, /\btraining|academy|institute\b/i, /\bcourse|classes|learning program\b/i, /\bcareer development|professional development\b/i],
    professional_services: [/\baccount(?:ing|ant)|bookkeeping|tax preparation\b/i, /\bconsult(?:ing|ant)|business advisory\b/i, /\barchitect(?:ure)?|engineering firm\b/i, /\blaw firm|legal services|attorney\b/i, /\bmarketing agency|design studio|branding\b/i, /\bfinancial advisory|wealth management\b/i],
    hospitality: [/\bhotel|inn|resort|guesthouse|homestay\b/i, /\brestaurant|cafe|dining|catering\b/i, /\btour operator|travel company|guided tour\b/i, /\bbed and breakfast|lodging|accommodation\b/i],
    ecommerce: [/\be-?commerce|online store|shop online\b/i, /\bshopping cart|add to cart|checkout\b/i, /\bproduct catalog(?:ue)?|product collection\b/i, /\bshipping|returns policy|order tracking\b/i]
  };
  const patterns = segmentPatterns[candidate?.segment];
  if (!patterns) return false;
  const matches = patterns.filter(pattern => pattern.test(combined)).length;
  const titleMatch = patterns.some(pattern => pattern.test(title));
  if (!titleMatch && matches < 2) return false;
  if (!/\b(contact|about|services?|our team|locations?|address|call|quote|book|appointment|pricing|hours)\b/i.test(body)) return false;

  const indiaEvidence = /\b(india|indian|mumbai|delhi|new delhi|bengaluru|bangalore|chennai|hyderabad|pune|kolkata|ahmedabad|jaipur|surat|lucknow|kanpur|nagpur|indore|bhopal|patna|ranchi|dhanbad|jamshedpur|kochi|coimbatore|noida|gurugram|gurgaon|ghaziabad|faridabad|thane|vadodara|visakhapatnam|mysuru|trivandrum|thiruvananthapuram)\b/i.test(combined);
  const indiaDomain = host.endsWith(".in") || host.endsWith(".co.in");
  if (candidate.market === "india" && !indiaDomain && !indiaEvidence) return false;

  const internationalEvidence = /\b(united states|usa|united kingdom|uk|canada|australia|new zealand|united arab emirates|uae|dubai|abu dhabi|london|manchester|toronto|vancouver|sydney|melbourne|auckland|wellington|new york|houston|dallas|austin|oklahoma city|columbus|chicago|los angeles|san francisco|seattle|denver|miami|boston|atlanta|phoenix|tampa|orlando)\b/i.test(combined);
  const internationalDomain = /\.(uk|co\.uk|ca|com\.au|au|co\.nz|nz|ae)$/i.test(host);
  if (candidate.market === "international" && (indiaDomain || (!internationalEvidence && !internationalDomain))) return false;
  return true;
}

function segmentOffer(segment, findings, aeoFindings = []) {
  const keys = findings.map(f => f.key);
  const actionableAeoFindings = aeoFindings.filter(f => Number(f.points) > 0);
  if (actionableAeoFindings.length >= 3) return "AI Search (AEO) Readiness & SEO Foundations";
  if (keys.includes("clear_cta") || keys.includes("contact_form") || keys.includes("direct_contact")) {
    if (segment === "coaching") return "Admission Enquiry Conversion Setup";
    if (segment === "ecommerce") return "Product Page SEO & Conversion Improvements";
    if (segment === "hospitality") return "Booking Enquiry & Local Search Improvements";
    if (segment === "professional_services") return "Professional Services Lead-Generation Fix";
    return "Website Enquiry & Quote Conversion Fix";
  }
  if (keys.includes("mobile_viewport") || keys.includes("https")) return "Website Reliability & Mobile Fix";
  return "Website Conversion Audit and Improvement";
}

function makeProblemSummary(findings) {
  if (!findings.length) return "No high-confidence homepage issue detected in this limited automated check. Manual review is required before outreach.";
  return findings.slice(0, 4).map(f => f.label).join("; ");
}

function decodeSearchHtml(value) {
  return String(value || "").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#x27;|&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&nbsp;/g," ");
}
export function extractSearchResults(html, source) {
  const text=String(html||"");
  const found=[];
  if(source==="ddg"){
    for(const m of text.matchAll(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
      let href=decodeSearchHtml(m[1]);try{const u=new URL(href);const redirect=u.searchParams.get("uddg");if(redirect)href=decodeURIComponent(redirect);}catch{}
      found.push({url:href,title:decodeSearchHtml(m[2].replace(/<[^>]*>/g," ")),content:""});
    }
  } else {
    for(const m of text.matchAll(/<item>([\s\S]*?)<\/item>/gi)){
      const block=m[1],link=(block.match(/<link>([\s\S]*?)<\/link>/i)||[])[1]||"",title=(block.match(/<title>([\s\S]*?)<\/title>/i)||[])[1]||"",desc=(block.match(/<description>([\s\S]*?)<\/description>/i)||[])[1]||"";
      found.push({url:decodeSearchHtml(link.replace(/<!\[CDATA\[|\]\]>/g,"").trim()),title:decodeSearchHtml(title.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]*>/g," ")),content:decodeSearchHtml(desc.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]*>/g," "))});
    }
  }
  return found;
}
export async function searchPublicWebFallback(query) {
  const headers={"user-agent":"Mozilla/5.0 (compatible; BusinessFixBot/1.0; +https://businessfix-ai-preview.pages.dev)","accept":"text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8"};
  const attempts=[
    {source:"ddg",url:"https://html.duckduckgo.com/html/?q="+encodeURIComponent(query)},
    {source:"bing",url:"https://www.bing.com/search?format=rss&q="+encodeURIComponent(query)}
  ];
  const errors=[];
  for(const attempt of attempts){
    try{
      const response=await fetch(attempt.url,{headers,signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const results=extractSearchResults(await response.text(),attempt.source).filter(x=>x.url);
      if(results.length)return {source:attempt.source,results:results.slice(0,12)};
      errors.push(attempt.source+": no parseable results");
    }catch(error){errors.push(attempt.source+": "+String(error?.message||error).slice(0,100));}
  }
  throw new Error("Free public search temporarily unavailable ("+errors.join("; ")+"). Retry later; no paid search API is configured.");
}

export async function runBusinessDiscovery(env, input = {}) {
  const market = ["india", "international", "both"].includes(input.market) ? input.market : "both";
  const allowedSegments = ["home_services", "coaching", "professional_services", "hospitality", "ecommerce"];
  const segments = Array.isArray(input.segments) ? [...new Set(input.segments.filter(s => allowedSegments.includes(s)))] : allowedSegments;
  if (!segments.length) throw new Error("Select at least one supported business segment.");
  const regions = market === "india" ? [{ market: "india", label: "India" }]
    : market === "international" ? [{ market: "international", label: "international markets" }]
    : [{ market: "india", label: "India" }, { market: "international", label: "international markets" }];
  const queries = [];
  const segmentQueries = {
    home_services: "independent plumbing HVAC electrical cleaning roofing home repair service companies",
    coaching: "independent coaching tutoring training centres academies institutes",
    professional_services: "small accounting consulting architecture design marketing professional service firms",
    hospitality: "independent hotels guesthouses homestays tour operators hospitality businesses",
    ecommerce: "independent ecommerce brands online stores small retail businesses"
  };
  for (const region of regions) for (const segment of segments) {
    const service = segmentQueries[segment];
    queries.push({ region: region.market, segment, query: region.market === "india"
      ? service + " official business website contact enquiry India -directory -marketplace -jobs -reviews"
      : service + " official small business website contact in the United States United Kingdom Canada Australia New Zealand and UAE -directory -marketplace -jobs -reviews" });
  }
  const candidates = new Map();
  const diagnostics = [];
  for (const item of queries) {
    try {
      const search = await searchPublicWebFallback(item.query);
      let accepted = 0;
      for (const result of search.results) {
        const parsed = safePublicUrl(result.url);
        if (!parsed || !isBusinessWebsiteResult(result, parsed, item.segment, item.region)) continue;
        const website = parsed.origin + "/";
        const key = parsed.hostname;
        if (candidates.has(key)) continue;
        candidates.set(key, { name: businessNameFromResult(result, parsed), website, sourceUrl: result.url, segment: item.segment, market: item.region, snippet: String(result.content || "").slice(0, 1200) });
        accepted++;
      }
      diagnostics.push({ segment: item.segment, market: item.region, provider: search.source, results: search.results.length, candidates: accepted });
    } catch (error) {
      diagnostics.push({ segment: item.segment, market: item.region, error: String(error?.message || error).slice(0, 160) });
    }
  }

  // Rotate across every market/segment group so early search queries cannot consume the entire audit budget.
  const candidateGroups = new Map();
  for (const candidate of candidates.values()) {
    const groupKey = candidate.market + ":" + candidate.segment;
    if (!candidateGroups.has(groupKey)) candidateGroups.set(groupKey, []);
    candidateGroups.get(groupKey).push(candidate);
  }
  const selectedCandidates = [];
  while (selectedCandidates.length < 12 && [...candidateGroups.values()].some(group => group.length)) {
    for (const group of candidateGroups.values()) {
      if (group.length && selectedCandidates.length < 12) selectedCandidates.push(group.shift());
    }
  }

  let audited = 0, saved = 0, rejectedAfterAudit = 0;
  const samples = [];
  for (const candidate of selectedCandidates) {
    try {
      const audit = await inspectPage(candidate.website);
      audited++;
      if (!isRelevantBusinessHomepage(candidate, audit)) {
        rejectedAfterAudit++;
        if (samples.length < 12) samples.push({ name: candidate.name, website: candidate.website, rejected: "Homepage did not confirm the selected service category or target market." });
        continue;
      }
      const findings = audit.findings;
      const summary = makeProblemSummary(findings);
      const id = crypto.randomUUID();
      const result = await env.DB.prepare(
        "INSERT INTO business_leads (id,business_name,website_url,segment,market,source_url,public_email,contact_url,phone_number,audit_score,seo_score,aeo_score,aeo_findings_json,problem_summary,findings_json,recommended_offer,status,qualification_status,last_audited_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'discovered','homepage_verified',CURRENT_TIMESTAMP) ON CONFLICT(website_url) DO UPDATE SET business_name=excluded.business_name,source_url=excluded.source_url,public_email=COALESCE(excluded.public_email,business_leads.public_email),contact_url=COALESCE(excluded.contact_url,business_leads.contact_url),phone_number=COALESCE(excluded.phone_number,business_leads.phone_number),audit_score=excluded.audit_score,seo_score=excluded.seo_score,aeo_score=excluded.aeo_score,aeo_findings_json=excluded.aeo_findings_json,problem_summary=excluded.problem_summary,findings_json=excluded.findings_json,recommended_offer=excluded.recommended_offer,status=CASE WHEN business_leads.status IN ('not_a_fit','outreach_draft') THEN 'discovered' ELSE business_leads.status END,qualification_status='homepage_verified',last_audited_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP RETURNING id"
      ).bind(id,candidate.name,candidate.website,candidate.segment,candidate.market,candidate.sourceUrl,audit.email || null,audit.contactUrl || null,audit.phone || null,audit.score,100-audit.score,audit.aeoScore,JSON.stringify(audit.aeoFindings),summary,JSON.stringify(findings),segmentOffer(candidate.segment,findings,audit.aeoFindings)).first();
      const leadId = result?.id || id;
      await env.DB.prepare("INSERT INTO business_audits (id,business_id,http_status,page_title,meta_description,score,findings_json) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),leadId,audit.httpStatus,audit.title,audit.metaDescription,audit.score,JSON.stringify(findings)).run();
      saved++;
      if (samples.length < 12) samples.push({ name: candidate.name, website: candidate.website, score: audit.score, findings: findings.length });
    } catch (error) {
      if (samples.length < 12) samples.push({ name: candidate.name, website: candidate.website, error: String(error?.message || error).slice(0, 140) });
    }
  }
  const runId = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO business_discovery_runs (id,market,segments_json,businesses_found,websites_audited,leads_saved,summary_json) VALUES (?,?,?,?,?,?,?)")
    .bind(runId,market,JSON.stringify(segments),candidates.size,audited,saved,JSON.stringify({ diagnostics, samples, rejectedAfterAudit })).run();
  await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,summary,details) VALUES ('business_discovery_run','business','Business discovery completed',?)")
    .bind(JSON.stringify({ market, segments, businessesFound: candidates.size, audited, saved, rejectedAfterAudit })).run();
  return { runId, market, segments, businessesFound: candidates.size, websitesAudited: audited, leadsSaved: saved, rejectedAfterAudit, diagnostics, samples };
}

export async function runPageSpeedAudit(env, businessId) {
  const lead = await env.DB.prepare("SELECT id,business_name,website_url,qualification_status FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("Run homepage business-fit verification before a PageSpeed test.");
  const website = safePublicUrl(lead.website_url);
  if (!website) throw new Error("The saved website URL is not a valid public HTTP(S) address.");

  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", website.toString());
  endpoint.searchParams.set("strategy", "mobile");
  for (const category of ["performance", "accessibility", "best-practices", "seo"]) endpoint.searchParams.append("category", category);
  if (env.PAGESPEED_API_KEY) endpoint.searchParams.set("key", env.PAGESPEED_API_KEY);

  const response = await fetch(endpoint.toString(), {
    headers: { "accept": "application/json" },
    signal: AbortSignal.timeout(35000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = String(payload?.error?.message || "Google PageSpeed Insights could not complete this test.").slice(0, 220);
    throw new Error(response.status === 429 ? "PageSpeed quota reached. Try again later or configure a Google PageSpeed API key. " + detail : detail);
  }

  const lighthouse = payload.lighthouseResult || {};
  const categories = lighthouse.categories || {};
  const score = key => Number.isFinite(categories[key]?.score) ? Math.round(categories[key].score * 100) : null;
  const auditValue = key => {
    const item = lighthouse.audits?.[key];
    return item && item.score !== null && item.score !== undefined ? {
      title: String(item.title || key).slice(0, 140),
      displayValue: String(item.displayValue || "").slice(0, 100),
      score: Math.round(Number(item.score) * 100)
    } : null;
  };
  const labMetrics = {};
  for (const key of ["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"]) {
    const value = auditValue(key);
    if (value) labMetrics[key] = value;
  }
  const field = payload.loadingExperience?.metrics || payload.originLoadingExperience?.metrics || {};
  const fieldMetrics = {};
  for (const [key, label] of [
    ["LARGEST_CONTENTFUL_PAINT_MS", "LCP"],
    ["INTERACTION_TO_NEXT_PAINT", "INP"],
    ["CUMULATIVE_LAYOUT_SHIFT_SCORE", "CLS"],
    ["FIRST_CONTENTFUL_PAINT_MS", "FCP"],
    ["EXPERIMENTAL_TIME_TO_FIRST_BYTE", "TTFB"]
  ]) {
    const metric = field[key];
    if (metric && Number.isFinite(metric.percentile)) fieldMetrics[label] = {
      percentile: metric.percentile,
      category: String(metric.category || "UNKNOWN")
    };
  }
  const opportunities = Object.values(lighthouse.audits || {})
    .filter(item => item && item.score !== null && item.score !== undefined && Number(item.score) < 0.9 &&
      (Number(item.details?.overallSavingsMs || 0) > 0 || item.details?.type === "opportunity"))
    .sort((a,b) => Number(b.details?.overallSavingsMs || 0) - Number(a.details?.overallSavingsMs || 0))
    .slice(0,5)
    .map(item => ({
      title: String(item.title || "Improvement opportunity").slice(0,140),
      displayValue: String(item.displayValue || "").slice(0,100),
      savingsMs: Math.round(Number(item.details?.overallSavingsMs || 0))
    }));
  const result = {
    businessId,
    businessName: lead.business_name,
    website: website.toString(),
    strategy: "mobile",
    testedAt: new Date().toISOString(),
    scores: {
      performance: score("performance"),
      accessibility: score("accessibility"),
      bestPractices: score("best-practices"),
      seo: score("seo")
    },
    labMetrics,
    fieldMetrics,
    fieldDataAvailable: Object.keys(fieldMetrics).length > 0,
    opportunities,
    reportUrl: String(lighthouse.finalDisplayedUrl || website.toString())
  };
  await env.DB.prepare("INSERT INTO business_audits (id,business_id,http_status,page_title,meta_description,score,findings_json) VALUES (?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), businessId, 200, "Google PageSpeed Insights · Mobile", "", result.scores.performance ?? 0,
      JSON.stringify({ type: "pagespeed", ...result })).run();
  return result;
}

export async function auditBusinessWebsite(env, businessId) {
  const lead = await env.DB.prepare("SELECT * FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  const audit = await inspectPage(lead.website_url);
  await env.DB.prepare("INSERT INTO business_audits (id,business_id,http_status,page_title,meta_description,score,findings_json) VALUES (?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),businessId,audit.httpStatus,audit.title,audit.metaDescription,audit.score,JSON.stringify(audit.findings)).run();
  const qualified = isRelevantBusinessHomepage({ website: lead.website_url, segment: lead.segment, market: lead.market }, audit);
  if (!qualified) {
    const reason = "Homepage did not confirm the saved business category and target market. Rejected by qualification review.";
    await env.DB.prepare("UPDATE business_leads SET qualification_status='rejected',status='not_a_fit',problem_summary=?,last_audited_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(reason,businessId).run();
    return { businessId, businessName: lead.business_name, website: lead.website_url, qualified: false, qualificationStatus: "rejected", rejectionReason: reason, ...audit };
  }
  await env.DB.prepare("UPDATE business_leads SET qualification_status='homepage_verified',status=CASE WHEN status IN ('not_a_fit','outreach_draft') THEN 'discovered' ELSE status END,public_email=COALESCE(?,public_email),contact_url=COALESCE(?,contact_url),phone_number=COALESCE(?,phone_number),audit_score=?,seo_score=?,aeo_score=?,aeo_findings_json=?,problem_summary=?,findings_json=?,recommended_offer=?,last_audited_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .bind(audit.email || null,audit.contactUrl || null,audit.phone || null,audit.score,100-audit.score,audit.aeoScore,JSON.stringify(audit.aeoFindings),makeProblemSummary(audit.findings),JSON.stringify(audit.findings),segmentOffer(lead.segment,audit.findings,audit.aeoFindings),businessId).run();
  return { businessId, businessName: lead.business_name, website: lead.website_url, qualified: true, qualificationStatus: "homepage_verified", ...audit };
}

export async function createBusinessWhatsAppDraft(env, businessId) {
  const lead = await env.DB.prepare("SELECT * FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("This prospect has not passed homepage business-fit verification. Re-audit it before preparing WhatsApp outreach.");
  if (!lead.phone_number) throw new Error("No publicly listed business phone or WhatsApp number was detected. Verify a number manually first.");
  const existing = await env.DB.prepare("SELECT id,recipient,subject,body,status,created_at FROM business_outreach_drafts WHERE business_id=? AND channel='whatsapp' ORDER BY created_at DESC LIMIT 1").bind(businessId).first();
  if (existing && existing.status !== "blocked_unverified_prospect") return { id:existing.id, businessId, phone:existing.recipient, body:existing.body, status:existing.status, createdAt:existing.created_at, reused:true, whatsappOptIn:!!lead.whatsapp_opt_in, requiresOwnerReview:true };
  if (existing?.status === "blocked_unverified_prospect") await env.DB.prepare("UPDATE business_outreach_drafts SET status='superseded' WHERE id=?").bind(existing.id).run();
  const aeo = JSON.parse(lead.aeo_findings_json || "[]").filter(f => Number(f.points) > 0);
  const website = JSON.parse(lead.findings_json || "[]");
  const body = "Hello " + lead.business_name + ", I reviewed your public website " + lead.website_url + ". A limited check found potential improvements in website discovery and AI answer readiness: " +
    aeo.slice(0,2).map(f => f.label).join("; ") + (website.length ? ". I also noticed: " + website.slice(0,2).map(f => f.label).join("; ") : "") +
    ". AEO (Answer Engine Optimization) helps make useful business information clearer and easier for answer engines to interpret, alongside sound SEO foundations. It cannot guarantee AI citations or rankings. Would you like a short, no-obligation improvement plan?";
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO business_outreach_drafts (id,business_id,channel,recipient,subject,body,status) VALUES (?,?, 'whatsapp',?,?,?,'draft')")
    .bind(id,businessId,lead.phone_number,"AEO and website improvement proposal",body).run();
  await env.DB.prepare("INSERT INTO business_channel_events (id,business_id,channel,event_type,recipient,status,details_json) VALUES (?,?, 'whatsapp','draft_created',?,'draft','{}')")
    .bind(crypto.randomUUID(),businessId,lead.phone_number).run();
  return { id, businessId, phone: lead.phone_number, body, whatsappOptIn: !!lead.whatsapp_opt_in, status: "draft", requiresOwnerReview: true };
}

export async function setBusinessWhatsAppConsent(env, businessId, input = {}) {
  const lead = await env.DB.prepare("SELECT id,phone_number,whatsapp_opt_in,qualification_status FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (!lead.phone_number) throw new Error("A verified WhatsApp number is required before recording consent.");

  if (input.optedIn === false) {
    if (input.confirmed !== true) throw new Error("Confirm that WhatsApp permission has been withdrawn.");
    await env.DB.prepare("UPDATE business_leads SET whatsapp_opt_in=0,whatsapp_opt_in_source=NULL,whatsapp_opt_in_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(businessId).run();
    await env.DB.prepare("INSERT INTO business_channel_events (id,business_id,channel,event_type,recipient,status,details_json) VALUES (?,?, 'whatsapp','opt_out_recorded',?,'revoked',?)")
      .bind(crypto.randomUUID(),businessId,lead.phone_number,JSON.stringify({source:String(input.consentSource || "Owner revoked consent").slice(0,240)})).run();
    return { businessId, whatsappOptIn: false, phone: lead.phone_number };
  }

  if (input.optedIn !== true || input.confirmed !== true) throw new Error("Consent can only be recorded after you confirm that the business explicitly opted in to WhatsApp messages.");
  const source = String(input.consentSource || "").trim().slice(0, 240);
  if (source.length < 5) throw new Error("Record where and when the business gave permission.");
  await env.DB.prepare("UPDATE business_leads SET whatsapp_opt_in=1,whatsapp_opt_in_source=?,whatsapp_opt_in_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .bind(source,businessId).run();
  await env.DB.prepare("INSERT INTO business_channel_events (id,business_id,channel,event_type,recipient,status,details_json) VALUES (?,?, 'whatsapp','opt_in_recorded',?,'verified',?)")
    .bind(crypto.randomUUID(),businessId,lead.phone_number,JSON.stringify({source})).run();
  return { businessId, whatsappOptIn: true, phone: lead.phone_number };
}

export function buildBusinessWhatsAppApprovalPayload(env, lead, draft) {
  const aeo = JSON.parse(lead.aeo_findings_json || "[]").filter(f => Number(f.points) > 0);
  const summary = aeo.slice(0,2).map(f => f.label).join("; ") || "AI answer readiness improvements";
  return {
    channel: "whatsapp",
    businessId: String(lead.id),
    businessName: String(lead.business_name),
    draftId: String(draft.id),
    recipient: String(lead.phone_number),
    websiteUrl: String(lead.website_url),
    summary,
    recommendedOffer: String(lead.recommended_offer || "Website and AEO improvement plan"),
    templateName: String(env.WHATSAPP_TEMPLATE_NAME || ""),
    templateLanguage: String(env.WHATSAPP_TEMPLATE_LANGUAGE || "en"),
    phoneNumberId: String(env.WHATSAPP_PHONE_NUMBER_ID || ""),
    graphApiVersion: String(env.WHATSAPP_GRAPH_API_VERSION || "v27.0"),
    consentSource: String(lead.whatsapp_opt_in_source || ""),
    consentAt: String(lead.whatsapp_opt_in_at || "")
  };
}

export async function sendBusinessWhatsAppTemplate(env, businessId, expectedPayload = null, approvalId = null) {
  const lead = await env.DB.prepare("SELECT * FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("This prospect has not passed homepage business-fit verification. Re-audit it before sending WhatsApp outreach.");
  if (!lead.phone_number || Number(lead.whatsapp_opt_in) !== 1 || !lead.whatsapp_opt_in_source) throw new Error("WhatsApp sending is blocked until explicit opt-in is recorded and verified.");
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_TEMPLATE_NAME) throw new Error("Configure WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and an approved WHATSAPP_TEMPLATE_NAME in Cloudflare secrets first.");
  if (expectedPayload) {
    const draft = await env.DB.prepare("SELECT id,business_id,channel,recipient,status FROM business_outreach_drafts WHERE id=? AND business_id=? AND channel='whatsapp' LIMIT 1").bind(expectedPayload.draftId,businessId).first();
    if (!draft || draft.status !== "draft" || draft.recipient !== lead.phone_number) throw new Error("The WhatsApp draft changed or is no longer sendable. Request a fresh approval.");
    const currentSnapshot = buildBusinessWhatsAppApprovalPayload(env,lead,draft);
    if (JSON.stringify(currentSnapshot) !== JSON.stringify(expectedPayload)) throw new Error("The WhatsApp recipient, consent record or approved template details changed. Request a fresh approval.");
  }

  const aeo = JSON.parse(lead.aeo_findings_json || "[]").filter(f => Number(f.points) > 0);
  const summary = aeo.slice(0,2).map(f => f.label).join("; ") || "AI answer readiness improvements";
  const version = env.WHATSAPP_GRAPH_API_VERSION || "v27.0";

  // The partial unique index makes this lock atomic across concurrent requests.
  // Keep ambiguous attempts locked: Meta may have accepted a message even if the
  // network response was lost. Manual reconciliation is safer than duplicate contact.
  const attemptId = crypto.randomUUID();
  const lock = await env.DB.prepare("INSERT OR IGNORE INTO business_channel_events (id,business_id,channel,event_type,recipient,status,details_json) VALUES (?,?, 'whatsapp','send_started',?,'pending',?)")
    .bind(attemptId,businessId,lead.phone_number,JSON.stringify({approvalId,draftId:expectedPayload?.draftId||null})).run();
  if (Number(lock.meta?.changes || 0) !== 1) throw new Error("A WhatsApp message is already sending or was previously accepted for this business.");

  const failAttempt = async (details) => {
    await env.DB.prepare("UPDATE business_channel_events SET event_type='send_failed',status='failed',details_json=? WHERE id=?")
      .bind(JSON.stringify(details).slice(0,2000),attemptId).run();
  };

  try {
    const response = await fetch("https://graph.facebook.com/" + version + "/" + env.WHATSAPP_PHONE_NUMBER_ID + "/messages", {
      method: "POST",
      headers: { "authorization": "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: lead.phone_number,
        type: "template",
        template: {
          name: env.WHATSAPP_TEMPLATE_NAME,
          language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
          components: [{ type: "body", parameters: [
            { type: "text", text: String(lead.business_name).slice(0,256) },
            { type: "text", text: String(lead.website_url).slice(0,256) },
            { type: "text", text: summary.slice(0,256) },
            { type: "text", text: String(lead.recommended_offer || "Website and AEO improvement plan").slice(0,256) }
          ] }]
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const details = {httpStatus:response.status,error:payload.error?.message || "WhatsApp API rejected the request"};
      // A 5xx may occur after provider-side acceptance; retain the lock in that case.
      if (response.status < 500) await failAttempt(details);
      throw new Error(response.status >= 500
        ? "WhatsApp provider returned a server error. Delivery status is uncertain; check Meta message history before retrying."
        : "WhatsApp API send failed: " + String(details.error || "Check template approval, token, phone number ID and recipient format").slice(0,180));
    }
    const messageId = payload.messages?.[0]?.id || null;
    const eventUpdate=env.DB.prepare("UPDATE business_channel_events SET event_type='message_accepted',provider_message_id=?,status='accepted',details_json=? WHERE id=?")
      .bind(messageId,JSON.stringify({provider:"Meta WhatsApp Cloud API",approvalId,draftId:expectedPayload?.draftId||null}),attemptId);
    const leadUpdate=env.DB.prepare("UPDATE business_leads SET status='contacted',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(businessId);
    if(approvalId){
      await env.DB.batch([eventUpdate,leadUpdate,env.DB.prepare("UPDATE business_outreach_drafts SET status='sent',approved_at=CURRENT_TIMESTAMP,sent_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'").bind(expectedPayload.draftId),env.DB.prepare("UPDATE agent_approvals SET execution_status='executed',execution_completed_at=CURRENT_TIMESTAMP,execution_result_json=? WHERE id=? AND execution_status='started'").bind(JSON.stringify({messageId,recipient:lead.phone_number}),approvalId),env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details) VALUES ('business_whatsapp_sent','business',?,?,?)").bind(businessId,"BusinessFix WhatsApp template accepted by Meta",JSON.stringify({recipient:lead.phone_number,messageId,approvalId}))]);
    }else{
      await eventUpdate.run();
      await leadUpdate.run();
    }
    return { businessId, phone: lead.phone_number, messageId, status: "accepted_by_provider" };
  } catch (error) {
    const current = await env.DB.prepare("SELECT event_type FROM business_channel_events WHERE id=?").bind(attemptId).first();
    if (current?.event_type === "send_started") {
      await env.DB.prepare("UPDATE business_channel_events SET status='uncertain',details_json=? WHERE id=?")
        .bind(JSON.stringify({error:String(error?.message || error).slice(0,500),approvalId,draftId:expectedPayload?.draftId||null,nextStep:"Reconcile delivery with Meta before retrying; this lock intentionally blocks a duplicate."}),attemptId).run();
      throw new Error("WhatsApp delivery status is uncertain. Do not retry until the Meta message history is checked.");
    }
    throw error;
  }
}

export async function createBusinessOutreachDraft(env, businessId) {
  const lead = await env.DB.prepare("SELECT * FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("This prospect has not passed homepage business-fit verification. Re-audit it before preparing email outreach.");
  if (Number(lead.email_suppressed || 0) === 1) throw new Error("Email outreach is suppressed for this contact (" + String(lead.email_suppression_reason || "recipient preference") + "). Do not prepare another email draft.");
  if (lead.public_email && !isValidPublicEmail(lead.public_email, lead.website_url)) {
    await env.DB.prepare("UPDATE business_leads SET public_email=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(businessId).run();
    lead.public_email = null;
  }
  const findings = JSON.parse(lead.findings_json || "[]");
  const aeoFindings = JSON.parse(lead.aeo_findings_json || "[]");
  const actionableAeoFindings = aeoFindings.filter(f => Number(f.points) > 0);
  const existing = await env.DB.prepare("SELECT id,recipient,subject,body,status,created_at FROM business_outreach_drafts WHERE business_id=? AND channel='email' ORDER BY created_at DESC LIMIT 1").bind(businessId).first();
  if (existing) {
    if (existing.recipient && !isValidPublicEmail(existing.recipient, lead.website_url)) {
      await env.DB.prepare("UPDATE business_outreach_drafts SET recipient=NULL,status='blocked_invalid_recipient' WHERE id=?").bind(existing.id).run();
      return { id:existing.id, businessId, recipient:null, subject:existing.subject, body:existing.body, status:"blocked_invalid_recipient", createdAt:existing.created_at, reused:true, requiresOwnerReview:true };
    }
    // A contact page may reveal a valid public email after the first draft was created.
    // Refresh only an unsent draft with no recipient; never alter a sent/queued message.
    if ((existing.status === "draft" && !existing.recipient && lead.public_email) ||
        (existing.status === "blocked_invalid_recipient" && lead.public_email)) {
      await env.DB.prepare("UPDATE business_outreach_drafts SET recipient=?,status='draft' WHERE id=?")
        .bind(lead.public_email, existing.id).run();
      existing.recipient = lead.public_email;
      existing.status = "draft";
    }
    if (existing.status !== "blocked_unverified_prospect") return { id:existing.id, businessId, recipient:existing.recipient, subject:existing.subject, body:existing.body, status:existing.status, createdAt:existing.created_at, reused:true, requiresOwnerReview:existing.status==="draft" };
    await env.DB.prepare("UPDATE business_outreach_drafts SET status='superseded' WHERE id=?").bind(existing.id).run();
  }
  if (!findings.length && !actionableAeoFindings.length) throw new Error("No actionable website or AI answer-readiness finding is recorded. Run an audit before preparing outreach.");
  const subject = "Website and AI search visibility opportunities for " + lead.business_name;
  const body = "Hello,\n\nI reviewed your public website (" + lead.website_url + ") and a limited automated check identified a few items worth reviewing:\n\nWebsite findings:\n" +
    findings.slice(0, 3).map((f, i) => (i + 1) + ". " + f.label).join("\n") +
    "\n\nAI answer readiness (AEO) observations:\n" + (actionableAeoFindings.length ? actionableAeoFindings.slice(0, 3).map((f, i) => (i + 1) + ". " + f.label).join("\n") : "No material AI answer-readiness gap was detected by this limited check.") +
    "\n\nAEO complements SEO: it focuses on making accurate, useful business information easier for AI-powered answer experiences to understand and potentially reference. It does not replace SEO, and no provider can guarantee AI citations or rankings. I can prepare a fixed-scope plan covering content clarity, entity information, relevant structured data where appropriate, FAQs and technical foundations.\n\nWould you like a short, no-obligation improvement plan?\n\nRegards,\nSanjiv Sinha";
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO business_outreach_drafts (id,business_id,recipient,subject,body,status) VALUES (?,?,?,?,?,'draft')")
    .bind(id,businessId,lead.public_email || null,subject,body).run();
  await env.DB.prepare("UPDATE business_leads SET status='outreach_draft',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(businessId).run();
  return { id, businessId, recipient: lead.public_email || null, subject, body, status: "draft", requiresOwnerReview: true };
}
