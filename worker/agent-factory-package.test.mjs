import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPackage } from "./agent-factory-package.js";

const agent = (overrides = {}) => ({ id: "a-1", name: "Support Report Agent", slug: "support-report-agent", category: "Operations", description: "Prepare weekly support reports.", target_customer: "Small support teams", status: "ready_for_review", workflow_json: JSON.stringify({ product_summary: "A weekly reporting assistant.", workflow_steps: [{ step: "Collect", input: "Metrics", action: "Validate metrics", output: "Validated metrics" }], required_inputs: ["Week", "Metrics"], allowed_tools: [{ name: "calculator", purpose: "Add totals", permission: "local_only" }, { name: "send_email", purpose: "Send reports", permission: "write" }], forbidden_actions: ["Never send reports"], human_approval_points: ["Owner approves sharing"], acceptance_tests: [{ test: "Reject missing week", expected: "Ask for week" }], limitations: ["No live platform integration"], runtime_tests: [{ tool: "calculator", expression: "2 + 2", expected_value: 4 }] }), ...overrides });

test("builds a portable specification package with only supported tools", () => {
  const pkg = buildAgentPackage(agent());
  assert.equal(pkg.format, "openai-agent-factory-package");
  assert.equal(pkg.files["agent.json"].specification.allowed_tools.length, 1);
  assert.equal(pkg.files["agent.json"].specification.allowed_tools[0].name, "calculator");
  assert.match(pkg.files["README.md"], /not a standalone executable agent/i);
  assert.equal(pkg.files["agent.json"].specification.runtime_tests[0].expected_value, 4);
});

test("refuses packages for agents that have not passed specification review", () => {
  assert.throws(() => buildAgentPackage(agent({ status: "queued" })), /passed the specification review/);
});

test("refuses malformed or missing specifications", () => {
  assert.throws(() => buildAgentPackage(agent({ workflow_json: "not-json" })), /missing or invalid/);
});
