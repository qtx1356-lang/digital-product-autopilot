import test from "node:test";
import assert from "node:assert/strict";
import { resolvePublishedAgentProduct } from "./agent-factory-marketplace.js";

const listing = {
  id:"listing-1", slug:"research-helper", agent_id:"agent-1", agent_version_id:"version-1",
  status:"published", title:"Research Helper", summary:"Find and organize public information.",
  one_time_price_minor:120000, monthly_price_minor:0, currency:"INR", published_at:"2026-12-23"
};
const version = {
  id:"version-1", agent_id:"agent-1", version:"0.2.0",
  snapshot_json:JSON.stringify({
    schema_version:1,
    agent:{id:"agent-1",name:"Research Helper",description:"A research assistant",target_customer:"Small businesses"},
    workflow_json:JSON.stringify({
      product_summary:"Research and summarize public sources.",
      workflow_steps:[{step:"Clarify the question",action:"Identify the research objective."},{step:"Collect sources",output:"A source-backed summary."}],
      required_inputs:["Research question"],
      limitations:["Cannot access private accounts."],
      forbidden_actions:["Do not send messages."],
      human_approval_points:["Review before external sharing."],
      data_handling:["Do not submit confidential data."],
      allowed_tools:[{name:"public_web_search",purpose:"Search public pages",permission:"read_only"}]
    })
  })
};

test("returns safe product details from the exact published immutable version",()=>{
  const result=resolvePublishedAgentProduct({listing,version});
  assert.equal(result.title,"Research Helper");
  assert.equal(result.version,"0.2.0");
  assert.equal(result.version_id,"version-1");
  assert.equal(result.one_time_price_minor,120000);
  assert.equal(result.workflow_steps.length,2);
  assert.deepEqual(result.required_inputs,["Research question"]);
  assert.deepEqual(result.limitations,["Cannot access private accounts."]);
  assert.equal(result.allowed_tools[0].permission,"read_only");
  assert.match(result.demo_endpoint,/versions\/0\.2\.0\/demo$/);
  assert.equal("snapshot_json" in result,false);
});
test("rejects drafts and mismatched immutable versions",()=>{
  assert.throws(()=>resolvePublishedAgentProduct({listing:{...listing,status:"draft"},version}),/published listings/);
  assert.throws(()=>resolvePublishedAgentProduct({listing,version:{...version,id:"other"}}),/pinned/);
});
