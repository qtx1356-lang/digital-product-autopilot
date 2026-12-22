import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_FACTORY_RESEARCH_INTERVAL_MS,
  AGENT_FACTORY_RESEARCH_QUERIES,
  selectAgentFactoryResearchQueries
} from "./agent-factory-research.js";

test("research query selection is deterministic within a scheduled interval", () => {
  const now = 42 * AGENT_FACTORY_RESEARCH_INTERVAL_MS + 1234;
  assert.deepEqual(selectAgentFactoryResearchQueries(now, 2), selectAgentFactoryResearchQueries(now, 2));
});

test("research query selection rotates on each two-hour schedule window", () => {
  const first = selectAgentFactoryResearchQueries(0, 2);
  const second = selectAgentFactoryResearchQueries(AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2);
  const third = selectAgentFactoryResearchQueries(2 * AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2);
  assert.notDeepEqual(first, second);
  assert.notDeepEqual(second, third);
  assert.deepEqual(new Set([...first, ...second, ...third]).size, 6);
});

test("research query selection respects bounded limits and never duplicates a query", () => {
  assert.equal(selectAgentFactoryResearchQueries(0, 0).length, 2);
  assert.equal(selectAgentFactoryResearchQueries(0, 99).length, AGENT_FACTORY_RESEARCH_QUERIES.length);
  assert.equal(new Set(selectAgentFactoryResearchQueries(123456789, 4)).size, 4);
});

test("research rotation uses the actual two-hour scheduled cadence", () => {
  assert.equal(AGENT_FACTORY_RESEARCH_INTERVAL_MS, 2 * 60 * 60 * 1000);
});

test("research coverage spans independent business and software communities", () => {
  const domains = new Set(AGENT_FACTORY_RESEARCH_QUERIES.map(query => {
    const match = query.match(/site:([^\\s]+)/);
    return match?.[1] || "";
  }));
  assert.ok(domains.size >= 7, "research should not depend on a single community");
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("wordpress.org/support")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.shopify.com")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.make.com")));
  assert.ok(AGENT_FACTORY_RESEARCH_QUERIES.some(query => query.includes("community.n8n.io")));
});

test("research queries continue to require explicit buyer or problem language", () => {
  for (const query of AGENT_FACTORY_RESEARCH_QUERIES) {
    assert.match(query, /looking for|need help|need an app|need a tool|recommend|how can I automate|manual process/i);
  }
});
