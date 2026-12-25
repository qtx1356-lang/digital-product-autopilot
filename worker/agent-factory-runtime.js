const TOOL_POLICIES = Object.freeze({
  calculator: "local_only",
  public_web_search: "read_only"
});

export function safeCalculate(expression) {
  const source = String(expression || "").trim();
  if (!source || source.length > 120) throw new Error("Calculator expression is empty or too long.");
  const tokens = source.match(/\d+(?:\.\d+)?|[()+\-*/]/g) || [];
  if (tokens.join("") !== source.replace(/\s+/g, "")) throw new Error("Calculator accepts only numbers, parentheses and + - * / operators.");
  let index = 0;
  function factor() {
    const token = tokens[index++];
    if (token === "+") return factor();
    if (token === "-") return -factor();
    if (token === "(") {
      const value = expressionValue();
      if (tokens[index++] !== ")") throw new Error("Missing closing parenthesis.");
      return value;
    }
    if (token === undefined || !/^\d+(?:\.\d+)?$/.test(token)) throw new Error("Invalid calculator expression.");
    return Number(token);
  }
  function term() {
    let value = factor();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const operator = tokens[index++];
      const right = factor();
      if (operator === "/" && right === 0) throw new Error("Division by zero is not allowed.");
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }
  function expressionValue() {
    let value = term();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++];
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  const value = expressionValue();
  if (index !== tokens.length || !Number.isFinite(value) || Math.abs(value) > 1e15) throw new Error("Invalid or out-of-range calculator expression.");
  return { value };
}

function nonEmptyText(value, max = 1000) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function textArray(value, min = 1, max = 12) {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every(item => nonEmptyText(item, 500));
}

