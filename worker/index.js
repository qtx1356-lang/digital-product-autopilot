import { runBusinessDiscovery, auditBusinessWebsite, createBusinessOutreachDraft, createBusinessWhatsAppDraft, setBusinessWhatsAppConsent, sendBusinessWhatsAppTemplate } from "./business-discovery.js";
const RESOURCE_CONFIG = {
  opportunities: { table: "opportunities", fields: ["title","client_name","source_url","budget","status","description","notes"] },
  proposals: { table: "proposals", fields: ["opportunity_id","client_email","application_url","contact_method","subject","body","status"] },
  clients: { table: "clients", fields: ["name","email","website","notes"] },
  projects: { table: "projects", fields: ["name","client_name","agreed_amount","due_date","status","scope","deliverable_url","progress_notes"] },
  payments: { table: "payments", fields: ["project_id","client_name","amount","due_date","status","razorpay_payment_link_id","invoice_number","invoice_url","payment_link_url"] }
};

const SESSION_TTL_SECONDS = 30 * 60;
function getJobRejectionReason(urlValue, title, content) {
  try {
    const url = new URL(urlValue);
    if (!["http:", "https:"].includes(url.protocol)) return "Invalid or unsupported source URL";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.toLowerCase().replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    const text = String((title || "") + " " + (content || "")).toLowerCase();

    // Exclude employee vacancies and region-locked roles from a freelance-only pipeline.
    const explicitFreelance = /\b(freelance|freelancer|independent contractor|contract(?:or|ual)?|project[- ]based|fixed[- ]price|gig)\b/i.test(text);
    const fullTimeRole = /\bfull[- ]time\b/i.test(text) && !explicitFreelance;
    if (fullTimeRole) return "Full-time employment role, not a freelance project";
    const latinAmericaOnly = /\b(latin america|latam|south america|central america)\b/i.test(text) &&
      /\b(only|based in|must be located|candidates? (?:must|should) be)\b/i.test(text);
    if (latinAmericaOnly) return "Applicants restricted to Latin America; not eligible for India-based freelancers";

    const badTitle = /^(search|results?\s+for|shop|products?\s*[-|:])/i.test(title || "");
    const badPath = /\/(search|shop|store|products?|catalog|category|categories|tags?|brands?)(\/|$)/i.test(path);
    const shoppingSignals = /\b(add to cart|buy now|in stock|out of stock|sku|product details|shopping cart|price match|free shipping|chest freezer|refrigerator|washing machine|air conditioner|gladiator)\b/i.test(text);
    const shoppingHost = /\b(amazon|ebay|walmart|bestbuy|homedepot|lowes|wayfair|alibaba|aliexpress)\./i.test(host);
    if (badTitle || badPath || shoppingSignals || shoppingHost) return "Shopping, product catalogue, or search-results page";

    const hiringSignals = /\b(hiring|hire|looking for|seeking|need(?:s|ing)? (?:a|an|someone|freelancer|developer|designer|editor)|freelance|freelancer|contract(?:or)?|paid project|client project|apply(?: now| today)?|job description|job opportunity|remote position|remote job|job at|position at|hourly|per hour|salary|compensation|deliverables)\b/i.test(text) ||
      (/\b(job|remote|work from home|vacancy|vacancies)\b/i.test(String(title || "")) &&
       /\b(developer|designer|editor|writer|seo|wordpress|data entry|virtual assistant|social media|marketing|graphic|video|website|article|content creator|excel|canva|thumbnail|community manager|customer service|customer support|support agent|moderator|content moderator)\b/i.test(String(title || "")));
    const roleSignals = /\b(developer|designer|editor|writer|seo|wordpress|data entry|virtual assistant|social media|marketing|graphic|video|website|article|content creator|excel|canva|thumbnail|community manager|community management|customer service|customer support|support agent|moderator|content moderator)\b/i.test(text);
    const genericTitle = /\b(job listings|jobs board|browse jobs|all jobs|job search|freelance jobs|remote jobs|career opportunities|search results)\b/i.test(title || "");
    const informationalTitle = /\b(vs\.?|versus|how to hire|how to find|what is(?: the)?|what are the|the difference|tips for|guide to|pros and cons|everything you need to know|best practices|beginner|glossary|learn \w+|blog|article|tutorial|case study|top \d+|best \d+|comparison|review of|how to become|academy|resources)\b/i.test(title || "");
    const directoryTitle = /^(the\s+)?(best|top|leading)\b.{0,100}\b(for hire|freelancers? for hire|designers? for hire|developers? for hire)\b/i.test(String(title || "").trim()) || /\b(find|hire)\s+(the\s+)?(best|top)?\s*(freelancers?|designers?|developers?)\b/i.test(String(title || "").trim());
    const directoryPath = parts.length === 0 || (parts.length === 1 && /^(jobs?|projects?|careers|opportunities|freelance|remote)$/i.test(parts[0])) ||
      (parts.length === 2 && /^(jobs?|projects?|careers|opportunities)$/i.test(parts[0]) && /^(category|search|browse|page|tag|remote|freelance|all)$/i.test(parts[1]));
    const hasKnownIndeedDetailRoute = /\/viewjob\/?$/i.test(path) &&
      (url.searchParams.has("jk") || url.searchParams.has("vjk") || url.searchParams.has("jobId"));
    const hasDetailPath = (parts.length >= 2 && !directoryPath) || hasKnownIndeedDetailRoute;

    if (genericTitle || directoryTitle || directoryPath || informationalTitle) return "Informational article, directory, roundup, or general job-search page";
    // Require hiring intent in the result title itself; article body text often contains incidental words like "hire" and "SEO".
    const explicitProjectTitle = /\b(hiring|looking for|seeking|need(?:s|ing)? (?:a|an|someone|freelancer|developer|designer|editor)|(?:developer|designer|editor|writer|freelancer|specialist|manager|assistant) (?:needed|wanted)|freelance job|paid project|project posted|job description|job opportunity|apply now|apply today|position available|contract role)\b/i.test(String(title || "")) ||
      /[$£€]\s?\d[\d,.]*(?:\s?(?:\/hr|per hour|fixed price|usd|inr))?/i.test(String(title || ""));
    if (!explicitProjectTitle) return "No explicit client hiring signal in the project title";
    if (!hiringSignals) return "No clear client hiring or paid-project language found";
    if (!roleSignals) return "No clear freelance service or job-role requirement found";
    if (!hasDetailPath && !/\b(apply(?: now| today)?|hourly|per hour|salary|compensation|job description|job opportunity|position at|hiring|job|remote|work from home|vacancy|vacancies)\b/i.test(String(title || ""))) {
      return "URL does not appear to identify an individual project page";
    }
    return null;
  } catch {
    return "Could not validate the source URL";
  }
}


function emailApplicationsInvited(content, email) {
  const text = String(content || "");
  const address = String(email || "").trim();
  if (!address || !text.toLowerCase().includes(address.toLowerCase())) return false;
  if (/^(?:no-?reply|do-?not-?reply|notifications?|mailer-daemon)@/i.test(address)) return false;
  const localPart = address.split("@")[0].toLowerCase();
  const genericMailbox = /^(?:info|support|help|sales|press|media|admin|webmaster|billing|privacy|abuse|security)$/i.test(localPart);
  const addressIndex = text.toLowerCase().indexOf(address.toLowerCase());
  const nearby = text.slice(Math.max(0, addressIndex - 520), Math.min(text.length, addressIndex + address.length + 520));
  const invitationPatterns = [
    /\bapply\s+(?:by|via|through)\s+(?:e-?mail|email address)\b/i,
    /\b(?:send|submit|email)\s+(?:(?:your|their|the)\s+)?(?:proposal|application|resume|cv|portfolio)\b.{0,180}\b(?:to|at|via)\b/i,
    /\b(?:proposal|application|resume|cv)s?\s+(?:to|via|by)\s+(?:this\s+)?e-?mail\b/i,
    /\be-?mail\b.{0,180}\b(?:proposal|application|resume|cv|portfolio|apply)\b/i,
    /\b(?:applications?|resumes?|cvs?)\s+(?:should|must|can|may)\s+be\s+(?:sent|emailed|submitted)\b/i,
    /\b(?:contact|write to|reach out to)\b.{0,140}\b(?:to apply|for (?:the )?application|with your (?:proposal|resume|cv))\b/i,
    /\b(?:send|submit)\s+(?:it|your details|your application)\s+to\b/i
  ];
  if (invitationPatterns.some(pattern => pattern.test(nearby))) return !genericMailbox;
  const contactContext = /\b(project contact|contact person|contact for this (?:job|project)|interested (?:applicants|freelancers)|for (?:this )?(?:project|role|position)|questions about (?:this )?(?:project|role)|email (?:the )?(?:client|poster|hiring manager)|reach out to)\b/i.test(nearby);
  return contactContext && !genericMailbox;
}

function extractContactDetails(content, sourceUrl) {
  const text = String(content || "");
  const emails = [...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)]
    .map(match => match[0].replace(/[.,;:]+$/, ""))
    .filter(value => !/(example\.com|domain\.com|email\.com|sentry\.io)$/i.test(value));
  const markdownLinks = [...text.matchAll(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/gi)];
  const labelledApplyLinks = markdownLinks
    .filter(match => /apply|application|submit|contact|hire|form|proposal|work with us|careers/i.test(match[1]))
    .map(match => match[2].replace(/[.,;]+$/, ""));
  const urlApplyLinks = [...text.matchAll(/https?:\/\/[^\s)\]>]+/gi)]
    .map(match => match[0].replace(/[.,;]+$/, ""))
    .filter(value => /apply|application|submit|contact|hire|form|careers/i.test(value));
  const applicationUrl = [...new Set([...labelledApplyLinks, ...urlApplyLinks])]
    .find(value => value !== sourceUrl) || "";
  const commentRequest = /\b(portfolio|sample work|work samples|samples)\b.{0,180}\b(comment|comments)\b|\b(comment|comments)\b.{0,180}\b(portfolio|sample work|work samples|samples)\b|\b(drop|post|share|leave)\b.{0,100}\b(in|under|below)\s+(the\s+)?comments?\b/i.test(text);
  const privateMessageRequest = /\b(send|message|dm|pm|contact)\b.{0,100}\b(private message|inbox|pm|dm)\b|\b(private message|inbox)\b.{0,100}\b(send|message|contact)\b/i.test(text);
  const invitedEmail = emails.find(candidate => emailApplicationsInvited(text, candidate));
  const contactMethod = commentRequest
    ? "Share portfolio or samples in the original post comments"
    : privateMessageRequest
      ? "Client says they will contact shortlisted applicants by private message"
      : invitedEmail ? "Email explicitly invited for this project" : applicationUrl ? "Application link found on source page" : "";
  const locationRestriction = /\b(\w[\w -]{0,30} only|only applicants? from|must be based in|residents? of|citizens? of)\b/i.test(text)
    ? "Possible location eligibility restriction — verify with client before applying"
    : /\b(preferably based in|preferred location|ideally based in)\b/i.test(text)
      ? "Client states a preferred location — confirm whether international applicants are accepted"
      : "";
  return { email: invitedEmail || "", applicationUrl, contactMethod, locationRestriction };
}

async function reviewNewOpportunityContacts(env, rows) {
  if (!env.TAVILY_API_KEY || !rows.length) return { checked: 0, invitedEmails: 0, failed: Math.min(rows.length, 5) };
  const batch = rows.slice(0, 5);
  try {
    const response = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
      body: JSON.stringify({ urls: batch.map(row => row.source_url), extract_depth: "advanced", format: "markdown" })
    });
    if (!response.ok) return { checked: 0, invitedEmails: 0, failed: batch.length };
    const payload = await response.json();
    const pageMap = new Map((payload.results || []).filter(item => item.url && item.raw_content).map(item => [item.url, String(item.raw_content)]));
    let invitedEmails = 0, checked = 0;
    for (const row of batch) {
      const pageText = pageMap.get(row.source_url);
      if (!pageText) continue;
      checked++;
      const contact = extractContactDetails(pageText, row.source_url);
      const block = [
        contact.email ? "Contact email (found on source page): " + contact.email : "",
        contact.email ? "Email outreach permitted (public contact on source page): yes" : "",
        contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
        contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
        contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
      ].filter(Boolean).join("\n");
      const description = (String(row.description || "").slice(0, 10000) + (block ? "\n\n" + block : "")).slice(0, 12000);
      const notes = (String(row.notes || "") + "\nContact review completed " + new Date().toISOString() +
        (contact.email ? " — explicit project email invitation verified on original listing." : " — no explicit project email invitation found on original listing.")).slice(0, 4000);
      await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ? WHERE id = ?").bind(description, notes, row.id).run();
      if (contact.email) invitedEmails++;
    }
    return { checked, invitedEmails, failed: batch.length - checked };
  } catch {
    return { checked: 0, invitedEmails: 0, failed: batch.length };
  }
}

async function findPublicContactEmail(env, title, sourceUrl) {
  if (!env.TAVILY_API_KEY || !title) return { email: "", sourceUrl: "" };
  const query = '"' + String(title).replace(/["\r\n]/g, " ").slice(0, 140) + '" (email OR "contact us" OR "contact email")';
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
      body: JSON.stringify({ query, topic: "general", search_depth: "advanced", max_results: 5, include_raw_content: true })
    });
    if (!response.ok) return { email: "", sourceUrl: "" };
    const payload = await response.json();
    for (const item of (payload.results || [])) {
      const resultUrl = String(item.url || "");
      let host = "";
      try { host = new URL(resultUrl).hostname.toLowerCase(); } catch {}
      if (/upwork|fiverr|freelancer|linkedin|reddit|facebook|instagram|indeed|glassdoor/.test(host)) continue;
      const details = extractContactDetails([item.title, item.content, item.raw_content].filter(Boolean).join("\n"), sourceUrl);
      if (details.email) return { email: details.email, sourceUrl: resultUrl };
    }
  } catch {}
  return { email: "", sourceUrl: "" };
}


const DEFAULT_AUTOPILOT_SKILLS = ["WordPress website", "App development", "SEO", "Canva graphic design", "YouTube thumbnails", "video editing", "social media marketing", "article writing", "Excel data entry"];

function isAllowedApplicationRoute(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.toLowerCase();
    if (/\/(blog|articles?|guides?|learn|courses?|academy|job-search|job-searches|search|promo|resume|categories|tags)(\/|$)/i.test(path)) return false;
    if (host === "upwork.com") return /^\/freelance-jobs\/apply\/[^/]+~\d+\/?$/i.test(path);
    if (host === "jobs.wordpress.net") return /^\/job\/[^/]+\/?$/i.test(path);
    if (host === "weworkremotely.com") return /^\/remote-jobs\/[^/]+\/?$/i.test(path);
    if (host === "workingnomads.com") return /^\/job\/(go\/)?\d+\/?$/i.test(path);
    if (host === "twine.net") return /^\/projects\/[^/]+\/?$/i.test(path);
    if (host === "indeed.com") return /^\/(viewjob|job)\/?$/i.test(path) && !!(url.searchParams.get("jk") || url.searchParams.get("vjk"));
    if (host === "freelancer.com" || host === "freelancer.in") return /^\/projects\/[^/]+\/[^/]+\/?$/i.test(path);
    if (/\/(apply|application|submit|forms?)(\/|$)/i.test(path)) return true;
    if (host === "docs.google.com" && /^\/forms\//i.test(path)) return true;
    return false;
  } catch { return false; }
}

function buildScheduledProposal(row) {
  const title = String(row.title || "Freelance project").slice(0, 220);
  const brief = String(row.description || "").replace(/Email outreach permitted[^\n]*|Contact email \(found on source page\):[^\n]*|Application link \(found on source page\):[^\n]*/gi, " ").replace(/\s+/g, " ").trim().slice(0, 650);
  const text = (title + " " + brief).toLowerCase();
  const focus = text.includes("wordpress") ? "I can help with the WordPress work, confirm the required pages or fixes, and test the result." :
    text.includes("seo") ? "I can review the target pages and keywords, identify practical SEO improvements, and provide a prioritized implementation report." :
    text.includes("video") || text.includes("editor") ? "I can prepare polished video and social-media assets and revise the result against your feedback." :
    text.includes("canva") || text.includes("graphic") || text.includes("thumbnail") ? "I can create clean, on-brand visual assets in the agreed formats." :
    text.includes("excel") || text.includes("data") ? "I can organize and validate the data and check the finished spreadsheet for consistency." :
    text.includes("article") || text.includes("writing") ? "I can prepare clear, audience-focused written content following your topic and tone." :
    "I can review the requirements, propose a practical workflow, and deliver the agreed work in reviewable stages.";
  return {
    subject: "Proposal: " + title,
    body: "Hello there,\n\nI reviewed your project listing" + (brief ? ", including: " + brief : "") + ".\n\n" + focus +
      "\n\nMy proposed approach:\n1. Confirm the scope, deliverables and acceptance criteria.\n2. Agree on the price, milestones and deadline before work starts.\n3. Complete the work and share a review version.\n4. Make the agreed revisions and deliver the final files.\n\nCould you share the expected deliverables, deadline and any reference examples? I can then confirm a fair quote and delivery schedule.\n\nBest regards\nSanjiv Sinha"
  };
}


async function ensureEmailScheduleTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS proposal_email_schedule (id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, scheduled_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', last_error TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at TEXT)");
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_proposal_email_schedule_due ON proposal_email_schedule(status, scheduled_at)");
}
async function getNextProposalEmailSlot(env, requestedAt = Date.now() + 10 * 60000) {
  await ensureEmailScheduleTables(env);
  const now = Date.now();
  const latestQueued = await env.DB.prepare("SELECT MAX(scheduled_at) AS latest FROM proposal_email_schedule WHERE status='queued'").first();
  const latestSent = await env.DB.prepare("SELECT MAX(sent_at) AS latest FROM proposals WHERE sent_at IS NOT NULL").first();
  const latestTime = Math.max(latestQueued?.latest ? Date.parse(latestQueued.latest) : 0, latestSent?.latest ? Date.parse(latestSent.latest) : 0);
  const cutoff = new Date(now - 24 * 60 * 60000).toISOString();
  const recent = await env.DB.prepare("SELECT sent_at AS at FROM proposals WHERE sent_at >= ? UNION ALL SELECT scheduled_at AS at FROM proposal_email_schedule WHERE status='queued' AND scheduled_at >= ? ORDER BY at ASC").bind(cutoff, cutoff).all();
  const times = (recent.results || []).map(row => Date.parse(row.at)).filter(Number.isFinite).sort((a, b) => a - b);
  let candidate = Math.max(now + 10 * 60000, Number(requestedAt) || 0, latestTime ? latestTime + 60 * 60000 : 0);
  // Re-check the entire rolling 24-hour window after every shift. This also
  // clamps manually selected later times when they would create an 11th send.
  for (let pass = 0; pass < 1000; pass++) {
    const windowStart = candidate - 24 * 60 * 60000;
    const inWindow = times.filter(at => at > windowStart && at <= candidate);
    if (inWindow.length < 10) return new Date(candidate).toISOString();
    candidate = inWindow[0] + 24 * 60 * 60000 + 60000;
  }
  throw new Error("Could not find an available email slot within the scheduling window.");
}

async function deferQueuedProposalEmailsToNextISTDay(env, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(now);
  const part = name => Number(parts.find(item => item.type === name)?.value || 0);
  const nextMidnightIST = Date.UTC(part("year"), part("month") - 1, part("day") + 1) - 330 * 60000;
  const queued = await env.DB.prepare("SELECT id, scheduled_at FROM proposal_email_schedule WHERE status='queued' ORDER BY scheduled_at ASC").all();
  const rows = queued.results || [];
  if (!rows.length || Date.parse(rows[0].scheduled_at) >= nextMidnightIST) return;
  const updates = rows.map((row, index) => env.DB.prepare("UPDATE proposal_email_schedule SET scheduled_at=? WHERE id=? AND status='queued'").bind(new Date(nextMidnightIST + index * 60 * 60000).toISOString(), row.id));
  if (updates.length) await env.DB.batch(updates);
}

async function processScheduledProposalEmails(env) {
  if (!env.DB || !env.SESSION_SIGNING_KEY) return;
  await ensureEmailScheduleTables(env);
  const now = new Date();
  // The daily cap follows the India calendar day, not a rolling 24-hour window.
  const counts = await env.DB.prepare("SELECT SUM(CASE WHEN date(datetime(sent_at), '+330 minutes') = date('now', '+330 minutes') THEN 1 ELSE 0 END) AS sent_day, SUM(CASE WHEN sent_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour') THEN 1 ELSE 0 END) AS sent_hour, MAX(sent_at) AS last_sent FROM proposals WHERE sent_at IS NOT NULL").first();
  if (Number(counts?.sent_day || 0) >= 10) {
    await deferQueuedProposalEmailsToNextISTDay(env, now);
    return;
  }
  if (Number(counts?.sent_hour || 0) >= 1 || (counts?.last_sent && now.getTime() - Date.parse(counts.last_sent) < 60 * 60000)) return;
  const item = await env.DB.prepare("SELECT * FROM proposal_email_schedule WHERE status='queued' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 1").bind(now.toISOString()).first();
  if (!item) return;
  try {
    const session = await createSession(env.SESSION_SIGNING_KEY);
    const response = await fetch("https://freelancepilot-api.qtx1356.workers.dev/api/proposals/" + encodeURIComponent(item.proposal_id) + "/send", { method:"POST", headers:{authorization:"Bearer "+session,"content-type":"application/json"}, body:JSON.stringify({approved:true,to:item.to_email,subject:item.subject,body:item.body}) });
    const result = await response.json().catch(()=>({}));
    if (response.ok) await env.DB.prepare("UPDATE proposal_email_schedule SET status='sent', sent_at=CURRENT_TIMESTAMP, last_error=NULL WHERE id=? AND status='queued'").bind(item.id).run();
    else await env.DB.prepare("UPDATE proposal_email_schedule SET status=?, last_error=? WHERE id=? AND status='queued'").bind(response.status===429||response.status>=500?"queued":"failed",String(result.error||"Scheduled send failed").slice(0,240),item.id).run();
  } catch(error) { await env.DB.prepare("UPDATE proposal_email_schedule SET last_error=? WHERE id=? AND status='queued'").bind(String(error?.message||error).slice(0,240),item.id).run(); }
}
async function ensureAutomationTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS automation_settings (id TEXT PRIMARY KEY, skills_json TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS automation_runs (id TEXT PRIMARY KEY, status TEXT NOT NULL, summary_json TEXT, started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at TEXT)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs(started_at DESC)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled) VALUES ('owner', ?, 1)").bind(JSON.stringify(DEFAULT_AUTOPILOT_SKILLS)).run();
}

async function ensureReplyDraftColumns(env) {
  for (const [name, type] of [["reply_draft_subject","TEXT"],["reply_draft_body","TEXT"],["reply_draft_message_id","TEXT"],["reply_draft_created_at","TEXT"]]) {
    try { await env.DB.prepare("ALTER TABLE proposals ADD COLUMN " + name + " " + type).run(); } catch {}
  }
}

async function createClientReplyDraft(env, proposal, reply) {
  const classification = String(reply.classification || "needs_review");
  const context = String(reply.snippet || "").slice(0, 1200);
  const title = String(proposal.subject || "Your project").slice(0, 180);
  const prompt = [
    "Write a concise, professional email reply for freelancer Sanjiv Sinha.",
    "DRAFT ONLY. Never send or schedule it, accept a project, quote a price, promise a deadline, or claim work has started.",
    "Do not invent facts, credentials, portfolio links, availability, prices or deliverables.",
    "If the client appears to offer the project, thank them and ask to confirm exact scope, budget, milestones, required access/materials and deadline before any commitment.",
    "If they ask a question, answer only what can be supported; otherwise ask a clear follow-up.",
    "If negative, politely acknowledge and close. If unclear, ask one concise clarifying question.",
    "Return only the email body, ending with Best regards, Sanjiv Sinha.",
    "Classification: " + classification,
    "Original proposal subject: " + title,
    "Client reply excerpt: " + context
  ].join("\n\n");
  let body = "";
  if (env.AI) {
    try {
      const result = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          { role: "system", content: "Draft careful client email replies. Never send messages or make commercial commitments." },
          { role: "user", content: prompt }
        ]
      });
      body = String(result?.response || result?.output || "").trim();
    } catch {}
  }
  if (body.length < 40) {
    if (classification === "negative") body = "Hello,\n\nThank you for letting me know. I appreciate your time and consideration. If a suitable project comes up in the future, I would be glad to hear from you.\n\nBest regards,\nSanjiv Sinha";
    else if (classification === "positive") body = "Hello,\n\nThank you for your positive response. I would be happy to discuss the next steps. Before I confirm, could you please share the exact deliverables, agreed budget, milestones, required materials or access, and target deadline? I will review these details and confirm the plan before any work begins.\n\nBest regards,\nSanjiv Sinha";
    else if (classification === "question") body = "Hello,\n\nThank you for getting back to me. I would be happy to clarify. Could you please share any additional details about the expected deliverables, budget range and target timeline so I can give you an accurate response?\n\nBest regards,\nSanjiv Sinha";
    else body = "Hello,\n\nThank you for your message. I appreciate the update. Could you please clarify the next step you would like me to take and any details I should consider? I will review them and get back to you.\n\nBest regards,\nSanjiv Sinha";
  }
  return { subject: "Re: " + title, body: body.slice(0, 12000) };
}

async function processApprovedProjectWork(env) {
  if (!env.DB || (!env.AI && !env.OPENAI_API_KEY)) return { generated: 0, reason: "AI work generation is not configured." };
  await ensureProjectExecutionTables(env);
  const task = await env.DB.prepare(
    "SELECT t.id FROM project_tasks t JOIN projects p ON p.id=t.project_id WHERE p.status IN ('Client approved','In progress','Review') AND t.status='Planned' AND t.task_type IN ('development','production','quality','review','delivery') AND NOT EXISTS (SELECT 1 FROM project_artifacts a WHERE a.task_id=t.id AND a.status IN ('Draft — owner review required','Approved for delivery')) ORDER BY CASE WHEN p.due_date IS NULL OR p.due_date='' THEN 1 ELSE 0 END, date(p.due_date) ASC, t.sort_order ASC, t.priority ASC LIMIT 1"
  ).first();
  if (!task) return { generated: 0, reason: "No unstarted production tasks in approved projects." };
  const result = await generateProjectTaskArtifact(env, task.id);
  return { generated: 1, projectId: result.artifact.projectId, taskId: task.id, title: result.artifact.title, status: result.artifact.status };
}

