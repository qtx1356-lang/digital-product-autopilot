import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketplaceAttribution, marketplaceAttributionCounter } from "./agent-factory-marketplace-attribution.js";

test("accepts known tracked campaign dimensions and bounds their values",()=>{
 const params=new URLSearchParams("utm_source=linkedin&utm_medium=social&utm_campaign=business-agent&utm_content=linkedin-draft");
 assert.deepEqual(normalizeMarketplaceAttribution(params,"page_view","business-agent"),{eventType:"page_view",source:"linkedin",medium:"social",campaign:"business-agent",content:"linkedin-draft"});
});
test("ignores arbitrary campaign and content dimensions",()=>{\n const params=new URLSearchParams("utm_source=linkedin&utm_medium=social&utm_campaign=competitor&utm_content=spam");\n assert.deepEqual(normalizeMarketplaceAttribution(params,"page_view","business-agent"),{eventType:"page_view",source:"linkedin",medium:"social",campaign:"",content:""});\n});\ntest("normalizes invalid and unknown campaign values to direct traffic",()=>{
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
