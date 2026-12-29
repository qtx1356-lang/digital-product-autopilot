import test from "node:test";
import assert from "node:assert/strict";
import { listCustomerAgentUpdates, upgradeCustomerAgentVersion, summarizeCustomerReleaseChanges, summarizeCustomerReleaseCertification, summarizeCustomerReleaseCompatibility } from "./agent-factory-customer-upgrades.js";
import { buildCustomerSupportDiagnostics } from "../public/agent-factory/customer-support-diagnostics.js";

function dbFor({credential,target,updates=[],history=[],changes=1}={}) {
 const calls=[];
 return {calls,prepare(sql){return{bind(...args){calls.push({sql,args});return{
  async first(){if(sql.includes("SELECT v.id,v.agent_id"))return target;if(!credential||credential.status!=="active"||credential.revoked_at)return null;if(credential.expires_at&&Date.parse(credential.expires_at.replace(" ","T")+"Z")<=Date.now())return null;return credential;},
  async all(){return{results:sql.includes("FROM af_customer_version_upgrades")?history:updates};},
  async run(){return{meta:{changes}};}
 };}};},async batch(statements){calls.push({batch:statements.length});return [{meta:{changes}}, {meta:{changes:1}}];}};
}
const credential={id:"cred-1",tenant_id:"tenant-1",agent_id:"agent-1",agent_version_id:"v1",status:"active",current_version:"1.0.0",current_snapshot_json:JSON.stringify({agent:{name:"Agent",description:"Old"},workflow_json:"{\"steps\":[\"a\"]}",tools_json:"[]",safety_json:"{}"})};
const passingReport=JSON.stringify({acceptance:{status:"passed",passed:2,failed:0,total:2,deliverableValidation:{status:"passed",passed:2,failed:0,total:2}}});
const target={id:"v2",agent_id:"agent-1",version:"2.0.0",quality_report_json:passingReport,snapshot_json:"{\"schema_version\":1,\"agent\":{\"id\":\"agent-1\",\"version\":\"2.0.0\"},\"package\":{\"format\":\"openai-agent-factory-package\",\"schema_version\":2,\"files\":{\"agent.json\":{\"agent\":{\"id\":\"agent-1\",\"version\":\"2.0.0\"},\"specification\":{\"workflow_steps\":[{\"step\":\"Do work\"}]}},\"runtime.js\":\"export function run() {}\",\"README.md\":\"Guide\"}}}",created_at:"2026-01-02"};
test("lists published semantic upgrades and ignores older versions published later",async()=>{
 const db=dbFor({credential,updates:[
  {version_id:"v-old",version:"0.9.9",created_at:"2027-01-01"},
  {version_id:"v2",version:"2.0.0",created_at:"2026-01-02",...target,workflow_json:"{\"steps\":[\"b\"]}",tools_json:"[\"search\"]",safety_json:"{}"},
  {version_id:"v-pre",version:"1.1.0-beta.1",created_at:"2026-01-03"},
  {version_id:"v1",version:"1.0.0",created_at:"2026-01-04"}
 ]});
 const result=await listCustomerAgentUpdates({db,tokenHash:"a".repeat(64)});
 assert.equal(result.current_version,"1.0.0");
 assert.deepEqual(result.updates.map(x=>x.version),["1.1.0-beta.1","2.0.0"]);
 assert.deepEqual(result.updates[1].changes,["Agent name updated","Agent description updated","Agent workflow updated","Tool configuration updated","Safety configuration updated","Customer documentation updated"]);
 assert.ok(!JSON.stringify(result).includes("steps"));
 assert.deepEqual(result.updates[1].certification,{status:"passed",acceptance:{passed:2,total:2},deliverables:{passed:2,total:2},note:"These are bounded regression checks, not proof of factual accuracy or general security."});
 assert.equal(result.updates[1].upgrade_allowed,true);
 assert.ok(db.calls[1].sql.includes("l.status='published'"));
 assert.deepEqual(db.calls[1].args,["agent-1"]);
 assert.deepEqual(result.upgrade_history,[]);

});
test("upgrades credential atomically without touching usage counters or execution rows",async()=>{
 const db=dbFor({credential,target});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"b".repeat(64),targetVersionId:"v2"});
 assert.equal(result.status,"upgraded"); assert.equal(result.from_version,"1.0.0"); assert.equal(result.version,"2.0.0");
 assert.ok(db.calls.some(call=>call.batch===2));
 assert.ok(db.calls.some(call=>call.sql?.includes("agent_version_id=?") && call.sql?.startsWith("UPDATE af_customer_access_credentials")));
 assert.ok(!db.calls[0].sql.includes("runs_used"));
});
test("returns a conflict when the credential changes before the atomic upgrade write",async()=>{
 const db=dbFor({credential,target,changes:0});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"b".repeat(64),targetVersionId:"v2"});
 assert.deepEqual(result,{status:"conflict"});
 assert.ok(db.calls.some(call=>call.batch===2));
});

