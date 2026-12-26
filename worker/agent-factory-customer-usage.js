const safeText = (value, max = 80) => typeof value === "string" ? value.slice(0,max) : null;
const safeCount = value => {
  const number = Number(value ?? 0);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
};

export function buildCustomerCredentialUsage({ credential, summary = {}, recentRuns = [] } = {}) {
  if (!credential || typeof credential.id !== "string") throw new Error("A customer credential record is required.");
  const maxRuns = safeCount(credential.max_runs);
  const runsUsed = Math.min(maxRuns, safeCount(credential.runs_used));
  const total = safeCount(summary.total);
  const completed = Math.min(total, safeCount(summary.completed));
  const failed = Math.min(total - completed, safeCount(summary.failed));
  const runs = Array.isArray(recentRuns) ? recentRuns.slice(0,10).map(run => ({
    id: safeText(run?.id,80),
    status: ["completed","failed"].includes(run?.status) ? run.status : "unknown",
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
    recent_runs: runs
  };
}

/** Public projection for a customer who authenticates with their own bearer credential. */
export function buildCustomerSelfServiceUsage({ credential, summary = {}, recentRuns = [] } = {}) {
  const full = buildCustomerCredentialUsage({ credential, summary, recentRuns });
  return {
    credential: {
      label: full.credential.label, status: full.credential.status,
      max_runs: full.credential.max_runs, runs_used: full.credential.runs_used,
      remaining_runs: full.credential.remaining_runs, expires_at: full.credential.expires_at,
      last_used_at: full.credential.last_used_at
    },
    usage: full.usage,
    recent_runs: full.recent_runs.map(run => ({
      status: run.status, input_chars: run.input_chars,
      error_code: run.error_code, created_at: run.created_at
    }))
  };
}
