import test from "node:test";
import assert from "node:assert/strict";
import { assessAgentFactoryDemandEvidence, extractAgentFactoryDemandEvidenceAssessment } from "./agent-factory-demand-evidence.js";

const source = "A small retailer manually reconciles orders from three sales channels every morning. The process takes hours and causes missed refunds.";
const prior = [
  { id: "a", problem: "Retailer order reconciliation takes hours across sales channels", evidence_url: "https://www.reddit.com/r/ecommerce/comments/a", evidence_summary: "Manual order reconciliation and missed refunds", created_at: new Date().toISOString() },
  { id: "b", problem: "Retail business needs order reconciliation automation", evidence_url: "https://community.shopify.com/c/orders-and-shipping/topic/123", evidence_summary: "Manual orders and refunds reconciliation", created_at: new Date().toISOString() }
];

test("counts corroboration only across distinct source communities", () => {
  const result = assessAgentFactoryDemandEvidence({ title: "Order reconciliation for retailers", sourceText: source, url: "https://www.reddit.com/r/smallbusiness/comments/current", priorEvidence: prior, modelDemandScore: 82, modelWillingnessScore: 90 });
  assert.equal(result.independent_source_count, 3);
  assert.equal(result.corroborated, true);
  assert.deepEqual(result.corroborating_sources.map(item => item.source).sort(), ["community.shopify.com", "reddit.com/r/ecommerce"].sort());
  assert.ok(result.corroborating_sources.every(item => item.url.startsWith("https://")));
  assert.ok(result.corroborating_sources.every(item => item.opportunity_id && item.observed_at));
});

test("does not count duplicate posts from the same Reddit community as independent", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation for retailers", sourceText: source,
    url: "https://www.reddit.com/r/ecommerce/comments/current",
    priorEvidence: [{ ...prior[0], evidence_url: "https://reddit.com/r/ecommerce/comments/other" }],
    modelDemandScore: 80, modelWillingnessScore: 90
  });
  assert.equal(result.independent_source_count, 1);
  assert.equal(result.corroborated, false);
});

test("does not count weakly related or stale posts", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation for retailers", sourceText: source,
    url: "https://example.com/current",
    priorEvidence: [
      { ...prior[0], problem: "Need a website redesign and SEO articles", evidence_summary: "SEO articles and website redesign", evidence_url: "https://other.example/post" },
      { ...prior[1], evidence_url: "https://old.example/post", created_at: new Date(Date.now() - 120 * 86400000).toISOString() }
    ]
  });
  assert.equal(result.independent_source_count, 1);
});

test("keeps willingness to pay unknown when the source contains no commercial commitment", () => {
  const result = assessAgentFactoryDemandEvidence({ title: "Looking for order automation", sourceText: source, url: "https://example.com/post", modelWillingnessScore: 92 });
  assert.equal(result.willingness_to_pay_evidence, "unknown");
  assert.equal(result.adjusted_willingness_to_pay_score, 20);
  assert.equal(result.auto_create_eligible, false);
});

test("explicit budget or hiring language permits indicated but not demonstrated willingness", () => {
  const result = assessAgentFactoryDemandEvidence({ title: "Retailer has a $500 budget for reconciliation automation", sourceText: source, url: "https://example.com/post", modelDemandScore: 75, modelWillingnessScore: 92 });
  assert.equal(result.willingness_to_pay_evidence, "indicated");
  assert.equal(result.adjusted_willingness_to_pay_score, 55);
  assert.equal(result.auto_create_eligible, false);
});

test("paid pilot or completed purchase is stronger evidence than a budget", () => {
  const result = assessAgentFactoryDemandEvidence({ title: "Order reconciliation pilot", sourceText: source + " We already paid for a pilot last month.", url: "https://example.com/post", priorEvidence: prior, modelDemandScore: 75, modelWillingnessScore: 92 });
  assert.equal(result.willingness_to_pay_evidence, "demonstrated");
  assert.equal(result.adjusted_willingness_to_pay_score, 85);
  assert.equal(result.auto_create_eligible, true);
});

test("a demonstrated paid pilot can qualify without repeated public posts", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation pilot",
    sourceText: source + " We already paid for a pilot last month.",
    url: "https://example.com/post",
    modelDemandScore: 75,
    modelWillingnessScore: 92
  });
  assert.equal(result.independent_source_count, 1);
  assert.equal(result.willingness_to_pay_evidence, "demonstrated");
  assert.equal(result.auto_create_eligible, true);
});

test("a paid pilot offer is indicated intent, not proof of completed payment", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Paid pilot for order reconciliation",
    sourceText: source,
    url: "https://example.com/offer",
    modelWillingnessScore: 90
  });
  assert.equal(result.willingness_to_pay_evidence, "indicated");
  assert.equal(result.adjusted_willingness_to_pay_score, 55);
});

test("rejects malformed URLs as corroborating sources", () => {
  const result = assessAgentFactoryDemandEvidence({ title: "Order reconciliation", sourceText: source, url: "javascript:alert(1)", priorEvidence: prior });
  assert.equal(result.independent_source_count, 2);
});

test("extracts only safe display fields from persisted evidence assessment", () => {
  const summary = "Old note\\nDemand evidence assessment: " + JSON.stringify({
    independent_source_count: 3,
    corroborating_sources: [{ source: "community.example", id: "source-1", url: "https://community.example/topic/1?token=private#reply", observed_at: "2026-12-20 10:00:00" }, { source: "unsafe.example", id: "source-2", url: "javascript:alert(1)", observed_at: "2026-12-19" }],
    confidence: "high",
    willingness_to_pay_evidence: "indicated",
    auto_create_eligible: true,
    unexpected_secret: "must not be exposed"
  });
  assert.deepEqual(extractAgentFactoryDemandEvidenceAssessment(summary), {
    independent_source_count: 3,
    confidence: "high",
    willingness_to_pay_evidence: "indicated",
    corroborated: false,
    auto_create_eligible: true,
    corroborating_sources: [{
      source: "community.example",
      opportunity_id: "source-1",
      url: "https://community.example/topic/1",
      observed_at: "2026-12-20 10:00:00"
    }]
  });
});

test("returns no display assessment for truncated or malformed metadata", () => {
  assert.equal(extractAgentFactoryDemandEvidenceAssessment("Demand evidence assessment: {truncated"), null);
  assert.equal(extractAgentFactoryDemandEvidenceAssessment("No assessment stored"), null);
});
