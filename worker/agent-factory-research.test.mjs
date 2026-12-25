import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_FACTORY_RESEARCH_INTERVAL_MS,
  AGENT_FACTORY_RESEARCH_QUERIES,
  selectAgentFactoryResearchQueries
} from "./agent-factory-research.js";

function sourceKey(query) {
  const match = query.match(/(?:^|\\s)site:([^\\s]+)/i);
  return match ? match[1].toLowerCase() : null;
}

test("research query selection is deterministic within a scheduled interval", () => {
  const now = 42 * AGENT_FACTORY_RESEARCH_INTERVAL_MS + 1234;
  assert.deepEqual(selectAgentFactoryResearchQueries(now, 2), selectAgentFactoryResearchQueries(now, 2));
});

test("each two-hour research batch samples two independent communities", () => {
  for (let window = 0; window < AGENT_FACTORY_RESEARCH_QUERIES.length / 2; window++) {
    const selected = selectAgentFactoryResearchQueries(window * AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2);
    assert.equal(selected.length, 2);
    assert.notEqual(sourceKey(selected[0]), sourceKey(selected[1]));
  }
});

test("six scheduled windows cover the full source rotation without duplicate queries", () => {
  const selected = Array.from({ length: 6 }, (_, window) =>
    selectAgentFactoryResearchQueries(window * AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2)
  ).flat();
  assert.equal(new Set(selected).size, AGENT_FACTORY_RESEARCH_QUERIES.length);
  assert.equal(new Set(selected).size, 12);
});

test("research coverage spans independent business and software communities", () => {
  const sources = new Set(AGENT_FACTORY_RESEARCH_QUERIES.map(sourceKey));
  assert.ok(sources.size >= 9, "research should span at least nine independent community endpoints");
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("wordpress.org/support")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.shopify.com")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.hubspot.com")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.make.com")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.n8n.io")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("indiehackers.com")));
});

test("research queries continue to require explicit buyer or problem language", () => {
  for (const query of AGENT_FACTORY_RESEARCH_QUERIES) {
    assert.match(query, /looking for|need help|need an app|need a tool|recommend|how can I automate|manual process/i);
  }
});

test("research query selection respects bounded limits and never duplicates a query", () => {
  assert.equal(selectAgentFactoryResearchQueries(0, 0).length, 2);
  assert.equal(selectAgentFactoryResearchQueries(0, 99).length, AGENT_FACTORY_RESEARCH_QUERIES.length);
  assert.equal(new Set(selectAgentFactoryResearchQueries(123456789, 4)).size, 4);
});

test("research rotation uses the actual two-hour scheduled cadence", () => {
  assert.equal(AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2 * 60 * 60 * 1000);
});
