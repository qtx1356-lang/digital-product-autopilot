const ID = /^[A-Za-z0-9_-]{1,100}$/;
const SHA = /^[a-f0-9]{64}$/;
export const MAX_REQUEST_BYTES = 32 * 1024;
export const MAX_CODE_CHARS = 16 * 1024;
export const MAX_INPUT_CHARS = 4000;
export const MAX_OUTPUT_BYTES = 32 * 1024;

export function validateSandboxRunRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Request must be a JSON object.");
  const allowedFields = new Set(["tenantId", "runId", "agentVersionId", "code", "codeSha256", "input"]);
  if (Object.keys(value).some(field => !allowedFields.has(field))) throw new Error("Request contains an unsupported field.");
  for (const field of ["tenantId", "runId", "agentVersionId"]) {
    if (typeof value[field] !== "string" || !ID.test(value[field])) throw new Error("Invalid " + field + ".");
  }
  if (typeof value.code !== "string" || !value.code.trim() || value.code.length > MAX_CODE_CHARS) {
    throw new Error("Agent code must contain 1–16,384 characters.");
  }
  if (typeof value.codeSha256 !== "string" || !SHA.test(value.codeSha256)) throw new Error("A code SHA-256 digest is required.");
  if (typeof value.input !== "string" || !value.input.trim() || value.input.length > MAX_INPUT_CHARS) {
    throw new Error("Task input must contain 1–4,000 characters.");
  }
  return {
    tenantId: value.tenantId,
    runId: value.runId,
    agentVersionId: value.agentVersionId,
    code: value.code,
    codeSha256: value.codeSha256,
    input: value.input
  };
}

export async function verifyAgentCodeDigest(code, expected, cryptoApi = globalThis.crypto) {
  if (typeof code !== "string" || typeof expected !== "string" || !SHA.test(expected)) return false;
  const digest = await cryptoApi.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return actual === expected;
}

export async function deriveSandboxName({ tenantId, runId, agentVersionId }, cryptoApi = globalThis.crypto) {
  const source = [tenantId, runId, agentVersionId].join("\u0000");
  const digest = await cryptoApi.subtle.digest("SHA-256", new TextEncoder().encode(source));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return "af-run-" + hex.slice(0, 48);
}

export async function verifyRunnerToken(expected, supplied, cryptoApi = globalThis.crypto) {
  if (typeof expected !== "string" || expected.length < 32 || typeof supplied !== "string" || supplied.length > 512) return false;
  const [a, b] = await Promise.all([expected, supplied].map(value =>
    cryptoApi.subtle.digest("SHA-256", new TextEncoder().encode(value))
  ));
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left[i] ^ right[i];
  return mismatch === 0;
}

export function validateSandboxOutput(value) {
  if (typeof value !== "string" || !value.trim() || new TextEncoder().encode(value).byteLength > MAX_OUTPUT_BYTES) {
    throw new Error("Sandbox output is empty or exceeds 32 KiB.");
  }
  let parsed;
  try { parsed = JSON.parse(value); } catch { throw new Error("Sandbox output must be valid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      typeof parsed.output !== "string" || !parsed.output.trim() ||
      parsed.output.length > MAX_OUTPUT_BYTES) {
    throw new Error("Sandbox output does not match the result contract.");
  }
  return { output: parsed.output };
}

export function getSandboxRunReplay(record, codeSha256, inputSha256) {
  if (record === undefined || record === null) return null;
  if (!record || typeof record !== "object" || record.codeSha256 !== codeSha256 ||
      record.inputSha256 !== inputSha256 || !record.result ||
      typeof record.result.output !== "string") {
    throw new Error("Run ID was already used with different code or input, or its cached result is invalid.");
  }
  return record.result;
}
