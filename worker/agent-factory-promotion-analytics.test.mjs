import test from "node:test";
import assert from "node:assert/strict";
import { normalizePromotionMetricsSnapshot, comparePromotionMetricsSnapshots, summarizePromotionMetrics, summarizePromotionChannels, classifyPromotionSnapshotFreshness } from "./agent-factory-promotion-analytics.js";

test("normalizes a valid manual metrics snapshot", () => {
  assert.deepEqual(normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-24",impressions:1000,clicks:100,leads:20,conversions:5,spendMinor:25000,note:"Imported from channel report"},{asOfDate:"2026-12-29"}),{
    snapshotDate:"2026-12-24",impressions:1000,clicks:100,leads:20,conversions:5,spendMinor:25000,source:"manual",note:"Imported from channel report"
  });
});

test("rejects invalid dates, counters, funnel order, sources and oversized notes", () => {
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-02-30"},{asOfDate:"2026-12-29"}),/valid snapshot date/);
  assert.throws(()=>normalizePromotionMetricsSnapshot({snapshotDate:"2026-12-30"},{asOfDate:"2026-12-29"}),/cannot be in the future/);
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
  const [row]=summarizePromotionMetrics([{queue_id:"q-metrics-1",impressions:1000,clicks:100,leads:20,conversions:5,spend_minor:25000}]);
  assert.equal(row.ctr,0.1);
  assert.equal(row.lead_rate,0.2);
  assert.equal(row.conversion_rate,0.25);
  assert.equal(row.cost_per_lead_minor,1250);
  assert.equal(row.cost_per_conversion_minor,5000);
  const [empty]=summarizePromotionMetrics([{queue_id:"q-metrics-empty",impressions:0,clicks:0,leads:0,conversions:0,spend_minor:0}]);
  assert.equal(empty.ctr,0);
  assert.equal(empty.cost_per_lead_minor,null);
});

test("aggregates channel totals before calculating rates and ranks by conversions",()=>{
 const rows=summarizePromotionChannels([
  {queue_id:"q-fixture-1",channel:"LinkedIn",snapshot_date:"2026-12-23",impressions:1000,clicks:100,leads:20,conversions:5,spend_minor:25000,product_views:10,demo_starts:4,demo_completions:2,launch_interests:1},
  {queue_id:"q-fixture-2",channel:"LinkedIn",snapshot_date:"2026-12-24",impressions:500,clicks:50,leads:10,conversions:1,spend_minor:5000,product_views:20,demo_starts:8,demo_completions:6,launch_interests:2},
  {queue_id:"q-fixture-3",channel:"Quora",snapshot_date:null,impressions:0,clicks:0,leads:0,conversions:0,spend_minor:0,product_views:4,demo_starts:1,demo_completions:0,launch_interests:0},
  {queue_id:"q-fixture-4",channel:"Quora",snapshot_date:"2026-12-24",impressions:100,clicks:20,leads:10,conversions:4,spend_minor:10000,product_views:3,demo_starts:2,demo_completions:1,launch_interests:1}
 ]);
 assert.equal(rows[0].channel,"LinkedIn");
 assert.equal(rows[0].campaigns,2);
 assert.equal(rows[0].campaigns_with_metrics,2);
 assert.equal(rows[0].impressions,1500);
 assert.equal(rows[0].ctr,150/1500);
 assert.equal(rows[0].cost_per_conversion_minor,30000/6);
 assert.equal(rows[0].product_views,30);
 assert.equal(rows[0].demo_starts,12);
 assert.equal(rows[0].demo_completions,8);
 assert.equal(rows[0].launch_interests,3);
 assert.equal(rows[1].channel,"Quora");
 assert.equal(rows[1].campaigns,2);
 assert.equal(rows[1].campaigns_with_metrics,1);
 assert.equal(rows[1].conversions,4);
 assert.equal(rows[1].product_views,7);
});
test("aggregates verified one-time purchases by channel without mixing currencies",()=>{
 const [group]=summarizePromotionChannels([
  {queue_id:"q-paid-inr",channel:"LinkedIn",listing_currency:"INR",verified_one_time_orders:2,verified_one_time_value_minor:240000},
  {queue_id:"q-paid-usd",channel:"LinkedIn",listing_currency:"USD",verified_one_time_orders:1,verified_one_time_value_minor:5000},
  {queue_id:"q-no-sales",channel:"LinkedIn",listing_currency:"INR",verified_one_time_orders:0,verified_one_time_value_minor:0}
 ]);
 assert.equal(group.verified_one_time_orders,3);
 assert.deepEqual(group.verified_one_time_value_minor_by_currency,{INR:240000,USD:5000});
});

