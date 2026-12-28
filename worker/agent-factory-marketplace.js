import { resolvePublishedAgentDemo } from "./agent-factory-public-demo.js";
import { normalizeAgentFactoryCommercialTerms } from "./agent-factory-commercial-terms.js";

function boundedList(value, limit = 20, length = 300) {
  return Array.isArray(value) ? value.slice(0, limit).map(item => String(item ?? "").trim().slice(0, length)).filter(Boolean) : [];
}

export function resolvePublishedAgentProduct({ listing, version }) {
  const resolved = resolvePublishedAgentDemo({ listing, version });
  const workflow = resolved.workflow || {};
  const steps = Array.isArray(workflow.workflow_steps)
    ? workflow.workflow_steps.slice(0, 20).map(item => ({
        step: String(item?.step || "").slice(0, 180),
        purpose: String(item?.action || item?.output || "").slice(0, 320)
      })).filter(item => item.step)
    : [];
  const tools = Array.isArray(workflow.allowed_tools)
    ? workflow.allowed_tools.slice(0, 10).map(item => ({
        name: String(item?.name || "").slice(0, 80),
        purpose: String(item?.purpose || "").slice(0, 240),
        permission: String(item?.permission || "read_only").slice(0, 40)
      })).filter(item => item.name)
    : [];
  const readinessChecks = {
    productSummaryPresent: Boolean(String(workflow.product_summary || "").trim()),
    workflowStepsPresent: steps.length > 0,
    requiredInputsDisclosed: Array.isArray(workflow.required_inputs),
    limitationsDisclosed: Array.isArray(workflow.limitations) && workflow.limitations.length > 0,
    approvalPointsDisclosed: Array.isArray(workflow.human_approval_points),
    dataHandlingDisclosed: Array.isArray(workflow.data_handling) && workflow.data_handling.length > 0,
    toolPermissionsDisclosed: tools.length === 0 || tools.every(tool => ["read_only", "write_limited", "human_approved"].includes(tool.permission))
  };
  const commercialTerms = normalizeAgentFactoryCommercialTerms(workflow.commercial_terms);
  const oneTimePrice = Number(listing.one_time_price_minor || 0);
  const monthlyPrice = Number(listing.monthly_price_minor || 0);
  readinessChecks.pricingDisclosed = (Number.isSafeInteger(oneTimePrice) && oneTimePrice > 0) || (Number.isSafeInteger(monthlyPrice) && monthlyPrice > 0);
  readinessChecks.licenseTermsDisclosed = Boolean(commercialTerms.license);
  readinessChecks.supportPolicyDisclosed = Boolean(commercialTerms.support);
  readinessChecks.updatePolicyDisclosed = Boolean(commercialTerms.updates);
  readinessChecks.refundPolicyDisclosed = Boolean(commercialTerms.refunds);
  readinessChecks.subscriptionCancellationDisclosed = !(Number.isSafeInteger(monthlyPrice) && monthlyPrice > 0) || Boolean(commercialTerms.cancellation);
  readinessChecks.customerDataPolicyDisclosed = Boolean(commercialTerms.data);
  const readinessItems = Object.values(readinessChecks);
  const buyerReadiness = {
    advisoryOnly: true,
    checks: readinessChecks,
    completedChecks: readinessItems.filter(Boolean).length,
    totalChecks: readinessItems.length,
    status: readinessItems.every(Boolean) ? "details_disclosed" : "some_details_missing"
  };
  return {
    id: String(listing.id),
    slug: String(listing.slug || ""),
    title: String(listing.title || resolved.agent.name).slice(0, 120),
    summary: String(listing.summary || "").slice(0, 1800),
    category: String(resolved.workflow.category || resolved.agent.category || listing.category || "General").slice(0, 80),
    version: resolved.version,
    version_id: resolved.versionId,
    published_at: String(listing.published_at || ""),
    currency: String(listing.currency || "INR").slice(0, 8),
    one_time_price_minor: Number.isSafeInteger(Number(listing.one_time_price_minor)) && Number(listing.one_time_price_minor) > 0 ? Number(listing.one_time_price_minor) : 0,
    monthly_price_minor: Number.isSafeInteger(Number(listing.monthly_price_minor)) && Number(listing.monthly_price_minor) > 0 ? Number(listing.monthly_price_minor) : 0,
    description: resolved.agent.description,
    target_customer: resolved.agent.target_customer,
    product_summary: String(workflow.product_summary || "").slice(0, 1800),
    workflow_steps: steps,
    required_inputs: boundedList(workflow.required_inputs, 20, 240),
    limitations: boundedList(workflow.limitations, 20, 400),
    forbidden_actions: boundedList(workflow.forbidden_actions, 20, 300),
    human_approval_points: boundedList(workflow.human_approval_points, 20, 300),
    data_handling: boundedList(workflow.data_handling, 20, 300),
    allowed_tools: tools,
    buyer_readiness: buyerReadiness,
    commercial_terms: commercialTerms,
    demo_endpoint: "/api/agent-marketplace/" + encodeURIComponent(String(listing.slug || "")) + "/versions/" + encodeURIComponent(resolved.version) + "/demo"
  };
}
