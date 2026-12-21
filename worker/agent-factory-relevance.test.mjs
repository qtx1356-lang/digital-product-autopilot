import test from "node:test";
import assert from "node:assert/strict";
import { isRelevantAgentFactorySearchResult } from "./agent-factory-relevance.js";

test("accepts relevant Reddit small-business automation requests", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    'site:reddit.com/r/smallbusiness looking for AI automation',
    "Small business owner looking for workflow automation",
    "Need a simple tool to automate invoice follow-ups and customer support.",
    "https://www.reddit.com/r/smallbusiness/comments/example"
  ), true);
});

test("rejects unrelated sports pages returned by broad search", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    'site:reddit.com/r/smallbusiness looking for AI automation',
    "Lega Serie A | Sito Ufficiale",
    "Official football league standings, teams and match results.",
    "https://www.legaseriea.it/primavera/classifica"
  ), false);
});

test("enforces the requested site domain for site-qualified queries", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:quora.com small business AI automation",
    "AI automation for customer support",
    "A small business owner asks for a chatbot.",
    "https://www.reddit.com/r/smallbusiness/example"
  ), false);
});

test("does not accept lookalike domains for site-qualified queries", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:reddit.com AI automation",
    "AI automation tools",
    "Looking for an AI workflow tool.",
    "https://reddit.com.attacker.example/post"
  ), false);
});

test("accepts relevant generic website and app development leads", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    '"looking for" website developer small business',
    "Need a website developer for a small business",
    "Looking for a freelancer to build a simple web app.",
    "https://example.com/project"
  ), true);
});

test("rejects malformed and non-HTTP source URLs", () => {
  assert.equal(isRelevantAgentFactorySearchResult("AI automation", "AI workflow", "automation", "javascript:alert(1)"), false);
  assert.equal(isRelevantAgentFactorySearchResult("AI automation", "AI workflow", "automation", "not-a-url"), false);
});
