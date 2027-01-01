export const AGENT_FACTORY_BUILD_INFERENCE_BUDGET = Object.freeze({
  callsPerBuildAttempt: 13,
  outputTokensPerBuildAttempt: 13_800,
  maxCallsPerUtcDay: 26,
  maxOutputTokensPerUtcDay: 27_600
});

function boundedInteger(value, fallback, maximum) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? Math.min(number, maximum) : fallback;
}

export async function reserveAgentFactoryBuildInferenceBudget({
  db,
  reservationKey,
  buildRunId,
  attemptNumber,
  agentId,
  now = new Date(),
  limits = AGENT_FACTORY_BUILD_INFERENCE_BUDGET
} = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("Agent Factory inference budget database is unavailable.");
  for (const [label, value] of [["reservation key", reservationKey], ["build run ID", buildRunId], ["agent ID", agentId]]) {
    if (typeof value !== "string" || !value.trim() || value.length > 160) throw new Error("A valid " + label + " is required for inference budget reservation.");
  }
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > 2) throw new Error("Build attempt number must be between 1 and 2.");
  const timestamp = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(timestamp.getTime())) throw new Error("Inference budget date is invalid.");
  const budgetDay = timestamp.toISOString().slice(0, 10);
  const calls = boundedInteger(limits.callsPerBuildAttempt, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.callsPerBuildAttempt, 100);
  const outputTokens = boundedInteger(limits.outputTokensPerBuildAttempt, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.outputTokensPerBuildAttempt, 100_000);
  const maxCalls = boundedInteger(limits.maxCallsPerUtcDay, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxCallsPerUtcDay, 10_000);
  const maxOutputTokens = boundedInteger(limits.maxOutputTokensPerUtcDay, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxOutputTokensPerUtcDay, 10_000_000);
  if (calls > maxCalls || outputTokens > maxOutputTokens) {
    return { reserved: false, reason: "build_attempt_exceeds_daily_budget", budgetDay, calls, outputTokens, maxCalls, maxOutputTokens };
  }

  const existing = await db.prepare(
    "SELECT reservation_key,build_run_id,attempt_number,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (existing) {
    return { reserved: true, reused: true, budgetDay: existing.budget_day, calls: Number(existing.reserved_calls), outputTokens: Number(existing.reserved_output_tokens) };
  }

  // A single conditional INSERT is the concurrency boundary: overlapping cron invocations
  // cannot reserve more than the UTC-day ceilings, even when they race on separate isolates.
  const inserted = await db.prepare(
    "INSERT INTO af_inference_budget_reservations (reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) " +
    "SELECT ?,?,?,?,?,?,? " +
    "WHERE (SELECT COALESCE(SUM(reserved_calls),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id NOT LIKE 'customer:%' AND agent_id!='system:public_demo') + ? <= ? " +
    "AND (SELECT COALESCE(SUM(reserved_output_tokens),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id NOT LIKE 'customer:%' AND agent_id!='system:public_demo') + ? <= ? " +
    "ON CONFLICT(reservation_key) DO NOTHING"
  ).bind(
    reservationKey, buildRunId, attemptNumber, agentId, budgetDay, calls, outputTokens,
    budgetDay, calls, maxCalls,
    budgetDay, outputTokens, maxOutputTokens
  ).run();

  const saved = await db.prepare(
    "SELECT reservation_key,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (saved) {
    return { reserved: true, reused: Number(inserted?.meta?.changes || 0) === 0, budgetDay: saved.budget_day, calls: Number(saved.reserved_calls), outputTokens: Number(saved.reserved_output_tokens) };
  }

  const usage = await db.prepare(
    "SELECT COALESCE(SUM(reserved_calls),0) AS calls,COALESCE(SUM(reserved_output_tokens),0) AS output_tokens FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id NOT LIKE 'customer:%' AND agent_id!='system:public_demo'"
  ).bind(budgetDay).first();
  return {
    reserved: false,
    reason: "daily_budget_exhausted",
    budgetDay,
    calls: Number(usage?.calls || 0),
    outputTokens: Number(usage?.output_tokens || 0),
    maxCalls,
    maxOutputTokens
  };
}


const AUXILIARY_INFERENCE_BUDGETS = Object.freeze({
  research_score: 350,
  promotion_draft: 900
});

/**
 * Reserve a single bounded, non-build inference call against the same daily
 * D1 ledger as agent builds. The legacy build_run_id/agent_id columns are
 * populated with namespaced system identifiers; no user-controlled values
 * are used as SQL identifiers.
 */
