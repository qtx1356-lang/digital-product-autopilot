import test from "node:test";
import assert from "node:assert/strict";
import { buildMarketplaceLaunchNoticeDraft } from "./agent-factory-notification-draft.js";
test("creates a consent-scoped product launch draft", () => {
 const d=buildMarketplaceLaunchNoticeDraft({listingTitle:"Local SEO Assistant",agentSlug:"local-seo-assistant"});
 assert.match(d.subject,/Local SEO Assistant/); assert.match(d.text,/one-time email/);
 assert.match(d.text,/only because you requested/); assert.equal(d.consentScope,"single_product_launch_notice");
 assert.equal(d.status,"draft");
});
test("rejects missing title and invalid slug", () => {
 assert.throws(()=>buildMarketplaceLaunchNoticeDraft({listingTitle:" ",agentSlug:"valid-slug"}));
 assert.throws(()=>buildMarketplaceLaunchNoticeDraft({listingTitle:"Product",agentSlug:"../other"}));
});
test("bounds product labels and strips control characters", () => {
 const d=buildMarketplaceLaunchNoticeDraft({listingTitle:"A\n".repeat(100),agentSlug:"safe-product"});
 assert.ok(d.subject.length<180); assert.doesNotMatch(d.text,/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
});
