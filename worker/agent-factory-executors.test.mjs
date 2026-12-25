import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryExecutionContract, validateAgentFactoryDeliverable, buildAgentFactoryRepairFeedback, executeAgentFactoryWithSingleRepair } from "./agent-factory-executors.js";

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


test("deliverable quality gate detects missing required sections", () => {
  const contract = buildAgentFactoryExecutionContract({ name:"SEO and AEO Audit Agent" });
  const result = validateAgentFactoryDeliverable("# Scope and evidence reviewed\nSome findings.", contract, []);
  assert.equal(result.status, "needs_review");
  assert.ok(result.missingSections.includes("SEO findings"));
  assert.ok(result.issues.includes("required_sections_missing"));
  assert.equal(result.structuralOnly, true);
});

test("deliverable quality gate passes a complete structured deliverable", () => {
  const contract = buildAgentFactoryExecutionContract({ name:"App Requirements Planner" });
  const output = contract.sections.map(section => "## " + section + "\nValidated content for this section with assumptions clearly marked.").join("\n\n") + "\n\nSource: https://research.example.org/spec";
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://research.example.org/spec" } }]);
  assert.equal(result.status, "structure_passed");
  assert.deepEqual(result.missingSections, []);
});

test("deliverable quality gate flags empty output and deduplicates source URLs", () => {
  const contract = buildAgentFactoryExecutionContract({ name:"Business Research Agent" });
  assert.ok(validateAgentFactoryDeliverable("", contract).issues.includes("empty_output"));
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are separated with sufficient detail.").join("\n");
  const result = validateAgentFactoryDeliverable(output, contract, [
    { result: { url:"https://example.com/source" } },
    { result: { url:"https://example.com/source" } }
  ]);
  assert.equal(result.sourceCount, 1);
  assert.equal(result.sourceUrls[0], "https://example.com/source");
});


test("deliverable quality gate flags missing and out-of-order sections", () => {
  const contract = buildAgentFactoryExecutionContract({ name:"SEO and AEO Audit Agent" });
  const complete = contract.sections.map(section => "## " + section + "\nA sufficiently detailed section with evidence limits and clear next steps.").join("\n\n");
  const reversed = contract.sections.slice().reverse().map(section => "## " + section + "\nA sufficiently detailed section with evidence limits and clear next steps.").join("\n\n");
  const result = validateAgentFactoryDeliverable(reversed, contract, []);
  assert.equal(result.status, "needs_review");
  assert.ok(result.issues.includes("required_sections_out_of_order"));
  assert.deepEqual(result.missingSections, []);
  assert.ok(validateAgentFactoryDeliverable(complete, contract, []).outOfOrderSections.length === 0);
});

test("deliverable quality gate flags duplicate required headings", () => {
  const contract = buildAgentFactoryExecutionContract({ name:"Business Research Agent" });
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated.").join("\n\n");
  const duplicate = output + "\n\n## " + contract.sections[0] + "\nRepeated section.";
  assert.ok(validateAgentFactoryDeliverable(duplicate, contract).issues.includes("duplicate_required_sections"));
});


test("research deliverables require cited URLs that match safe URLs returned by tools", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const sections = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n");
  const missing = validateAgentFactoryDeliverable(sections, contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(missing.status, "needs_review");
  assert.ok(missing.issues.includes("source_evidence_missing_or_unmatched"));
  assert.equal(missing.sourceEvidenceStatus, "missing_or_unmatched_tool_evidence");

  const unmatched = validateAgentFactoryDeliverable(sections + "\n\nSource: https://invented.example.org/page", contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(unmatched.verifiedSourceUrls.length, 0);
  assert.deepEqual(unmatched.unmatchedOutputSourceUrls, ["https://invented.example.org/page"]);

  const matched = validateAgentFactoryDeliverable(sections + "\n\nSource: https://sources.example.org/report", contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(matched.status, "structure_passed");
  assert.deepEqual(matched.verifiedSourceUrls, ["https://sources.example.org/report"]);
  assert.equal(matched.sourceEvidenceStatus, "matched_tool_evidence");
});

test("rejects unsafe or malformed URLs cited in deliverables", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "SEO and AEO Audit Agent" });
  const output = contract.sections.map(section => "## " + section + "\nObserved evidence and limitations are explained with enough detail.").join("\n\n") + "\n\nSource: javascript://example.org/attack";
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://public.example.org/page" } }]);
  assert.equal(result.status, "needs_review");
  assert.ok(result.issues.includes("source_evidence_missing_or_unmatched"));
  assert.ok(result.issues.includes("unsafe_or_malformed_output_source_url"));
});

