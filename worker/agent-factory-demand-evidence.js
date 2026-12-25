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

export function assessAgentFactoryDemandEvidence({
  title = "",
  sourceText = "",
  url = "",
  priorEvidence = [],
  modelDemandScore = 0,
  modelWillingnessScore = 0
} = {}) {
  const currentTokens = tokens(String(title) + " " + String(sourceText).slice(0, 12000));
  const currentSource = sourceIdentity(url);
  const matched = [];
  const seenSources = new Set(currentSource ? [currentSource] : []);
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;

  for (const item of Array.isArray(priorEvidence) ? priorEvidence : []) {
    const identity = sourceIdentity(item?.evidence_url);
    if (!identity || seenSources.has(identity)) continue;
    const created = Date.parse(String(item?.created_at || ""));
    if (Number.isFinite(created) && created < cutoff) continue;
    const priorTokens = tokens(String(item?.problem || "") + " " + String(item?.evidence_summary || "").slice(0, 1200));
    if (!hasOverlap(currentTokens, priorTokens)) continue;
    seenSources.add(identity);
    let sourceUrl = "";
    try {
      const parsed = new URL(String(item?.evidence_url || ""));
      if (["http:", "https:"].includes(parsed.protocol)) {
        parsed.username = "";
        parsed.password = "";
        parsed.search = "";
        parsed.hash = "";
        sourceUrl = parsed.toString().slice(0, 220);
      }
    } catch {}
    matched.push({
      source: identity.slice(0, 120),
      id: String(item?.id || "").slice(0, 60),
      url: sourceUrl,
      observed_at: String(item?.created_at || "").slice(0, 32)
    });
  }

  const combined = String(title) + " " + String(sourceText).slice(0, 12000);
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

  return {
    independent_source_count: independentSourceCount,
    corroborating_sources: matched.slice(0, 2),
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
  const matches = String(evidenceSummary || "").match(/Demand evidence assessment:\s*(\{[^\n]*\})/g) || [];
  for (let index = matches.length - 1; index >= 0; index--) {
    const jsonStart = matches[index].indexOf("{");
    try {
      const value = JSON.parse(matches[index].slice(jsonStart));
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const count = Number(value.independent_source_count);
      const confidence = ["low", "moderate", "high"].includes(value.confidence) ? value.confidence : "low";
      const willingness = ["unknown", "indicated", "demonstrated"].includes(value.willingness_to_pay_evidence) ? value.willingness_to_pay_evidence : "unknown";
      if (!Number.isInteger(count) || count < 0 || count > 100) continue;
      const corroboratingSources = Array.isArray(value.corroborating_sources)
        ? value.corroborating_sources.slice(0, 2).map(source => {
            if (!source || typeof source !== "object" || Array.isArray(source)) return null;
            let url = "";
            try {
              const parsed = new URL(String(source.url || ""));
              if (["http:", "https:"].includes(parsed.protocol)) {
                parsed.username = "";
                parsed.password = "";
                parsed.search = "";
                parsed.hash = "";
                url = parsed.toString().slice(0, 220);
              }
            } catch {}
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
        corroborating_sources: corroboratingSources
      };
    } catch {}
  }
  return null;
}
