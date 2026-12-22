import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryExecutionContract } from "./agent-factory-executors.js";

test("builds an evidence-calibrated SEO and AEO audit contract", () => {
  const result = buildAgentFactoryExecutionContract({ name:"SEO and AEO Audit Agent", category:"Marketing" }, { workflow_steps:[{ step:"Review content" }], required_inputs:["Page URL"] });
  assert.equal(result.templateId,"seo-aeo-audit");
  assert.ok(result.sections.includes("AEO and answer-readiness findings"));
  assert.match(result.instruction,/Do not claim rankings/);
  assert.match(result.instruction,/Page URL/);
});

test("builds separate conversion, app planning and research contracts", () => {
  assert.equal(buildAgentFactoryExecutionContract({ name:"Website Conversion Audit" }).templateId,"website-conversion-audit");
  assert.equal(buildAgentFactoryExecutionContract({ name:"Mobile App Planner" }).templateId,"app-requirements-planner");
  assert.equal(buildAgentFactoryExecutionContract({ name:"Competitor Research" }).templateId,"business-research");
});

test("returns defensive section copies and defaults unknown agents to research", () => {
  const first = buildAgentFactoryExecutionContract({ name:"Unclassified helper" });
  first.sections.pop();
  const second = buildAgentFactoryExecutionContract({ name:"Unclassified helper" });
  assert.equal(second.templateId,"business-research");
  assert.equal(second.sections.length,6);
});

test("contract forbids unsupported claims and requires unknowns to be disclosed", () => {
  const result = buildAgentFactoryExecutionContract({ name:"Website Audit" });
  assert.match(result.instruction,/unknown/i);
  assert.match(result.instruction,/Do not claim browsing/);
  assert.match(result.instruction,/hypotheses/);
});
