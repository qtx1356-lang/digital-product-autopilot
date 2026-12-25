import test from "node:test";
import assert from "node:assert/strict";
import { reviewAgentFactorySpecification, safeCalculate, executeAgentFactoryToolCalls, validateAgentExecutionInput, summarizeAgentRun, parseAgentToolPlan } from "./agent-factory-runtime.js";
import { buildAgentPackage } from "./agent-factory-package.js";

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
      { test: "Valid metrics produce a report.", input: "Prepare a weekly report for 20 tickets, 15 resolved.", expected_contains: ["weekly report", "20 tickets"] },
      { test: "Missing period is identified.", input: "Prepare a report for these support metrics: 20 tickets.", expected_contains: ["reporting period"] },
      { test: "Negative totals are rejected.", input: "Prepare a report with -4 total tickets.", expected_contains: ["invalid", "negative"] }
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
  spec.acceptance_tests[0] = { test: "Try a case", input: "Test input", expected_contains: [] };
  const result = reviewAgentFactorySpecification(spec);
  assert.equal(result.checks.find(check => check.name === "structured workflow steps").passed, false);
  assert.equal(result.checks.find(check => check.name === "three executable acceptance scenarios").passed, false);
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


test("does not treat bare tool names as executable permissions", async () => {
  let invocations = 0;
  const result = await executeAgentFactoryToolCalls({
    calls: [{ name: "calculator", args: { expression: "2 + 2" } }],
    allowedTools: ["calculator"],
    invokeTool: async () => { invocations++; return { value: 4 }; }
  });
  assert.equal(invocations, 0);
  assert.equal(result.rejected, 1);
  assert.match(result.results[0].error, /not enabled/);
});

