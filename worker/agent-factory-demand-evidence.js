const STOP_WORDS = new Set([
  "about","after","again","also","and","are","because","been","before","being","between","business","businesses","can","could","customer","customers","for","from","have","help","into","looking","need","needs","our","people","problem","problems","really","should","small","some","that","their","them","there","these","this","those","through","tool","tools","very","want","wanted","what","when","where","which","with","would","your"
]);

function tokens(value) {
  return new Set(String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/https?:\/\/\S+/g, " ")
    .match(/[a-z0-9]{3,}/g)?.filter(token => !STOP_WORDS.has(token)) || []);
}

function sourceIdentity(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol)) return "";
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const reddit = url.pathname.match(/^\/r\/([a-z0-9_]+)/i);
    return host === "reddit.com" && reddit ? host + "/r/" + reddit[1].toLowerCase() : host;
  } catch { return ""; }
}

function hasOverlap(currentTokens, candidateTokens) {
  if (currentTokens.size < 3 || candidateTokens.size < 3) return false;
  let common = 0;
  for (const token of currentTokens) if (candidateTokens.has(token)) common++;
  return common >= 3 && common / Math.min(currentTokens.size, candidateTokens.size) >= 0.42;
}

const DEMONSTRATED_PAYMENT = /\b(?:already paid|have paid|paid for (?:a|the|this|our)?|purchased|paid invoice|deposit paid|pre[- ]?ordered)\b/i;
const EXPLICIT_COMMERCIAL = /\b(?:budget(?:ed)?|\$\s?\d|₹\s?\d|€\s?\d|£\s?\d|\d+\s?(?:usd|inr|eur|gbp)|willing to pay|pay(?:ing)? for|paid (?:pilot|trial|subscription|help)|hire(?:d|ing)?|contractor|quote|pricing|price range|costs?\s+\$|looking to buy|ready to buy)\b/i;

const CLAIM_PATTERNS = {
  firsthand_problem_report: [
    /\\b(?:i|we|my|our)\\b.{0,110}\\b(?:struggl\\w*|spend\\w*|wast\\w*|manag\\w*|reconcil\\w*|manually|cannot|can't|unable|need\\w*|have to|had to|miss\\w*|los\\w*|fail\\w*|broke|takes? me)\\b/i,
    /\\b(?:i|we) (?:keep|still|currently|recently|last week|last month)\\b.{0,100}\\b(?:problem|issue|manual|hours?|days?|errors?|missed|lost|broken)\\b/i
  ],
  existing_workaround: [
    /\\b(?:manually|spreadsheet|excel|workaround|copy(?:ing)? and past(?:ing)?|hack|work around|currently use|using .{1,55} instead)\\b/i,
    /\\b(?:we|i) (?:use|built|made|created) (?:a |an )?(?:spreadsheet|script|zap|automation|manual process)\\b/i
  ],
  quantified_cost: [
    /\\b(?:\\d+(?:\\.\\d+)?\\s?(?:hours?|hrs?|minutes?|mins?|days?|weeks?|months?|people|employees|orders?|tickets?|leads?|calls?|percent|%)|[$₹€£]\\s?\\d[\\d,.]*(?:\\s?(?:k|m|per month|\/month|\/year|usd|inr))?)\\b/i
  ],
  buying_signal: [
    /\\b(?:already paid|have paid|paid for|purchased|paid invoice|deposit paid|pre[- ]?ordered|accepted (?:the )?(?:quote|proposal)|signed (?:the )?(?:contract|agreement)|hired|ready to buy|looking to buy|budget(?:ed)?|willing to pay|need a quote|request(?:ed)? a quote|approved budget|allocated budget|pay(?:ing)? for|hire a (?:developer|designer|agency|contractor))\\b/i
  ],
  hypothetical_interest: [
    /\\b(?:would (?:buy|pay for|use|love)|could (?:buy|pay for|use)|i would be interested|we would be interested|interested in (?:trying|buying|using)|sounds useful|looks useful|great idea|love this idea|sign me up)\\b/i
  ],
  counter_signal: [
    /\\b(?:already solved|problem is solved|no longer need|don't need|do not need|not needed|not worth (?:it|the cost)|too expensive|no budget|free alternative|free tool (?:works|is enough)|stopped using|cancelled|churned|abandoned|doesn't work for us|does not work for us|not a problem)\\b/i
  ]
};

function evidenceSentences(value) {
  return String(value || "").slice(0, 12000)
    .replace(/https?:\\/\\/\\S+/g, " ")
    .split(/(?<=[.!?])\\s+|\\n+/)
    .map(sentence => sentence.replace(/\\s+/g, " ").trim())
    .filter(sentence => sentence.length >= 18 && sentence.length <= 420);
}

function extractClaimEvidence(value) {
  const sentences = evidenceSentences(value);
  const result = {};
  for (const [category, patterns] of Object.entries(CLAIM_PATTERNS)) {
    const matches = [];
    for (const sentence of sentences) {
      if (patterns.some(pattern => pattern.test(sentence)) && !matches.includes(sentence)) {
        matches.push(sentence.slice(0, 180));
      }
      if (matches.length >= 2) break;
    }
    if (matches.length) result[category] = matches;
  }
  return result;
}

function safeEvidenceUrl(value) {
  try {
    const parsed = new URL(String(value || ""));
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    parsed.username = "";
    parsed.password = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().slice(0, 220);
  } catch { return ""; }
}

function sourceIdentity(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol)) return "";
    const host = url.hostname.toLowerCase().replace(/^www\\./, "");
    const reddit = url.pathname.match(/^\\/r\\/([a-z0-9_]+)/i);
    return host === "reddit.com" && reddit ? host + "/r/" + reddit[1].toLowerCase() : host;
  } catch { return ""; }
}

