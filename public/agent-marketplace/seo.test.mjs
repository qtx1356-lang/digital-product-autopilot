import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentSeoMetadata } from "./seo.js";

test("builds canonical metadata and a truthful software description", () => {
  const result = buildAgentSeoMetadata({
    slug: "seo-audit-agent",
    title: "SEO Audit Agent",
    summary: "Audits technical SEO and content readiness.",
    description: "Reviews a supplied website.",
    version: "1.2.0",
    workflow_steps: [{ step: "Inspect", purpose: "Review page structure" }]
  });
  assert.equal(result.canonicalUrl, "https://businessfix-ai-preview.pages.dev/agent-marketplace/product.html?slug=seo-audit-agent");
  assert.match(result.title, /SEO Audit Agent/);
  assert.match(result.description, /technical SEO/);
  const data = JSON.parse(result.jsonLd);
  const software = data["@graph"].find(item => item["@type"] === "SoftwareApplication");
  assert.equal(software.name, "SEO Audit Agent");
  assert.equal(software.softwareVersion, "1.2.0");
  assert.deepEqual(software.featureList, ["Inspect: Review page structure"]);
  assert.equal("offers" in software, false);
  assert.equal("aggregateRating" in software, false);
});

test("does not emit unsupported pricing, ratings or customer claims", () => {
  const result = buildAgentSeoMetadata({ slug: "planner", title: "Planner", summary: "A planning tool", rating: 5, one_time_price_minor: 1000 });
  const data = JSON.parse(result.jsonLd);
  const software = data["@graph"].find(item => item["@type"] === "SoftwareApplication");
  assert.equal("offers" in software, false);
  assert.equal("aggregateRating" in software, false);
  assert.equal(software.description, "A planning tool");
});

test("rejects unsafe slugs and non-HTTPS canonical origins", () => {
  assert.throws(() => buildAgentSeoMetadata({ slug: "../secret", title: "Bad" }), /slug/i);
  assert.throws(() => buildAgentSeoMetadata({ slug: "safe", title: "Safe" }, { origin: "http://example.com" }), /HTTPS/i);
});

test("bounds metadata and escapes HTML-sensitive JSON-LD characters", () => {
  const result = buildAgentSeoMetadata({ slug: "safe", title: "A".repeat(200), summary: "<script>alert(1)</script>" });
  assert.ok(result.title.length <= 65);
  assert.ok(result.description.length <= 160);
  assert.equal(result.jsonLd.includes("<script>"), false);
  assert.match(result.jsonLd, /\\u003cscript/);
});
