const MIN_LEAD_MS = 5 * 60 * 1000;
const MAX_HORIZON_MS = 30 * 24 * 60 * 60 * 1000;
const SUPPORTED_CHANNELS = new Set([
  "Quora answer outline",
  "Reddit discussion contribution",
  "LinkedIn post",
  "SEO article brief",
  "YouTube demo script",
  "Email launch sequence"
]);

export function normalizePromotionSchedule(value, nowMs = Date.now()) {
  const input = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(input)) {
    throw new Error("Choose a scheduled date and time with an explicit timezone.");
  }
  const parts = input.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/);
  if (!parts) throw new Error("Choose a valid scheduled date and time.");
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const hour = Number(parts[4]);
  const minute = Number(parts[5]);
  const second = Number(parts[6] || 0);
  const offsetHour = Number(parts[9] || 0);
  const offsetMinute = Number(parts[10] || 0);
  const daysInMonth = month >= 1 && month <= 12 ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 0;
  if (day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59 ||
      offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) {
    throw new Error("Choose a valid scheduled date and time.");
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
  if (!SUPPORTED_CHANNELS.has(selectedChannel)) throw new Error("Choose a supported promotion channel.");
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


export function classifyPromotionQueueTiming(item = {}, nowMs = Date.now()) {
  const status = String(item.status || "");
  if (status === "cancelled") return { timing_status:"cancelled", timing_label:"Cancelled", overdue_minutes:0 };
  const scheduledAt = Date.parse(String(item.scheduled_at || ""));
  if (!Number.isFinite(scheduledAt)) return { timing_status:"invalid_schedule", timing_label:"Invalid schedule · check entry", overdue_minutes:0 };
  const delta = scheduledAt - nowMs;
  if (delta <= 0) {
    const overdueMinutes = Math.floor(Math.abs(delta) / 60000);
    if (status === "pending_review") return { timing_status:"overdue_review", timing_label:"Overdue · needs operator review", overdue_minutes:overdueMinutes };
    if (status === "approved") return { timing_status:"schedule_elapsed", timing_label:"Schedule elapsed · verify manual action", overdue_minutes:overdueMinutes };
    return { timing_status:"schedule_elapsed", timing_label:"Schedule elapsed · check status", overdue_minutes:overdueMinutes };
  }
  if (delta <= 24 * 60 * 60 * 1000) return { timing_status:"due_soon", timing_label:"Due within 24 hours", overdue_minutes:0 };
  return { timing_status:"scheduled", timing_label:"Scheduled", overdue_minutes:0 };
}
