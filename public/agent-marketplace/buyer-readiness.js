const CHECKS = [
  ["productSummaryPresent", "Product summary"],
  ["workflowStepsPresent", "Workflow steps"],
  ["requiredInputsDisclosed", "Required inputs"],
  ["limitationsDisclosed", "Limitations"],
  ["approvalPointsDisclosed", "Human approval points"],
  ["dataHandlingDisclosed", "Data handling"],
  ["toolPermissionsDisclosed", "Tool permission levels"],
  ["pricingDisclosed", "Price and billing model"],
  ["licenseTermsDisclosed", "License and permitted use"],
  ["supportPolicyDisclosed", "Customer support policy"],
  ["updatePolicyDisclosed", "Updates and maintenance policy"],
  ["refundPolicyDisclosed", "Refund policy"],
  ["subscriptionCancellationDisclosed", "Subscription cancellation terms"],
  ["customerDataPolicyDisclosed", "Customer data, retention and deletion"]
];

export function buildBuyerReadinessViewModel(readiness) {
  if (!readiness || typeof readiness !== "object" || readiness.advisoryOnly !== true ||
      !readiness.checks || typeof readiness.checks !== "object") return null;
  const items = CHECKS.map(([key, label]) => ({
    key,
    label,
    complete: readiness.checks[key] === true
  }));
  const completed = items.filter(item => item.complete).length;
  return {
    items,
    completed,
    total: CHECKS.length,
    status: completed === CHECKS.length ? "details_disclosed" : "some_details_missing",
    scoreLabel: `${completed}/${CHECKS.length} disclosures present`
  };
}
