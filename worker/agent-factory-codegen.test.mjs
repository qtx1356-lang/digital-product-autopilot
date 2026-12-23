import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { buildDeterministicAgentCode, assertDeterministicAgentCode } from "./agent-factory-codegen.js";

function packageFixture(overrides = {}) {
  return {
    format: "openai-agent-factory-package",
    schema_version: 2,
    files: {
      "agent.json": {
        agent: { id: "agent_1", name: "Website Audit Agent", version: "1.2.0" },
        specification: {
          required_inputs: ["Website URL", "Business type"],
          workflow_steps: [
            { step: "Understand the request", input: "Task text", action: "Extract the user's requested audit scope", output: "Audit scope" },
            { step: "Prepare findings", input: "Audit scope", action: "Organize findings into the reviewed report structure", output: "Structured findings" }
          ]
        }
      },
      "runtime.js": "trusted runtime",
      "README.md": "readme"
    },
    ...overrides
  };
}

test("compiles a deterministic, bounded source artifact from the reviewed manifest", () => {
  const pkg = packageFixture();
  const source = buildDeterministicAgentCode(pkg, { version: "1.2.3" });
  assert.equal(source, buildDeterministicAgentCode(pkg, { version: "1.2.3" }));
  assert.ok(source.length <= 16 * 1024);
  assert.equal(assertDeterministicAgentCode(source, pkg, { version: "1.2.3" }), true);
  const context = Object.create(null);
  context.inputValue = "Audit example.com";
  const result = new vm.Script("(async function(input, context) { 'use strict';\n" + source + "\n})(inputValue, Object.freeze({}))")
    .runInNewContext(context, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return result.then(value => {
    const parsed = JSON.parse(value);
    assert.equal(parsed.agent.id, "agent_1");
    assert.equal(parsed.agent.version, "1.2.3");
    assert.equal(parsed.task, "Audit example.com");
    assert.equal(parsed.execution_plan.length, 2);
    assert.deepEqual(parsed.required_inputs, ["Website URL", "Business type"]);
  });
});

test("safely serializes adversarial specification strings as data, not executable source", async () => {
  const pkg = packageFixture();
  pkg.files["agent.json"].specification.workflow_steps[0].action = "'); throw new Error('injected'); //";
  const source = buildDeterministicAgentCode(pkg);
  const context = Object.create(null);
  context.inputValue = "normal task";
  const value = await new vm.Script("(async function(input, context) { 'use strict';\n" + source + "\n})(inputValue, Object.freeze({}))")
    .runInNewContext(context, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  assert.equal(JSON.parse(value).execution_plan[0].action, "'); throw new Error('injected'); //");
});

test("rejects unsupported package shapes, invalid identity, oversized workflows, and oversized source", () => {
  assert.throws(() => buildDeterministicAgentCode({}), /schema-v2/);
  const badId = packageFixture();
  badId.files["agent.json"].agent.id = "../tenant";
  assert.throws(() => buildDeterministicAgentCode(badId), /identity/);
  const tooMany = packageFixture();
  tooMany.files["agent.json"].specification.workflow_steps = Array.from({ length: 31 }, () => ({
    step: "step", action: "action"
  }));
  assert.throws(() => buildDeterministicAgentCode(tooMany), /1–30/);
  const tooLarge = packageFixture();
  tooLarge.files["agent.json"].specification.workflow_steps[0].action = "x".repeat(160);
  tooLarge.files["agent.json"].specification.workflow_steps[1].action = "y".repeat(160);
  tooLarge.files["agent.json"].specification.required_inputs = Array.from({ length: 20 }, () => '"' .repeat(120));
  tooLarge.files["agent.json"].specification.workflow_steps = Array.from({ length: 20 }, (_, i) => ({
    step: '"' .repeat(100), input: '"' .repeat(160), action: '"' .repeat(160), output: '"' .repeat(100)
  }));
  assert.throws(() => buildDeterministicAgentCode(tooLarge), /16 KiB/);
});

test("rejects source that is not the compiler output for the immutable manifest", () => {
  const pkg = packageFixture();
  const source = buildDeterministicAgentCode(pkg);
  assert.throws(() => assertDeterministicAgentCode(source + "\n// changed", pkg), /does not match/);
});
