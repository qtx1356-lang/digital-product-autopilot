import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionStrategyRecommendations } from "./agent-factory-promotion-strategy.js";

test("does not rank a channel without enough measured data",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:1,campaigns_with_metrics:1,impressions:200,clicks:10,leads:1,conversions:0}]);
 assert.equal(result.status,"small_sample");
 assert.equal(result.confidence,"insufficient_data");
 assert.match(result.reason,/waits for at least 500 impressions and 20 clicks/);
});

test("suggests another small test for a channel with multiple conversions without claiming certainty",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:3,campaigns_with_metrics:3,impressions:1200,clicks:90,leads:15,conversions:3,spend_minor:30000}]);
 assert.equal(result.status,"promising_signal");
 assert.match(result.recommendation,/one more small, distinct test/);
 assert.match(result.reason,/not proof of repeatable performance/);
 assert.match(result.cadence,/one promotional post per agent every 7 days/);
});

test("identifies post-click activation and landing-page bottlenecks",()=>{
 const [activation]=buildPromotionStrategyRecommendations([{channel:"SEO article brief",campaigns:1,campaigns_with_metrics:1,impressions:1000,clicks:100,leads:20,conversions:1}]);
 assert.equal(activation.status,"improve_activation");
 const [landing]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:1,campaigns_with_metrics:1,impressions:1000,clicks:50,leads:0,conversions:0}]);
 assert.equal(landing.status,"improve_landing_page");
});

test("suggests improving the hook when a sufficiently measured campaign has low CTR",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:1,campaigns_with_metrics:1,impressions:5000,clicks:20,leads:0,conversions:0}]);
 assert.equal(result.status,"improve_hook");
});

test("handles empty and invalid input safely",()=>{
 assert.deepEqual(buildPromotionStrategyRecommendations([]),[]);
 assert.throws(()=>buildPromotionStrategyRecommendations({}),/array/);
 const [result]=buildPromotionStrategyRecommendations([{channel:"Other",campaigns:"x",impressions:-4,clicks:3}]);
 assert.equal(result.status,"collect_baseline");
 assert.equal(result.impressions,0);
});

test("uses attributed launch-interest requests as a demand signal without calling them sales",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"Quora answer outline",campaigns:1,product_views:40,demo_starts:12,demo_completions:8,launch_interests:3}]);
 assert.equal(result.status,"promising_product_interest");
 assert.equal(result.confidence,"directional");
 assert.match(result.reason,/not evidence of paid sales/);
 assert.equal(result.marketplace_window_days,30);
});
test("finds demo completion friction from first-party events without platform metrics",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",product_views:60,demo_starts:20,demo_completions:2,launch_interests:0}]);
 assert.equal(result.status,"improve_demo_completion");
 assert.equal(result.demo_completion_rate,0.1);
});
test("finds demo discovery friction after a sufficient number of product views",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"YouTube demo script",product_views:25,demo_starts:0,demo_completions:0,launch_interests:0}]);
 assert.equal(result.status,"improve_demo_cta");
});
test("does not diagnose first-party funnel bottlenecks from a small sample",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"Reddit discussion contribution",product_views:8,demo_starts:1,demo_completions:0,launch_interests:0}]);
 assert.equal(result.status,"marketplace_small_sample");
 assert.equal(result.confidence,"insufficient_data");
});
test("uses the existing reported conversion signal ahead of first-party interest signals",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:1,campaigns_with_metrics:1,impressions:1000,clicks:60,leads:15,conversions:2,product_views:40,demo_starts:10,demo_completions:8,launch_interests:3}]);
 assert.equal(result.status,"promising_signal");
});


test("exposes campaign evidence scope and latest platform snapshot separately",()=>{
 const [result]=buildPromotionStrategyRecommendations([{channel:"LinkedIn post",campaigns:3,campaigns_with_metrics:2,latest_snapshot_date:"2026-12-20",impressions:1200,clicks:90,leads:15,conversions:3,product_views:30,demo_starts:12,demo_completions:8,launch_interests:1}]);
 assert.equal(result.platform_snapshot_date,"2026-12-20");
 assert.equal(result.platform_metrics_scope,"cumulative_latest_snapshot_per_campaign_with_snapshot_age_0_to_30_days");
 assert.equal(result.first_party_window_days,30);
 assert.equal(result.campaigns,3);
 assert.equal(result.measured_campaigns,2);
});

