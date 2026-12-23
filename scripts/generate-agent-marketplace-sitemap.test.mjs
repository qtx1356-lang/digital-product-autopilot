import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentMarketplaceSitemap, fetchPublishedProducts } from "./generate-agent-marketplace-sitemap.mjs";

test("sitemap includes canonical marketplace pages and published product URLs", () => {
  const xml = buildAgentMarketplaceSitemap([
    { slug: "seo-audit", published_at: "2026-12-20T10:00:00Z" },
    { slug: "seo-audit" },
    { slug: "not a safe slug" },
    { slug: "../private" }
  ]);
  assert.match(xml, /https:\/\/businessfix-ai-preview\.pages\.dev\/agent-marketplace\//);
  assert.match(xml, /product\.html\?slug=seo-audit/);
  assert.match(xml, /<lastmod>2026-12-20<\/lastmod>/);
  assert.equal((xml.match(/product\.html\?slug=seo-audit/g) || []).length, 1);
  assert.doesNotMatch(xml, /not%20a%20safe%20slug|\.\.\/private/);
});

test("XML values are escaped and custom HTTPS origins are supported", () => {
  const xml = buildAgentMarketplaceSitemap([{ slug: "agent" }], { siteOrigin: "https://example.com" });
  assert.match(xml, /https:\/\/example\.com\/agent-marketplace\/product\.html/);
  assert.match(xml, /<loc>https:\/\/example\\.com/);
});

test("rejects non-HTTPS origins and invalid API responses", async () => {
  assert.throws(() => buildAgentMarketplaceSitemap([], { siteOrigin: "http://example.com" }), /HTTPS/);
  await assert.rejects(() => fetchPublishedProducts("https://api.example.com", async () => ({ ok: false, status: 503 })), /503/);
  await assert.rejects(() => fetchPublishedProducts("https://api.example.com", async () => ({ ok: true, json: async () => ({ items: [] }) })), /invalid response/);
});

test("published product fetching uses the public catalogue endpoint", async () => {
  let requested = "";
  const products = await fetchPublishedProducts("https://api.example.com", async url => {
    requested = url;
    return { ok: true, json: async () => [{ slug: "one" }] };
  });
  assert.equal(requested, "https://api.example.com/api/agent-marketplace/listings");
  assert.deepEqual(products, [{ slug: "one" }]);
});
