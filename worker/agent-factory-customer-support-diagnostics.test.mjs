import test from "node:test";
import assert from "node:assert/strict";
import { buildCustomerSupportDiagnostics } from "../public/agent-factory/customer-support-diagnostics.js";

test("creates a bounded customer support report from allow-listed aggregate fields",()=>{
  const result=buildCustomerSupportDiagnostics({
    credential:{status:"active",max_runs:100,runs_used:25,remaining_runs:75,id:"credential-secret",token:"af_live_secret"},
    usage:{total:9,completed:7,failed:2,latest_at:"2026-12-28T00:00:00Z",agent_id:"agent-secret"},
    health:{total:9,completed:7,failed:2,running:1,stale_running:3,latest_at:"2026-12-28T00:00:00Z",oldest_stale_at:"2026-12-27T23:40:00Z"},
    recent_runs:[{status:"failed",input_chars:5000,created_at:"2026-12-28T00:00:00Z",id:"run-secret",input:"private prompt",output:"private answer",error_code:"secret-error"}]
  },"2026-12-28T01:00:00Z");
  assert.equal(result.report_type,"agent_factory_customer_support_diagnostics");
  assert.equal(result.quota.remaining_runs,75);
  assert.equal(result.execution_health.running_over_15_minutes,1);
  assert.equal(result.recent_runs[0].input_length,4000);
  assert.equal(result.recent_runs[0].status,"failed");
  const serialized=JSON.stringify(result);
  for(const secret of ["af_live_secret","credential-secret","agent-secret","run-secret","private prompt","private answer","secret-error"]) assert.equal(serialized.includes(secret),false);
  assert.deepEqual(result.excluded.length,5);
});

test("clamps malformed counts, status and timestamps",()=>{
  const result=buildCustomerSupportDiagnostics({
    credential:{status:"unexpected",max_runs:-1,runs_used:10,remaining_runs:9},
    usage:{total:"not-a-number",completed:99,failed:-4,latest_at:"x".repeat(41)},
    health:{running:2,stale_running:8,oldest_stale_at:"bad\\nvalue"},
    recent_runs:[{status:"unexpected",input_chars:999999,created_at:"bad\\nvalue"}]
  },"bad\\nreport-date");
  assert.equal(result.credential_status,"unknown");
  assert.equal(result.quota.max_runs,0);
  assert.equal(result.quota.runs_used,0);
  assert.equal(result.usage.total,0);
  assert.equal(result.usage.latest_at,null);
  assert.equal(result.execution_health.running_over_15_minutes,2);
  assert.equal(result.execution_health.oldest_running_over_15_minutes_at,null);
  assert.equal(result.recent_runs[0].status,"unknown");
  assert.equal(result.recent_runs[0].input_length,4000);
  assert.equal(result.recent_runs[0].created_at,null);
  assert.equal(result.generated_at,null);
});

test("limits recent runs to ten",()=>{
  const result=buildCustomerSupportDiagnostics({recent_runs:Array.from({length:15},()=>({status:"completed"}))});
  assert.equal(result.recent_runs.length,10);
});
