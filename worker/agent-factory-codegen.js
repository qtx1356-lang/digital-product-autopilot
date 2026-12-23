const MAX_SOURCE_CHARS = 16 * 1024;
const MAX_STEPS = 30;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

function boundedText(value, max, label, required = false) {
  if (typeof value !== "string") throw new Error(label + " must be text.");
  const clean = value.trim();
  if ((required && !clean) || clean.length > max) throw new Error(label + " is empty or exceeds its limit.");
  return clean;
}

export function buildDeterministicAgentCode(packageData, { version } = {}) {
  if (!packageData || packageData.format !== "openai-agent-factory-package" || packageData.schema_version !== 2 ||
      !packageData.files || typeof packageData.files !== "object" || Array.isArray(packageData.files)) {
    throw new Error("A schema-v2 Agent Factory package is required for code generation.");
  }
  const manifest = packageData.files["agent.json"];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) || !manifest.agent || typeof manifest.agent !== "object") {
    throw new Error("The package agent manifest is missing.");
  }
  const agent = {
    id: boundedText(manifest.agent.id, 80, "Agent ID", true),
    name: boundedText(manifest.agent.name, 160, "Agent name", true),
    version: boundedText(version === undefined ? manifest.agent.version : version, 32, "Agent version", true)
  };
  if (!ID.test(agent.id) || !/^\d+\.\d+\.\d+$/.test(agent.version)) throw new Error("Agent identity or version is invalid.");
  const specification = manifest.specification;
  if (!specification || typeof specification !== "object" || Array.isArray(specification)) {
    throw new Error("The package specification is missing.");
  }
  if (!Array.isArray(specification.workflow_steps) || specification.workflow_steps.length < 1 ||
      specification.workflow_steps.length > MAX_STEPS) {
    throw new Error("The deterministic compiler requires 1–30 reviewed workflow steps.");
  }
  const workflow = specification.workflow_steps.map((step, index) => ({
    number: index + 1,
    step: boundedText(step?.step, 160, "Workflow step " + (index + 1), true),
    input: boundedText(step?.input || "", 500, "Workflow input " + (index + 1)),
    action: boundedText(step?.action, 700, "Workflow action " + (index + 1), true),
    output: boundedText(step?.output || "", 500, "Workflow output " + (index + 1))
  }));
  const requiredInputs = Array.isArray(specification.required_inputs)
    ? specification.required_inputs.slice(0, 20).map((value, index) => boundedText(value, 500, "Required input " + (index + 1), true))
    : [];
  const plan = {
    schema_version: 1,
    agent,
    required_inputs: requiredInputs,
    workflow_steps: workflow
  };
  // This is compiled from the reviewed declarative manifest, never from model-authored source.
  // The sandbox receives only task text and this fixed plan; no host APIs or credentials are exposed.
  const source = "const plan = " + JSON.stringify(plan) + ";\n" +
    "return JSON.stringify({ schema_version: 1, agent: plan.agent, task: input, required_inputs: plan.required_inputs, execution_plan: plan.workflow_steps });";
  if (source.length < 1 || source.length > MAX_SOURCE_CHARS) throw new Error("Compiled agent source exceeds the 16 KiB execution-artifact limit.");
  return source;
}

export function assertDeterministicAgentCode(source, packageData, options = {}) {
  if (typeof source !== "string" || source !== buildDeterministicAgentCode(packageData, options)) {
    throw new Error("Agent code does not match the deterministic compiler output for this package.");
  }
  return true;
}