test("rejects invalid verified purchase totals or missing currency",()=>{
 assert.throws(()=>summarizePromotionChannels([{queue_id:"q-negative",channel:"LinkedIn",verified_one_time_orders:-1}]),/invalid verified purchase total/);
 assert.throws(()=>summarizePromotionChannels([{queue_id:"q-no-currency",channel:"LinkedIn",verified_one_time_orders:1,verified_one_time_value_minor:100}]),/valid listing currency/);
});

test("rejects invalid first-party marketplace event totals",()=>{
 assert.throws(()=>summarizePromotionChannels([{queue_id:"q-fixture-5",channel:"X",product_views:-1}]),/invalid event total/);
 assert.throws(()=>summarizePromotionChannels([{queue_id:"q-fixture-6",channel:"X",demo_starts:1.5}]),/invalid event total/);
});
test("rejects unsafe channel totals",()=>{
 assert.throws(()=>summarizePromotionChannels([
  {queue_id:"q-fixture-7",channel:"X",snapshot_date:"2026-12-24",impressions:Number.MAX_SAFE_INTEGER,clicks:0,leads:0,conversions:0,spend_minor:0},
  {queue_id:"q-fixture-8",channel:"X",snapshot_date:"2026-12-25",impressions:1,clicks:0,leads:0,conversions:0,spend_minor:0}
 ]),/exceeds the supported limit/);
});


test("retains the newest platform snapshot date for evidence freshness",()=>{
 const [group]=summarizePromotionChannels([
  {queue_id:"q-fixture-9",channel:"LinkedIn post",snapshot_date:"2026-12-10",impressions:100,clicks:4},
  {queue_id:"q-fixture-10",channel:"LinkedIn post",snapshot_date:"2026-12-20",impressions:200,clicks:8},
  {queue_id:"q-fixture-11",channel:"LinkedIn post",product_views:10}
 ]);
 assert.equal(group.latest_snapshot_date,"2026-12-20");
 assert.equal(group.campaigns,3);
 assert.equal(group.campaigns_with_metrics,2);
});

test("classifies snapshot freshness without silently treating future or invalid dates as current",()=>{
 assert.deepEqual(classifyPromotionSnapshotFreshness("2026-12-20","2026-12-27"),{snapshot_age_days:7,snapshot_freshness:"fresh"});
 assert.deepEqual(classifyPromotionSnapshotFreshness("2026-11-27","2026-12-27"),{snapshot_age_days:30,snapshot_freshness:"aging"});
 assert.deepEqual(classifyPromotionSnapshotFreshness("2026-11-26","2026-12-27"),{snapshot_age_days:31,snapshot_freshness:"stale"});
 assert.deepEqual(classifyPromotionSnapshotFreshness("2026-12-28","2026-12-27"),{snapshot_age_days:-1,snapshot_freshness:"future_date"});
 assert.deepEqual(classifyPromotionSnapshotFreshness("bad-date","2026-12-27"),{snapshot_age_days:null,snapshot_freshness:"unknown"});
 assert.deepEqual(classifyPromotionSnapshotFreshness(null,"2026-12-27"),{snapshot_age_days:null,snapshot_freshness:"missing"});
});


