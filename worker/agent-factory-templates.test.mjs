import test from "node:test";
import assert from "node:assert/strict";
import { selectAgentFactoryTemplate, listAgentFactoryTemplates } from "./agent-factory-templates.js";

test("selects the SEO and AEO template from matching problem evidence", () => {
  const template = selectAgentFactoryTemplate("Improve SEO and AEO visibility", "Marketing", "Answer engine optimization");
  assert.equal(template.id, "seo-aeo-audit");
  assert.ok(template.requiredInputs.includes("Business type and target audience"));
});

test("selects website, app and research templates for their respective tasks", () => {
  assert.equal(selectAgentFactoryTemplate("Landing page conversion audit", "", "").id, "website-conversion-audit");
  assert.equal(selectAgentFactoryTemplate("Mobile app requirements", "", "").id, "app-requirements-planner");
  assert.equal(selectAgentFactoryTemplate("Competitor research", "", "").id, "business-research");
});

test("returns safe research fallback and defensive copies", () => {
  const template = selectAgentFactoryTemplate("Unclassified assistant", "", "");
  assert.equal(template.id, "business-research");
  template.workflow.pop();
  assert.equal(selectAgentFactoryTemplate("Unclassified assistant", "", "").workflow.length, 5);
  assert.equal(listAgentFactoryTemplates().length, 4);
});
