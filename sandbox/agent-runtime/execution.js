import { validateSandboxOutput } from "./policy.js";

const BOOTSTRAP = "const fs=require('node:fs');fs.mkdirSync('/workspace',{recursive:true});fs.writeFileSync('/workspace/agent-code.js',Buffer.from(process.argv[1],'base64'));fs.writeFileSync('/workspace/task-input.json',Buffer.from(process.argv[2],'base64'));";
function toBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function processError(output, fallback) {
  const detail = output?.stderr
    ? new TextDecoder().decode(output.stderr).slice(0, 1000)
    : "";
  return new Error(detail || fallback);
}

/**
 * Run one validated agent task in a fresh, network-disabled container.
 * A successful result is returned only after container cleanup succeeds.
 */
export async function executeAgentSandboxContainer({ container, code, input } = {}) {
  if (!container || typeof container.start !== "function" ||
      typeof container.exec !== "function" || typeof container.destroy !== "function") {
    throw new Error("Agent sandbox container is unavailable.");
  }
  if (typeof code !== "string" || !code.trim() || code.length > 16 * 1024) {
    throw new Error("Agent code must contain 1–16,384 characters.");
  }
  if (typeof input !== "string" || !input.trim() || input.length > 4000) {
    throw new Error("Task input must contain 1–4,000 characters.");
  }

  let primaryError = null;
  try {
    if (!container.running) {
      await container.start({
        image: container.images?.agent,
        instance: "lite",
        entrypoint: ["sleep", "infinity"],
        enableInternet: false
      });
    }
    const encodedCode = toBase64(code);
    const encodedInput = toBase64(JSON.stringify({ input }));
    const staging = await container.exec(
      ["node", "-e", BOOTSTRAP, encodedCode, encodedInput],
      { cwd: "/workspace" }
    );
    const staged = await staging.output();
    if (staged.exitCode !== 0) throw processError(staged, "Sandbox input staging failed.");

    const process = await container.exec([
      "/usr/bin/timeout", "--signal=KILL", "12s",
      "node", "--max-old-space-size=128", "/opt/agent-factory/harness.mjs"
    ], { cwd: "/workspace" });
    const output = await process.output();
    if (output.exitCode !== 0) throw processError(output, "Sandbox agent process failed.");
    return validateSandboxOutput(new TextDecoder().decode(output.stdout));
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    if (container.running) {
      try {
        await container.destroy();
      } catch (cleanupError) {
        // Preserve the execution failure if both execution and cleanup fail.
        if (!primaryError) throw cleanupError;
      }
    }
  }
}
