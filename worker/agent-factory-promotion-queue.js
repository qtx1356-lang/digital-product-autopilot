const MIN_LEAD_MS = 5 * 60 * 1000;
const MAX_HORIZON_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizePromotionSchedule(value, nowMs = Date.now()) {
  const input = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(input)) {
    throw new Error("Choose a scheduled date and time with an explicit timezone.");
  }
  const timestamp = Date.parse(input);
  if (!Number.isFinite(timestamp)) throw new Error("Choose a valid scheduled date and time.");
  if (timestamp < nowMs + MIN_LEAD_MS) throw new Error("Schedule at least five minutes in the future.");
  if (timestamp > nowMs + MAX_HORIZON_MS) throw new Error("Schedule no more than 30 days ahead.");
  return new Date(timestamp).toISOString();
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,"0")).join("");
}

export async function buildPromotionQueueRecord({ listingId, channel, content, scheduledAt, nowMs = Date.now() } = {}) {
  const listing = String(listingId || "").trim();
  const selectedChannel = String(channel || "").trim();
  const draft = String(content || "").replace(/\s+/g," ").trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(listing)) throw new Error("Invalid listing.");
  if (!selectedChannel || selectedChannel.length > 80) throw new Error("Invalid promotion channel.");
  if (draft.length < 80 || draft.length > 6000) throw new Error("Promotion draft must contain 80 to 6,000 characters.");
  const normalizedSchedule = normalizePromotionSchedule(scheduledAt,nowMs);
  const dedupeKey = await sha256([listing,selectedChannel,draft].join("\n"));
  return { listingId:listing, channel:selectedChannel, scheduledAt:normalizedSchedule, dedupeKey };
}

export function normalizePromotionQueueDecision(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Send a valid queue decision.");
  const status = String(body.status || "").trim();
  if (!["approved","cancelled"].includes(status)) throw new Error("Choose approved or cancelled.");
  return { status };
}
