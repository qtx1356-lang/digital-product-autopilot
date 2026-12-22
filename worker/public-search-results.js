export function mergePublicSearchResults(primary = [], secondary = [], limit = 10, allowedHost = "") {
  const maximum = Math.max(1, Math.min(20, Math.floor(Number(limit) || 10)));
  const expectedHost = String(allowedHost || "").toLowerCase().replace(/^www\./, "");
  const merged = [];
  const byUrl = new Map();

  const first = Array.isArray(primary) ? primary : [];
  const second = Array.isArray(secondary) ? secondary : [];
  // Alternate providers so one noisy result set cannot consume the entire limit
  // before the other provider's potentially relevant results are considered.
  const combined = [];
  for (let index = 0; index < Math.max(first.length, second.length); index++) {
    if (first[index]) combined.push(first[index]);
    if (second[index]) combined.push(second[index]);
  }

  for (const item of combined) {
    if (!item || !String(item.title || "").trim()) continue;
    let parsed;
    try { parsed = new URL(String(item.url || "")); } catch { continue; }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) continue;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (expectedHost && host !== expectedHost && !host.endsWith("." + expectedHost)) continue;
    parsed.hash = "";
    const key = parsed.toString();
    const existing = byUrl.get(key);
    const normalized = {
      title: String(item.title).trim().slice(0, 500),
      url: key,
      content: String(item.content || "").trim().slice(0, 5000),
      raw_content: String(item.raw_content || "").trim().slice(0, 12000)
    };
    if (existing) {
      if (normalized.content.length > existing.content.length) existing.content = normalized.content;
      if (normalized.raw_content.length > existing.raw_content.length) existing.raw_content = normalized.raw_content;
      if (existing.title.length < 8 && normalized.title.length > existing.title.length) existing.title = normalized.title;
      continue;
    }
    byUrl.set(key, normalized);
    merged.push(normalized);
  }
  return merged.slice(0, maximum);
}
