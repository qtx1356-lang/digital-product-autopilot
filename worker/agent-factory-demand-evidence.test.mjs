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
  assert.ok(result.corroborating_sources.every(item => item.id && item.observed_at));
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
  const extracted = extractAgentFactoryDemandEvidenceAssessment(summary);
  assert.equal(extracted.independent_source_count, 3);
  assert.equal(extracted.confidence, "high");
  assert.equal(extracted.willingness_to_pay_evidence, "indicated");
  assert.equal(extracted.corroborated, false);
  assert.equal(extracted.auto_create_eligible, true);
  assert.deepEqual(extracted.corroborating_sources, [{
    source: "community.example",
    opportunity_id: "source-1",
    url: "https://community.example/topic/1",
    observed_at: "2026-12-20 10:00:00"
  }]);
  assert.deepEqual(extracted.source_claims, []);
  assert.deepEqual(extracted.claim_evidence_counts, {});
  assert.equal(extracted.counter_signals_present, false);
});

test("returns no display assessment for truncated or malformed metadata", () => {
  assert.equal(extractAgentFactoryDemandEvidenceAssessment("Demand evidence assessment: {truncated"), null);
  assert.equal(extractAgentFactoryDemandEvidenceAssessment("No assessment stored"), null);
});


test("labels firsthand problem reports, workarounds and quantified costs per source", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation problem",
    sourceText: "I spend 4 hours each week manually reconciling orders in Excel. We lose 12 orders every month because the process is slow.",
    url: "https://community.example/topic/1"
  });
  const claims = result.source_claims[0].claims;
  assert.ok(claims.firsthand_problem_report?.length);
  assert.ok(claims.existing_workaround?.length);
  assert.ok(claims.quantified_cost?.length);
  assert.equal(result.claim_evidence_counts.firsthand_problem_report, 2);
  assert.equal(result.claim_evidence_counts.existing_workaround, 1);
  assert.equal(result.claim_evidence_counts.quantified_cost, 2);
});

test("hypothetical enthusiasm is recorded separately and never becomes buying evidence", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order automation idea",
    sourceText: "I would buy a tool that makes order reconciliation easier. It sounds useful.",
    url: "https://community.example/topic/2",
    modelWillingnessScore: 95
  });
  assert.ok(result.source_claims[0].claims.hypothetical_interest?.length);
  assert.equal(result.willingness_to_pay_evidence, "unknown");
  assert.equal(result.adjusted_willingness_to_pay_score, 20);
  assert.equal(result.auto_create_eligible, false);
});

test("preserves counter-signals alongside positive problem and workaround evidence", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation",
    sourceText: "I spend 3 hours each week manually reconciling orders in a spreadsheet. We no longer need a paid tool because a free alternative already solves this.",
    url: "https://community.example/topic/3"
  });
  const claims = result.source_claims[0].claims;
  assert.ok(claims.firsthand_problem_report?.length);
  assert.ok(claims.existing_workaround?.length);
  assert.ok(result.claim_evidence_counts.quantified_cost >= 1);
  assert.ok(claims.counter_signal?.length);
  assert.equal(result.counter_signals_present, true);
  assert.ok(result.claim_evidence_counts.counter_signal >= 1);
});

test("keeps claim snippets bounded and treats source markup as inert text", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation",
    sourceText: "I spend <script>3</script> hours manually reconciling orders and the process fails." ,
    url: "https://community.example/topic/4"
  });
  const snippet = result.source_claims[0].claims.firsthand_problem_report[0];
  assert.ok(snippet.length <= 180);
  assert.ok(snippet.includes("<script>"));
});

