import test from "node:test";
import assert from "node:assert/strict";
import { executeAgentSandboxContainer } from "./execution.js";

function mockContainer({ stagingExitCode = 0, runExitCode = 0, stdout = JSON.stringify({ output: "Sandbox completed." }), destroyError = null } = {}) {
  const calls = [];
  const container = {
    running: false,
    images: { agent: "agent-runtime-image" },
    async start(options) {
      calls.push({ type: "start", options });
      this.running = true;
    },
    async exec(argv, options) {
      calls.push({ type: "exec", argv, options });
      const isStaging = argv[0] === "node" && argv[1] === "-e";
      return {
        async output() {
          return {
            exitCode: isStaging ? stagingExitCode : runExitCode,
            stdout: new TextEncoder().encode(isStaging ? "" : stdout),
            stderr: new TextEncoder().encode(isStaging ? "stage failed" : "agent failed")
          };
        }
      };
    },
    async destroy() {
      calls.push({ type: "destroy" });
      this.running = false;
      if (destroyError) throw destroyError;
    }
  };
  return { container, calls };
}

test("starts an isolated no-network container, runs the fixed harness and destroys before returning", async () => {
  const { container, calls } = mockContainer();
  const result = await executeAgentSandboxContainer({ container, code: "return 'ok';", input: "Summarize this." });
  assert.deepEqual(result, { output: "Sandbox completed." });
  assert.deepEqual(calls.map(call => call.type), ["start", "exec", "exec", "destroy"]);
  assert.equal(calls[0].options.enableInternet, false);
  assert.equal(calls[0].options.instance, "lite");
  assert.deepEqual(calls[1].argv.slice(0, 2), ["node", "-e"]);
  assert.ok(calls[2].argv.includes("/opt/agent-factory/harness.mjs"));
});

test("does not cache or report success if container cleanup fails", async () => {
  const { container, calls } = mockContainer({ destroyError: new Error("destroy failed") });
  await assert.rejects(() => executeAgentSandboxContainer({ container, code: "return 'ok';", input: "Run task." }), /destroy failed/);
  assert.equal(calls.at(-1).type, "destroy");
});

test("destroys the container after staging or agent execution failure", async () => {
  const staging = mockContainer({ stagingExitCode: 1 });
  await assert.rejects(() => executeAgentSandboxContainer({ container: staging.container, code: "return 'ok';", input: "Run task." }), /stage failed/);
  assert.equal(staging.calls.at(-1).type, "destroy");

  const execution = mockContainer({ runExitCode: 1 });
  await assert.rejects(() => executeAgentSandboxContainer({ container: execution.container, code: "return 'ok';", input: "Run task." }), /agent failed/);
  assert.equal(execution.calls.at(-1).type, "destroy");
});

test("does not start an already running container and rejects invalid inputs", async () => {
  const { container, calls } = mockContainer();
  container.running = true;
  await executeAgentSandboxContainer({ container, code: "return 'ok';", input: "Run task." });
  assert.equal(calls.some(call => call.type === "start"), false);
  await assert.rejects(() => executeAgentSandboxContainer({ container, code: "", input: "Run task." }), /Agent code/);
  await assert.rejects(() => executeAgentSandboxContainer({ container, code: "return 'ok';", input: " " }), /Task input/);
});
