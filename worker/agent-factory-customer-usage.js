import { AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET } from "./agent-factory-inference-budget.js";
const safeText = (value, max = 80) => typeof value === "string" ? value.slice(0,max) : null;
const safeCount = value => {
  const number = Number(value ?? 0);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
};

export function buildCustomerCredentialUsage({ credential, summary = {}, recentRuns = [], health = {} } = {}) {
  if (!credential || typeof credential.id !== "string") throw new Error("A customer credential record is required.");
  const maxRuns = safeCount(credential.max_runs);
  const runsUsed = Math.min(maxRuns, safeCount(credential.runs_used));
  const total = safeCount(summary.total);
  const completed = Math.min(total, safeCount(summary.completed));
  const failed = Math.min(total - completed, safeCount(summary.failed));
  const runs = Array.isArray(recentRuns) ? recentRuns.slice(0,10).map(run => ({
    id: safeText(run?.id,80),
    status: ["running","completed","failed"].includes(run?.status) ? run.status : "unknown",
    input_chars: Math.min(4000,safeCount(run?.input_chars)),
    error_code: safeText(run?.error_text,64),
    created_at: safeText(run?.created_at,40)
  })) : [];
  return {
    credential: {
      id: safeText(credential.id,80),
      agent_id: safeText(credential.agent_id,100),
      agent_version_id: safeText(credential.agent_version_id,100),
      label: safeText(credential.label,80),
      status: ["active","revoked"].includes(credential.status) ? credential.status : "unknown",
      max_runs: maxRuns,
      runs_used: runsUsed,
      remaining_runs: Math.max(0,maxRuns-runsUsed),
      expires_at: safeText(credential.expires_at,40),
      created_at: safeText(credential.created_at,40),
      last_used_at: safeText(credential.last_used_at,40),
      revoked_at: safeText(credential.revoked_at,40)
    },
    usage: {
      total,
      completed,
      failed,
      latest_at: safeText(summary.latest_at,40)
    },
    recent_runs: runs,
    health: {
      total: safeCount(health.total),
      completed: safeCount(health.completed),
      failed: safeCount(health.failed),
      running: safeCount(health.running),
      stale_running: Math.min(safeCount(health.running),safeCount(health.stale_running)),
      latest_at: safeText(health.latest_at,40),
      oldest_stale_at: safeText(health.oldest_stale_at,40)
    }
  };
}

/** Public projection for a customer who authenticates with their own bearer credential. */
export function buildCustomerSelfServiceUsage({ credential, summary = {}, recentRuns = [], health = {}, dailyInferenceUsage = {} } = {}) {
  const full = buildCustomerCredentialUsage({ credential, summary, recentRuns, health });
  return {
    credential: {
      label: full.credential.label, status: full.credential.status,
      max_runs: full.credential.max_runs, runs_used: full.credential.runs_used,
      remaining_runs: full.credential.remaining_runs, expires_at: full.credential.expires_at,
      last_used_at: full.credential.last_used_at
    },
    usage: full.usage,
    daily_inference: (() => {
      const callsLimit = AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.callsPerCredentialPerUtcDay;
      const tokensLimit = AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.outputTokensPerCredentialPerUtcDay;
      const callsUsed = safeCount(dailyInferenceUsage.calls);
      const tokensReserved = safeCount(dailyInferenceUsage.output_tokens);
      return {
        calls_used:callsUsed,
        calls_limit:callsLimit,
        calls_remaining:Math.max(0,callsLimit-callsUsed),
        output_tokens_reserved:tokensReserved,
        output_tokens_limit:tokensLimit,
        output_tokens_remaining:Math.max(0,tokensLimit-tokensReserved),
        reset_at_utc:safeText(dailyInferenceUsage.reset_at_utc,40),
        note:"Shows this credential's own daily allowance. Shared service capacity may also affect availability."
      };
    })(),
    health: full.health,
    recent_runs: full.recent_runs.map(run => ({
      status: run.status, input_chars: run.input_chars,
      created_at: run.created_at
    }))
  };
}