test("classifies platform snapshot freshness with explicit UTC date boundaries",()=>{
 const [fresh]=buildPromotionStrategyRecommendations([{channel:"LinkedIn",latest_snapshot_date:"2026-12-20"}],{asOfDate:"2026-12-27"});
 assert.equal(fresh.platform_snapshot_age_days,7);
 assert.equal(fresh.platform_snapshot_freshness,"fresh");
 const [aging]=buildPromotionStrategyRecommendations([{channel:"LinkedIn",latest_snapshot_date:"2026-11-27"}],{asOfDate:"2026-12-27"});
 assert.equal(aging.platform_snapshot_age_days,30);
 assert.equal(aging.platform_snapshot_freshness,"aging");
 const [stale]=buildPromotionStrategyRecommendations([{channel:"LinkedIn",latest_snapshot_date:"2026-11-26"}],{asOfDate:"2026-12-27"});
 assert.equal(stale.platform_snapshot_age_days,31);
 assert.equal(stale.platform_snapshot_freshness,"stale");
 const [future]=buildPromotionStrategyRecommendations([{channel:"LinkedIn",latest_snapshot_date:"2026-12-28"}],{asOfDate:"2026-12-27"});
 assert.equal(future.platform_snapshot_freshness,"future_date");
 const [missing]=buildPromotionStrategyRecommendations([{channel:"LinkedIn"}],{asOfDate:"2026-12-27"});
 assert.equal(missing.platform_snapshot_freshness,"missing");
});


test("excludes stale platform snapshots from recommendations and asks for a refresh",()=>{
 const [result]=buildPromotionStrategyRecommendations([{
  channel:"LinkedIn post",campaigns:3,campaigns_with_metrics:3,
  campaigns_with_usable_metrics:0,campaigns_with_stale_metrics:2,campaigns_with_future_metrics:1,
  latest_observed_snapshot_date:"2026-11-01",impressions:0,clicks:0,leads:0,conversions:0
 }],{asOfDate:"2026-12-29"});
 assert.equal(result.status,"refresh_metrics");
 assert.equal(result.confidence,"insufficient_data");
 assert.equal(result.platform_snapshot_freshness,"stale");
 assert.equal(result.platform_snapshot_date,"2026-11-01");
 assert.equal(result.measured_campaigns,0);
 assert.match(result.reason,/excluded|none are eligible/);
});

test("uses only eligible campaign totals and discloses excluded stale snapshots",()=>{
 const [result]=buildPromotionStrategyRecommendations([{
  channel:"LinkedIn post",campaigns:4,campaigns_with_metrics:4,campaigns_with_usable_metrics:2,
  campaigns_with_stale_metrics:2,campaigns_with_fresh_metrics:1,campaigns_with_aging_metrics:1,
  oldest_eligible_snapshot_date:"2026-12-05",latest_snapshot_date:"2026-12-27",
  latest_observed_snapshot_date:"2026-12-27",
  impressions:1500,clicks:130,leads:25,conversions:6
 }],{asOfDate:"2026-12-29"});
 assert.equal(result.status,"promising_signal");
 assert.equal(result.measured_campaigns,2);
 assert.equal(result.campaigns_with_stale_metrics,2);
 assert.equal(result.platform_snapshot_freshness,"aging");
 assert.equal(result.platform_snapshot_date,"2026-12-05");
 assert.equal(result.platform_latest_eligible_snapshot_date,"2026-12-27");
 assert.equal(result.platform_latest_observed_snapshot_date,"2026-12-27");
 assert.match(result.reason,/excluded from these platform totals/);
 assert.match(result.platform_metrics_scope,/age_0_to_30_days/);
});