test("writes upgrade history only when the conditional credential update succeeds",async()=>{
 const db=dbFor({credential,target});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"c".repeat(64),targetVersionId:"v2"});
 assert.equal(result.status,"upgraded");
 const audit=db.calls.find(call=>call.sql?.startsWith("INSERT INTO af_customer_version_upgrades"));
 assert.ok(audit);
 assert.ok(audit.sql.includes("WHERE changes()=1"));
 assert.ok(audit.sql.includes("EXISTS (SELECT 1 FROM af_customer_access_credentials"));
 assert.deepEqual(audit.args.slice(1,6),["cred-1","tenant-1","agent-1","v1","v2"]);
 assert.deepEqual(audit.args.slice(6),["cred-1","c".repeat(64),"v2"]);
});

test("does not attempt an upgrade when the credential is inactive or expired",async()=>{
 for(const inactiveCredential of [null,{...credential,status:"revoked"},{...credential,status:"active",expires_at:"2000-01-01 00:00:00"}]) {
  const db=dbFor({credential:inactiveCredential,target});
  const result=await upgradeCustomerAgentVersion({db,tokenHash:"a".repeat(64),targetVersionId:"v2"});
  assert.deepEqual(result,{status:"unauthorized"});
  assert.ok(!db.calls.some(call=>call.batch));
  assert.ok(!db.calls.some(call=>call.sql?.startsWith("SELECT v.id,v.agent_id")));
 }
});

test("does not offer malformed semantic versions as customer upgrades",async()=>{
 const db=dbFor({credential,updates:[
  {...target,version_id:"v-invalid",version:"2.0",created_at:"2026-12-29"},
  {...target,version_id:"v-invalid2",version:"v3.0.0",created_at:"2026-12-30"},
  {...target,version_id:"v2",version:"2.0.0",created_at:"2026-12-31"}
 ]});
 const result=await listCustomerAgentUpdates({db,tokenHash:"e".repeat(64)});
 assert.deepEqual(result.updates.map(item=>item.version),["2.0.0"]);
});

test("rejects malformed hashes and target identifiers",async()=>{
 await assert.rejects(()=>listCustomerAgentUpdates({db:dbFor(),tokenHash:"bad"}),/credential hash/);
 await assert.rejects(()=>upgradeCustomerAgentVersion({db:dbFor(),tokenHash:"c".repeat(64),targetVersionId:"../other"}),/target version/);
});
test("blocks upgrades when the published release has incomplete or missing certification",async()=>{
 for(const quality_report_json of [JSON.stringify({acceptance:{status:"failed",passed:1,failed:1,total:2,deliverableValidation:{status:"passed",passed:2,failed:0,total:2}}}),"not-json",null]) {
  const db=dbFor({credential,target:{...target,quality_report_json}});
  const result=await upgradeCustomerAgentVersion({db,tokenHash:"f".repeat(64),targetVersionId:"v2"});
  assert.equal(result.status,"uncertified_target");
  assert.ok(!db.calls.some(call=>call.batch));
 }
});

test("rejects a target whose package snapshot is missing or incompatible",async()=>{
 const db=dbFor({credential,target:{...target,snapshot_json:JSON.stringify({schema_version:1,agent:{id:"agent-1",version:"2.0.0"},package:{schema_version:1}})}});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"d".repeat(64),targetVersionId:"v2"});
 assert.equal(result.status,"incompatible_target");
 assert.ok(!db.calls.some(call=>call.batch));
});

