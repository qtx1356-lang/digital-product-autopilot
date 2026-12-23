import { buildAgentFactoryExecutionContract } from "./agent-factory-executors.js";
import { createAgentRuntime } from "./agent-factory-portable-runtime.js";

export function validateCustomerTaskInput(value) {
  if (typeof value !== "string") throw new Error("Input must be plain text.");
  if (!value.trim()) throw new Error("Input cannot be empty.");
  if (value.length > 4000) throw new Error("Input must be at most 4,000 characters.");
  if ([...value].some(character => {
    const code = character.charCodeAt(0);
    return (code < 32 && code !== 9 && code !== 10) || code === 127;
  })) {
    throw new Error("Input contains unsupported control characters.");
  }
  return value;
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Executes a customer task only against the immutable version snapshot resolved
 * by the credential layer. All side-effect-capable adapters remain absent.
 */
export async function executeCustomerAgentVersion({
  snapshotJson, agentId, input, generate, publicWebSearch
}) {
  let snapshot;
  try {
    snapshot = JSON.parse(typeof snapshotJson === "string" ? snapshotJson : "");
  } catch {
    throw new Error("Pinned version snapshot is not valid JSON.");
  }
  if (!isRecord(snapshot) || snapshot.schema_version !== 1 ||
      !isRecord(snapshot.agent) || snapshot.agent.id !== agentId ||
      typeof snapshot.workflow_json !== "string") {
    throw new Error("Pinned version snapshot is invalid or belongs to another agent.");
  }

  let specification;
  try {
    specification = JSON.parse(snapshot.workflow_json);
  } catch {
    throw new Error("Pinned agent workflow is not valid JSON.");
  }
  if (!isRecord(specification)) throw new Error("Pinned agent workflow must be an object.");

  const agent = { ...snapshot.agent, safety_json: snapshot.safety_json || "{}" };
  const contract = buildAgentFactoryExecutionContract(agent, specification);
  const manifest = {
    format: "openai-agent-factory-package",
    agent: { id: agent.id, name: agent.name, description: agent.description },
    specification
  };
  const runtime = createAgentRuntime(manifest, {
    instructions: contract.instruction,
    generate,
    tools: {
      public_web_search: async ({ query }) => {
        if (typeof publicWebSearch !== "function") throw new Error("Public search adapter is unavailable.");
        return publicWebSearch({ query });
      }
    }
  });
  return runtime.run(input);
}
