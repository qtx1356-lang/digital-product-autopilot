import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentRunMarkdown } from "./agent-factory-deliverable.js";

test("exports a completed run as bounded Markdown without exposing task input", () => {
  const result = buildAgentRunMarkdown({
    id: "run-12345678",
    agent_id: "agent-1",
    agent_name: "SEO Audit Agent",
    status: "completed",
    created_at: "2026-12-22T10:00:00Z",
    input_json: JSON.stringify({ input: "private customer brief" }),
    output_json: JSON.stringify({
      preview: "# Findings\nA concise evidence-based report.",
      mode: "read-only-tool-assisted-prototype",
      deliverableReview: { status: "needs_review", sourceUrls: ["https://example.com/report", "javascript:alert(1)"] }
    })
  });
  assert.match(result.filename, /^seo-audit-agent-run-run-1234\.md$/);
  assert.match(result.content, /A concise evidence-based report/);
  assert.match(result.content, /https:\/\/example\.com\/report/);
  assert.doesNotMatch(result.content, /private customer brief/);
  assert.match(result.content, /does not establish factual accuracy/);
});

test("rejects queued, failed, malformed and empty run exports", () => {
  assert.throws(() => buildAgentRunMarkdown({ status: "running" }), /Only completed/);
  assert.throws(() => buildAgentRunMarkdown({ status: "completed", output_json: "{broken" }), /invalid/);
  assert.throws(() => buildAgentRunMarkdown({ status: "completed", output_json: "{}" }), /no deliverable/);
});

test("bounds the exported deliverable and deduplicates source links", () => {
  const result = buildAgentRunMarkdown({
    id: "run-abcdefgh",
    status: "completed",
    output_json: JSON.stringify({
      preview: "x".repeat(12000),
      deliverableReview: { sourceUrls: ["https://example.com/a", "https://example.com/a"] }
    })
  });
  assert.ok(result.content.length < 10000);
  assert.equal((result.content.match(/https:\/\/example\.com\/a/g) || []).length, 1);
});
