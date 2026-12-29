import test from "node:test";
import assert from "node:assert/strict";
import { buildBuyerReadinessViewModel } from "./buyer-readiness.js";

test("builds a complete seven-item disclosure checklist from known boolean checks", () => {
  const result = buildBuyerReadinessViewModel({
    advisoryOnly: true,
    checks: {
      productSummaryPresent: true, workflowStepsPresent: true,
      requiredInputsDisclosed: true, limitationsDisclosed: true,
      approvalPointsDisclosed: true, dataHandlingDisclosed: true,
      toolPermissionsDisclosed: true, pricingDisclosed: true, licenseTermsDisclosed: true,
      supportPolicyDisclosed: true, updatePolicyDisclosed: true,
      subscriptionCancellationDisclosed: true, customerDataPolicyDisclosed: true, unrecognizedFutureCheck: false
    }
  });
  assert.equal(result.completed, 13);
  assert.equal(result.total, 13);
  assert.equal(result.status, "details_disclosed");
  assert.equal(result.scoreLabel, "13/13 disclosures present");
  assert.equal(result.items.length, 13);
});

test("marks missing or false disclosures without treating unknown values as complete", () => {
  const result = buildBuyerReadinessViewModel({
    advisoryOnly: true,
    checks: { productSummaryPresent: true, workflowStepsPresent: "yes" }
  });
  assert.equal(result.completed, 1);
  assert.equal(result.status, "some_details_missing");
  assert.equal(result.items[1].complete, false);
  assert.equal(result.items[6].complete, false);
});

test("does not display an absent or non-advisory payload", () => {
  assert.equal(buildBuyerReadinessViewModel(null), null);
  assert.equal(buildBuyerReadinessViewModel({ advisoryOnly: false, checks: {} }), null);
  assert.equal(buildBuyerReadinessViewModel({ advisoryOnly: true }), null);
});
