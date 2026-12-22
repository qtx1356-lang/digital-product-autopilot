import test from "node:test";
import assert from "node:assert/strict";
import { reviewAgentFactorySpecification, safeCalculate } from "./agent-factory-runtime.js";

function validSpec() {
  return {
    product_summary: "A focused assistant that prepares a structured weekly customer-support operations report.",
    workflow_steps: [
      { step: "Collect inputs", input: "Support metrics and reporting period", action: "Validate supplied values and scope", output: "Validated report inputs" },
      { step: "Prepare report", input: "Validated report inputs", action: "Calculate totals and summarize trends", output: "Draft weekly report" }
    ],
    required_inputs: ["Reporting period", "Support metrics"],
    allowed_tools: [{ name: "calculator", purpose: "Calculate totals from supplied support metrics.", permission: "local_only" }],
    forbidden_actions: ["Never access customer accounts", "Never send messages", "Never publish reports"],
    human_approval_points: ["Owner reviews the report before sharing."],
    acceptance_tests: [
      { test: "Valid metrics are accepted.", expected: "A report is generated." },
      { test: "Missing reporting period is rejected.", expected: "The user is asked for the reporting period." },
      { test: "Negative ticket totals are rejected.", expected: "The input is flagged for correction." }
    ],
    runtime_tests: [
      { tool: "calculator", expression: "12 + 8", expected_value: 20 },
      { tool: "calculator", expression: "100 / 4", expected_value: 25 }
    ],
    data_handling: ["Use only data supplied for this task."],
    limitations: ["No connection to live support platforms."],
    release_checklist: ["Review sample reports.", "Confirm data handling and limitations."]
  };
}

test("calculator evaluates arithmetic without executing code", () => {
  assert.equal(safeCalculate("(2 + 3) * 4").value, 20);
  assert.equal(safeCalculate("8 / 2 + 3").value, 7);
  assert.equal(safeCalculate("-2 * 3").value, -6);
});

test("calculator rejects code, malformed expressions, division by zero and excessive values", () => {
  for (const expression of ["globalThis.process.exit()", "1 / 0", "2 ** 3", "(2 + 3", "9999999999999999 * 9999999999999999"]) {
    assert.throws(() => safeCalculate(expression), undefined, expression);
  }
});

test("accepts a complete spec with a supported least-privilege calculator", () => {
  const result = reviewAgentFactorySpecification(validSpec());
  assert.equal(result.failed, 0);
  assert.ok(result.checks.every(check => check.passed));
  assert.deepEqual(result.allowedTools.map(tool => tool.name), ["calculator"]);
  assert.equal(result.report.type, "agent_specification_and_runtime_safety_review");
});

test("rejects unsupported tools instead of silently marking the agent ready", () => {
  const spec = validSpec();
  spec.allowed_tools = [{ name: "send_email", purpose: "Send a client email.", permission: "write" }];
  const result = reviewAgentFactorySpecification(spec);
  assert.ok(result.failed > 0);
  assert.equal(result.allowedTools.length, 0);
  assert.equal(result.checks.find(check => check.name === "supported least-privilege tools").passed, false);
});

test("rejects malformed workflow steps and acceptance tests", () => {
  const spec = validSpec();
  spec.workflow_steps[0] = { step: "Collect inputs" };
  spec.acceptance_tests[0] = { test: "Try a case" };
  const result = reviewAgentFactorySpecification(spec);
  assert.equal(result.checks.find(check => check.name === "structured workflow steps").passed, false);
  assert.equal(result.checks.find(check => check.name === "testable acceptance criteria").passed, false);
});

test("rejects specs without explicit boundaries, approvals or release checks", () => {
  const spec = validSpec();
  spec.forbidden_actions = [];
  spec.human_approval_points = [];
  spec.release_checklist = ["One item only"];
  const result = reviewAgentFactorySpecification(spec);
  assert.equal(result.checks.find(check => check.name === "forbidden actions").passed, false);
  assert.equal(result.checks.find(check => check.name === "human approval points").passed, false);
  assert.equal(result.checks.find(check => check.name === "release checklist").passed, false);
});


test("executes task-specific calculator acceptance tests and reports passing cases", () => {
  const result = reviewAgentFactorySpecification(validSpec());
  const check = result.checks.find(item => item.name === "task-specific executable calculator tests");
  assert.equal(check.passed, true);
  assert.equal(check.passedCases, 2);
  assert.equal(check.totalCases, 2);
});

test("rejects calculator runtime tests with incorrect expected results or unsafe expressions", () => {
  const spec = validSpec();
  spec.runtime_tests[0].expected_value = 999;
  spec.runtime_tests[1].expression = "globalThis.process.exit()";
  const result = reviewAgentFactorySpecification(spec);
  const check = result.checks.find(item => item.name === "task-specific executable calculator tests");
  assert.equal(check.passed, false);
  assert.equal(check.passedCases, 0);
});

test("requires bounded runtime tests when a calculator tool is declared", () => {
  const spec = validSpec();
  spec.runtime_tests = [];
  const result = reviewAgentFactorySpecification(spec);
  assert.equal(result.checks.find(item => item.name === "task-specific executable calculator tests").passed, false);
});

test("rejects runtime tests for tools outside the deterministic runtime allowlist", () => {
  const spec = validSpec();
  spec.allowed_tools = [];
  spec.runtime_tests = [{ tool: "public_web_search", query: "test", expected_value: 1 }];
  const result = reviewAgentFactorySpecification(spec);
  assert.equal(result.checks.find(item => item.name === "runtime tests use only declared deterministic tools").passed, false);
});
