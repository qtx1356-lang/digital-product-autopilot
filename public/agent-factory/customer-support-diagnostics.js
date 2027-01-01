const count = value => {
  const n=Number(value ?? 0);
  return Number.isSafeInteger(n) && n>=0 ? n : 0;
};
const timestamp = value => typeof value==="string" && value.length<=40 && !/[\r\n\0]/.test(value) ? value : null;
const status = value => ["active","revoked","running","completed","failed","unknown"].includes(value) ? value : "unknown";

export function buildCustomerSupportDiagnostics(data={}, generatedAt=new Date().toISOString()) {
  const credential=data.credential||{}, usage=data.usage||{}, health=data.health||{};
  const runs=Array.isArray(data.recent_runs)?data.recent_runs.slice(0,10):[];
  return {
    report_type:"agent_factory_customer_support_diagnostics",
    report_version:1,
    generated_at:timestamp(generatedAt),
    scope:"Customer-provided aggregate diagnostics; not a server log or security incident record.",
    credential_status:status(credential.status),
    quota:{
      max_runs:count(credential.max_runs),
      runs_used:Math.min(count(credential.max_runs),count(credential.runs_used)),
      remaining_runs:Math.min(count(credential.max_runs),count(credential.remaining_runs))
    },
    daily_inference:(()=>{
      const daily=data.daily_inference||{};
      return {
        calls_used:count(daily.calls_used),
        calls_limit:count(daily.calls_limit),
        calls_remaining:Math.min(count(daily.calls_limit),count(daily.calls_remaining)),
        output_tokens_reserved:count(daily.output_tokens_reserved),
        output_tokens_limit:count(daily.output_tokens_limit),
        output_tokens_remaining:Math.min(count(daily.output_tokens_limit),count(daily.output_tokens_remaining)),
        reset_at_utc:timestamp(daily.reset_at_utc)
      };
    })(),
    usage:{
      total:count(usage.total),
      completed:count(usage.completed),
      failed:count(usage.failed),
      latest_at:timestamp(usage.latest_at)
    },
    execution_health:{
      total:count(health.total),
      completed:count(health.completed),
      failed:count(health.failed),
      running:count(health.running),
      running_over_15_minutes:Math.min(count(health.running),count(health.stale_running)),
      latest_at:timestamp(health.latest_at),
      oldest_running_over_15_minutes_at:timestamp(health.oldest_stale_at)
    },
    recent_runs:runs.map(run=>({
      status:status(run?.status),
      input_length:Math.min(4000,count(run?.input_chars)),
      created_at:timestamp(run?.created_at)
    })),
    excluded:["access credentials and tokens","agent, tenant and execution identifiers","task text and agent responses","raw errors, request headers and personal contact details"],
    sharing_note:"Review this report before sharing it with the product owner. It is copied locally only and is not uploaded automatically."
  };
}
