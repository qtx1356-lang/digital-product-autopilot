// Durable task ledger and policy boundary for Digital Growth Autopilot's agent team.
// Agent reasoning/execution is deliberately separate from approval and side-effect controls.

export const AGENT_ROLES = Object.freeze({
  supervisor: ["coordinate", "health_check"],
  discovery: ["discover_businesses"],
  auditor: ["audit_website", "run_pagespeed"],
  verifier: ["verify_business", "verify_contact"],
  scorer: ["score_opportunity"],
  proposal: ["draft_proposal"],
  outreach: ["prepare_outreach"],
  delivery: ["plan_project", "prepare_deliverable", "quality_check"],
  client_revenue: ["classify_reply", "draft_followup", "reconcile_revenue"]
});

export const APPROVAL_ACTIONS = Object.freeze([
  "send_email",
  "send_whatsapp",
  "send_client_reply",
  "create_payment_link",
  "commit_scope_or_price",
  "confirm_delivery",
  "publish_or_modify_live_site",
  "delete_client_data"
]);

export const TASK_STATUSES = Object.freeze([
  "queued", "running", "waiting_approval", "completed", "failed", "cancelled"
]);

const TRANSITIONS = Object.freeze({
  queued: ["running", "cancelled"],
  running: ["queued", "waiting_approval", "completed", "failed", "cancelled"],
  waiting_approval: ["queued", "completed", "cancelled"],
  failed: ["queued", "cancelled"],
  completed: [],
  cancelled: []
});

export function validateAgentTask(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Task must be an object.");
  const role = String(input.agentRole || "");
  const taskType = String(input.taskType || "");
  if (!Object.hasOwn(AGENT_ROLES, role)) throw new Error("Unknown agent role.");
  if (!AGENT_ROLES[role].includes(taskType)) throw new Error("Task type is not permitted for this agent role.");
  const entityType = String(input.entityType || "");
  if (entityType && !["business_lead", "opportunity", "client", "project", "payment", "system"].includes(entityType)) {
    throw new Error("Unsupported task entity type.");
  }
  const dedupeKey = input.dedupeKey == null ? null : String(input.dedupeKey).trim();
  if (dedupeKey && dedupeKey.length > 180) throw new Error("Dedupe key is too long.");
  const payload = input.payload == null ? {} : input.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Task payload must be an object.");
  const serialized = JSON.stringify(payload);
  if (serialized.length > 24000) throw new Error("Task payload exceeds 24 KB.");
  return {
    agentRole: role,
    taskType,
    entityType: entityType || "system",
    entityId: input.entityId == null ? null : String(input.entityId),
    dedupeKey: dedupeKey || null,
    payload
  };
}

export function isValidAgentTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

const SAFE_AUTOMATED_ACTIONS = Object.freeze([
  "coordinate", "health_check", "discover_businesses", "audit_website",
  "run_pagespeed", "verify_business", "verify_contact", "score_opportunity",
  "draft_proposal", "prepare_outreach", "classify_reply", "draft_followup",
  "plan_project", "prepare_deliverable", "quality_check"
]);

export function requiresHumanApproval(actionType) {
  // Default-deny: only explicitly enumerated preparation/analysis actions are automatic.
  return !SAFE_AUTOMATED_ACTIONS.includes(String(actionType || ""));
}

export async function enqueueAgentTask(env, input) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  const task = validateAgentTask(input);
  const id = crypto.randomUUID();
  const insert = await env.DB.prepare(`
    INSERT OR IGNORE INTO agent_tasks
      (id, agent_role, task_type, entity_type, entity_id, dedupe_key, status, input_json)
    VALUES (?, ?, ?, ?, ?, ?, 'queued', ?)
  `).bind(id, task.agentRole, task.taskType, task.entityType, task.entityId, task.dedupeKey, JSON.stringify(task.payload)).run();

  let row;
  if (Number(insert?.meta?.changes || 0) === 0 && task.dedupeKey) {
    row = await env.DB.prepare("SELECT * FROM agent_tasks WHERE dedupe_key = ? LIMIT 1").bind(task.dedupeKey).first();
    if (row) return { task: row, deduplicated: true };
  }
  row = await env.DB.prepare("SELECT * FROM agent_tasks WHERE id = ? LIMIT 1").bind(id).first();
  if (!row) throw new Error("Task could not be persisted.");
  await env.DB.prepare(`
    INSERT INTO agent_events (task_id, agent_role, event_type, message, metadata_json)
    VALUES (?, ?, 'task_queued', 'Agent task queued', ?)
  `).bind(row.id, task.agentRole, JSON.stringify({ taskType: task.taskType, entityType: task.entityType, entityId: task.entityId })).run();
  return { task: row, deduplicated: false };
}