export function assessAgentFactoryDemandEvidence({
  title = "",
  sourceText = "",
  url = "",
  priorEvidence = [],
  modelDemandScore = 0,
  modelWillingnessScore = 0
} = {}) {
  const currentText = String(title) + ". " + String(sourceText).slice(0, 12000);
  const currentTokens = tokens(currentText);
  const currentSource = sourceIdentity(url);
  const matched = [];
  const sourceClaims = [];
  const seenSources = new Set(currentSource ? [currentSource] : []);
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const currentClaims = extractClaimEvidence(currentText);
  sourceClaims.push({
    source: currentSource || "original_source",
    url: safeEvidenceUrl(url),
    observed_at: "",
    claims: currentClaims
  });

  for (const item of Array.isArray(priorEvidence) ? priorEvidence : []) {
    const identity = sourceIdentity(item?.evidence_url);
    if (!identity || seenSources.has(identity)) continue;
    const created = Date.parse(String(item?.created_at || ""));
    if (Number.isFinite(created) && created < cutoff) continue;
    const priorText = String(item?.problem || "") + ". " + String(item?.evidence_summary || "").slice(0, 1200);
    const priorTokens = tokens(priorText);
    if (!hasOverlap(currentTokens, priorTokens)) continue;
    seenSources.add(identity);
    const sourceUrl = safeEvidenceUrl(item?.evidence_url);
    const claims = extractClaimEvidence(priorText);
    matched.push({
      source: identity.slice(0, 120),
      id: String(item?.id || "").slice(0, 60),
      url: sourceUrl,
      observed_at: String(item?.created_at || "").slice(0, 32)
    });
    sourceClaims.push({
      source: identity.slice(0, 120),
      url: sourceUrl,
      observed_at: String(item?.created_at || "").slice(0, 32),
      claims
    });
  }

  const combined = currentText;
  const paymentDemonstrated = DEMONSTRATED_PAYMENT.test(combined);
  const commercialIntent = paymentDemonstrated || EXPLICIT_COMMERCIAL.test(combined);
  const willingnessEvidence = paymentDemonstrated ? "demonstrated" : commercialIntent ? "indicated" : "unknown";
  const willingnessCap = paymentDemonstrated ? 85 : commercialIntent ? 55 : 20;
  const independentSourceCount = seenSources.size;
  const corroborated = independentSourceCount >= 2;
  const demand = Math.max(0, Math.min(100, Math.round(Number(modelDemandScore) || 0)));
  const modelWillingness = Math.max(0, Math.min(100, Math.round(Number(modelWillingnessScore) || 0)));
  const adjustedWillingness = Math.min(modelWillingness, willingnessCap);
  const confidence = corroborated && commercialIntent ? "high" : corroborated || commercialIntent ? "moderate" : "low";
  const claimTotals = {};
  for (const source of sourceClaims) {
    for (const category of Object.keys(source.claims || {})) {
      claimTotals[category] = (claimTotals[category] || 0) + source.claims[category].length;
    }
  }
  const counterSignalsPresent = Boolean(claimTotals.counter_signal);

  return {
    independent_source_count: independentSourceCount,
    corroborating_sources: matched.slice(0, 2),
    source_claims: sourceClaims.slice(0, 3),
    claim_evidence_counts: claimTotals,
    counter_signals_present: counterSignalsPresent,
    corroborated,
    willingness_to_pay_evidence: willingnessEvidence,
    willingness_to_pay_score_cap: willingnessCap,
    adjusted_willingness_to_pay_score: adjustedWillingness,
    confidence,
    demand_score: demand,
    auto_create_eligible: (corroborated || paymentDemonstrated) && commercialIntent && demand >= 60 && adjustedWillingness >= 50
  };
}