test("does not require research citations for app planning templates", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "App Requirements Planner" });
  const output = contract.sections.map(section => "## " + section + "\nAssumptions and unknowns are identified with enough detail for review.").join("\n\n");
  const result = validateAgentFactoryDeliverable(output, contract, []);
  assert.equal(result.status, "structure_passed");
  assert.equal(result.evidenceRequired, false);
  assert.equal(result.sourceEvidenceStatus, "not_required_for_template");
});


test("repair feedback is bounded and contains only validator-derived fields", () => {
  const feedback=buildAgentFactoryRepairFeedback({
    issues:["required_sections_missing","untrusted_prompt_injection"],
    missingSections:["Evidence and source links"],
    sourceUrls:["https://safe.example.org/report"],
    arbitrarySecret:"must not appear"
  });
  assert.match(feedback,/required_sections_missing/);
  assert.match(feedback,/https:\/\/safe\.example\.org\/report/);
  assert.doesNotMatch(feedback,/untrusted_prompt_injection|must not appear/);
  assert.ok(feedback.length<=1600);
});

test("executes exactly one correction attempt and validates against combined run evidence", async () => {
  const contract=buildAgentFactoryExecutionContract({name:"Business Research Agent"});
  const url="https://sources.example.org/report";
  const valid=contract.sections.map(section=>"## "+section+"\nEvidence, inference and unknowns are separated with enough detail for review.").join("\n\n")+"\n\nSource: "+url;
  let calls=0;
  const result=await executeAgentFactoryWithSingleRepair({
    input:"Research the market.",
    contract,
    run:async (_input,options)=>{
      calls++;
      if(calls===1) return {output:"An incomplete first draft.",toolResults:[{result:[{url}]}]};
      assert.match(options.revisionFeedback,/required_sections_missing/);
      return {output:valid,toolResults:[]};
    }
  });
  assert.equal(calls,2);
  assert.equal(result.repairAttempts,1);
  assert.equal(result.validation.status,"structure_passed");
  assert.deepEqual(result.toolResults,[{result:[{url}]}]);
  assert.equal(result.initialValidation.status,"needs_review");
});

test("does not retry passing deliverables and never performs more than one repair", async () => {
  const contract=buildAgentFactoryExecutionContract({name:"App Requirements Planner"});
  const valid=contract.sections.map(section=>"## "+section+"\nAssumptions and unknowns are identified with enough detail for review.").join("\n\n");
  let calls=0;
  const pass=await executeAgentFactoryWithSingleRepair({input:"Plan an app.",contract,run:async()=>{calls++;return {output:valid,toolResults:[]};}});
  assert.equal(calls,1);
  assert.equal(pass.repairAttempts,0);
  const fail=await executeAgentFactoryWithSingleRepair({input:"Plan an app.",contract,run:async()=>{calls++;return {output:"Still incomplete.",toolResults:[]};}});
  assert.equal(calls,3);
  assert.equal(fail.repairAttempts,1);
  assert.equal(fail.validation.status,"needs_review");
});

test("research evidence matching accepts tracking and fragment variants without weakening page identity", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const sections = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n");
  const toolUrl = "https://sources.example.org/report?utm_source=search&edition=2#overview";
  const citedUrl = "https://sources.example.org/report?edition=2&fbclid=tracking";
  const matched = validateAgentFactoryDeliverable(sections + "\n\nSource: " + citedUrl, contract, [{ result: { url: toolUrl } }]);
  assert.equal(matched.status, "structure_passed");
  assert.deepEqual(matched.verifiedSourceUrls, [citedUrl]);
  assert.deepEqual(matched.unmatchedOutputSourceUrls, []);

  const differentPage = validateAgentFactoryDeliverable(sections + "\n\nSource: https://sources.example.org/report?edition=3", contract, [{ result: { url: toolUrl } }]);
  assert.equal(differentPage.status, "needs_review");
  assert.equal(differentPage.verifiedSourceUrls.length, 0);
  assert.equal(differentPage.unmatchedOutputSourceUrls.length, 1);
});

