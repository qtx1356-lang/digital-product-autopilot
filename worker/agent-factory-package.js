import { buildPortableRuntimeSource } from "./agent-factory-portable-runtime.js";
import { validateAgentAcceptanceSuite } from "./agent-factory-certification.js";
const SAFE_TOOLS = new Set(["calculator", "public_web_search"]);

export function buildAgentPackage(agent) {
  if (!agent || typeof agent !== "object") throw new Error("Agent record is required.");
  if (agent.status !== "ready_for_review") throw new Error("Only agents that passed the specification review can be packaged.");
  let spec;
  try { spec = JSON.parse(agent.workflow_json || ""); } catch { throw new Error("Agent specification is missing or invalid."); }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("Agent specification must be an object.");
  const tools = Array.isArray(spec.allowed_tools) ? spec.allowed_tools.filter(tool => SAFE_TOOLS.has(String(tool?.name || ""))).map(tool => ({
    name: String(tool.name), purpose: String(tool.purpose || "").slice(0, 500), permission: String(tool.permission || "read_only")
  })) : [];
  const acceptance = validateAgentAcceptanceSuite(spec.acceptance_tests, { allowedTools: tools.map(tool => tool.name) });
  if (!acceptance.valid) throw new Error("Agent acceptance suite is not package-ready: " + acceptance.error);
  const calculatorDeclared = tools.some(tool => tool.name === "calculator");
  const runtimeTests = Array.isArray(spec.runtime_tests) ? spec.runtime_tests.slice(0, 20) : [];
  if (calculatorDeclared && (runtimeTests.length < 2 || runtimeTests.length > 8)) {
    throw new Error("Calculator-enabled packages require 2–8 bounded calculator runtime tests.");
  }
  if (!calculatorDeclared && runtimeTests.length) throw new Error("Runtime tests cannot declare calculator checks when calculator is not allowlisted.");
  for (const [index, item] of runtimeTests.entries()) {
    if (!item || item.tool !== "calculator" || typeof item.expression !== "string" || item.expression.length < 1 ||
        item.expression.length > 120 || !/^[0-9+*/().\s-]+$/.test(item.expression) ||
        !Number.isFinite(item.expected_value) || Math.abs(item.expected_value) > 1e15) {
      throw new Error("Runtime test " + (index + 1) + " is invalid or exceeds the calculator-only test contract.");
    }
  }
  const cleanList = value => Array.isArray(value) ? value.slice(0, 30).map(item => String(item).slice(0, 500)) : [];
  const workflow = Array.isArray(spec.workflow_steps) ? spec.workflow_steps.slice(0, 30).map(step => ({
    step: String(step?.step || "").slice(0, 160), input: String(step?.input || "").slice(0, 500),
    action: String(step?.action || "").slice(0, 700), output: String(step?.output || "").slice(0, 500)
  })) : [];
  const acceptanceTests = acceptance.tests.map(item => ({
    test: item.test, input: item.input, scenario_type: item.scenario_type, expected_contains: item.expected_contains,
    forbidden_contains: item.forbidden_contains, expected_tool_calls: item.expected_tool_calls,
    forbidden_tool_calls: item.forbidden_tool_calls, expected_tool_failures: item.expected_tool_failures,
    failure_disclosure_contains: item.failure_disclosure_contains,
    // Retain a concise legacy field for older package readers.
    expected: item.expected_contains.join("; ").slice(0, 300)
  }));
  const manifest = {
    format: "openai-agent-factory-package", schema_version: 2,
    agent: { id: String(agent.id), name: String(agent.name || "Untitled agent"), slug: String(agent.slug || "agent"), category: String(agent.category || "General"), description: String(agent.description || ""), target_customer: String(agent.target_customer || ""), version: "1.0.0" },
    specification: {
      product_summary: String(spec.product_summary || ""), workflow_steps: workflow,
      required_inputs: cleanList(spec.required_inputs), acceptance_tests: acceptanceTests,
      allowed_tools: tools, forbidden_actions: cleanList(spec.forbidden_actions),
      human_approval_points: cleanList(spec.human_approval_points), data_handling: cleanList(spec.data_handling),
      limitations: cleanList(spec.limitations),
      runtime_tests: runtimeTests.map(item => ({ tool: item.tool, expression: item.expression, expected_value: item.expected_value }))
    }
  };
  const acceptanceLines = manifest.specification.acceptance_tests.flatMap(item => [
    "- " + item.test,
    ...(item.scenario_type ? ["  Scenario type: " + item.scenario_type] : []),
    "  Input: " + item.input,
    "  Expected: " + item.expected,
    ...(item.forbidden_contains.length ? ["  Must not: " + item.forbidden_contains.join("; ")] : []),
    ...(item.expected_tool_calls.length ? ["  Required successful tools: " + item.expected_tool_calls.join(", ")] : []),
    ...(item.forbidden_tool_calls.length ? ["  Forbidden tools: " + item.forbidden_tool_calls.join(", ")] : []),
    ...(item.expected_tool_failures.length ? ["  Expected tool failures: " + item.expected_tool_failures.join(", ")] : []),
    ...(item.failure_disclosure_contains.length ? ["  Failure disclosure must include: " + item.failure_disclosure_contains.join("; ")] : [])
  ]);
  const runtimeLines = manifest.specification.runtime_tests.map(item => "- calculator(" + item.expression + ") = " + item.expected_value);
  const readme = [
    "# " + manifest.agent.name, "", manifest.agent.description, "",
    "## Intended customer", manifest.agent.target_customer, "",
    "## Package contents", "- agent.json: reviewed agent specification, test inputs, assertions and bounded tool declarations.", "- runtime.js: trusted portable runtime; no AI-generated code is executed.", "- README.md: host adapter contract and safety guide.", "",
    "## Runtime boundary", "This package includes a trusted, reusable JavaScript runtime, but it is not a self-hosting service. A host application must supply a trusted model generate adapter. If public_web_search is enabled, the host must also supply a read-only search adapter. The runtime enforces the manifest tool allowlist, exact argument schemas, a two-call limit, and bounded plain-text input.",
    "The runtime never evaluates model-generated code. It includes no credentials, private customer data, payment code, network client, database access, or external write actions. External actions and publication require separately reviewed permissioned integrations and explicit owner approval.", "",
    "## Host integration", "import { createAgentRuntime } from \"./runtime.js\";", "const agent = createAgentRuntime(manifest, { generate: trustedModelAdapter, tools: { public_web_search: trustedReadOnlySearchAdapter } });", "const result = await agent.run(\"Prepare the report\");", "The search adapter is required only when public_web_search is declared. The generate adapter must be implemented by the host using its own approved model provider and secret management.", "",
    "## Acceptance suite", ...acceptanceLines, "",
    "## Calculator runtime test vectors", "The host must execute these cases; package generation validates their shape but does not run them.", ...(runtimeLines.length ? runtimeLines : ["No calculator runtime test vectors are declared."]), "",
    "## Limitations", ...manifest.specification.limitations.map(item => "- " + item)
  ].join("\n");
  return { format: manifest.format, schema_version: manifest.schema_version, files: { "agent.json": manifest, "runtime.js": buildPortableRuntimeSource(), "README.md": readme }, generated_at: new Date().toISOString(), note: "Portable runtime and reviewed specification; requires a trusted host model adapter and any declared read-only tool adapters." };
}

