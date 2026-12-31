import { DurableObject } from "cloudflare:workers";
import { validateSandboxOutput, getSandboxRunReplay } from "./policy.js";
import { handleSandboxRunRequest } from "./handler.js";
import { executeAgentSandboxContainer } from "./execution.js";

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

      // The helper destroys the container before returning. Persisting the replay
      // only after cleanup prevents a failed destroy from leaving a cached success.
      const safeResult = await executeAgentSandboxContainer({
        container: this.container,
        code,
        input
      });
      await this.ctx.storage.put("agent-factory-run-result", {
        codeSha256,
        inputSha256,
        result: safeResult
      });
      await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
      return safeResult;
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
