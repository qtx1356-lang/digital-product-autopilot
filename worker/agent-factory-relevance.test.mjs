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

test("accepts an AEO buyer-intent request", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:reddit.com/r/SEO looking for AEO help",
    "Looking for an AEO consultant to improve AI search visibility",
    "Need practical SEO and AEO help for a B2B website.",
    "https://www.reddit.com/r/SEO/comments/example"
  ), true);
});

test("rejects topical discussion without a customer problem or buying signal", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:reddit.com/r/artificial AI automation",
    "AI automation is changing business workflows",
    "A general discussion of new artificial intelligence tools.",
    "https://www.reddit.com/r/artificial/comments/example"
  ), false);
});

test("rejects unrelated sports pages returned by broad search", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    'site:reddit.com/r/smallbusiness looking for AI automation',
    "Lega Serie A | Sito Ufficiale",
    "Official football league standings, teams and match results.",
    "https://www.legaseriea.it/primavera/classifica"
  ), false);
});

test("rejects Reddit results from a different subreddit", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    'site:reddit.com/r/smallbusiness looking for AI automation',
    "So you want to build AI agents? Here is the honest path.",
    "Looking for a tool to build business AI agents.",
    "https://www.reddit.com/r/AI_Agents/comments/example"
  ), false);
});

test("rejects tutorial-like posts even when they match the requested subreddit", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    'site:reddit.com/r/AI_Agents ("looking for" OR "need") business agent tool',
    "So you want to build AI agents? Here is the honest path.",
    "If you want to build things companies will pay for, learn the basics.",
    "https://www.reddit.com/r/AI_Agents/comments/example"
  ), false);
});

test("rejects Reddit pages outside the requested subreddit route", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:reddit.com/r/SEO looking for AEO help",
    "Looking for an AEO consultant",
    "Need AEO help for a business website.",
    "https://www.reddit.com/search/?q=SEO"
  ), false);
});

test("enforces the requested site domain for site-qualified queries", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:quora.com small business AI automation",
    "Looking for AI automation for customer support",
    "A small business owner needs a chatbot.",
    "https://www.reddit.com/r/smallbusiness/example"
  ), false);
});

test("does not accept lookalike domains for site-qualified queries", () => {
  assert.equal(isRelevantAgentFactorySearchResult(
    "site:reddit.com AI automation",
    "Looking for AI automation tools",
    "Need a workflow tool for a small business.",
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
  assert.equal(isRelevantAgentFactorySearchResult("AI automation", "Looking for AI workflow tools", "Need automation", "javascript:alert(1)"), false);
  assert.equal(isRelevantAgentFactorySearchResult("AI automation", "Looking for AI workflow tools", "Need automation", "not-a-url"), false);
});
