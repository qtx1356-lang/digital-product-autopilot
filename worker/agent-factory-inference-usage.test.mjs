import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryInferenceUsage } from "./agent-factory-inference-usage.js";

test("projects isolated daily inference pools and remaining capacity",()=>{
  const now=new Date("2027-01-01T12:00:00.000Z");
  const result=buildAgentFactoryInferenceUsage({now,rows:[
    {budget_day:"2027-01-01",bucket:"internal",calls:7,output_tokens:7000},
    {budget_day:"2027-01-01",bucket:"public_demo",calls:3,output_tokens:2400},
    {budget_day:"2027-01-01",bucket:"customer",calls:11,output_tokens:13200},
    {budget_day:"2026-12-31",bucket:"internal",calls:2,output_tokens:1800}
  ]});
  assert.equal(result.current_day,"2027-01-01");
  assert.equal(result.today.buckets.internal.calls,7);
  assert.equal(result.today.buckets.internal.remaining_calls,19);
  assert.equal(result.today.buckets.internal.remaining_output_tokens,20600);
  assert.equal(result.today.buckets.public_demo.calls_percent,25);
  assert.equal(result.today.buckets.customer.output_tokens_percent,6);
  assert.deepEqual(result.today.total,{calls:21,output_tokens:22600});
  assert.deepEqual(result.last_7_days.total,{calls:23,output_tokens:24400});
  assert.deepEqual(result.last_7_days.buckets.internal,{calls:9,output_tokens:8800});
  assert.equal(result.history.length,7);
  assert.equal(result.reset_at_utc,"2027-01-02T00:00:00.000Z");
});
test("ignores unknown buckets and clamps malformed or negative counters",()=>{
  const result=buildAgentFactoryInferenceUsage({now:"2027-01-01T23:59:00Z",rows:[
    {budget_day:"2027-01-01",bucket:"internal",calls:-3,output_tokens:"bad"},
    {budget_day:"2027-01-01",bucket:"public_demo",calls:999,output_tokens:999999},
    {budget_day:"2027-01-01",bucket:"unknown",calls:50,output_tokens:50}
  ]});
  assert.equal(result.today.buckets.internal.calls,0);
  assert.equal(result.today.buckets.public_demo.calls,999);
  assert.equal(result.today.buckets.public_demo.calls_percent,100);
  assert.equal(result.today.total.calls,999);
  assert.equal(JSON.stringify(result).includes("unknown"),false);
});
test("rejects invalid report dates and tolerates absent rows",()=>{
  assert.throws(()=>buildAgentFactoryInferenceUsage({now:"not-a-date"}),/valid usage reporting date/);
  const result=buildAgentFactoryInferenceUsage({now:new Date("2027-01-01T00:00:00Z")});
  assert.equal(result.today.total.calls,0);
  assert.equal(result.last_7_days.total.output_tokens,0);
});

test("uses UTC day boundaries even when the caller supplies a local offset",()=>{
  const result=buildAgentFactoryInferenceUsage({now:"2027-01-02T00:15:00+05:30"});
  assert.equal(result.current_day,"2027-01-01");
  assert.equal(result.reset_at_utc,"2027-01-02T00:00:00.000Z");
});
