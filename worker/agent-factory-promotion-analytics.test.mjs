import test from "node:test";
import assert from "node:assert/strict";
import { normalizePromotionMetricsSnapshot, comparePromotionMetricsSnapshots, summarizePromotionMetrics } from "./agent-factory-promotion-analytics.js";

test("normalizes a valid manual metrics snapshot", () => {
  assert.deepEqual(normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",impressions:1000,clicks:100,leads:20,conversions:5,spendMinor:25000,note:"Imported from channel report"}),{
    snapshotDate:"2026-12-24",impressions:1000,clicks:100,leads:20,conversions:5,spendMinor:25000,source:"manual",note:"Imported from channel report"
  });
});

test("rejects invalid dates, counters, funnel order, sources and oversized notes", () => {
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-02-30"}),/valid snapshot date/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",impressions:-1}),/whole number/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",impressions:10,clicks:11}),/Clicks cannot exceed/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",impressions:10,clicks:5,leads:6}),/Leads cannot exceed/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",source:"scrape"}),/source must be/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",note:"x".repeat(501)}),/500 characters/);
});

test("cumulative snapshots cannot move backwards", () => {
  const previous={impressions:100,clicks:20,leads:5,conversions:2,spend_minor:1000};
  assert.equal(comparePromotionMetricsSnapshots(previous,{impressions:120,clicks:22,leads:6,conversions:3,spend_minor:1200}),true);
  assert.equal(comparePromotionMetricsSnapshots(previous,{impressions:99,clicks:22,leads:6,conversions:3,spend_minor:1200}),false);
});

test("calculates funnel rates and unit economics without division by zero", () => {
  const [row]=summarizePromotionMetrics([{impressions:1000,clicks:100,leads:20,conversions:5,spend_minor:25000}]);
  assert.equal(row.ctr,0.1);
  assert.equal(row.lead_rate,0.2);
  assert.equal(row.conversion_rate,0.25);
  assert.equal(row.cost_per_lead_minor,1250);
  assert.equal(row.cost_per_conversion_minor,5000);
  const [empty]=summarizePromotionMetrics([{impressions:0,clicks:0,leads:0,conversions:0,spend_minor:0}]);
  assert.equal(empty.ctr,0);
  assert.equal(empty.cost_per_lead_minor,null);
});
