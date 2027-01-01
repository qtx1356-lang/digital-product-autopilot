import test from "node:test";
import assert from "node:assert/strict";
import { buildCustomerCredentialUsage, buildCustomerSelfServiceUsage } from "./agent-factory-customer-usage.js";
import { buildCustomerSelfServiceHistory } from "./agent-factory-customer-history.js";

const credential = {
  id:"credential-1",agent_id:"agent-1",agent_version_id:"version-1",label:"Customer API",
  status:"active",max_runs:100,runs_used:17,expires_at:null,created_at:"2026-12-01T00:00:00Z",
  last_used_at:"2026-12-25T00:00:00Z",revoked_at:null,tenant_id:"must-not-leak"
};

test("returns safe customer credential quota and execution summary without tenant or token data", () => {
  const result=buildCustomerCredentialUsage({
    credential,
    summary:{total:12,completed:10,failed:2,latest_at:"2026-12-25T00:00:00Z"},
    recentRuns:[{id:"run-1",status:"failed",input_chars:25,error_text:"sandbox_timeout",created_at:"2026-12-25T00:00:00Z",output_json:"secret"}]
  });
  assert.equal(result.credential.remaining_runs,83);
  assert.equal(result.credential.runs_used,17);
  assert.equal(result.usage.total,12);
  assert.equal(result.usage.completed,10);
  assert.equal(result.usage.failed,2);
  assert.equal(result.recent_runs[0].error_code,"sandbox_timeout");
  assert.equal("tenant_id" in result.credential,false);
  assert.equal("token" in result.credential,false);
  assert.equal("output_json" in result.recent_runs[0],false);
});

test("clamps invalid counts, unknown statuses and recent execution rows", () => {
  const result=buildCustomerCredentialUsage({
    credential:{...credential,max_runs:10,runs_used:999,status:"unexpected"},
    summary:{total:-2,completed:50,failed:50},
    recentRuns:Array.from({length:14},(_,i)=>({id:String(i),status:"running",input_chars:99999,error_text:"x".repeat(200)}))
  });
  assert.equal(result.credential.runs_used,10);
  assert.equal(result.credential.remaining_runs,0);
  assert.equal(result.credential.status,"unknown");
  assert.equal(result.usage.total,0);
  assert.equal(result.usage.completed,0);
  assert.equal(result.recent_runs.length,10);
  assert.equal(result.recent_runs[0].status,"running");
  assert.equal(result.recent_runs[0].input_chars,4000);
  assert.equal(result.recent_runs[0].error_code.length,64);
});

test("requires a credential identity", () => {
  assert.throws(()=>buildCustomerCredentialUsage({credential:null}),/required/);
});

test("self-service projection exposes only the credential owner's safe usage summary", () => {
  const result=buildCustomerSelfServiceUsage({
    credential,
    summary:{total:12,completed:10,failed:2,latest_at:"2026-12-25T00:00:00Z"},
    health:{total:12,completed:10,failed:2,running:2,stale_running:1,latest_at:"2026-12-25T00:00:00Z",oldest_stale_at:"2026-12-24T23:40:00Z"},
    recentRuns:[{id:"private-run-id",status:"completed",input_chars:40,error_text:null,created_at:"2026-12-25T00:00:00Z",output_json:"private output"}]
  });
  assert.deepEqual(Object.keys(result.credential).sort(),["expires_at","label","last_used_at","max_runs","remaining_runs","runs_used","status"].sort());
  assert.equal(result.credential.remaining_runs,83);
  assert.equal(result.usage.total,12);
  assert.deepEqual(result.health,{total:12,completed:10,failed:2,running:2,stale_running:1,latest_at:"2026-12-25T00:00:00Z",oldest_stale_at:"2026-12-24T23:40:00Z"});
  assert.equal(result.recent_runs[0].status,"completed");
  assert.equal("id" in result.recent_runs[0],false);
  assert.equal("tenant_id" in result,false);
  assert.equal(JSON.stringify(result).includes("private output"),false);
  assert.equal(JSON.stringify(result).includes("agent-1"),false);
});

test("customer health projection clamps counts and exposes no execution identifiers", () => {
  const result=buildCustomerSelfServiceUsage({
    credential,
    health:{total:4,completed:2,failed:1,running:1,stale_running:9,latest_at:"x".repeat(50),oldest_stale_at:"2026-12-25T00:00:00Z"}
  });
  assert.equal(result.health.stale_running,1);
  assert.equal(result.health.latest_at,"x".repeat(40));
  assert.equal(result.health.oldest_stale_at,"2026-12-25T00:00:00Z");
  assert.equal(JSON.stringify(result).includes("credential-1"),false);
  assert.equal(JSON.stringify(result).includes("agent-1"),false);
});


test("customer history returns bounded allow-listed metadata and never exposes IDs or raw errors", () => {
  const result=buildCustomerSelfServiceHistory({rows:[
    {id:"private-run-id",status:"failed",input_chars:99999,error_text:"execution_timeout",created_at:"2026-12-28T01:00:00Z",output_json:"private output"},
    {id:"another-id",status:"completed",input_chars:42,error_text:"provider response with private data",created_at:"2026-12-28T00:00:00Z"}
  ]});
  assert.equal(result.length,2);
  assert.deepEqual(result[0],{status:"failed",input_chars:4000,created_at:"2026-12-28T01:00:00Z",diagnostic:"The execution exceeded its runtime deadline."});
  assert.equal(result[1].diagnostic,null);
  assert.equal(JSON.stringify(result).includes("private-run-id"),false);
  assert.equal(JSON.stringify(result).includes("provider response"),false);
  assert.equal(JSON.stringify(result).includes("private output"),false);
});

test("self-service usage reports only the credential's own daily inference allowance",()=>{
  const result=buildCustomerSelfServiceUsage({
    credential,
    dailyInferenceUsage:{calls:17,output_tokens:20400,reset_at_utc:"2026-12-26T00:00:00.000Z"}
  });
  assert.deepEqual(result.daily_inference,{
    calls_used:17,calls_limit:50,calls_remaining:33,
    output_tokens_reserved:20400,output_tokens_limit:60000,output_tokens_remaining:39600,
    reset_at_utc:"2026-12-26T00:00:00.000Z",
    note:"Shows this credential's own daily allowance. Shared service capacity may also affect availability."
  });
  assert.equal(JSON.stringify(result).includes("credential-1"),false);
  assert.equal(JSON.stringify(result).includes("agent-1"),false);
});

test("self-service daily inference usage clamps malformed counts and never reports negative remaining capacity",()=>{
  const result=buildCustomerSelfServiceUsage({
    credential,
    dailyInferenceUsage:{calls:999,output_tokens:-1,reset_at_utc:"x".repeat(100)}
  });
  assert.equal(result.daily_inference.calls_used,999);
  assert.equal(result.daily_inference.calls_remaining,0);
  assert.equal(result.daily_inference.output_tokens_reserved,0);
  assert.equal(result.daily_inference.output_tokens_remaining,60000);
  assert.equal(result.daily_inference.reset_at_utc,"x".repeat(40));
});