export function extractAgentFactoryDemandEvidenceAssessment(evidenceSummary) {
  const matches = String(evidenceSummary || "").match(/Demand evidence assessment:\\s*(\\{[^\\n]*\\})/g) || [];
  const allowedCategories = new Set(Object.keys(CLAIM_PATTERNS));
  for (let index = matches.length - 1; index >= 0; index--) {
    const jsonStart = matches[index].indexOf("{");
    try {
      const value = JSON.parse(matches[index].slice(jsonStart));
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const count = Number(value.independent_source_count);
      const confidence = ["low", "moderate", "high"].includes(value.confidence) ? value.confidence : "low";
      const willingness = ["unknown", "indicated", "demonstrated"].includes(value.willingness_to_pay_evidence) ? value.willingness_to_pay_evidence : "unknown";
      if (!Number.isInteger(count) || count < 0 || count > 100) continue;
      const normalizeClaims = claims => {
        if (!claims || typeof claims !== "object" || Array.isArray(claims)) return {};
        const output = {};
        for (const [category, snippets] of Object.entries(claims)) {
          if (!allowedCategories.has(category) || !Array.isArray(snippets)) continue;
          const safe = snippets.slice(0, 2).map(item => String(item || "").replace(/[\\r\\n]+/g, " ").slice(0, 180)).filter(Boolean);
          if (safe.length) output[category] = safe;
        }
        return output;
      };
      const sourceClaims = Array.isArray(value.source_claims) ? value.source_claims.slice(0, 3).map(source => {
        if (!source || typeof source !== "object" || Array.isArray(source)) return null;
        const url = safeEvidenceUrl(source.url);
        const domain = String(source.source || "").slice(0, 120);
        return {
          source: domain || "source unavailable",
          url,
          observed_at: String(source.observed_at || "").slice(0, 32),
          claims: normalizeClaims(source.claims)
        };
      }).filter(Boolean) : [];
      const claimCounts = {};
      if (value.claim_evidence_counts && typeof value.claim_evidence_counts === "object" && !Array.isArray(value.claim_evidence_counts)) {
        for (const [category, amount] of Object.entries(value.claim_evidence_counts)) {
          const number = Number(amount);
          if (allowedCategories.has(category) && Number.isInteger(number) && number >= 0 && number <= 100) claimCounts[category] = number;
        }
      }
      const corroboratingSources = Array.isArray(value.corroborating_sources)
        ? value.corroborating_sources.slice(0, 2).map(source => {
            if (!source || typeof source !== "object" || Array.isArray(source)) return null;
            const url = safeEvidenceUrl(source.url);
            const domain = String(source.source || "").slice(0, 120);
            if (!domain || !url) return null;
            return {
              source: domain,
              opportunity_id: String(source.id || "").slice(0, 60),
              url,
              observed_at: String(source.observed_at || "").slice(0, 32)
            };
          }).filter(Boolean)
        : [];
      return {
        independent_source_count: count,
        confidence,
        willingness_to_pay_evidence: willingness,
        corroborated: Boolean(value.corroborated),
        auto_create_eligible: Boolean(value.auto_create_eligible),
        corroborating_sources: corroboratingSources,
        source_claims: sourceClaims,
        claim_evidence_counts: claimCounts,
        counter_signals_present: Boolean(value.counter_signals_present)
      };
    } catch {}
  }
  return null;
}
