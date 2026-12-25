import { buildAgentFactoryExecutionContract } from "./agent-factory-executors.js";
import { createAgentRuntime } from "./agent-factory-portable-runtime.js";


export async function readBoundedCustomerJson(request, maxBytes = 16384) {
  if (!request || typeof request.headers?.get !== "function") throw new Error("A valid request is required.");
  const contentType = String(request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    const error = new Error("Content-Type must be application/json.");
    error.status = 415;
    throw error;
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    const error = new Error("Request body must be at most 16 KB.");
    error.status = 413;
    throw error;
  }
  if (!request.body) {
    const error = new Error("Send valid JSON.");
    error.status = 400;
    throw error;
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        const error = new Error("Request body must be at most 16 KB.");
        error.status = 413;
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let source;
  try { source = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch {
    const error = new Error("Request body must contain valid UTF-8 JSON.");
    error.status = 400;
    throw error;
  }
  try { return JSON.parse(source); }
  catch {
    const error = new Error("Send valid JSON.");
    error.status = 400;
    throw error;
  }
}

export function validateCustomerTaskRequestBody(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("JSON request body must be an object.");
  }
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "input") {
    throw new Error("Request body accepts only the input field; client-supplied conversation history, roles, and tool messages are not supported.");
  }
  return validateCustomerTaskInput(value.input);
}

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
