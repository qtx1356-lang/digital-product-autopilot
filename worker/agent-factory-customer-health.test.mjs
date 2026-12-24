import test from "node:test";
import assert from "node:assert/strict";
import { summarizeCustomerExecutionHealth } from "./agent-factory-customer-health.js";
test("summarizes recognized statuses, stale running executions, and latest activity", () => {
  assert.deepEqual(summarizeCustomerExecutionHealth([
    {status:"completed",count:4,latest_at:"2026-12-24 10:00:00"},
    {status:"failed",count:2,latest_at:"2026-12-24 11:00:00"},
    {status:"running",count:3,stale_count:2,oldest_stale_at:"2026-12-24 08:00:00",latest_at:"2026-12-24 09:00:00"},
    {status:"unknown",count:99,latest_at:"2099-01-01"}
  ]), {total:108,completed:4,failed:2,running:3,stale_running:2,latest_at:"2099-01-01",oldest_stale_at:"2026-12-24 08:00:00"});
});
test("ignores malformed counts and bounds timestamp values", () => {
  assert.deepEqual(summarizeCustomerExecutionHealth([
    {status:"failed",count:-1,latest_at:"2099-01-01"},
    {status:"completed",count:1.5,latest_at:"2099-01-01"},
    {status:"completed",count:3,latest_at:"x".repeat(41)},
    {status:"running",count:2,stale_count:-1,oldest_stale_at:"x".repeat(41)}
  ]), {total:3,completed:3,failed:0,running:0,stale_running:0,latest_at:null,oldest_stale_at:null});
});
test("handles absent or non-array rows", () => {
  assert.deepEqual(summarizeCustomerExecutionHealth(null), {total:0,completed:0,failed:0,running:0,stale_running:0,latest_at:null,oldest_stale_at:null});
});
