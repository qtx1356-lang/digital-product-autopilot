import { classifyPromotionSnapshotFreshness } from "./agent-factory-promotion-analytics.js";

const MIN_IMPRESSIONS = 500;
const MIN_CLICKS = 20;
const MIN_LEADS = 10;
const MIN_PRODUCT_VIEWS = 20;
const MIN_DEMO_STARTS = 10;
const MIN_DEMO_COMPLETIONS = 10;
const MIN_LAUNCH_INTERESTS = 3;
const MAX_DEMO_COMPLETION_RATE_FOR_WARNING = 0.25;
const safeNumber = (value) => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

const CADENCE = Object.freeze({
  "LinkedIn post":"Conservative starting point: at most one promotional post per agent every 7 days; make each post meaningfully different.",
  "Quora answer outline":"Answer one genuine, relevant question at a time; never repeat the same promotional answer.",
  "Reddit discussion contribution":"Only contribute where the specific community permits it; one context-specific answer, no cross-subreddit copy-paste.",
  "SEO article brief":"Publish one genuinely useful page per distinct search intent; consolidate overlapping topics instead of creating near-duplicates.",
  "YouTube demo script":"Publish only after the demonstrated workflow has passed release testing; avoid duplicate demo uploads.",
  "Email launch sequence":"Send only to product-specific opt-in recipients and honor unsubscribes; draft-only until a compliant sending flow is enabled."
});

/**
 * Deterministic campaign guidance from aggregate, cumulative snapshots and
 * first-party marketplace events from the last 30 days. Thresholds are
 * conservative operating heuristics, not platform benchmarks or statistical
 * claims. Low-volume channels are never ranked as winners.
 */
