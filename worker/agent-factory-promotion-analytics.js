const MAX_COUNT = 1_000_000_000;
const MAX_SPEND_MINOR = 1_000_000_000_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function integer(value, field, max = MAX_COUNT) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new Error(field + " must be a non-negative whole number within the supported limit.");
  return n;
}

export function normalizePromotionMetricsSnapshot(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Send a valid metrics snapshot.");
  const snapshotDate = String(body.snapshotDate || "").trim();
  if (!DATE_RE.test(snapshotDate) || Number.isNaN(Date.parse(snapshotDate + "T00:00:00Z")) || new Date(snapshotDate + "T00:00:00Z").toISOString().slice(0,10) !== snapshotDate) {
    throw new Error("Choose a valid snapshot date in YYYY-MM-DD format.");
  }
  const impressions = integer(body.impressions ?? 0,"Impressions");
  const clicks = integer(body.clicks ?? 0,"Clicks");
  const leads = integer(body.leads ?? 0,"Leads");
  const conversions = integer(body.conversions ?? 0,"Conversions");
  const spendMinor = integer(body.spendMinor ?? 0,"Spend",MAX_SPEND_MINOR);
  if (clicks > impressions) throw new Error("Clicks cannot exceed impressions.");
  if (leads > clicks) throw new Error("Leads cannot exceed clicks.");
  if (conversions > leads) throw new Error("Conversions cannot exceed leads.");
  const source = String(body.source || "manual");
  if (!["manual","platform_export"].includes(source)) throw new Error("Metrics source must be manual or platform_export.");
  const note = String(body.note || "").trim();
  if (note.length > 500) throw new Error("Metrics note must be 500 characters or fewer.");
  return { snapshotDate, impressions, clicks, leads, conversions, spendMinor, source, note };
}

export function comparePromotionMetricsSnapshots(previous, next) {
  if (!previous) return true;
  return ["impressions","clicks","leads","conversions","spend_minor"].every(key => Number(next[key]) >= Number(previous[key]));
}

export function summarizePromotionMetrics(rows = []) {
  return rows.map(row => {
    const impressions = Number(row.impressions || 0);
    const clicks = Number(row.clicks || 0);
    const leads = Number(row.leads || 0);
    const conversions = Number(row.conversions || 0);
    const spendMinor = Number(row.spend_minor || 0);
    return {
      ...row,
      impressions, clicks, leads, conversions, spend_minor:spendMinor,
      ctr:impressions ? clicks / impressions : 0,
      lead_rate:clicks ? leads / clicks : 0,
      conversion_rate:leads ? conversions / leads : 0,
      cost_per_lead_minor:leads ? Math.round(spendMinor / leads) : null,
      cost_per_conversion_minor:conversions ? Math.round(spendMinor / conversions) : null
    };
  });
}
