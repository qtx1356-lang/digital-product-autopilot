import test from "node:test";
import assert from "node:assert/strict";
import { decodeCustomerExecutionCursor, encodeCustomerExecutionCursor } from "./agent-factory-customer-pagination.js";
test("round-trips a stable timestamp and execution id",()=>{
 const row={created_at:"2026-12-24 10:20:30",id:"run_abc-123"};
 assert.deepEqual(decodeCustomerExecutionCursor(encodeCustomerExecutionCursor(row)),{createdAt:row.created_at,id:row.id});
});
test("rejects malformed, oversized and unsafe cursors",()=>{
 for(const value of ["","a~b","x".repeat(501),"%E0%A4%A~id","2026-99-99 10:20:30~id","2026-12-24 10:20:30~bad/id"]) assert.equal(decodeCustomerExecutionCursor(value),null);
 assert.equal(encodeCustomerExecutionCursor({created_at:"invalid",id:"id"}),null);
});
