import { DurableObject } from "cloudflare:workers";
import { validateSandboxOutput, getSandboxRunReplay } from "./policy.js";
import { handleSandboxRunRequest } from "./handler.js";

const BOOTSTRAP = "const fs=require('node:fs');fs.mkdirSync('/workspace',{recursive:true});fs.writeFileSync('/workspace/agent-code.js',Buffer.from(process.argv[1],'base64'));fs.writeFileSync('/workspace/task-input.json',Buffer.from(process.argv[2],'base64'));";
function toBase64(value) { const bytes = new TextEncoder().encode(value); let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); }
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export class AgentSandbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.container = ctx.container;
    if (!this.container) throw new Error("Agent sandbox container is not configured.");
  }

  async alarm() {
    await this.ctx.storage.delete("agent-factory-run-result");
  }

  async execute({ code, codeSha256, input }) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const inputSha256 = await sha256Hex(input);
      const cached = await this.ctx.storage.get("agent-factory-run-result");
      const replay = getSandboxRunReplay(cached, codeSha256, inputSha256);
      if (replay) return replay;
      try {
        if (!this.container.running) {
          await this.container.start({
            image: this.container.images.agent,
            instance: "lite",
            entrypoint: ["sleep", "infinity"],
            enableInternet: false
          });
        }
        const encodedCode = toBase64(code);
        const encodedInput = toBase64(JSON.stringify({ input }));
        const write = await this.container.exec(["node", "-e", BOOTSTRAP, encodedCode, encodedInput], { cwd: "/workspace" });
        const writeResult = await write.output();
        if (writeResult.exitCode !== 0) throw new Error("Sandbox input staging failed.");
        const run = await this.container.exec([
          "/usr/bin/timeout", "--signal=KILL", "12s",
          "node", "--max-old-space-size=128", "/opt/agent-factory/harness.mjs"
        ], { cwd: "/workspace" });
        const result = await run.output();
        if (result.exitCode !== 0) {
          const detail = new TextDecoder().decode(result.stderr).slice(0, 1000);
          throw new Error(detail || "Sandbox agent process failed.");
        }
        const safeResult = validateSandboxOutput(new TextDecoder().decode(result.stdout));
        await this.ctx.storage.put("agent-factory-run-result", { codeSha256, inputSha256, result: safeResult });
        await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
        return safeResult;
      } finally {
        if (this.container.running) await this.container.destroy();
      }
    });
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("Method not allowed.", { status: 405, headers: { Allow: "POST" } });
    const url = new URL(request.url);
    if (url.pathname !== "/internal/run") return new Response("Not found.", { status: 404 });
    return handleSandboxRunRequest({
      request,
      runnerToken: env.AGENT_SANDBOX_TOKEN,
      sandboxBinding: env.SANDBOX
    });
  }
};
