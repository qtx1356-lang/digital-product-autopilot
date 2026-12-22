const BLOCKED_HOST_SUFFIXES = [".localhost",".local",".internal",".test",".invalid",".example"];
export function isSafePublicSourceUrl(value) {
  let url;
  try { url = value instanceof URL ? value : new URL(String(value || "")); } catch { return false; }
  if (!["http:","https:"].includes(url.protocol) || url.username || url.password) return false;
  if (url.port && !((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443"))) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g,"").replace(/\.$/,"");
  if (!host || host === "localhost" || !host.includes(".") || BLOCKED_HOST_SUFFIXES.some(suffix => host.endsWith(suffix))) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) return false;
  if (host.split(".").some(label => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) return false;
  return true;
}
