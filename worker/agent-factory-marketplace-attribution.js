import { classifyPromotionSnapshotFreshness } from "./agent-factory-promotion-analytics.js";

const SOURCES = new Set(["quora","reddit","linkedin","google","youtube","email"]);
const MEDIUMS = new Set(["community","social","organic-search","video","email"]);
const EVENTS = new Set(["page_view","demo_start","demo_complete","launch_interest"]);

function assertUniqueCampaignRows(rows) {
  const seen = new Set();
  for (const row of rows) {
    const id = String(row?.queue_id ?? "").trim();
    if (!id) throw new Error("Campaign attribution row is missing its campaign ID.");
    if (seen.has(id)) throw new Error("Campaign attribution contains duplicate campaign rows.");
    seen.add(id);
  }
}

const AUTOMATION_USER_AGENT = /bot|crawler|spider|slurp|headless|phantomjs|selenium|playwright|puppeteer|curl|wget|python-requests|httpclient|facebookexternalhit|twitterbot|slackbot|discordbot|telegrambot|whatsapp|linkedinbot|lighthouse/i;

/**
 * Best-effort exclusion of obvious automated requests from aggregate marketing
 * events. User-Agent is evaluated in memory only and is never persisted.
 * This is not bot authentication: User-Agent strings can be omitted or spoofed.
 */
export function isLikelyAutomatedMarketplaceRequest(userAgent) {
  return typeof userAgent === "string" && userAgent.length <= 512 && AUTOMATION_USER_AGENT.test(userAgent);
}

function bounded(value,max) {
  return String(value ?? "").trim().toLowerCase().replace(/_/g,"-").replace(/[^a-z0-9-]/g,"").slice(0,max);
}

export function normalizeMarketplaceAttribution(params, eventType, expectedCampaign = "") {
  if (!EVENTS.has(eventType)) throw new Error("Unsupported marketplace event.");
  const get = key => params instanceof URLSearchParams ? params.get(key) : params?.[key];
  const source = bounded(get("utm_source"),40);
  const medium = bounded(get("utm_medium"),40);
  const suppliedCampaign = bounded(get("utm_campaign"),100);
  const campaign = expectedCampaign && suppliedCampaign === bounded(expectedCampaign,100) ? suppliedCampaign : "";
  const suppliedContent = bounded(get("utm_content"),80);
  const content = suppliedContent === source + "-draft" ? suppliedContent : "";
  if (!SOURCES.has(source) || !MEDIUMS.has(medium)) {
    return { eventType,source:"direct",medium:"none",campaign:"",content:"" };
  }
  const expected = {quora:"community",reddit:"community",linkedin:"social",google:"organic-search",youtube:"video",email:"email"};
  if (medium !== expected[source]) return { eventType,source:"direct",medium:"none",campaign:"",content:"" };
  return { eventType,source,medium:source==="google"?"organic_search":medium,campaign,content };
}

export function marketplaceAttributionCounter(eventType) {
  const columns = {page_view:"page_views",demo_start:"demo_starts",demo_complete:"demo_completions",launch_interest:"launch_interests"};
  const column = columns[eventType];
  if (!column) throw new Error("Unsupported marketplace event.");
  return column;
}

const PROMOTION_CHANNELS = Object.freeze({
  "Quora answer outline":{source:"quora",medium:"community"},
  "Reddit discussion contribution":{source:"reddit",medium:"community"},
  "LinkedIn post":{source:"linkedin",medium:"social"},
  "YouTube demo script":{source:"youtube",medium:"video"},
  "SEO article brief":{source:"google",medium:"organic_search"},
  "Email launch sequence":{source:"email",medium:"email"}
});

export function normalizePromotionAttributionId(value) {
  const id=String(value ?? "").trim();
  return /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : "";
}

export function promotionAttributionDimensions(channel) {
  const dimensions=PROMOTION_CHANNELS[String(channel || "")];
  return dimensions ? {...dimensions} : null;
}

export function buildPromotionAttributionUrl({baseUrl,slug,queueId,channel}) {
  const dimensions=promotionAttributionDimensions(channel);
  const campaignId=normalizePromotionAttributionId(queueId);
  const productSlug=String(slug || "").trim().toLowerCase();
  if (!dimensions || !campaignId || !/^[a-z0-9-]{1,100}$/.test(productSlug)) {
    throw new Error("A published product and supported promotion campaign are required.");
  }
  let url;
  try { url=new URL("../agent-marketplace/product.html",baseUrl); }
  catch { throw new Error("A valid Agent Factory website URL is required."); }
  if (url.protocol!=="https:") throw new Error("Campaign links must use HTTPS.");
  url.searchParams.set("slug",productSlug);
  url.searchParams.set("utm_source",dimensions.source);
  url.searchParams.set("utm_medium",dimensions.medium);
  url.searchParams.set("utm_campaign",productSlug);
  url.searchParams.set("utm_content",dimensions.source+"-draft");
  url.searchParams.set("utm_id",campaignId);
  return url.href;
}


/**
 * Derive funnel rates only from the same first-party 30-day event window.
 * A missing denominator is null (not a misleading zero); platform snapshots
 * are intentionally not mixed into these rates because they are cumulative.
 */
export function summarizePromotionAttribution(rows = [], options = {}) {
  if (!Array.isArray(rows)) throw new Error("Campaign attribution rows must be an array.");
  assertUniqueCampaignRows(rows);
  return rows.map(row => {
    const count = key => {
      const value = Number(row?.[key] ?? 0);
      if (!Number.isSafeInteger(value) || value < 0) throw new Error("Campaign attribution contains an invalid event count.");
      return value;
    };
    const pageViews = count("page_views");
    const demoStarts = count("demo_starts");
    const demoCompletions = count("demo_completions");
    const launchInterests = count("launch_interests");
    const verifiedOneTimeOrders = count("verified_one_time_orders");
    const verifiedOneTimeValueMinor = Number(row?.verified_one_time_value_minor ?? 0);
    if (!Number.isSafeInteger(verifiedOneTimeValueMinor) || verifiedOneTimeValueMinor < 0) {
      throw new Error("Campaign attribution contains an invalid verified order value.");
    }
    if (demoCompletions > demoStarts) {
      throw new Error("Campaign attribution funnel counts are inconsistent.");
    }
    return {
      ...row,
      page_views: pageViews,
      demo_starts: demoStarts,
      demo_completions: demoCompletions,
      launch_interests: launchInterests,
      verified_one_time_orders: verifiedOneTimeOrders,
      verified_one_time_value_minor: verifiedOneTimeValueMinor,
      verified_purchase_rate: pageViews ? verifiedOneTimeOrders / pageViews : null,
      measurement_window_days: 30,
      first_party_metrics_scope: "rolling_30_day_marketplace_events",
      platform_metrics_scope: "cumulative_through_platform_snapshot_date",
      ...classifyPromotionSnapshotFreshness(row.snapshot_date, options.asOfDate || new Date().toISOString().slice(0,10)),
      demo_start_rate: pageViews ? demoStarts / pageViews : null,
      demo_completion_rate: demoStarts ? demoCompletions / demoStarts : null,
      launch_interest_rate: pageViews ? launchInterests / pageViews : null
    };
  });
}
