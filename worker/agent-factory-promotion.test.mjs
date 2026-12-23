import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryPromotionContext } from "./agent-factory-promotion.js";

const agent = { slug: "seo-aeo-audit", name: "SEO AEO Audit" };
const published = { status: "published", agent_version_id: "version-1" };

test("creates a tracked link only for a published, version-pinned listing", () => {
  const result = buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "How can a small business improve local SEO?", agent, listing: published });
  const url = new URL(result.productUrl);
  assert.equal(url.origin, "https://businessfix-ai-preview.pages.dev");
  assert.equal(url.searchParams.get("slug"), "seo-aeo-audit");
  assert.equal(url.searchParams.get("utm_source"), "quora");
  assert.equal(url.searchParams.get("utm_medium"), "community");
  assert.equal(url.searchParams.get("utm_campaign"), "seo-aeo-audit");
  assert.match(result.guidance, /exact question directly/i);
  assert.match(result.guidance, /disclose/i);
});

test("does not add a product link for drafts or unpinned listings", () => {
  const draft = buildAgentFactoryPromotionContext({ channel: "LinkedIn post", angle: "How teams can reduce repetitive reporting", agent, listing: { status: "draft", agent_version_id: "v1" } });
  const unpinned = buildAgentFactoryPromotionContext({ channel: "LinkedIn post", angle: "How teams can reduce repetitive reporting", agent, listing: { status: "published", agent_version_id: null } });
  assert.equal(draft.productUrl, "");
  assert.equal(unpinned.productUrl, "");
  assert.match(draft.productStatus, /not publicly available|Draft or unpublished/i);
});

test("requires a genuine audience angle and supported channel", () => {
  assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "spam", agent, listing: published }), /at least 8 characters/);
  assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Auto-post everywhere", angle: "A real customer question", agent, listing: published }), /supported promotion channel/);
});

test("Quora guidance forbids link-only, fake and repeated promotion", () => {
  const result = buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "What should a founder automate first?", agent, listing: published });
  assert.match(result.guidance, /link-only answers/i);
  assert.match(result.guidance, /fake questions/i);
  assert.match(result.guidance, /mass replies/i);
  assert.match(result.disclosure, /creator or are affiliated/i);
});

test("email drafts are limited to opt-in context and no send is authorized", () => {
  const result = buildAgentFactoryPromotionContext({ channel: "Email launch sequence", angle: "How should opted-in users hear about the launch?", agent, listing: published });
  assert.match(result.guidance, /explicitly opted in/i);
  assert.match(result.guidance, /Do not add cold contacts/i);
});

test("rejects malformed public origins before creating tracking links", () => {
  assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "How should a small company plan SEO?", agent, listing: published, siteOrigin: "http://example.com" }), /HTTPS/);
});
