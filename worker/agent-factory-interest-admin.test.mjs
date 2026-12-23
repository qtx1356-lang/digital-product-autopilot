import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketplaceInterestStatus } from "./agent-factory-interest-admin.js";
test("allows explicit notification and unsubscribe transitions",()=>{
 assert.equal(normalizeMarketplaceInterestStatus("notified"),"notified");
 assert.equal(normalizeMarketplaceInterestStatus("unsubscribed"),"unsubscribed");
});
test("rejects pending and arbitrary states",()=>{
 for(const value of ["pending","sent","queued","deleted","",null,{},["notified"]]) assert.throws(()=>normalizeMarketplaceInterestStatus(value),/supported interest status/);
});