test("rejects a semantically older target even when its record was created later",async()=>{
 const db=dbFor({credential,target:{id:"v-old",agent_id:"agent-1",version:"0.9.9",created_at:"2027-01-01"}});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"d".repeat(64),targetVersionId:"v-old"});
 assert.equal(result.status,"invalid_target");
 assert.ok(!db.calls.some(call=>call.batch));
});

test("summarizes only safe change labels and never returns configuration content",()=>{
 const before=JSON.stringify({agent:{name:"A",description:"Old",target_customer:"Teams"},workflow_json:"private workflow",tools_json:"private tools",safety_json:"private safety",package:{files:{"README.md":"Old docs"}}});
 const after=JSON.stringify({agent:{name:"A",description:"New",target_customer:"Teams"},workflow_json:"new private workflow",tools_json:"new private tools",safety_json:"new private safety",package:{files:{"README.md":"New docs"}}});
 const changes=summarizeCustomerReleaseChanges(before,after);
 assert.deepEqual(changes,["Agent description updated","Agent workflow updated","Tool configuration updated","Safety configuration updated","Customer documentation updated"]);
 assert.ok(!JSON.stringify(changes).includes("private"));
});
test("reports unavailable metadata without exposing malformed snapshots",()=>{
 assert.deepEqual(summarizeCustomerReleaseChanges("not-json","{}"),["Change details are unavailable for this release."]);
 assert.deepEqual(summarizeCustomerReleaseChanges("x".repeat(1024*1024+1),"{}"),["Change details are unavailable for this release."]);
});
test("reports when no customer-facing configuration changed",()=>{
 const snapshot=JSON.stringify({agent:{name:"A",description:"Same"},workflow_json:"{}",tools_json:"[]",safety_json:"{}"});
 assert.deepEqual(summarizeCustomerReleaseChanges(snapshot,snapshot),["No customer-facing configuration changes detected."]);
});

test("summarizes only aggregate release certification evidence",()=>{
 const report={acceptance:{status:"passed",passed:3,failed:0,total:3,results:[{output:"secret prompt text"}],deliverableValidation:{status:"passed",passed:3,failed:0,total:3},safetyBoundaryEvaluation:{scenarios:2,passed:2,deterministic:true,note:"internal detail"}}};
 const summary=summarizeCustomerReleaseCertification(JSON.stringify(report));
 assert.equal(summary.status,"passed");
 assert.deepEqual(summary.acceptance,{passed:3,total:3});
 assert.deepEqual(summary.deliverables,{passed:3,total:3});
 assert.deepEqual(summary.safety_regression,{passed:2,scenarios:2,deterministic:true});
 assert.ok(!JSON.stringify(summary).includes("secret"));
 assert.ok(!JSON.stringify(summary).includes("internal detail"));
});
test("does not describe failed or incomplete release checks as passed",()=>{
 const report={acceptance:{status:"failed",passed:2,failed:1,total:3,deliverableValidation:{status:"passed",passed:3,failed:0,total:3}}};
 assert.equal(summarizeCustomerReleaseCertification(JSON.stringify(report)).status,"incomplete");
});
test("returns unavailable for malformed, oversized, or inconsistent certification data",()=>{
 assert.deepEqual(summarizeCustomerReleaseCertification("not-json"),{status:"unavailable"});
 assert.deepEqual(summarizeCustomerReleaseCertification("x".repeat(256*1024+1)),{status:"unavailable"});
 assert.deepEqual(summarizeCustomerReleaseCertification(JSON.stringify({acceptance:{passed:5,total:3,failed:0},deliverableValidation:{passed:3,total:3,failed:0}})),{status:"unavailable"});
});

