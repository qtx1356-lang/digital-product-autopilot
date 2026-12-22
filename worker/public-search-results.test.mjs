import test from "node:test";
import assert from "node:assert/strict";
import { mergePublicSearchResults } from "./public-search-results.js";

test("merges results from both providers and keeps distinct URLs", () => {
  const results = mergePublicSearchResults(
    [{ title: "DDG result", url: "https://example.com/a", content: "short" }],
    [{ title: "Bing result", url: "https://example.org/b", content: "other" }],
    10
  );
  assert.equal(results.length, 2);
  assert.equal(results[1].title, "Bing result");
});

test("deduplicates the same page even when URL fragments differ", () => {
  const results = mergePublicSearchResults(
    [{ title: "First", url: "https://example.com/job#details", content: "short" }],
    [{ title: "Second", url: "https://example.com/job", content: "a longer snippet from Bing" }],
    10
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].content, "a longer snippet from Bing");
});

test("enforces exact site-qualified host boundaries", () => {
  const results = mergePublicSearchResults([
    { title: "Allowed", url: "https://www.reddit.com/r/example/post" },
    { title: "Lookalike", url: "https://reddit.com.attacker.example/post" },
    { title: "Other", url: "https://example.com/post" }
  ], [], 10, "reddit.com");
  assert.equal(results.length, 1);
  assert.equal(new URL(results[0].url).hostname, "www.reddit.com");
});

test("rejects unsafe URLs and credentials", () => {
  const results = mergePublicSearchResults([
    { title: "Script", url: "javascript:alert(1)" },
    { title: "Credential URL", url: "https://user:pass@example.com/path" },
    { title: "Good", url: "https://example.com/path" }
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Good");
});
