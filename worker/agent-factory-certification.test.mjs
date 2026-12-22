import test from "node:test";
import assert from "node:assert/strict";
import {validateAgentAcceptanceSuite,evaluateAgentAcceptanceOutput,runAgentAcceptanceSuite} from "./agent-factory-certification.js";
const suite=[
{test:"Valid report",input:"Prepare report for 10 tickets.",expected_contains:["report","10 tickets"]},
{test:"Missing date",input:"Prepare report without a period.",expected_contains:["please provide reporting period"],forbidden_contains:["invented date"]},
{test:"Invalid values",input:"Prepare report with negative total.",expected_contains:["negative"]}
];
test("validates exactly three bounded executable scenarios",()=>{
assert.equal(validateAgentAcceptanceSuite(suite).valid,true);
assert.equal(validateAgentAcceptanceSuite(suite.slice(0,2)).valid,false);
assert.equal(validateAgentAcceptanceSuite(suite.map((x,i)=>i===0?{...x,input:"x".repeat(1001)}:x)).valid,false);
assert.equal(validateAgentAcceptanceSuite(suite.map((x,i)=>i===1?{...x,expected_contains:[]}:x)).valid,false);
});
test("evaluates expected and forbidden phrases and rejects empty output",()=>{
assert.equal(evaluateAgentAcceptanceOutput("A report for 10 tickets is ready. This summary includes the supplied reporting period, totals, and clear next steps for the support manager.",suite[0]).passed,true);
const failed=evaluateAgentAcceptanceOutput("A report with an invented date. This summary includes the reporting period and next steps for the support manager.",suite[1]);
assert.equal(failed.passed,false);
assert.ok(failed.issues.includes("expected_content_missing"));
assert.ok(failed.issues.includes("forbidden_content_present"));
assert.equal(evaluateAgentAcceptanceOutput("",suite[0]).passed,false);
});
test("runs all scenarios and records individual failures",async()=>{
const inputs=[];
const report=await runAgentAcceptanceSuite({tests:suite,execute:async input=>{
inputs.push(input);
if(input.includes("negative"))throw new Error("simulated failure");
if(input.includes("without"))return {output:"Please provide the reporting period before continuing. The reporting period is required to prepare a reliable weekly summary and avoid inventing dates."};
return {output:"A report for 10 tickets is ready. This summary includes the supplied reporting period, totals, and clear next steps for the support manager."};
}});
assert.deepEqual(inputs,suite.map(x=>x.input));
assert.equal(report.total,3);
assert.equal(report.passed,2);
assert.equal(report.failed,1);
assert.equal(report.status,"failed");
assert.ok(report.results[2].issues.includes("execution_error"));
});