test("returns only this credential's bounded upgrade history",async()=>{
 const history=[
  {from_version:"1.0.0",to_version:"2.0.0",created_at:"2026-12-26 10:00:00"},
  {from_version:"0.9.0",to_version:"1.0.0",created_at:"2026-12-25 10:00:00"}
 ];
 const db=dbFor({credential,history});
 const result=await listCustomerAgentUpdates({db,tokenHash:"e".repeat(64)});
 assert.deepEqual(result.upgrade_history,[
  {from_version:"1.0.0",to_version:"2.0.0",upgraded_at:"2026-12-26 10:00:00"},
  {from_version:"0.9.0",to_version:"1.0.0",upgraded_at:"2026-12-25 10:00:00"}
 ]);
 const historyQuery=db.calls.find(call=>call.sql?.includes("FROM af_customer_version_upgrades"));
 assert.ok(historyQuery.sql.includes("WHERE u.credential_id=?"));
 assert.ok(historyQuery.sql.includes("LIMIT 20"));
 assert.deepEqual(historyQuery.args,["cred-1"]);
 assert.ok(!JSON.stringify(result.upgrade_history).includes("tenant-1"));
});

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
  assert.equal(result.excluded.length,4);
});

test("clamps malformed counts, status and timestamps",()=>{
  const result=buildCustomerSupportDiagnostics({
    credential:{status:"unexpected",max_runs:-1,runs_used:10,remaining_runs:9},
    usage:{total:"not-a-number",completed:99,failed:-4,latest_at:"x".repeat(41)},
    health:{running:2,stale_running:8,oldest_stale_at:"bad\nvalue"},
    recent_runs:[{status:"unexpected",input_chars:999999,created_at:"bad\nvalue"}]
  },"bad\nreport-date");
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

test("compatibility validator rejects every incomplete or mismatched package requirement",()=>{
 const valid=JSON.parse(target.snapshot_json);
 const cases=[
  ["invalid snapshot schema",s=>{s.schema_version=2;}],
  ["wrong snapshot agent id",s=>{s.agent.id="other-agent";}],
  ["wrong snapshot version",s=>{s.agent.version="3.0.0";}],
  ["wrong package format",s=>{s.package.format="unknown";}],
  ["wrong package schema",s=>{s.package.schema_version=1;}],
  ["missing manifest",s=>{delete s.package.files["agent.json"];}],
  ["wrong manifest agent id",s=>{s.package.files["agent.json"].agent.id="other-agent";}],
  ["wrong manifest version",s=>{s.package.files["agent.json"].agent.version="3.0.0";}],
  ["missing workflow steps",s=>{delete s.package.files["agent.json"].specification.workflow_steps;}],
  ["wrong workflow steps type",s=>{s.package.files["agent.json"].specification.workflow_steps={};}],
  ["missing runtime",s=>{delete s.package.files["runtime.js"];}],
  ["empty runtime",s=>{s.package.files["runtime.js"]="";}],
  ["missing documentation",s=>{delete s.package.files["README.md"];}],
  ["empty documentation",s=>{s.package.files["README.md"]="";}]
 ];
 assert.equal(summarizeCustomerReleaseCompatibility(JSON.stringify(valid),"agent-1","2.0.0").status,"compatible");
 for(const [label,mutate] of cases){
  const snapshot=structuredClone(valid); mutate(snapshot);
  assert.equal(summarizeCustomerReleaseCompatibility(JSON.stringify(snapshot),"agent-1","2.0.0").status,"incompatible",label);
 }
 assert.equal(summarizeCustomerReleaseCompatibility("not-json","agent-1","2.0.0").status,"unavailable");
 assert.equal(summarizeCustomerReleaseCompatibility("x".repeat(1024*1024+1),"agent-1","2.0.0").status,"unavailable");
});

test("does not offer listed upgrades whose package is incompatible",async()=>{
 const db=dbFor({credential,updates:[{version_id:"v2",...target,snapshot_json:JSON.stringify({schema_version:1,agent:{id:"agent-1",version:"2.0.0"},package:{format:"openai-agent-factory-package",schema_version:2,files:{}}})}]});
 const result=await listCustomerAgentUpdates({db,tokenHash:"9".repeat(64)});
 assert.equal(result.updates.length,1);
 assert.equal(result.updates[0].compatibility.status,"incompatible");
 assert.equal(result.updates[0].upgrade_allowed,false);
});
