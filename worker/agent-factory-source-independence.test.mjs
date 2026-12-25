import test from "node:test";
import assert from "node:assert/strict";
import { compareEvidenceText } from "./agent-factory-source-independence.js";

test("detects copied text across pages with minor formatting changes", () => {
  const original = "A small retailer manually reconciles orders from three sales channels every morning. The process takes hours and causes missed refunds.";
  const copy = "A small retailer manually reconciles orders from three sales channels every morning! The process takes hours and causes missed refunds.";
  const result = compareEvidenceText(original, copy);
  assert.equal(result.isNearDuplicate, true);
  assert.ok(result.similarity >= 0.78);
});

test("does not treat shared topic vocabulary as copied evidence", () => {
  const first = "I manually reconcile orders every morning and spend three hours fixing refund mistakes for my store.";
  const second = "Our team spends several hours each week matching customer payments to orders and correcting refund errors.";
  assert.equal(compareEvidenceText(first, second).isNearDuplicate, false);
});

test("short text remains unresolved rather than being called a duplicate", () => {
  const result = compareEvidenceText("Need help with invoices", "Need help with invoices");
  assert.equal(result.isNearDuplicate, false);
  assert.equal(result.sharedShingles, 0);
});

test("ignores markup and URL tracking noise when comparing text", () => {
  const first = "We manually reconcile orders from three sales channels every morning and lose refunds. https://example.com/post?utm_source=x";
  const second = "<p>We manually reconcile orders from three sales channels every morning and lose refunds.</p>";
  assert.equal(compareEvidenceText(first, second).isNearDuplicate, true);
});
