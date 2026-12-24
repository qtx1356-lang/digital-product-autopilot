const CHANNELS = {
  "Quora answer outline": {
    id: "quora", source: "quora", medium: "community",
    guidance: "Answer the exact question directly and make the answer useful even if nobody clicks a link. Disclose that you are building or affiliated with the product. Mention the product only when it genuinely helps answer the question. Never create fake questions, fake experience, link-only answers, repeated copy-paste posts, mass replies, sales pitches or unsolicited calls to action. Do not post questions to promote the product or solicit business. Follow the target topic and Quora rules."
  },
  "Reddit discussion contribution": {
    id: "reddit", source: "reddit", medium: "community",
    guidance: "First check the specific subreddit rules and whether self-promotion is allowed. Contribute a complete, useful answer, disclose affiliation, and do not post promotional content where prohibited. No repeated templates, unsolicited DMs or mass posting."
  },
  "LinkedIn post": {
    id: "linkedin", source: "linkedin", medium: "social",
    guidance: "Write a transparent professional post, disclose the product affiliation, focus on the problem and practical insight, and do not invent customer results, testimonials, credentials or benchmarks."
  },
  "SEO article brief": {
    id: "seo", source: "google", medium: "organic_search",
    guidance: "Create a genuinely useful article outline around the stated search intent. Avoid keyword stuffing, fabricated statistics and unsupported claims. Clearly separate sourced facts, assumptions and product capabilities."
  },
  "YouTube demo script": {
    id: "youtube", source: "youtube", medium: "video",
    guidance: "Show only features that exist in the published release or clearly label a concept as a prototype. Do not stage fake customer results, pretend to execute unavailable integrations, or imply payments and checkout are active."
  },
  "Email launch sequence": {
    id: "email", source: "email", medium: "email",
    guidance: "Prepare copy only for people who explicitly opted in to receive this product's launch notice. Do not add cold contacts, imply consent, or send automatically. Include a clear unsubscribe instruction."
  }
};

