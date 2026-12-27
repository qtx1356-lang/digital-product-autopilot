import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketplaceAttribution, marketplaceAttributionCounter, normalizePromotionAttributionId, promotionAttributionDimensions, buildPromotionAttributionUrl } from "./agent-factory-marketplace-attribution.js";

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
