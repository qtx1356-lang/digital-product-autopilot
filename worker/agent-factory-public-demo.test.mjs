import test from "node:test";
import assert from "node:assert/strict";
import { resolvePublishedAgentDemo } from "./agent-factory-public-demo.js";

const listing = { id:"listing-1", agent_id:"agent-1", agent_version_id:"version-1", status:"published" };
const version = { id:"version-1", agent_id:"agent-1", version:"0.2.0", snapshot_json:JSON.stringify({
  schema_version:1,
  agent:{id:"agent-1",name:"Research Agent",description:"Researches public information",target_customer:"Small teams"},
  workflow_json:JSON.stringify({workflow_steps:["Collect public sources"],required_inputs:["Question"],limitations:["No external actions"]})
}) };

test("resolves a published listing to its exact immutable version snapshot",()=>{
  const result=resolvePublishedAgentDemo({listing,version});
  assert.equal(result.version,"0.2.0");
  assert.equal(result.agent.name,"Research Agent");
  assert.deepEqual(result.workflow.workflow_steps,["Collect public sources"]);
});
test("rejects unpublished, unpinned, mismatched and malformed versions",()=>{
  assert.throws(()=>resolvePublishedAgentDemo({listing:{...listing,status:"draft"},version}),/published listings/);
  assert.throws(()=>resolvePublishedAgentDemo({listing:{...listing,agent_version_id:null},version}),/pinned/);
  assert.throws(()=>resolvePublishedAgentDemo({listing,version:{...version,id:"other"} }),/pinned/);
  assert.throws(()=>resolvePublishedAgentDemo({listing,version:{...version,snapshot_json:"{"}}),/snapshot is invalid/);
  assert.throws(()=>resolvePublishedAgentDemo({listing,version:{...version,snapshot_json:JSON.stringify({schema_version:1,agent:{id:"other",name:"Bad"},workflow_json:"{}"})}}),/does not match/);
});
