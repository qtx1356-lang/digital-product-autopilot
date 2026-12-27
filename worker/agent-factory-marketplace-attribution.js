const SOURCES = new Set(["quora","reddit","linkedin","google","youtube","email"]);
const MEDIUMS = new Set(["community","social","organic-search","video","email"]);
const EVENTS = new Set(["page_view","demo_start","demo_complete","launch_interest"]);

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