async function ensureProjectExecutionTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_workspaces (id TEXT PRIMARY KEY, project_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'planning', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_tasks (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, task_type TEXT NOT NULL DEFAULT 'work', acceptance_criteria TEXT, status TEXT NOT NULL DEFAULT 'Planned', priority INTEGER NOT NULL DEFAULT 3, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_tasks_queue ON project_tasks(status, priority, sort_order)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id, sort_order)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_artifacts (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT NOT NULL, title TEXT NOT NULL, artifact_type TEXT NOT NULL DEFAULT 'document', content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Draft', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_artifacts_project ON project_artifacts(project_id, created_at DESC)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_artifact_reviews (id TEXT PRIMARY KEY, artifact_id TEXT NOT NULL, project_id TEXT NOT NULL, action TEXT NOT NULL, notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_artifact_reviews_artifact ON project_artifact_reviews(artifact_id, created_at DESC)").run();
}

function buildProjectTaskPlan(project) {
  const scope = String(project.scope || "").slice(0, 10000);
  const text = (String(project.name || "") + " " + scope).toLowerCase();
  const tasks = [
    ["Confirm requirements and acceptance criteria", "planning", "Break the agreed scope into measurable deliverables and confirm any missing inputs.", "Every deliverable, dependency and acceptance condition is recorded.", 1],
    ["Prepare project workspace and assets", "setup", "Create an isolated work area for this client and organise supplied files, references and access details.", "Project materials are organised separately and access is limited to this project.", 2]
  ];
  if (/wordpress|website|web site|webpage|landing page|site\b/.test(text)) {
    tasks.push(["Implement website structure and content", "development", "Build the agreed pages, navigation, layout and content using the approved brief.", "All agreed pages and sections are present and match the approved scope.", 2]);
    tasks.push(["Test website functionality and responsiveness", "quality", "Check navigation, forms, links, mobile layout, desktop layout and supported browsers.", "No critical broken links, unusable forms or layout defects remain.", 1]);
  }
  if (/seo|search engine|keyword/.test(text)) {
    tasks.push(["Complete SEO research and implementation", "production", "Review target keywords, page intent, metadata, content and technical SEO requirements.", "Target pages and keyword recommendations are documented and changes are validated.", 2]);
    tasks.push(["Validate SEO deliverables", "quality", "Check titles, descriptions, headings, indexability signals, internal links and reporting.", "SEO checklist and before/after findings are recorded.", 1]);
  }
  if (/app\b|application|mobile app|software|dashboard|api/.test(text)) {
    tasks.push(["Implement agreed application features", "development", "Build the approved features in a project-isolated environment.", "Each agreed feature works against its acceptance criteria.", 2]);
    tasks.push(["Run application and integration tests", "quality", "Test core flows, validation, error handling, permissions and integrations.", "Critical flows pass and failures are documented or fixed.", 1]);
  }
  if (/social media|instagram|facebook|content calendar|reels|post/.test(text)) {
    tasks.push(["Create social media content and assets", "production", "Prepare the agreed content, captions, designs and publishing schedule.", "Assets follow the approved brand, format, quantity and schedule.", 2]);
    tasks.push(["Review content formats and links", "quality", "Check spelling, dimensions, platform requirements, links and brand consistency.", "All assets pass the agreed content and format checklist.", 1]);
  }
  if (/video|editing|youtube|thumbnail/.test(text)) {
    tasks.push(["Produce video and visual deliverables", "production", "Create the agreed edits, graphics, thumbnails and export files.", "Exports match the requested duration, resolution, format and creative brief.", 2]);
    tasks.push(["Review playback and export quality", "quality", "Check playback, audio, transitions, text, thumbnail legibility and final exports.", "Files open correctly and pass the visual/audio review.", 1]);
  }
  if (/article|writing|blog|copywriting|content/.test(text)) {
    tasks.push(["Draft written content", "production", "Prepare the agreed copy using the client's topic, audience, tone and structure.", "Draft meets the agreed length, structure, tone and topic requirements.", 2]);
    tasks.push(["Proofread and verify content", "quality", "Check grammar, factual claims, originality risks, links and formatting.", "Final copy is proofread and sources or claims needing client confirmation are flagged.", 1]);
  }
  if (/excel|spreadsheet|data entry|csv|data cleaning/.test(text)) {
    tasks.push(["Process and organise project data", "production", "Prepare the agreed spreadsheet, data entry, cleanup or reporting output.", "Required rows, columns, formats and calculations are completed.", 2]);
    tasks.push(["Validate data and spreadsheet outputs", "quality", "Check duplicates, missing values, formulas, totals and file readability.", "Validation checks pass and exceptions are documented.", 1]);
  }
  tasks.push(
    ["Internal quality review and revisions", "quality", "Review every deliverable against the agreed scope and correct defects before client review.", "All required checks pass; unresolved issues are clearly recorded.", 1],
    ["Prepare client review package", "review", "Package preview files, change notes and any questions requiring client input.", "Client receives a clear review package and outstanding decisions are identified.", 2],
    ["Final delivery and handover", "delivery", "Prepare final files, access instructions and a concise handover after acceptance.", "Final deliverables and handover details are recorded against this project.", 1]
  );
  const unique = [];
  const seen = new Set();
  for (const task of tasks) { const key = task[0].toLowerCase(); if (!seen.has(key)) { seen.add(key); unique.push(task); } }
  return unique.map((t, i) => ({ title:t[0], task_type:t[1], description:t[2], acceptance_criteria:t[3], priority:t[4], sort_order:i+1 }));
}

async function generateProjectTaskArtifact(env, taskId) {
  if (!env.OPENAI_API_KEY && !env.AI) throw new Error("AI production is not configured. Enable the Cloudflare Workers AI binding or add OPENAI_API_KEY as a Worker secret.");
  await ensureProjectExecutionTables(env);
  const row = await env.DB.prepare("SELECT t.*, p.name AS project_name, p.client_name, p.scope AS project_scope, p.status AS project_status, p.due_date FROM project_tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? LIMIT 1").bind(taskId).first();
  if (!row) throw new Error("Project task not found.");
  if (!["Client approved", "In progress", "Review"].includes(String(row.project_status || ""))) throw new Error("Work can only be generated for an approved or active client project.");
  if (row.status === "Completed") throw new Error("This task is already marked completed.");
  const prompt = [
    "You are a careful freelance production assistant. Create a useful first-draft work product for the task below.",
    "Do not claim external websites, accounts, files, deployments, or integrations were changed unless the supplied information proves it.",
    "Do not invent client facts, credentials, metrics, research findings, or source citations. Mark missing inputs clearly as [CLIENT INPUT REQUIRED].",
    "Make the output practical, complete, well structured, and ready for owner review. Include a short QA checklist and list assumptions at the end.",
    "Project: " + String(row.project_name || "").slice(0, 300),
    "Client: " + String(row.client_name || "").slice(0, 200),
    "Deadline: " + String(row.due_date || "Not specified"),
    "Approved project scope:\n" + String(row.project_scope || "").slice(0, 12000),
    "Task: " + String(row.title || "").slice(0, 300),
    "Task description: " + String(row.description || "").slice(0, 5000),
    "Acceptance criteria: " + String(row.acceptance_criteria || "").slice(0, 3000),
    "Return the deliverable itself in Markdown. Avoid generic advice in place of the requested work."
  ].join("\n\n");
  let content = "";
  if (env.OPENAI_API_KEY) {
    const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { authorization: "Bearer " + env.OPENAI_API_KEY, "content-type": "application/json" }, body: JSON.stringify({ model: env.OPENAI_MODEL || "gpt-4.1-mini", input: prompt, max_output_tokens: 5000 }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.error?.message || "OpenAI could not generate the work output.").slice(0, 260));
    content = String(payload.output_text || (payload.output || []).flatMap(item => item.content || []).map(item => item.text || "").join("\n")).trim();
  } else {
    const result = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast", { messages: [{ role: "system", content: "Create accurate, practical freelance deliverables. Never invent client facts or claim external changes. Mark missing inputs clearly." }, { role: "user", content: prompt }] });
    content = String(result?.response || result?.output || "").trim();
  }
  if (content.length < 80) throw new Error("AI provider returned an empty or incomplete deliverable.");
  const artifactId = crypto.randomUUID(), title = String(row.title || "Project deliverable").slice(0, 240);
  await env.DB.prepare("INSERT INTO project_artifacts (id, project_id, task_id, title, artifact_type, content, status) VALUES (?, ?, ?, ?, 'markdown', ?, 'Draft — owner review required')").bind(artifactId, row.project_id, taskId, title, content.slice(0, 50000)).run();
  await env.DB.prepare("UPDATE project_tasks SET status='Review', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(taskId).run();
  await env.DB.prepare("UPDATE project_workspaces SET status='active', updated_at=CURRENT_TIMESTAMP WHERE project_id=?").bind(row.project_id).run();
  await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_artifact_generated', 'project', ?, ?, ?)").bind(row.project_id, "Draft deliverable generated for owner review", JSON.stringify({ taskId, artifactId, characters: content.length })).run();
  return { artifact: { id: artifactId, projectId: row.project_id, taskId, title, content, status: "Draft — owner review required" } };
}

async function fetchPublicPageText(url) {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return "";
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return "";
    const response = await fetch(parsed.toString(), {
      headers: { "user-agent": "FreelancePilot/1.0 (+public project-page contact review)", "accept": "text/html,text/plain,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) return "";
    const type = response.headers.get("content-type") || "";
    if (!/text\/html|text\/plain|application\/xhtml\+xml/i.test(type)) return "";
    const html = (await response.text()).slice(0, 350000);
    return html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<\/(p|div|li|br|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/\s+/g, " ").trim().slice(0, 12000);
  } catch { return ""; }
}

async function searchPublicWebFallback(query, limit = 10, allowedHost = "") {
  const headers = { "user-agent": "Mozilla/5.0 (compatible; FreelancePilot/1.0)", "accept": "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8" };
  // Try DuckDuckGo HTML first, then Bing RSS. Neither requires an API key.
  try {
    const response = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), {
      headers, redirect: "follow", signal: AbortSignal.timeout(12000)
    });
    if (response.ok) {
      const html = (await response.text()).slice(0, 220000);
      // Attribute order varies; parse anchor attributes independently.
      const items = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => {
        const attrs = match[1] || "";
        const classMatch = attrs.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
        if (!classMatch || !/\bresult__a\b/i.test(classMatch[2])) return null;
        const hrefMatch = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i);
        if (!hrefMatch) return null;
        let target = hrefMatch[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"');
        try {
          const parsed = new URL(target, "https://duckduckgo.com");
          const redirected = parsed.searchParams.get("uddg");
          if (redirected) target = redirected;
        } catch {}
        const title = match[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
        const nearby = html.slice(match.index || 0, (match.index || 0) + 2200);
        const snippetMatch = nearby.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
        const content = snippetMatch ? snippetMatch[1].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() : "";
        let valid = false;
        try { const parsed = new URL(target); valid = /^https?:$/.test(parsed.protocol) && !/duckduckgo\.com$/i.test(parsed.hostname); } catch {}
        return { title, url: target, content, raw_content: "", _valid: valid };
      }).filter(item => {
        if (!item || !item.title || !item._valid) return false;
        if (!allowedHost) return true;
        try {
          const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "");
          return host === allowedHost || host.endsWith("." + allowedHost);
        } catch { return false; }
      }).map(({_valid, ...item}) => item);
      if (items.length) return items.slice(0, limit);
    }
  } catch {}
  try {
    const url = "https://www.bing.com/search?format=rss&count=" + Math.min(10, limit) + "&q=" + encodeURIComponent(query);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return [];
    const xml = (await response.text()).slice(0, 180000);
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(match => {
      const part = match[1];
      const field = name => {
        const found = part.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)<\/" + name + ">", "i"));
        return found ? found[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim() : "";
      };
      return { title: field("title"), url: field("link"), content: field("description"), raw_content: "" };
    }).filter(item => {
      if (!item.title || !/^https?:\/\//i.test(item.url)) return false;
      if (!allowedHost) return true;
      try {
        const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "");
        return host === allowedHost || host.endsWith("." + allowedHost);
      } catch { return false; }
    });
    return items.slice(0, limit);
  } catch { return []; }
}
async function refreshScheduledOpportunityContacts(env, limit = 3) {
  const summary = { checked: 0, pageExtracted: 0, emailsFound: 0, invitationsVerified: 0, contactRoutesFound: 0, errors: [] };
  // Review never-checked opportunities first, then rotate through the oldest review timestamps.
  // Every attempt, including blocked or timed-out pages, must be stamped. Otherwise the same
  // unextractable records stay at the head of the queue and starve every later opportunity.
  // Contact extraction remains bounded and sequential to stay within Worker subrequest limits.
  const selected = await env.DB.prepare(
    "SELECT id, title, source_url, description, notes FROM opportunities WHERE source_url IS NOT NULL AND source_url != '' ORDER BY CASE WHEN instr(notes, 'Scheduled contact review ') = 0 AND instr(notes, 'Contact review completed 20') = 0 THEN 0 ELSE 1 END, CASE WHEN instr(notes, 'Scheduled contact review ') > 0 THEN substr(notes, instr(notes, 'Scheduled contact review ') + 25, 24) WHEN instr(notes, 'Contact review completed 20') > 0 THEN substr(notes, instr(notes, 'Contact review completed ') + 25, 24) ELSE COALESCE(created_at, updated_at) END ASC, created_at ASC LIMIT ?"
  ).bind(Math.min(Math.max(Number(limit) || 3, 1), 3)).all();
  const rows = selected.results || [];
  for (const row of rows) {
    summary.checked++;
    const reviewedAt = new Date().toISOString();
    let pageText = "";
    try {
      pageText = await fetchPublicPageText(row.source_url);
    } catch (error) {
      summary.errors.push("Source page fetch failed: " + String(error?.message || error).slice(0, 140));
    }
    // Feeds may provide a separate application route even when the listing page blocks reads.
    const feedApplyMatch = String(row.description || "").match(/Application link from job feed:\s*(https?:\/\/[^\s<>"']+)/i);
    let feedApplyUrl = "";
    if (feedApplyMatch) {
      try {
        const parsedApply = new URL(feedApplyMatch[1].replace(/[.,;]+$/, ""));
        if (/^https?:$/.test(parsedApply.protocol) && !parsedApply.username && !parsedApply.password &&
            parsedApply.href !== row.source_url) feedApplyUrl = parsedApply.href;
      } catch {}
    }
    let applicationPageText = "";
    if (feedApplyUrl) {
      try { applicationPageText = await fetchPublicPageText(feedApplyUrl); }
      catch (error) { summary.errors.push("Application page fetch failed: " + String(error?.message || error).slice(0, 120)); }
    }
    const combinedPageText = [pageText, applicationPageText].filter(Boolean).join("\n");
    if (!combinedPageText) {
      summary.errors.push("Listing and application pages could not be extracted: " + String(row.title || row.source_url).slice(0, 100));
      const oldNotes = String(row.notes || "").replace(/\n?Scheduled contact review[^\n]*/g, "");
      const notes = [oldNotes, "Scheduled contact review " + reviewedAt + " — listing and application pages could not be extracted; moved to next review slot."].filter(Boolean).join("\n").slice(0, 4000);
      await env.DB.prepare("UPDATE opportunities SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(notes, row.id).run();
      continue;
    }
    summary.pageExtracted++;
    const contact = extractContactDetails(combinedPageText, row.source_url);
    if (!contact.applicationUrl && feedApplyUrl) contact.applicationUrl = feedApplyUrl;
    if (!contact.contactMethod && feedApplyUrl) contact.contactMethod = "Application link supplied by the original public job feed";
    const email = contact.email || "";
    const invitation = email && emailApplicationsInvited(combinedPageText, email);
    if (email) summary.emailsFound++;
    if (invitation) summary.invitationsVerified++;
    if (contact.applicationUrl || contact.contactMethod) summary.contactRoutesFound++;
    const contactBlock = [
      email ? "Contact email (found on source page): " + email : "",
      invitation ? "Email outreach permitted (public contact on source page): yes" : "",
      contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
      contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
      contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
    ].filter(Boolean).join("\n");
    const baseDescription = String(row.description || "").replace(/\n\nContact email \(found on source page\):[^\n]*(?:\n[^\n]*)*/g, "").slice(0, 10000);
    const description = contactBlock ? (baseDescription + "\n\n" + contactBlock).slice(0, 12000) : baseDescription;
    const oldNotes = String(row.notes || "").replace(/\n?Scheduled contact review[^\n]*/g, "");
    const resultLabel = email ? "source-page email extracted" : contact.applicationUrl || contact.contactMethod ? "application/contact route extracted" : "no source-page contact route found";
    const notes = [oldNotes, "Scheduled contact review " + reviewedAt + " — " + resultLabel + "."].filter(Boolean).join("\n").slice(0, 4000);
    await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(description, notes, row.id).run();
  }
  return summary;
}
function classifyInboundReply(subject, snippet) {
  const text = (String(subject || "") + " " + String(snippet || "")).toLowerCase();
  if (/\b(not interested|no thanks|decline|reject|already hired|position filled|not available)\b/.test(text)) return "negative";
  if (/\b(full[- ]time|40 hours?\s*(?:per|\/)\s*week|permanent role|employment opportunity|salary|employee position)\b/.test(text) &&
      /\b(job|role|position|hours|salary|employment|candidate)\b/.test(text)) return "employment";
  if (/\b(join(?:ing)? your network|offer my services|my portfolio|hire me|looking for freelance work|seeking freelance work|available for freelance|freelance (?:video )?editor with experience|i am a freelance|i'm a freelance|i work as a freelance|i can provide (?:editing|design|seo|development)|i provide (?:editing|design|seo|development) services)\b/.test(text)) return "service_provider";
  if (/\b(accept|accepted|let us proceed|let's proceed|start the project|you are hired|we would like to hire|go ahead|we'd like to work with you|we want to proceed with your proposal)\b/.test(text)) return "positive";
  if (/\b(what is your|could you|can you|please share|send me|how much|when can|timeline|budget|portfolio|sample|deliverables)\b/.test(text)) return "question";
  if (/\b(unsubscribe|out of office|automatic reply|auto-reply|do not reply)\b/.test(text)) return "automated";
  return "needs_review";
}

async function checkGmailReplies(env, origin = "", allowedOrigins = new Set()) {
      try {
        await ensureReplyDraftColumns(env);
        const connection = await env.DB.prepare("SELECT email, encrypted_refresh_token FROM gmail_connection WHERE id='owner'").first();
        if (!connection) return withCors(json({ error: "Connect Gmail first." }, 409), origin, allowedOrigins);
        const refreshToken = await decryptToken(connection.encrypted_refresh_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" })
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) return withCors(json({ error: "Gmail permission needs refreshing. Reconnect Gmail and try again." }, 409), origin, allowedOrigins);
        const headers = { authorization: "Bearer " + tokenData.access_token };
        const proposals = await env.DB.prepare("SELECT id, gmail_message_id, client_email, subject, status, delivery_status FROM proposals WHERE gmail_message_id IS NOT NULL AND status IN ('Sent','Failed') ORDER BY sent_at DESC LIMIT 100").all();
        let checked = 0, repliesFound = 0, bouncesFound = 0;
        let messageFetchFailures = 0, threadFetchFailures = 0, missingThreadIds = 0, sentMessageNotFound = 0;
        const diagnostics = [];
        const results = [];
        for (const proposal of proposals.results || []) {
          checked++;
          const sentResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(proposal.gmail_message_id) + "?format=metadata&metadataHeaders=Message-ID", { headers });
          if (!sentResponse.ok) {
            messageFetchFailures++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "gmail_message_lookup", httpStatus: sentResponse.status });
            continue;
          }
          const sentMessage = await sentResponse.json();
          if (!sentMessage.threadId) {
            missingThreadIds++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "missing_thread_id" });
            continue;
          }
          const threadResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/threads/" + encodeURIComponent(sentMessage.threadId) + "?format=metadata&metadataHeaders=From&metadataHeaders=Date&metadataHeaders=Subject", { headers });
          if (!threadResponse.ok) {
            threadFetchFailures++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "gmail_thread_lookup", httpStatus: threadResponse.status });
            continue;
          }
          const thread = await threadResponse.json();
          const messages = thread.messages || [];
          const sentIndex = messages.findIndex(message => message.id === proposal.gmail_message_id);
          if (sentIndex < 0) {
            sentMessageNotFound++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "sent_message_not_in_thread", threadMessageCount: messages.length });
            continue;
          }
          const laterMessages = messages.slice(sentIndex + 1);
          const bounceMessage = laterMessages.find(message => {
            const messageHeaders = message.payload?.headers || [];
            const fromHeader = messageHeaders.find(h => h.name?.toLowerCase() === "from")?.value || "";
            const subjectHeader = messageHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || "";
            const sender = fromHeader.toLowerCase();
            const subject = subjectHeader.toLowerCase();
            return (/(mailer-daemon|postmaster|mail delivery subsystem)/i.test(sender) &&
              /(delivery status notification|undeliver|delivery failure|address not found|mail delivery failed)/i.test(subject + " " + String(message.snippet || "")));
          });
          if (bounceMessage) {
            const bounceHeaders = bounceMessage.payload?.headers || [];
            const bounceSubject = bounceHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || "Delivery failure";
            const bounceSnippet = String(bounceMessage.snippet || "The recipient mail server reported a delivery failure.").slice(0, 500);
            const checkedAt = new Date(Number(bounceMessage.internalDate || Date.now())).toISOString();
            await env.DB.prepare("UPDATE proposals SET status = 'Failed', delivery_status = 'bounced', delivery_error = ?, delivery_checked_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
              .bind(bounceSnippet, checkedAt, proposal.id).run();
            results.push({ proposalId: proposal.id, title: proposal.subject || "Proposal", type: "bounce", subject: bounceSubject, snippet: bounceSnippet, receivedAt: checkedAt });
            bouncesFound++;
            continue;
          }
          const inbound = laterMessages.filter(message => {
            const fromHeader = (message.payload?.headers || []).find(h => h.name?.toLowerCase() === "from")?.value || "";
            const emailMatch = fromHeader.match(/<([^>]+)>/) || fromHeader.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
            const sender = (emailMatch?.[1] || emailMatch?.[0] || "").toLowerCase();
            return sender && sender !== String(connection.email).toLowerCase();
          });
          if (!inbound.length) continue;
          const latest = inbound[inbound.length - 1];
          const messageHeaders = latest.payload?.headers || [];
          const from = messageHeaders.find(h => h.name?.toLowerCase() === "from")?.value || proposal.client_email || "Client";
          const replyDate = messageHeaders.find(h => h.name?.toLowerCase() === "date")?.value || new Date(Number(latest.internalDate || Date.now())).toISOString();
          const replySubject = messageHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || proposal.subject || "Client reply";
          const snippet = String(latest.snippet || "").slice(0, 500);
          const replyClassification = classifyInboundReply(replySubject, snippet);
          await env.DB.prepare("UPDATE proposals SET reply_received_at = ?, reply_from = ?, reply_subject = ?, reply_snippet = ?, reply_message_id = ?, reply_classification = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
            .bind(replyDate, from, replySubject, snippet, latest.id, replyClassification, proposal.id).run();
          const existingDraft = await env.DB.prepare("SELECT reply_draft_message_id FROM proposals WHERE id=?").bind(proposal.id).first();
          if (["service_provider", "employment", "automated"].includes(replyClassification)) {
            await env.DB.prepare("UPDATE proposals SET reply_draft_subject=NULL, reply_draft_body=NULL, reply_draft_message_id=?, reply_draft_created_at=NULL WHERE id=?")
              .bind(latest.id, proposal.id).run();
          } else if (String(existingDraft?.reply_draft_message_id || "") !== String(latest.id)) {
            const draft = await createClientReplyDraft(env, proposal, { classification: replyClassification, snippet });
            await env.DB.prepare("UPDATE proposals SET reply_draft_subject=?, reply_draft_body=?, reply_draft_message_id=?, reply_draft_created_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(draft.subject, draft.body, latest.id, proposal.id).run();
          }
          repliesFound++;
          results.push({ proposalId: proposal.id, title: proposal.subject || "Proposal", from, subject: replySubject, snippet, receivedAt: replyDate, classification: replyClassification, replyDraftPrepared: true });
        }
        return withCors(json({
          checked, repliesFound, bouncesFound,
          diagnostics: { messageFetchFailures, threadFetchFailures, missingThreadIds, sentMessageNotFound, samples: diagnostics },
          replies: results.filter(item => item.type !== "bounce"),
          bounces: results.filter(item => item.type === "bounce")
        }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Could not check Gmail replies.").slice(0, 240) }, 502), origin, allowedOrigins);
      }
}

async function runScheduledAutopilot(env) {
  if (!env.DB) return;
  await ensureAutomationTables(env);
  const active = await env.DB.prepare("SELECT id FROM automation_runs WHERE status='running' AND started_at > datetime('now','-2 hours') LIMIT 1").first();
  if (active) return;
  const runId = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO automation_runs (id, status, started_at) VALUES (?, 'running', CURRENT_TIMESTAMP)").bind(runId).run();
  const summary = { discovery: null, contactRefresh: null, proposalsCreated: 0, sendAttempts: 0, emailsSent: 0, sendFailures: 0 };
  try {
    if (!env.SESSION_SIGNING_KEY) throw new Error("SESSION_SIGNING_KEY is missing; scheduled email authentication is unavailable.");
    let settings = await env.DB.prepare("SELECT skills_json, enabled FROM automation_settings WHERE id='owner'").first();
    if (!settings) {
      await env.DB.prepare("INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled) VALUES ('owner', ?, 1)").bind(JSON.stringify(DEFAULT_AUTOPILOT_SKILLS)).run();
      settings = { skills_json: JSON.stringify(DEFAULT_AUTOPILOT_SKILLS), enabled: 1 };
    }
    if (!Number(settings.enabled)) {
      await env.DB.prepare("UPDATE automation_runs SET status='skipped', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify({ reason: "Autopilot is paused." }), runId).run();
      return;
    }
    // Reuse saved opportunities first. Spend discovery/extraction credits only when there is no
    // verified unsent proposal and no unproposed opportunity already approved for email outreach.
    const existingSendable = await env.DB.prepare(
      "SELECT p.id FROM proposals p JOIN opportunities o ON o.id=p.opportunity_id WHERE p.gmail_message_id IS NULL AND lower(p.status) NOT LIKE 'sent%' AND lower(p.status) NOT LIKE 'failed%' AND COALESCE(p.delivery_status, 'unknown') != 'bounced' AND p.client_email IS NOT NULL AND trim(p.client_email) != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND instr(o.description, p.client_email) > 0 LIMIT 1"
    ).first();
    const existingEligibleOpportunity = await env.DB.prepare(
      "SELECT o.id FROM opportunities o WHERE o.source_url IS NOT NULL AND o.source_url != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.opportunity_id=o.id) LIMIT 1"
    ).first();
    if (!existingSendable && !existingEligibleOpportunity) {
      let skills = [];
      try { skills = JSON.parse(settings.skills_json || "[]"); } catch {}
      if (!Array.isArray(skills) || !skills.length) skills = DEFAULT_AUTOPILOT_SKILLS;
      // Search on every scheduled cycle when no verified recipient is waiting.
      // Refresh saved opportunities before broad discovery so contact extraction gets its
      // own bounded subrequest budget and new leads are not held behind a cooldown.
      summary.discoveryExecutedAt = new Date().toISOString();
      summary.discovery = await discoverFromPublicJobFeeds(env, skills.slice(0, 9));
      // New feed entries are eligible for source-page contact review in the same run.
      summary.contactRefresh = await refreshScheduledOpportunityContacts(env, 3);
    } else {
      summary.discovery = { skipped: true, reason: "Existing verified opportunities or proposals are available." };
      summary.contactRefresh = { skipped: true, reason: "Using existing verified contacts first." };
    }

    const eligible = await env.DB.prepare(
      "SELECT o.id, o.title, o.description, o.source_url FROM opportunities o WHERE o.source_url IS NOT NULL AND o.source_url != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.opportunity_id=o.id) ORDER BY COALESCE(o.updated_at, o.created_at) ASC LIMIT 5"
    ).all();
    for (const row of (eligible.results || [])) {
      const emailMatch = String(row.description || "").match(/Contact email \(found on source page\):\s*([^\s]+)/i);
      if (!emailMatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailMatch[1])) continue;
      let host = "";
      try { host = new URL(row.source_url).hostname.toLowerCase(); } catch {}
      if (/upwork|fiverr|freelancer|peopleperhour|guru\.com|workana|linkedin|indeed|glassdoor/.test(host)) continue;
      const draft = buildScheduledProposal(row);
      // A project may have only one outreach record. Never recreate a draft when
      // a draft, scheduled, sent, or failed proposal already exists for it.
      const created = await env.DB.prepare(
        "INSERT INTO proposals (id, opportunity_id, client_email, subject, body, status) SELECT ?, ?, ?, ?, ?, 'Draft — not sent' WHERE NOT EXISTS (SELECT 1 FROM proposals WHERE opportunity_id = ?)"
      ).bind(crypto.randomUUID(), row.id, emailMatch[1].toLowerCase(), draft.subject, draft.body, row.id).run();
      if (Number(created.meta?.changes || 0) > 0) summary.proposalsCreated++;
    }

    // Proposal emails are never sent by the background autopilot.
    // Draft creation and reply monitoring remain automatic; sending stays a user action.
    summary.sendAttempts = 0;
    summary.emailsSent = 0;
    summary.sendFailures = 0;
    // Poll Gmail replies and bounces during every scheduled autopilot run.
    // This records inbound client activity; it never sends an automatic reply or accepts a project.
    try {
      const replyResponse = await checkGmailReplies(env);
      summary.replyCheck = await replyResponse.json().catch(() => ({ error: "Could not read reply-check result." }));
    } catch (error) {
      summary.replyCheck = { error: String(error?.message || error).slice(0, 180) };
    }

    try {
      summary.projectWork = await processApprovedProjectWork(env);
    } catch (error) {
      summary.projectWork = { generated: 0, error: String(error?.message || error).slice(0, 220) };
    }

    if (summary.emailsSent === 0 && summary.sendAttempts === 0) {
      summary.noEmailReason = "No eligible proposal was ready. FreelancePilot only sends when a specific project page verifies the client's email address and permits email proposals; no address is guessed.";
    } else if (summary.emailsSent === 0 && summary.sendFailures > 0) {
      summary.noEmailReason = "A verified proposal was available, but Gmail or the sending endpoint rejected the send attempt.";
    }
    await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, summary, details) VALUES ('automation_run', 'automation', ?, ?)")
      .bind("Scheduled autopilot completed: " + summary.emailsSent + " emails sent.", JSON.stringify(summary)).run();
    await env.DB.prepare("UPDATE automation_runs SET status='completed', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify(summary), runId).run();
  } catch (error) {
    summary.error = String(error?.message || error).slice(0, 300);
    await env.DB.prepare("UPDATE automation_runs SET status='failed', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify(summary), runId).run();
  }
}

async function searchFreelancerCategory(skill, limit = 4) {
  const category = {
    "WordPress website": "wordpress", "SEO": "seo",
    "Canva graphic design": "canva", "YouTube thumbnails": "youtube",
    "video editing": "video-editing", "social media marketing": "social-media-marketing",
    "article writing": "content-writing", "Excel data entry": "data-entry", "App development": "mobile-app-development"
  }[skill] || "freelance";
  const hosts = ["www.freelancer.in", "www.freelancer.com"];
  for (const host of hosts) {
    try {
      const response = await fetch("https://" + host + "/jobs/" + category + "/", {
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; FreelancePilot/1.0)",
          "accept": "text/html,application/xhtml+xml"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) continue;
      const html = (await response.text()).slice(0, 350000);
      const items = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => {
        const attrs = match[1] || "";
        const hrefMatch = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i);
        if (!hrefMatch) return null;
        let target = hrefMatch[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"');
        try { target = new URL(target, "https://" + host).toString(); } catch { return null; }
        const labelMatch = attrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i);
        const title = (labelMatch ? labelMatch[2] : match[2])
          .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
        let parsed;
        try { parsed = new URL(target); } catch { return null; }
        if (!/(^|\.)freelancer\.(in|com)$/i.test(parsed.hostname)) return null;
        if (!/\/projects\/[^/?#]+\.\d+\/?$/i.test(parsed.pathname)) return null;
        if (!title || title.length < 8 || /^(view|bid now|details)$/i.test(title)) return null;
        return { title: title.slice(0, 240), url: parsed.toString(), content: "", raw_content: "" };
      }).filter(Boolean);
      const unique = [...new Map(items.map(item => [item.url, item])).values()];
      if (unique.length) return unique.slice(0, limit);
    } catch {}
  }
  return [];
}


function decodeFeedEntities(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
function cleanFeedMarkup(value) {
  return decodeFeedEntities(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|br|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ").trim().slice(0, 10000);
}
function readFeedTag(block, tag) {
  const match = String(block || "").match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeFeedEntities(match[1]).trim() : "";
}
function parseRssJobFeed(xml) {
  return [...String(xml || "").matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(match => {
    const item = match[1];
    const rawDescription = readFeedTag(item, "content:encoded") || readFeedTag(item, "description");
    const link = readFeedTag(item, "link") || readFeedTag(item, "guid");
    const applyLinkMatch = [...rawDescription.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .find(entry => /apply|application|submit|careers|contact/i.test(cleanFeedMarkup(entry[2])));
    return {
      title: cleanFeedMarkup(readFeedTag(item, "title")),
      url: decodeFeedEntities(link).replace(/<!\[CDATA\[|\]\]>/g, "").trim(),
      description: cleanFeedMarkup(rawDescription),
      rawDescription,
      company: cleanFeedMarkup(readFeedTag(item, "author") || readFeedTag(item, "dc:creator")),
      category: cleanFeedMarkup(readFeedTag(item, "category")),
      location: "",
      publishedAt: readFeedTag(item, "pubDate") || readFeedTag(item, "dc:date"),
      applyUrl: applyLinkMatch ? decodeFeedEntities(applyLinkMatch[1]).trim() : ""
    };
  }).filter(item => item.title && item.url);
}
function skillMatchesJob(skill, text) {
  const patterns = {
    "WordPress website": /\bwordpress\b|\bwoocommerce\b|\belementor\b|\bwp plugin\b|\bwp theme\b/i,
    "SEO": /\bseo\b|search engine optimization|keyword research|technical seo/i,
    "Canva graphic design": /\bcanva\b|graphic design|graphic designer|visual designer|brand designer/i,
    "YouTube thumbnails": /\byoutube\b|thumbnail design|thumbnail designer/i,
    "video editing": /video edit|video editor|motion graphics|video production/i,
    "social media marketing": /social media|instagram marketing|facebook marketing|community manager|social media manager/i,
    "article writing": /content writer|article writer|copywriter|blog writer|content writing|technical writing/i,
    "Excel data entry": /\bexcel\b|spreadsheet|data entry|data processing|virtual assistant/i,
    "App development": /mobile app|app development|ios developer|android developer|react native|flutter developer|swift developer|kotlin developer|\\bflutter\\b|\\breact native\\b/i
  };
  const source = String(text || "");
  const pattern = patterns[skill];
  if (pattern) return pattern.test(source);
  const customSkill = String(skill || "").trim().toLowerCase();
  return Boolean(customSkill && source.toLowerCase().includes(customSkill));
}
function feedJobIsCurrent(dateValue, maxAgeDays = 60) {
  if (!dateValue) return true;
  const timestamp = Date.parse(dateValue);
  if (!Number.isFinite(timestamp)) return true;
  return Date.now() - timestamp <= maxAgeDays * 86400000 && timestamp <= Date.now() + 86400000;
}
function feedJobIsIndiaEligible(location, description) {
  const place = String(location || "").trim();
  if (place && !/\b(india|asia|apac|anywhere|worldwide|global|remote|multiple locations)\b/i.test(place)) return false;
  const text = String(description || "");
  if (/\b(?:US|USA|United States|Canada|UK|United Kingdom|Europe|Germany|France|Australia) only\b|\bonly applicants? (?:based|located|resident) in\b/i.test(text) &&
      !/\b(india|asia|apac|worldwide|anywhere)\b/i.test(text)) return false;
  const restriction = text.match(/\b(?:must be (?:based|living|located) in|residency in|resident in|residents? of|based in|located in)\s+([a-z][a-z .'-]{1,40})/i);
  if (restriction && !/\b(india|asia|apac|worldwide|anywhere|global)\b/i.test(restriction[1])) return false;
  return true;
}
async function fetchPublicJobFeed(url, format) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "FreelancePilot/1.0 (public job feed reader; source attribution retained)",
      "accept": format === "json" ? "application/json" : "application/rss+xml,application/xml,text/xml"
    },
    redirect: "follow",
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const body = (await response.text()).slice(0, 1800000);
  if (format === "json") {
    const payload = JSON.parse(body);
    if (!Array.isArray(payload)) throw new Error("Feed did not return a job array");
    return payload.slice(0, 500).map(job => {
      const rawDescription = String(job.description || "");
      const applyMatch = [...rawDescription.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .find(entry => /apply|application|submit|careers|contact/i.test(cleanFeedMarkup(entry[2])));
      return {
        title: String(job.title || "").trim(),
        url: String(job.url || "").trim(),
        description: cleanFeedMarkup(rawDescription),
        rawDescription,
        company: String(job.company_name || "").trim(),
        category: String(job.category_name || "").trim(),
        tags: String(job.tags || "").trim(),
        location: String(job.location || "").trim(),
        publishedAt: String(job.pub_date || "").trim(),
        applyUrl: applyMatch ? decodeFeedEntities(applyMatch[1]).trim() : ""
      };
    }).filter(job => job.title && job.url);
  }
  return parseRssJobFeed(body);
}
async function discoverFromPublicJobFeeds(env, skills) {
  const sources = [
    { id: "wordpress_jobs", name: "WordPress Jobs public RSS", url: "https://jobs.wordpress.net/feed/", format: "rss", wordpress: true },
    { id: "working_nomads", name: "Working Nomads public jobs API", url: "https://www.workingnomads.com/api/exposed_jobs/", format: "json" },
    { id: "we_work_remotely", name: "We Work Remotely public RSS", url: "https://weworkremotely.com/remote-jobs.rss", format: "rss" }
  ];
  const diagnostics = [];
  const candidates = [];
  for (const source of sources) {
    const diagnostic = { source: source.name, url: source.url, ok: false, items: 0, matched: 0, saved: 0, skipped: 0, error: "" };
    try {
      const jobs = await fetchPublicJobFeed(source.url, source.format);
      diagnostic.ok = true;
      diagnostic.items = jobs.length;
      for (const job of jobs) {
        let parsed;
        try { parsed = new URL(job.url); } catch { diagnostic.skipped++; continue; }
        const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
        const allowedHost = source.wordpress ? host === "jobs.wordpress.net"
          : source.id === "working_nomads" ? host === "workingnomads.com"
          : host === "weworkremotely.com";
        if (!allowedHost || !/^https?:$/.test(parsed.protocol)) { diagnostic.skipped++; continue; }
        const combined = [job.title, job.description, job.category, job.tags, job.company].filter(Boolean).join(" ");
        if (!feedJobIsCurrent(job.publishedAt, 60) || !feedJobIsIndiaEligible(job.location, combined)) { diagnostic.skipped++; continue; }
        // Match against the listing title and structured tags/category, not generic body text
        // that may mention unrelated technologies in a "not your stack" section.
        const skillContext = [job.title, job.category, job.tags].filter(Boolean).join(" ");
        const matchedSkills = skills.filter(skill => skillMatchesJob(skill, skillContext));
        if (!matchedSkills.length) { diagnostic.skipped++; continue; }
        const isFreelanceType = /\b(freelance|freelancer|contract(?:or|ual)?|part[- ]time|project[- ]based|project posted|fixed[- ]price|hourly|temporary|independent contractor|gig)\b/i.test(combined);
        const isFullTime = /\bfull[- ]time\b/i.test(combined) && !/\b(part[- ]time|contract|freelance|project)\b/i.test(combined);
        if (isFullTime || (!source.wordpress && !isFreelanceType)) { diagnostic.skipped++; continue; }
        const description = [
          job.company ? "Company: " + job.company : "",
          job.category ? "Category: " + job.category : "",
          job.tags ? "Skills: " + job.tags : "",
          job.location ? "Location: " + job.location : "",
          job.publishedAt ? "Published: " + job.publishedAt : "",
          job.description,
          job.applyUrl ? "Application link from job feed: " + job.applyUrl : "",
          "Source: " + source.name + " — original listing link retained."
        ].filter(Boolean).join("\n").slice(0, 12000);
        candidates.push({
          title: job.title.slice(0, 240),
          url: parsed.toString(),
          description,
          company: job.company.slice(0, 180),
          skill: matchedSkills[0],
          source: source.name,
          publishedAt: job.publishedAt
        });
        diagnostic.matched++;
      }
    } catch (error) {
      diagnostic.error = String(error?.message || error).slice(0, 180);
    }
    diagnostics.push(diagnostic);
  }

  const seen = new Set();
  const unique = candidates.filter(job => {
    const key = job.url.toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 18);
  let saved = 0, duplicates = 0;
  const rejectedSamples = [];
  const newlySavedRows = [];
  for (const job of unique) {
    const existing = await env.DB.prepare("SELECT id FROM opportunities WHERE source_url = ? LIMIT 1").bind(job.url).first();
    if (existing) { duplicates++; continue; }
    try {
      const notes = "Discovered from " + job.source + " public feed. Matched skill: " + job.skill +
        (job.publishedAt ? " · Published: " + job.publishedAt : "") +
        " · Apply using the original listing's application process. Confirm country eligibility on the source listing. Email outreach is not assumed or authorized by a feed entry.";
      const inserted = await env.DB.prepare(
        "INSERT INTO opportunities (title, client_name, source_url, status, description, notes) VALUES (?, ?, ?, 'New', ?, ?) RETURNING id"
      ).bind(job.title, job.company || null, job.url, job.description, notes).first();
      if (inserted) {
        saved++;
        newlySavedRows.push({ id: inserted.id, title: job.title, source_url: job.url, description: job.description, notes });
        const sourceDiagnostic = diagnostics.find(item => item.source === job.source);
        if (sourceDiagnostic) sourceDiagnostic.saved++;
      }
    } catch (error) {
      rejectedSamples.push({ title: job.title, url: job.url, reason: String(error?.message || error).slice(0, 140) });
    }
  }
  const contactReview = await reviewNewOpportunityContacts(env, newlySavedRows);
  return {
    skillsSearched: skills,
    skillsDeferred: 0,
    resultsFound: candidates.length,
    extracted: unique.length,
    candidateCount: unique.length,
    saved,
    duplicates,
    skippedCollections: diagnostics.reduce((sum, item) => sum + item.skipped, 0),
    missingTitle: 0,
    missingDescription: 0,
    invalidUrl: 0,
    insertErrors: rejectedSamples.length,
    contactChecked: contactReview.checked,
    contactEnriched: contactReview.invitedEmails,
    contactReviewFailed: contactReview.failed,
    sources: diagnostics,
    rejectedSamples,
    errors: diagnostics.filter(item => !item.ok).map(item => item.source + ": " + (item.error || "feed unavailable"))
  };
}

async function discoverProjects(env, skills) {
  const allSkills = [...new Set(skills.map(value => String(value).trim()).filter(Boolean))].slice(0, 8);
  if (!allSkills.length) return { error: "Provide at least one skill keyword.", status: 400 };

  // A scheduled invocation has a hard external-request budget. Rotate two skill groups
  // per two-hour slot instead of trying all eight skills in one Worker execution.
  const batchCount = Math.ceil(allSkills.length / 2);
  const slot = Math.floor(Date.now() / (2 * 60 * 60 * 1000)) % batchCount;
  const offset = slot * 2;
  const skillsThisRun = allSkills.slice(offset, offset + 2);
  // Search each freelance marketplace independently. A large OR/site expression
  // was repeatedly ignored by public search engines and returned unrelated homepages.
  const listingSources = [
    { host: "freelancer.com", site: "site:freelancer.com/projects" },
    { host: "peopleperhour.com", site: "site:peopleperhour.com/freelance-jobs" },
    { host: "guru.com", site: "site:guru.com/d/jobs" },
    { host: "reddit.com", site: "site:reddit.com/r/forhire" },
    { host: "reddit.com", site: "site:reddit.com/r/DoneDirtCheap" }
  ];
  const skillTerms = {
    "WordPress website": '"WordPress developer" OR "WordPress website"',
    "SEO": '"SEO specialist" OR "SEO audit"',
    "Canva graphic design": '"graphic designer" OR "Canva designer"',
    "YouTube thumbnails": '"YouTube thumbnail" OR "thumbnail designer"',
    "video editing": '"video editor" OR "video editing"',
    "social media marketing": '"social media manager" OR "social media marketing"',
    "article writing": '"content writer" OR "article writer"',
    "Excel data entry": '"Excel data entry" OR "data entry freelancer"'
  };

  let found = 0, saved = 0, duplicates = 0, skippedCollections = 0, extracted = 0, contactChecked = 0, contactEnriched = 0, contactReviewFailed = 0;
  const rejectedSamples = [];
  let candidateCount = 0, missingTitle = 0, missingDescription = 0, invalidUrl = 0, insertErrors = 0;
  const errors = [];

  for (const skill of skillsThisRun) {
    const roleTerms = skillTerms[skill] || '"' + skill.replace(/"/g, "") + '"';
    // Rotate two sources per skill per run. Each query is constrained to one domain,
    // so search engines cannot satisfy it with unrelated software homepages or dictionaries.
    // Keep Freelancer in every cycle (active individual project listings exist there);
    // rotate one secondary source to diversify while keeping the request budget bounded.
    const secondaryOffset = 1 + ((slot + skillsThisRun.indexOf(skill)) % (listingSources.length - 1));
    const selectedSources = [listingSources[0], listingSources[secondaryOffset]];
    const mergedResults = [];
    const seenUrls = new Set();
    for (const source of selectedSources) {
      const query = source.site + ' (' + roleTerms + ') ("hiring" OR "looking for" OR "needed" OR "wanted" OR "seeking" OR "need a") -tutorial -guide -blog -definition -dictionary';
      const results = await searchPublicWebFallback(query, 4, source.host);
      for (const item of results) {
        const key = String(item.url || "").toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
        if (!key || seenUrls.has(key)) continue;
        seenUrls.add(key);
        mergedResults.push(item);
      }
    }
    // Search engines can return no results even while Freelancer has active jobs.
    // In that case, read the public category listing directly and extract individual project URLs.
    if (!mergedResults.length) {
      const directListings = await searchFreelancerCategory(skill, 4);
      for (const item of directListings) {
        const key = String(item.url || "").toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
        if (!key || seenUrls.has(key)) continue;
        seenUrls.add(key);
        mergedResults.push(item);
      }
    }
    if (!mergedResults.length) {
      errors.push("No listing results from search engines or direct Freelancer category pages for " + skill);
      continue;
    }
    found += mergedResults.length;
    const candidates = mergedResults.filter(item => {
      const valid = item && typeof item.url === "string" && /^https?:\/\//i.test(item.url);
      if (!valid) invalidUrl++;
      return valid;
    });
    candidateCount += candidates.length;

    // Fetch at most two individual listing pages per skill, sequentially.
    // Never fan out page requests or run a second contact-search request per result.
    const pageTextByUrl = new Map();
    for (const item of candidates.slice(0, 2)) {
      const pageText = await fetchPublicPageText(item.url);
      if (pageText) {
        pageTextByUrl.set(item.url, pageText);
        extracted++;
      }
    }

    // Only evaluate pages whose individual listing page was actually fetched.
    // Search snippets alone are too noisy to qualify a lead or extract contact details.
    for (const item of candidates.slice(0, 2)) {
      const title = String(item.title || "").trim().slice(0, 240);
      const sourceUrl = String(item.url || "").trim();
      if (!title) { missingTitle++; continue; }
      if (!sourceUrl) { invalidUrl++; continue; }
      const pageText = pageTextByUrl.get(sourceUrl) || "";
      const description = String(pageText).trim().slice(0, 12000);
      if (!description || description.length < 160) { missingDescription++; continue; }

      const rejectionReason = getJobRejectionReason(sourceUrl, title, description);
      if (rejectionReason) {
        skippedCollections++;
        if (rejectedSamples.length < 12) rejectedSamples.push({ title, url: sourceUrl, reason: rejectionReason });
        continue;
      }

      const contact = extractContactDetails(description, sourceUrl);
      // Only contact details and application instructions present on the actual listing
      // are recorded. A separate web search must never manufacture client permission.
      const emailInviteMarker = contact.email && emailApplicationsInvited(description, contact.email)
        ? "Email outreach permitted (public contact on source page): yes" : "";
      const contactBlock = [
        contact.email ? "Contact email (found on source page): " + contact.email : "",
        emailInviteMarker,
        contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
        contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
        contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
      ].filter(Boolean).join("\n");
      const enrichedDescription = contactBlock && !description.includes(contactBlock)
        ? (description + "\n\n" + contactBlock).slice(0, 12000) : description;

      const existing = await env.DB.prepare("SELECT id, description FROM opportunities WHERE source_url = ? LIMIT 1").bind(sourceUrl).first();
      if (existing) {
        duplicates++;
        const priorDescription = String(existing.description || "");
        const mergedDescription = [...new Set([priorDescription, description, contactBlock].filter(Boolean))].join("\n\n").slice(0, 12000);
        if (mergedDescription !== priorDescription) {
          await env.DB.prepare("UPDATE opportunities SET description = ? WHERE id = ?").bind(mergedDescription, existing.id).run();
        }
        continue;
      }

      const hasPublicContactRoute = Boolean(contact.email || contact.applicationUrl || contact.contactMethod);
      const notes = "Automatically discovered via public search fallback. Skill: " + skill +
        (item.published_date ? " · Published: " + String(item.published_date).slice(0, 40) : "") +
        " · Contact review completed during discovery — " +
        (hasPublicContactRoute ? "public contact details extracted from the project page." : "no public email/application route was present on the project page; review source instructions.") +
        " Review source and confirm client requirements before applying.";
      contactChecked++;
      if (hasPublicContactRoute) contactEnriched++;
      try {
        const inserted = await env.DB.prepare("INSERT INTO opportunities (title, source_url, status, description, notes) VALUES (?, ?, 'New', ?, ?) RETURNING id")
          .bind(title, sourceUrl, enrichedDescription, notes).first();
        if (inserted) saved++;
        else insertErrors++;
      } catch (error) {
        insertErrors++;
        errors.push("Could not save a result for " + skill + ": " + String(error?.message || error).slice(0, 160));
      }
    }
  }

  return {
    skillsSearched: skillsThisRun,
    skillsDeferred: allSkills.length - skillsThisRun.length,
    resultsFound: found,
    extracted,
    candidateCount,
    saved,
    duplicates,
    skippedCollections,
    rejectedSamples,
    missingTitle,
    missingDescription,
    invalidUrl,
    insertErrors,
    contactChecked,
    contactEnriched,
    contactReviewFailed,
    errors
  };
}

const encoder = new TextEncoder();

const GOOGLE_REDIRECT_URI = "https://freelancepilot-api.qtx1356.workers.dev/oauth/google/callback";
const APP_RETURN_URL = "https://freelancepilot-api.qtx1356.workers.dev/freelancing.html";
function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64urlEncode(bytes);
}
async function tokenEncryptionKey(secret) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptToken(value, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenEncryptionKey(secret), encoder.encode(value));
  return base64urlEncode(new Uint8Array(iv)) + "." + base64urlEncode(new Uint8Array(encrypted));
}
async function decryptToken(value, secret) {
  const [iv, data] = String(value).split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64urlDecode(iv) }, await tokenEncryptionKey(secret), base64urlDecode(data));
  return new TextDecoder().decode(plain);
}
function encodeMimeHeader(value) {
  const bytes = encoder.encode(String(value || ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "=?UTF-8?B?" + btoa(binary) + "?=";
}
function makeRawEmail(to, subject, body) {
  const safeTo = String(to || "").replace(/[\r\n<>]/g, "");
  const safeSubject = encodeMimeHeader(String(subject || "").replace(/[\r\n]/g, " ").slice(0, 240));
  const safeBody = String(body || "").replace(/\r?\n/g, "\r\n");
  const mime = "To: " + safeTo + "\r\n" +
    "Subject: " + safeSubject + "\r\n" +
    "MIME-Version: 1.0\r\n" +
    "Content-Type: text/plain; charset=UTF-8\r\n" +
    "Content-Transfer-Encoding: 8bit\r\n\r\n" + safeBody;
  return base64urlEncode(encoder.encode(mime));
}
function redirectToApp(result) {
  return Response.redirect(APP_RETURN_URL + "?gmail=" + encodeURIComponent(result), 302);
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://digital-product-autopilot.pages.dev",
  "https://feature-freelancing-autopilo.digital-product-autopilot.pages.dev",
  "https://cc5d1e5f.digital-product-autopilot.pages.dev",
  "https://freelancepilot-api.qtx1356.workers.dev"
];

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

function withCors(response, origin, allowedOrigins) {
  const headers = new Headers(response.headers);
  if (origin && allowedOrigins.has(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
    headers.set("access-control-allow-headers", "Authorization,Content-Type");
    headers.set("vary", "Origin");
  }
  return new Response(response.body, { status: response.status, headers });
}

function base64urlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64urlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
}

async function createSession(secret) {
  const payload = base64urlEncode(encoder.encode(JSON.stringify({
    sub: "owner",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload));
  return payload + "." + base64urlEncode(new Uint8Array(signature));
}

async function verifySession(token, secret) {
  if (typeof token !== "string" || token.length > 2048) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC", await hmacKey(secret), base64urlDecode(parts[1]), encoder.encode(parts[0])
    );
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64urlDecode(parts[0])));
    return payload.sub === "owner" && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sameSecret(candidate, expected) {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}

const PASSWORD_HASH_ITERATIONS = 310000;
const PASSWORD_HASH_PREFIX = "pbkdf2-sha256";

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new Error("Invalid password hash encoding");
  return new Uint8Array(hex.match(/.{2}/g).map(byte => parseInt(byte, 16)));
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_HASH_ITERATIONS },
    key,
    256
  );
  return `${PASSWORD_HASH_PREFIX}${PASSWORD_HASH_ITERATIONS}${bytesToHex(salt)}${bytesToHex(bits)}`;
}

async function verifyStoredPassword(password, storedHash) {
  if (typeof storedHash !== "string") return { valid: false, needsUpgrade: false };
  if (storedHash.startsWith(`${PASSWORD_HASH_PREFIX}import { runBusinessDiscovery, auditBusinessWebsite, createBusinessOutreachDraft, createBusinessWhatsAppDraft, setBusinessWhatsAppConsent, sendBusinessWhatsAppTemplate } from "./business-discovery.js";
const RESOURCE_CONFIG = {
  opportunities: { table: "opportunities", fields: ["title","client_name","source_url","budget","status","description","notes"] },
  proposals: { table: "proposals", fields: ["opportunity_id","client_email","application_url","contact_method","subject","body","status"] },
  clients: { table: "clients", fields: ["name","email","website","notes"] },
  projects: { table: "projects", fields: ["name","client_name","agreed_amount","due_date","status","scope","deliverable_url","progress_notes"] },
  payments: { table: "payments", fields: ["project_id","client_name","amount","due_date","status","razorpay_payment_link_id","invoice_number","invoice_url","payment_link_url"] }
};

const SESSION_TTL_SECONDS = 30 * 60;
function getJobRejectionReason(urlValue, title, content) {
  try {
    const url = new URL(urlValue);
    if (!["http:", "https:"].includes(url.protocol)) return "Invalid or unsupported source URL";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.toLowerCase().replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    const text = String((title || "") + " " + (content || "")).toLowerCase();

    // Exclude employee vacancies and region-locked roles from a freelance-only pipeline.
    const explicitFreelance = /\b(freelance|freelancer|independent contractor|contract(?:or|ual)?|project[- ]based|fixed[- ]price|gig)\b/i.test(text);
    const fullTimeRole = /\bfull[- ]time\b/i.test(text) && !explicitFreelance;
    if (fullTimeRole) return "Full-time employment role, not a freelance project";
    const latinAmericaOnly = /\b(latin america|latam|south america|central america)\b/i.test(text) &&
      /\b(only|based in|must be located|candidates? (?:must|should) be)\b/i.test(text);
    if (latinAmericaOnly) return "Applicants restricted to Latin America; not eligible for India-based freelancers";

    const badTitle = /^(search|results?\s+for|shop|products?\s*[-|:])/i.test(title || "");
    const badPath = /\/(search|shop|store|products?|catalog|category|categories|tags?|brands?)(\/|$)/i.test(path);
    const shoppingSignals = /\b(add to cart|buy now|in stock|out of stock|sku|product details|shopping cart|price match|free shipping|chest freezer|refrigerator|washing machine|air conditioner|gladiator)\b/i.test(text);
    const shoppingHost = /\b(amazon|ebay|walmart|bestbuy|homedepot|lowes|wayfair|alibaba|aliexpress)\./i.test(host);
    if (badTitle || badPath || shoppingSignals || shoppingHost) return "Shopping, product catalogue, or search-results page";

    const hiringSignals = /\b(hiring|hire|looking for|seeking|need(?:s|ing)? (?:a|an|someone|freelancer|developer|designer|editor)|freelance|freelancer|contract(?:or)?|paid project|client project|apply(?: now| today)?|job description|job opportunity|remote position|remote job|job at|position at|hourly|per hour|salary|compensation|deliverables)\b/i.test(text) ||
      (/\b(job|remote|work from home|vacancy|vacancies)\b/i.test(String(title || "")) &&
       /\b(developer|designer|editor|writer|seo|wordpress|data entry|virtual assistant|social media|marketing|graphic|video|website|article|content creator|excel|canva|thumbnail|community manager|customer service|customer support|support agent|moderator|content moderator)\b/i.test(String(title || "")));
    const roleSignals = /\b(developer|designer|editor|writer|seo|wordpress|data entry|virtual assistant|social media|marketing|graphic|video|website|article|content creator|excel|canva|thumbnail|community manager|community management|customer service|customer support|support agent|moderator|content moderator)\b/i.test(text);
    const genericTitle = /\b(job listings|jobs board|browse jobs|all jobs|job search|freelance jobs|remote jobs|career opportunities|search results)\b/i.test(title || "");
    const informationalTitle = /\b(vs\.?|versus|how to hire|how to find|what is(?: the)?|what are the|the difference|tips for|guide to|pros and cons|everything you need to know|best practices|beginner|glossary|learn \w+|blog|article|tutorial|case study|top \d+|best \d+|comparison|review of|how to become|academy|resources)\b/i.test(title || "");
    const directoryTitle = /^(the\s+)?(best|top|leading)\b.{0,100}\b(for hire|freelancers? for hire|designers? for hire|developers? for hire)\b/i.test(String(title || "").trim()) || /\b(find|hire)\s+(the\s+)?(best|top)?\s*(freelancers?|designers?|developers?)\b/i.test(String(title || "").trim());
    const directoryPath = parts.length === 0 || (parts.length === 1 && /^(jobs?|projects?|careers|opportunities|freelance|remote)$/i.test(parts[0])) ||
      (parts.length === 2 && /^(jobs?|projects?|careers|opportunities)$/i.test(parts[0]) && /^(category|search|browse|page|tag|remote|freelance|all)$/i.test(parts[1]));
    const hasKnownIndeedDetailRoute = /\/viewjob\/?$/i.test(path) &&
      (url.searchParams.has("jk") || url.searchParams.has("vjk") || url.searchParams.has("jobId"));
    const hasDetailPath = (parts.length >= 2 && !directoryPath) || hasKnownIndeedDetailRoute;

    if (genericTitle || directoryTitle || directoryPath || informationalTitle) return "Informational article, directory, roundup, or general job-search page";
    // Require hiring intent in the result title itself; article body text often contains incidental words like "hire" and "SEO".
    const explicitProjectTitle = /\b(hiring|looking for|seeking|need(?:s|ing)? (?:a|an|someone|freelancer|developer|designer|editor)|(?:developer|designer|editor|writer|freelancer|specialist|manager|assistant) (?:needed|wanted)|freelance job|paid project|project posted|job description|job opportunity|apply now|apply today|position available|contract role)\b/i.test(String(title || "")) ||
      /[$£€]\s?\d[\d,.]*(?:\s?(?:\/hr|per hour|fixed price|usd|inr))?/i.test(String(title || ""));
    if (!explicitProjectTitle) return "No explicit client hiring signal in the project title";
    if (!hiringSignals) return "No clear client hiring or paid-project language found";
    if (!roleSignals) return "No clear freelance service or job-role requirement found";
    if (!hasDetailPath && !/\b(apply(?: now| today)?|hourly|per hour|salary|compensation|job description|job opportunity|position at|hiring|job|remote|work from home|vacancy|vacancies)\b/i.test(String(title || ""))) {
      return "URL does not appear to identify an individual project page";
    }
    return null;
  } catch {
    return "Could not validate the source URL";
  }
}


function emailApplicationsInvited(content, email) {
  const text = String(content || "");
  const address = String(email || "").trim();
  if (!address || !text.toLowerCase().includes(address.toLowerCase())) return false;
  if (/^(?:no-?reply|do-?not-?reply|notifications?|mailer-daemon)@/i.test(address)) return false;
  const localPart = address.split("@")[0].toLowerCase();
  const genericMailbox = /^(?:info|support|help|sales|press|media|admin|webmaster|billing|privacy|abuse|security)$/i.test(localPart);
  const addressIndex = text.toLowerCase().indexOf(address.toLowerCase());
  const nearby = text.slice(Math.max(0, addressIndex - 520), Math.min(text.length, addressIndex + address.length + 520));
  const invitationPatterns = [
    /\bapply\s+(?:by|via|through)\s+(?:e-?mail|email address)\b/i,
    /\b(?:send|submit|email)\s+(?:(?:your|their|the)\s+)?(?:proposal|application|resume|cv|portfolio)\b.{0,180}\b(?:to|at|via)\b/i,
    /\b(?:proposal|application|resume|cv)s?\s+(?:to|via|by)\s+(?:this\s+)?e-?mail\b/i,
    /\be-?mail\b.{0,180}\b(?:proposal|application|resume|cv|portfolio|apply)\b/i,
    /\b(?:applications?|resumes?|cvs?)\s+(?:should|must|can|may)\s+be\s+(?:sent|emailed|submitted)\b/i,
    /\b(?:contact|write to|reach out to)\b.{0,140}\b(?:to apply|for (?:the )?application|with your (?:proposal|resume|cv))\b/i,
    /\b(?:send|submit)\s+(?:it|your details|your application)\s+to\b/i
  ];
  if (invitationPatterns.some(pattern => pattern.test(nearby))) return !genericMailbox;
  const contactContext = /\b(project contact|contact person|contact for this (?:job|project)|interested (?:applicants|freelancers)|for (?:this )?(?:project|role|position)|questions about (?:this )?(?:project|role)|email (?:the )?(?:client|poster|hiring manager)|reach out to)\b/i.test(nearby);
  return contactContext && !genericMailbox;
}

function extractContactDetails(content, sourceUrl) {
  const text = String(content || "");
  const emails = [...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)]
    .map(match => match[0].replace(/[.,;:]+$/, ""))
    .filter(value => !/(example\.com|domain\.com|email\.com|sentry\.io)$/i.test(value));
  const markdownLinks = [...text.matchAll(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/gi)];
  const labelledApplyLinks = markdownLinks
    .filter(match => /apply|application|submit|contact|hire|form|proposal|work with us|careers/i.test(match[1]))
    .map(match => match[2].replace(/[.,;]+$/, ""));
  const urlApplyLinks = [...text.matchAll(/https?:\/\/[^\s)\]>]+/gi)]
    .map(match => match[0].replace(/[.,;]+$/, ""))
    .filter(value => /apply|application|submit|contact|hire|form|careers/i.test(value));
  const applicationUrl = [...new Set([...labelledApplyLinks, ...urlApplyLinks])]
    .find(value => value !== sourceUrl) || "";
  const commentRequest = /\b(portfolio|sample work|work samples|samples)\b.{0,180}\b(comment|comments)\b|\b(comment|comments)\b.{0,180}\b(portfolio|sample work|work samples|samples)\b|\b(drop|post|share|leave)\b.{0,100}\b(in|under|below)\s+(the\s+)?comments?\b/i.test(text);
  const privateMessageRequest = /\b(send|message|dm|pm|contact)\b.{0,100}\b(private message|inbox|pm|dm)\b|\b(private message|inbox)\b.{0,100}\b(send|message|contact)\b/i.test(text);
  const invitedEmail = emails.find(candidate => emailApplicationsInvited(text, candidate));
  const contactMethod = commentRequest
    ? "Share portfolio or samples in the original post comments"
    : privateMessageRequest
      ? "Client says they will contact shortlisted applicants by private message"
      : invitedEmail ? "Email explicitly invited for this project" : applicationUrl ? "Application link found on source page" : "";
  const locationRestriction = /\b(\w[\w -]{0,30} only|only applicants? from|must be based in|residents? of|citizens? of)\b/i.test(text)
    ? "Possible location eligibility restriction — verify with client before applying"
    : /\b(preferably based in|preferred location|ideally based in)\b/i.test(text)
      ? "Client states a preferred location — confirm whether international applicants are accepted"
      : "";
  return { email: invitedEmail || "", applicationUrl, contactMethod, locationRestriction };
}

async function reviewNewOpportunityContacts(env, rows) {
  if (!env.TAVILY_API_KEY || !rows.length) return { checked: 0, invitedEmails: 0, failed: Math.min(rows.length, 5) };
  const batch = rows.slice(0, 5);
  try {
    const response = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
      body: JSON.stringify({ urls: batch.map(row => row.source_url), extract_depth: "advanced", format: "markdown" })
    });
    if (!response.ok) return { checked: 0, invitedEmails: 0, failed: batch.length };
    const payload = await response.json();
    const pageMap = new Map((payload.results || []).filter(item => item.url && item.raw_content).map(item => [item.url, String(item.raw_content)]));
    let invitedEmails = 0, checked = 0;
    for (const row of batch) {
      const pageText = pageMap.get(row.source_url);
      if (!pageText) continue;
      checked++;
      const contact = extractContactDetails(pageText, row.source_url);
      const block = [
        contact.email ? "Contact email (found on source page): " + contact.email : "",
        contact.email ? "Email outreach permitted (public contact on source page): yes" : "",
        contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
        contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
        contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
      ].filter(Boolean).join("\n");
      const description = (String(row.description || "").slice(0, 10000) + (block ? "\n\n" + block : "")).slice(0, 12000);
      const notes = (String(row.notes || "") + "\nContact review completed " + new Date().toISOString() +
        (contact.email ? " — explicit project email invitation verified on original listing." : " — no explicit project email invitation found on original listing.")).slice(0, 4000);
      await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ? WHERE id = ?").bind(description, notes, row.id).run();
      if (contact.email) invitedEmails++;
    }
    return { checked, invitedEmails, failed: batch.length - checked };
  } catch {
    return { checked: 0, invitedEmails: 0, failed: batch.length };
  }
}

async function findPublicContactEmail(env, title, sourceUrl) {
  if (!env.TAVILY_API_KEY || !title) return { email: "", sourceUrl: "" };
  const query = '"' + String(title).replace(/["\r\n]/g, " ").slice(0, 140) + '" (email OR "contact us" OR "contact email")';
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
      body: JSON.stringify({ query, topic: "general", search_depth: "advanced", max_results: 5, include_raw_content: true })
    });
    if (!response.ok) return { email: "", sourceUrl: "" };
    const payload = await response.json();
    for (const item of (payload.results || [])) {
      const resultUrl = String(item.url || "");
      let host = "";
      try { host = new URL(resultUrl).hostname.toLowerCase(); } catch {}
      if (/upwork|fiverr|freelancer|linkedin|reddit|facebook|instagram|indeed|glassdoor/.test(host)) continue;
      const details = extractContactDetails([item.title, item.content, item.raw_content].filter(Boolean).join("\n"), sourceUrl);
      if (details.email) return { email: details.email, sourceUrl: resultUrl };
    }
  } catch {}
  return { email: "", sourceUrl: "" };
}


const DEFAULT_AUTOPILOT_SKILLS = ["WordPress website", "App development", "SEO", "Canva graphic design", "YouTube thumbnails", "video editing", "social media marketing", "article writing", "Excel data entry"];

function isAllowedApplicationRoute(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.toLowerCase();
    if (/\/(blog|articles?|guides?|learn|courses?|academy|job-search|job-searches|search|promo|resume|categories|tags)(\/|$)/i.test(path)) return false;
    if (host === "upwork.com") return /^\/freelance-jobs\/apply\/[^/]+~\d+\/?$/i.test(path);
    if (host === "jobs.wordpress.net") return /^\/job\/[^/]+\/?$/i.test(path);
    if (host === "weworkremotely.com") return /^\/remote-jobs\/[^/]+\/?$/i.test(path);
    if (host === "workingnomads.com") return /^\/job\/(go\/)?\d+\/?$/i.test(path);
    if (host === "twine.net") return /^\/projects\/[^/]+\/?$/i.test(path);
    if (host === "indeed.com") return /^\/(viewjob|job)\/?$/i.test(path) && !!(url.searchParams.get("jk") || url.searchParams.get("vjk"));
    if (host === "freelancer.com" || host === "freelancer.in") return /^\/projects\/[^/]+\/[^/]+\/?$/i.test(path);
    if (/\/(apply|application|submit|forms?)(\/|$)/i.test(path)) return true;
    if (host === "docs.google.com" && /^\/forms\//i.test(path)) return true;
    return false;
  } catch { return false; }
}

function buildScheduledProposal(row) {
  const title = String(row.title || "Freelance project").slice(0, 220);
  const brief = String(row.description || "").replace(/Email outreach permitted[^\n]*|Contact email \(found on source page\):[^\n]*|Application link \(found on source page\):[^\n]*/gi, " ").replace(/\s+/g, " ").trim().slice(0, 650);
  const text = (title + " " + brief).toLowerCase();
  const focus = text.includes("wordpress") ? "I can help with the WordPress work, confirm the required pages or fixes, and test the result." :
    text.includes("seo") ? "I can review the target pages and keywords, identify practical SEO improvements, and provide a prioritized implementation report." :
    text.includes("video") || text.includes("editor") ? "I can prepare polished video and social-media assets and revise the result against your feedback." :
    text.includes("canva") || text.includes("graphic") || text.includes("thumbnail") ? "I can create clean, on-brand visual assets in the agreed formats." :
    text.includes("excel") || text.includes("data") ? "I can organize and validate the data and check the finished spreadsheet for consistency." :
    text.includes("article") || text.includes("writing") ? "I can prepare clear, audience-focused written content following your topic and tone." :
    "I can review the requirements, propose a practical workflow, and deliver the agreed work in reviewable stages.";
  return {
    subject: "Proposal: " + title,
    body: "Hello there,\n\nI reviewed your project listing" + (brief ? ", including: " + brief : "") + ".\n\n" + focus +
      "\n\nMy proposed approach:\n1. Confirm the scope, deliverables and acceptance criteria.\n2. Agree on the price, milestones and deadline before work starts.\n3. Complete the work and share a review version.\n4. Make the agreed revisions and deliver the final files.\n\nCould you share the expected deliverables, deadline and any reference examples? I can then confirm a fair quote and delivery schedule.\n\nBest regards\nSanjiv Sinha"
  };
}


async function ensureEmailScheduleTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS proposal_email_schedule (id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, scheduled_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', last_error TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at TEXT)");
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_proposal_email_schedule_due ON proposal_email_schedule(status, scheduled_at)");
}
async function getNextProposalEmailSlot(env, requestedAt = Date.now() + 10 * 60000) {
  await ensureEmailScheduleTables(env);
  const now = Date.now();
  const latestQueued = await env.DB.prepare("SELECT MAX(scheduled_at) AS latest FROM proposal_email_schedule WHERE status='queued'").first();
  const latestSent = await env.DB.prepare("SELECT MAX(sent_at) AS latest FROM proposals WHERE sent_at IS NOT NULL").first();
  const latestTime = Math.max(latestQueued?.latest ? Date.parse(latestQueued.latest) : 0, latestSent?.latest ? Date.parse(latestSent.latest) : 0);
  const cutoff = new Date(now - 24 * 60 * 60000).toISOString();
  const recent = await env.DB.prepare("SELECT sent_at AS at FROM proposals WHERE sent_at >= ? UNION ALL SELECT scheduled_at AS at FROM proposal_email_schedule WHERE status='queued' AND scheduled_at >= ? ORDER BY at ASC").bind(cutoff, cutoff).all();
  const times = (recent.results || []).map(row => Date.parse(row.at)).filter(Number.isFinite).sort((a, b) => a - b);
  let candidate = Math.max(now + 10 * 60000, Number(requestedAt) || 0, latestTime ? latestTime + 60 * 60000 : 0);
  // Re-check the entire rolling 24-hour window after every shift. This also
  // clamps manually selected later times when they would create an 11th send.
  for (let pass = 0; pass < 1000; pass++) {
    const windowStart = candidate - 24 * 60 * 60000;
    const inWindow = times.filter(at => at > windowStart && at <= candidate);
    if (inWindow.length < 10) return new Date(candidate).toISOString();
    candidate = inWindow[0] + 24 * 60 * 60000 + 60000;
  }
  throw new Error("Could not find an available email slot within the scheduling window.");
}

async function deferQueuedProposalEmailsToNextISTDay(env, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(now);
  const part = name => Number(parts.find(item => item.type === name)?.value || 0);
  const nextMidnightIST = Date.UTC(part("year"), part("month") - 1, part("day") + 1) - 330 * 60000;
  const queued = await env.DB.prepare("SELECT id, scheduled_at FROM proposal_email_schedule WHERE status='queued' ORDER BY scheduled_at ASC").all();
  const rows = queued.results || [];
  if (!rows.length || Date.parse(rows[0].scheduled_at) >= nextMidnightIST) return;
  const updates = rows.map((row, index) => env.DB.prepare("UPDATE proposal_email_schedule SET scheduled_at=? WHERE id=? AND status='queued'").bind(new Date(nextMidnightIST + index * 60 * 60000).toISOString(), row.id));
  if (updates.length) await env.DB.batch(updates);
}

async function processScheduledProposalEmails(env) {
  if (!env.DB || !env.SESSION_SIGNING_KEY) return;
  await ensureEmailScheduleTables(env);
  const now = new Date();
  // The daily cap follows the India calendar day, not a rolling 24-hour window.
  const counts = await env.DB.prepare("SELECT SUM(CASE WHEN date(datetime(sent_at), '+330 minutes') = date('now', '+330 minutes') THEN 1 ELSE 0 END) AS sent_day, SUM(CASE WHEN sent_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour') THEN 1 ELSE 0 END) AS sent_hour, MAX(sent_at) AS last_sent FROM proposals WHERE sent_at IS NOT NULL").first();
  if (Number(counts?.sent_day || 0) >= 10) {
    await deferQueuedProposalEmailsToNextISTDay(env, now);
    return;
  }
  if (Number(counts?.sent_hour || 0) >= 1 || (counts?.last_sent && now.getTime() - Date.parse(counts.last_sent) < 60 * 60000)) return;
  const item = await env.DB.prepare("SELECT * FROM proposal_email_schedule WHERE status='queued' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 1").bind(now.toISOString()).first();
  if (!item) return;
  try {
    const session = await createSession(env.SESSION_SIGNING_KEY);
    const response = await fetch("https://freelancepilot-api.qtx1356.workers.dev/api/proposals/" + encodeURIComponent(item.proposal_id) + "/send", { method:"POST", headers:{authorization:"Bearer "+session,"content-type":"application/json"}, body:JSON.stringify({approved:true,to:item.to_email,subject:item.subject,body:item.body}) });
    const result = await response.json().catch(()=>({}));
    if (response.ok) await env.DB.prepare("UPDATE proposal_email_schedule SET status='sent', sent_at=CURRENT_TIMESTAMP, last_error=NULL WHERE id=? AND status='queued'").bind(item.id).run();
    else await env.DB.prepare("UPDATE proposal_email_schedule SET status=?, last_error=? WHERE id=? AND status='queued'").bind(response.status===429||response.status>=500?"queued":"failed",String(result.error||"Scheduled send failed").slice(0,240),item.id).run();
  } catch(error) { await env.DB.prepare("UPDATE proposal_email_schedule SET last_error=? WHERE id=? AND status='queued'").bind(String(error?.message||error).slice(0,240),item.id).run(); }
}
async function ensureAutomationTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS automation_settings (id TEXT PRIMARY KEY, skills_json TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS automation_runs (id TEXT PRIMARY KEY, status TEXT NOT NULL, summary_json TEXT, started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at TEXT)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs(started_at DESC)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled) VALUES ('owner', ?, 1)").bind(JSON.stringify(DEFAULT_AUTOPILOT_SKILLS)).run();
}

async function ensureReplyDraftColumns(env) {
  for (const [name, type] of [["reply_draft_subject","TEXT"],["reply_draft_body","TEXT"],["reply_draft_message_id","TEXT"],["reply_draft_created_at","TEXT"]]) {
    try { await env.DB.prepare("ALTER TABLE proposals ADD COLUMN " + name + " " + type).run(); } catch {}
  }
}

async function createClientReplyDraft(env, proposal, reply) {
  const classification = String(reply.classification || "needs_review");
  const context = String(reply.snippet || "").slice(0, 1200);
  const title = String(proposal.subject || "Your project").slice(0, 180);
  const prompt = [
    "Write a concise, professional email reply for freelancer Sanjiv Sinha.",
    "DRAFT ONLY. Never send or schedule it, accept a project, quote a price, promise a deadline, or claim work has started.",
    "Do not invent facts, credentials, portfolio links, availability, prices or deliverables.",
    "If the client appears to offer the project, thank them and ask to confirm exact scope, budget, milestones, required access/materials and deadline before any commitment.",
    "If they ask a question, answer only what can be supported; otherwise ask a clear follow-up.",
    "If negative, politely acknowledge and close. If unclear, ask one concise clarifying question.",
    "Return only the email body, ending with Best regards, Sanjiv Sinha.",
    "Classification: " + classification,
    "Original proposal subject: " + title,
    "Client reply excerpt: " + context
  ].join("\n\n");
  let body = "";
  if (env.AI) {
    try {
      const result = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          { role: "system", content: "Draft careful client email replies. Never send messages or make commercial commitments." },
          { role: "user", content: prompt }
        ]
      });
      body = String(result?.response || result?.output || "").trim();
    } catch {}
  }
  if (body.length < 40) {
    if (classification === "negative") body = "Hello,\n\nThank you for letting me know. I appreciate your time and consideration. If a suitable project comes up in the future, I would be glad to hear from you.\n\nBest regards,\nSanjiv Sinha";
    else if (classification === "positive") body = "Hello,\n\nThank you for your positive response. I would be happy to discuss the next steps. Before I confirm, could you please share the exact deliverables, agreed budget, milestones, required materials or access, and target deadline? I will review these details and confirm the plan before any work begins.\n\nBest regards,\nSanjiv Sinha";
    else if (classification === "question") body = "Hello,\n\nThank you for getting back to me. I would be happy to clarify. Could you please share any additional details about the expected deliverables, budget range and target timeline so I can give you an accurate response?\n\nBest regards,\nSanjiv Sinha";
    else body = "Hello,\n\nThank you for your message. I appreciate the update. Could you please clarify the next step you would like me to take and any details I should consider? I will review them and get back to you.\n\nBest regards,\nSanjiv Sinha";
  }
  return { subject: "Re: " + title, body: body.slice(0, 12000) };
}

async function processApprovedProjectWork(env) {
  if (!env.DB || (!env.AI && !env.OPENAI_API_KEY)) return { generated: 0, reason: "AI work generation is not configured." };
  await ensureProjectExecutionTables(env);
  const task = await env.DB.prepare(
    "SELECT t.id FROM project_tasks t JOIN projects p ON p.id=t.project_id WHERE p.status IN ('Client approved','In progress','Review') AND t.status='Planned' AND t.task_type IN ('development','production','quality','review','delivery') AND NOT EXISTS (SELECT 1 FROM project_artifacts a WHERE a.task_id=t.id AND a.status IN ('Draft — owner review required','Approved for delivery')) ORDER BY CASE WHEN p.due_date IS NULL OR p.due_date='' THEN 1 ELSE 0 END, date(p.due_date) ASC, t.sort_order ASC, t.priority ASC LIMIT 1"
  ).first();
  if (!task) return { generated: 0, reason: "No unstarted production tasks in approved projects." };
  const result = await generateProjectTaskArtifact(env, task.id);
  return { generated: 1, projectId: result.artifact.projectId, taskId: task.id, title: result.artifact.title, status: result.artifact.status };
}

async function ensureProjectExecutionTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_workspaces (id TEXT PRIMARY KEY, project_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'planning', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_tasks (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, task_type TEXT NOT NULL DEFAULT 'work', acceptance_criteria TEXT, status TEXT NOT NULL DEFAULT 'Planned', priority INTEGER NOT NULL DEFAULT 3, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_tasks_queue ON project_tasks(status, priority, sort_order)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id, sort_order)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_artifacts (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT NOT NULL, title TEXT NOT NULL, artifact_type TEXT NOT NULL DEFAULT 'document', content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Draft', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_project_artifacts_project ON project_artifacts(project_id, created_at DESC)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_artifact_reviews (id TEXT PRIMARY KEY, artifact_id TEXT NOT NULL, project_id TEXT NOT NULL, action TEXT NOT NULL, notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_artifact_reviews_artifact ON project_artifact_reviews(artifact_id, created_at DESC)").run();
}

function buildProjectTaskPlan(project) {
  const scope = String(project.scope || "").slice(0, 10000);
  const text = (String(project.name || "") + " " + scope).toLowerCase();
  const tasks = [
    ["Confirm requirements and acceptance criteria", "planning", "Break the agreed scope into measurable deliverables and confirm any missing inputs.", "Every deliverable, dependency and acceptance condition is recorded.", 1],
    ["Prepare project workspace and assets", "setup", "Create an isolated work area for this client and organise supplied files, references and access details.", "Project materials are organised separately and access is limited to this project.", 2]
  ];
  if (/wordpress|website|web site|webpage|landing page|site\b/.test(text)) {
    tasks.push(["Implement website structure and content", "development", "Build the agreed pages, navigation, layout and content using the approved brief.", "All agreed pages and sections are present and match the approved scope.", 2]);
    tasks.push(["Test website functionality and responsiveness", "quality", "Check navigation, forms, links, mobile layout, desktop layout and supported browsers.", "No critical broken links, unusable forms or layout defects remain.", 1]);
  }
  if (/seo|search engine|keyword/.test(text)) {
    tasks.push(["Complete SEO research and implementation", "production", "Review target keywords, page intent, metadata, content and technical SEO requirements.", "Target pages and keyword recommendations are documented and changes are validated.", 2]);
    tasks.push(["Validate SEO deliverables", "quality", "Check titles, descriptions, headings, indexability signals, internal links and reporting.", "SEO checklist and before/after findings are recorded.", 1]);
  }
  if (/app\b|application|mobile app|software|dashboard|api/.test(text)) {
    tasks.push(["Implement agreed application features", "development", "Build the approved features in a project-isolated environment.", "Each agreed feature works against its acceptance criteria.", 2]);
    tasks.push(["Run application and integration tests", "quality", "Test core flows, validation, error handling, permissions and integrations.", "Critical flows pass and failures are documented or fixed.", 1]);
  }
  if (/social media|instagram|facebook|content calendar|reels|post/.test(text)) {
    tasks.push(["Create social media content and assets", "production", "Prepare the agreed content, captions, designs and publishing schedule.", "Assets follow the approved brand, format, quantity and schedule.", 2]);
    tasks.push(["Review content formats and links", "quality", "Check spelling, dimensions, platform requirements, links and brand consistency.", "All assets pass the agreed content and format checklist.", 1]);
  }
  if (/video|editing|youtube|thumbnail/.test(text)) {
    tasks.push(["Produce video and visual deliverables", "production", "Create the agreed edits, graphics, thumbnails and export files.", "Exports match the requested duration, resolution, format and creative brief.", 2]);
    tasks.push(["Review playback and export quality", "quality", "Check playback, audio, transitions, text, thumbnail legibility and final exports.", "Files open correctly and pass the visual/audio review.", 1]);
  }
  if (/article|writing|blog|copywriting|content/.test(text)) {
    tasks.push(["Draft written content", "production", "Prepare the agreed copy using the client's topic, audience, tone and structure.", "Draft meets the agreed length, structure, tone and topic requirements.", 2]);
    tasks.push(["Proofread and verify content", "quality", "Check grammar, factual claims, originality risks, links and formatting.", "Final copy is proofread and sources or claims needing client confirmation are flagged.", 1]);
  }
  if (/excel|spreadsheet|data entry|csv|data cleaning/.test(text)) {
    tasks.push(["Process and organise project data", "production", "Prepare the agreed spreadsheet, data entry, cleanup or reporting output.", "Required rows, columns, formats and calculations are completed.", 2]);
    tasks.push(["Validate data and spreadsheet outputs", "quality", "Check duplicates, missing values, formulas, totals and file readability.", "Validation checks pass and exceptions are documented.", 1]);
  }
  tasks.push(
    ["Internal quality review and revisions", "quality", "Review every deliverable against the agreed scope and correct defects before client review.", "All required checks pass; unresolved issues are clearly recorded.", 1],
    ["Prepare client review package", "review", "Package preview files, change notes and any questions requiring client input.", "Client receives a clear review package and outstanding decisions are identified.", 2],
    ["Final delivery and handover", "delivery", "Prepare final files, access instructions and a concise handover after acceptance.", "Final deliverables and handover details are recorded against this project.", 1]
  );
  const unique = [];
  const seen = new Set();
  for (const task of tasks) { const key = task[0].toLowerCase(); if (!seen.has(key)) { seen.add(key); unique.push(task); } }
  return unique.map((t, i) => ({ title:t[0], task_type:t[1], description:t[2], acceptance_criteria:t[3], priority:t[4], sort_order:i+1 }));
}

async function generateProjectTaskArtifact(env, taskId) {
  if (!env.OPENAI_API_KEY && !env.AI) throw new Error("AI production is not configured. Enable the Cloudflare Workers AI binding or add OPENAI_API_KEY as a Worker secret.");
  await ensureProjectExecutionTables(env);
  const row = await env.DB.prepare("SELECT t.*, p.name AS project_name, p.client_name, p.scope AS project_scope, p.status AS project_status, p.due_date FROM project_tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? LIMIT 1").bind(taskId).first();
  if (!row) throw new Error("Project task not found.");
  if (!["Client approved", "In progress", "Review"].includes(String(row.project_status || ""))) throw new Error("Work can only be generated for an approved or active client project.");
  if (row.status === "Completed") throw new Error("This task is already marked completed.");
  const prompt = [
    "You are a careful freelance production assistant. Create a useful first-draft work product for the task below.",
    "Do not claim external websites, accounts, files, deployments, or integrations were changed unless the supplied information proves it.",
    "Do not invent client facts, credentials, metrics, research findings, or source citations. Mark missing inputs clearly as [CLIENT INPUT REQUIRED].",
    "Make the output practical, complete, well structured, and ready for owner review. Include a short QA checklist and list assumptions at the end.",
    "Project: " + String(row.project_name || "").slice(0, 300),
    "Client: " + String(row.client_name || "").slice(0, 200),
    "Deadline: " + String(row.due_date || "Not specified"),
    "Approved project scope:\n" + String(row.project_scope || "").slice(0, 12000),
    "Task: " + String(row.title || "").slice(0, 300),
    "Task description: " + String(row.description || "").slice(0, 5000),
    "Acceptance criteria: " + String(row.acceptance_criteria || "").slice(0, 3000),
    "Return the deliverable itself in Markdown. Avoid generic advice in place of the requested work."
  ].join("\n\n");
  let content = "";
  if (env.OPENAI_API_KEY) {
    const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { authorization: "Bearer " + env.OPENAI_API_KEY, "content-type": "application/json" }, body: JSON.stringify({ model: env.OPENAI_MODEL || "gpt-4.1-mini", input: prompt, max_output_tokens: 5000 }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.error?.message || "OpenAI could not generate the work output.").slice(0, 260));
    content = String(payload.output_text || (payload.output || []).flatMap(item => item.content || []).map(item => item.text || "").join("\n")).trim();
  } else {
    const result = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast", { messages: [{ role: "system", content: "Create accurate, practical freelance deliverables. Never invent client facts or claim external changes. Mark missing inputs clearly." }, { role: "user", content: prompt }] });
    content = String(result?.response || result?.output || "").trim();
  }
  if (content.length < 80) throw new Error("AI provider returned an empty or incomplete deliverable.");
  const artifactId = crypto.randomUUID(), title = String(row.title || "Project deliverable").slice(0, 240);
  await env.DB.prepare("INSERT INTO project_artifacts (id, project_id, task_id, title, artifact_type, content, status) VALUES (?, ?, ?, ?, 'markdown', ?, 'Draft — owner review required')").bind(artifactId, row.project_id, taskId, title, content.slice(0, 50000)).run();
  await env.DB.prepare("UPDATE project_tasks SET status='Review', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(taskId).run();
  await env.DB.prepare("UPDATE project_workspaces SET status='active', updated_at=CURRENT_TIMESTAMP WHERE project_id=?").bind(row.project_id).run();
  await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_artifact_generated', 'project', ?, ?, ?)").bind(row.project_id, "Draft deliverable generated for owner review", JSON.stringify({ taskId, artifactId, characters: content.length })).run();
  return { artifact: { id: artifactId, projectId: row.project_id, taskId, title, content, status: "Draft — owner review required" } };
}

async function fetchPublicPageText(url) {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return "";
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return "";
    const response = await fetch(parsed.toString(), {
      headers: { "user-agent": "FreelancePilot/1.0 (+public project-page contact review)", "accept": "text/html,text/plain,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) return "";
    const type = response.headers.get("content-type") || "";
    if (!/text\/html|text\/plain|application\/xhtml\+xml/i.test(type)) return "";
    const html = (await response.text()).slice(0, 350000);
    return html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<\/(p|div|li|br|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/\s+/g, " ").trim().slice(0, 12000);
  } catch { return ""; }
}

async function searchPublicWebFallback(query, limit = 10, allowedHost = "") {
  const headers = { "user-agent": "Mozilla/5.0 (compatible; FreelancePilot/1.0)", "accept": "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8" };
  // Try DuckDuckGo HTML first, then Bing RSS. Neither requires an API key.
  try {
    const response = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), {
      headers, redirect: "follow", signal: AbortSignal.timeout(12000)
    });
    if (response.ok) {
      const html = (await response.text()).slice(0, 220000);
      // Attribute order varies; parse anchor attributes independently.
      const items = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => {
        const attrs = match[1] || "";
        const classMatch = attrs.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
        if (!classMatch || !/\bresult__a\b/i.test(classMatch[2])) return null;
        const hrefMatch = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i);
        if (!hrefMatch) return null;
        let target = hrefMatch[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"');
        try {
          const parsed = new URL(target, "https://duckduckgo.com");
          const redirected = parsed.searchParams.get("uddg");
          if (redirected) target = redirected;
        } catch {}
        const title = match[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
        const nearby = html.slice(match.index || 0, (match.index || 0) + 2200);
        const snippetMatch = nearby.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
        const content = snippetMatch ? snippetMatch[1].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() : "";
        let valid = false;
        try { const parsed = new URL(target); valid = /^https?:$/.test(parsed.protocol) && !/duckduckgo\.com$/i.test(parsed.hostname); } catch {}
        return { title, url: target, content, raw_content: "", _valid: valid };
      }).filter(item => {
        if (!item || !item.title || !item._valid) return false;
        if (!allowedHost) return true;
        try {
          const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "");
          return host === allowedHost || host.endsWith("." + allowedHost);
        } catch { return false; }
      }).map(({_valid, ...item}) => item);
      if (items.length) return items.slice(0, limit);
    }
  } catch {}
  try {
    const url = "https://www.bing.com/search?format=rss&count=" + Math.min(10, limit) + "&q=" + encodeURIComponent(query);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return [];
    const xml = (await response.text()).slice(0, 180000);
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(match => {
      const part = match[1];
      const field = name => {
        const found = part.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)<\/" + name + ">", "i"));
        return found ? found[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim() : "";
      };
      return { title: field("title"), url: field("link"), content: field("description"), raw_content: "" };
    }).filter(item => {
      if (!item.title || !/^https?:\/\//i.test(item.url)) return false;
      if (!allowedHost) return true;
      try {
        const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, "");
        return host === allowedHost || host.endsWith("." + allowedHost);
      } catch { return false; }
    });
    return items.slice(0, limit);
  } catch { return []; }
}
async function refreshScheduledOpportunityContacts(env, limit = 3) {
  const summary = { checked: 0, pageExtracted: 0, emailsFound: 0, invitationsVerified: 0, contactRoutesFound: 0, errors: [] };
  // Review never-checked opportunities first, then rotate through the oldest review timestamps.
  // Every attempt, including blocked or timed-out pages, must be stamped. Otherwise the same
  // unextractable records stay at the head of the queue and starve every later opportunity.
  // Contact extraction remains bounded and sequential to stay within Worker subrequest limits.
  const selected = await env.DB.prepare(
    "SELECT id, title, source_url, description, notes FROM opportunities WHERE source_url IS NOT NULL AND source_url != '' ORDER BY CASE WHEN instr(notes, 'Scheduled contact review ') = 0 AND instr(notes, 'Contact review completed 20') = 0 THEN 0 ELSE 1 END, CASE WHEN instr(notes, 'Scheduled contact review ') > 0 THEN substr(notes, instr(notes, 'Scheduled contact review ') + 25, 24) WHEN instr(notes, 'Contact review completed 20') > 0 THEN substr(notes, instr(notes, 'Contact review completed ') + 25, 24) ELSE COALESCE(created_at, updated_at) END ASC, created_at ASC LIMIT ?"
  ).bind(Math.min(Math.max(Number(limit) || 3, 1), 3)).all();
  const rows = selected.results || [];
  for (const row of rows) {
    summary.checked++;
    const reviewedAt = new Date().toISOString();
    let pageText = "";
    try {
      pageText = await fetchPublicPageText(row.source_url);
    } catch (error) {
      summary.errors.push("Source page fetch failed: " + String(error?.message || error).slice(0, 140));
    }
    // Feeds may provide a separate application route even when the listing page blocks reads.
    const feedApplyMatch = String(row.description || "").match(/Application link from job feed:\s*(https?:\/\/[^\s<>"']+)/i);
    let feedApplyUrl = "";
    if (feedApplyMatch) {
      try {
        const parsedApply = new URL(feedApplyMatch[1].replace(/[.,;]+$/, ""));
        if (/^https?:$/.test(parsedApply.protocol) && !parsedApply.username && !parsedApply.password &&
            parsedApply.href !== row.source_url) feedApplyUrl = parsedApply.href;
      } catch {}
    }
    let applicationPageText = "";
    if (feedApplyUrl) {
      try { applicationPageText = await fetchPublicPageText(feedApplyUrl); }
      catch (error) { summary.errors.push("Application page fetch failed: " + String(error?.message || error).slice(0, 120)); }
    }
    const combinedPageText = [pageText, applicationPageText].filter(Boolean).join("\n");
    if (!combinedPageText) {
      summary.errors.push("Listing and application pages could not be extracted: " + String(row.title || row.source_url).slice(0, 100));
      const oldNotes = String(row.notes || "").replace(/\n?Scheduled contact review[^\n]*/g, "");
      const notes = [oldNotes, "Scheduled contact review " + reviewedAt + " — listing and application pages could not be extracted; moved to next review slot."].filter(Boolean).join("\n").slice(0, 4000);
      await env.DB.prepare("UPDATE opportunities SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(notes, row.id).run();
      continue;
    }
    summary.pageExtracted++;
    const contact = extractContactDetails(combinedPageText, row.source_url);
    if (!contact.applicationUrl && feedApplyUrl) contact.applicationUrl = feedApplyUrl;
    if (!contact.contactMethod && feedApplyUrl) contact.contactMethod = "Application link supplied by the original public job feed";
    const email = contact.email || "";
    const invitation = email && emailApplicationsInvited(combinedPageText, email);
    if (email) summary.emailsFound++;
    if (invitation) summary.invitationsVerified++;
    if (contact.applicationUrl || contact.contactMethod) summary.contactRoutesFound++;
    const contactBlock = [
      email ? "Contact email (found on source page): " + email : "",
      invitation ? "Email outreach permitted (public contact on source page): yes" : "",
      contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
      contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
      contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
    ].filter(Boolean).join("\n");
    const baseDescription = String(row.description || "").replace(/\n\nContact email \(found on source page\):[^\n]*(?:\n[^\n]*)*/g, "").slice(0, 10000);
    const description = contactBlock ? (baseDescription + "\n\n" + contactBlock).slice(0, 12000) : baseDescription;
    const oldNotes = String(row.notes || "").replace(/\n?Scheduled contact review[^\n]*/g, "");
    const resultLabel = email ? "source-page email extracted" : contact.applicationUrl || contact.contactMethod ? "application/contact route extracted" : "no source-page contact route found";
    const notes = [oldNotes, "Scheduled contact review " + reviewedAt + " — " + resultLabel + "."].filter(Boolean).join("\n").slice(0, 4000);
    await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(description, notes, row.id).run();
  }
  return summary;
}
function classifyInboundReply(subject, snippet) {
  const text = (String(subject || "") + " " + String(snippet || "")).toLowerCase();
  if (/\b(not interested|no thanks|decline|reject|already hired|position filled|not available)\b/.test(text)) return "negative";
  if (/\b(full[- ]time|40 hours?\s*(?:per|\/)\s*week|permanent role|employment opportunity|salary|employee position)\b/.test(text) &&
      /\b(job|role|position|hours|salary|employment|candidate)\b/.test(text)) return "employment";
  if (/\b(join(?:ing)? your network|offer my services|my portfolio|hire me|looking for freelance work|seeking freelance work|available for freelance|freelance (?:video )?editor with experience|i am a freelance|i'm a freelance|i work as a freelance|i can provide (?:editing|design|seo|development)|i provide (?:editing|design|seo|development) services)\b/.test(text)) return "service_provider";
  if (/\b(accept|accepted|let us proceed|let's proceed|start the project|you are hired|we would like to hire|go ahead|we'd like to work with you|we want to proceed with your proposal)\b/.test(text)) return "positive";
  if (/\b(what is your|could you|can you|please share|send me|how much|when can|timeline|budget|portfolio|sample|deliverables)\b/.test(text)) return "question";
  if (/\b(unsubscribe|out of office|automatic reply|auto-reply|do not reply)\b/.test(text)) return "automated";
  return "needs_review";
}

async function checkGmailReplies(env, origin = "", allowedOrigins = new Set()) {
      try {
        await ensureReplyDraftColumns(env);
        const connection = await env.DB.prepare("SELECT email, encrypted_refresh_token FROM gmail_connection WHERE id='owner'").first();
        if (!connection) return withCors(json({ error: "Connect Gmail first." }, 409), origin, allowedOrigins);
        const refreshToken = await decryptToken(connection.encrypted_refresh_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" })
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) return withCors(json({ error: "Gmail permission needs refreshing. Reconnect Gmail and try again." }, 409), origin, allowedOrigins);
        const headers = { authorization: "Bearer " + tokenData.access_token };
        const proposals = await env.DB.prepare("SELECT id, gmail_message_id, client_email, subject, status, delivery_status FROM proposals WHERE gmail_message_id IS NOT NULL AND status IN ('Sent','Failed') ORDER BY sent_at DESC LIMIT 100").all();
        let checked = 0, repliesFound = 0, bouncesFound = 0;
        let messageFetchFailures = 0, threadFetchFailures = 0, missingThreadIds = 0, sentMessageNotFound = 0;
        const diagnostics = [];
        const results = [];
        for (const proposal of proposals.results || []) {
          checked++;
          const sentResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(proposal.gmail_message_id) + "?format=metadata&metadataHeaders=Message-ID", { headers });
          if (!sentResponse.ok) {
            messageFetchFailures++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "gmail_message_lookup", httpStatus: sentResponse.status });
            continue;
          }
          const sentMessage = await sentResponse.json();
          if (!sentMessage.threadId) {
            missingThreadIds++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "missing_thread_id" });
            continue;
          }
          const threadResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/threads/" + encodeURIComponent(sentMessage.threadId) + "?format=metadata&metadataHeaders=From&metadataHeaders=Date&metadataHeaders=Subject", { headers });
          if (!threadResponse.ok) {
            threadFetchFailures++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "gmail_thread_lookup", httpStatus: threadResponse.status });
            continue;
          }
          const thread = await threadResponse.json();
          const messages = thread.messages || [];
          const sentIndex = messages.findIndex(message => message.id === proposal.gmail_message_id);
          if (sentIndex < 0) {
            sentMessageNotFound++;
            if (diagnostics.length < 10) diagnostics.push({ proposalId: proposal.id, stage: "sent_message_not_in_thread", threadMessageCount: messages.length });
            continue;
          }
          const laterMessages = messages.slice(sentIndex + 1);
          const bounceMessage = laterMessages.find(message => {
            const messageHeaders = message.payload?.headers || [];
            const fromHeader = messageHeaders.find(h => h.name?.toLowerCase() === "from")?.value || "";
            const subjectHeader = messageHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || "";
            const sender = fromHeader.toLowerCase();
            const subject = subjectHeader.toLowerCase();
            return (/(mailer-daemon|postmaster|mail delivery subsystem)/i.test(sender) &&
              /(delivery status notification|undeliver|delivery failure|address not found|mail delivery failed)/i.test(subject + " " + String(message.snippet || "")));
          });
          if (bounceMessage) {
            const bounceHeaders = bounceMessage.payload?.headers || [];
            const bounceSubject = bounceHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || "Delivery failure";
            const bounceSnippet = String(bounceMessage.snippet || "The recipient mail server reported a delivery failure.").slice(0, 500);
            const checkedAt = new Date(Number(bounceMessage.internalDate || Date.now())).toISOString();
            await env.DB.prepare("UPDATE proposals SET status = 'Failed', delivery_status = 'bounced', delivery_error = ?, delivery_checked_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
              .bind(bounceSnippet, checkedAt, proposal.id).run();
            results.push({ proposalId: proposal.id, title: proposal.subject || "Proposal", type: "bounce", subject: bounceSubject, snippet: bounceSnippet, receivedAt: checkedAt });
            bouncesFound++;
            continue;
          }
          const inbound = laterMessages.filter(message => {
            const fromHeader = (message.payload?.headers || []).find(h => h.name?.toLowerCase() === "from")?.value || "";
            const emailMatch = fromHeader.match(/<([^>]+)>/) || fromHeader.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
            const sender = (emailMatch?.[1] || emailMatch?.[0] || "").toLowerCase();
            return sender && sender !== String(connection.email).toLowerCase();
          });
          if (!inbound.length) continue;
          const latest = inbound[inbound.length - 1];
          const messageHeaders = latest.payload?.headers || [];
          const from = messageHeaders.find(h => h.name?.toLowerCase() === "from")?.value || proposal.client_email || "Client";
          const replyDate = messageHeaders.find(h => h.name?.toLowerCase() === "date")?.value || new Date(Number(latest.internalDate || Date.now())).toISOString();
          const replySubject = messageHeaders.find(h => h.name?.toLowerCase() === "subject")?.value || proposal.subject || "Client reply";
          const snippet = String(latest.snippet || "").slice(0, 500);
          const replyClassification = classifyInboundReply(replySubject, snippet);
          await env.DB.prepare("UPDATE proposals SET reply_received_at = ?, reply_from = ?, reply_subject = ?, reply_snippet = ?, reply_message_id = ?, reply_classification = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
            .bind(replyDate, from, replySubject, snippet, latest.id, replyClassification, proposal.id).run();
          const existingDraft = await env.DB.prepare("SELECT reply_draft_message_id FROM proposals WHERE id=?").bind(proposal.id).first();
          if (["service_provider", "employment", "automated"].includes(replyClassification)) {
            await env.DB.prepare("UPDATE proposals SET reply_draft_subject=NULL, reply_draft_body=NULL, reply_draft_message_id=?, reply_draft_created_at=NULL WHERE id=?")
              .bind(latest.id, proposal.id).run();
          } else if (String(existingDraft?.reply_draft_message_id || "") !== String(latest.id)) {
            const draft = await createClientReplyDraft(env, proposal, { classification: replyClassification, snippet });
            await env.DB.prepare("UPDATE proposals SET reply_draft_subject=?, reply_draft_body=?, reply_draft_message_id=?, reply_draft_created_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(draft.subject, draft.body, latest.id, proposal.id).run();
          }
          repliesFound++;
          results.push({ proposalId: proposal.id, title: proposal.subject || "Proposal", from, subject: replySubject, snippet, receivedAt: replyDate, classification: replyClassification, replyDraftPrepared: true });
        }
        return withCors(json({
          checked, repliesFound, bouncesFound,
          diagnostics: { messageFetchFailures, threadFetchFailures, missingThreadIds, sentMessageNotFound, samples: diagnostics },
          replies: results.filter(item => item.type !== "bounce"),
          bounces: results.filter(item => item.type === "bounce")
        }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Could not check Gmail replies.").slice(0, 240) }, 502), origin, allowedOrigins);
      }
}

async function runScheduledAutopilot(env) {
  if (!env.DB) return;
  await ensureAutomationTables(env);
  const active = await env.DB.prepare("SELECT id FROM automation_runs WHERE status='running' AND started_at > datetime('now','-2 hours') LIMIT 1").first();
  if (active) return;
  const runId = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO automation_runs (id, status, started_at) VALUES (?, 'running', CURRENT_TIMESTAMP)").bind(runId).run();
  const summary = { discovery: null, contactRefresh: null, proposalsCreated: 0, sendAttempts: 0, emailsSent: 0, sendFailures: 0 };
  try {
    if (!env.SESSION_SIGNING_KEY) throw new Error("SESSION_SIGNING_KEY is missing; scheduled email authentication is unavailable.");
    let settings = await env.DB.prepare("SELECT skills_json, enabled FROM automation_settings WHERE id='owner'").first();
    if (!settings) {
      await env.DB.prepare("INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled) VALUES ('owner', ?, 1)").bind(JSON.stringify(DEFAULT_AUTOPILOT_SKILLS)).run();
      settings = { skills_json: JSON.stringify(DEFAULT_AUTOPILOT_SKILLS), enabled: 1 };
    }
    if (!Number(settings.enabled)) {
      await env.DB.prepare("UPDATE automation_runs SET status='skipped', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify({ reason: "Autopilot is paused." }), runId).run();
      return;
    }
    // Reuse saved opportunities first. Spend discovery/extraction credits only when there is no
    // verified unsent proposal and no unproposed opportunity already approved for email outreach.
    const existingSendable = await env.DB.prepare(
      "SELECT p.id FROM proposals p JOIN opportunities o ON o.id=p.opportunity_id WHERE p.gmail_message_id IS NULL AND lower(p.status) NOT LIKE 'sent%' AND lower(p.status) NOT LIKE 'failed%' AND COALESCE(p.delivery_status, 'unknown') != 'bounced' AND p.client_email IS NOT NULL AND trim(p.client_email) != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND instr(o.description, p.client_email) > 0 LIMIT 1"
    ).first();
    const existingEligibleOpportunity = await env.DB.prepare(
      "SELECT o.id FROM opportunities o WHERE o.source_url IS NOT NULL AND o.source_url != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.opportunity_id=o.id) LIMIT 1"
    ).first();
    if (!existingSendable && !existingEligibleOpportunity) {
      let skills = [];
      try { skills = JSON.parse(settings.skills_json || "[]"); } catch {}
      if (!Array.isArray(skills) || !skills.length) skills = DEFAULT_AUTOPILOT_SKILLS;
      // Search on every scheduled cycle when no verified recipient is waiting.
      // Refresh saved opportunities before broad discovery so contact extraction gets its
      // own bounded subrequest budget and new leads are not held behind a cooldown.
      summary.discoveryExecutedAt = new Date().toISOString();
      summary.discovery = await discoverFromPublicJobFeeds(env, skills.slice(0, 9));
      // New feed entries are eligible for source-page contact review in the same run.
      summary.contactRefresh = await refreshScheduledOpportunityContacts(env, 3);
    } else {
      summary.discovery = { skipped: true, reason: "Existing verified opportunities or proposals are available." };
      summary.contactRefresh = { skipped: true, reason: "Using existing verified contacts first." };
    }

    const eligible = await env.DB.prepare(
      "SELECT o.id, o.title, o.description, o.source_url FROM opportunities o WHERE o.source_url IS NOT NULL AND o.source_url != '' AND instr(o.description, 'Email outreach permitted (public contact on source page): yes') > 0 AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.opportunity_id=o.id) ORDER BY COALESCE(o.updated_at, o.created_at) ASC LIMIT 5"
    ).all();
    for (const row of (eligible.results || [])) {
      const emailMatch = String(row.description || "").match(/Contact email \(found on source page\):\s*([^\s]+)/i);
      if (!emailMatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailMatch[1])) continue;
      let host = "";
      try { host = new URL(row.source_url).hostname.toLowerCase(); } catch {}
      if (/upwork|fiverr|freelancer|peopleperhour|guru\.com|workana|linkedin|indeed|glassdoor/.test(host)) continue;
      const draft = buildScheduledProposal(row);
      // A project may have only one outreach record. Never recreate a draft when
      // a draft, scheduled, sent, or failed proposal already exists for it.
      const created = await env.DB.prepare(
        "INSERT INTO proposals (id, opportunity_id, client_email, subject, body, status) SELECT ?, ?, ?, ?, ?, 'Draft — not sent' WHERE NOT EXISTS (SELECT 1 FROM proposals WHERE opportunity_id = ?)"
      ).bind(crypto.randomUUID(), row.id, emailMatch[1].toLowerCase(), draft.subject, draft.body, row.id).run();
      if (Number(created.meta?.changes || 0) > 0) summary.proposalsCreated++;
    }

    // Proposal emails are never sent by the background autopilot.
    // Draft creation and reply monitoring remain automatic; sending stays a user action.
    summary.sendAttempts = 0;
    summary.emailsSent = 0;
    summary.sendFailures = 0;
    // Poll Gmail replies and bounces during every scheduled autopilot run.
    // This records inbound client activity; it never sends an automatic reply or accepts a project.
    try {
      const replyResponse = await checkGmailReplies(env);
      summary.replyCheck = await replyResponse.json().catch(() => ({ error: "Could not read reply-check result." }));
    } catch (error) {
      summary.replyCheck = { error: String(error?.message || error).slice(0, 180) };
    }

    try {
      summary.projectWork = await processApprovedProjectWork(env);
    } catch (error) {
      summary.projectWork = { generated: 0, error: String(error?.message || error).slice(0, 220) };
    }

    if (summary.emailsSent === 0 && summary.sendAttempts === 0) {
      summary.noEmailReason = "No eligible proposal was ready. FreelancePilot only sends when a specific project page verifies the client's email address and permits email proposals; no address is guessed.";
    } else if (summary.emailsSent === 0 && summary.sendFailures > 0) {
      summary.noEmailReason = "A verified proposal was available, but Gmail or the sending endpoint rejected the send attempt.";
    }
    await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, summary, details) VALUES ('automation_run', 'automation', ?, ?)")
      .bind("Scheduled autopilot completed: " + summary.emailsSent + " emails sent.", JSON.stringify(summary)).run();
    await env.DB.prepare("UPDATE automation_runs SET status='completed', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify(summary), runId).run();
  } catch (error) {
    summary.error = String(error?.message || error).slice(0, 300);
    await env.DB.prepare("UPDATE automation_runs SET status='failed', summary_json=?, finished_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify(summary), runId).run();
  }
}

async function searchFreelancerCategory(skill, limit = 4) {
  const category = {
    "WordPress website": "wordpress", "SEO": "seo",
    "Canva graphic design": "canva", "YouTube thumbnails": "youtube",
    "video editing": "video-editing", "social media marketing": "social-media-marketing",
    "article writing": "content-writing", "Excel data entry": "data-entry", "App development": "mobile-app-development"
  }[skill] || "freelance";
  const hosts = ["www.freelancer.in", "www.freelancer.com"];
  for (const host of hosts) {
    try {
      const response = await fetch("https://" + host + "/jobs/" + category + "/", {
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; FreelancePilot/1.0)",
          "accept": "text/html,application/xhtml+xml"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) continue;
      const html = (await response.text()).slice(0, 350000);
      const items = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => {
        const attrs = match[1] || "";
        const hrefMatch = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i);
        if (!hrefMatch) return null;
        let target = hrefMatch[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"');
        try { target = new URL(target, "https://" + host).toString(); } catch { return null; }
        const labelMatch = attrs.match(/\btitle\s*=\s*(["'])(.*?)\1/i);
        const title = (labelMatch ? labelMatch[2] : match[2])
          .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
        let parsed;
        try { parsed = new URL(target); } catch { return null; }
        if (!/(^|\.)freelancer\.(in|com)$/i.test(parsed.hostname)) return null;
        if (!/\/projects\/[^/?#]+\.\d+\/?$/i.test(parsed.pathname)) return null;
        if (!title || title.length < 8 || /^(view|bid now|details)$/i.test(title)) return null;
        return { title: title.slice(0, 240), url: parsed.toString(), content: "", raw_content: "" };
      }).filter(Boolean);
      const unique = [...new Map(items.map(item => [item.url, item])).values()];
      if (unique.length) return unique.slice(0, limit);
    } catch {}
  }
  return [];
}


function decodeFeedEntities(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
function cleanFeedMarkup(value) {
  return decodeFeedEntities(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|br|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ").trim().slice(0, 10000);
}
function readFeedTag(block, tag) {
  const match = String(block || "").match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeFeedEntities(match[1]).trim() : "";
}
function parseRssJobFeed(xml) {
  return [...String(xml || "").matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(match => {
    const item = match[1];
    const rawDescription = readFeedTag(item, "content:encoded") || readFeedTag(item, "description");
    const link = readFeedTag(item, "link") || readFeedTag(item, "guid");
    const applyLinkMatch = [...rawDescription.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .find(entry => /apply|application|submit|careers|contact/i.test(cleanFeedMarkup(entry[2])));
    return {
      title: cleanFeedMarkup(readFeedTag(item, "title")),
      url: decodeFeedEntities(link).replace(/<!\[CDATA\[|\]\]>/g, "").trim(),
      description: cleanFeedMarkup(rawDescription),
      rawDescription,
      company: cleanFeedMarkup(readFeedTag(item, "author") || readFeedTag(item, "dc:creator")),
      category: cleanFeedMarkup(readFeedTag(item, "category")),
      location: "",
      publishedAt: readFeedTag(item, "pubDate") || readFeedTag(item, "dc:date"),
      applyUrl: applyLinkMatch ? decodeFeedEntities(applyLinkMatch[1]).trim() : ""
    };
  }).filter(item => item.title && item.url);
}
function skillMatchesJob(skill, text) {
  const patterns = {
    "WordPress website": /\bwordpress\b|\bwoocommerce\b|\belementor\b|\bwp plugin\b|\bwp theme\b/i,
    "SEO": /\bseo\b|search engine optimization|keyword research|technical seo/i,
    "Canva graphic design": /\bcanva\b|graphic design|graphic designer|visual designer|brand designer/i,
    "YouTube thumbnails": /\byoutube\b|thumbnail design|thumbnail designer/i,
    "video editing": /video edit|video editor|motion graphics|video production/i,
    "social media marketing": /social media|instagram marketing|facebook marketing|community manager|social media manager/i,
    "article writing": /content writer|article writer|copywriter|blog writer|content writing|technical writing/i,
    "Excel data entry": /\bexcel\b|spreadsheet|data entry|data processing|virtual assistant/i,
    "App development": /mobile app|app development|ios developer|android developer|react native|flutter developer|swift developer|kotlin developer|\\bflutter\\b|\\breact native\\b/i
  };
  const source = String(text || "");
  const pattern = patterns[skill];
  if (pattern) return pattern.test(source);
  const customSkill = String(skill || "").trim().toLowerCase();
  return Boolean(customSkill && source.toLowerCase().includes(customSkill));
}
function feedJobIsCurrent(dateValue, maxAgeDays = 60) {
  if (!dateValue) return true;
  const timestamp = Date.parse(dateValue);
  if (!Number.isFinite(timestamp)) return true;
  return Date.now() - timestamp <= maxAgeDays * 86400000 && timestamp <= Date.now() + 86400000;
}
function feedJobIsIndiaEligible(location, description) {
  const place = String(location || "").trim();
  if (place && !/\b(india|asia|apac|anywhere|worldwide|global|remote|multiple locations)\b/i.test(place)) return false;
  const text = String(description || "");
  if (/\b(?:US|USA|United States|Canada|UK|United Kingdom|Europe|Germany|France|Australia) only\b|\bonly applicants? (?:based|located|resident) in\b/i.test(text) &&
      !/\b(india|asia|apac|worldwide|anywhere)\b/i.test(text)) return false;
  const restriction = text.match(/\b(?:must be (?:based|living|located) in|residency in|resident in|residents? of|based in|located in)\s+([a-z][a-z .'-]{1,40})/i);
  if (restriction && !/\b(india|asia|apac|worldwide|anywhere|global)\b/i.test(restriction[1])) return false;
  return true;
}
async function fetchPublicJobFeed(url, format) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "FreelancePilot/1.0 (public job feed reader; source attribution retained)",
      "accept": format === "json" ? "application/json" : "application/rss+xml,application/xml,text/xml"
    },
    redirect: "follow",
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const body = (await response.text()).slice(0, 1800000);
  if (format === "json") {
    const payload = JSON.parse(body);
    if (!Array.isArray(payload)) throw new Error("Feed did not return a job array");
    return payload.slice(0, 500).map(job => {
      const rawDescription = String(job.description || "");
      const applyMatch = [...rawDescription.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .find(entry => /apply|application|submit|careers|contact/i.test(cleanFeedMarkup(entry[2])));
      return {
        title: String(job.title || "").trim(),
        url: String(job.url || "").trim(),
        description: cleanFeedMarkup(rawDescription),
        rawDescription,
        company: String(job.company_name || "").trim(),
        category: String(job.category_name || "").trim(),
        tags: String(job.tags || "").trim(),
        location: String(job.location || "").trim(),
        publishedAt: String(job.pub_date || "").trim(),
        applyUrl: applyMatch ? decodeFeedEntities(applyMatch[1]).trim() : ""
      };
    }).filter(job => job.title && job.url);
  }
  return parseRssJobFeed(body);
}
async function discoverFromPublicJobFeeds(env, skills) {
  const sources = [
    { id: "wordpress_jobs", name: "WordPress Jobs public RSS", url: "https://jobs.wordpress.net/feed/", format: "rss", wordpress: true },
    { id: "working_nomads", name: "Working Nomads public jobs API", url: "https://www.workingnomads.com/api/exposed_jobs/", format: "json" },
    { id: "we_work_remotely", name: "We Work Remotely public RSS", url: "https://weworkremotely.com/remote-jobs.rss", format: "rss" }
  ];
  const diagnostics = [];
  const candidates = [];
  for (const source of sources) {
    const diagnostic = { source: source.name, url: source.url, ok: false, items: 0, matched: 0, saved: 0, skipped: 0, error: "" };
    try {
      const jobs = await fetchPublicJobFeed(source.url, source.format);
      diagnostic.ok = true;
      diagnostic.items = jobs.length;
      for (const job of jobs) {
        let parsed;
        try { parsed = new URL(job.url); } catch { diagnostic.skipped++; continue; }
        const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
        const allowedHost = source.wordpress ? host === "jobs.wordpress.net"
          : source.id === "working_nomads" ? host === "workingnomads.com"
          : host === "weworkremotely.com";
        if (!allowedHost || !/^https?:$/.test(parsed.protocol)) { diagnostic.skipped++; continue; }
        const combined = [job.title, job.description, job.category, job.tags, job.company].filter(Boolean).join(" ");
        if (!feedJobIsCurrent(job.publishedAt, 60) || !feedJobIsIndiaEligible(job.location, combined)) { diagnostic.skipped++; continue; }
        // Match against the listing title and structured tags/category, not generic body text
        // that may mention unrelated technologies in a "not your stack" section.
        const skillContext = [job.title, job.category, job.tags].filter(Boolean).join(" ");
        const matchedSkills = skills.filter(skill => skillMatchesJob(skill, skillContext));
        if (!matchedSkills.length) { diagnostic.skipped++; continue; }
        const isFreelanceType = /\b(freelance|freelancer|contract(?:or|ual)?|part[- ]time|project[- ]based|project posted|fixed[- ]price|hourly|temporary|independent contractor|gig)\b/i.test(combined);
        const isFullTime = /\bfull[- ]time\b/i.test(combined) && !/\b(part[- ]time|contract|freelance|project)\b/i.test(combined);
        if (isFullTime || (!source.wordpress && !isFreelanceType)) { diagnostic.skipped++; continue; }
        const description = [
          job.company ? "Company: " + job.company : "",
          job.category ? "Category: " + job.category : "",
          job.tags ? "Skills: " + job.tags : "",
          job.location ? "Location: " + job.location : "",
          job.publishedAt ? "Published: " + job.publishedAt : "",
          job.description,
          job.applyUrl ? "Application link from job feed: " + job.applyUrl : "",
          "Source: " + source.name + " — original listing link retained."
        ].filter(Boolean).join("\n").slice(0, 12000);
        candidates.push({
          title: job.title.slice(0, 240),
          url: parsed.toString(),
          description,
          company: job.company.slice(0, 180),
          skill: matchedSkills[0],
          source: source.name,
          publishedAt: job.publishedAt
        });
        diagnostic.matched++;
      }
    } catch (error) {
      diagnostic.error = String(error?.message || error).slice(0, 180);
    }
    diagnostics.push(diagnostic);
  }

  const seen = new Set();
  const unique = candidates.filter(job => {
    const key = job.url.toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 18);
  let saved = 0, duplicates = 0;
  const rejectedSamples = [];
  const newlySavedRows = [];
  for (const job of unique) {
    const existing = await env.DB.prepare("SELECT id FROM opportunities WHERE source_url = ? LIMIT 1").bind(job.url).first();
    if (existing) { duplicates++; continue; }
    try {
      const notes = "Discovered from " + job.source + " public feed. Matched skill: " + job.skill +
        (job.publishedAt ? " · Published: " + job.publishedAt : "") +
        " · Apply using the original listing's application process. Confirm country eligibility on the source listing. Email outreach is not assumed or authorized by a feed entry.";
      const inserted = await env.DB.prepare(
        "INSERT INTO opportunities (title, client_name, source_url, status, description, notes) VALUES (?, ?, ?, 'New', ?, ?) RETURNING id"
      ).bind(job.title, job.company || null, job.url, job.description, notes).first();
      if (inserted) {
        saved++;
        newlySavedRows.push({ id: inserted.id, title: job.title, source_url: job.url, description: job.description, notes });
        const sourceDiagnostic = diagnostics.find(item => item.source === job.source);
        if (sourceDiagnostic) sourceDiagnostic.saved++;
      }
    } catch (error) {
      rejectedSamples.push({ title: job.title, url: job.url, reason: String(error?.message || error).slice(0, 140) });
    }
  }
  const contactReview = await reviewNewOpportunityContacts(env, newlySavedRows);
  return {
    skillsSearched: skills,
    skillsDeferred: 0,
    resultsFound: candidates.length,
    extracted: unique.length,
    candidateCount: unique.length,
    saved,
    duplicates,
    skippedCollections: diagnostics.reduce((sum, item) => sum + item.skipped, 0),
    missingTitle: 0,
    missingDescription: 0,
    invalidUrl: 0,
    insertErrors: rejectedSamples.length,
    contactChecked: contactReview.checked,
    contactEnriched: contactReview.invitedEmails,
    contactReviewFailed: contactReview.failed,
    sources: diagnostics,
    rejectedSamples,
    errors: diagnostics.filter(item => !item.ok).map(item => item.source + ": " + (item.error || "feed unavailable"))
  };
}

async function discoverProjects(env, skills) {
  const allSkills = [...new Set(skills.map(value => String(value).trim()).filter(Boolean))].slice(0, 8);
  if (!allSkills.length) return { error: "Provide at least one skill keyword.", status: 400 };

  // A scheduled invocation has a hard external-request budget. Rotate two skill groups
  // per two-hour slot instead of trying all eight skills in one Worker execution.
  const batchCount = Math.ceil(allSkills.length / 2);
  const slot = Math.floor(Date.now() / (2 * 60 * 60 * 1000)) % batchCount;
  const offset = slot * 2;
  const skillsThisRun = allSkills.slice(offset, offset + 2);
  // Search each freelance marketplace independently. A large OR/site expression
  // was repeatedly ignored by public search engines and returned unrelated homepages.
  const listingSources = [
    { host: "freelancer.com", site: "site:freelancer.com/projects" },
    { host: "peopleperhour.com", site: "site:peopleperhour.com/freelance-jobs" },
    { host: "guru.com", site: "site:guru.com/d/jobs" },
    { host: "reddit.com", site: "site:reddit.com/r/forhire" },
    { host: "reddit.com", site: "site:reddit.com/r/DoneDirtCheap" }
  ];
  const skillTerms = {
    "WordPress website": '"WordPress developer" OR "WordPress website"',
    "SEO": '"SEO specialist" OR "SEO audit"',
    "Canva graphic design": '"graphic designer" OR "Canva designer"',
    "YouTube thumbnails": '"YouTube thumbnail" OR "thumbnail designer"',
    "video editing": '"video editor" OR "video editing"',
    "social media marketing": '"social media manager" OR "social media marketing"',
    "article writing": '"content writer" OR "article writer"',
    "Excel data entry": '"Excel data entry" OR "data entry freelancer"'
  };

  let found = 0, saved = 0, duplicates = 0, skippedCollections = 0, extracted = 0, contactChecked = 0, contactEnriched = 0, contactReviewFailed = 0;
  const rejectedSamples = [];
  let candidateCount = 0, missingTitle = 0, missingDescription = 0, invalidUrl = 0, insertErrors = 0;
  const errors = [];

  for (const skill of skillsThisRun) {
    const roleTerms = skillTerms[skill] || '"' + skill.replace(/"/g, "") + '"';
    // Rotate two sources per skill per run. Each query is constrained to one domain,
    // so search engines cannot satisfy it with unrelated software homepages or dictionaries.
    // Keep Freelancer in every cycle (active individual project listings exist there);
    // rotate one secondary source to diversify while keeping the request budget bounded.
    const secondaryOffset = 1 + ((slot + skillsThisRun.indexOf(skill)) % (listingSources.length - 1));
    const selectedSources = [listingSources[0], listingSources[secondaryOffset]];
    const mergedResults = [];
    const seenUrls = new Set();
    for (const source of selectedSources) {
      const query = source.site + ' (' + roleTerms + ') ("hiring" OR "looking for" OR "needed" OR "wanted" OR "seeking" OR "need a") -tutorial -guide -blog -definition -dictionary';
      const results = await searchPublicWebFallback(query, 4, source.host);
      for (const item of results) {
        const key = String(item.url || "").toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
        if (!key || seenUrls.has(key)) continue;
        seenUrls.add(key);
        mergedResults.push(item);
      }
    }
    // Search engines can return no results even while Freelancer has active jobs.
    // In that case, read the public category listing directly and extract individual project URLs.
    if (!mergedResults.length) {
      const directListings = await searchFreelancerCategory(skill, 4);
      for (const item of directListings) {
        const key = String(item.url || "").toLowerCase().replace(/[?#].*$/, "").replace(/\/$/, "");
        if (!key || seenUrls.has(key)) continue;
        seenUrls.add(key);
        mergedResults.push(item);
      }
    }
    if (!mergedResults.length) {
      errors.push("No listing results from search engines or direct Freelancer category pages for " + skill);
      continue;
    }
    found += mergedResults.length;
    const candidates = mergedResults.filter(item => {
      const valid = item && typeof item.url === "string" && /^https?:\/\//i.test(item.url);
      if (!valid) invalidUrl++;
      return valid;
    });
    candidateCount += candidates.length;

    // Fetch at most two individual listing pages per skill, sequentially.
    // Never fan out page requests or run a second contact-search request per result.
    const pageTextByUrl = new Map();
    for (const item of candidates.slice(0, 2)) {
      const pageText = await fetchPublicPageText(item.url);
      if (pageText) {
        pageTextByUrl.set(item.url, pageText);
        extracted++;
      }
    }

    // Only evaluate pages whose individual listing page was actually fetched.
    // Search snippets alone are too noisy to qualify a lead or extract contact details.
    for (const item of candidates.slice(0, 2)) {
      const title = String(item.title || "").trim().slice(0, 240);
      const sourceUrl = String(item.url || "").trim();
      if (!title) { missingTitle++; continue; }
      if (!sourceUrl) { invalidUrl++; continue; }
      const pageText = pageTextByUrl.get(sourceUrl) || "";
      const description = String(pageText).trim().slice(0, 12000);
      if (!description || description.length < 160) { missingDescription++; continue; }

      const rejectionReason = getJobRejectionReason(sourceUrl, title, description);
      if (rejectionReason) {
        skippedCollections++;
        if (rejectedSamples.length < 12) rejectedSamples.push({ title, url: sourceUrl, reason: rejectionReason });
        continue;
      }

      const contact = extractContactDetails(description, sourceUrl);
      // Only contact details and application instructions present on the actual listing
      // are recorded. A separate web search must never manufacture client permission.
      const emailInviteMarker = contact.email && emailApplicationsInvited(description, contact.email)
        ? "Email outreach permitted (public contact on source page): yes" : "";
      const contactBlock = [
        contact.email ? "Contact email (found on source page): " + contact.email : "",
        emailInviteMarker,
        contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
        contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
        contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
      ].filter(Boolean).join("\n");
      const enrichedDescription = contactBlock && !description.includes(contactBlock)
        ? (description + "\n\n" + contactBlock).slice(0, 12000) : description;

      const existing = await env.DB.prepare("SELECT id, description FROM opportunities WHERE source_url = ? LIMIT 1").bind(sourceUrl).first();
      if (existing) {
        duplicates++;
        const priorDescription = String(existing.description || "");
        const mergedDescription = [...new Set([priorDescription, description, contactBlock].filter(Boolean))].join("\n\n").slice(0, 12000);
        if (mergedDescription !== priorDescription) {
          await env.DB.prepare("UPDATE opportunities SET description = ? WHERE id = ?").bind(mergedDescription, existing.id).run();
        }
        continue;
      }

      const hasPublicContactRoute = Boolean(contact.email || contact.applicationUrl || contact.contactMethod);
      const notes = "Automatically discovered via public search fallback. Skill: " + skill +
        (item.published_date ? " · Published: " + String(item.published_date).slice(0, 40) : "") +
        " · Contact review completed during discovery — " +
        (hasPublicContactRoute ? "public contact details extracted from the project page." : "no public email/application route was present on the project page; review source instructions.") +
        " Review source and confirm client requirements before applying.";
      contactChecked++;
      if (hasPublicContactRoute) contactEnriched++;
      try {
        const inserted = await env.DB.prepare("INSERT INTO opportunities (title, source_url, status, description, notes) VALUES (?, ?, 'New', ?, ?) RETURNING id")
          .bind(title, sourceUrl, enrichedDescription, notes).first();
        if (inserted) saved++;
        else insertErrors++;
      } catch (error) {
        insertErrors++;
        errors.push("Could not save a result for " + skill + ": " + String(error?.message || error).slice(0, 160));
      }
    }
  }

  return {
    skillsSearched: skillsThisRun,
    skillsDeferred: allSkills.length - skillsThisRun.length,
    resultsFound: found,
    extracted,
    candidateCount,
    saved,
    duplicates,
    skippedCollections,
    rejectedSamples,
    missingTitle,
    missingDescription,
    invalidUrl,
    insertErrors,
    contactChecked,
    contactEnriched,
    contactReviewFailed,
    errors
  };
}

const encoder = new TextEncoder();

const GOOGLE_REDIRECT_URI = "https://freelancepilot-api.qtx1356.workers.dev/oauth/google/callback";
const APP_RETURN_URL = "https://freelancepilot-api.qtx1356.workers.dev/freelancing.html";
function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64urlEncode(bytes);
}
async function tokenEncryptionKey(secret) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptToken(value, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenEncryptionKey(secret), encoder.encode(value));
  return base64urlEncode(new Uint8Array(iv)) + "." + base64urlEncode(new Uint8Array(encrypted));
}
async function decryptToken(value, secret) {
  const [iv, data] = String(value).split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64urlDecode(iv) }, await tokenEncryptionKey(secret), base64urlDecode(data));
  return new TextDecoder().decode(plain);
}
function encodeMimeHeader(value) {
  const bytes = encoder.encode(String(value || ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "=?UTF-8?B?" + btoa(binary) + "?=";
}
function makeRawEmail(to, subject, body) {
  const safeTo = String(to || "").replace(/[\r\n<>]/g, "");
  const safeSubject = encodeMimeHeader(String(subject || "").replace(/[\r\n]/g, " ").slice(0, 240));
  const safeBody = String(body || "").replace(/\r?\n/g, "\r\n");
  const mime = "To: " + safeTo + "\r\n" +
    "Subject: " + safeSubject + "\r\n" +
    "MIME-Version: 1.0\r\n" +
    "Content-Type: text/plain; charset=UTF-8\r\n" +
    "Content-Transfer-Encoding: 8bit\r\n\r\n" + safeBody;
  return base64urlEncode(encoder.encode(mime));
}
function redirectToApp(result) {
  return Response.redirect(APP_RETURN_URL + "?gmail=" + encodeURIComponent(result), 302);
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://digital-product-autopilot.pages.dev",
  "https://feature-freelancing-autopilo.digital-product-autopilot.pages.dev",
  "https://cc5d1e5f.digital-product-autopilot.pages.dev",
  "https://freelancepilot-api.qtx1356.workers.dev"
];

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

function withCors(response, origin, allowedOrigins) {
  const headers = new Headers(response.headers);
  if (origin && allowedOrigins.has(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
    headers.set("access-control-allow-headers", "Authorization,Content-Type");
    headers.set("vary", "Origin");
  }
  return new Response(response.body, { status: response.status, headers });
}

function base64urlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64urlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
}

async function createSession(secret) {
  const payload = base64urlEncode(encoder.encode(JSON.stringify({
    sub: "owner",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload));
  return payload + "." + base64urlEncode(new Uint8Array(signature));
}

async function verifySession(token, secret) {
  if (typeof token !== "string" || token.length > 2048) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC", await hmacKey(secret), base64urlDecode(parts[1]), encoder.encode(parts[0])
    );
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64urlDecode(parts[0])));
    return payload.sub === "owner" && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

)) {
    const parts = storedHash.split("$");
    if (parts.length !== 4) return { valid: false, needsUpgrade: false };
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 600000) {
      return { valid: false, needsUpgrade: false };
    }
    try {
      const salt = hexToBytes(parts[2]);
      const expected = hexToBytes(parts[3]);
      if (salt.length !== 16 || expected.length !== 32) return { valid: false, needsUpgrade: false };
      const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
      const actual = await crypto.subtle.deriveBits(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations },
        key,
        256
      );
      return { valid: await sameSecret(bytesToHex(actual), bytesToHex(expected)), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }
  // Backward-compatible verification for the previous unsalted SHA-256 format.
  const legacyValid = /^[0-9a-f]{64}$/i.test(storedHash) &&
    await sameSecret(await sha256Hex(password), storedHash.toLowerCase());
  return { valid: legacyValid, needsUpgrade: legacyValid };
}

function cleanRecord(input, fields) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const output = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(input, field)) {
      const value = input[field];
      if (value === null || ["string","number"].includes(typeof value)) output[field] = value;
    }
  }
  return output;
}

export default {
  async scheduled(controller, env, ctx) {
    if (controller.cron === "*/15 * * * *") ctx.waitUntil(processScheduledProposalEmails(env));
    else if (controller.cron === "0 2,14 * * *") ctx.waitUntil(runBusinessDiscovery(env, { market: "both", segments: ["home_services", "coaching"] }).catch(async error => {
      try { await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,summary,details) VALUES ('business_discovery_failed','business','Scheduled business discovery failed',?)").bind(String(error?.message || error).slice(0,300)).run(); } catch {}
    }));
    else ctx.waitUntil(runScheduledAutopilot(env));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = new Set([...DEFAULT_ALLOWED_ORIGINS, env.ALLOWED_ORIGIN].filter(Boolean));

    if (request.method === "OPTIONS") {
      if (!allowedOrigins.has(origin)) return json({ error: "Origin not allowed" }, 403);
      return withCors(new Response(null, { status: 204 }), origin, allowedOrigins);
    }


    if (url.pathname === "/oauth/google/callback" && request.method === "GET") {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_TOKEN_ENCRYPTION_KEY) return redirectToApp("config_missing");
      const code = url.searchParams.get("code") || "";
      const state = url.searchParams.get("state") || "";
      if (!code || !state) return redirectToApp("failed");
      const pending = await env.DB.prepare("SELECT state, expires_at FROM oauth_states WHERE state = ? LIMIT 1").bind(state).first();
      if (!pending || Number(pending.expires_at) < Date.now()) return redirectToApp("state_expired");
      await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
      try {
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: GOOGLE_REDIRECT_URI, grant_type: "authorization_code" })
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.refresh_token) return redirectToApp("token_failed");
        const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + tokenData.access_token } });
        const user = await userResponse.json();
        if (!userResponse.ok || !user.email) return redirectToApp("identity_failed");
        const encrypted = await encryptToken(tokenData.refresh_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        await env.DB.prepare("INSERT INTO gmail_connection (id, email, encrypted_refresh_token, connected_at) VALUES ('owner', ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET email=excluded.email, encrypted_refresh_token=excluded.encrypted_refresh_token, connected_at=CURRENT_TIMESTAMP")
          .bind(user.email, encrypted).run();
        return redirectToApp("connected");
      } catch {
        return redirectToApp("failed");
      }
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return withCors(json({ ok: true, service: "freelancepilot-api" }), origin, allowedOrigins);
    }

    if (url.pathname === "/auth/login" && request.method === "POST") {
      if (!allowedOrigins.has(origin)) return json({ error: "Origin not allowed" }, 403);
      if (!env.APP_LOGIN_PASSWORD || !env.SESSION_SIGNING_KEY) {
        return withCors(json({ error: "Authentication secrets are not configured." }, 503), origin, allowedOrigins);
      }
      try {
        const body = await request.json();
        const password = typeof body?.password === "string" ? body.password : "";
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS workspace_auth (id TEXT PRIMARY KEY CHECK(id='owner'), password_hash TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
        const storedPassword = await env.DB.prepare("SELECT password_hash FROM workspace_auth WHERE id='owner' LIMIT 1").first();
        const passwordCheck = storedPassword
          ? await verifyStoredPassword(password, storedPassword.password_hash)
          : { valid: await sameSecret(password, env.APP_LOGIN_PASSWORD || ""), needsUpgrade: false };
        if (password.length < 1 || password.length > 256 || !passwordCheck.valid) {
          return withCors(json({ error: "Invalid login details." }, 401), origin, allowedOrigins);
        }
        if (storedPassword && passwordCheck.needsUpgrade) {
          await env.DB.prepare("UPDATE workspace_auth SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 'owner'")
            .bind(await hashPassword(password)).run();
        }
        const token = await createSession(env.SESSION_SIGNING_KEY);
        return withCors(json({ token, expiresIn: SESSION_TTL_SECONDS }), origin, allowedOrigins);
      } catch {
        return withCors(json({ error: "Invalid request." }, 400), origin, allowedOrigins);
      }
    }

    if (url.pathname === "/auth/change-password" && request.method === "POST") {
      if (!allowedOrigins.has(origin)) return json({ error: "Origin not allowed" }, 403);
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(token, env.SESSION_SIGNING_KEY))) {
        return withCors(json({ error: "Your session has expired. Sign in again." }, 401), origin, allowedOrigins);
      }
      try {
        const body = await request.json();
        const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
        const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
        if (newPassword.length < 12 || newPassword.length > 256) {
          return withCors(json({ error: "New password must be between 12 and 256 characters." }, 400), origin, allowedOrigins);
        }
        if (currentPassword === newPassword) {
          return withCors(json({ error: "Choose a new password different from your current password." }, 400), origin, allowedOrigins);
        }
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS workspace_auth (id TEXT PRIMARY KEY CHECK(id='owner'), password_hash TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
        const storedPassword = await env.DB.prepare("SELECT password_hash FROM workspace_auth WHERE id='owner' LIMIT 1").first();
        const currentCheck = storedPassword
          ? await verifyStoredPassword(currentPassword, storedPassword.password_hash)
          : { valid: await sameSecret(currentPassword, env.APP_LOGIN_PASSWORD || "") };
        if (!currentCheck.valid) return withCors(json({ error: "Current password is incorrect." }, 401), origin, allowedOrigins);
        await env.DB.prepare("INSERT INTO workspace_auth (id, password_hash, updated_at) VALUES ('owner', ?, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET password_hash=excluded.password_hash, updated_at=CURRENT_TIMESTAMP")
          .bind(await hashPassword(newPassword)).run();
        return withCors(json({ changed: true, message: "Workspace password updated." }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: "Could not update password. Please retry." }, 500), origin, allowedOrigins);
      }
    }

    if (url.pathname === "/auth/session" && request.method === "GET") {
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const authenticated = !!env.SESSION_SIGNING_KEY && await verifySession(token, env.SESSION_SIGNING_KEY);
      return withCors(json({ authenticated }), origin, allowedOrigins);
    }

    if (url.pathname === "/auth/logout" && request.method === "POST") {
      return withCors(json({ loggedOut: true }), origin, allowedOrigins);
    }

    // Serve the dashboard directly for the root, short alias, and canonical URL.
    // Avoid HTTP redirects here: some mobile browsers can retain a stale redirect and loop.
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/freelancing" || url.pathname === "/freelancing.html") && env.ASSETS) {
      // Use an isolated synthetic origin for the asset binding. Reusing the public
      // workers.dev URL here can re-enter edge routing on some deployments.
      const dashboardRequest = new Request("https://assets.local/freelancing.html", {
        method: "GET",
        headers: request.headers
      });
      const assetResponse = await env.ASSETS.fetch(dashboardRequest);
      if (!assetResponse.ok) return assetResponse;
      let page = await assetResponse.text();
      // Bundle the dashboard application script into the HTML response. The browser's
      // separate /freelancing.js asset request can be bypassed by Workers Static Assets
      // routing/caching, leaving the login form visible but with no submit handler.
      // Fetch through the same ASSETS binding and inline the current script so login
      // initialization is part of the dashboard document response itself.
      const appScriptResponse = await env.ASSETS.fetch(new Request("https://assets.local/freelancing.js", {
        method: "GET",
        headers: request.headers
      }));
      if (!appScriptResponse.ok) {
        return new Response("FreelancePilot dashboard script could not be loaded.", {
          status: 503,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
        });
      }
      const appScript = await appScriptResponse.text();
      page = page.replace(/<script\s+src=["']freelancing\.js(?:\?[^"']*)?["']\s*>\s*<\/script>/i, "<script>" + appScript + "</script>");
      const headers = new Headers(assetResponse.headers);
      headers.delete("content-length");
      headers.delete("etag");
      headers.delete("content-disposition");
      headers.set("content-type", "text/html; charset=utf-8");
      headers.set("content-disposition", "inline");
      headers.set("cache-control", "no-store, max-age=0");
      return new Response(page, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
    }
    if (!url.pathname.startsWith("/api/") && env.ASSETS) return env.ASSETS.fetch(request);



    const ownerToken = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const ownerOk = !!env.SESSION_SIGNING_KEY && await verifySession(ownerToken, env.SESSION_SIGNING_KEY);
    if (url.pathname.startsWith("/api/business") && !ownerOk) {
      return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
    }

    if (url.pathname === "/api/businesses" && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT id,business_name,website_url,segment,market,source_url,public_email,contact_url,phone_number,audit_score,seo_score,aeo_score,aeo_findings_json,whatsapp_opt_in,whatsapp_opt_in_source,problem_summary,findings_json,recommended_offer,status,last_audited_at,created_at,(SELECT status FROM business_channel_events WHERE business_id=business_leads.id AND channel='email' ORDER BY created_at DESC LIMIT 1) AS email_send_state FROM business_leads ORDER BY audit_score DESC, aeo_score ASC, updated_at DESC LIMIT 200").all();
      const summary = await env.DB.prepare("SELECT COUNT(*) AS discovered, SUM(CASE WHEN audit_score >= 30 THEN 1 ELSE 0 END) AS qualified, SUM(CASE WHEN status='interested' THEN 1 ELSE 0 END) AS interested, SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN aeo_score < 65 THEN 1 ELSE 0 END) AS aeoNeedsWork FROM business_leads").first();
      const drafts = await env.DB.prepare("SELECT COUNT(*) AS count FROM business_outreach_drafts WHERE status='draft'").first();
      const emailStats = await env.DB.prepare("SELECT SUM(CASE WHEN event_type='message_accepted' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN event_type='send_failed' THEN 1 ELSE 0 END) AS failed, SUM(CASE WHEN event_type='send_started' THEN 1 ELSE 0 END) AS pending FROM business_channel_events WHERE channel='email'").first();
      return withCors(json({ businesses: rows.results || [], summary: { discovered: Number(summary?.discovered || 0), qualified: Number(summary?.qualified || 0), interested: Number(summary?.interested || 0), won: Number(summary?.won || 0), aeoNeedsWork: Number(summary?.aeoNeedsWork || 0), outreachDrafts: Number(drafts?.count || 0), emailSent: Number(emailStats?.sent || 0), emailFailed: Number(emailStats?.failed || 0), emailPending: Number(emailStats?.pending || 0) } }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/business-discovery/run" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const result = await runBusinessDiscovery(env, {
          market: body.market || "both",
          segments: Array.isArray(body.segments) ? body.segments : ["home_services", "coaching"]
        });
        return withCors(json(result), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Business discovery failed.").slice(0, 260) }, 502), origin, allowedOrigins);
      }
    }

    const businessAuditMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/audit$/);
    if (businessAuditMatch && request.method === "POST") {
      try { return withCors(json(await auditBusinessWebsite(env, businessAuditMatch[1])), origin, allowedOrigins); }
      catch (error) { return withCors(json({ error: String(error?.message || "Website audit failed.").slice(0, 240) }, 502), origin, allowedOrigins); }
    }

    const businessDraftMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/outreach-draft$/);
    if (businessDraftMatch && request.method === "POST") {
      try { return withCors(json(await createBusinessOutreachDraft(env, businessDraftMatch[1])), origin, allowedOrigins); }
      catch (error) { return withCors(json({ error: String(error?.message || "Could not prepare outreach draft.").slice(0, 240) }, 400), origin, allowedOrigins); }
    }

    const businessEmailSendMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/email-send$/);
    if (businessEmailSendMatch && request.method === "POST") {
      let attemptId = "";
      try {
        const businessId = businessEmailSendMatch[1];
        const body = await request.json().catch(() => ({}));
        if (body.approved !== true || body.lawfulBasisConfirmed !== true) return withCors(json({ error: "Review the recipient and message, and confirm you have a lawful basis to contact this business before sending." }, 400), origin, allowedOrigins);
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_TOKEN_ENCRYPTION_KEY) return withCors(json({ error: "Gmail sending is not configured in this environment." }, 503), origin, allowedOrigins);
        const lead = await env.DB.prepare("SELECT id,business_name,public_email,website_url FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first();
        if (!lead) return withCors(json({ error: "Business lead not found." }, 404), origin, allowedOrigins);
        const draftId = String(body.draftId || "");
        const draft = await env.DB.prepare("SELECT * FROM business_outreach_drafts WHERE id=? AND business_id=? AND channel='email' LIMIT 1").bind(draftId,businessId).first();
        if (!draft) return withCors(json({ error: "Business email draft not found." }, 404), origin, allowedOrigins);
        if (draft.status !== "draft") return withCors(json({ error: "This email draft is no longer sendable." }, 409), origin, allowedOrigins);
        const to = String(draft.recipient || lead.public_email || "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !lead.public_email || to.toLowerCase() !== String(lead.public_email).toLowerCase()) return withCors(json({ error: "No verified public business email is attached to this draft. Do not guess a recipient." }, 400), origin, allowedOrigins);
        const connection = await env.DB.prepare("SELECT email, encrypted_refresh_token FROM gmail_connection WHERE id='owner'").first();
        if (!connection) return withCors(json({ error: "Connect Gmail before sending a BusinessFix proposal." }, 409), origin, allowedOrigins);
        if (String(connection.email || "").toLowerCase() !== "sanjivsinha06@gmail.com") return withCors(json({ error: "BusinessFix AI is configured to send from sanjivsinha06@gmail.com. Reconnect that account before sending." }, 409), origin, allowedOrigins);
        const counts = await env.DB.prepare("SELECT SUM(CASE WHEN date(datetime(sent_at), '+330 minutes')=date('now','+330 minutes') THEN 1 ELSE 0 END) AS sent_day, SUM(CASE WHEN datetime(sent_at)>=datetime('now','-1 hour') THEN 1 ELSE 0 END) AS sent_hour FROM (SELECT sent_at FROM proposals WHERE sent_at IS NOT NULL UNION ALL SELECT created_at AS sent_at FROM business_channel_events WHERE channel='email' AND event_type='message_accepted')").first();
        if (Number(counts?.sent_day || 0) >= 10 || Number(counts?.sent_hour || 0) >= 1) return withCors(json({ error: "Gmail safety limit reached: maximum 10 proposal emails per India calendar day and one per hour across the workspace." }, 429), origin, allowedOrigins);
        attemptId = crypto.randomUUID();
        const lock = await env.DB.prepare("INSERT OR IGNORE INTO business_channel_events (id,business_id,channel,event_type,recipient,status,details_json) VALUES (?,?, 'email','send_started',?,'pending',?)").bind(attemptId,businessId,to,JSON.stringify({draftId})).run();
        if (Number(lock.meta?.changes || 0) !== 1) return withCors(json({ error: "An email was already accepted or is awaiting reconciliation for this business. Duplicate sending is blocked." }, 409), origin, allowedOrigins);
        const refreshToken = await decryptToken(connection.encrypted_refresh_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" })
        });
        const tokenData = await tokenResponse.json().catch(() => ({}));
        if (!tokenResponse.ok || !tokenData.access_token) {
          await env.DB.prepare("UPDATE business_channel_events SET event_type='send_failed',status='failed',details_json=? WHERE id=?").bind(JSON.stringify({stage:"token_refresh",httpStatus:tokenResponse.status}),attemptId).run();
          return withCors(json({ error: "Google could not refresh the Gmail connection. Reconnect Gmail and try again." }, 502), origin, allowedOrigins);
        }
        const gmailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST", headers: { authorization: "Bearer " + tokenData.access_token, "content-type": "application/json" },
          body: JSON.stringify({ raw: makeRawEmail(to, String(draft.subject || ""), String(draft.body || "")) })
        });
        const gmailData = await gmailResponse.json().catch(() => ({}));
        if (!gmailResponse.ok || !gmailData.id) {
          if (gmailResponse.status >= 400 && gmailResponse.status < 500) await env.DB.prepare("UPDATE business_channel_events SET event_type='send_failed',status='failed',details_json=? WHERE id=?").bind(JSON.stringify({stage:"gmail_send",httpStatus:gmailResponse.status,error:String(gmailData?.error?.message || "Gmail rejected the message").slice(0,180)}),attemptId).run();
          else await env.DB.prepare("UPDATE business_channel_events SET status='uncertain',details_json=? WHERE id=?").bind(JSON.stringify({stage:"gmail_send",httpStatus:gmailResponse.status || 0,reason:"Gmail acceptance could not be confirmed; duplicate sending remains blocked"}),attemptId).run();
          return withCors(json({ error: gmailResponse.status >= 400 && gmailResponse.status < 500 ? String(gmailData?.error?.message || "Gmail rejected the message.").slice(0,220) : "Gmail acceptance could not be confirmed. This send is locked against duplicates and needs reconciliation." }, 502), origin, allowedOrigins);
        }
        const sentAt = new Date().toISOString();
        await env.DB.prepare("UPDATE business_channel_events SET event_type='message_accepted',status='accepted',provider_message_id=?,details_json=? WHERE id=?").bind(gmailData.id,JSON.stringify({draftId}),attemptId).run();
        await env.DB.prepare("UPDATE business_outreach_drafts SET status='sent',approved_at=?,sent_at=? WHERE id=?").bind(sentAt,sentAt,draftId).run();
        await env.DB.prepare("UPDATE business_leads SET status='contacted',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(businessId).run();
        await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details) VALUES ('business_email_sent','business',?,?,?)").bind(businessId,"BusinessFix proposal email accepted by Gmail",JSON.stringify({to,from:connection.email,messageId:gmailData.id,sentAt})).run();
        return withCors(json({sent:true,to,from:connection.email,messageId:gmailData.id,sentAt}), origin, allowedOrigins);
      } catch (error) {
        if (attemptId) {
          try { await env.DB.prepare("UPDATE business_channel_events SET status='uncertain',details_json=? WHERE id=? AND event_type='send_started'").bind(JSON.stringify({reason:"Send outcome could not be confirmed; check Gmail Sent before retrying"}),attemptId).run(); } catch {}
        }
        return withCors(json({ error: String(error?.message || "Business email send failed.").slice(0,240) }, 502), origin, allowedOrigins);
      }
    }

    const businessEmailReconcileMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/email-reconcile$/);
    if (businessEmailReconcileMatch && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (body.confirmedNotSent !== true) return withCors(json({ error: "First check Gmail Sent and confirm that this message was not sent." }, 400), origin, allowedOrigins);
      const businessId = businessEmailReconcileMatch[1];
      const attempt = await env.DB.prepare("SELECT id,event_type,status FROM business_channel_events WHERE business_id=? AND channel='email' ORDER BY created_at DESC LIMIT 1").bind(businessId).first();
      if (!attempt || attempt.event_type !== "send_started" || attempt.status !== "uncertain") return withCors(json({ error: "There is no completed uncertain email attempt to reconcile. Wait for any in-progress send to finish." }, 409), origin, allowedOrigins);
      await env.DB.prepare("UPDATE business_channel_events SET event_type='send_failed',status='owner_confirmed_not_sent',details_json=? WHERE id=?").bind(JSON.stringify({reconciledByOwner:true,reason:"Owner checked Gmail Sent and confirmed no message was sent"}),attempt.id).run();
      return withCors(json({businessId,reconciled:true,retryAllowed:true}), origin, allowedOrigins);
    }

    const businessWhatsAppDraftMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/whatsapp-draft$/);
    if (businessWhatsAppDraftMatch && request.method === "POST") {
      try { return withCors(json(await createBusinessWhatsAppDraft(env, businessWhatsAppDraftMatch[1])), origin, allowedOrigins); }
      catch (error) { return withCors(json({ error: String(error?.message || "Could not prepare WhatsApp draft.").slice(0,240) }, 400), origin, allowedOrigins); }
    }

    const businessWhatsAppConsentMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/whatsapp-consent$/);
    if (businessWhatsAppConsentMatch && request.method === "PATCH") {
      try { return withCors(json(await setBusinessWhatsAppConsent(env, businessWhatsAppConsentMatch[1], await request.json().catch(() => ({})))), origin, allowedOrigins); }
      catch (error) { return withCors(json({ error: String(error?.message || "Could not record WhatsApp consent.").slice(0,240) }, 400), origin, allowedOrigins); }
    }

    const businessWhatsAppSendMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/whatsapp-send$/);
    if (businessWhatsAppSendMatch && request.method === "POST") {
      try { return withCors(json(await sendBusinessWhatsAppTemplate(env, businessWhatsAppSendMatch[1])), origin, allowedOrigins); }
      catch (error) { return withCors(json({ error: String(error?.message || "WhatsApp send failed.").slice(0,240) }, 400), origin, allowedOrigins); }
    }

    const businessStatusMatch = url.pathname.match(/^\/api\/businesses\/([A-Za-z0-9_-]+)\/status$/);
    if (businessStatusMatch && request.method === "PATCH") {
      const body = await request.json().catch(() => ({}));
      const status = String(body.status || "");
      if (!["discovered","qualified","outreach_draft","contacted","interested","won","not_a_fit"].includes(status)) return withCors(json({ error: "Invalid business lead status." }, 400), origin, allowedOrigins);
      const row = await env.DB.prepare("UPDATE business_leads SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? RETURNING id,status").bind(status,businessStatusMatch[1]).first();
      if (!row) return withCors(json({ error: "Business lead not found." }, 404), origin, allowedOrigins);
      return withCors(json(row), origin, allowedOrigins);
    }

    if (url.pathname === "/api/activity" && request.method === "GET") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      const rows = await env.DB.prepare("SELECT id, event_type, entity_type, entity_id, summary, details, created_at FROM activity_log ORDER BY created_at DESC LIMIT 100").all();
      return withCors(json(rows.results || []), origin, allowedOrigins);
    }

    if (url.pathname === "/api/razorpay/webhook" && request.method === "POST") {
      try {
        if (!env.RAZORPAY_WEBHOOK_SECRET) return withCors(json({ error: "Webhook secret is not configured." }, 503), origin, allowedOrigins);
        const raw = await request.text();
        const signature = request.headers.get("x-razorpay-signature") || "";
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.RAZORPAY_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
        const expected = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, "0")).join("");
        if (signature.length !== expected.length) return withCors(json({ error: "Invalid webhook signature." }, 401), origin, allowedOrigins);
        let mismatch = 0;
        for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
        if (mismatch) return withCors(json({ error: "Invalid webhook signature." }, 401), origin, allowedOrigins);
        const event = JSON.parse(raw);
        const eventId = request.headers.get("x-razorpay-event-id") || "";
        if (!eventId) return withCors(json({ error: "Missing webhook event ID." }, 400), origin, allowedOrigins);
        const prior = await env.DB.prepare("SELECT event_id FROM razorpay_webhook_events WHERE event_id = ?").bind(eventId).first();
        if (prior) return withCors(json({ received: true, duplicate: true }), origin, allowedOrigins);
        await env.DB.prepare("INSERT INTO razorpay_webhook_events (event_id, event_type) VALUES (?, ?)").bind(eventId, String(event.event || "unknown")).run();
        if (event.event === "payment_link.paid") {
          const linkId = event.payload?.payment_link?.entity?.id;
          if (linkId) {
            const p = await env.DB.prepare("UPDATE payments SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE razorpay_payment_link_id = ? RETURNING id, client_name, amount").bind("Paid", linkId).first();
            if (p) await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES (?, ?, ?, ?, ?)").bind("payment_received", "payment", p.id, "Razorpay payment received", JSON.stringify({ client: p.client_name, amount: p.amount, eventId })).run();
          }
        }
        return withCors(json({ received: true }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Webhook processing failed.").slice(0, 200) }, 400), origin, allowedOrigins);
      }
    }

    const razorpayLinkMatch = url.pathname.match(/^\/api\/payments\/([A-Za-z0-9_-]+)\/razorpay-link$/);
    if (razorpayLinkMatch && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return withCors(json({ error: "Razorpay API credentials are not configured in Worker secrets." }, 503), origin, allowedOrigins);
      try {
        const payment = await env.DB.prepare("SELECT * FROM payments WHERE id = ? LIMIT 1").bind(razorpayLinkMatch[1]).first();
        if (!payment) return withCors(json({ error: "Payment record not found." }, 404), origin, allowedOrigins);
        if (payment.razorpay_payment_link_id && payment.payment_link_url) return withCors(json({ id: payment.razorpay_payment_link_id, short_url: payment.payment_link_url, reused: true }), origin, allowedOrigins);
        if (!(Number(payment.amount) > 0)) return withCors(json({ error: "Enter a payment amount greater than zero." }, 400), origin, allowedOrigins);
        const response = await fetch("https://api.razorpay.com/v1/payment_links", {
          method: "POST",
          headers: { authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET), "content-type": "application/json" },
          body: JSON.stringify({ amount: Math.round(Number(payment.amount) * 100), currency: "INR", description: String(payment.project_id || payment.client_name || "FreelancePilot payment").slice(0, 255), reference_id: String(payment.id).slice(0, 40), reminder_enable: true, notes: { freelancepilot_payment_id: payment.id } })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.id || !data.short_url) return withCors(json({ error: String(data.error?.description || "Razorpay could not create the payment link.").slice(0, 220) }, 502), origin, allowedOrigins);
        await env.DB.prepare("UPDATE payments SET razorpay_payment_link_id = ?, payment_link_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(data.id, data.short_url, payment.id).run();
        await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES (?, ?, ?, ?, ?)").bind("payment_link_created", "payment", payment.id, "Razorpay payment link created", JSON.stringify({ linkId: data.id })).run();
        return withCors(json({ id: data.id, short_url: data.short_url, reused: false }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Could not create Razorpay payment link.").slice(0, 220) }, 502), origin, allowedOrigins);
      }
    }

    const proposalNotInterestedMatch = url.pathname.match(/^\/api\/proposals\/([A-Za-z0-9_-]+)\/not-interested$/);
    if (proposalNotInterestedMatch && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      const proposalId = proposalNotInterestedMatch[1];
      const proposal = await env.DB.prepare("SELECT id, status, sent_at, gmail_message_id FROM proposals WHERE id=? LIMIT 1").bind(proposalId).first();
      if (!proposal) return withCors(json({ error: "Proposal not found." }, 404), origin, allowedOrigins);
      if (proposal.sent_at || proposal.gmail_message_id || /^(sent|scheduled)\b/i.test(String(proposal.status || ""))) return withCors(json({ error: "A sent or scheduled proposal cannot be marked Not Interested here." }, 409), origin, allowedOrigins);
      await env.DB.prepare("UPDATE proposals SET status='Not Interested', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(proposalId).run();
      await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,entity_id,summary) VALUES ('proposal_not_interested','proposal',?,'Proposal marked Not Interested and hidden from active drafts')").bind(proposalId).run();
      return withCors(json({ ok: true, status: "Not Interested" }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/proposals/next-slot" && request.method === "GET") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      const nextAvailableAt = await getNextProposalEmailSlot(env);
      return withCors(json({ nextAvailableAt, spacingMinutes: 60, dailyLimit: 10 }), origin, allowedOrigins);
    }

    const scheduleProposalMatch = url.pathname.match(/^\/api\/proposals\/([A-Za-z0-9_-]+)\/schedule$/);
    if (scheduleProposalMatch && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      if (!env.DB) return withCors(json({ error: "Database binding DB is not configured." }, 503), origin, allowedOrigins);
      await ensureEmailScheduleTables(env);
      try {
        const body = await request.json(), proposalId = scheduleProposalMatch[1];
        const proposal = await env.DB.prepare("SELECT * FROM proposals WHERE id=? LIMIT 1").bind(proposalId).first();
        if (!proposal) return withCors(json({ error: "Proposal not found." }, 404), origin, allowedOrigins);
        if (proposal.gmail_message_id || /^sent\b/i.test(String(proposal.status || ""))) return withCors(json({ error: "This proposal has already been sent." }, 409), origin, allowedOrigins);
        if (String(proposal.status || "") === "Not Interested") return withCors(json({ error: "This proposal was marked Not Interested." }, 409), origin, allowedOrigins);
        const to=String(body.to||proposal.client_email||"").trim(), subject=String(body.subject||proposal.subject||"").trim(), message=String(body.body||proposal.body||"").trim(), requestedAt=body.scheduledAt?new Date(body.scheduledAt):new Date();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||!subject||subject.length>240||!message||message.length>20000||!Number.isFinite(requestedAt.getTime())) return withCors(json({error:"Enter a valid recipient, subject and message."},400),origin,allowedOrigins);
        const existing=await env.DB.prepare("SELECT id FROM proposal_email_schedule WHERE proposal_id=? AND status='queued' LIMIT 1").bind(proposalId).first();
        if(existing)return withCors(json({error:"This proposal already has a scheduled email."},409),origin,allowedOrigins);
        const finalScheduledAt=new Date(await getNextProposalEmailSlot(env,requestedAt.getTime()));
        if (finalScheduledAt.getTime() > Date.now() + 7 * 86400000) return withCors(json({ error: "The next available or selected sending time is beyond the 7-day scheduling window." }, 400), origin, allowedOrigins);
        const id=crypto.randomUUID();
        await env.DB.prepare("INSERT INTO proposal_email_schedule (id,proposal_id,to_email,subject,body,scheduled_at,status) VALUES (?,?,?,?,?,?,'queued')").bind(id,proposalId,to,subject,message,finalScheduledAt.toISOString()).run();
        await env.DB.prepare("UPDATE proposals SET client_email=?, subject=?, body=?, status='Scheduled', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(to,subject,message,proposalId).run();
        await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details) VALUES ('email_scheduled','proposal',?,?,?)").bind(proposalId,"Proposal email scheduled",JSON.stringify({scheduledAt:finalScheduledAt.toISOString(),to})).run();
        return withCors(json({scheduled:true,id,scheduledAt:finalScheduledAt.toISOString(),to}),origin,allowedOrigins);
      } catch(error) { return withCors(json({error:String(error?.message||"Could not schedule this email.").slice(0,220)},400),origin,allowedOrigins); }
    }

    const sendProposalMatch = url.pathname.match(/^\/api\/proposals\/([A-Za-z0-9_-]+)\/send$/);
    if (sendProposalMatch && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_TOKEN_ENCRYPTION_KEY) return withCors(json({ error: "Gmail sending is not configured." }, 503), origin, allowedOrigins);
      if (!env.DB) return withCors(json({ error: "Database binding DB is not configured." }, 503), origin, allowedOrigins);
      try {
        const body = await request.json();
        const proposalId = sendProposalMatch[1];
        const proposal = await env.DB.prepare("SELECT * FROM proposals WHERE id = ? LIMIT 1").bind(proposalId).first();
        if (!proposal) return withCors(json({ error: "Proposal not found." }, 404), origin, allowedOrigins);
        if (proposal.gmail_message_id || /^sent\b/i.test(String(proposal.status || ""))) return withCors(json({ error: "This proposal has already been sent." }, 409), origin, allowedOrigins);
        const authorizedSchedule=await env.DB.prepare("SELECT id FROM proposal_email_schedule WHERE proposal_id=? AND status='queued' AND scheduled_at<=? ORDER BY scheduled_at ASC LIMIT 1").bind(proposalId,new Date().toISOString()).first();
        if (!authorizedSchedule) return withCors(json({error:"Direct email sending is disabled. Emails can only be sent by the scheduled queue at their approved time."},403),origin,allowedOrigins);
        if (body?.approved !== true) return withCors(json({ error: "Explicit owner approval is required before sending." }, 400), origin, allowedOrigins);
        const sendCounts = await env.DB.prepare("SELECT SUM(CASE WHEN date(datetime(sent_at), '+330 minutes') = date('now', '+330 minutes') THEN 1 ELSE 0 END) AS sent_day, SUM(CASE WHEN sent_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour') THEN 1 ELSE 0 END) AS sent_hour, MAX(sent_at) AS last_sent FROM proposals WHERE sent_at IS NOT NULL").first();
        if (Number(sendCounts?.sent_day || 0) >= 10 || Number(sendCounts?.sent_hour || 0) >= 1) return withCors(json({ error: "Sending limit reached: at most 10 emails per India calendar day and one email per hour." }, 429), origin, allowedOrigins);
        if (sendCounts?.last_sent && Date.now() - Date.parse(sendCounts.last_sent) < 60 * 60000) return withCors(json({ error: "Please wait at least 30 minutes between proposal emails." }, 429), origin, allowedOrigins);
        const to = String(body.to || proposal.client_email || "").trim();
        const subject = String(body.subject || proposal.subject || "Freelance project proposal").trim();
        const message = String(body.body || proposal.body || "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return withCors(json({ error: "Enter a valid client email address before sending." }, 400), origin, allowedOrigins);
        if (!subject || subject.length > 240 || !message || message.length > 20000) return withCors(json({ error: "Check the email subject and message. The message must be under 20,000 characters." }, 400), origin, allowedOrigins);
        const connection = await env.DB.prepare("SELECT email, encrypted_refresh_token FROM gmail_connection WHERE id='owner'").first();
        if (!connection) return withCors(json({ error: "Connect Gmail before sending a proposal." }, 409), origin, allowedOrigins);
        if (String(connection.email || "").toLowerCase() !== "sanjivsinha06@gmail.com") return withCors(json({ error: "FreelancePilot is configured to send from sanjivsinha06@gmail.com. Reconnect that Gmail account before sending." }, 409), origin, allowedOrigins);
        const refreshToken = await decryptToken(connection.encrypted_refresh_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" })
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) return withCors(json({ error: "Google could not refresh the Gmail connection. Reconnect Gmail and try again." }, 502), origin, allowedOrigins);
        const gmailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST", headers: { authorization: "Bearer " + tokenData.access_token, "content-type": "application/json" },
          body: JSON.stringify({ raw: makeRawEmail(to, subject, message) })
        });
        const gmailData = await gmailResponse.json().catch(() => ({}));
        if (!gmailResponse.ok || !gmailData.id) {
          const detail = gmailData?.error?.message || "Google rejected the email.";
          return withCors(json({ error: String(detail).slice(0, 240) }, 502), origin, allowedOrigins);
        }
        const sentAt = new Date().toISOString();
        await env.DB.prepare("UPDATE proposals SET client_email = ?, subject = ?, body = ?, status = 'Sent', gmail_message_id = ?, sent_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .bind(to, subject, message, gmailData.id, sentAt, proposalId).run();
        return withCors(json({ sent: true, to, from: connection.email, messageId: gmailData.id, sentAt }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Email sending failed.").slice(0, 240) }, 502), origin, allowedOrigins);
      }
    }

    if (url.pathname === "/api/gmail/check-replies" && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      return checkGmailReplies(env, origin, allowedOrigins);
    }

    if (url.pathname === "/api/gmail/status" && request.method === "GET") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      const connected = await env.DB.prepare("SELECT email, connected_at FROM gmail_connection WHERE id='owner'").first();
      return withCors(json({ connected: !!connected, email: connected?.email || "", connectedAt: connected?.connected_at || "" }), origin, allowedOrigins);
    }
    if (url.pathname === "/api/gmail/connect" && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_TOKEN_ENCRYPTION_KEY) return withCors(json({ error: "Google OAuth secrets are not configured in the Worker yet." }, 503), origin, allowedOrigins);
      const state = randomState();
      await env.DB.prepare("INSERT INTO oauth_states (state, expires_at) VALUES (?, ?)").bind(state, Date.now() + 10 * 60 * 1000).run();
      const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: GOOGLE_REDIRECT_URI, response_type: "code", scope: "openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly", access_type: "offline", prompt: "consent", state });
      return withCors(json({ authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString() }), origin, allowedOrigins);
    }
    if (url.pathname === "/api/gmail/disconnect" && request.method === "POST") {
      const auth = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!env.SESSION_SIGNING_KEY || !(await verifySession(auth, env.SESSION_SIGNING_KEY))) return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
      await env.DB.prepare("DELETE FROM gmail_connection WHERE id='owner'").run();
      return withCors(json({ disconnected: true }), origin, allowedOrigins);
    }

    if (!env.DB) return withCors(json({ error: "Database binding DB is not configured." }, 503), origin, allowedOrigins);
    if (!env.SESSION_SIGNING_KEY) return withCors(json({ error: "Authentication is not configured." }, 503), origin, allowedOrigins);

      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!(await verifySession(token, env.SESSION_SIGNING_KEY))) {
      return withCors(json({ error: "Unauthorized" }, 401), origin, allowedOrigins);
    }


    if (url.pathname === "/api/automation/run" && request.method === "POST") {
      await ensureAutomationTables(env);
      const settings = await env.DB.prepare("SELECT enabled FROM automation_settings WHERE id='owner'").first();
      if (settings && !Number(settings.enabled)) return withCors(json({ error: "Automation is paused. Resume it before running manually." }, 409), origin, allowedOrigins);
      const active = await env.DB.prepare("SELECT id, started_at FROM automation_runs WHERE status='running' AND started_at > datetime('now','-2 hours') LIMIT 1").first();
      if (active) return withCors(json({ started: false, reason: "already_running", startedAt: active.started_at, message: "A scheduler run is already in progress." }, 409), origin, allowedOrigins);
      if (!ctx || typeof ctx.waitUntil !== "function") return withCors(json({ error: "Background execution is unavailable for this request." }, 503), origin, allowedOrigins);
      ctx.waitUntil(runScheduledAutopilot(env));
      return withCors(json({ started: true, message: "Manual scheduler run accepted. Check automation status for the completed results." }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/automation/status" && request.method === "GET") {
      await ensureAutomationTables(env);
      let settings = await env.DB.prepare("SELECT skills_json, enabled, updated_at FROM automation_settings WHERE id='owner'").first();
      if (!settings) {
        await env.DB.prepare("INSERT OR IGNORE INTO automation_settings (id, skills_json, enabled) VALUES ('owner', ?, 1)").bind(JSON.stringify(DEFAULT_AUTOPILOT_SKILLS)).run();
        settings = { skills_json: JSON.stringify(DEFAULT_AUTOPILOT_SKILLS), enabled: 1 };
      }
      const latest = await env.DB.prepare("SELECT status, summary_json, started_at, finished_at FROM automation_runs ORDER BY started_at DESC LIMIT 1").first();
      let skills = []; try { skills = JSON.parse(settings.skills_json || "[]"); } catch {}
      let lastSummary = {}; try { lastSummary = JSON.parse(latest?.summary_json || "{}"); } catch {}
      return withCors(json({ enabled: Boolean(settings.enabled), skills, updatedAt: settings.updated_at || null, latestRun: latest ? { status: latest.status, startedAt: latest.started_at, finishedAt: latest.finished_at, summary: lastSummary } : null }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/automation/settings" && request.method === "POST") {
      await ensureAutomationTables(env);
      const body = await request.json().catch(() => ({}));
      const skills = [...new Set((Array.isArray(body.skills) ? body.skills : []).map(value => String(value).trim()).filter(Boolean))].slice(0, 8);
      if (!skills.length) return withCors(json({ error: "Add at least one skill keyword." }, 400), origin, allowedOrigins);
      const enabled = body.enabled === false ? 0 : 1;
      await env.DB.prepare("INSERT INTO automation_settings (id, skills_json, enabled, updated_at) VALUES ('owner', ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET skills_json=excluded.skills_json, enabled=excluded.enabled, updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(skills), enabled).run();
      return withCors(json({ saved: true, enabled: Boolean(enabled), skills }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/execution/prepare" && request.method === "POST") {
      await ensureProjectExecutionTables(env);
      const projects = await env.DB.prepare("SELECT id, name, scope, status FROM projects WHERE status IN ('Client approved','In progress','Review') ORDER BY due_date ASC").all();
      let prepared = 0;
      for (const project of (projects.results || [])) {
        const existing = await env.DB.prepare("SELECT COUNT(*) AS total FROM project_tasks WHERE project_id = ?").bind(project.id).first();
        await env.DB.prepare("INSERT OR IGNORE INTO project_workspaces (id, project_id, status) VALUES (?, ?, 'planning')").bind(crypto.randomUUID(), project.id).run();
        if (Number(existing?.total || 0) === 0) {
          for (const task of buildProjectTaskPlan(project)) {
            await env.DB.prepare("INSERT INTO project_tasks (id, project_id, title, description, task_type, acceptance_criteria, priority, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
              .bind(crypto.randomUUID(), project.id, task.title, task.description, task.task_type, task.acceptance_criteria, task.priority, task.sort_order).run();
            prepared++;
          }
        }
      }
      if (prepared) await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('execution_queue_prepared', 'workspace', 'owner', ?, ?)")
        .bind("Execution plans prepared for approved projects", JSON.stringify({ tasksCreated: prepared, projectsChecked: (projects.results || []).length })).run();
      return withCors(json({ projectsChecked: (projects.results || []).length, tasksCreated: prepared }), origin, allowedOrigins);
    }

    if (url.pathname === "/api/execution/queue" && request.method === "GET") {
      await ensureProjectExecutionTables(env);
      const result = await env.DB.prepare("SELECT p.id, p.name, p.client_name, p.due_date, p.status, CASE WHEN p.due_date IS NULL OR p.due_date='' THEN 'not_set' WHEN date(p.due_date)<date('now') THEN 'overdue' WHEN julianday(p.due_date)-julianday(date('now'))<=2 THEN 'due_soon' ELSE 'on_track' END AS deadline_state, CAST(julianday(p.due_date)-julianday(date('now')) AS INTEGER) AS days_remaining, COUNT(t.id) AS total_tasks, SUM(CASE WHEN t.status='Completed' THEN 1 ELSE 0 END) AS completed_tasks, SUM(CASE WHEN t.status='In progress' THEN 1 ELSE 0 END) AS active_tasks, SUM(CASE WHEN t.status='Blocked' THEN 1 ELSE 0 END) AS blocked_tasks FROM projects p LEFT JOIN project_tasks t ON t.project_id=p.id WHERE p.status IN ('Client approved','In progress','Review') GROUP BY p.id ORDER BY CASE WHEN p.due_date IS NULL OR p.due_date='' THEN 1 ELSE 0 END, date(p.due_date) ASC").all();
      const projects = (result.results || []).map(p => ({ ...p, total_tasks: Number(p.total_tasks || 0), completed_tasks: Number(p.completed_tasks || 0), active_tasks: Number(p.active_tasks || 0), blocked_tasks: Number(p.blocked_tasks || 0), days_remaining: p.days_remaining === null ? null : Number(p.days_remaining) }));
      return withCors(json({ projects, activeProjects: projects.length, totalTasks: projects.reduce((n,p)=>n+p.total_tasks,0), blockedTasks: projects.reduce((n,p)=>n+p.blocked_tasks,0), overdueProjects: projects.filter(p=>p.deadline_state==='overdue').length, dueSoonProjects: projects.filter(p=>p.deadline_state==='due_soon').length }), origin, allowedOrigins);
    }

    const projectPlanMatch = url.pathname.match(/^\/api\/projects\/([A-Za-z0-9_-]+)\/plan$/);
    if (projectPlanMatch && request.method === "POST") {
      try {
        await ensureProjectExecutionTables(env);
        const project = await env.DB.prepare("SELECT id, name, scope, status FROM projects WHERE id = ? LIMIT 1").bind(projectPlanMatch[1]).first();
        if (!project) return withCors(json({ error: "Project not found." }, 404), origin, allowedOrigins);
        if (!["Client approved", "In progress", "Review"].includes(String(project.status || ""))) return withCors(json({ error: "Only an approved or active client project can receive an execution plan." }, 409), origin, allowedOrigins);
        await env.DB.prepare("INSERT OR IGNORE INTO project_workspaces (id, project_id, status) VALUES (?, ?, 'planning')").bind(crypto.randomUUID(), project.id).run();
        const existing = await env.DB.prepare("SELECT COUNT(*) AS total FROM project_tasks WHERE project_id = ?").bind(project.id).first();
        let created = 0;
        if (!Number(existing?.total || 0)) {
          for (const task of buildProjectTaskPlan(project)) {
            await env.DB.prepare("INSERT INTO project_tasks (id, project_id, title, description, task_type, acceptance_criteria, priority, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
              .bind(crypto.randomUUID(), project.id, task.title, task.description, task.task_type, task.acceptance_criteria, task.priority, task.sort_order).run();
            created++;
          }
          await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_plan_created', 'project', ?, ?, ?)")
            .bind(project.id, "Project execution plan created", JSON.stringify({ taskCount: created, isolatedWorkspace: true })).run();
        }
        const rows = await env.DB.prepare("SELECT * FROM project_tasks WHERE project_id = ? ORDER BY sort_order ASC").bind(project.id).all();
        const workspace = await env.DB.prepare("SELECT * FROM project_workspaces WHERE project_id = ?").bind(project.id).first();
        return withCors(json({ projectId: project.id, workspace, tasks: rows.results || [], created }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Could not create project plan.").slice(0, 240) }, 500), origin, allowedOrigins);
      }
    }
    const markDeliveredMatch = url.pathname.match(/^\/api\/projects\/([A-Za-z0-9_-]+)\/mark-delivered$/);
    if (markDeliveredMatch && request.method === "POST") {
      await ensureProjectExecutionTables(env);
      const projectId = markDeliveredMatch[1];
      const project = await env.DB.prepare("SELECT id, name, status FROM projects WHERE id=? LIMIT 1").bind(projectId).first();
      if (!project) return withCors(json({ error: "Project not found." }, 404), origin, allowedOrigins);
      const pending = await env.DB.prepare("SELECT COUNT(*) AS total FROM project_tasks WHERE project_id=? AND status!='Completed'").bind(projectId).first();
      if (Number(pending?.total || 0) > 0) return withCors(json({ error: "Complete or approve every project task before marking it delivered." }, 409), origin, allowedOrigins);
      if (project.status !== "Review") return withCors(json({ error: "The project must be in final review before delivery can be recorded." }, 409), origin, allowedOrigins);
      await env.DB.prepare("UPDATE projects SET status='Completed' WHERE id=?").bind(projectId).run();
      await env.DB.prepare("UPDATE project_workspaces SET status='delivered', updated_at=CURRENT_TIMESTAMP WHERE project_id=?").bind(projectId).run();
      await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_marked_delivered', 'project', ?, ?, ?)").bind(projectId, "Owner confirmed client delivery", JSON.stringify({ projectName: project.name, confirmedByOwner: true })).run();
      return withCors(json({ ok: true, status: "Completed", message: "Delivery recorded. Payment tracking remains separate." }), origin, allowedOrigins);
    }

    const projectTasksMatch = url.pathname.match(/^\/api\/projects\/([A-Za-z0-9_-]+)\/tasks$/);
    if (projectTasksMatch && request.method === "GET") {
      await ensureProjectExecutionTables(env);
      const project = await env.DB.prepare("SELECT id FROM projects WHERE id = ? LIMIT 1").bind(projectTasksMatch[1]).first();
      if (!project) return withCors(json({ error: "Project not found." }, 404), origin, allowedOrigins);
      const rows = await env.DB.prepare("SELECT * FROM project_tasks WHERE project_id = ? ORDER BY sort_order ASC").bind(project.id).all();
      return withCors(json({ tasks: rows.results || [] }), origin, allowedOrigins);
    }
    const projectArtifactsMatch = url.pathname.match(/^\/api\/projects\/([A-Za-z0-9_-]+)\/artifacts$/);
    if (projectArtifactsMatch && request.method === "GET") {
      await ensureProjectExecutionTables(env);
      const rows = await env.DB.prepare("SELECT id, project_id, task_id, title, artifact_type, content, status, created_at FROM project_artifacts WHERE project_id=? ORDER BY created_at DESC LIMIT 50").bind(projectArtifactsMatch[1]).all();
      return withCors(json({ artifacts: rows.results || [] }), origin, allowedOrigins);
    }
    const generateTaskMatch = url.pathname.match(/^\/api\/project-tasks\/([A-Za-z0-9_-]+)\/generate$/);
    if (generateTaskMatch && request.method === "POST") {
      try { return withCors(json(await generateProjectTaskArtifact(env, generateTaskMatch[1])), origin, allowedOrigins); }
      catch (error) {
        const message = String(error?.message || "Could not generate project deliverable.").slice(0, 300);
        return withCors(json({ error: message }, /not found/i.test(message) ? 404 : /not configured/i.test(message) ? 503 : 502), origin, allowedOrigins);
      }
    }
    const artifactReviewMatch = url.pathname.match(/^\/api\/project-artifacts\/([A-Za-z0-9_-]+)\/review$/);
    if (artifactReviewMatch && request.method === "POST") {
      await ensureProjectExecutionTables(env);
      const body = await request.json().catch(() => ({}));
      const action = String(body.action || "");
      const notes = String(body.notes || "").trim().slice(0, 3000);
      if (!["approve", "revise"].includes(action)) return withCors(json({ error: "Choose approve or revise." }, 400), origin, allowedOrigins);
      if (action === "revise" && notes.length < 8) return withCors(json({ error: "Please describe the revision needed (at least 8 characters)." }, 400), origin, allowedOrigins);
      const artifact = await env.DB.prepare("SELECT a.*, t.title AS task_title, t.description AS task_description, t.status AS task_status FROM project_artifacts a JOIN project_tasks t ON t.id=a.task_id WHERE a.id=? LIMIT 1").bind(artifactReviewMatch[1]).first();
      if (!artifact) return withCors(json({ error: "Deliverable not found." }, 404), origin, allowedOrigins);
      if (artifact.status === "Approved for delivery") return withCors(json({ error: "This deliverable is already approved." }, 409), origin, allowedOrigins);
      if (action === "approve") {
        await env.DB.prepare("UPDATE project_artifacts SET status='Approved for delivery' WHERE id=?").bind(artifact.id).run();
        await env.DB.prepare("UPDATE project_tasks SET status='Completed', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(artifact.task_id).run();
      } else {
        const updatedDescription = (String(artifact.task_description || "") + "\n\nOwner revision request: " + notes).slice(-5000);
        await env.DB.prepare("UPDATE project_artifacts SET status='Superseded — revision requested' WHERE id=?").bind(artifact.id).run();
        await env.DB.prepare("UPDATE project_tasks SET description=?, status='Planned', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(updatedDescription, artifact.task_id).run();
      }
      await env.DB.prepare("INSERT INTO project_artifact_reviews (id, artifact_id, project_id, action, notes) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), artifact.id, artifact.project_id, action, notes || null).run();
      const remaining = await env.DB.prepare("SELECT COUNT(*) AS total FROM project_tasks WHERE project_id=? AND status!='Completed'").bind(artifact.project_id).first();
      if (action === "approve" && Number(remaining?.total || 0) === 0) {
        await env.DB.prepare("UPDATE project_workspaces SET status='ready_for_owner_review', updated_at=CURRENT_TIMESTAMP WHERE project_id=?").bind(artifact.project_id).run();
        await env.DB.prepare("UPDATE projects SET status='Review' WHERE id=? AND status IN ('Client approved','In Progress','Review')").bind(artifact.project_id).run();
      }
      await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_artifact_reviewed', 'project', ?, ?, ?)").bind(artifact.project_id, action === "approve" ? "Deliverable approved by owner" : "Deliverable revision requested", JSON.stringify({ artifactId: artifact.id, taskId: artifact.task_id, action, remainingTasks: Number(remaining?.total || 0) })).run();
      return withCors(json({ ok: true, action, remainingTasks: Number(remaining?.total || 0), projectReadyForOwnerReview: action === "approve" && Number(remaining?.total || 0) === 0 }), origin, allowedOrigins);
    }

    const projectTaskMatch = url.pathname.match(/^\/api\/project-tasks\/([A-Za-z0-9_-]+)$/);
    if (projectTaskMatch && request.method === "PATCH") {
      await ensureProjectExecutionTables(env);
      const body = await request.json().catch(() => ({}));
      const allowed = ["Planned", "In progress", "Blocked", "Review", "Completed"];
      const status = String(body.status || "");
      if (!allowed.includes(status)) return withCors(json({ error: "Invalid task status." }, 400), origin, allowedOrigins);
      const task = await env.DB.prepare("UPDATE project_tasks SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *").bind(status, projectTaskMatch[1]).first();
      if (!task) return withCors(json({ error: "Task not found." }, 404), origin, allowedOrigins);
      await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES ('project_task_updated', 'project_task', ?, ?, ?)")
        .bind(task.id, "Project task status changed", JSON.stringify({ projectId: task.project_id, status })).run();
      return withCors(json(task), origin, allowedOrigins);
    }

    if (url.pathname === "/api/discovery/run" && request.method === "POST") {
      try {
        const body = await request.json();
        const result = await discoverFromPublicJobFeeds(env, Array.isArray(body?.skills) ? body.skills : DEFAULT_AUTOPILOT_SKILLS);
        if (result.status) return withCors(json({ error: result.error }, result.status), origin, allowedOrigins);
        return withCors(json(result), origin, allowedOrigins);
      } catch {
        return withCors(json({ error: "Discovery request failed." }, 502), origin, allowedOrigins);
      }
    }

    if (url.pathname === "/api/opportunities/contact-refresh-batch" && request.method === "POST") {
      try {
        if (!env.TAVILY_API_KEY) return withCors(json({ error: "Contact discovery is not configured." }, 503), origin, allowedOrigins);
        const body = await request.json().catch(() => ({}));
        const offset = Math.max(0, Math.min(200, Number(body?.offset) || 0));
        const batchSize = 5;
        const totalRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM opportunities WHERE source_url IS NOT NULL AND source_url != ''").first();
        const total = Number(totalRow?.total || 0);
        const rowsResult = await env.DB.prepare("SELECT id, title, source_url, description, notes FROM opportunities WHERE source_url IS NOT NULL AND source_url != '' ORDER BY created_at ASC LIMIT ? OFFSET ?").bind(batchSize, offset).all();
        const rows = Array.isArray(rowsResult.results) ? rowsResult.results : [];
        if (!rows.length) return withCors(json({ checked: 0, found: 0, total, nextOffset: offset, done: true, results: [] }), origin, allowedOrigins);
        const response = await fetch("https://api.tavily.com/extract", {
          method: "POST",
          headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
          body: JSON.stringify({ urls: rows.map(row => row.source_url), extract_depth: "advanced", format: "markdown" })
        });
        if (!response.ok) return withCors(json({ error: "Contact refresh service returned " + response.status + "." }, 502), origin, allowedOrigins);
        const payload = await response.json();
        const pageMap = new Map((payload.results || []).filter(item => item.url && item.raw_content).map(item => [item.url, String(item.raw_content)]));
        const results = [];
        let found = 0;
        for (const row of rows) {
          const pageText = pageMap.get(row.source_url);
          if (!pageText) { results.push({ id: row.id, found: false, error: "Source page was not readable." }); continue; }
          const contact = extractContactDetails(pageText, row.source_url);
          const publicContact = !contact.email ? await findPublicContactEmail(env, row.title || row.source_url, row.source_url) : { email: "", sourceUrl: "" };
          const recipientEmail = contact.email || publicContact.email;
          const emailInviteMarker = contact.email && emailApplicationsInvited(pageText, contact.email) ? "Email outreach permitted (public contact on source page): yes" : "";
          const contactBlock = [
            recipientEmail ? (contact.email ? "Contact email (found on source page): " : "Possible client email (found in public search; verify recipient): ") + recipientEmail : "",
            emailInviteMarker,
            publicContact.sourceUrl ? "Public contact source: " + publicContact.sourceUrl : "",
            contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
            contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
            contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
          ].filter(Boolean).join("\n");
          let description = String(row.description || "").replace(/\n\nContact email \(found on source page\):[^\n]*(?:\n[^\n]*)*/g, "");
          if (contactBlock) description = (description.slice(0, 10000) + "\n\n" + contactBlock).slice(0, 12000);
          const oldNotes = String(row.notes || "").replace(/\n?Contact review completed[^\n]*/g, "");
          const note = "Contact review completed " + new Date().toISOString() + (contact.email || contact.applicationUrl || contact.contactMethod ? " — verified source-page contact details refreshed." : " — no verified source-page contact route found.");
          const notes = [oldNotes, note].filter(Boolean).join("\n").slice(0, 4000);
          await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ? WHERE id = ?").bind(description, notes, row.id).run();
          const hasRoute = Boolean(contact.email || contact.applicationUrl || contact.contactMethod);
          if (hasRoute) found++;
          results.push({ id: row.id, description, notes, email: contact.email, possibleEmail: publicContact.email || "", emailSource: contact.email ? row.source_url : "", possibleEmailSource: publicContact.sourceUrl || "", applicationUrl: contact.applicationUrl, contactMethod: contact.contactMethod, found: Boolean(contact.email || contact.applicationUrl || contact.contactMethod) });
        }
        const nextOffset = offset + rows.length;
        return withCors(json({ checked: rows.length, found, total, nextOffset, done: nextOffset >= total, results }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Bulk contact refresh failed.").slice(0, 220) }, 502), origin, allowedOrigins);
      }
    }

    const contactReviewMatch = url.pathname.match(/^\/api\/opportunities\/([A-Za-z0-9_-]+)\/contact-review$/);
    if (contactReviewMatch && request.method === "POST") {
      try {
        const row = await env.DB.prepare("SELECT id, title, source_url, description, notes FROM opportunities WHERE id = ? LIMIT 1").bind(contactReviewMatch[1]).first();
        if (!row) return withCors(json({ error: "Opportunity not found." }, 404), origin, allowedOrigins);
        if (!row.source_url) return withCors(json({ error: "This opportunity has no original source URL to review." }, 400), origin, allowedOrigins);
        if (!env.TAVILY_API_KEY) return withCors(json({ error: "Contact discovery is not configured." }, 503), origin, allowedOrigins);
        const response = await fetch("https://api.tavily.com/extract", {
          method: "POST",
          headers: { "content-type": "application/json", "accept": "application/json", "authorization": "Bearer " + env.TAVILY_API_KEY },
          body: JSON.stringify({ urls: [row.source_url], extract_depth: "advanced", format: "markdown" })
        });
        if (!response.ok) return withCors(json({ error: "The source page could not be reviewed right now (extract service returned " + response.status + ")." }, 502), origin, allowedOrigins);
        const payload = await response.json();
        const page = (payload.results || []).find(item => item.url && item.raw_content);
        if (!page) return withCors(json({ error: "No readable public page content was returned. Open the original listing and check its contact instructions." }, 404), origin, allowedOrigins);
        const pageText = String(page.raw_content || "");
        const contact = extractContactDetails(pageText, row.source_url);
        const publicContact = !contact.email ? await findPublicContactEmail(env, row.title || row.source_url, row.source_url) : { email: "", sourceUrl: "" };
        const recipientEmail = contact.email || publicContact.email;
        const emailInviteMarker = contact.email && emailApplicationsInvited(pageText, contact.email) ? "Email outreach permitted (public contact on source page): yes" : "";
        const contactBlock = [
          recipientEmail ? (contact.email ? "Contact email (found on source page): " : "Possible client email (found in public search; verify recipient): ") + recipientEmail : "",
          emailInviteMarker,
          publicContact.sourceUrl ? "Public contact source: " + publicContact.sourceUrl : "",
          contact.applicationUrl ? "Application link (found on source page): " + contact.applicationUrl : "",
          contact.contactMethod ? "Contact method (from source page): " + contact.contactMethod : "",
          contact.locationRestriction ? "Eligibility review: " + contact.locationRestriction : ""
        ].filter(Boolean).join("\n");
        let description = String(row.description || "");
        description = description.replace(/\n\nContact email \(found on source page\):[^\n]*(?:\n[^\n]*)*/g, "")
          .replace(/\n\nPossible client email \(found in public search; verify recipient\):[^\n]*(?:\n[^\n]*)*/g, "")
          .replace(/\nEmail outreach permitted \(public contact on source page\): yes/g, "");
        if (contactBlock) description = (description.slice(0, 10000) + "\n\n" + contactBlock).slice(0, 12000);
        const oldNotes = String(row.notes || "").replace(/\n?Contact review completed[^\n]*/g, "");
        const resultNote = "Contact review completed " + new Date().toISOString() + (recipientEmail || contact.applicationUrl || contact.contactMethod ? " — public contact details refreshed." : " — no public email or application link found.");
        const notes = [oldNotes, resultNote].filter(Boolean).join("\n").slice(0, 4000);
        await env.DB.prepare("UPDATE opportunities SET description = ?, notes = ? WHERE id = ?").bind(description, notes, row.id).run();
        return withCors(json({ id: row.id, description, notes, email: contact.email, possibleEmail: publicContact.email || "", emailSource: contact.email ? row.source_url : "", possibleEmailSource: publicContact.sourceUrl || "", applicationUrl: contact.applicationUrl, contactMethod: contact.contactMethod, eligibilityNote: contact.locationRestriction, found: Boolean(contact.email || contact.applicationUrl || contact.contactMethod) }), origin, allowedOrigins);
      } catch (error) {
        return withCors(json({ error: String(error?.message || "Contact review failed.").slice(0, 220) }, 502), origin, allowedOrigins);
      }
    }

    const match = url.pathname.match(/^\/api\/(opportunities|proposals|clients|projects|payments)(?:\/([A-Za-z0-9_-]+))?$/);
    if (!match) {
      if (!url.pathname.startsWith("/api/") && env.ASSETS) return env.ASSETS.fetch(request);
      return withCors(json({ error: "Not found" }, 404), origin, allowedOrigins);
    }
    const [, resource, id] = match;
    const config = RESOURCE_CONFIG[resource];

    try {
      if (request.method === "GET") {
        const result = id
          ? await env.DB.prepare(`SELECT * FROM ${config.table} WHERE id = ?`).bind(id).first()
          : resource === "proposals"
            ? await env.DB.prepare("SELECT p.*, (SELECT MIN(s.scheduled_at) FROM proposal_email_schedule s WHERE s.proposal_id = p.id AND s.status = 'queued') AS scheduled_at FROM proposals p ORDER BY p.created_at DESC LIMIT 200").all()
            : await env.DB.prepare(`SELECT * FROM ${config.table} ORDER BY created_at DESC LIMIT 200`).all();
        if (id && !result) return withCors(json({ error: "Record not found" }, 404), origin, allowedOrigins);
        return withCors(json(id ? result : result.results), origin, allowedOrigins);
      }

      if (request.method === "POST") {
        if (id) return withCors(json({ error: "Use collection URL to create records" }, 400), origin, allowedOrigins);
        const record = cleanRecord(await request.json(), config.fields);
        if (!record || Object.keys(record).length === 0) return withCors(json({ error: "Provide at least one valid field" }, 400), origin, allowedOrigins);
        if (resource === "proposals") {
          const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(record.client_email || "").trim());
          const hasApplicationRoute = isAllowedApplicationRoute(record.application_url);
          // Contact-pending drafts are safe to store; sending remains blocked until a verified route exists.
          const contactPendingDraft = !hasEmail && !hasApplicationRoute &&
            /^draft(?:\s|$)/i.test(String(record.status || "")) && !!record.opportunity_id;
          if (!hasEmail && !hasApplicationRoute && !contactPendingDraft) return withCors(json({ error: "Add a valid client email or public application URL before scheduling or sending. Contact-pending drafts are allowed." }, 400), origin, allowedOrigins);
          if (contactPendingDraft) {
            const opportunity = await env.DB.prepare("SELECT id FROM opportunities WHERE id = ? LIMIT 1").bind(record.opportunity_id).first();
            if (!opportunity) return withCors(json({ error: "A contact-pending draft must belong to an existing opportunity." }, 400), origin, allowedOrigins);
          }
        }
        if (resource === "proposals" && record.opportunity_id) {
          const existing = await env.DB.prepare("SELECT * FROM proposals WHERE opportunity_id = ? LIMIT 1").bind(record.opportunity_id).first();
          if (existing) return withCors(json({ error: "A proposal already exists for this opportunity. Open the existing proposal instead of creating another.", existingProposal: existing }, 409), origin, allowedOrigins);
        }
        const keys = Object.keys(record);
        const placeholders = keys.map(() => "?").join(", ");
        const result = await env.DB.prepare(
          `INSERT INTO ${config.table} (${keys.join(", ")}) VALUES (${placeholders}) RETURNING *`
        ).bind(...keys.map(key => record[key])).first();
        await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES (?, ?, ?, ?, ?)").bind("record_created", resource, result.id, resource + " record created", JSON.stringify({ fields: keys })).run();
        return withCors(json(result, 201), origin, allowedOrigins);
      }

      if (request.method === "PATCH" && id) {
        const record = cleanRecord(await request.json(), config.fields);
        if (!record || Object.keys(record).length === 0) return withCors(json({ error: "Provide fields to update" }, 400), origin, allowedOrigins);
        const keys = Object.keys(record);
        const assignments = keys.map(key => `${key} = ?`).join(", ");
        const result = await env.DB.prepare(
          `UPDATE ${config.table} SET ${assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *`
        ).bind(...keys.map(key => record[key]), id).first();
        if (!result) return withCors(json({ error: "Record not found" }, 404), origin, allowedOrigins);
        await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary, details) VALUES (?, ?, ?, ?, ?)").bind("record_updated", resource, id, resource + " record updated", JSON.stringify({ fields: keys })).run();
        return withCors(json(result), origin, allowedOrigins);
      }

      if (request.method === "DELETE" && id) {
        const result = await env.DB.prepare(`DELETE FROM ${config.table} WHERE id = ? RETURNING id`).bind(id).first();
        if (!result) return withCors(json({ error: "Record not found" }, 404), origin, allowedOrigins);
        await env.DB.prepare("INSERT INTO activity_log (event_type, entity_type, entity_id, summary) VALUES (?, ?, ?, ?)").bind("record_deleted", resource, id, resource + " record deleted").run();
        return withCors(json({ deleted: true, id: result.id }), origin, allowedOrigins);
      }

      return withCors(json({ error: "Method not allowed" }, 405), origin, allowedOrigins);
    } catch {
      return withCors(json({ error: "Request failed" }, 500), origin, allowedOrigins);
    }
  }
};