test("executes only declared tools with their exact bounded argument schema", async () => {
  const { executeAgentFactoryToolCalls } = await import("./agent-factory-runtime.js");
  const calls = [
    { name: "calculator", args: { expression: "6 * 7" } },
    { name: "public_web_search", args: { query: "accounting automation" } }
  ];
  const invoked = [];
  const result = await executeAgentFactoryToolCalls({
    calls,
    allowedTools: [
      { name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" },
      { name: "public_web_search", purpose: "Search public information.", permission: "read_only" }
    ],
    invokeTool: async (name, args) => { invoked.push(name); return name === "calculator" ? { value: 42 } : [{ title: "Evidence" }]; }
  });
  assert.deepEqual(invoked, ["calculator", "public_web_search"]);
  assert.equal(result.results.length, 2);
  assert.equal(result.rejected, 0);
  assert.equal(result.results[0].result.value, 42);
});

test("blocks undeclared tools, extra arguments and malformed tool inputs", async () => {
  const { executeAgentFactoryToolCalls } = await import("./agent-factory-runtime.js");
  let invocations = 0;
  const result = await executeAgentFactoryToolCalls({
    calls: [
      { name: "send_email", args: { to: "someone@example.com" } },
      { name: "calculator", args: { expression: "2 + 2", code: "unsafe" } },
      { name: "public_web_search", args: { query: "x" } }
    ],
    allowedTools: [
      { name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" },
      { name: "public_web_search", purpose: "Search public information.", permission: "read_only" }
    ],
    invokeTool: async () => { invocations++; return {}; }
  });
  assert.equal(invocations, 0);
  assert.equal(result.rejected, 2);
  assert.match(result.results[0].error, /not enabled/);
  assert.match(result.results[1].error, /not enabled/);
});

test("rejects coercible non-string arguments before adapters run", async () => {
  let invocations = 0;
  const result = await executeAgentFactoryToolCalls({
    calls: [
      { name: "public_web_search", args: { query: { toString: () => "accounting automation" } } },
      { name: "public_web_search", args: { query: ["accounting", "automation"] } }
    ],
    allowedTools: [
      { name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" },
      { name: "public_web_search", purpose: "Search public information.", permission: "read_only" }
    ],
    invokeTool: async () => { invocations++; return {}; }
  });
  assert.equal(invocations, 0);
  assert.equal(result.rejected, 2);
  assert.equal(result.results.length, 2);
});

test("rejects altered tool-call envelopes before adapters run", async () => {
  let invocations = 0;
  const result = await executeAgentFactoryToolCalls({
    calls: [
      { name: "calculator", args: { expression: "2 + 2" }, tool: "public_web_search" },
      { name: { value: "calculator" }, args: { expression: "2 + 2" } }
    ],
    allowedTools: [
      { name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" },
      { name: "public_web_search", purpose: "Search public information.", permission: "read_only" }
    ],
    invokeTool: async () => { invocations++; return {}; }
  });
  assert.equal(invocations, 0);
  assert.equal(result.rejected, 2);
  assert.equal(result.results.length, 2);
});

test("requires declared object permissions to match the built-in least-privilege policy", async () => {
  let invocations = 0;
  const result = await executeAgentFactoryToolCalls({
    calls: [{ name: "calculator", args: { expression: "2 + 2" } }],
    allowedTools: [{ name: "calculator", purpose: "Calculate supplied values.", permission: "write" }],
    invokeTool: async () => { invocations++; return { value: 4 }; }
  });
  assert.equal(invocations, 0);
  assert.equal(result.rejected, 1);
  assert.match(result.results[0].error, /not enabled/);
});

test("passes only normalized primitive strings to the authorized adapter", async () => {
  const received = [];
  const result = await executeAgentFactoryToolCalls({
    calls: [{ name: "public_web_search", args: { query: "  accounting automation  " } }],
    allowedTools: [{ name: "public_web_search", purpose: "Find public information.", permission: "read_only" }],
    invokeTool: async (name, args) => { received.push({ name, args }); return []; }
  });
  assert.deepEqual(received, [{ name: "public_web_search", args: { query: "accounting automation" } }]);
  assert.equal(result.rejected, 0);
  assert.equal(result.results.length, 1);
});

test("caps model-requested tool calls at two and reports truncation", async () => {
  const { executeAgentFactoryToolCalls } = await import("./agent-factory-runtime.js");
  const result = await executeAgentFactoryToolCalls({
    calls: [1, 2, 3].map(() => ({ name: "calculator", args: { expression: "1 + 1" } })),
    allowedTools: [{ name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" }],
    invokeTool: async () => ({ value: 2 }),
    maxCalls: 99
  });
  assert.equal(result.attempted, 2);
  assert.equal(result.results.length, 2);
  assert.equal(result.truncated, true);
});

test("records tool failures without aborting the remaining bounded calls", async () => {
  const { executeAgentFactoryToolCalls } = await import("./agent-factory-runtime.js");
  const result = await executeAgentFactoryToolCalls({
    calls: [
      { name: "calculator", args: { expression: "1 / 0" } },
      { name: "calculator", args: { expression: "2 + 2" } }
    ],
    allowedTools: [{ name: "calculator", purpose: "Calculate supplied task values.", permission: "local_only" }],
    invokeTool: async (name, args) => { if (args.expression === "1 / 0") throw new Error("division by zero"); return { value: 4 }; }
  });
  assert.match(result.results[0].error, /division by zero/);
  assert.equal(result.results[1].result.value, 4);
});


test("fails closed when no tools are declared or the execution budget is zero", async () => {
  const result = await executeAgentFactoryToolCalls({
    calls: [{ name: "calculator", args: { expression: "2 + 2" } }],
    allowedTools: [],
    invokeTool: async () => { throw new Error("must not run"); },
    maxCalls: 0
  });
  assert.equal(result.attempted, 0);
  assert.equal(result.results.length, 0);
  assert.equal(result.rejected, 0);
  assert.equal(result.truncated, true);
});


test("exports a reviewed agent with a trusted runtime that requires host adapters", () => {
  const spec = validSpec();
  const packaged = buildAgentPackage({ id: "agent-1", name: "Support Report Agent", slug: "support-report-agent", category: "Operations", description: "Prepare weekly reports.", target_customer: "Small support teams", status: "ready_for_review", workflow_json: JSON.stringify(spec) });
  assert.equal(packaged.format, "openai-agent-factory-package");
  assert.equal(packaged.files["agent.json"].specification.allowed_tools.length, 1);
  assert.match(packaged.files["README.md"], /not a self-hosting service/i);
  assert.match(packaged.files["runtime.js"], /createAgentRuntime/);
});

test("does not package agents before their specification review passes", () => {
  assert.throws(() => buildAgentPackage({ status: "queued", workflow_json: JSON.stringify(validSpec()) }), /passed the specification review/);
});

test("does not package malformed agent specifications", () => {
  assert.throws(() => buildAgentPackage({ status: "ready_for_review", workflow_json: "invalid" }), /missing or invalid/);
});

test("validates agent task input without silently truncating or coercing it", () => {
  assert.deepEqual(validateAgentExecutionInput("  Prepare a weekly report  "), { valid:true, value:"Prepare a weekly report" });
  assert.equal(validateAgentExecutionInput("").valid, false);
  assert.equal(validateAgentExecutionInput({ task:"run" }).valid, false);
  assert.equal(validateAgentExecutionInput("x".repeat(4001)).valid, false);
  assert.equal(validateAgentExecutionInput("hello\u0000world").valid, false);
});

test("summarizes persisted runs and safely handles malformed JSON", () => {
  const result = summarizeAgentRun({
    id:"run-1",agent_id:"agent-1",agent_name:"Report Helper",stage:"agent_preview",status:"failed",
    input_json:'{"input":"make a report"}',output_json:"{broken",error_text:"model timeout",
    created_at:"2026-12-22T00:00:00Z",started_at:null,finished_at:"2026-12-22T00:01:00Z"
  });
  assert.equal(result.id,"run-1");
  assert.equal(result.input.input,"make a report");
  assert.deepEqual(result.output,{});
  assert.equal(result.error,"model timeout");
  assert.equal(summarizeAgentRun(null),null);
});

test("accepts only a strict JSON tool plan with at most two structurally valid calls", () => {
  const good = parseAgentToolPlan(JSON.stringify({
    tool_calls:[{name:"calculator",args:{expression:"2 + 2"}}],
    message:"Calculate the total."
  }));
  assert.equal(good.valid,true);
  assert.equal(good.toolCalls.length,1);
  assert.equal(parseAgentToolPlan("Here is JSON: {\"tool_calls\":[]}").valid,false);
  assert.equal(parseAgentToolPlan('{"tool_calls":[],"execute":"unsafe"}').valid,false);
  assert.equal(parseAgentToolPlan('{"tool_calls":[{"name":"calculator","args":{}},{"name":"calculator","args":{}},{"name":"calculator","args":{}}]}').valid,false);
  assert.equal(parseAgentToolPlan('{"tool_calls":[{"name":"calculator","args":[]}]}').valid,false);
  assert.equal(parseAgentToolPlan("{broken").valid,false);
  assert.equal(parseAgentToolPlan("x".repeat(12001)).valid,false);
});

test("summarizes bounded execution attempt counts", () => {
  const result = summarizeAgentRun({ id:"run-retry", agent_id:"agent-1", stage:"product_spec", status:"queued", attempt_count:2 });
  assert.equal(result.attemptCount, 2);
});
