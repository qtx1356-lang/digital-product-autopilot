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