export async function reserveAgentFactoryAuxiliaryInferenceBudget({
  db,
  operationType,
  operationId,
  now = new Date()
} = {}) {
  if (!Object.prototype.hasOwnProperty.call(AUXILIARY_INFERENCE_BUDGETS, operationType)) {
    throw new Error("Unsupported Agent Factory auxiliary inference operation.");
  }
  if (typeof operationId !== "string" || !operationId.trim() || operationId.length > 100) {
    throw new Error("A valid auxiliary inference operation ID is required.");
  }
  const timestamp = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(timestamp.getTime())) throw new Error("Inference budget date is invalid.");
  const budgetDay = timestamp.toISOString().slice(0, 10);
  const operationKey = "aux:" + budgetDay + ":" + operationType + ":" + operationId;
  return reserveAgentFactoryBuildInferenceBudget({
    db,
    reservationKey: operationKey,
    buildRunId: operationKey,
    attemptNumber: 1,
    agentId: "system:" + operationType,
    now: timestamp,
    limits: {
      callsPerBuildAttempt: 1,
      outputTokensPerBuildAttempt: AUXILIARY_INFERENCE_BUDGETS[operationType],
      maxCallsPerUtcDay: AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxCallsPerUtcDay,
      maxOutputTokensPerUtcDay: AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxOutputTokensPerUtcDay
    }
  });
}


export const AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET = Object.freeze({
  callsPerUtcDay: 12,
  outputTokensPerUtcDay: 9_600
});

/**
 * Keep anonymous marketplace demos in their own daily bucket. Public traffic
 * must not consume the internal build/research/promotion allowance. The D1
 * conditional INSERT is the cross-isolate concurrency boundary; reservations
 * remain charged after failed or interrupted model calls.
 */
export async function reserveAgentFactoryPublicDemoBudget({
  db,
  operationId,
  now = new Date(),
  limits = AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET
} = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("Agent Factory public demo budget database is unavailable.");
  if (typeof operationId !== "string" || !operationId.trim() || operationId.length > 100) {
    throw new Error("A valid public demo operation ID is required.");
  }
  const timestamp = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(timestamp.getTime())) throw new Error("Public demo budget date is invalid.");
  const budgetDay = timestamp.toISOString().slice(0, 10);
  const maxCalls = boundedInteger(limits.callsPerUtcDay, AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET.callsPerUtcDay, 10_000);
  const maxOutputTokens = boundedInteger(limits.outputTokensPerUtcDay, AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET.outputTokensPerUtcDay, 10_000_000);
  const bucket = "system:public_demo";
  const reservationKey = "public-demo:" + budgetDay + ":" + operationId;
  const existing = await db.prepare(
    "SELECT reservation_key,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (existing) {
    return { reserved:true, reused:true, budgetDay:existing.budget_day, calls:Number(existing.reserved_calls), outputTokens:Number(existing.reserved_output_tokens) };
  }

  const inserted = await db.prepare(
    "INSERT INTO af_inference_budget_reservations (reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) " +
    "SELECT ?,?,?,?,?,?,? " +
    "WHERE (SELECT COALESCE(SUM(reserved_calls),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?) + 1 <= ? " +
    "AND (SELECT COALESCE(SUM(reserved_output_tokens),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?) + 800 <= ? " +
    "ON CONFLICT(reservation_key) DO NOTHING"
  ).bind(
    reservationKey,reservationKey,1,bucket,budgetDay,1,800,
    budgetDay,bucket,maxCalls,
    budgetDay,bucket,maxOutputTokens
  ).run();
  const saved = await db.prepare(
    "SELECT reservation_key,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (saved) {
    return { reserved:true, reused:Number(inserted?.meta?.changes || 0)===0, budgetDay:saved.budget_day, calls:Number(saved.reserved_calls), outputTokens:Number(saved.reserved_output_tokens) };
  }
  const usage = await db.prepare(
    "SELECT COALESCE(SUM(reserved_calls),0) AS calls,COALESCE(SUM(reserved_output_tokens),0) AS output_tokens FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?"
  ).bind(budgetDay,bucket).first();
  return {
    reserved:false,
    reason:"public_demo_daily_budget_exhausted",
    budgetDay,
    calls:Number(usage?.calls || 0),
    outputTokens:Number(usage?.output_tokens || 0),
    maxCalls,
    maxOutputTokens
  };
}


export const AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET = Object.freeze({
  callsPerCredentialPerUtcDay: 50,
  outputTokensPerCredentialPerUtcDay: 60_000,
  callsPerUtcDay: 200,
  outputTokensPerUtcDay: 240_000,
  outputTokensPerExecution: 1_200
});

