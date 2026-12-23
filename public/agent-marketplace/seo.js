const DEFAULT_ORIGIN = "https://businessfix-ai-preview.pages.dev";

function clean(value, limit) {
  return String(value ?? "").replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim().slice(0, limit);
}

function absoluteCanonicalUrl(slug, origin = DEFAULT_ORIGIN) {
  const safeSlug = clean(slug, 100).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(safeSlug)) throw new Error("A valid published product slug is required.");
  const base = new URL(origin);
  if (base.protocol !== "https:") throw new Error("The marketplace canonical origin must use HTTPS.");
  return new URL("/agent-marketplace/product.html?slug=" + encodeURIComponent(safeSlug), base).toString();
}

export function buildAgentSeoMetadata(product, { origin = DEFAULT_ORIGIN } = {}) {
  if (!product || typeof product !== "object" || Array.isArray(product)) throw new Error("Published product data is required.");
  const slug = clean(product.slug, 100).toLowerCase();
  const canonicalUrl = absoluteCanonicalUrl(slug, origin);
  const name = clean(product.title, 120) || "AI Agent";
  const summary = clean(product.summary, 1800);
  const detail = clean(product.description, 1800);
  const description = clean(summary || detail || (name + " — explore its workflow, capabilities and limitations."), 160);
  const title = clean(name + " | AI Agent Marketplace", 65);
  const features = (Array.isArray(product.workflow_steps) ? product.workflow_steps : [])
    .slice(0, 12)
    .map(step => clean([step?.step, step?.purpose].filter(Boolean).join(": "), 240))
    .filter(Boolean);
  const software = {
    "@type": "SoftwareApplication",
    "@id": canonicalUrl + "#software",
    name,
    description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: canonicalUrl
  };
  const version = clean(product.version, 40);
  if (version) software.softwareVersion = version;
  if (features.length) software.featureList = features;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": canonicalUrl + "#webpage", name: title, description, url: canonicalUrl, mainEntity: { "@id": canonicalUrl + "#software" } },
      software
    ]
  };
  return { title, description, canonicalUrl, jsonLd: JSON.stringify(graph).replace(/</g, "\\u003c").replace(/\\u2028/g, "\\\\u2028").replace(/\\u2029/g, "\\\\u2029") };
}
