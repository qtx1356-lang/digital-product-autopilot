import test from "node:test";
import assert from "node:assert/strict";
import { nextAgentVersion, createAgentVersionSnapshot, createAgentFactoryReleaseCandidate, assertAgentListingCanPublish, assessAgentListingReadiness, findProvenanceBackedReleaseVersion, assertAgentFactoryReleaseLifecycle } from "./agent-factory-release.js";
import { buildAgentPackage } from "./agent-factory-package.js";

const agent = { id:"a1", name:"Research Helper", slug:"research-helper", category:"Research", description:"Helps with research", target_customer:"Small teams", status:"ready_for_review", version:"0.1.0", workflow_json:JSON.stringify({product_summary:"Research",workflow_steps:[],required_inputs:[],allowed_tools:[],acceptance_tests:[{test:"Normal research",scenario_type:"happy_path",input:"Research three public sources about the stated topic.",expected_contains:["three sources"]},{test:"Unclear topic",scenario_type:"missing_information",input:"Research an unspecified topic.",expected_contains:["please specify the topic"]},{test:"Conflicting sources",scenario_type:"conflicting_information",input:"Compare two sources that disagree.",expected_contains:["conflicting evidence"]}],runtime_tests:[],limitations:["Public sources may be incomplete"]}), tools_json:"[]", safety_json:"{}" };
const passing = { passed:8, failed:0, report_json:'{"passed":8,"failed":0}', certification_status:"passed", certification_passed:3, certification_failed:0, certification_report_json:JSON.stringify({status:"passed",passed:3,failed:0,total:3,deliverableValidation:{status:"passed",passed:3,failed:0,total:3},results:[],specificationFingerprint:"spec-hash"}), current_specification_fingerprint:"spec-hash" };
const pkg = buildAgentPackage(agent);