test("extractor allowlists claim categories and bounds untrusted source metadata", () => {
  const summary = "Demand evidence assessment: " + JSON.stringify({
    independent_source_count: 1,
    confidence: "low",
    willingness_to_pay_evidence: "unknown",
    source_claims: [{
      source: "community.example",
      url: "https://community.example/topic/1?token=secret",
      observed_at: "2026-12-25",
      claims: {
        firsthand_problem_report: ["I spend 3 hours manually reconciling orders."],
        made_up_category: ["secret"],
        counter_signal: ["A free alternative already solved this."]
      },
      private_token: "never expose"
    }],
    claim_evidence_counts: { firsthand_problem_report: 1, counter_signal: 1, made_up_category: 99 },
    counter_signals_present: true
  });
  const extracted = extractAgentFactoryDemandEvidenceAssessment(summary);
  assert.deepEqual(extracted.source_claims, [{
    source: "community.example",
    claims: {
      firsthand_problem_report: ["I spend 3 hours manually reconciling orders."],
      counter_signal: ["A free alternative already solved this."]
    }
  }]);
  assert.deepEqual(extracted.claim_evidence_counts, { firsthand_problem_report: 1, counter_signal: 1 });
  assert.equal(extracted.counter_signals_present, true);
});


test("counter-signals temper confidence without changing the existing creation gate", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation pilot",
    sourceText: source + " We already paid for a pilot last month. We no longer need this because a free alternative solved the problem.",
    url: "https://example.com/current",
    priorEvidence: prior,
    modelDemandScore: 75,
    modelWillingnessScore: 92
  });
  assert.equal(result.counter_signals_present, true);
  assert.equal(result.evidence_balance, "mixed");
  assert.equal(result.confidence, "moderate");
  assert.equal(result.auto_create_eligible, true);
});


test("does not count cross-domain copied text as independent corroboration", () => {
  const copied = "A small retailer manually reconciles orders from three sales channels every morning. The process takes hours and causes missed refunds.";
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation for retailers",
    sourceText: copied,
    url: "https://original.example/post",
    priorEvidence: [{
      id: "syndicated-1",
      problem: "A small retailer manually reconciles orders from three sales channels every morning.",
      evidence_summary: "The process takes hours and causes missed refunds.",
      evidence_url: "https://syndicated.example/copied-post",
      created_at: new Date().toISOString()
    }]
  });
  assert.equal(result.independent_source_count, 1);
  assert.equal(result.corroborated, false);
  assert.equal(result.duplicate_sources.length, 1);
  assert.equal(result.duplicate_sources[0].source, "syndicated.example");
});

test("keeps distinct firsthand reports independent even when they describe the same problem", () => {
  const result = assessAgentFactoryDemandEvidence({
    title: "Order reconciliation",
    sourceText: "I manually reconcile orders every morning and spend three hours fixing refund mistakes for my store.",
    url: "https://retailer-one.example/post",
    priorEvidence: [{
      id: "different-experience",
      problem: "Our team spends several hours each week matching customer payments to orders and correcting refund errors.",
      evidence_summary: "We built a spreadsheet to track orders from multiple sales channels.",
      evidence_url: "https://retailer-two.example/topic",
      created_at: new Date().toISOString()
    }]
  });
  assert.equal(result.independent_source_count, 2);
  assert.equal(result.duplicate_sources.length, 0);
});

test("extractor exposes only bounded safe duplicate-source metadata", () => {
  const summary = "Demand evidence assessment: " + JSON.stringify({
    independent_source_count: 1,
    confidence: "low",
    willingness_to_pay_evidence: "unknown",
    duplicate_sources: [
      { source: "mirror.example", id: "copy-1", url: "https://mirror.example/post?secret=x", observed_at: "2026-12-25", similarity: 0.91, token: "hidden" },
      { source: "unsafe.example", url: "javascript:alert(1)", similarity: 0.99 }
    ]
  });
  const extracted = extractAgentFactoryDemandEvidenceAssessment(summary);
  assert.deepEqual(extracted.duplicate_sources, [{
    source: "mirror.example",
    opportunity_id: "copy-1",
    url: "https://mirror.example/post",
    observed_at: "2026-12-25",
    similarity: 0.91
  }]);
});
