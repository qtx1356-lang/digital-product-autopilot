import test from "node:test";
import assert from "node:assert/strict";
import { buildCustomerSupportDiagnostics } from "./customer-support-diagnostics.js";

test("support diagnostics include bounded daily inference usage without private identifiers",()=>{
  const report=buildCustomerSupportDiagnostics({
    credential:{id:"private-credential",agent_id:"private-agent",status:"active",max_runs:100,runs_used:4,remaining_runs:96},
    daily_inference:{calls_used:12,calls_limit:50,calls_remaining:38,output_tokens_reserved:14400,output_tokens_limit:60000,output_tokens_remaining:45600,reset_at_utc:"2027-01-02T00:00:00.000Z"},
    usage:{total:4,completed:3,failed:1},
    recent_runs:[{id:"private-run",status:"failed",input_chars:40,created_at:"2027-01-01T00:00:00Z"}]
  });
  assert.deepEqual(report.daily_inference,{
    calls_used:12,calls_limit:50,calls_remaining:38,
    output_tokens_reserved:14400,output_tokens_limit:60000,output_tokens_remaining:45600,
    reset_at_utc:"2027-01-02T00:00:00.000Z"
  });
  assert.equal(JSON.stringify(report).includes("private-credential"),false);
  assert.equal(JSON.stringify(report).includes("private-agent"),false);
  assert.equal(JSON.stringify(report).includes("private-run"),false);
});

test("support diagnostics clamp invalid daily inference counters",()=>{
  const report=buildCustomerSupportDiagnostics({
    daily_inference:{calls_used:-1,calls_limit:50,calls_remaining:999,output_tokens_reserved:"bad",output_tokens_limit:60000,output_tokens_remaining:60000,reset_at_utc:"x".repeat(80)}
  });
  assert.equal(report.daily_inference.calls_used,0);
  assert.equal(report.daily_inference.calls_remaining,999);
  assert.equal(report.daily_inference.output_tokens_reserved,0);
  assert.equal(report.daily_inference.reset_at_utc,"x".repeat(40));
});
