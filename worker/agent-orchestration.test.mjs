import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_ROLES, APPROVAL_ACTIONS, validateAgentTask,
  isValidAgentTransition, requiresHumanApproval, reapExhaustedAgentTasks
} from "./agent-orchestration.js";

test("all specialist roles have a non-empty, explicit task allowlist", () => {
  for (const [role, tasks] of Object.entries(AGENT_ROLES)) {
    assert.ok(tasks.length > 0, role);
    for (const task of tasks) assert.equal(validateAgentTask({ agentRole: role, taskType: task }).taskType, task);
  }
});

test("agent role cannot enqueue another agent's task type", () => {
  assert.throws(() => validateAgentTask({ agentRole: "proposal", taskType: "send_email" }), /not permitted/);
  assert.throws(() => validateAgentTask({ agentRole: "unknown", taskType: "audit_website" }), /Unknown agent role/);
});

test("task payload and entity types are bounded and validated", () => {
  assert.throws(() => validateAgentTask({ agentRole: "auditor", taskType: "audit_website", entityType: "secret" }), /Unsupported task entity/);
  assert.throws(() => validateAgentTask({ agentRole: "auditor", taskType: "audit_website", payload: "not-object" }), /must be an object/);
  assert.throws(() => validateAgentTask({ agentRole: "auditor", taskType: "audit_website", payload: { data: "x".repeat(25000) } }), /24 KB/);
});

test("dedupe keys are normalised and bounded", () => {
  const task = validateAgentTask({ agentRole: "proposal", taskType: "draft_proposal", dedupeKey: "  lead:123:draft  " });
  assert.equal(task.dedupeKey, "lead:123:draft");
  assert.throws(() => validateAgentTask({ agentRole: "proposal", taskType: "draft_proposal", dedupeKey: "x".repeat(181) }), /too long/);
});

test("task state machine rejects illegal and terminal transitions", () => {
  assert.equal(isValidAgentTransition("queued", "running"), true);
  assert.equal(isValidAgentTransition("running", "waiting_approval"), true);
  assert.equal(isValidAgentTransition("waiting_approval", "queued"), true);
  assert.equal(isValidAgentTransition("completed", "queued"), false);
  assert.equal(isValidAgentTransition("cancelled", "running"), false);
  assert.equal(isValidAgentTransition("queued", "completed"), false);
});

test("external and consequential actions always require explicit owner approval", () => {
  for (const action of APPROVAL_ACTIONS) assert.equal(requiresHumanApproval(action), true, action);
  assert.equal(requiresHumanApproval("draft_proposal"), false);
  assert.equal(requiresHumanApproval("audit_website"), false);
  assert.equal(requiresHumanApproval("unknown_external_action"), true);
  assert.equal(requiresHumanApproval(""), true);
});

test("expired tasks at their attempt limit are marked failed and audited", async () => {
  const rows = [
    { id: "task-a", agent_role: "auditor" },
    { id: "task-b", agent_role: "discovery" }
  ];
  const statements = [];
  const DB = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async all() { assert.match(this.sql, /attempt_count >= max_attempts/); return { results: rows }; }
      };
    },
    async batch(batch) { statements.push(...batch); }
  };
  const count = await reapExhaustedAgentTasks({ DB });
  assert.equal(count, 2);
  assert.equal(statements.length, 2);
  assert.ok(statements.every((s) => /task_failed/.test(s.sql)));
  assert.deepEqual(statements.map((s) => s.values), [["task-a", "auditor"], ["task-b", "discovery"]]);
});