export function buildPromotionStrategyRecommendations(rows = [], options = {}) {
  if (!Array.isArray(rows)) throw new Error("Promotion channel data must be an array.");
  return rows.map(row => {
    const channel = String(row.channel || "Unknown channel").slice(0,80);
    const freshnessDate = row.oldest_eligible_snapshot_date || row.oldest_observed_snapshot_date || row.latest_observed_snapshot_date || row.latest_snapshot_date;
    const freshness = classifyPromotionSnapshotFreshness(freshnessDate, options.asOfDate || new Date().toISOString().slice(0,10));
    const campaigns = safeNumber(row.campaigns);
    const measured = safeNumber(row.campaigns_with_usable_metrics ?? row.campaigns_with_metrics);
    const staleCampaigns = safeNumber(row.campaigns_with_stale_metrics);
    const futureCampaigns = safeNumber(row.campaigns_with_future_metrics);
    const unknownCampaigns = safeNumber(row.campaigns_with_unknown_metrics);
    const unusableSnapshotCampaigns = staleCampaigns + futureCampaigns + unknownCampaigns;
    const impressions = safeNumber(row.impressions);
    const clicks = safeNumber(row.clicks);
    const leads = safeNumber(row.leads);
    const conversions = safeNumber(row.conversions);
    const spendMinor = safeNumber(row.spend_minor);
    const productViews = safeNumber(row.product_views);
    const demoStarts = safeNumber(row.demo_starts);
    const demoCompletions = safeNumber(row.demo_completions);
    const launchInterests = safeNumber(row.launch_interests);
    const ctr = impressions ? clicks / impressions : 0;
    const leadRate = clicks ? leads / clicks : 0;
    const conversionRate = leads ? conversions / leads : 0;
    const demoCompletionRate = demoStarts ? demoCompletions / demoStarts : 0;
    const hasMarketplaceActivity = productViews + demoStarts + demoCompletions + launchInterests > 0;
    let status = "collect_baseline";
    let recommendation = "Collect a baseline before changing promotion volume.";
    let reason = "No verified performance snapshot or first-party marketplace activity is available for this channel yet.";
    let nextStep = "Record cumulative platform impressions, clicks, leads and conversions; use the campaign-specific product link to measure marketplace interest.";
    let confidence = "insufficient_data";

    if (measured > 0 && impressions >= MIN_IMPRESSIONS && clicks >= MIN_CLICKS && conversions >= 2) {
      status = "promising_signal";
      recommendation = "Run one more small, distinct test on this channel.";
      reason = conversions + " reported conversion(s) are recorded across " + impressions.toLocaleString("en-US") + " impressions. This is an encouraging signal, not proof of repeatable performance.";
      nextStep = "Repeat with a different problem-focused angle and compare the next cumulative snapshot before increasing effort.";
      confidence = "directional";
      if (spendMinor > 0) reason += " Recorded spend is " + spendMinor + " minor currency units.";
    } else if (unusableSnapshotCampaigns > 0 && measured === 0) {
      status = "refresh_metrics";
      recommendation = "Refresh the campaign metrics before making platform-promotion decisions.";
      reason = unusableSnapshotCampaigns + " campaign snapshot(s) are stale, future-dated or invalid; none are eligible for current platform recommendations.";
      nextStep = "Import a current cumulative snapshot for each published campaign, using its actual reporting date.";
    } else if (launchInterests >= MIN_LAUNCH_INTERESTS) {
      status = "promising_product_interest";
      recommendation = "Follow up on the launch-interest requests and validate the offer before increasing promotion.";
      reason = launchInterests + " first-party launch-interest requests were recorded in the last 30 days. This is a demand signal, not evidence of paid sales.";
      nextStep = "Review the requested use cases, respond through the approved contact flow and check whether the product promise matches the demo.";
      confidence = "directional";
    } else if (demoStarts >= MIN_DEMO_STARTS && demoCompletionRate < MAX_DEMO_COMPLETION_RATE_FOR_WARNING) {
      status = "improve_demo_completion";
      recommendation = "Improve the demo task, guidance and time-to-value before sending more visitors.";
      reason = demoCompletions + " of " + demoStarts + " demo starts completed in the last 30 days; the completion rate is below the advisor's 25% review threshold.";
      nextStep = "Test a clearer sample task, explain the expected input and output, and remove unnecessary steps.";
      confidence = "directional";
    } else if (demoCompletions >= MIN_DEMO_COMPLETIONS && launchInterests === 0) {
      status = "improve_offer";
      recommendation = "Review the product promise and next-step offer after the demo.";
      reason = demoCompletions + " demos completed but no launch-interest request was recorded in the last 30 days.";
      nextStep = "Make the target customer, practical outcome, pricing expectation and follow-up action clearer.";
      confidence = "directional";
    } else if (productViews >= MIN_PRODUCT_VIEWS && demoStarts === 0) {
      status = "improve_demo_cta";
      recommendation = "Make the demo entry point and first task more obvious on the product page.";
      reason = productViews + " attributed product views produced no demo starts in the last 30 days.";
      nextStep = "Check page-to-promotion message consistency, demo button visibility and the sample task description.";
      confidence = "directional";
    } else if (measured > 0 && impressions >= MIN_IMPRESSIONS && clicks >= MIN_CLICKS) {
      confidence = "directional";
      if (leads >= MIN_LEADS && conversionRate < 0.1) {
        status = "improve_activation";
        recommendation = "Improve the product page, demo and first-use experience before increasing reach.";
        reason = leads + " leads are recorded but fewer than 10% have converted; the bottleneck appears after lead capture.";
        nextStep = "Review offer clarity, demo completion, onboarding friction and customer follow-up.";
      } else if (clicks >= MIN_CLICKS && leads === 0 && ctr >= 0.03) {
        status = "improve_landing_page";
        recommendation = "Keep the content angle; improve the destination page and value proposition.";
        reason = "The measured click-through rate is at least 3%, but no leads are recorded from " + clicks + " clicks.";
        nextStep = "Check message-to-page consistency, page speed, demo visibility and the call to action.";
      } else if (impressions >= MIN_IMPRESSIONS && ctr < 0.01) {
        status = "improve_hook";
        recommendation = "Rewrite the opening hook and audience targeting before posting more often.";
        reason = "The measured click-through rate is below 1% across at least " + MIN_IMPRESSIONS + " impressions.";
        nextStep = "Test one specific pain point, a concrete workflow example and a clearer audience segment.";
      } else {
        status = "continue_test";
        recommendation = "Continue a low-volume test and gather another snapshot.";
        reason = "The current funnel does not show a clear conversion or drop-off signal yet.";
        nextStep = "Change only one variable in the next campaign so the comparison remains interpretable.";
      }
    } else if (measured > 0) {
      status = "small_sample";
      recommendation = "Do not rank this channel yet; collect more data.";
      reason = "The channel has " + impressions.toLocaleString("en-US") + " impressions and " + clicks + " clicks. The advisor waits for at least " + MIN_IMPRESSIONS + " impressions and " + MIN_CLICKS + " clicks before suggesting platform-funnel changes.";
      nextStep = "Continue one useful, non-repetitive test and record the next cumulative snapshot.";
    } else if (hasMarketplaceActivity) {
      status = "marketplace_small_sample";
      recommendation = "Keep the campaign live at low volume and gather more first-party product activity.";
      reason = "The last 30 days include " + productViews + " product views, " + demoStarts + " demo starts, " + demoCompletions + " completed demos and " + launchInterests + " launch-interest requests; this is not enough to diagnose the funnel.";
      nextStep = "Continue using the same campaign link and wait for a larger sample before changing the product page or offer.";
    }

    if (unusableSnapshotCampaigns > 0 && measured > 0) {
      reason += " " + unusableSnapshotCampaigns + " stale, future-dated or invalid campaign snapshot(s) were excluded from these platform totals.";
    }

    return {
      channel, campaigns, measured_campaigns:measured,
      campaigns_with_stale_metrics:staleCampaigns,
      campaigns_with_future_metrics:futureCampaigns,
      campaigns_with_unknown_metrics:unknownCampaigns,
      platform_snapshot_date:freshnessDate || null,
      platform_latest_eligible_snapshot_date:row.latest_snapshot_date || null,
      platform_latest_observed_snapshot_date:row.latest_observed_snapshot_date || null,
      platform_snapshot_age_days:freshness.snapshot_age_days,
      platform_snapshot_freshness:freshness.snapshot_freshness,
      platform_metrics_scope:"cumulative_latest_snapshot_per_campaign_with_snapshot_age_0_to_30_days",
      first_party_window_days:30,
      impressions, clicks, leads, conversions,
      product_views:productViews, demo_starts:demoStarts,
      demo_completions:demoCompletions, launch_interests:launchInterests,
      marketplace_window_days:30,
      ctr, lead_rate:leadRate, conversion_rate:conversionRate,
      demo_completion_rate:demoCompletionRate,
      spend_minor:spendMinor,
      status, recommendation, reason, next_step:nextStep,
      cadence:CADENCE[channel] || "Use a low-volume, audience-relevant test; avoid repetitive or unsolicited promotion.",
      confidence
    };
  }).sort((a,b) => {
    const priority = {promising_signal:0,promising_product_interest:1,improve_demo_completion:2,improve_offer:3,improve_demo_cta:4,improve_activation:5,improve_landing_page:6,improve_hook:7,continue_test:8,marketplace_small_sample:9,small_sample:10,collect_baseline:11};
    return priority[a.status]-priority[b.status] || b.conversions-a.conversions || a.channel.localeCompare(b.channel);
  });
}