test("fails closed when one campaign appears more than once in channel aggregation",()=>{
 const duplicate=[{queue_id:"q-1",channel:"LinkedIn",snapshot_date:"2026-12-28",impressions:10},{queue_id:"q-1",channel:"LinkedIn",snapshot_date:"2026-12-29",impressions:20}];
 assert.throws(()=>summarizePromotionChannels(duplicate),/duplicate campaign rows/);
 assert.throws(()=>summarizePromotionChannels(null),/rows must be an array/);
});


test("requires campaign IDs before producing per-campaign metrics summaries",()=>{
 assert.throws(()=>summarizePromotionMetrics([{impressions:10}]),/missing its campaign ID/);
});

test("requires campaign IDs before producing channel summaries",()=>{
 assert.throws(()=>summarizePromotionChannels([{channel:"LinkedIn",impressions:10}]),/missing its campaign ID/);
});

test("rejects duplicate campaign rows in per-campaign metrics summaries",()=>{
 assert.throws(()=>summarizePromotionMetrics([{queue_id:"q-1",impressions:10},{queue_id:"q-1",impressions:20}]),/duplicate campaign rows/);
 assert.throws(()=>summarizePromotionMetrics(null),/rows must be an array/);
});


test("excludes stale and future platform snapshots from current channel recommendations",()=>{
 const [group]=summarizePromotionChannels([
  {queue_id:"q-fresh",channel:"LinkedIn",snapshot_date:"2026-12-27",impressions:1000,clicks:100,leads:20,conversions:5,spend_minor:1000},
  {queue_id:"q-aging",channel:"LinkedIn",snapshot_date:"2026-12-05",impressions:500,clicks:30,leads:5,conversions:1,spend_minor:500},
  {queue_id:"q-stale",channel:"LinkedIn",snapshot_date:"2026-11-20",impressions:9000,clicks:900,leads:300,conversions:100,spend_minor:9000},
  {queue_id:"q-future",channel:"LinkedIn",snapshot_date:"2027-01-02",impressions:8000,clicks:800,leads:200,conversions:80,spend_minor:8000},
  {queue_id:"q-missing",channel:"LinkedIn",product_views:12}
 ],{asOfDate:"2026-12-29"});
 assert.equal(group.campaigns,5);
 assert.equal(group.campaigns_with_metrics,4);
 assert.equal(group.campaigns_with_usable_metrics,2);
 assert.equal(group.campaigns_with_fresh_metrics,1);
 assert.equal(group.campaigns_with_aging_metrics,1);
 assert.equal(group.campaigns_with_stale_metrics,1);
 assert.equal(group.campaigns_with_future_metrics,1);
 assert.equal(group.campaigns_without_metrics,1);
 assert.equal(group.impressions,1500);
 assert.equal(group.clicks,130);
 assert.equal(group.conversions,6);
 assert.equal(group.latest_snapshot_date,"2026-12-27");
 assert.equal(group.oldest_eligible_snapshot_date,"2026-12-05");
 assert.equal(group.snapshot_freshness,"aging");
});

test("does not use stale-only or future-only platform data in channel totals",()=>{
 const [group]=summarizePromotionChannels([
  {queue_id:"q-stale-only",channel:"Quora",snapshot_date:"2026-11-01",impressions:9000,clicks:900,leads:300,conversions:100},
  {queue_id:"q-future-only",channel:"Quora",snapshot_date:"2027-01-01",impressions:8000,clicks:800,leads:200,conversions:80}
 ],{asOfDate:"2026-12-29"});
 assert.equal(group.campaigns_with_metrics,2);
 assert.equal(group.campaigns_with_usable_metrics,0);
 assert.equal(group.impressions,0);
 assert.equal(group.conversions,0);
 assert.equal(group.snapshot_freshness,"stale");
});
