import test from "node:test";
import assert from "node:assert/strict";
import { resolvePublishedAgentProduct } from "./agent-factory-marketplace.js";
import { normalizeAgentFactoryCommercialTerms } from "./agent-factory-commercial-terms.js";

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
      commercial_terms:{license:"Business use allowed.",support:"Email support.",updates:"Maintenance updates included.",refunds:"Refund requests reviewed individually.",cancellation:"Cancel before renewal.",data:"Inputs deleted after 30 days."},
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
  assert.equal(result.commercial_terms.license,"Business use allowed.");
  assert.equal(result.commercial_terms.data,"Inputs deleted after 30 days.");
  assert.equal(result.buyer_readiness.checks.licenseTermsDisclosed,true);
  assert.equal(result.buyer_readiness.checks.subscriptionCancellationDisclosed,true);
  assert.match(result.demo_endpoint,/versions\/0\.2\.0\/demo$/);
  assert.equal("snapshot_json" in result,false);
});
test("rejects drafts and mismatched immutable versions",()=>{
  assert.throws(()=>resolvePublishedAgentProduct({listing:{...listing,status:"draft"},version}),/published listings/);
  assert.throws(()=>resolvePublishedAgentProduct({listing,version:{...version,id:"other"}}),/pinned/);
});

test("reports buyer-facing operational disclosures without blocking published product details",()=>{
  const result=resolvePublishedAgentProduct({listing,version});
  assert.deepEqual(result.buyer_readiness,{
    advisoryOnly:true,
    checks:{
      productSummaryPresent:true,
      workflowStepsPresent:true,
      requiredInputsDisclosed:true,
      limitationsDisclosed:true,
      approvalPointsDisclosed:true,
      dataHandlingDisclosed:true,
      toolPermissionsDisclosed:true,
      pricingDisclosed:true,
      licenseTermsDisclosed:true,
      supportPolicyDisclosed:true,
      updatePolicyDisclosed:true,
      refundPolicyDisclosed:true,
      subscriptionCancellationDisclosed:true,
      customerDataPolicyDisclosed:true
    },
    completedChecks:14,
    totalChecks:14,
    status:"details_disclosed"
  });
  const sparseVersion={...version,snapshot_json:JSON.stringify({
    schema_version:1,
    agent:{id:"agent-1",name:"Research Helper",description:"A research assistant",target_customer:"Small businesses"},
    workflow_json:JSON.stringify({allowed_tools:[{name:"unknown_tool",purpose:"Unknown permission",permission:"unrestricted"}]})
  })};
  const sparse=resolvePublishedAgentProduct({listing,version:sparseVersion});
  assert.equal(sparse.buyer_readiness.status,"some_details_missing");
  assert.equal(sparse.buyer_readiness.advisoryOnly,true);
  assert.equal(sparse.buyer_readiness.checks.toolPermissionsDisclosed,false);
  assert.equal(sparse.title,"Research Helper");
});


test("normalizes owner-provided commercial terms to a bounded allow-list", () => {
  const result=normalizeAgentFactoryCommercialTerms({
    license:" Business use allowed. ",
    support:"Email support within two business days.",
    updates:"Bug fixes for the purchased major version.",
    refunds:"Refund requests reviewed within 7 days.",
    cancellation:"Cancel from account settings before the next billing date.",
    data:"Task inputs are retained for 30 days, then deleted.",
    unknown:"must not pass through"
  });
  assert.equal(result.license,"Business use allowed.");
  assert.equal(result.support,"Email support within two business days.");
  assert.equal("unknown" in result,false);
  assert.equal(normalizeAgentFactoryCommercialTerms({license:"x".repeat(1400)}).license.length,1200);
  assert.equal(normalizeAgentFactoryCommercialTerms({license:"a"+String.fromCharCode(0)+"b"}).license,"ab");
  assert.deepEqual(normalizeAgentFactoryCommercialTerms(null),{license:"",support:"",updates:"",refunds:"",cancellation:"",data:""});
});
