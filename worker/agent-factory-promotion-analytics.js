const MAX_COUNT = 1_000_000_000;
const MAX_SPEND_MINOR = 1_000_000_000_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertUniqueCampaignRows(rows) {
  if (!Array.isArray(rows)) throw new Error("Promotion analytics rows must be an array.");
  const seen = new Set();
  for (const row of rows) {
    const id = String(row?.queue_id ?? "").trim();
    if (!id) throw new Error("Promotion analytics row is missing its campaign ID.");
    if (seen.has(id)) throw new Error("Promotion analytics contains duplicate campaign rows.");
    seen.add(id);
  }
}

function integer(value, field, max = MAX_COUNT) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new Error(field + " must be a non-negative whole number within the supported limit.");
  return n;
}

export function normalizePromotionMetricsSnapshot(body, options = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Send a valid metrics snapshot.");
  const snapshotDate = String(body.snapshotDate || "").trim();
  if (!DATE_RE.test(snapshotDate) || Number.isNaN(Date.parse(snapshotDate + "T00:00:00Z")) || new Date(snapshotDate + "T00:00:00Z").toISOString().slice(0,10) !== snapshotDate) {
    throw new Error("Choose a valid snapshot date in YYYY-MM-DD format.");
  }
  const asOfDate = options.asOfDate || new Date().toISOString().slice(0,10);
  if (!DATE_RE.test(asOfDate) || Number.isNaN(Date.parse(asOfDate + "T00:00:00Z")) || new Date(asOfDate + "T00:00:00Z").toISOString().slice(0,10) !== asOfDate) {
    throw new Error("The current date for snapshot validation is invalid.");
  }
  if (snapshotDate > asOfDate) throw new Error("Snapshot date cannot be in the future.");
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
  assertUniqueCampaignRows(rows);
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

/**
 * Compare channels using the latest cumulative snapshot from each campaign.
 * Returns aggregate funnel metrics; rates are computed from totals, never averaged
 * from individual campaign percentages.
 */
export function classifyPromotionSnapshotFreshness(snapshotDate, asOfDate = new Date().toISOString().slice(0,10)) {
  const validDate = value => {
    const date = String(value || "");
    return DATE_RE.test(date) && !Number.isNaN(Date.parse(date + "T00:00:00Z")) && new Date(date + "T00:00:00Z").toISOString().slice(0,10) === date;
  };
  if (!snapshotDate) return { snapshot_age_days:null, snapshot_freshness:"missing" };
  if (!validDate(snapshotDate) || !validDate(asOfDate)) return { snapshot_age_days:null, snapshot_freshness:"unknown" };
  const age = Math.floor((Date.parse(asOfDate + "T00:00:00Z") - Date.parse(snapshotDate + "T00:00:00Z")) / 86400000);
  if (age < 0) return { snapshot_age_days:age, snapshot_freshness:"future_date" };
  return { snapshot_age_days:age, snapshot_freshness:age <= 7 ? "fresh" : age <= 30 ? "aging" : "stale" };
}

export function summarizePromotionChannels(rows = [], options = {}) {
  assertUniqueCampaignRows(rows);
  const asOfDate = options.asOfDate || new Date().toISOString().slice(0,10);
  const groups = new Map();
  for (const row of rows) {
    const channel = String(row.channel || "unknown").slice(0,80);
    const current = groups.get(channel) || {
      channel, campaigns:0, campaigns_with_metrics:0, campaigns_with_usable_metrics:0,
      campaigns_with_fresh_metrics:0, campaigns_with_aging_metrics:0,
      campaigns_with_stale_metrics:0, campaigns_with_future_metrics:0,
      campaigns_with_unknown_metrics:0, campaigns_without_metrics:0,
      impressions:0, clicks:0, leads:0, conversions:0, spend_minor:0,
      product_views:0, demo_starts:0, demo_completions:0, launch_interests:0,
      verified_one_time_orders:0, verified_one_time_value_minor_by_currency:{},
      latest_snapshot_date:null, latest_observed_snapshot_date:null, oldest_observed_snapshot_date:null, oldest_eligible_snapshot_date:null
    };
    current.campaigns += 1;
    const paidOrders=Number(row.verified_one_time_orders ?? 0);
    const paidValueMinor=Number(row.verified_one_time_value_minor ?? 0);
    if (!Number.isSafeInteger(paidOrders) || paidOrders < 0 || !Number.isSafeInteger(paidValueMinor) || paidValueMinor < 0 || (paidOrders===0 && paidValueMinor!==0)) {
      throw new Error("Promotion analytics contains an invalid verified purchase total.");
    }
    current.verified_one_time_orders += paidOrders;
    if (!Number.isSafeInteger(current.verified_one_time_orders)) throw new Error("Promotion analytics verified purchase total exceeds the supported limit.");
    if (paidOrders>0 || paidValueMinor>0) {
      const currency=String(row.listing_currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Promotion analytics purchase value is missing a valid listing currency.");
      const next=(current.verified_one_time_value_minor_by_currency[currency] || 0)+paidValueMinor;
      if (!Number.isSafeInteger(next)) throw new Error("Promotion analytics verified purchase value exceeds the supported limit.");
      current.verified_one_time_value_minor_by_currency[currency]=next;
    }
    for (const key of ["product_views","demo_starts","demo_completions","launch_interests"]) {
      const value=Number(row[key] || 0);
      if (!Number.isSafeInteger(value) || value < 0) throw new Error("Promotion marketplace attribution contains an invalid event total.");
      current[key] += value;
      if (!Number.isSafeInteger(current[key])) throw new Error("Promotion marketplace attribution total exceeds the supported limit.");
    }
    if (row.snapshot_date == null) {
      current.campaigns_without_metrics += 1;
    } else {
      current.campaigns_with_metrics += 1;
      const observedDate = String(row.snapshot_date);
      if (!current.latest_observed_snapshot_date || observedDate > current.latest_observed_snapshot_date) current.latest_observed_snapshot_date=observedDate;
      if (!current.oldest_observed_snapshot_date || observedDate < current.oldest_observed_snapshot_date) current.oldest_observed_snapshot_date=observedDate;
      const freshness = classifyPromotionSnapshotFreshness(row.snapshot_date,asOfDate).snapshot_freshness;
      if (freshness === "fresh") current.campaigns_with_fresh_metrics += 1;
      else if (freshness === "aging") current.campaigns_with_aging_metrics += 1;
      else if (freshness === "stale") current.campaigns_with_stale_metrics += 1;
      else if (freshness === "future_date") current.campaigns_with_future_metrics += 1;
      else current.campaigns_with_unknown_metrics += 1;

      // Platform snapshots older than 30 days, future-dated or invalid are
      // retained in coverage counts but excluded from current recommendations.
      if (freshness === "fresh" || freshness === "aging") {
        current.campaigns_with_usable_metrics += 1;
        const snapshotDate = String(row.snapshot_date);
        if (!current.latest_snapshot_date || snapshotDate > current.latest_snapshot_date) current.latest_snapshot_date=snapshotDate;
        if (!current.oldest_eligible_snapshot_date || snapshotDate < current.oldest_eligible_snapshot_date) current.oldest_eligible_snapshot_date=snapshotDate;
        for (const key of ["impressions","clicks","leads","conversions","spend_minor"]) {
          const value = Number(row[key] || 0);
          if (!Number.isSafeInteger(value) || value < 0) throw new Error("Promotion analytics contains an invalid metric.");
          current[key] += value;
          if (!Number.isSafeInteger(current[key])) throw new Error("Promotion analytics total exceeds the supported limit.");
        }
      }
    }
    groups.set(channel,current);
  }
  return [...groups.values()].map(group => ({
    ...group,
    ctr:group.impressions ? group.clicks/group.impressions : 0,
    lead_rate:group.clicks ? group.leads/group.clicks : 0,
    conversion_rate:group.leads ? group.conversions/group.leads : 0,
    cost_per_lead_minor:group.leads ? Math.round(group.spend_minor/group.leads) : null,
    cost_per_conversion_minor:group.conversions ? Math.round(group.spend_minor/group.conversions) : null
  })).map(group => {
    const freshnessDate = group.oldest_eligible_snapshot_date || group.oldest_observed_snapshot_date;
    const freshness = classifyPromotionSnapshotFreshness(freshnessDate,asOfDate);
    return {...group,...freshness};
  }).sort((a,b)=>b.conversions-a.conversions || b.leads-a.leads || a.channel.localeCompare(b.channel));
}
