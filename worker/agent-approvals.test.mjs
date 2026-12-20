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
