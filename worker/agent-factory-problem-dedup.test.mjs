import test from "node:test";
import assert from "node:assert/strict";
import { classifyAgentFactoryProblemOverlap } from "./agent-factory-problem-dedup.js";
const candidate = {
  problem: "Retail stores spend hours reconciling orders refunds payments across sales channels",
  audience: "Independent ecommerce retailers",
  workflow: "Collect orders from Shopify and marketplaces, match payments, identify refund exceptions, and prepare a daily reconciliation report."
};
test("flags differently worded opportunities with the same problem and workflow", () => {
  const result = classifyAgentFactoryProblemOverlap(candidate, { opportunities: [{
    id: "existing-1", problem: "Retailers automate order refund payment reconciliation across sales channels",
    audience: "Ecommerce retailers",
    evidence_summary: "Retailers manually match orders payments refunds from sales channels and prepare daily reconciliation reports. Collect orders from marketplaces, match payments, identify refund exceptions, and prepare a daily reconciliation report."
  }] });
  assert.equal(result.match, true);
  assert.equal(result.decision, "duplicate");
  assert.equal(result.matched_id, "existing-1");
});
test("keeps a similar problem separate when the target audience is materially different", () => {
  const result = classifyAgentFactoryProblemOverlap({ ...candidate, audience: "Hospital finance departments" }, { opportunities: [{
    id: "retail", problem: candidate.problem, audience: "Independent ecommerce retailers", evidence_summary: candidate.workflow
  }] });
  assert.equal(result.match, false);
});
test("keeps similar wording separate when the underlying workflow is different", () => {
  const result = classifyAgentFactoryProblemOverlap(candidate, { opportunities: [{
    id: "other", problem: candidate.problem, audience: candidate.audience,
    evidence_summary: "Create marketing email campaigns, segment customers, schedule promotions, and measure email engagement."
  }] });
  assert.equal(result.match, false);
});
test("routes ambiguous overlap to review instead of suppressing it as a duplicate", () => {
  const result = classifyAgentFactoryProblemOverlap(candidate, { opportunities: [{
    id: "possible", problem: "Retailer order matching and payment exception management", audience: "Retail businesses",
    evidence_summary: "Match orders and payments, review transaction exceptions."
  }] });
  if (result.match) assert.equal(result.decision, "review");
  else assert.equal(result.decision, "distinct");
});
test("checks existing agent specifications and safely ignores malformed workflow JSON", () => {
  const result = classifyAgentFactoryProblemOverlap(candidate, { agents: [{
    id: "agent-1", name: "Order reconciliation assistant", category: "Finance operations",
    description: "Helps ecommerce retailers reconcile orders payments refunds and sales channels. Collect orders from Shopify and marketplaces, match payments, identify refund exceptions, and prepare a daily reconciliation report.",
    target_customer: "Independent ecommerce retailers",
    workflow_json: JSON.stringify({ specification: { workflow_steps: [
      { step: "Collect orders", action: "Collect Shopify and marketplace orders" },
      { step: "Match payments", action: "Match payments and flag refund exceptions" },
      { step: "Report", action: "Prepare daily reconciliation report" }
    ] } })
  }] });
  assert.equal(result.match, true);
  assert.equal(result.matched_type, "agent");
  assert.equal(result.matched_id, "agent-1");
  assert.doesNotThrow(() => classifyAgentFactoryProblemOverlap(candidate, { agents: [{ workflow_json: "{bad" }] }));
});
test("does not classify vague or short descriptions as duplicates", () => {
  const result = classifyAgentFactoryProblemOverlap({ problem: "Need better automation", workflow: "Help business" }, { opportunities: [{ id: "x", problem: "Need better automation", evidence_summary: "Help business" }] });
  assert.equal(result.match, false);
  assert.equal(result.reason, "insufficient_candidate_detail");
});
