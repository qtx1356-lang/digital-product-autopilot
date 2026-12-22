import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPackage, buildAgentPackageZip } from "./agent-factory-package.js";

const agent = (overrides = {}) => ({ id: "a-1", name: "Support Report Agent", slug: "support-report-agent", category: "Operations", description: "Prepare weekly support reports.", target_customer: "Small support teams", status: "ready_for_review", workflow_json: JSON.stringify({ product_summary: "A weekly reporting assistant.", workflow_steps: [{ step: "Collect", input: "Metrics", action: "Validate metrics", output: "Validated metrics" }], required_inputs: ["Week", "Metrics"], allowed_tools: [{ name: "calculator", purpose: "Add totals", permission: "local_only" }, { name: "send_email", purpose: "Send reports", permission: "write" }], forbidden_actions: ["Never send reports"], human_approval_points: ["Owner approves sharing"], acceptance_tests: [{ test: "Reject missing week", expected: "Ask for week" }], limitations: ["No live platform integration"], runtime_tests: [{ tool: "calculator", expression: "2 + 2", expected_value: 4 }] }), ...overrides });

test("builds a portable specification package with only supported tools", () => {
  const pkg = buildAgentPackage(agent());
  assert.equal(pkg.format, "openai-agent-factory-package");
  assert.equal(pkg.schema_version, 2);
  assert.match(pkg.files["runtime.js"], /export function createAgentRuntime/);
  assert.match(pkg.files["README.md"], /host application must supply/i);
  assert.equal(pkg.files["agent.json"].specification.allowed_tools.length, 1);
  assert.equal(pkg.files["agent.json"].specification.allowed_tools[0].name, "calculator");
  assert.match(pkg.files["README.md"], /not a self-hosting service/i);
  assert.equal(pkg.files["agent.json"].specification.runtime_tests[0].expected_value, 4);
});

test("refuses packages for agents that have not passed specification review", () => {
  assert.throws(() => buildAgentPackage(agent({ status: "queued" })), /passed the specification review/);
});

test("refuses malformed or missing specifications", () => {
  assert.throws(() => buildAgentPackage(agent({ workflow_json: "not-json" })), /missing or invalid/);
});

test("exports a runnable trusted runtime module without bundling credentials or model code", async () => {
  const pkg = buildAgentPackage(agent());
  const source = pkg.files["runtime.js"];
  assert.doesNotMatch(source, /process\.env|api[_-]?key|fetch\(/i);
  const encoded = Buffer.from(source).toString("base64");
  const runtimeModule = await import("data:text/javascript;base64," + encoded);
  let calls = 0;
  const runtime = runtimeModule.createAgentRuntime(pkg.files["agent.json"], {
    generate: async () => ++calls === 1
      ? JSON.stringify({ tool_calls:[{ name:"calculator", args:{ expression:"6 * 7" } }] })
      : "The total is 42."
  });
  const result = await runtime.run("Calculate 6 times 7");
  assert.equal(result.toolResults[0].result.value,42);
  assert.equal(result.output,"The total is 42.");
});


test("builds a valid bounded ZIP containing the reviewed agent package files", () => {
  const pkg = buildAgentPackage(agent());
  const archive = buildAgentPackageZip(pkg);
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(archive.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(archive.length - 12, true), 3);
  const contents = new TextDecoder().decode(archive);
  assert.match(contents, /agent\.json/);
  assert.match(contents, /runtime\.js/);
  assert.match(contents, /README\.md/);
});

test("rejects invalid and oversized ZIP package data", () => {
  assert.throws(() => buildAgentPackageZip(null), /valid Agent Factory package/);
  assert.throws(() => buildAgentPackageZip({
    format:"openai-agent-factory-package",
    files:{"agent.json":{},"runtime.js":"x".repeat(200001),"README.md":"readme"}
  }), /size limit/);
});