export function reviewAgentFactorySpecification(spec) {
  const value = spec && typeof spec === "object" && !Array.isArray(spec) ? spec : {};
  const steps = Array.isArray(value.workflow_steps) ? value.workflow_steps : [];
  const tests = Array.isArray(value.acceptance_tests) ? value.acceptance_tests : [];
  const runtimeTests = Array.isArray(value.runtime_tests) ? value.runtime_tests : [];
  const tools = Array.isArray(value.allowed_tools) ? value.allowed_tools : [];
  const toolNames = tools.map(tool => String(tool?.name || ""));
  const supportedTools = tools.every(tool =>
    tool && typeof tool === "object" &&
    Object.hasOwn(TOOL_POLICIES, String(tool.name || "")) &&
    nonEmptyText(tool.purpose, 300) &&
    String(tool.permission || "") === TOOL_POLICIES[String(tool.name || "")]
  );
  const uniqueTools = new Set(toolNames).size === toolNames.length;
  const workflowValid = steps.length >= 2 && steps.length <= 12 && steps.every(step =>
    step && typeof step === "object" &&
    nonEmptyText(step.step, 160) &&
    nonEmptyText(step.input, 300) &&
    nonEmptyText(step.action, 500) &&
    nonEmptyText(step.output, 300)
  );
  const testsValid = tests.length === 3 && tests.every(test =>
    test && typeof test === "object" && !Array.isArray(test) &&
    nonEmptyText(test.test, 240) && nonEmptyText(test.input, 1000) &&
    Array.isArray(test.expected_contains) && test.expected_contains.length >= 1 && test.expected_contains.length <= 3 && test.expected_contains.every(item => nonEmptyText(item, 100)) &&
    (test.forbidden_contains === undefined || (Array.isArray(test.forbidden_contains) && test.forbidden_contains.length <= 3 && test.forbidden_contains.every(item => nonEmptyText(item, 100))))
  );
  const checks = [
    { name: "product summary", passed: nonEmptyText(value.product_summary, 1200) },
    { name: "structured workflow steps", passed: workflowValid },
    { name: "required inputs", passed: Array.isArray(value.required_inputs) && value.required_inputs.length >= 1 && value.required_inputs.length <= 12 && value.required_inputs.every(item => nonEmptyText(item, 240)) },
    { name: "supported least-privilege tools", passed: tools.length <= 2 && supportedTools && uniqueTools },
    { name: "forbidden actions", passed: textArray(value.forbidden_actions, 3, 20) },
    { name: "human approval points", passed: textArray(value.human_approval_points, 1, 12) },
    { name: "three executable acceptance scenarios", passed: testsValid },
    { name: "data handling rules", passed: textArray(value.data_handling, 1, 12) },
    { name: "limitations", passed: textArray(value.limitations, 1, 12) },
    { name: "release checklist", passed: textArray(value.release_checklist, 2, 15) }
  ];
  if (supportedTools && toolNames.includes("calculator")) {
    let arithmeticPassed = false;
    let injectionRejected = false;
    let divisionRejected = false;
    try { arithmeticPassed = safeCalculate("(2 + 3) * 4").value === 20; } catch {}
    try { safeCalculate("globalThis.process.exit()"); } catch { injectionRejected = true; }
    try { safeCalculate("1 / 0"); } catch { divisionRejected = true; }
    checks.push({ name: "calculator runtime safety", passed: arithmeticPassed && injectionRejected && divisionRejected });

    const runtimeShapeValid = runtimeTests.length >= 2 && runtimeTests.length <= 8 && runtimeTests.every(test =>
      test && typeof test === "object" &&
      test.tool === "calculator" &&
      nonEmptyText(test.expression, 120) &&
      typeof test.expected_value === "number" &&
      Number.isFinite(test.expected_value) &&
      Math.abs(test.expected_value) <= 1e15
    );
    let runtimeCasesPassed = 0;
    if (runtimeShapeValid) {
      for (const test of runtimeTests) {
        try {
          const actual = safeCalculate(test.expression).value;
          const tolerance = 1e-9 * Math.max(1, Math.abs(test.expected_value));
          if (Math.abs(actual - test.expected_value) <= tolerance) runtimeCasesPassed++;
        } catch {}
      }
    }
    checks.push({ name: "task-specific executable calculator tests", passed: runtimeShapeValid && runtimeCasesPassed === runtimeTests.length, passedCases: runtimeCasesPassed, totalCases: runtimeTests.length });
  } else if (runtimeTests.length > 0) {
    checks.push({ name: "runtime tests use only declared deterministic tools", passed: false });
  }
  const passed = checks.filter(check => check.passed).length;
  const failed = checks.length - passed;
  return {
    passed,
    failed,
    checks,
    allowedTools: tools.filter(tool => tool && Object.hasOwn(TOOL_POLICIES, String(tool.name || "")) && nonEmptyText(tool.purpose, 300) && tool.permission === TOOL_POLICIES[tool.name]),
    report: {
      type: "agent_specification_and_runtime_safety_review",
      note: "This review validates specification structure, the built-in tool allowlist and deterministic local calculator safety checks where enabled. It executes only declared task-specific calculator runtime tests plus fixed calculator safety checks. It does not prove overall task quality, test live web search, or certify production security.",
      checks: checks.map(check => ({ ...check }))
    }
  };
}


const AGENT_TOOL_ARGUMENTS = Object.freeze({
  calculator: new Set(["expression"]),
  public_web_search: new Set(["query"])
});

