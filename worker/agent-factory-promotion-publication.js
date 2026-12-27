const PLATFORM_HOSTS = {
  "Quora answer outline": ["quora.com"],
  "Reddit discussion contribution": ["reddit.com","redd.it"],
  "LinkedIn post": ["linkedin.com"],
  "YouTube demo script": ["youtube.com","youtu.be"]
};

export function normalizePromotionPublishedUrl({ channel, url } = {}) {
  const hosts = PLATFORM_HOSTS[String(channel || "").trim()];
  if (!hosts) throw new Error("Publication URL tracking is not supported for this channel.");
  const input = String(url || "").trim();
  if (!input || input.length > 2048) throw new Error("Enter the public URL of the post.");
  let parsed;
  try { parsed = new URL(input); } catch { throw new Error("Enter a valid public HTTPS URL."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
      !hosts.some(host => parsed.hostname === host || parsed.hostname.endsWith("." + host)) ||
      parsed.hostname === "localhost" || parsed.hostname.endsWith(".localhost")) {
    throw new Error("The URL must be a public HTTPS link on the selected platform.");
  }
  return { publishedUrl: parsed.toString(), platform: String(channel).trim() };
}