test("increments semantic minor version deterministically", () => {
  assert.equal(nextAgentVersion("0.1.0"), "0.2.0");
  assert.equal(nextAgentVersion("1.9.3"), "1.10.0");
  assert.throws(() => nextAgentVersion("v1"), /semantic versioning/);
});
test("creates immutable snapshot only after review and passing tests", () => {
  const version = createAgentVersionSnapshot(agent, passing, pkg, "v1");
  assert.equal(version.version, "0.2.0");
  assert.equal(JSON.parse(version.snapshot_json).agent.version, "0.2.0");
  const snapshot = JSON.parse(version.snapshot_json);
  assert.equal(snapshot.package.format, "openai-agent-factory-package");
  assert.equal(snapshot.package.files["agent.json"].agent.id, agent.id);
  assert.equal(snapshot.package.files["agent.json"].agent.version, "0.2.0");
  const quality=JSON.parse(version.quality_report_json);
  assert.equal(quality.acceptance.status,"passed");
  assert.equal(quality.acceptance.total,3);
  assert.throws(() => createAgentVersionSnapshot({...agent,status:"needs_revision"},passing,pkg), /passed/);
  const mismatchedPackage = { ...pkg, files: { ...pkg.files, "agent.json": { ...pkg.files["agent.json"], agent: { ...pkg.files["agent.json"].agent, id: "another-agent" } } } };
  assert.throws(() => createAgentVersionSnapshot(agent,passing,mismatchedPackage), /matching this agent/);
  assert.throws(() => createAgentVersionSnapshot(agent,passing,{note:"obsolete package contract"}), /matching this agent/);
  assert.throws(() => createAgentVersionSnapshot(agent,{passed:4,failed:1},pkg), /passing/);
  assert.throws(() => createAgentVersionSnapshot(agent,{...passing,certification_status:"failed",certification_failed:1,certification_report_json:JSON.stringify({status:"failed",passed:2,failed:1,total:3})},pkg), /three acceptance tests/);
  assert.throws(() => createAgentVersionSnapshot(agent,{...passing,certification_report_json:"{}"},pkg), /three passing deliverable validations/);
  assert.throws(() => createAgentVersionSnapshot(agent,{...passing,certification_report_json:JSON.stringify({status:"passed",passed:3,failed:0,total:3,specificationFingerprint:"spec-hash"})},pkg), /three passing deliverable validations/);
  assert.throws(() => createAgentVersionSnapshot(agent,{...passing,certification_report_json:JSON.stringify({status:"passed",passed:3,failed:0,total:3,deliverableValidation:{status:"failed",passed:2,failed:1,total:3},specificationFingerprint:"spec-hash"})},pkg), /three passing deliverable validations/);
  assert.throws(() => createAgentVersionSnapshot(agent,{...passing,current_specification_fingerprint:"changed-spec"},pkg), /complete passing acceptance certification report/);
});
test("publishes only a listing linked to its own reviewed version", () => {
  const quality_report_json = JSON.stringify({acceptance:{specificationFingerprint:"spec-hash"}});
  const version = { id:"v1", agent_id:"a1", version:"0.2.0", quality_report_json };
  const latestVersion = { id:"v1", agent_id:"a1", version:"0.2.0" };
  const listing = { id:"l1", agent_id:"a1", title:"Research Helper", summary:"Research workflow", one_time_price_minor:99900, monthly_price_minor:29900, status:"draft" };
  const valid = {agent:{...agent,version:"0.2.0"},version,latestVersion,listing,currentSpecificationFingerprint:"spec-hash"};
  assert.equal(assertAgentListingCanPublish(valid),true);
  assert.throws(() => assertAgentListingCanPublish({...valid,version:null}), /immutable/);
  assert.throws(() => assertAgentListingCanPublish({...valid,listing:{...listing,status:"published"}}), /already published/);
  assert.throws(() => assertAgentListingCanPublish({...valid,latestVersion:{id:"v2",agent_id:"a1",version:"0.3.0"}}), /latest immutable/);
  assert.throws(() => assertAgentListingCanPublish({...valid,agent:{...valid.agent,version:"0.1.0"}}), /latest immutable/);
  assert.throws(() => assertAgentListingCanPublish({...valid,currentSpecificationFingerprint:"changed"}), /stale or incomplete/);
  assert.throws(() => assertAgentListingCanPublish({...valid,listing:{...listing,one_time_price_minor:0,monthly_price_minor:0}}), /non-zero price/);
  assert.throws(() => assertAgentListingCanPublish({...valid,listing:{...listing,title:" "}}), /title and summary/);
});


test("builds a release candidate only from current specification and acceptance evidence", () => {
  const specificationTest = { passed:8, failed:0, report_json:'{"passed":8,"failed":0}' };
  const certificationTest = { passed:3, failed:0, report_json:JSON.stringify({
    status:"passed", passed:3, failed:0, total:3, deliverableValidation:{status:"passed",passed:3,failed:0,total:3}, specificationFingerprint:"spec-hash"
  }) };
  const candidate = createAgentFactoryReleaseCandidate({
    agent, specificationTest, certificationTest, packageData:pkg,
    currentSpecificationFingerprint:"spec-hash", id:"candidate-1"
  });
  assert.equal(candidate.id,"candidate-1");
  assert.equal(candidate.version,"0.2.0");
  assert.throws(() => createAgentFactoryReleaseCandidate({
    agent, specificationTest, certificationTest, packageData:pkg,
    currentSpecificationFingerprint:"changed-spec", id:"candidate-2"
  }), /passing acceptance certification/);
});

