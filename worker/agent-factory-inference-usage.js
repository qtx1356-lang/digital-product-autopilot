import { AGENT_FACTORY_BUILD_INFERENCE_BUDGET, AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET, AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET } from "./agent-factory-inference-budget.js";
const LIMITS = Object.freeze({
  internal: { calls: AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxCallsPerUtcDay, output_tokens: AGENT_FACTORY_BUILD_INFERENCE_BUDGET.maxOutputTokensPerUtcDay },
  public_demo: { calls: AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET.callsPerUtcDay, output_tokens: AGENT_FACTORY_PUBLIC_DEMO_INFERENCE_BUDGET.outputTokensPerUtcDay },
  customer: { calls: AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.callsPerUtcDay, output_tokens: AGENT_FACTORY_CUSTOMER_INFERENCE_BUDGET.outputTokensPerUtcDay }
});
const BUCKETS = Object.freeze(["internal","public_demo","customer"]);
function safeCount(value) {
  const number = Number(value ?? 0);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}
function utcDay(date) { return date.toISOString().slice(0,10); }
function blankBuckets() {
  return Object.fromEntries(BUCKETS.map(name => [name,{calls:0,output_tokens:0}]));
}
function addRow(buckets,row) {
  const name = BUCKETS.includes(row?.bucket) ? row.bucket : null;
  if (!name) return;
  buckets[name].calls += safeCount(row.calls);
  buckets[name].output_tokens += safeCount(row.output_tokens);
}
function projectBucket(name,usage) {
  const limit = LIMITS[name], calls = safeCount(usage.calls), outputTokens = safeCount(usage.output_tokens);
  return {
    calls, output_tokens:outputTokens, limit_calls:limit.calls, limit_output_tokens:limit.output_tokens,
    remaining_calls:Math.max(0,limit.calls-calls), remaining_output_tokens:Math.max(0,limit.output_tokens-outputTokens),
    calls_percent:Math.min(100,Math.round(calls/limit.calls*100)),
    output_tokens_percent:Math.min(100,Math.round(outputTokens/limit.output_tokens*100))
  };
}
function totals(buckets) {
  return BUCKETS.reduce((sum,name) => ({
    calls:sum.calls+buckets[name].calls, output_tokens:sum.output_tokens+buckets[name].output_tokens
  }),{calls:0,output_tokens:0});
}
/** Safe owner-facing projection of the append-only inference reservation ledger. */
export function buildAgentFactoryInferenceUsage({rows=[],now=new Date()}={}) {
  const timestamp = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(timestamp.getTime())) throw new Error("A valid usage reporting date is required.");
  const history = [];
  for (let offset=6;offset>=0;offset--) {
    const date = new Date(Date.UTC(timestamp.getUTCFullYear(),timestamp.getUTCMonth(),timestamp.getUTCDate()-offset));
    const day = utcDay(date), buckets = blankBuckets();
    for (const row of Array.isArray(rows)?rows:[]) if (row?.budget_day === day) addRow(buckets,row);
    const projected = Object.fromEntries(BUCKETS.map(name=>[name,projectBucket(name,buckets[name])]));
    history.push({day,buckets:projected,total:totals(buckets)});
  }
  const today = history[history.length-1], sevenDayBuckets = blankBuckets();
  for (const day of history) for (const name of BUCKETS) {
    sevenDayBuckets[name].calls += day.buckets[name].calls;
    sevenDayBuckets[name].output_tokens += day.buckets[name].output_tokens;
  }
  const nextMidnight = new Date(Date.UTC(timestamp.getUTCFullYear(),timestamp.getUTCMonth(),timestamp.getUTCDate()+1));
  return {
    timezone:"UTC", current_day:utcDay(timestamp), reset_at_utc:nextMidnight.toISOString(), today,
    last_7_days:{buckets:Object.fromEntries(BUCKETS.map(name=>[name,{calls:sevenDayBuckets[name].calls,output_tokens:sevenDayBuckets[name].output_tokens}])),total:totals(sevenDayBuckets)},
    history,
    note:"Output-token figures are reserved ceilings, not exact provider-billed tokens or monetary cost. Internal, public-demo and customer pools are isolated."
  };
}
