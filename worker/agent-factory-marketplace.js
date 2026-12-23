import { resolvePublishedAgentDemo } from "./agent-factory-public-demo.js";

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
    demo_endpoint: "/api/agent-marketplace/" + encodeURIComponent(String(listing.slug || "")) + "/versions/" + encodeURIComponent(resolved.version) + "/demo"
  };
}
