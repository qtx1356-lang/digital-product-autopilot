const PLATFORM_HOSTS = {
  "Quora answer outline": ["quora.com","www.quora.com"],
  "Reddit discussion contribution": ["reddit.com","www.reddit.com","old.reddit.com","redd.it"],
  "LinkedIn post": ["linkedin.com","www.linkedin.com"],
  "YouTube demo script": ["youtube.com","www.youtube.com","m.youtube.com","youtu.be"]
};

export function normalizePromotionPublishedUrl({ channel, url } = {}) {
  const hosts = PLATFORM_HOSTS[String(channel || "").trim()];
  if (!hosts) throw new Error("Publication URL tracking is not supported for this channel.");
  const input = String(url || "").trim();
  if (!input || input.length > 2048) throw new Error("Enter the public URL of the post.");
  let parsed;
  try { parsed = new URL(input); } catch { throw new Error("Enter a valid public HTTPS URL."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port ||
      !hosts.includes(parsed.hostname) ||
      parsed.hostname === "localhost" || parsed.hostname.endsWith(".localhost")) {
    throw new Error("The URL must be a public HTTPS link on the selected platform.");
  }
  // Query strings and fragments are sharing/tracking decoration, not post identity.
  // Normalize them away so the same platform post cannot be attributed twice via
  // different tracking parameters or a trailing-slash variant.
  const platform = String(channel).trim();
  if (platform === "YouTube demo script" && parsed.pathname === "/watch") {
    const videoId = parsed.searchParams.get("v") || "";
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) throw new Error("Enter a valid YouTube video URL.");
    parsed.search = "?v=" + encodeURIComponent(videoId);
  } else {
    parsed.search = "";
  }
  parsed.hash = "";
  if (parsed.pathname.length > 1) parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return { publishedUrl: parsed.toString(), platform };
}
