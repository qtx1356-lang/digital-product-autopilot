import test from "node:test";
import assert from "node:assert/strict";
import { normalizePromotionPublishedUrl } from "./agent-factory-promotion-publication.js";

test("accepts canonical HTTPS post URLs for supported platforms", () => {
  assert.equal(normalizePromotionPublishedUrl({channel:"Quora answer outline",url:"https://www.quora.com/What-is-AI"}).publishedUrl,"https://www.quora.com/What-is-AI");
  assert.equal(normalizePromotionPublishedUrl({channel:"Reddit discussion contribution",url:"https://www.reddit.com/r/smallbusiness/comments/abc/title/"}).platform,"Reddit discussion contribution");
  assert.equal(normalizePromotionPublishedUrl({channel:"LinkedIn post",url:"https://www.linkedin.com/posts/example"}).publishedUrl,"https://www.linkedin.com/posts/example");
  assert.equal(normalizePromotionPublishedUrl({channel:"YouTube demo script",url:"https://youtu.be/abc123"}).publishedUrl,"https://youtu.be/abc123");
});

test("canonicalizes tracking parameters, fragments and trailing slashes before deduplication", () => {
  assert.equal(
    normalizePromotionPublishedUrl({channel:"LinkedIn post",url:"https://www.linkedin.com/posts/example/?trk=share&ref=abc#comments"}).publishedUrl,
    "https://www.linkedin.com/posts/example"
  );
  assert.equal(
    normalizePromotionPublishedUrl({channel:"Reddit discussion contribution",url:"https://www.reddit.com/r/example/comments/abc/title/?utm_source=share"}).publishedUrl,
    "https://www.reddit.com/r/example/comments/abc/title"
  );
});

test("preserves YouTube watch video identity while removing tracking parameters", () => {
  assert.equal(
    normalizePromotionPublishedUrl({channel:"YouTube demo script",url:"https://www.youtube.com/watch?v=abc123XYZ_0&feature=shared#t=10"}).publishedUrl,
    "https://www.youtube.com/watch?v=abc123XYZ_0"
  );
  assert.notEqual(
    normalizePromotionPublishedUrl({channel:"YouTube demo script",url:"https://www.youtube.com/watch?v=abc123XYZ_0"}).publishedUrl,
    normalizePromotionPublishedUrl({channel:"YouTube demo script",url:"https://www.youtube.com/watch?v=def456XYZ_1"}).publishedUrl
  );
  assert.throws(()=>normalizePromotionPublishedUrl({channel:"YouTube demo script",url:"https://www.youtube.com/watch?feature=shared"}),/valid YouTube video URL/);
});

test("rejects non-HTTPS, credentials, host lookalikes and unrelated domains", () => {
  for (const url of [
    "http://www.quora.com/topic",
    "https://quora.com.attacker.example/post",
    "https://evil.quora.com/post",
    "https://quora.com:8443/post",
    "https://user:pass@quora.com/post",
    "https://example.com/post",
    "javascript:alert(1)"
  ]) assert.throws(() => normalizePromotionPublishedUrl({channel:"Quora answer outline",url}));
});

test("does not enable unsupported or arbitrary publication channels", () => {
  assert.throws(() => normalizePromotionPublishedUrl({channel:"Email launch sequence",url:"https://example.com"}),/not supported/);
  assert.throws(() => normalizePromotionPublishedUrl({channel:"SEO article brief",url:"https://example.com/article"}),/not supported/);
});

test("requires a bounded URL", () => {
  assert.throws(() => normalizePromotionPublishedUrl({channel:"LinkedIn post",url:""}),/Enter the public URL/);
  assert.throws(() => normalizePromotionPublishedUrl({channel:"LinkedIn post",url:"https://linkedin.com/"+ "a".repeat(2100)}),/public URL/);
});
