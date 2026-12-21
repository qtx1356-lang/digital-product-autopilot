import test from "node:test";
import assert from "node:assert/strict";
import { assessProjectArtifactQuality } from "./project-delivery-agent.js";

test("quality assessment passes a substantive, structured artifact with no placeholders", () => {
  const content = "# Delivery plan\n\n" + "A complete deliverable with useful details. ".repeat(10) + "\n\nAcceptance criteria: all required sections are present.";
  const result = assessProjectArtifactQuality(content, "All required sections are present.");
  assert.equal(result.status, "passed");
  assert.equal(result.score, 100);
});

test("quality assessment flags missing structure, short content and unresolved placeholders", () => {
  const result = assessProjectArtifactQuality("Short draft [CLIENT INPUT REQUIRED]", "A complete report is provided.");
  assert.equal(result.status, "needs_review");
  assert.equal(result.score, 0);
  assert.equal(result.checks.find(x => x.id === "no_unresolved_placeholders").passed, false);
});

test("quality assessment does not claim acceptance criteria are met when absent", () => {
  const result = assessProjectArtifactQuality("# Draft\n\n" + "Content ".repeat(40), "All formulas are validated.");
  assert.equal(result.checks.find(x => x.id === "acceptance_criteria").passed, false);
  assert.equal(result.status, "needs_review");
});
