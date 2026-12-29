import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketplaceAttribution, marketplaceAttributionCounter, isLikelyAutomatedMarketplaceRequest, normalizePromotionAttributionId, promotionAttributionDimensions, buildPromotionAttributionUrl, summarizePromotionAttribution } from "./agent-factory-marketplace-attribution.js";

test("accepts known tracked campaign dimensions and bounds their values",()=>{
 const params=new URLSearchParams("utm_source=linkedin&utm_medium=social&utm_campaign=business-agent&utm_content=linkedin-draft");
 assert.deepEqual(normalizeMarketplaceAttribution(params,"page_view","business-agent"),{eventType:"page_view",source:"linkedin",medium:"social",campaign:"business-agent",content:"linkedin-draft"});
});
test("ignores arbitrary campaign and content dimensions",()=>{
 const params=new URLSearchParams("utm_source=linkedin&utm_medium=social&utm_campaign=competitor&utm_content=spam");
 assert.deepEqual(normalizeMarketplaceAttribution(params,"page_view","business-agent"),{eventType:"page_view",source:"linkedin",medium:"social",campaign:"",content:""});
});
test("normalizes invalid and unknown campaign values to direct traffic",()=>{
 const params=new URLSearchParams("utm_source=unknown&utm_medium=spam&utm_campaign=bad");
 assert.deepEqual(normalizeMarketplaceAttribution(params,"demo_start"),{eventType:"demo_start",source:"direct",medium:"none",campaign:"",content:""});
});
test("validates source and medium pairings",()=>{
 assert.equal(normalizeMarketplaceAttribution(new URLSearchParams("utm_source=reddit&utm_medium=social"),"page_view").source,"direct");
 assert.equal(normalizeMarketplaceAttribution(new URLSearchParams("utm_source=google&utm_medium=organic-search"),"page_view").medium,"organic_search");
});
test("maps only supported event types to fixed SQL counter names",()=>{
 assert.equal(marketplaceAttributionCounter("demo_complete"),"demo_completions");
 assert.throws(()=>marketplaceAttributionCounter("purchase"),/Unsupported/);
 assert.throws(()=>normalizeMarketplaceAttribution({}, "arbitrary"),/Unsupported/);
});

test("normalizes only bounded opaque promotion IDs",()=>{
 assert.equal(normalizePromotionAttributionId("queue_123-abc"),"queue_123-abc");
 assert.equal(normalizePromotionAttributionId("../other"),"");
 assert.equal(normalizePromotionAttributionId(""),"");
});
test("maps supported promotion formats to marketplace source and medium",()=>{
 assert.deepEqual(promotionAttributionDimensions("LinkedIn post"),{source:"linkedin",medium:"social"});
 assert.deepEqual(promotionAttributionDimensions("Quora answer outline"),{source:"quora",medium:"community"});
 assert.equal(promotionAttributionDimensions("Unsupported channel"),null);
});
test("builds HTTPS product links with standard campaign ID and source dimensions",()=>{
 const url=new URL(buildPromotionAttributionUrl({baseUrl:"https://factory.example/agent-factory/",slug:"review-helper",queueId:"queue_123",channel:"LinkedIn post"}));
 assert.equal(url.pathname,"/agent-marketplace/product.html");
 assert.equal(url.searchParams.get("slug"),"review-helper");
 assert.equal(url.searchParams.get("utm_id"),"queue_123");
 assert.equal(url.searchParams.get("utm_source"),"linkedin");
 assert.equal(url.searchParams.get("utm_medium"),"social");
 assert.throws(()=>buildPromotionAttributionUrl({baseUrl:"http://factory.example/",slug:"review-helper",queueId:"q1",channel:"LinkedIn post"}),/HTTPS/);
});

test("tracks SEO article and opt-in email campaigns through the marketplace funnel",()=>{
 for (const [channel,source,medium] of [["SEO article brief","google","organic_search"],["Email launch sequence","email","email"]]) {
  const dimensions=promotionAttributionDimensions(channel);
  assert.deepEqual(dimensions,{source,medium});
  const url=new URL(buildPromotionAttributionUrl({baseUrl:"https://factory.example/agent-factory/",slug:"review-helper",queueId:"queue_456",channel}));
  assert.equal(url.searchParams.get("utm_source"),source);
  assert.equal(url.searchParams.get("utm_medium"),medium);
  const event=normalizeMarketplaceAttribution(url.searchParams,"page_view","review-helper");
  assert.equal(event.source,source);
  assert.equal(event.medium,medium);
  assert.equal(event.campaign,"review-helper");
  assert.equal(event.content,source+"-draft");
 }
});


test("derives comparable 30-day first-party funnel rates and leaves empty denominators unavailable",()=>{
 const [row]=summarizePromotionAttribution([{queue_id:"q1",page_views:100,demo_starts:20,demo_completions:15,launch_interests:5,clicks:900}]);
 assert.equal(row.measurement_window_days,30);
 assert.equal(row.demo_start_rate,0.2);
 assert.equal(row.demo_completion_rate,0.75);
 assert.equal(row.launch_interest_rate,0.05);
 assert.equal(row.clicks,900);
 const [empty]=summarizePromotionAttribution([{page_views:0,demo_starts:0,demo_completions:0,launch_interests:0}]);
 assert.equal(empty.demo_start_rate,null);
 assert.equal(empty.demo_completion_rate,null);
 assert.equal(empty.launch_interest_rate,null);
});

test("rejects impossible or unsafe campaign funnel counts",()=>{
 const [repeat]=summarizePromotionAttribution([{page_views:2,demo_starts:4,demo_completions:3,launch_interests:3}]);
 assert.equal(repeat.demo_start_rate,2);
 assert.equal(repeat.launch_interest_rate,1.5);
 assert.throws(()=>summarizePromotionAttribution([{page_views:5,demo_starts:4,demo_completions:5}]),/inconsistent/);
 assert.throws(()=>summarizePromotionAttribution([{page_views:-1}]),/invalid event count/);
 assert.throws(()=>summarizePromotionAttribution({}),/array/);
});

test("flags obvious automation and preview agents without storing or requiring visitor identity",()=>{
 for (const agent of ["Googlebot/2.1","curl/8.5.0","Mozilla/5.0 (compatible; Slackbot-LinkExpanding 1.0)","facebookexternalhit/1.1","HeadlessChrome/120"]) {
  assert.equal(isLikelyAutomatedMarketplaceRequest(agent),true,agent);
 }
 for (const agent of ["","Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36","Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"]) {
  assert.equal(isLikelyAutomatedMarketplaceRequest(agent),false,agent);
 }
 assert.equal(isLikelyAutomatedMarketplaceRequest("x".repeat(513)),false);
});


test("fails closed when one campaign appears more than once in attribution aggregation",()=>{
 assert.throws(()=>summarizePromotionAttribution([{queue_id:"q-1",page_views:2},{queue_id:"q-1",page_views:3}]),/duplicate campaign rows/);
});