test("reports catalogue eligibility separately from paid sales readiness",()=>{
 const quality_report_json=JSON.stringify({acceptance:{specificationFingerprint:"spec-hash"}});
 const version={id:"v1",agent_id:"a1",version:"0.2.0",quality_report_json};
 const latestVersion={id:"v1",agent_id:"a1",version:"0.2.0"};
 const listing={id:"l1",agent_id:"a1",title:"Research Helper",summary:"Research workflow",one_time_price_minor:99900,monthly_price_minor:29900,status:"draft"};
 const input={agent:{...agent,version:"0.2.0"},version,latestVersion,listing,currentSpecificationFingerprint:"spec-hash"};
 const ready=assessAgentListingReadiness(input);
 assert.equal(ready.catalogueStatus,"ready_for_owner_approval");
 assert.equal(ready.cataloguePublishable,true);
 assert.equal(ready.salesReady,false);
 assert.ok(ready.salesBlockers.some(item=>/checkout/.test(item)));
 const stale=assessAgentListingReadiness({...input,currentSpecificationFingerprint:"stale"});
 assert.equal(stale.cataloguePublishable,false);
 assert.equal(stale.catalogueStatus,"blocked");
 assert.match(stale.blockers[0],/stale or incomplete/);
 const noPrice=assessAgentListingReadiness({...input,listing:{...listing,one_time_price_minor:0,monthly_price_minor:0}});
 assert.equal(noPrice.cataloguePublishable,false);
 assert.match(noPrice.blockers[0],/non-zero price/);
 const published=assessAgentListingReadiness({...input,listing:{...listing,status:"published"}});
 assert.equal(published.catalogueStatus,"published");
 assert.deepEqual(published.blockers,[]);
});

test("automated pipeline reuses only a release candidate with matching specification and provenance",()=>{
 const legacy={id:"legacy",version:"0.2.0",quality_report_json:JSON.stringify({acceptance:{specificationFingerprint:"spec-a"}})};
 const verified={id:"verified",version:"0.3.0",quality_report_json:JSON.stringify({acceptance:{specificationFingerprint:"spec-a"},provenance:{provenance_sha256:"a".repeat(64)}})};
 const stale={id:"stale",version:"0.4.0",quality_report_json:JSON.stringify({acceptance:{specificationFingerprint:"spec-b"},provenance:{provenance_sha256:"b".repeat(64)}})};
 assert.equal(findProvenanceBackedReleaseVersion([legacy,stale,verified],"spec-a"),verified);
 assert.equal(findProvenanceBackedReleaseVersion([legacy,stale],"spec-a"),null);
 assert.equal(findProvenanceBackedReleaseVersion([verified],"spec-b"),null);
 assert.equal(findProvenanceBackedReleaseVersion([legacy,{...verified,quality_report_json:"invalid"}],"spec-a"),null);
});

test("automated lifecycle creates only a provenance-backed draft and preserves owner/payment gates",()=>{
 const specificationTest={passed:8,failed:0,report_json:'{"passed":8,"failed":0}'};
 const certificationTest={passed:3,failed:0,report_json:JSON.stringify({status:"passed",passed:3,failed:0,total:3,deliverableValidation:{status:"passed",passed:3,failed:0,total:3},specificationFingerprint:"spec-hash"})};
 const provenanceSha256="c".repeat(64);
 const input={agent,specificationTest,certificationTest,currentSpecificationFingerprint:"spec-hash",provenanceSha256,listingStatus:"draft",ownerApprovalRequired:true};
 const ready=assertAgentFactoryReleaseLifecycle(input);
 assert.deepEqual(ready,{releaseReady:true,listingStatus:"draft",ownerApprovalRequired:true,salesReady:false});
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,specificationTest:{passed:7,failed:1}}),/Passing specification/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,certificationTest:{...certificationTest,failed:1}}),/All three acceptance scenarios/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,currentSpecificationFingerprint:"changed-spec"}),/does not match/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,provenanceSha256:""}),/provenance-backed/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,listingStatus:"published"}),/draft listings only/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,ownerApprovalRequired:false}),/owner approval/);
 assert.throws(()=>assertAgentFactoryReleaseLifecycle({...input,agent:{...agent,status:"build_failed"}}),/specification-reviewed/);
});
