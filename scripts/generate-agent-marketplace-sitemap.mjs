import { writeFile } from "node:fs/promises";

const DEFAULT_SITE_ORIGIN = "https://businessfix-ai-preview.pages.dev";
const DEFAULT_API_ORIGIN = "https://businessfix-ai-api.sanjivsinha06.workers.dev";

function xmlEscape(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function normalizedOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) throw new Error("Sitemap origin must be a clean HTTPS origin.");
  return url.origin;
}

export function buildAgentMarketplaceSitemap(products, { siteOrigin = DEFAULT_SITE_ORIGIN } = {}) {
  if (!Array.isArray(products)) throw new Error("Published marketplace products must be an array.");
  const origin = normalizedOrigin(siteOrigin);
  const urls = [
    { loc: origin + "/", priority: "1.0" },
    { loc: origin + "/agent-marketplace/", priority: "0.9" }
  ];
  const seen = new Set(urls.map(item => item.loc));
  for (const product of products) {
    const slug = String(product?.slug ?? "").trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) continue;
    const loc = origin + "/agent-marketplace/product.html?slug=" + encodeURIComponent(slug);
    if (seen.has(loc)) continue;
    seen.add(loc);
    const item = { loc, priority: "0.7" };
    const published = Date.parse(String(product?.published_at || ""));
    if (Number.isFinite(published)) item.lastmod = new Date(published).toISOString().slice(0, 10);
    urls.push(item);
  }
  const entries = urls.map(item => [
    "  <url>",
    "    <loc>" + xmlEscape(item.loc) + "</loc>",
    ...(item.lastmod ? ["    <lastmod>" + item.lastmod + "</lastmod>"] : []),
    "    <priority>" + item.priority + "</priority>",
    "  </url>"
  ].join("\n")).join("\n");
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + "\n</urlset>\n";
}

export async function fetchPublishedProducts(apiOrigin = DEFAULT_API_ORIGIN, fetchImpl = fetch) {
  const origin = normalizedOrigin(apiOrigin);
  const response = await fetchImpl(origin + "/api/agent-marketplace/listings", { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Marketplace listing API returned HTTP " + response.status + ".");
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("Marketplace listing API returned an invalid response.");
  return payload;
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
  const siteOrigin = process.env.MARKETPLACE_SITE_ORIGIN || DEFAULT_SITE_ORIGIN;
  const apiOrigin = process.env.MARKETPLACE_API_ORIGIN || DEFAULT_API_ORIGIN;
  const products = await fetchPublishedProducts(apiOrigin);
  const xml = buildAgentMarketplaceSitemap(products, { siteOrigin });
  await writeFile("public/sitemap.xml", xml, "utf8");
  process.stdout.write("Generated public/sitemap.xml with " + products.length + " published listing records.\n");
}