export async function reapExhaustedAgentTasks(env) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  // Expired final leases must become visible failures, not remain stranded forever.
  const expired = await env.DB.prepare(`
    UPDATE agent_tasks
    SET status = 'failed',
        error_message = COALESCE(error_message, 'Maximum execution attempts exhausted after lease expiry.'),
        completed_at = CURRENT_TIMESTAMP,
        lease_expires_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE attempt_count >= max_attempts
      AND (status = 'queued' OR (status = 'running' AND lease_expires_at < CURRENT_TIMESTAMP))
    RETURNING id, agent_role
  `).all();
  const rows = expired?.results || [];
  if (rows.length) {
    await env.DB.batch(rows.map((row) => env.DB.prepare(`
      INSERT INTO agent_events (task_id, agent_role, event_type, message)
      VALUES (?, ?, 'task_failed', 'Task failed after exhausting execution attempts')
    `).bind(row.id, row.agent_role)));
  }
  return rows.length;
}

export async function claimNextAgentTask(env, leaseSeconds = 180) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  await reapExhaustedAgentTasks(env);
  const lease = Math.max(30, Math.min(900, Number(leaseSeconds) || 180));
  // Single conditional UPDATE makes concurrent cron invocations compete for one task safely.
  const row = await env.DB.prepare(`
    UPDATE agent_tasks
    SET status = 'running',
        attempt_count = attempt_count + 1,
        started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
        lease_expires_at = datetime('now', ? || ' seconds'),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = (
      SELECT id FROM agent_tasks
      WHERE (status = 'queued' OR (status = 'running' AND lease_expires_at < CURRENT_TIMESTAMP))
        AND attempt_count < max_attempts
      ORDER BY created_at ASC
      LIMIT 1
    )
    AND (status = 'queued' OR (status = 'running' AND lease_expires_at < CURRENT_TIMESTAMP))
    RETURNING *
  `).bind(String(lease)).first();
  if (row) {
    await env.DB.prepare(`
      INSERT INTO agent_events (task_id, agent_role, event_type, message)
      VALUES (?, ?, 'task_claimed', 'Agent task claimed for execution')
    `).bind(row.id, row.agent_role).run();
  }
  return row || null;
}

export async function transitionAgentTask(env, taskId, nextStatus, details = {}) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  if (!TASK_STATUSES.includes(nextStatus)) throw new Error("Unknown task status.");
  const current = await env.DB.prepare("SELECT * FROM agent_tasks WHERE id = ? LIMIT 1").bind(String(taskId)).first();
  if (!current) throw new Error("Agent task not found.");
  if (!isValidAgentTransition(current.status, nextStatus)) throw new Error(`Invalid task transition: ${current.status} -> ${nextStatus}.`);
  if (nextStatus === "completed" && current.status !== "running") throw new Error("Only a running task can complete.");
  const result = details.result == null ? null : JSON.stringify(details.result);
  if (result && result.length > 48000) throw new Error("Task result exceeds 48 KB.");
  const error = details.error == null ? null : String(details.error).slice(0, 1000);
  const updated = await env.DB.prepare(`
    UPDATE agent_tasks
    SET status = ?, result_json = COALESCE(?, result_json), error_message = ?,
        completed_at = CASE WHEN ? IN ('completed','failed','cancelled') THEN CURRENT_TIMESTAMP ELSE completed_at END,
        lease_expires_at = CASE WHEN ? = 'running' THEN lease_expires_at ELSE NULL END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status = ?
    RETURNING *
  `).bind(nextStatus, result, error, nextStatus, nextStatus, String(taskId), current.status).first();
  if (!updated) throw new Error("Task changed concurrently; reload its status.");
  await env.DB.prepare(`
    INSERT INTO agent_events (task_id, agent_role, event_type, message, metadata_json)
    VALUES (?, ?, ?, ?, ?)
  `).bind(updated.id, updated.agent_role, "task_" + nextStatus, String(details.message || ("Task " + nextStatus)).slice(0, 500), JSON.stringify({ error })).run();
  return updated;
}
