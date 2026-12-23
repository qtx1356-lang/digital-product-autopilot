import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryPromotionContext, validateAgentFactoryPromotionDraft } from "./agent-factory-promotion.js";

const agent = { id: "agent-1", slug: "seo-aeo-audit", name: "SEO AEO Audit" };
const published = { agent_id: "agent-1", status: "published", agent_version_id: "version-1" };
const context = () => buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "How can a small business improve local SEO?", agent, listing: published });

test("creates a tracked link only for a published, version-pinned listing", () => {
  const result = context();
  const url = new URL(result.productUrl);
  assert.equal(url.origin, "https://businessfix-ai-preview.pages.dev");
  assert.equal(url.searchParams.get("slug"), "seo-aeo-audit");
  assert.equal(url.searchParams.get("utm_source"), "quora");
  assert.equal(url.searchParams.get("utm_medium"), "community");
  assert.equal(url.searchParams.get("utm_campaign"), "seo-aeo-audit");
  assert.match(result.guidance, /exact question directly/i);
  assert.match(result.guidance, /disclose/i);
});

test("does not add a product link for drafts, unpinned listings or listings owned by another agent", () => {
  const draft = buildAgentFactoryPromotionContext({ channel: "LinkedIn post", angle: "How teams can reduce repetitive reporting", agent, listing: { status: "draft", agent_version_id: "v1" } });
  const unpinned = buildAgentFactoryPromotionContext({ channel: "LinkedIn post", angle: "How teams can reduce repetitive reporting", agent, listing: { status: "published", agent_version_id: null } });
  const mismatched = buildAgentFactoryPromotionContext({ channel: "LinkedIn post", angle: "How teams can reduce repetitive reporting", agent, listing: { ...published, agent_id: "another-agent" } });
  assert.equal(draft.productUrl, "");
  assert.equal(unpinned.productUrl, "");
  assert.equal(mismatched.productUrl, "");
  assert.match(draft.productStatus, /Draft or unpublished/i);
});

test("requires a genuine audience angle and supported channel", () => {
  assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "spam", agent, listing: published }), /at least 8 characters/);
  assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Auto-post everywhere", angle: "A real customer question", agent, listing: published }), /supported promotion channel/);
});

test("Quora guidance forbids link-only, fake and repeated promotion", () => {
  const result = context();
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

test("rejects unsafe marketplace origins", () => {
  for (const siteOrigin of ["http://example.com", "https://user:pass@example.com", "https://localhost", "https://example.com/path"]) {
    assert.throws(() => buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "How should a small company plan SEO?", agent, listing: published, siteOrigin }), /HTTPS/);
  }
});

test("final gate rejects invented URLs when the listing is not public", () => {
  const unpublished = buildAgentFactoryPromotionContext({ channel: "Quora answer outline", angle: "How can founders improve their workflows?", agent, listing: { status: "draft" } });
  const result = validateAgentFactoryPromotionDraft("This is a useful explanation of a practical workflow for a small business. Learn more at https://fake.example/product.", unpublished);
  assert.equal(result.accepted, false);
  assert.equal(result.reason, "url_without_published_listing");
});

test("final gate permits only the exact tracked product URL", () => {
  const ctx = context();
  const accepted = validateAgentFactoryPromotionDraft("A practical overview of the problem and a few steps that a small business can take today. " + ctx.productUrl, ctx);
  assert.equal(accepted.accepted, true);
  assert.match(accepted.content, /Affiliation disclosure:/);
  assert.match(accepted.content, /Availability: Published catalogue listing/);
  const rejected = validateAgentFactoryPromotionDraft("A helpful explanation with an extra destination https://attacker.example. " + ctx.productUrl, ctx);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.reason, "unapproved_url");
});

test("final gate rejects claims that checkout or payment is live", () => {
  const result = validateAgentFactoryPromotionDraft("A useful product description for a business owner. Checkout is now live and customers can buy now. " + context().productUrl, context());
  assert.equal(result.accepted, false);
  assert.equal(result.reason, "unsupported_payment_claim");
});

test("final gate rejects short or missing-context output", () => {
  assert.equal(validateAgentFactoryPromotionDraft("Too short", context()).reason, "draft_too_short");
  assert.equal(validateAgentFactoryPromotionDraft("A sufficiently long draft that describes a real business workflow in practical detail.", null).reason, "missing_context");
});