test("flags required Markdown sections that contain only headings or thin placeholder text", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "App Requirements Planner" });
  const output = contract.sections.map((section,index) => "## " + section + "\n" + (index === 2 ? "TBD." : "This section contains substantive planning detail, assumptions, boundaries, and actionable context for the intended audience.")).join("\n\n");
  const result = validateAgentFactoryDeliverable(output, contract, []);
  assert.equal(result.status, "needs_review");
  assert.deepEqual(result.thinSections, ["Functional requirements"]);
  assert.ok(result.issues.includes("required_sections_too_thin"));
  const feedback = buildAgentFactoryRepairFeedback(result);
  assert.match(feedback,/Functional requirements/);
  assert.match(feedback,/at least 40 characters/);
});

test("reports citation proximity as an advisory without changing the structural gate", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const longClaim = "The observed competitor positioning indicates a potential gap in onboarding clarity and product comparison. This is an interpretation of the supplied page content, not a measured market outcome or verified customer preference.";
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n") +
    "\n\n" + longClaim +
    "\n\nSources: https://sources.example.org/report";
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(result.status, "structure_passed");
  assert.equal(result.citationProximity.advisoryOnly, true);
  assert.equal(result.citationProximity.substantiveParagraphs, 1);
  assert.equal(result.citationProximity.paragraphsWithoutInlineSourceLink, 1);
  assert.equal(result.issues.includes("citation_proximity_low"), false);
});

test("counts an inline source link near substantive narrative without asserting claim support", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const narrative = "The observed competitor positioning indicates a potential gap in onboarding clarity and product comparison. This is an interpretation of the supplied page content, not a measured market outcome or verified customer preference. https://sources.example.org/report";
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n") + "\n\n" + narrative;
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(result.citationProximity.substantiveParagraphs, 1);
  assert.equal(result.citationProximity.paragraphsWithInlineSourceLink, 1);
  assert.equal(result.citationProximity.status, "all_assessed_paragraphs_have_verified_links");
  assert.equal(result.status, "structure_passed");
});
test("separates run-matched citation links from unmatched links in substantive paragraphs", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const narrative = "The observed competitor positioning indicates a potential gap in onboarding clarity and product comparison. This is an interpretation of the supplied page content, not a measured market outcome or verified customer preference. ";
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n") +
    "\n\n" + narrative + "https://sources.example.org/report?utm_source=writer" +
    "\n\n" + narrative + "https://unseen.example.org/claim";
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(result.citationProximity.substantiveParagraphs, 2);
  assert.equal(result.citationProximity.paragraphsWithInlineSourceLink, 2);
  assert.equal(result.citationProximity.paragraphsWithVerifiedSourceLink, 1);
  assert.equal(result.citationProximity.paragraphsWithUnverifiedSourceLink, 1);
  assert.equal(result.citationProximity.paragraphsWithOnlyUnverifiedSourceLinks, 1);
  assert.equal(result.citationProximity.status, "some_assessed_paragraphs_have_verified_links");
  assert.equal(result.status, "structure_passed");
});

test("reports unmatched-only citation proximity without turning the advisory into a gate", () => {
  const contract = buildAgentFactoryExecutionContract({ name: "Business Research Agent" });
  const narrative = "The observed competitor positioning indicates a potential gap in onboarding clarity and product comparison. This is an interpretation of the supplied page content, not a measured market outcome or verified customer preference. https://unseen.example.org/claim";
  const output = contract.sections.map(section => "## " + section + "\nEvidence, inference and unknowns are clearly separated with sufficient detail.").join("\n\n") + "\n\n" + narrative;
  const result = validateAgentFactoryDeliverable(output, contract, [{ result: { url: "https://sources.example.org/report" } }]);
  assert.equal(result.citationProximity.paragraphsWithVerifiedSourceLink, 0);
  assert.equal(result.citationProximity.paragraphsWithOnlyUnverifiedSourceLinks, 1);
  assert.equal(result.citationProximity.status, "links_present_but_not_matched_to_run_evidence");
  assert.equal(result.status, "needs_review");
  assert.ok(result.issues.includes("source_evidence_missing_or_unmatched"));
  assert.equal(result.issues.includes("citation_proximity_low"), false);
});
