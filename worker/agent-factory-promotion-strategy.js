const MIN_IMPRESSIONS = 500;
const MIN_CLICKS = 20;
const MIN_LEADS = 10;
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
 * Deterministic campaign guidance from aggregate, cumulative snapshots.
 * These are conservative operating heuristics, not platform benchmarks or
 * statistical claims. Low-volume channels are never ranked as winners.
 */
export function buildPromotionStrategyRecommendations(rows = []) {
  if (!Array.isArray(rows)) throw new Error("Promotion channel data must be an array.");
  return rows.map(row => {
    const channel = String(row.channel || "Unknown channel").slice(0,80);
    const campaigns = safeNumber(row.campaigns);
    const measured = safeNumber(row.campaigns_with_metrics);
    const impressions = safeNumber(row.impressions);
    const clicks = safeNumber(row.clicks);
    const leads = safeNumber(row.leads);
    const conversions = safeNumber(row.conversions);
    const spendMinor = safeNumber(row.spend_minor);
    const ctr = impressions ? clicks / impressions : 0;
    const leadRate = clicks ? leads / clicks : 0;
    const conversionRate = leads ? conversions / leads : 0;
    let status = "collect_baseline";
    let recommendation = "Collect a baseline before changing promotion volume.";
    let reason = "No verified performance snapshot is available for this channel yet.";
    let nextStep = "Record cumulative impressions, clicks, leads and conversions after a real campaign.";
    let confidence = "insufficient_data";

    if (measured > 0 && impressions >= MIN_IMPRESSIONS && clicks >= MIN_CLICKS) {
      confidence = "directional";
      if (conversions >= 2) {
        status = "promising_signal";
        recommendation = "Run one more small, distinct test on this channel.";
        reason = conversions + " conversion(s) are recorded across " + impressions.toLocaleString("en-US") + " impressions. This is an encouraging signal, not proof of repeatable performance.";
        nextStep = "Repeat with a different problem-focused angle and compare the next cumulative snapshot before increasing effort.";
        if (spendMinor > 0) reason += " Recorded spend is " + spendMinor + " minor currency units.";
      } else if (leads >= MIN_LEADS && conversionRate < 0.1) {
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
      reason = "The channel has " + impressions.toLocaleString("en-US") + " impressions and " + clicks + " clicks. The advisor waits for at least " + MIN_IMPRESSIONS + " impressions and " + MIN_CLICKS + " clicks before suggesting funnel changes.";
      nextStep = "Continue one useful, non-repetitive test and record the next cumulative snapshot.";
      confidence = "insufficient_data";
    }

    return {
      channel, campaigns, measured_campaigns:measured,
      impressions, clicks, leads, conversions,
      ctr, lead_rate:leadRate, conversion_rate:conversionRate,
      spend_minor:spendMinor,
      status, recommendation, reason, next_step:nextStep,
      cadence:CADENCE[channel] || "Use a low-volume, audience-relevant test; avoid repetitive or unsolicited promotion.",
      confidence
    };
  }).sort((a,b) => {
    const priority = {promising_signal:0,improve_activation:1,improve_landing_page:2,improve_hook:3,continue_test:4,small_sample:5,collect_baseline:6};
    return priority[a.status]-priority[b.status] || b.conversions-a.conversions || a.channel.localeCompare(b.channel);
  });
}
