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