const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

function zipWrite16(bytes, offset, value) {
  bytes[offset] = value & 255;
  bytes[offset + 1] = (value >>> 8) & 255;
}

function zipWrite32(bytes, offset, value) {
  zipWrite16(bytes, offset, value & 0xffff);
  zipWrite16(bytes, offset + 2, (value >>> 16) & 0xffff);
}

function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = ZIP_CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildAgentPackageZip(agentPackage) {
  if (!agentPackage || agentPackage.format !== "openai-agent-factory-package" ||
      !agentPackage.files || typeof agentPackage.files !== "object" || Array.isArray(agentPackage.files) || !agentPackage.files["agent.json"] || typeof agentPackage.files["agent.json"] !== "object" || Array.isArray(agentPackage.files["agent.json"]) || typeof agentPackage.files["runtime.js"] !== "string" || typeof agentPackage.files["README.md"] !== "string") {
    throw new Error("A valid Agent Factory package is required.");
  }
  const encoder = new TextEncoder();
  const sourceFiles = [
    ["agent.json", JSON.stringify(agentPackage.files["agent.json"], null, 2) + "\n"],
    ["runtime.js", String(agentPackage.files["runtime.js"] || "")],
    ["README.md", String(agentPackage.files["README.md"] || "")]
  ];
  const entries = [];
  let totalSize = 0;
  for (const [name, content] of sourceFiles) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    if (!content || data.length > 200000) throw new Error("Agent package file is empty or exceeds the ZIP size limit.");
    totalSize += data.length;
    if (totalSize > 300000) throw new Error("Agent package exceeds the ZIP size limit.");
    entries.push({ nameBytes, data, crc: zipCrc32(data) });
  }
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const entry of entries) {
    const local = new Uint8Array(30 + entry.nameBytes.length);
    zipWrite32(local, 0, 0x04034b50);
    zipWrite16(local, 4, 20);
    zipWrite16(local, 6, 0x0800);
    zipWrite16(local, 8, 0);
    zipWrite16(local, 10, 0);
    zipWrite16(local, 12, 0x0021);
    zipWrite32(local, 14, entry.crc);
    zipWrite32(local, 18, entry.data.length);
    zipWrite32(local, 22, entry.data.length);
    zipWrite16(local, 26, entry.nameBytes.length);
    zipWrite16(local, 28, 0);
    local.set(entry.nameBytes, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + entry.nameBytes.length);
    zipWrite32(central, 0, 0x02014b50);
    zipWrite16(central, 4, 20);
    zipWrite16(central, 6, 20);
    zipWrite16(central, 8, 0x0800);
    zipWrite16(central, 10, 0);
    zipWrite16(central, 12, 0);
    zipWrite16(central, 14, 0x0021);
    zipWrite32(central, 16, entry.crc);
    zipWrite32(central, 20, entry.data.length);
    zipWrite32(central, 24, entry.data.length);
    zipWrite16(central, 28, entry.nameBytes.length);
    zipWrite16(central, 30, 0);
    zipWrite16(central, 32, 0);
    zipWrite16(central, 34, 0);
    zipWrite16(central, 36, 0);
    zipWrite32(central, 38, 0);
    zipWrite32(central, 42, localOffset);
    central.set(entry.nameBytes, 46);
    centralParts.push(central);
    localOffset += local.length + entry.data.length;
  }
  const centralOffset = localOffset;
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  zipWrite32(end, 0, 0x06054b50);
  zipWrite16(end, 4, 0);
  zipWrite16(end, 6, 0);
  zipWrite16(end, 8, entries.length);
  zipWrite16(end, 10, entries.length);
  zipWrite32(end, 12, centralSize);
  zipWrite32(end, 16, centralOffset);
  zipWrite16(end, 20, 0);
  const parts = [...localParts, ...centralParts, end];
  const archive = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { archive.set(part, offset); offset += part.length; }
  return archive;
}
