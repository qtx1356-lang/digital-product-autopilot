const BLOCKED_HOST_SUFFIXES = [".localhost",".local",".internal",".test",".invalid",".example"];
const TRACKING_QUERY_KEYS = new Set(["gclid","dclid","fbclid","msclkid","mc_cid","mc_eid","_hsenc","_hsmi","igshid"]);

export function isSafePublicSourceUrl(value) {
  let url;
  try { url = value instanceof URL ? value : new URL(String(value || "")); } catch { return false; }
  if (!["http:","https:"].includes(url.protocol) || url.username || url.password) return false;
  if (url.port && !((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443"))) return false;
  const host = url.hostname.toLowerCase().replace(/^\\[|\\]$/g,"").replace(/\\.$/,"");
  if (!host || host === "localhost" || !host.includes(".") || BLOCKED_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return false;
  if (/^(?:\\d{1,3}\\.){3}\\d{1,3}$/.test(host) || host.includes(":")) return false;
  if (host.split(".").some(label => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) return false;
  return true;
}

// Canonicalize only URL details that do not identify different page content.
// Keep scheme, path, and all non-tracking query parameters significant.
export function normalizeSourceUrlForEvidenceMatch(value) {
  let url;
  try { url = value instanceof URL ? new URL(value.href) : new URL(String(value || "")); } catch { return null; }
  if (!isSafePublicSourceUrl(url)) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_QUERY_KEYS.has(lower)) url.searchParams.delete(key);
  }
  // WHATWG URLSearchParams.sort() is stable, preserving the order of repeated keys.
  url.searchParams.sort();
  return url.href;
}
