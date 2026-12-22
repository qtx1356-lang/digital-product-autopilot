import { buildPortableRuntimeSource } from "./agent-factory-portable-runtime.js";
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
  const cleanList = value => Array.isArray(value) ? value.slice(0, 30).map(item => String(item).slice(0, 500)) : [];
  const workflow = Array.isArray(spec.workflow_steps) ? spec.workflow_steps.slice(0, 30).map(step => ({
    step: String(step?.step || "").slice(0, 160), input: String(step?.input || "").slice(0, 500),
    action: String(step?.action || "").slice(0, 700), output: String(step?.output || "").slice(0, 500)
  })) : [];
  const manifest = {
    format: "openai-agent-factory-package", schema_version: 2,
    agent: { id: String(agent.id), name: String(agent.name || "Untitled agent"), slug: String(agent.slug || "agent"), category: String(agent.category || "General"), description: String(agent.description || ""), target_customer: String(agent.target_customer || ""), version: "1.0.0" },
    specification: { product_summary: String(spec.product_summary || ""), workflow_steps: workflow, required_inputs: cleanList(spec.required_inputs), acceptance_tests: Array.isArray(spec.acceptance_tests) ? spec.acceptance_tests.slice(0, 40).map(item => ({ test: String(item?.test || "").slice(0,500), expected: String(item?.expected || "").slice(0,500) })) : [], allowed_tools: tools, forbidden_actions: cleanList(spec.forbidden_actions), human_approval_points: cleanList(spec.human_approval_points), data_handling: cleanList(spec.data_handling), limitations: cleanList(spec.limitations), runtime_tests: Array.isArray(spec.runtime_tests) ? spec.runtime_tests.slice(0, 20).map(item => ({ tool: String(item?.tool || ""), expression: item?.tool === "calculator" ? String(item.expression || "").slice(0,120) : undefined, expected_value: Number.isFinite(item?.expected_value) ? item.expected_value : undefined })) : [] }
  };
  const readme = [
    "# " + manifest.agent.name, "", manifest.agent.description, "",
    "## Intended customer", manifest.agent.target_customer, "",
    "## Package contents", "- agent.json: reviewed agent specification and bounded tool declarations.", "- runtime.js: trusted portable runtime; no AI-generated code is executed.", "- README.md: host adapter contract and safety guide.", "",
    "## Runtime boundary", "This package includes a trusted, reusable JavaScript runtime, but it is not a self-hosting service. A host application must supply a trusted model generate adapter. If public_web_search is enabled, the host must also supply a read-only search adapter. The runtime enforces the manifest tool allowlist, exact argument schemas, a two-call limit, and bounded plain-text input.",
    "The runtime never evaluates model-generated code. It includes no credentials, private customer data, payment code, network client, database access, or external write actions. External actions and publication require separately reviewed permissioned integrations and explicit owner approval.", "",
    "## Host integration", "import { createAgentRuntime } from \"./runtime.js\";", "const agent = createAgentRuntime(manifest, { generate: trustedModelAdapter, tools: { public_web_search: trustedReadOnlySearchAdapter } });", "const result = await agent.run(\"Prepare the report\");", "The search adapter is required only when public_web_search is declared. The generate adapter must be implemented by the host using its own approved model provider and secret management.", "",
    "## Release checklist", ...manifest.specification.acceptance_tests.map(item => "- " + item.test + " Expected: " + item.expected),
    "", "## Limitations", ...manifest.specification.limitations.map(item => "- " + item)
  ].join("\n");
  return { format: manifest.format, schema_version: manifest.schema_version, files: { "agent.json": manifest, "runtime.js": buildPortableRuntimeSource(), "README.md": readme }, generated_at: new Date().toISOString(), note: "Portable runtime and reviewed specification; requires a trusted host model adapter and any declared read-only tool adapters." };
}
