import {
  MAX_REQUEST_BYTES,
  validateSandboxRunRequest,
  verifyRunnerToken,
  verifyAgentCodeDigest,
  deriveSandboxName
} from "./policy.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function readJsonBounded(request) {
  const contentType = String(request.headers.get("content-type") || "").split(";", 1)[0].toLowerCase();
  if (contentType !== "application/json") {
    throw Object.assign(new Error("Content-Type must be application/json."), { status: 415 });
  }
  if (!request.body) throw Object.assign(new Error("Request body is required."), { status: 400 });
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw Object.assign(new Error("Request body exceeds 32 KiB."), { status: 413 });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw Object.assign(new Error("Request body must be valid UTF-8 JSON."), { status: 400 });
  }
}

export async function handleSandboxRunRequest({
  request, runnerToken, sandboxBinding, cryptoApi = globalThis.crypto
} = {}) {
  try {
    const authorization = request?.headers?.get("authorization") || "";
    const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!await verifyRunnerToken(runnerToken, supplied, cryptoApi)) {
      return jsonResponse({ error: "Unauthorized." }, 401);
    }
    const payload = validateSandboxRunRequest(await readJsonBounded(request));
    if (!await verifyAgentCodeDigest(payload.code, payload.codeSha256, cryptoApi)) {
      throw new Error("Agent code checksum verification failed.");
    }
    if (!sandboxBinding || typeof sandboxBinding.idFromName !== "function" || typeof sandboxBinding.get !== "function") {
      throw new Error("Agent sandbox binding is unavailable.");
    }
    const sandboxName = await deriveSandboxName(payload, cryptoApi);
    const id = sandboxBinding.idFromName(sandboxName);
    const stub = sandboxBinding.get(id);
    if (!stub || typeof stub.execute !== "function") throw new Error("Agent sandbox runner is unavailable.");
    const result = await stub.execute({
      code: payload.code,
      codeSha256: payload.codeSha256,
      input: payload.input
    });
    if (!result || typeof result !== "object" || typeof result.output !== "string" || !result.output.trim()) {
      throw new Error("Agent sandbox returned an invalid result.");
    }
    return jsonResponse({
      ok: true,
      tenantId: payload.tenantId,
      runId: payload.runId,
      agentVersionId: payload.agentVersionId,
      codeSha256: payload.codeSha256,
      output: result.output
    });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 400;
    return jsonResponse({ error: String(error?.message || "Sandbox execution failed.").slice(0, 1000) }, status);
  }
}