/**
 * Reserve customer portable-runtime inference in a dedicated customer pool.
 * Both a per-credential ceiling and an aggregate customer ceiling are checked
 * in one conditional D1 INSERT, so concurrent Worker isolates cannot overspend.
 * Customer reservations never count against internal builds or public demos.
 */
export async function reserveAgentFactoryCustomerExecutionBudget({
  db, credentialId, operationId, now = new Date(),
  limits = AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET
} = {}) {
  if (!db || typeof db.prepare !== "function") throw new Error("Agent Factory customer inference budget database is unavailable.");
  if (typeof credentialId !== "string" || !credentialId.trim() || credentialId.length > 100) {
    throw new Error("A valid customer credential ID is required.");
  }
  if (typeof operationId !== "string" || !operationId.trim() || operationId.length > 100) {
    throw new Error("A valid customer execution operation ID is required.");
  }
  const timestamp = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(timestamp.getTime())) throw new Error("Customer inference budget date is invalid.");
  const budgetDay = timestamp.toISOString().slice(0, 10);
  const callsPerCredential = boundedInteger(limits.callsPerCredentialPerUtcDay, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.callsPerCredentialPerUtcDay, 10_000);
  const tokensPerCredential = boundedInteger(limits.outputTokensPerCredentialPerUtcDay, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.outputTokensPerCredentialPerUtcDay, 10_000_000);
  const callsPerDay = boundedInteger(limits.callsPerUtcDay, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.callsPerUtcDay, 100_000);
  const tokensPerDay = boundedInteger(limits.outputTokensPerUtcDay, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.outputTokensPerUtcDay, 100_000_000);
  const outputTokens = boundedInteger(limits.outputTokensPerExecution, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.outputTokensPerExecution, 100_000);
  if (outputTokens > tokensPerCredential || outputTokens > tokensPerDay || callsPerCredential < 1 || callsPerDay < 1) {
    return { reserved:false, reason:"customer_execution_exceeds_daily_budget", budgetDay, calls:0, outputTokens:0, maxCalls:callsPerDay, maxOutputTokens:tokensPerDay };
  }
  const bucket = "customer:" + credentialId;
  const reservationKey = "customer-run:" + budgetDay + ":" + credentialId + ":" + operationId;
  const existing = await db.prepare(
    "SELECT reservation_key,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (existing) {
    return { reserved:true, reused:true, budgetDay:existing.budget_day, calls:Number(existing.reserved_calls), outputTokens:Number(existing.reserved_output_tokens) };
  }
  const inserted = await db.prepare(
    "INSERT INTO af_inference_budget_reservations (reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) " +
    "SELECT ?,?,?,?,?,?,? " +
    "WHERE (SELECT COALESCE(SUM(reserved_calls),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id LIKE 'customer:%') + 1 <= ? " +
    "AND (SELECT COALESCE(SUM(reserved_output_tokens),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id LIKE 'customer:%') + ? <= ? " +
    "AND (SELECT COALESCE(SUM(reserved_calls),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?) + 1 <= ? " +
    "AND (SELECT COALESCE(SUM(reserved_output_tokens),0) FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?) + ? <= ? " +
    "ON CONFLICT(reservation_key) DO NOTHING"
  ).bind(
    reservationKey,reservationKey,1,bucket,budgetDay,1,outputTokens,
    budgetDay,callsPerDay,
    budgetDay,outputTokens,tokensPerDay,
    budgetDay,bucket,callsPerCredential,
    budgetDay,bucket,outputTokens,tokensPerCredential
  ).run();
  const saved = await db.prepare(
    "SELECT reservation_key,budget_day,reserved_calls,reserved_output_tokens FROM af_inference_budget_reservations WHERE reservation_key=? LIMIT 1"
  ).bind(reservationKey).first();
  if (saved) {
    return { reserved:true, reused:Number(inserted?.meta?.changes || 0)===0, budgetDay:saved.budget_day, calls:Number(saved.reserved_calls), outputTokens:Number(saved.reserved_output_tokens) };
  }
  const usage = await db.prepare(
    "SELECT COALESCE(SUM(reserved_calls),0) AS calls,COALESCE(SUM(reserved_output_tokens),0) AS output_tokens FROM af_inference_budget_reservations WHERE budget_day=? AND agent_id=?"
  ).bind(budgetDay,bucket).first();
  return {
    reserved:false,
    reason:"customer_daily_inference_budget_exhausted",
    budgetDay,
    calls:Number(usage?.calls || 0),
    outputTokens:Number(usage?.output_tokens || 0),
    maxCalls:callsPerCredential,
    maxOutputTokens:tokensPerCredential
  };
}