function clean(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildAgentFactoryPromotionContext({ channel, angle, agent, listing, siteOrigin = "https://businessfix-ai-preview.pages.dev" } = {}) {
  const selectedChannel = CHANNELS[clean(channel, 80)];
  if (!selectedChannel) throw new Error("Choose a supported promotion channel.");
  const question = clean(angle, 500);
  if (question.length < 8) throw new Error("Add a real audience question or use case (at least 8 characters).");
  if (!agent || typeof agent !== "object") throw new Error("An agent is required.");
  const slug = clean(agent.slug, 100).toLowerCase();
  const listingMatchesAgent = !listing?.agent_id || listing.agent_id === agent.id;
  const published = listing?.status === "published" && Boolean(listing.agent_version_id) &&
    listingMatchesAgent && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
  let productUrl = "";
  if (published) {
    const origin = new URL(siteOrigin);
    if (origin.protocol !== "https:" || origin.username || origin.password ||
        origin.pathname !== "/" || origin.search || origin.hash ||
        origin.hostname === "localhost" || origin.hostname.endsWith(".localhost") ||
        origin.hostname.endsWith(".local")) {
      throw new Error("Promotion links require a clean, public HTTPS marketplace origin.");
    }
    const url = new URL("/agent-marketplace/product.html", origin);
    url.searchParams.set("slug", slug);
    url.searchParams.set("utm_source", selectedChannel.source);
    url.searchParams.set("utm_medium", selectedChannel.medium);
    url.searchParams.set("utm_campaign", slug);
    url.searchParams.set("utm_content", selectedChannel.id + "-draft");
    productUrl = url.toString();
  }
  return {
    channel: clean(channel, 80),
    angle: question,
    productStatus: published
      ? "Published catalogue listing; checkout and paid delivery are not enabled."
      : "Draft or unpublished product; do not imply public availability.",
    disclosure: "Disclose that you are the creator or are affiliated with this AI Agent Factory product. Do not imply independent endorsement or personal customer experience.",
    guidance: selectedChannel.guidance,
    productUrl,
    linkRule: productUrl
      ? "The exact tracked product URL is " + productUrl + ". Include it at most once and only if it directly helps the reader; do not alter or shorten it."
      : "No public product URL is available. Do not invent or add a link, and clearly label the product as a draft concept."
  };
}

/**
 * Final deterministic gate for model-generated promotion copy.
 * Model output is untrusted: reject invented destinations and claims that
 * imply checkout/payment/delivery is live. Always append the canonical
 * affiliation and availability disclosure outside the model.
 */
export function validateAgentFactoryPromotionDraft(content, context) {
  const candidate = clean(content, 6000);
  if (candidate.length < 80) return { accepted: false, reason: "draft_too_short", content: "" };
  if (!context || typeof context !== "object") return { accepted: false, reason: "missing_context", content: "" };
  const livePaymentClaim = /\b(?:checkout|payments?|paid delivery)\s+(?:is|are|now)\s+(?:live|active|available|enabled)\b|\bstart paying now\b|\bbuy now\b/i;
  if (livePaymentClaim.test(candidate)) return { accepted: false, reason: "unsupported_payment_claim", content: "" };
  if (context.channel === "Quora answer outline") {
    const solicitation = /\b(?:buy|purchase|hire|book a call|sign up|subscribe|dm me|message me|contact me|reach out to me|check out my product|visit my website|try our product)\b/i;
    if (solicitation.test(candidate)) {
      return { accepted: false, reason: "quora_solicitation", content: "" };
    }
  }
  const urls = candidate.match(/https?:\/\/[^\s<>"')\]]+/gi) || [];
  const uniqueUrls = [...new Set(urls.map(value => value.replace(/[.,!?;:]+$/, "")))];
  if (context.productUrl) {
    if (uniqueUrls.some(url => url !== context.productUrl) || uniqueUrls.length > 1) {
      return { accepted: false, reason: "unapproved_url", content: "" };
    }
  } else if (uniqueUrls.length) {
    return { accepted: false, reason: "url_without_published_listing", content: "" };
  }
  const disclosure = "Affiliation disclosure: " + context.disclosure;
  const availability = "Availability: " + context.productStatus;
  const safeContent = [
    candidate,
    disclosure,
    availability,
    "Review note: This is an unpublished draft. Verify every factual claim and the destination community's rules before posting."
  ].join("\n\n");
  return { accepted: true, reason: "passed", content: safeContent };
}


/**
 * Describe the real prerequisites for each publishing channel.
 * This is a readiness assessment only: it never sends, schedules, or
 * publishes content. Credentials are represented as booleans and must
 * be checked server-side without exposing token values to callers.
 */
const PROMOTION_CHANNEL_REQUIREMENTS = {
  reddit: {
    channel: "Reddit discussion contribution",
    requirements: ["reddit_oauth", "reddit_api_access", "reddit_data_access_approval", "reddit_commercial_use_approval", "reddit_developer_platform_registration", "subreddit_rules_review"],
    note: "Reddit requires approved API access and explicit commercial-use permission for this monetized product. Register existing public API apps with the Developer Platform during the announced migration window, and confirm the target community permits the contribution."
  },
  linkedin: {
    channel: "LinkedIn post",
    requirements: ["linkedin_oauth", "linkedin_posts_permission", "destination_account_access"],
    note: "Posting requires an authorized member or organization identity and the applicable Posts API permission."
  },
  youtube: {
    channel: "YouTube demo script",
    requirements: ["youtube_oauth", "youtube_upload_scope", "approved_video_asset"],
    note: "A script alone cannot be uploaded; a reviewed video asset and YouTube upload authorization are required."
  },
  quora: {
    channel: "Quora answer outline",
    requirements: ["manual_operator_review"],
    note: "Manual publishing only; no supported Quora publishing adapter is configured."
  },
  seo: {
    channel: "SEO article brief",
    requirements: [],
    note: "Draft preparation is available; publishing to an external CMS is not connected."
  },
  email: {
    channel: "Email launch sequence",
    requirements: ["email_provider_connection", "product_specific_opt_in"],
    note: "Only product-specific opt-in recipients are eligible; this readiness check does not authorize sending."
  }
};

export function assessAgentFactoryPromotionReadiness(channel, capabilities = {}) {
  const key = Object.keys(PROMOTION_CHANNEL_REQUIREMENTS).find(
    name => PROMOTION_CHANNEL_REQUIREMENTS[name].channel === clean(channel, 80)
  );
  if (!key) throw new Error("Choose a supported promotion channel.");
  const definition = PROMOTION_CHANNEL_REQUIREMENTS[key];
  const missingRequirements = definition.requirements.filter(name => capabilities[name] !== true);
  const draftOnly = key === "seo" || key === "quora";
  const ready = missingRequirements.length === 0 && !draftOnly;
  return {
    channel: definition.channel,
    status: draftOnly ? "draft_only" : ready ? "ready_for_operator_review" : "not_connected",
    ready,
    publishEnabled: false,
    missingRequirements,
    note: definition.note,
    action: draftOnly
      ? "Prepare a draft and complete manual review."
      : ready
        ? "Connection prerequisites are present; require a separate explicit publish action."
        : "Connect and verify the missing platform prerequisites before enabling an adapter."
  };
}