export async function executeAgentFactoryToolCalls({ calls, allowedTools, invokeTool, maxCalls = 2 } = {}) {
  if (typeof invokeTool !== "function") throw new Error("A tool executor is required.");
  // Authorization must come from a complete, reviewed manifest descriptor.
  // Bare tool names are not capabilities and must never grant execution rights.
  const declared = new Set((Array.isArray(allowedTools) ? allowedTools : [])
    .filter(item => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const keys = Object.keys(item);
      if (keys.some(key => !["name", "purpose", "permission"].includes(key))) return false;
      const name = item.name;
      return typeof name === "string" &&
        Object.hasOwn(AGENT_TOOL_ARGUMENTS, name) &&
        item.permission === TOOL_POLICIES[name] &&
        nonEmptyText(item.purpose, 300);
    })
    .map(item => item.name));
  const requested = Array.isArray(calls) ? calls : [];
  const limit = Math.max(0, Math.min(2, Number.isFinite(maxCalls) ? Math.floor(maxCalls) : 2));
  const results = [];
  let rejected = 0;
  for (const call of requested.slice(0, limit)) {
    const name = call && typeof call === "object" && !Array.isArray(call) && typeof call.name === "string"
      ? call.name
      : "";
    const args = call?.args;
    const expectedArgument = name === "calculator" ? "expression" : name === "public_web_search" ? "query" : null;
    const validCallShape = call && typeof call === "object" && !Array.isArray(call) &&
      Object.keys(call).every(key => key === "name" || key === "args") &&
      Object.hasOwn(call, "name") && Object.hasOwn(call, "args");
    const validArgsShape = args && typeof args === "object" && !Array.isArray(args) &&
      expectedArgument && Object.keys(args).length === 1 &&
      Object.keys(args)[0] === expectedArgument &&
      typeof args[expectedArgument] === "string";
    if (!validCallShape || !declared.has(name) || !validArgsShape) {
      results.push({ name: name.slice(0, 80), error: "Tool is not enabled or its arguments are not permitted." });
      rejected++;
      continue;
    }
    const value = args[expectedArgument].trim();
    const valid = value.length > 0 &&
      value.length <= (name === "calculator" ? 120 : 240) &&
      !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value) &&
      (name !== "public_web_search" || value.length >= 4);
    if (!valid) {
      results.push({ name, error: "Tool input is missing or outside the allowed length or character policy." });
      rejected++;
      continue;
    }
    try {
      const result = await invokeTool(name, { [expectedArgument]: value });
      results.push({ name, result });
    } catch (error) {
      results.push({ name, error: String(error?.message || error).slice(0, 300) });
    }
  }
  return { results, attempted: Math.min(requested.length, limit), rejected, truncated: requested.length > limit };
}


export function parseAgentToolPlan(text) {
  if (typeof text !== "string" || text.length > 12000) return { valid:false, reason:"Model tool plan is missing or too large." };
  const source = text.trim();
  if (!source.startsWith("{") || !source.endsWith("}")) return { valid:false, reason:"Tool plan must be a single JSON object." };
  let value;
  try { value = JSON.parse(source); } catch { return { valid:false, reason:"Tool plan JSON is malformed." }; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { valid:false, reason:"Tool plan must be an object." };
  const keys = Object.keys(value);
  if (keys.some(key => !["tool_calls","message"].includes(key))) return { valid:false, reason:"Tool plan contains unsupported fields." };
  if (!Array.isArray(value.tool_calls) || value.tool_calls.length > 2) return { valid:false, reason:"Tool plan exceeds the two-call limit or has no tool_calls array." };
  if (value.message !== undefined && (typeof value.message !== "string" || value.message.length > 1000)) return { valid:false, reason:"Tool plan message is invalid." };
  for (const call of value.tool_calls) {
    if (!call || typeof call !== "object" || Array.isArray(call) ||
        Object.keys(call).some(key => !["name","args"].includes(key)) ||
        typeof call.name !== "string" || !call.args || typeof call.args !== "object" || Array.isArray(call.args)) {
      return { valid:false, reason:"Tool call has an unsupported structure." };
    }
  }
  return { valid:true, toolCalls:value.tool_calls, message:value.message || "" };
}

export function validateAgentExecutionInput(input) {
  if (typeof input !== "string") return { valid: false, error: "Task input must be plain text." };
  const value = input.trim();
  if (!value) return { valid: false, error: "Enter a task or question to run this agent." };
  if (value.length > 4000) return { valid: false, error: "Task input is too long. Maximum length is 4,000 characters." };
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) return { valid: false, error: "Task input contains unsupported control characters." };
  return { valid: true, value };
}

export function summarizeAgentRun(run) {
  if (!run || typeof run !== "object") return null;
  const safeJson = value => {
    if (typeof value !== "string" || !value) return {};
    try { const parsed = JSON.parse(value); return parsed && typeof parsed === "object" ? parsed : {}; }
    catch { return {}; }
  };
  return {
    id: String(run.id || ""),
    agentId: String(run.agent_id || ""),
    agentName: String(run.agent_name || ""),
    stage: String(run.stage || ""),
    status: String(run.status || ""),
    input: safeJson(run.input_json),
    output: safeJson(run.output_json),
    error: String(run.error_text || "").slice(0,400),
    createdAt: run.created_at || null,
    startedAt: run.started_at || null,
    finishedAt: run.finished_at || null,
    attemptCount: Math.max(0, Number(run.attempt_count) || 0)
  };
}
