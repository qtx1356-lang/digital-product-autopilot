import test from "node:test";
import assert from "node:assert/strict";
import { hashApprovalPayload, requestAgentApproval } from "./agent-approvals.js";

test("approval payload hashes are deterministic and bind the exact JSON payload", async () => {
  const first = await hashApprovalPayload({ action: "send_email", recipient: "client@example.com" });
  const same = await hashApprovalPayload({ action: "send_email", recipient: "client@example.com" });
  const changed = await hashApprovalPayload({ action: "send_email", recipient: "other@example.com" });
  assert.equal(first, same);
  assert.notEqual(first, changed);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("approval requests reject actions outside the explicit approval allowlist", async () => {
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "unknown_action", payload: {} }),
    /not in the approval allowlist/
  );
});

test("approval requests reject non-object and oversized payloads before database writes", async () => {
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "send_email", payload: "not-object" }),
    /must be an object/
  );
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "send_email", payload: { body: "x".repeat(17000) } }),
    /exceeds 16 KB/
  );
});

test("approval requests require a currently running task", async () => {
  const DB = {
    prepare(sql) {
      return { bind() { return this; }, async first() { return { id: "task-1", status: "completed" }; } };
    }
  };
  await assert.rejects(
    requestAgentApproval({ DB }, { taskId: "task-1", actionType: "send_email", payload: { recipient: "client@example.com" } }),
    /Only a running task/
  );
});

test("owner approval decision is bound to the stored payload and never executes the side effect", async () => {
  const { decideAgentApproval } = await import("./agent-approvals.js");
  const payload = { recipient: "client@example.com", subject: "Website review" };
  const payloadSha256 = await hashApprovalPayload(payload);
  const row = {
    id: "approval-00000000-0000-4000-8000-000000000001",
    task_id: "task-1", action_type: "send_email", payload_json: JSON.stringify(payload),
    payload_sha256: payloadSha256, status: "pending",
    expires_at: new Date(Date.now() + 3600000).toISOString()
  };
  const statements = [];
  const DB = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (/SELECT \* FROM agent_approvals/.test(this.sql)) return { ...row };
          if (/UPDATE agent_approvals/.test(this.sql) && /RETURNING/.test(this.sql)) {
            row.status = this.values[0];
            return { id: row.id, task_id: row.task_id, action_type: row.action_type, status: row.status, expires_at: row.expires_at };
          }
          return null;
        },
        async run() { statements.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    }
  };
  let sentEvent = null;
  const env = {
    DB,
    AGENT_APPROVAL_WORKFLOW: {
      async get(id) {
        assert.equal(id, row.id);
        return { async sendEvent(event) { sentEvent = event; } };
      }
    }
  };
  const result = await decideAgentApproval(env, row.id, "approved", "Reviewed");
  assert.equal(result.status, "approved");
  assert.equal(result.workflowNotified, true);
  assert.equal(result.sideEffectExecuted, false);
  assert.equal(sentEvent.payload.payloadSha256, payloadSha256);
  assert.ok(statements.some(item => item.values.includes("approval_approved")));
});

test("approval decision cannot be replayed after it is no longer pending", async () => {
  const { decideAgentApproval } = await import("./agent-approvals.js");
  const DB = { prepare(sql) { return { bind() { return this; }, async first() { return { id: "approval-1", status: "rejected" }; } }; } };
  await assert.rejects(decideAgentApproval({ DB }, "approval-1", "approved"), /already been decided/);
});

test("approval request atomically moves a running task into the waiting state and starts its workflow", async () => {
  const prepared = [];
  const DB = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return { id: "task-1", status: "running" }; },
        async run() { prepared.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      assert.match(statements[0].sql, /status='waiting_approval'/);
      assert.match(statements[0].sql, /NOT EXISTS/);
      assert.match(statements[1].sql, /INSERT INTO agent_approvals/);
      assert.match(statements[1].sql, /payload_sha256/);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  let created = null;
  const env = { DB, AGENT_APPROVAL_WORKFLOW: { async create(input) { created = input; } } };
  const result = await requestAgentApproval(env, {
    taskId: "task-1", actionType: "send_email",
    payload: { recipient: "client@example.com", subject: "Website review" }
  });
  assert.equal(result.status, "pending");
  assert.equal(result.workflowStatus, "started");
  assert.equal(created.id, result.id);
  assert.equal(created.params.approvalId, result.id);
  assert.equal(prepared.length, 2);
});

test("approval request is not created if the task transition loses a race", async () => {
  const DB = {
    prepare(sql) {
      return { sql, bind() { return this; }, async first() { return { id: "task-1", status: "running" }; } };
    },
    async batch() { return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]; }
  };
  await assert.rejects(
    requestAgentApproval({ DB, AGENT_APPROVAL_WORKFLOW: { async create() { throw new Error("must not start"); } } }, {
      taskId: "task-1", actionType: "send_email", payload: { recipient: "client@example.com" }
    }),
    /changed or already has a pending approval/
  );
});
