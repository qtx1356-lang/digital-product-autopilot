import test from "node:test";
import assert from "node:assert/strict";
import { processAgentTasks, validateAiOpportunityAssessment } from "./agent-task-runner.js";

function makeDb(taskType = "health_check", statusAfterExecute = null) {
  let claimAvailable = true;
  const task = {
    id: "task-1", agent_role: taskType === "health_check" ? "supervisor" : "delivery",
    task_type: taskType, entity_id: null, input_json: "{}",
    attempt_count: 1, max_attempts: 3, status: "running"
  };
  const statements = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async all() {
          statements.push({ sql: this.sql, values: this.values });
          if (this.sql.includes("SET status = 'failed'")) return { results: [] };
          if (this.sql.includes("SELECT status,COUNT(*) AS total FROM agent_tasks")) {
            return { results: [{ status: "queued", total: 2 }, { status: "running", total: 1 }] };
          }
          return { results: [] };
        },
        async first() {
          statements.push({ sql: this.sql, values: this.values });
          if (this.sql.includes("SET status = 'running'")) {
            if (!claimAvailable) return null;
            claimAvailable = false;
            return { ...task, status: "running" };
          }
          if (this.sql.includes("SELECT status FROM agent_tasks")) return { status: statusAfterExecute || "running" };
          if (this.sql.includes("SELECT * FROM agent_tasks WHERE id = ?")) return { ...task, status: "running" };
          if (this.sql.includes("UPDATE agent_tasks")) {
            const status = this.values[0];
            return { ...task, status, error_message: this.values[2] };
          }
          return null;
        },
        async run() { statements.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
      return statement;
    },
    async batch(items) { statements.push(...items.map(item => ({ sql: item.sql, values: item.values }))); }
  };
  return { DB, statements };
}

test("supervisor health task executes and is persisted as completed", async () => {
  const { DB, statements } = makeDb();
  const result = await processAgentTasks({ DB }, 2);
  assert.equal(result.processed, 1);
  assert.equal(result.tasks[0].status, "completed");
  assert.deepEqual(result.tasks[0].result.counts, { queued: 2, running: 1 });
  assert.ok(statements.some(item => item.values?.includes("task_completed")));
});

test("registered but not enabled task types fail closed", async () => {
  const { DB, statements } = makeDb("prepare_deliverable");
  const result = await processAgentTasks({ DB }, 1);
  assert.equal(result.processed, 1);
  assert.equal(result.tasks[0].status, "failed");
  assert.match(result.tasks[0].error, /not enabled/);
  assert.ok(statements.some(item => item.values?.includes("task_failed")));
});

test("AI opportunity assessments are schema-checked and bounded before use", () => {
  const valid = validateAiOpportunityAssessment({
    score: 81, fit: "high", recommended_offer: "seo_aeo_sprint",
    rationale: "Evidence supports a focused improvement sprint.",
    evidence: ["Homepage audit identified missing metadata.", "AEO readiness score is low."]
  });
  assert.equal(valid.score, 81);
  assert.equal(valid.recommendedOffer, "seo_aeo_sprint");
  assert.equal(valid.evidence.length, 2);
  assert.equal(validateAiOpportunityAssessment({ score: 140, fit: "high", recommended_offer: "website_build" }), null);
  assert.equal(validateAiOpportunityAssessment({ score: 50, fit: "unknown", recommended_offer: "website_build" }), null);
  assert.equal(validateAiOpportunityAssessment({ score: 50, fit: "medium", recommended_offer: "send_email" }), null);
});

test("a task that requests approval remains paused instead of being completed or retried", async () => {
  const { DB, statements } = makeDb("health_check", "waiting_approval");
  const result = await processAgentTasks({ DB }, 1);
  assert.equal(result.processed, 1);
  assert.equal(result.tasks[0].status, "waiting_approval");
  assert.ok(!statements.some(item => item.values?.includes("task_completed")));
  assert.ok(!statements.some(item => item.values?.includes("task_queued")));
});
