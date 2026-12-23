function cleanLabel(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
export function buildMarketplaceLaunchNoticeDraft({ listingTitle, agentSlug } = {}) {
  const title = cleanLabel(listingTitle, 120);
  const slug = cleanLabel(agentSlug, 80).toLowerCase();
  if (!title) throw new Error("A product title is required to prepare a launch notice.");
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("A valid product identifier is required.");
  return { subject: title + " — the agent you asked about is ready",
    text: ["Hello,", "", "You asked to receive a one-time email when this specific product became available.", "",
      title + " is now available to review in the AI Agent Factory marketplace.", "",
      "To find it, open the marketplace and search for: " + title, "",
      "If you no longer want this notice, reply with “unsubscribe” and we will update your request.", "",
      "You are receiving this message only because you requested a launch notice for this product.", "",
      "Regards,", "AI Agent Factory"].join("\n"),
    productSlug: slug, consentScope: "single_product_launch_notice", status: "draft" };
}
