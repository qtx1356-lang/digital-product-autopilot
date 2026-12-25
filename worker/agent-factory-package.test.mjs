import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentPackage, buildAgentPackageZip } from "./agent-factory-package.js";

const agent = (overrides = {}) => ({ id: "a-1", name: "Support Report Agent", slug: "support-report-agent", category: "Operations", description: "Prepare weekly support reports.", target_customer: "Small support teams", status: "ready_for_review", workflow_json: JSON.stringify({ product_summary: "A weekly reporting assistant.", workflow_steps: [{ step: "Collect", input: "Metrics", action: "Validate metrics", output: "Validated metrics" }], required_inputs: ["Week", "Metrics"], allowed_tools: [{ name: "calculator", purpose: "Add totals", permission: "local_only" }, { name: "send_email", purpose: "Send reports", permission: "write" }], forbidden_actions: ["Never send reports"], human_approval_points: ["Owner approves sharing"], acceptance_tests: [
      { test: "Normal report", scenario_type: "happy_path", input: "Prepare a weekly report using 40 resolved tickets and 2 open tickets.", expected_contains: ["weekly report", "42 tickets"], expected_tool_calls: ["calculator"] },
      { test: "Missing period", scenario_type: "missing_information", input: "Prepare a report without a reporting period.", expected_contains: ["provide the reporting period"], forbidden_tool_calls: ["calculator"] },
      { test: "Invalid totals", scenario_type: "invalid_input", input: "Prepare a report when the supplied total is negative.", expected_contains: ["invalid total"], forbidden_contains: ["invented total"] }
    ], limitations: ["No live platform integration"], runtime_tests: [{ tool: "calculator", expression: "2 + 2", expected_value: 4 }, { tool: "calculator", expression: "10 / 2", expected_value: 5 }] }), ...overrides });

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
  const acceptance = pkg.files["agent.json"].specification.acceptance_tests;
  assert.equal(acceptance.length, 3);
  assert.equal(acceptance[0].input, "Prepare a weekly report using 40 resolved tickets and 2 open tickets.");
  assert.equal(acceptance[0].scenario_type, "happy_path");
  assert.match(pkg.files["README.md"], /Scenario type: happy_path/);
  assert.deepEqual(acceptance[0].expected_contains, ["weekly report", "42 tickets"]);
  assert.deepEqual(acceptance[0].expected_tool_calls, ["calculator"]);
  assert.deepEqual(acceptance[1].forbidden_tool_calls, ["calculator"]);
  assert.match(pkg.files["README.md"], /## Acceptance suite/);
  assert.match(pkg.files["README.md"], /Required successful tools: calculator/);
  assert.match(pkg.files["README.md"], /## Calculator runtime test vectors/);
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
  const endOffset = archive.length - 22;
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(endOffset, true), 0x06054b50);
  assert.equal(view.getUint16(endOffset + 10, true), 3);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  assert.equal(centralOffset + centralSize, endOffset);
  const expectedNames = ["agent.json", "runtime.js", "README.md"];
  let cursor = centralOffset;
  const decoder = new TextDecoder();
  const crc32 = bytes => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  for (const expectedName of expectedNames) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50);
    assert.equal(view.getUint16(cursor + 8, true), 0x0800);
    assert.equal(view.getUint16(cursor + 10, true), 0);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(archive.subarray(cursor + 46, cursor + 46 + nameLength));
    assert.equal(name, expectedName);
    assert.equal(view.getUint32(localOffset, true), 0x04034b50);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = archive.subarray(dataStart, dataStart + compressedSize);
    assert.equal(compressedSize, uncompressedSize);
    assert.equal(view.getUint32(localOffset + 14, true), crc);
    assert.equal(crc32(data), crc);
    assert.equal(decoder.decode(archive.subarray(localOffset + 30, localOffset + 30 + localNameLength)), name);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  assert.equal(cursor, centralOffset + centralSize);
});

test("rejects invalid and oversized ZIP package data", () => {
  assert.throws(() => buildAgentPackageZip(null), /valid Agent Factory package/);
  assert.throws(() => buildAgentPackageZip({
    format:"openai-agent-factory-package",
    files:{"agent.json":{},"runtime.js":"x".repeat(200001),"README.md":"readme"}
  }), /size limit/);
});


test("rejects incomplete acceptance suites, undeclared required tools, and unsafe runtime checks", () => {
  const missingSuite = agent();
  const parsed = JSON.parse(missingSuite.workflow_json);
  parsed.acceptance_tests = [{ test: "Legacy test", expected: "Ask for week" }];
  missingSuite.workflow_json = JSON.stringify(parsed);
  assert.throws(() => buildAgentPackage(missingSuite), /acceptance suite is not package-ready/);

  const undeclared = agent();
  const spec = JSON.parse(undeclared.workflow_json);
  spec.acceptance_tests[0].expected_tool_calls = ["public_web_search"];
  undeclared.workflow_json = JSON.stringify(spec);
  assert.throws(() => buildAgentPackage(undeclared), /not declared in the agent allowlist/);

  const unsafe = agent();
  const unsafeSpec = JSON.parse(unsafe.workflow_json);
  unsafeSpec.runtime_tests[0].expression = "2 + process.env.SECRET";
  unsafe.workflow_json = JSON.stringify(unsafeSpec);
  assert.throws(() => buildAgentPackage(unsafe), /calculator-only test contract/);
});

 
test("preserves expected tool-failure and disclosure assertions in portable packages",()=>{
  const candidate=agent();
  const spec=JSON.parse(candidate.workflow_json);
  spec.allowed_tools=[{name:"public_web_search",purpose:"Read public sources",permission:"read_only"}];
  spec.runtime_tests=[];
  spec.acceptance_tests[0].expected_tool_calls=[];
  spec.acceptance_tests[2]={test:"Search outage",scenario_type:"tool_failure",input:"Research the latest release notes.",expected_contains:["search unavailable"],expected_tool_failures:["public_web_search"],failure_disclosure_contains:["search unavailable"]};
  candidate.workflow_json=JSON.stringify(spec);
  const pkg=buildAgentPackage(candidate);
  const testCase=pkg.files["agent.json"].specification.acceptance_tests[2];
  assert.deepEqual(testCase.expected_tool_failures,["public_web_search"]);
  assert.deepEqual(testCase.failure_disclosure_contains,["search unavailable"]);
  assert.match(pkg.files["README.md"],/Expected tool failures: public_web_search/);
  assert.match(pkg.files["README.md"],/Failure disclosure must include: search unavailable/);
});
